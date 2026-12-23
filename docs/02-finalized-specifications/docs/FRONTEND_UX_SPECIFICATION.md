# Krikbuzz Live — Frontend & UX Specification

**Document status:** Proposed implementation baseline  
**Version:** 1.0  
**Scope:** React web frontend  
**Visual direction:** Dark sports-broadcast  
**Match-centre layout:** Broadcast  
**Related specifications:** Product Requirements, Architecture, Database & Prediction, Cricket Engine, AI & Chat

---

## 1. Purpose and product principles

This document defines the frontend information architecture, page behaviour, visual system, component boundaries, client/server responsibilities, realtime integration and acceptance criteria for Krikbuzz Live.

The frontend must provide a coherent experience across live matches, predictions, leaderboards, chat and Ask the Match. The match centre is the primary product experience.

### 1.1 Core principles

1. **Backend authority:** The backend is authoritative for match state, delivery events, prediction eligibility, settlement, rankings, authentication and moderation.
2. **Realtime without reloads:** Live match information updates through the realtime event channel.
3. **Graceful degradation:** Disconnections, stale data, delayed AI commentary and service errors must have explicit UI states.
4. **Mobile-first usability:** Important actions remain usable on narrow screens without compressing desktop layouts.
5. **Accessible status communication:** Colour is never the only way to convey status.
6. **No fabricated data:** Loading, unavailable and error states must not be represented as real scores or statistics.
7. **Feature separation:** Match, prediction, leaderboard, chat and admin functionality remain separate feature modules.

---

## 2. Information architecture and routes

### 2.1 Public routes

| Route | Page | Purpose |
|---|---|---|
| `/` | Home | Live match highlights and entry points |
| `/matches` | Match listing | Browse live, upcoming and completed matches |
| `/matches/:matchId` | Match centre | Match overview and live scoreboard |
| `/matches/:matchId/scorecard` | Scorecard | Innings, batting and bowling details |
| `/matches/:matchId/predictions` | Predictions | Prediction history and current over prediction |
| `/matches/:matchId/leaderboard` | Match leaderboard | Rankings for the selected match |
| `/matches/:matchId/chat` | Match chat | Match-specific registered-user discussion |
| `/leaderboard` | Global leaderboard | Aggregate rankings |
| `/login` | Login | Authenticate |
| `/register` | Registration | Create account |

### 2.2 Authenticated routes

| Route | Page | Access |
|---|---|---|
| `/profile` | Profile | Authenticated user |
| `/profile/predictions` | Prediction history | Authenticated user |
| `/settings` | Account settings | Authenticated user |

### 2.3 Admin routes

| Route | Page | Access |
|---|---|---|
| `/admin` | Admin overview | Admin role |
| `/admin/matches` | Match management | Admin role |
| `/admin/matches/:matchId` | Match controls | Admin role |
| `/admin/system` | System health | Admin role |

The backend must enforce authorization. Hiding admin links or guarding routes in React is not a security boundary.

### 2.4 Route behaviour

- Unknown routes render a not-found page.
- A protected route redirects an unauthenticated user to `/login`, preserving a safe internal return path.
- After login, return the user to the requested route when valid.
- Match-specific routes must validate the match identifier through the backend.
- A missing or inaccessible match displays a clear not-found/unavailable state.
- Match section navigation retains the selected `matchId`.
- Avoid placing credentials, access tokens or sensitive data in route parameters or query strings.

---

## 3. Global application shell

### 3.1 Desktop shell

- Top navigation with Krikbuzz Live branding.
- Primary links: Matches and Leaderboard.
- Account area: Login/Register for guests; profile menu for authenticated users.
- Main content uses a centred responsive container with a practical maximum width.
- Footer contains product links, basic legal/help links and build/version information where appropriate.

### 3.2 Mobile shell

- Compact top bar with brand and account access.
- Bottom navigation for Home, Matches, Leaderboard and Profile.
- Match-specific section tabs remain within the match centre.
- Chat composer respects mobile keyboard and safe-area insets.
- Tables either scroll horizontally with a visible affordance or transform into compact rows/cards.

