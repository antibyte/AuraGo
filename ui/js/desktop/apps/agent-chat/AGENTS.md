# Agent Chat

## Purpose

Chat with AuraGo in a Desktop window, including its live streams, documents and app hand-overs.

## Ownership

- Files in `ui/js/desktop/apps/`: `agent-chat*.js`. Styles in `ui/css/`: `desktop-app-chat.css`.
- Related guides: `internal/server/AGENTS.md`, `internal/agent/AGENTS.md`.

## Local Contracts

- Desktop agent chat resolves the server microphone policy for every new capture. Use the shared recorder for `cohere_nano` and fail closed on policy errors. Keep active stop/send actions independent of a fresh policy lookup.
- Agent Chat displays transient typed `llm_route` metadata through the shared
  `AuraLLMRouteBadge` helper. Update the originating turn's badge on fallback,
  render model/provider strings as text, and keep metadata out of answer bubbles
  and persisted chat history. Runtime routing is owned by `internal/agent`.
- `agent-chat.js` - Desktop Agent Chat. Missing-host throws reuse
  `desktop.load_failed` via `desktopText(key)` with no second
  argument. Loaded lazily. Exposes `window.AgentChatApp`. Finish and release the active streaming bubble at each
  `tool_call`; its narration replaces that round's streamed draft instead of
  duplicating it. `final_response` replaces the current final draft. Pending
  scrolls target the newest log item, never an earlier round's bubble.
  Answer requests carry the received `question_id` through the shared dialog; stale answers remain rejected without consuming another question.
  Terminal errors preserve the draft and show the concrete error. Stop and question
  Cancel/Escape use the existing administrator session stop endpoint; this cleanup
  is the exception to integration proxy routing. Failed stop/answer/clear requests
  remain visible and retryable. Verify `TestDesktopChatFailuresAndQuestionCancellationBrowser`.
  The collapsed conversation sidebar is inert and `aria-hidden`; its toggle owns
  `aria-controls` and `aria-expanded`. Opening focuses the search; Escape closes
  an open narrow sidebar and restores focus to the visible toggle. Keep hidden
  search and New Chat out of the tab order without disturbing the current chat.
  Search reports an announced result count, explains no matches, and resets the
  filter from the empty state while leaving the open conversation visible. Keep
  these strings in all 16 desktop locales. Verify
  `TestDesktopAgentChatSidebarFocusBrowser` and
  `TestDesktopAgentChatSidebarSearchBrowser`.
  Window disposal closes pending question overlays and releases their focus/inert
  state. Terminal stream failures cancel the reader after retaining the draft.
  Verify with `node scripts/test-ui-regressions.mjs`.

### App theme bridge

- Chat user bubbles may keep an accent wash (`--vd-theme-accent-soft`); agent
  bubbles use theme panel material instead of fixed white glass.

## Work Guidance

## Verification

- `go test ./ui/ -run TestDesktopChatFallbackI18n`

## Child DOX Index

None.
