# SIP telephony

## Purpose

Native telephone registration, calls, media, and agent policy.

## Ownership

`internal/sipphone` owns this domain. The contracts below also bind related server, UI, config, asset, and test work through the root routing table.

## Local Contracts

### Native SIP Telephony Contract

- AuraGo owns one in-process Diago SIP endpoint, one Vault-backed account, and at most one active call. Keep Diago pinned to v0.41.0, sipgo pinned to v1.6.0, G.711-only media, and CGO-free builds; do not add Asterisk, FreeSWITCH, PJSIP, ffmpeg, or a SIP sidecar.
- Own the `DialogMedia` returned by Diago Answer/Invite for each active call. Start media only after negotiation; keep the Pion dependency family compatible with this Diago release.
- An open Desktop holds the SIP event stream only while a phone account is switched on, because plain http allows six connections per host across all tabs. Bootstrap and `desktop_policy` carry `sip_phone_enabled` to administrators only; it follows the running manager's `Status().Enabled`, not the saved config. Verify `npm run test:sip-phone` and server `TestDesktopSIPPhonePolicyFollowsRunningManager`.
- Registration and explicit connection tests remain available in read-only mode. Answering, dialing, DTMF, and agent hangup require both `readonly: false` and their granular permissions. Empty caller or destination allowlists deny all.
- Trust incoming calls only when both the network peer matches a configured CIDR and the normalized caller matches the allowlist. Outgoing calls require canonical `sip:` URIs, an exact allowed domain, and an exact user or allowed E.164 prefix.
- The guided all-numbers choice records explicit E.164 prefixes +1 through +9 within the exact provider domain; it never turns an empty destination list into a grant. Fritz internal numbers such as **610 are exact user literals, never wildcard grants.
- SIP account config/setup/deletion must reserve reconfiguration before any Vault or YAML mutation and return HTTP 409 while a call is active or being prepared. Generic `PUT /api/config` rejects a top-level `sip` field before any side effect; use the dedicated SIP APIs. Legacy wildcard outbound allow entries remain loadable but authorize nothing, surface `outbound_policy_migration_required`, and must be replaced on the next save.
- Guided account setup and deletion preserve `sip.voice` and `inbound.auto_answer_delay_ms`. Deletion and disabled incoming calls select `reject`. When setup enables incoming calls for an existing agent-routed account, retain `agent`; new accounts start with `manual`. Enforce auto-answer delay 0–60000 ms, with zero meaning immediate answering.
- Keep the SIP password only under Vault key `sip_endpoint_password`; block every `sip_` secret from Python, skills, and agent export. Never log or store full SIP headers, RTP/audio, authentication data, or raw transcripts.
- Register the SIP password at manager creation/reconfiguration, including restart-loaded values. Gemini Live registers its API key before WebSocket dialing and scrubs query-bearing connection/provider errors.
- Both classic ASR/agent/TTS and server-side Gemini Live use `internal/voice` PCM contracts and the shared `VoiceActionRunner`. SIP turns always carry an explicit `AllowedTools` list whose empty form allows no native tools, including through `invoke_tool`.
- `sip.voice` is the single Telephone agent profile for agent-led inbound and outbound calls. It selects explicit agent-LLM, classic ASR/mode/TTS, or Gemini Live references plus additive behavior, privacy, and duration rules. Legacy empty provider fields inherit the global LLM/Whisper/TTS choice until a Telephone agent save materializes available effective IDs. Unused classic references may stay empty with Gemini Live when no global choice exists; GET and PUT inherited flags describe the stored empty fields consistently.
- Preflight agent routes before answer or outbound INVITE and fail closed on permission, provider, Vault, service, or tool-scope blockers. Never switch telephone pipelines or providers silently. Saving `/api/sip/agent` updates only future-call settings and must not restart SIP registration or browser media; every active call keeps its complete provider, tool, behavior, limit, and transcript-retention snapshot.
- Keep Browser Realtime Speech on its established surface-specific streaming handlers; SIP must not replace browser SSE routing or inherit the Virtual Desktop provider selection. Transient SIP turns suppress derived memory, personality, activity, journal, and reuse-first side effects before their chat session is purged.
- Accept an inbound answer/reject decision only once while the call is still ringing; a late agent result cannot change its media mode. Purging a transient SIP session also removes remaining transcript references from persistent history.
- Resolve `sip_transient_session_purge_failed` only after a complete successful startup sweep of all non-persistent sessions. Missing memory storage, failed enumeration, any purge failure or cancellation must leave it open and retain call-history references for retry. Apply history retention after verified cleanup. Verify server `TestSIPStartupCleanup*`.
- Terminate established local/outbound call failures with one BYE and close every dialog exactly once; cancellation while an outbound INVITE is pending must flow through its context-driven CANCEL. Keep provider audio and VAD buffers bounded, normalize external sample rates before the fixed 8/16/24 kHz media bus, and never write SIP ASR audio to disk.
- The PCM `MediaPeer`, incoming-call handler, history schema, REST actions, and SSE events are compatibility anchors for the Virtual Desktop phone, which already attaches an authenticated WebRTC media peer, and for the future bounded Media-Registry answering machine; neither may expose SIP credentials or raw RTP to the browser.

- VoiceSession.Close cancels and joins all active provider/turn producers. Keep the active-call reservation until that join completes; only then release it and invoke transcript cleanup. Do not wait while holding the manager mutex.
- Outbound daily admission reserves preparation, queries history outside the manager mutex, then rechecks the configuration generation, endpoint and contexts before INVITE. An admitted attempt cancelled by a configuration change is recorded as ended.
- Gemini output uses a bounded thirty-second PCM queue and 160-sample frames at twenty-millisecond cadence. Interruptions flush both provider backlog and the media bridge; overflow is a visible failure, never silent truncation. Cancel pending WebSocket setup and reject late connection installation after closure.

## Verification

- Run `go test ./internal/sipphone` and the named cross-component checks in the contracts above when those paths change.

## Child DOX Index

None.