### 3.3 Navigation rules

- Active navigation is visibly indicated.
- Navigation controls have accessible names and keyboard focus states.
- Do not use nested clickable elements.
- Preserve useful scroll position only when it improves navigation; do not preserve stale form state across unrelated matches.

---

## 4. Visual design system

### 4.1 Design direction

Dark sports-broadcast: high-contrast score presentation, restrained surfaces, strong typography, bright green live/action accent and clear event colours.

Avoid excessive gradients, glass effects, glowing borders or constant motion. The score and current match state should dominate the visual hierarchy.

### 4.2 Token baseline

Use semantic tokens rather than scattering raw colour values through components. The following are proposed initial values and may be tuned during visual QA.

| Token | Suggested value | Usage |
|---|---|---|
| `background` | `#0B0F14` | App background |
| `surface` | `#121922` | Main cards/panels |
| `surface-raised` | `#1A2430` | Elevated cards/popovers |
| `border` | `#263241` | Dividers and outlines |
| `text-primary` | `#F4F7FA` | Main text |
| `text-secondary` | `#A7B3C2` | Supporting text |
| `accent` | `#35D07F` | Primary actions/live indicator |
| `success` | `#35D07F` | Success state |
| `warning` | `#F4B740` | Warning state |
| `danger` | `#F06464` | Wicket/error/destructive state |
| `info` | `#65A9FF` | Informational state |

These values are design tokens, not backend semantics. Validate contrast against WCAG AA for normal text and interactive controls.

### 4.3 Typography

- Use a highly legible sans-serif family for UI text.
- Use tabular numerals for scores, overs, points and rankings.
- Use a clear type scale: display score, page title, section heading, body, label and caption.
- Avoid using very small text for important score or status information.
- Keep line lengths comfortable for commentary and AI answers.

### 4.4 Status and event styling

| State/event | Visual treatment |
|---|---|
| Live | Green badge plus `LIVE` text |
| Upcoming | Neutral/blue badge plus scheduled time |
| Completed | Muted badge plus `COMPLETED` text |
| Wicket | Red event marker plus `W`/dismissal label |
| Boundary | Accent event marker and run value |
| Prediction open | Green/active state |
| Prediction locked | Neutral locked state with explanation |
| Connection lost | Warning banner with reconnecting text |
| Error | Error text and retry action when safe |

### 4.5 Motion

- Use short transitions for hover, focus and panel changes.
- Score updates may use a restrained number transition.
- New deliveries may briefly highlight the latest event.
- Respect `prefers-reduced-motion`.
- Never make critical information depend on animation.

---

## 5. Home page

### 5.1 Content hierarchy

1. Current live match or demo match highlight.
2. Other live matches.
3. Upcoming matches.
4. Recently completed matches.
5. Entry point to global leaderboard.
6. Short product explanation or onboarding for new users.

### 5.2 Match card

Each card may display:
- Teams and team identifiers.
- Match format.
- Status and scheduled time where relevant.
- Current score and overs for live matches.
- Innings/innings status.
- A `View match` action.

Only display fields supplied by the backend. Do not infer a target, winner or innings state from incomplete data.

### 5.3 Empty and failure states

- No live matches: show upcoming/recent matches and the permanent demo match if available.
- No matches returned: show an empty state with refresh.
- API unavailable: show a retryable error state.
- Loading: use skeleton cards that preserve layout.

---

## 6. Match listing page

### 6.1 Sections and filters

Group matches into:
- Live
- Upcoming
- Completed

Provide filters only when supported by backend data and useful to users, such as format or status. Avoid building complex filtering before the core match experience is complete.

### 6.2 Sorting

Recommended defaults:
- Live matches first.
- Upcoming matches by soonest scheduled time.
- Completed matches by most recently completed.

The backend may provide ordering. The frontend must not invent match status.

