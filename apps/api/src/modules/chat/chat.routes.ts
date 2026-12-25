import { Router } from "express";
import { z } from "zod";

import type { JwtConfig } from "../auth/jwt";
import { requireAuthentication, requireRoles } from "../auth/auth.middleware.js";
import { sendChatMessageSchema } from "@krikbuzz/shared";
import { ChatService } from "./chat.service.js";
import { ChatModerator } from "./chat.moderation.js";

const cursorParamSchema = z.string().optional();
const limitParamSchema = z
  .string()
  .regex(/^\d+$/, "limit must be a non-negative integer")
  .optional()
  .default("50")
  .transform((value) => Number(value));

export interface ChatBroadcastFn {
  (matchId: string, event: ChatEvent): void;
}

export interface ChatEvent {
  type: "chat";
  matchId: string;
  messageId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export function createChatRouter(
  service: ChatService,
  jwtConfig: JwtConfig,
  moderator: ChatModerator,
  broadcast?: ChatBroadcastFn,
): Router {
  const router = Router();

  /**
   * POST /api/matches/:id/chat
   * FAN only. Creates a chat message after rate limiting and moderation.
   */
  router.post(
    "/matches/:id/chat",
    requireAuthentication(jwtConfig),
    requireRoles("FAN"),
    async (request, response) => {
      const matchId =
        typeof request.params.id === "string" ? request.params.id : request.params.id[0];

      const parsed = sendChatMessageSchema.safeParse(request.body);
      if (!parsed.success) {
        response.status(422).json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Request validation failed.",
            details: parsed.error.issues,
          },
        });
        return;
      }

      const auth = (request as Express.Request & { auth?: { userId: string } }).auth;
      if (!auth) {
        response.status(401).json({
          error: { code: "UNAUTHORIZED", message: "Authentication required.", details: [] },
        });
        return;
      }

      // Rate limit: every attempt counts, regardless of content outcome.
      const rateLimit = moderator.recordAttempt(auth.userId);
      if (!rateLimit.allowed) {
        response.status(422).json({
          error: {
            code: "RATE_LIMITED",
            message: "Too many message attempts. Please slow down.",
            details: [{ retryAfterMs: rateLimit.retryAfterMs }],
          },
        });
        return;
      }

      // Content moderation.
      const moderation = moderator.moderateContent(parsed.data.text);
      if (moderation.action === "BLOCK" || moderation.action === "REVIEW") {
        response.status(422).json({
          error: {
            code: "MODERATION_REJECTED",
            message: moderation.reason ?? "Message was not accepted.",
            details: [{ action: moderation.action }],
          },
        });
        return;
      }

      let message;
      try {
        message = await service.createMessage({
          matchId,
          userId: auth.userId,
          text: parsed.data.text,
        });
      } catch (error: any) {
        if (error?.code === "NOT_FOUND") {
          response.status(404).json({
            error: { code: "NOT_FOUND", message: error.message, details: [] },
          });
          return;
        }
        throw error;
      }

      // Broadcast after successful persistence.
      if (broadcast) {
        broadcast(matchId, {
          type: "chat",
          matchId,
          messageId: message.id,
          userId: auth.userId,
          userName: message.user.name,
          text: message.text,
          createdAt: message.createdAt,
        });
      }

      response.status(201).json({ message });
    },
  );

  /**
   * GET /api/matches/:id/chat
   * Registered users only. Returns recent messages with cursor pagination.
   */
  router.get(
    "/matches/:id/chat",
    requireAuthentication(jwtConfig),
    async (request, response) => {
      const matchId =
        typeof request.params.id === "string" ? request.params.id : request.params.id[0];

      const cursorResult = cursorParamSchema.safeParse(request.query.cursor);
      if (!cursorResult.success) {
        response.status(422).json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid query parameter: cursor.",
            details: cursorResult.error.issues,
          },
        });
        return;
      }

      const limitResult = limitParamSchema.safeParse(request.query.limit);
      if (!limitResult.success) {
        response.status(422).json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid query parameter: limit.",
            details: limitResult.error.issues,
          },
        });
        return;
      }

      let page;
      try {
        page = await service.getHistory(matchId, {
          before: cursorResult.data,
          limit: limitResult.data,
        });
      } catch (error: any) {
        if (error?.code === "NOT_FOUND") {
          response.status(404).json({
            error: { code: "NOT_FOUND", message: error.message, details: [] },
          });
          return;
        }
        throw error;
      }

      response.status(200).json({
        messages: page.messages,
        nextCursor: page.nextCursor,
      });
    },
  );

  return router;
}
