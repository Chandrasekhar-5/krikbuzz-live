# Krikbuzz Live — Unified Documentation Source of Truth

This folder combines the original 13-document engineering baseline with the later finalized domain specifications and implementation handoff.

## Which files should the team use?

Use **both**, but do not treat duplicate documents as equally authoritative.

### A. Original baseline — `01-baseline/`

Keep these documents because they contain challenge-facing and implementation-planning material not fully reproduced in the later package:

- `PRODUCT_REQUIREMENTS.md` — product scope and user journeys.
- `API_SPECIFICATION.md` — required REST and WebSocket endpoint contract.
- `TEST_PLAN.md` — challenge-oriented test coverage.
- `DEVELOPMENT_PLAN.md` — original implementation phases.
- `AGENTS.md` — original coding-agent rules.
- `ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `CRICKET_ENGINE_SPEC.md`, `AI_DESIGN.md`, `DEPLOYMENT.md`, `DECISIONS.md`, `README.md`, `STATUS.md`.

### B. Finalized specifications — `02-finalized-specifications/`

Use these as the latest detailed decisions for the areas they cover:

- `ARCHITECTURE_MASTER.md`
- `DECISIONS.md`
- `IMPLEMENTATION_HANDOFF.md`
- `docs/CRICKET_ENGINE_SPECIFICATION.md`
- `docs/DATABASE_AND_PREDICTION_SPECIFICATION.md`
- `docs/AI_AND_CHAT_SPECIFICATION.md`
- `docs/FRONTEND_UX_SPECIFICATION.md`
- `docs/DEPLOYMENT_AND_RELIABILITY_SPECIFICATION.md`

## Precedence rules

1. The challenge's exact required endpoint names, query parameters, request/response shapes and status codes in `01-baseline/API_SPECIFICATION.md` must be preserved. Hidden tests may depend on them.
2. The later detailed specifications in `02-finalized-specifications/docs/` govern detailed domain behaviour where they explicitly finalize a decision, unless doing so would violate the challenge API contract.
3. `02-finalized-specifications/DECISIONS.md` is the latest decision register, but it does not silently erase challenge requirements.
4. The original `PRODUCT_REQUIREMENTS.md` and `TEST_PLAN.md` remain the source for challenge scope and evaluation coverage. Add later requirements from finalized specs rather than removing mandatory challenge requirements.
5. Where two documents conflict, do not guess. Record the exact sections, explain the consequence, and reconcile the documents before implementing that feature.

## Known reconciliation items to resolve before coding

- Route naming differs between baseline PRD and finalized frontend spec (for example `/signup` versus `/register`, and commentary route versus scorecard route). Keep challenge-required routes and define redirects/aliases where useful.
- Prediction scope wording differs: baseline says per fan per innings/over; finalized schema scopes it to a persisted `MatchOver`. Ensure one prediction per user per exact persisted over, including its innings/cycle identity.
- JWT is fixed as the authentication mechanism, but cookie versus bearer transport and refresh behaviour must be explicitly finalized.
- The exact WebSocket replay protocol must preserve the required `/ws?matchId=<id>&since=<seq>` contract while implementing replay-safe ordering and deduplication.
- The later package's master architecture identifies exact API schemas as an integration dependency. The baseline API specification is present here and must be used to close that dependency.
- Confirm whether any newer frontend/API details add routes or optional capabilities without breaking required contract paths.
- Keep the strict ₹0/month budget and no-paid-dependency decision.

## Reconciled API contract

Read `API_CONTRACT_RECONCILIATION.md` before implementation. It preserves the challenge-required paths and payloads while resolving route aliases, WebSocket replay ordering, prediction locking, ranking and chat behaviour.

## Recommended reading order for a coding agent

1. `01-baseline/README.md`
2. `01-baseline/PRODUCT_REQUIREMENTS.md`
3. `01-baseline/API_SPECIFICATION.md`
4. `02-finalized-specifications/ARCHITECTURE_MASTER.md`
5. `02-finalized-specifications/DECISIONS.md`
6. All five detailed specifications under `02-finalized-specifications/docs/`
7. `01-baseline/TEST_PLAN.md`
8. `01-baseline/DEVELOPMENT_PLAN.md`
9. `02-finalized-specifications/IMPLEMENTATION_HANDOFF.md`
10. `01-baseline/AGENTS.md`

## Rule for implementation

Do not ask an agent to “build everything” in one pass. First complete the contract reconciliation items above, then scaffold the repository and implement in phases with tests and evidence.