### 6.3 Permanent demo match

The permanent demo match must remain discoverable and keep a stable match URL. New cycles do not create new match URLs. The frontend displays the active cycle and cycle history when the backend exposes them.

---

## 7. Match centre — primary experience

### 7.1 Layout

Desktop broadcast layout:

- **Top:** match identity, status, cycle and innings context.
- **Main column:** large scoreboard, batting/bowling context, recent deliveries and ball-by-ball commentary.
- **Secondary column:** compact match facts, prediction entry point, leaderboard preview and Ask the Match entry point.
- **Section navigation:** Overview, Scorecard, Predictions, Leaderboard and Chat.

On mobile, convert the two-column layout into a vertical sequence:
1. Match header and scoreboard.
2. Current batting/bowling information.
3. Recent deliveries.
4. Primary actions/tabs.
5. Commentary.
6. Secondary facts and Ask the Match.

### 7.2 Match header

Display:
- Team names/short names.
- Match format.
- Match status.
- Active cycle number.
- Current innings.
- Match metadata supplied by the API.

When a new cycle begins, keep the same match URL and clearly show the new cycle number. Preserve access to earlier cycle summaries if supported by the API.

### 7.3 Scoreboard

The scoreboard should be the strongest visual element.

Display, when available:
- Batting team score and wickets.
- Overs in cricket notation.
- Current run rate.
- Target and required run rate during a chase.
- Current batters and their runs/balls.
- Current bowler and bowling figures.
- Innings status.

Use server-provided values as authoritative. If a derived value is calculated client-side for presentation, it must be clearly deterministic and tested; prefer backend-provided values for consistency.

### 7.4 Recent deliveries

- Show the most recent delivery outcomes in chronological order.
- Distinguish wickets, boundaries, extras and ordinary runs.
- Include over context.
- Do not treat an illegal delivery as a legal-ball increment.
- Use the delivery event sequence to maintain ordering.
- Provide a way to open the full scorecard/commentary.

### 7.5 Commentary

- Display factual event text and AI-generated commentary as distinct content types.
- Factual delivery data appears immediately after the committed event is received.
- AI commentary may arrive later and must never block the scoreboard.
- Identify AI commentary as AI-generated.
- If commentary is delayed or unavailable, keep the factual event visible.
- Do not replace factual score information with an AI paraphrase.

### 7.6 Scorecard

Provide innings navigation and structured batting/bowling tables.

Batting fields may include: batter, dismissal, runs, balls, fours, sixes and strike rate.

Bowling fields may include: bowler, overs, maidens, runs conceded, wickets and economy.

Only show fields supported by the API. On mobile, use horizontally scrollable tables or compact player rows.

### 7.7 Cycle history

Because the demo match retains a stable match ID while cycle numbers increase:
- Show the active cycle prominently.
- Provide a cycle selector/history list when the API supports it.
- Clearly label historical cycle data.
- Never merge statistics from different cycles unless the backend explicitly returns an aggregate.

---

## 8. Prediction experience

### 8.1 Prediction screen

Display:
- Match and active cycle context.
- Current innings.
- Target over.
- Prediction bucket choices: `0-5`, `6-10`, `11+`.
- Scoring explanation: exact = 10, adjacent = 3, non-adjacent = 0.
- Current prediction status.
- Previous prediction results.

### 8.2 State machine

| State | UI | Allowed action |
|---|---|---|
| Open | Choices enabled; deadline/lock explanation | Submit one prediction |
| Submitting | Progress indicator; controls disabled | Wait |
| Submitted | Selected bucket and confirmation | No edit unless API explicitly allows it |
| Locked | Lock icon and reason | No submission |
| Settled | Actual runs, outcome and points | View result |
| Missed | Missed/expired explanation | No submission |
| Failed | Error and retry guidance | Retry only if safe and still open |

### 8.3 Lock semantics

The backend closes prediction when the first delivery attempt starts, including wide and no-ball attempts. The frontend must treat backend state as authoritative.

