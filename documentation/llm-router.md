# Task LLM router

The optional router chooses a configured provider and model for each new chat
task. It is off by default. Enable it under **Configuration → LLM router**.
Create providers in **Providers** first; credentials stay in the existing Vault.

Assign any of these nine areas:

| Area | Typical request |
| --- | --- |
| General | Conversation, greetings, questions about the assistant |
| Easy tasks | Simple arithmetic, conversions and short factual requests |
| Normal tasks | Organizing appointments, files or a list of options |
| Complex tasks | Planning architecture, dependencies, migrations or risks |
| Coding | Implementing, debugging, refactoring or testing software |
| Research | Finding sources, checking evidence, researching alternatives |
| Creativity | Inventing ideas, stories, names or poems |
| Security | Assessing vulnerabilities, permissions or hardening |
| Writing | Drafting, translating, editing or summarizing text |

Specialized areas take precedence over difficulty. A complex programming task
uses **Coding**. If Coding is empty, it uses the ordinary active model, even if
Complex tasks or General has an assignment. General is its own area, not a
catch-all model override. A blank model uses the selected provider's default.
Clearing a provider also clears its model override.
Agnes AI chat models are available, including an already configured model that is
newer than the bundled catalog. Agnes image and video generation models cannot
be used as chat targets, including through a model override.

The decision belongs to one agent run, including its tool rounds. A later human
message can select a different model. A brief continuation such as “weiter” can
reuse the previous decision in that session for up to ten minutes. A different
intent or configuration invalidates that reuse. Routing never changes the global
model setting or learns from tool output. Local rules support German and English;
weak evidence and unsupported phrasing remain uncertainty.

Ordinary Web Chat, Desktop/AgoDesk, Telegram, Discord, Rocket.Chat, SMS and
authorized MeshCore chat use the shared router. Explicit Desktop and Speech Lab
provider choices remain binding. Prepared workflows, Game Maker, Detective, SIP,
missions, maintenance, co-agents and minimal loops keep their existing models.
The reserved managed-local provider remains available through its established
primary/fallback roles; it is not a category target. The router never downloads
models, starts a model family or adds providers on its own.

## Decisions and helper classification

When both the router and Decisions are enabled, unclear tasks use the existing
Decisions service after local rules and cache. **Use Decisions** defaults on
(`llm_router.decisions_fallback: true`) and can be disabled independently.
The saved Decisions backend and model apply: managed local or OpenRouter.
There is no separate router credential or model selector. A local service must
already be ready; routing never installs or starts it.

