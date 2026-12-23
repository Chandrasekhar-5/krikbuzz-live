# AI Design — Krikbuzz Live

## 1. Design goals

AI features must be useful, grounded, replaceable, and non-blocking. The live scoring engine must continue if every AI provider is unavailable.

## 2. Provider abstraction

Define a small interface independent of vendor SDKs:

- `generateCommentary(deliveryContext)`
- `answerMatchQuestion(question, verifiedFacts)`
- `moderateMessage(text, context)`

Provider adapter configuration is server-side only:
- provider name;
- model ID;
- API base URL;
- API key from environment;
- request timeout;
- maximum output tokens;
- retry policy.

Never expose provider credentials to the browser. Never commit keys.

## 3. Commentary

### Input
Only structured, persisted delivery facts:
- runs and extras;
- wicket and dismissal type;
- batter and bowler names;
- over/ball;
- relevant score before/after delivery.

### Output
One concise line, ideally under 25 words. Do not invent statistics, player details, or match context.

### Execution
- Delivery transaction commits first.
- WebSocket ball event broadcasts immediately.
- Commentary request runs asynchronously.
- Commentary is persisted with provider/model/status metadata.
- Commentary may be sent as a separate `commentary` event.
- If provider fails/times out, create a deterministic fallback line.
- A provider failure never delays the ball feed.

Avoid one LLM request blocking each three-second simulator tick. Add bounded concurrency and queue/backpressure. For the challenge, one in-flight commentary job per delivery with a small concurrency limit is sufficient.

## 4. Ask the Match

Use a retrieval-first approach:
1. Validate question length and authentication.
2. Identify supported intents (top scorer, team score, wickets, overs, run rate, recent balls, player/bowler figures).
3. Query PostgreSQL for authoritative values.
4. If intent is supported and facts exist, pass only those facts to the LLM for natural-language phrasing.
5. If intent is unsupported or facts unavailable, return a clear insufficient-data response.
6. Never ask the model to calculate or guess match statistics from memory.

For time efficiency, implement a small set of explicit query intents first. Do not build a general autonomous agent or text-to-SQL system.

## 5. Moderation

- Apply deterministic checks first for obvious prohibited content and malformed input.
- Call the AI moderation adapter for messages requiring semantic assessment.
- Define a structured result: `ALLOW | BLOCK | REVIEW`.
- For the challenge, `BLOCK` maps to HTTP 422.
- Never persist or broadcast blocked text.
- If the provider is unavailable, deterministic fallback must still block obvious abuse; define whether uncertain messages fail closed or allow with limited risk. Document the chosen policy and test it.
- Do not rely on a single prompt as the only safety mechanism.

## 6. Prompt injection and untrusted content

- Treat user questions and chat messages as untrusted.
- Do not let user content alter system instructions or provider configuration.
- Do not expose secrets, system prompts, internal stack traces, or other users' private data.
- Ask the Match may answer only from the verified facts supplied by the backend.

## 7. Provider selection

Choose provider/model through environment configuration. Benchmark candidate free providers for:
- tool/JSON reliability where needed;
- latency;
- context limits;
- rate limits;
- uptime;
- privacy and retention terms;
- whether free tier permits the intended use.

Do not assume a model marked “free” is unlimited or production-stable. Maintain deterministic fallbacks.

## 8. Observability

Record:
- provider and model;
- request duration;
- success/failure category;
- generated vs fallback;
- token usage if provider returns it.

Do not log API keys or raw sensitive user content.