- A local countdown is informational only.
- A prediction submission response must determine whether the prediction was accepted.
- If a lock event arrives while the user is selecting, disable submission and explain that the over has started.
- If a submit request races with the lock, display the backend response without trying to override it.
- Do not allow a user to submit multiple predictions for the same user and match-over.

### 8.4 Confirmation and history

After successful submission, show the accepted bucket and target over. After settlement, show actual runs, bucket, points and whether the result was exact/adjacent/non-adjacent if returned by the API.

Do not calculate settlement independently in the browser.

---

## 9. Leaderboards

### 9.1 Match leaderboard

Display:
- Competition rank.
- User display name.
- Points.
- Exact predictions.
- Settled predictions.
- Current user's own position.

Match leaderboard includes points across all cycles of the stable match, according to the agreed backend aggregation.

### 9.2 Global leaderboard

Display aggregate points across eligible matches. Explain the scoring period/scope if the backend defines one.

### 9.3 Ranking rules

Competition ranking is `1, 2, 2, 4`. Rank is based on the backend's agreed tie-break criteria:
1. Points descending.
2. Exact predictions descending.
3. Total settled predictions descending.

Alphabetical ordering may be used only to make tied display rows stable; it must not affect rank.

### 9.4 Pagination and refresh

- Use server pagination or bounded result sets.
- Preserve current user's rank separately if it is outside the visible page.
- Refresh rankings after settlement or through a supported update event.
- Show last-updated/refreshing state when useful.

---

## 10. Match chat

### 10.1 Access and identity

- Only registered, authenticated users can send messages.
- Chat is scoped to a match.
- The backend determines sender identity from the authenticated session; never trust a client-supplied user ID.
- Public read access, if enabled, must follow backend policy. Sending always requires authentication.

### 10.2 UI

- Message list with display name and timestamp.
- Visually distinguish own messages.
- Composer with character limit from backend contract.
- Sending, sent and failed states.
- Reconnect state.
- Moderation rejection feedback.
- Scroll-to-latest control when the user has scrolled away from the bottom.

### 10.3 Moderation feedback

When rejected, show a concise, respectful explanation such as: “This message couldn't be sent because it may violate the chat guidelines.”

Do not reveal internal moderation labels, confidence scores or provider details.

### 10.4 Rate limiting

The backend enforces the agreed limit of five messages per user per rolling ten seconds. The frontend may show a friendly cooldown message if the API returns a rate-limit response, but it must not be the enforcement layer.

### 10.5 Ordering and delivery

Persist-before-broadcast is the backend contract. The UI should:
- Use server message IDs and timestamps.
- Reconcile optimistic messages with the server response.
- Avoid duplicates when an acknowledgement and WebSocket event both arrive.
- Show failed messages as failed rather than pretending they were delivered.

---

## 11. Ask the Match

### 11.1 Experience

Ask the Match is a match-aware question interface, not an unrestricted general chatbot.

Supported intent examples:
- Current score/status.
- Top scorer.
- Individual batting statistics.
- Bowling figures.
- Recent over.
- Target and runs required.
- Current run rate.
- Prediction standings.

### 11.2 UI states

- Idle with example questions.
- Submitting/loading.
- Answer received.
- Unsupported question.
- Insufficient match data.
- Rate limited.
- Service unavailable.

### 11.3 Trust and presentation

- Answers must be scoped to the selected match.
- Display concise factual answers.
- Do not imply that the model has access to information the backend did not provide.
- AI explanation must not supersede the live scoreboard.
- Do not expose raw database queries or internal system prompts.

---

## 12. Authentication and profile

### 12.1 Registration

Fields:
- Display name/username.
- Email.
- Password.
- Password confirmation.

Validate obvious input errors client-side for usability, but backend validation remains authoritative. Do not invent password rules; use the backend contract.

### 12.2 Login

- Email and password.
- Clear invalid-credential feedback.
- Loading and retry states.
- Safe redirect to intended destination after login.