The router is an interactive Decisions consumer, so other Decisions consumers never
defer it. On the local backend its call cancels a running background consumer call,
which then falls back. On an external backend it may use the reserved slot when the
shared slot is taken, so a single paid background call cannot hold it up. Its `routing` budget category is checked
before each call. See [Consumers](decisions.md#consumers).

The classifier receives only a scrubbed, bounded copy of the immutable human
task, isolated as untrusted data. No history, tool output, files or images are
sent. External providers receive this shortened task text and may charge for it.
Chat entry points pin this text before adding image analysis, attachment notes,
or sender metadata. AgoDesk handoffs use the original human message, excluding
the local agent transcript. MeshCore excludes receiver/contact/location metadata.
Attachment-only input without human text stays on the ordinary route.
One choice question contains all nine categories plus `unknown`, including
categories without an assignment. Only validated normalized probabilities are
accepted: a winning probability of at least 0.60 and a lead of at least 0.15.
These are conservative rejection heuristics, not calibrated model reliability.
Unknown, malformed or uncertain results use the ordinary active model.

At most one model classifier is attempted per task. The helper is considered
only when Decisions is switched off or unavailable before the attempt. Once a
Decisions attempt begins, errors, timeouts and uncertain outcomes return directly
to the ordinary route: no helper follow-up and no automatic retry. A cancelled
chat cancels classification; a classifier-only timeout leaves the chat running.

Local rules and cached decisions run first. Model classification is only considered for
uncertain input when at least one usable assignment differs from the ordinary
route. No assignments means no classification work. The helper must already be
explicitly enabled and configured in LLM settings; the main model is never used
as a substitute classifier.

The shared default deadline is 1,500 ms, including Decisions catalog validation
and local queue time. Each classification has one physical inference attempt.
Helper calls use at most 768
counted input tokens and 256 generated tokens including reasoning. A reasoning
model requiring a larger output reserve is skipped. The helper shares the
existing concurrency and budget limits. Busy, timed-out, invalid or unavailable
helpers immediately leave the ordinary model in use.
The configured AI Gateway also receives a one-attempt limit for classification;
ordinary model requests keep their own gateway retry setting.

The shared installation quota refills at 20 calls per hour with a maximum burst of two;
each session also has a 60-second cooldown. Set the hourly limit to zero or turn
off both classifier switches to use local rules only. The deadline can be set from
250 to 5,000 ms and the refill rate from 0 to 120 calls per hour. Classification
caches hold at most 256 entries for ten minutes and store no raw prompts.

For compatibility the shared deadline and quota retain the YAML names
`helper_timeout_ms` and `helper_max_calls_per_hour`. A zero quota disables both
classifiers. Cache identity includes Decisions settings and its runtime/credential
generation; reconfiguration, stop and credential revocation invalidate affected
classifications. Late results cannot select a route after revocation.
Reported external Decisions cost is charged exactly once to `routing`; ordinary
Decisions API and Flow evaluations keep the `decisions` category. Unknown cost
remains unknown, without a fabricated token-based price.

## Preview and feedback

Save or discard configuration changes before testing the preview. **Test locally**
classifies an example using saved assignments without a model call, provider
metadata probe or task execution. **Ask helper once** becomes available for an
uncertain result when a configured helper could change the outcome. This explicit
action may incur provider cost and consumes the same quota as ordinary routing.
Preview never inserts a chat message or changes a session's previous decision.
Each preview reports local rules, Helper and Decisions separately as not run,
skipped, checking, checked, timed out or failed. The preview simulates route
selection only: it never runs the selected target model or the example task.

**Ask Decisions once** explicitly tests an unclear example using the configured
service and shared quota. Preview bypasses and never populates production caches.
Model previews share the 60-second session cooldown, including after editing the
example. The preview shows the remaining wait and disables both model buttons;
local classification remains available. The additive `retry_after_seconds`
field reports this wait separately from quota/concurrency limits. Queue or
runtime overload appears as `decisions_busy`, score expiry as `decisions_timeout`.
The administrator-only preview API accepts `classifier: local|decisions|helper`
and defaults to `local`; legacy `helper: true` still selects the helper.
Conflicting inputs are rejected. Passive router status includes the selected
Decisions service/model and never performs inference.

Web Chat and Desktop show the area, decision source and actual provider/model in
a transient turn badge. The Dashboard's **LLM and costs** section (**LLM router** card) shows in-memory counters since
restart, including separate Decisions/helper calls, tokens, failures and fallbacks. Unknown
usage is shown as `?` or a lower bound rather than zero cost. No dollar savings are
inferred. Routing metadata is not included in assistant text or persistent memory.

## Failures and compatibility

Each selected route uses a matching cloned config and client. The main provider's
shared failover manager is not reconfigured. Required images, native tools and
context/output limits are checked before selection. Model overrides do not inherit
the original model's capability or context overrides.

An unusable selection returns to the ordinary route. For a selected task, the
captured fallback chain is selected provider → ordinary provider → existing
eligible fallback, without duplicates. Provider rate limits and transient server
or network errors may advance that chain. Cancellation and authentication or
authorization errors are terminal. A partially received stream is not replayed
through another provider. Permissions, live authorization checks, tool scope and
normal request budgeting still apply.

Assignments and toggles hot-reload for new tasks; existing runs retain their
accepted snapshot. Telegram, Discord and Rocket.Chat obtain the current config
and chat client together for each new message. Discord preserves Decisions when
its bot reconnects after a settings change. Old configurations remain valid and disabled. Provider deletion
is blocked while a saved router assignment references it, including when the
router is disabled. Remove the assignment first. No database migration is needed.
A stored zero deadline from a programmatic configuration snapshot is normalized
to 1,500 ms without changing explicit disabled switches or a zero helper quota.

## Completion protocols

Request compatibility applies to main chat, minimal workflows, helpers and each
physical fallback, even with task routing disabled. AuraGo prepares parameters
after selecting that route. Output caps remain binding, including reasoning
tokens; negative or conflicting explicit caps fail locally. A helper model
override uses that model's limits rather than the provider default model's limits.

| Selected provider/model | Protocol and behavior |
| --- | --- |
| Ordinary OpenAI-compatible models | Chat Completions; custom model IDs and endpoints remain intact |
| Known o-series/GPT-5 reasoning models | Compatible completion-token field and sampling; Chat Completions unless the model requires Responses |
| Known GPT-6 models with reasoning and tools; GPT-6.1 Terra with tools | Native Responses on OpenAI, Copilot or OpenRouter; unsupported provider combinations fail locally |
| OpenAI/Copilot/OpenRouter Codex aliases (`gpt-5*-codex`, `codex-*`) | Native Responses, including buffered and streaming function calls |
| Anthropic | Messages translation with the captured [thinking policy](anthropic.md); excluded always-on models are ineligible fallbacks |
| GLM/zai | Native Chat Completions system messages and complete reasoning tool history |
| MiniMax | Existing model-specific MiniMax compatibility rules |

Router-qualified wire IDs, such as `openai/gpt-5`, remain qualified. A configured
zero temperature retains AuraGo's existing default of 0.7; the chat may modulate
and clamp it, and incompatible reasoning models omit sampling parameters.

Responses uses local history with `store: false`. Native encrypted reasoning and
ordered tool items are persisted as opaque continuation state, hidden from readable
thinking and scoped to the same route/model. Tools, schemas, choices and supported
images/structured output retain their meaning; unsupported request options fail
explicitly. Completion requires a terminal native response. Errors or truncated
streams cannot become assistant success text, and observed partial usage is still
booked once. Copilot retains its authentication and uses the same stream mapper
when buffering an upstream stream for a non-streaming caller.

## Development checks

Use the repository's Windows cache wrapper when needed. Focused checks:

```text
go test ./internal/config ./internal/llm ./internal/agent ./internal/server ./cmd/config-merger -run 'TestTaskRouter|TestLLMRouter'
go test ./internal/llm -run TestTaskRouterEvaluation -v
npm run build:ui -- --check
```

`AURAGO_RUN_BROWSER_SMOKE=1` enables `go test ./ui -run TestLLMRouterConfigBrowser`.
The browser fixture exercises real settings controls, save/clear behavior, preview
actions and text-safe badges at narrow/wide sizes in both themes. The versioned
240-case synthetic evaluation set is separate from development fixtures. It is a
regression gate, not evidence of model quality or measured production savings.
Real-provider billing, network latency and deployed behavior require an enabled
installation and its own observations.

The [explicit Decisions evaluation](decisions-validation.md#routing-evaluation)
reuses those 240 cases plus 24 separate edge cases, through the existing API and
production request/interpretation functions. It is disabled in ordinary CI.
