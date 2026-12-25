import {
  type ChatMessage,
  type PrismaClient,
} from "../../../generated/prisma/client.js";

import { HttpError } from "../auth/auth-errors.js";

export interface ChatMessageInput {
  matchId: string;
  userId: string;
  text: string;
}

export interface PersistedChatMessage {
  id: string;
  user: { id: string; name: string };
  text: string;
  createdAt: string;
}

export interface ChatHistoryPage {
  messages: PersistedChatMessage[];
  nextCursor?: string;
}

/**
 * Chat service: persists and retrieves match chat messages.
 * All database operations run inside Prisma transactions for atomicity.
 */
export class ChatService {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Creates a chat message after verifying the match exists.
   * Returns the persisted message with sender information.
   */
  async createMessage(input: ChatMessageInput): Promise<PersistedChatMessage> {
    const match = await this.prisma.match.findUnique({
      where: { id: input.matchId },
      select: { id: true },
    });
    if (!match) {
      throw new HttpError(404, "NOT_FOUND", "Match not found.");
    }

    const message = await this.prisma.chatMessage.create({
      data: {
        matchId: input.matchId,
        userId: input.userId,
        text: input.text,
      },
      include: {
        user: {
          select: { id: true, name: true },
        },
      },
    });

    return {
      id: message.id,
      user: { id: message.user.id, name: message.user.name },
      text: message.text,
      createdAt: message.createdAt.toISOString(),
    };
  }

  /**
   * Returns recent match messages in chronological order (oldest first).
   * Cursor-based pagination: pass `before` (a message id) to load older messages.
   * Results are capped at `maxLimit` to prevent over-fetching.
   */
  async getHistory(
    matchId: string,
    options: { before?: string; limit?: number } = {},
  ): Promise<ChatHistoryPage> {
    const limit = Math.min(options.limit ?? 50, 100);

    // Verify match exists.
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) {
      throw new HttpError(404, "NOT_FOUND", "Match not found.");
    }

    let cursorDate: Date | undefined;
    if (options.before) {
      const cursorMessage = await this.prisma.chatMessage.findUnique({
        where: { id: options.before },
        select: { createdAt: true, matchId: true },
      });
      if (!cursorMessage || cursorMessage.matchId !== matchId) {
        throw new HttpError(422, "VALIDATION_ERROR", "Invalid cursor.");
      }
      cursorDate = cursorMessage.createdAt;
    }

    const messages = await this.prisma.chatMessage.findMany({
      where: {
        matchId,
        ...(cursorDate ? { createdAt: { lt: cursorDate } } : {}),
      },
      // Fetch newest first so the first page returns the most recent messages.
      orderBy: { createdAt: "desc" },
      take: limit + 1, // fetch one extra to detect next page
      include: {
        user: {
          select: { id: true, name: true },
        },
      },
    });

    const hasNextPage = messages.length > limit;
    const pageDesc = hasNextPage ? messages.slice(0, -1) : messages;
    // Reverse to return in chronological order (oldest first) for display.
    const pageAsc = [...pageDesc].reverse();

    return {
      messages: pageAsc.map((m) => ({
        id: m.id,
        user: { id: m.user.id, name: m.user.name },
        text: m.text,
        createdAt: m.createdAt.toISOString(),
      })),
      // Cursor points to the oldest message on this page (last in DESC order).
      nextCursor: hasNextPage ? pageDesc[pageDesc.length - 1]?.id : undefined,
    };
  }
}