### 12.3 Session handling

Follow the backend authentication contract exactly. Prefer secure, HttpOnly, SameSite cookies if the backend/deployment architecture supports them. If bearer tokens are used, define storage, expiry, refresh and logout behaviour explicitly with the backend team; do not place tokens in URLs or logs.

On `401`, clear invalid session state and redirect appropriately. On `403`, show an authorization error rather than repeatedly retrying.

### 12.4 Profile

Display:
- Account identity.
- Total prediction points.
- Prediction participation and accuracy metrics where defined.
- Recent prediction history.
- Match leaderboard positions where available.

Avoid displaying statistics that are not defined by the backend.

---

## 13. Admin experience

### 13.1 Admin overview

Show:
- Match list and status.
- Active demo match cycle.
- Simulator status.
- Recent operational errors.
- Relevant service health indicators.

### 13.2 Match controls

Potential actions:
- Create/manage match.
- Start, pause or resume simulator.
- Inspect active cycle and innings.
- Review cycle history.

Every action requires:
- Backend authorization.
- Confirmation for disruptive operations.
- Pending/success/failure feedback.
- Updated state from the backend after completion.

### 13.3 Operational safety

Do not expose destructive controls casually. Do not allow the frontend to directly mutate score or delivery records. Simulator and match transitions must use dedicated backend operations.

---

## 14. Frontend architecture and folder structure

```text
src/
├── app/
│   ├── router/
│   ├── providers/
│   └── layouts/
├── components/
│   ├── ui/
│   └── shared/
├── features/
│   ├── auth/
│   ├── home/
│   ├── matches/
│   ├── scorecard/
│   ├── predictions/
│   ├── leaderboard/
│   ├── chat/
│   ├── ask-match/
│   ├── profile/
│   └── admin/
├── hooks/
├── lib/
│   ├── api/
│   ├── websocket/
│   ├── auth/
│   ├── query/
│   └── utils/
├── types/
└── styles/
```

### 14.1 Module responsibilities

- `app`: application bootstrap, providers and route definitions.
- `components/ui`: reusable primitives such as buttons, inputs, badges, cards, tabs and dialogs.
- `components/shared`: app-level header, navigation, error boundary and loading states.
- `features/*`: domain-specific pages, components, hooks, schemas and API adapters.
- `lib/api`: typed HTTP client and common error normalization.
- `lib/websocket`: connection lifecycle, event validation, subscriptions, sequence tracking and reconnect logic.
- `lib/auth`: session state and route guards.
- `types`: shared frontend domain types only; avoid duplicating generated API schemas manually where generation is available.

### 14.2 State ownership

| State | Owner |
|---|---|
| Server match data | TanStack Query cache |
| Realtime match updates | WebSocket layer reconciled into query/cache state |
| Form inputs | Local component/form state |
| Authenticated session | Auth provider/session query |
| Open tabs and filters | URL/local UI state |
| Prediction eligibility/result | Backend response plus query cache |
| Chat messages | Chat feature cache/store reconciled with server events |
| Temporary connection state | WebSocket manager |

Do not create a large global state store for data already managed by the server-state cache.

### 14.3 API client

- Centralize base URL configuration using environment variables.
- Use typed request/response models.
- Normalize API errors into a stable frontend error shape.
- Apply request timeouts where appropriate.
- Do not retry non-idempotent mutations automatically unless the API provides idempotency support.
- Never log credentials, tokens or private user data.

---

## 15. Realtime frontend contract

### 15.1 Connection lifecycle

The WebSocket manager must support:
- Connect and authenticate/subscribe according to backend contract.
- Subscribe to a match.
- Reconnect with bounded backoff.
- Resume from last processed event sequence.
- Detect sequence gaps.
- Deduplicate repeated events.
- Unsubscribe and clean up on route change.
- Expose connection state to UI.

### 15.2 Event ordering

