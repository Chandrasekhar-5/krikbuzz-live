# Krikbuzz Live — Engineering Documentation Package

**Package status:** Consolidated implementation baseline  
**Budget constraint:** ₹0/month  
**Implementation status:** Documentation and architecture review complete; implementation has not been authorized by this package alone.

## Start here

1. Read `ARCHITECTURE_MASTER.md` for the system overview and cross-document contracts.
2. Read `DECISIONS.md` for frozen decisions and explicit unresolved dependencies.
3. Read the five domain specifications in `docs/`.
4. Read `IMPLEMENTATION_HANDOFF.md` before delegating work to a coding agent.
5. Use `STATUS.md` to track progress and record changes.

## Included specifications

| Document | Scope |
|---|---|
| `docs/CRICKET_ENGINE_SPECIFICATION.md` | Cricket rules, delivery model, demo cycles and simulator |
| `docs/DATABASE_AND_PREDICTION_SPECIFICATION.md` | PostgreSQL/Prisma schema, predictions, settlement and leaderboards |
| `docs/AI_AND_CHAT_SPECIFICATION.md` | AI commentary, Ask the Match, chat and moderation |
| `docs/FRONTEND_UX_SPECIFICATION.md` | React routes, UI states, design system and frontend integration |
| `docs/DEPLOYMENT_AND_RELIABILITY_SPECIFICATION.md` | Zero-budget deployment, CI/CD, recovery and release gates |

## Important scope note

The original 13-file baseline package (including the original PRD, API specification and development plan) was not present in the current working files when this package was consolidated. This package therefore does not pretend those original documents were inspected or reproduced. API endpoint paths and some integration details remain explicit dependencies to resolve against the actual backend implementation before coding.

## How to use this package

- Treat the five specifications as domain-level source documents.
- Treat `ARCHITECTURE_MASTER.md` as the cross-cutting integration guide.
- If a coding agent discovers a conflict, it must stop and report the conflict with file/section references rather than silently inventing a resolution.
- Update `DECISIONS.md` and `STATUS.md` whenever a decision or implementation status changes.
- Do not implement a paid dependency. The recurring budget is ₹0/month.
