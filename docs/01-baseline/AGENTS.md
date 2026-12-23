# Agent Instructions — Krikbuzz Live

These instructions apply to Codex and any subsequent coding agent.

## 1. Source of truth

Read these files before implementation:
- `PRODUCT_REQUIREMENTS.md`
- `ARCHITECTURE.md`
- `DATABASE_DESIGN.md`
- `API_SPECIFICATION.md`
- `CRICKET_ENGINE_SPEC.md`
- `AI_DESIGN.md`
- `TEST_PLAN.md`
- `DECISIONS.md`

If code conflicts with docs, do not silently choose one. Explain the conflict and propose the smallest correction.

## 2. Non-negotiable rules

- Preserve all challenge-required endpoint paths and WebSocket query names.
- Use TypeScript end-to-end.
- PostgreSQL is the source of truth.
- Persist a delivery before broadcasting it.
- Sequence numbers are monotonic per match and allocated atomically.
- Replay must be ordered and gap-free during live handoff.
- The simulator is backend-owned and restart-recoverable.
- Role checks are server-side.
- Prediction uniqueness and settlement idempotency are database-backed.
- Blocked chat returns HTTP 422 and is not persisted/broadcast.
- AI calls never block the live ball feed.
- Ask the Match uses verified database facts and must not invent stats.
- No API keys, cookies, passwords, or secrets in Git.
- No microservices/Redis unless justified by a documented requirement.

## 3. Working style

- Inspect the existing repository before changing files.
- Make small, coherent changes.
- State the plan before large multi-file changes.
- Do not overwrite unrelated work.
- Do not run destructive commands without explicit approval.
- Do not install unnecessary dependencies.
- Prefer pure functions for cricket rules.
- Use Prisma transactions for multi-row invariants.
- Add tests with every feature.
- Run relevant tests, typecheck, lint, and build before claiming completion.
- Report actual command output; never claim unrun tests passed.

## 4. API and schema discipline

- Share Zod schemas/types where practical.
- Keep OpenAPI and implementation aligned.
- Use exact bucket values `0-5`, `6-10`, `11+`.
- Document timestamp and sequence serialization.
- Add database indexes and constraints for invariants.
- Keep migration history; do not reset production DB.

## 5. Security

- Never expose secrets in client code.
- Never print `.env` contents.
- Validate all external input.
- Enforce authentication and roles on backend.
- Treat LLM output as untrusted.
- Restrict CORS.
- Avoid logging sensitive request bodies.

## 6. Completion report format

For each task, report:
1. What changed.
2. Files created/modified.
3. Tests run and exact results.
4. Remaining issues.
5. Whether docs were updated.
6. Next recommended task.

## 7. Handoff

Update `STATUS.md` at each major checkpoint with:
- completed tasks;
- current branch/commit;
- test status;
- deployment status;
- known issues;
- next steps.