The backend provides a monotonic per-match sequence. The client must:
1. Track the last applied sequence for each match.
2. Ignore duplicate or older events.
3. Detect a gap.
4. Request replay/resynchronization using the backend contract.
5. Apply events in sequence order.
6. Avoid applying the same event twice when replay and live delivery overlap.

The frontend must not assume WebSocket delivery is exactly-once.

### 15.3 Reconnect UX

| Connection state | UI |
|---|---|
| Connected | Normal live presentation |
| Connecting | Subtle connecting indicator |
| Reconnecting | Banner/indicator: Reconnecting |
| Offline | Show last update time and offline state |
| Resynchronized | Return to live state; avoid disruptive full-page reload |

### 15.4 Source of truth

On reconnect or detected gap, use backend replay/resynchronization. If replay is unavailable or fails, refetch authoritative match state and resume from the returned sequence/high-water mark.

AI commentary may arrive on a separate event path and must not block delivery events.

---

## 16. Error, loading and empty-state standards

Every page and feature must implement:
- Initial loading state.
- Empty state.
- Recoverable error state.
- Permission-denied state where applicable.
- Offline/reconnecting state for realtime features.
- Partial-data state when one secondary panel fails.

Use skeletons for initial loading, not for every background refresh. Keep previously valid data visible during a background refresh when safe, with a refreshing indicator.

Do not show a generic success toast until the server confirms a mutation.

---

## 17. Accessibility and usability

Minimum requirements:
- Semantic headings and landmarks.
- Full keyboard navigation.
- Visible focus indicators.
- Accessible labels for inputs and icon-only controls.
- Dialog focus management.
- Sufficient colour contrast.
- Reduced-motion support.
- Status updates announced appropriately without overwhelming screen readers.
- Do not rely on colour alone for wickets, live state, prediction state or errors.
- Touch targets should be comfortably usable on mobile.

---

## 18. Performance requirements

Targets for frontend engineering and QA:
- Avoid unnecessary full-page rerenders on each delivery.
- Update only affected match widgets when a delivery event arrives.
- Lazy-load non-critical routes and admin-only bundles.
- Keep images and logos optimized.
- Paginate or bound chat and leaderboard history.
- Virtualize long lists only when measured list size warrants it.
- Avoid loading charting libraries on pages that do not need charts.
- Use caching and invalidation deliberately; do not allow stale score data to appear live without an indicator.

Suggested performance goals:
- Fast initial shell render on a typical modern mobile connection.
- No perceptible input lag in prediction/chat interactions.
- Scoreboard update should render promptly after the event reaches the browser.
- No uncontrolled memory growth during long-running live sessions.

These are QA goals, not guarantees independent of hosting/network conditions.

---

## 19. Security requirements

- Backend authorization is mandatory for protected operations.
- Do not trust client-supplied user identity, roles, scores, prediction state or moderation decisions.
- Never expose server secrets or AI provider keys in frontend bundles.
- Validate and safely render user-generated content.
- Avoid unsafe HTML rendering; sanitize any supported rich content.
- Apply appropriate Content Security Policy and secure transport in production.
- Protect authentication/session flows against common web threats.
- Do not put tokens or sensitive data in URLs, analytics events or console logs.
- Admin controls must be protected by server-side role checks.

---

## 20. Testing strategy

### 20.1 Unit tests

Test:
- Score formatting and overs formatting.
- Event-to-UI mapping.
- Sequence deduplication and gap detection.
- Prediction state rendering.
- Competition rank display.
- API error normalization.
- Authentication route guard behaviour.

### 20.2 Component tests

Test:
- Match header and scoreboard.
- Recent delivery strip.
- Commentary list.
- Prediction card for every state.
- Leaderboard row and current-user position.
- Chat composer and moderation rejection.
- Ask the Match loading/unsupported/error states.

### 20.3 Integration tests

Test:
- Login and protected route return.
- Match listing to match centre navigation.
- WebSocket delivery updates scoreboard.
- Reconnect and replay do not duplicate or reorder deliveries.
- Prediction submission racing with lock.
- Settlement result updates prediction history.
- Chat optimistic state reconciles with server event.
- Moderation rejection does not show a sent message.
- Admin route rejects non-admin users.

### 20.4 End-to-end tests

Critical user journeys:
1. Guest opens the demo match and follows live updates.
2. User registers/logs in and submits an over prediction before lock.
3. User sees the prediction lock after first delivery attempt.
4. User sees settled points after the over completes.
5. User opens match and global leaderboards.
6. Registered user sends a chat message and receives server acknowledgement.
7. Rejected chat message displays moderation feedback.
8. User asks a supported match question and sees an answer.
9. User loses connection, reconnects and sees a consistent scoreboard.
10. Non-admin cannot access admin operations.

---

## 21. Acceptance criteria

The frontend specification is considered implemented when:

- All agreed routes exist and have correct access behaviour.
- Dark sports-broadcast theme is consistently applied.
- Match centre uses the broadcast layout on desktop and a readable stacked layout on mobile.
- Match listing supports multiple matches and exposes the permanent demo match.
- Match URL remains stable across demo cycles and cycle context is visible.
- Scoreboard and recent deliveries update from ordered backend events.
- Reconnect/replay handles duplicates and sequence gaps safely.
- AI commentary is visibly distinct and never blocks factual score updates.
- Prediction states accurately reflect backend lock and settlement.
- Match and global leaderboards display backend competition ranks.
- Chat is authenticated for sending and handles moderation/rate-limit outcomes.
- Ask the Match shows supported, unsupported and failure states.
- Profile and admin access are protected by backend authorization.
- Loading, empty, error and offline states exist for all major pages.
- Core flows pass unit, integration and end-to-end tests.
- No frontend secret or authoritative business rule is relied upon for security.

---

## 22. Implementation sequence

Recommended order:

1. App bootstrap, design tokens, global shell and responsive navigation.
2. Authentication and route guards.
3. Match listing and match centre static layout using typed mock fixtures.
4. HTTP API integration and loading/error/empty states.
5. WebSocket manager, sequence handling and live scoreboard.
6. Scorecard and commentary.
7. Prediction interface and state handling.
8. Match and global leaderboards.
9. Chat and moderation feedback.
10. Ask the Match.
11. Profile.
12. Admin dashboard and simulator controls.
13. Accessibility, responsive QA, performance and end-to-end tests.

Use mock fixtures only during isolated UI development. Remove or disable them in production builds; never silently fall back to fake scores when the API fails.

---

## 23. Open implementation dependencies

The following details must be aligned with the final backend API specification before coding:
- Exact endpoint paths and response schemas.
- WebSocket handshake, subscription and replay message shapes.
- Cookie versus bearer-token session strategy.
- Pagination conventions.
- Exact admin role and permissions.
- Whether match chat history is public-readable or authenticated-readable.
- Available cycle-history and aggregate-stat endpoints.
- Exact character limits and error codes for chat and prediction operations.

These are integration dependencies, not reasons to change the frozen product decisions. Resolve them against the backend specification rather than inventing frontend-only contracts.

---

## 24. Frozen frontend decisions

| Decision | Final direction |
|---|---|
| Framework | React + TypeScript |
| Build tool | Vite |
| Styling | Tailwind CSS |
| Routing | React Router |
| Server state | TanStack Query |
| Realtime | Native WebSocket API |
| Theme | Dark sports-broadcast |
| Match centre | Broadcast layout |
| Main navigation | Desktop top navigation; mobile bottom navigation |
| Match sections | Overview, Scorecard, Predictions, Leaderboard, Chat |
| Match identity | Stable match URL across demo cycles |
| Prediction authority | Backend |
| Ranking authority | Backend |
| Chat identity | Registered users only |
| Moderation authority | Backend |
| AI commentary | Asynchronous and separate from factual delivery updates |
| Security | Backend-enforced authorization |

**End of specification.**
