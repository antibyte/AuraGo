# Speech Lab integration

For standalone transcription, see [local ASR](local-asr.md). Explicit Speech
Lab chat input takes precedence. A compatible signed managed gateway can park
idle GPU workers for SVG Magic and restart them on demand. Use the managed
update action to provision the private reservation key and controller policy
on an older installation. External gateways remain outside this coordination.

AuraGo can use the local s2s Speech Lab as an optional ASR and TTS provider. AuraGo continues to own the conversation, LLM, tools, Guardian, and memory. OpenAI, xAI, and Gemini realtime adapters stay unchanged. Desktop Live Speech may additionally select a keyless `speech_lab` profile that uses the managed or external s2s container for ASR and TTS.

## Configuration

All surfaces default to disabled and are selected independently:

```yaml
speech_lab:
  enabled: false
  base_url: http://s2s-vulkan:8765
  browser_backend_url: ""  # external mode only: admin-configured s2s web backend
  deployment:
    mode: managed       # managed provisions the signed GHCR bundle; external keeps an existing stack
    bundle: stable
    gpu_backend: auto   # auto, cuda, vulkan, or cpu
    auto_start: true
    auto_update: false
  language: de
  chat_llm_provider_id: ""  # optional fast AuraGo provider for Speech-Lab-transcribed webchat turns
  timeout_seconds: 60
  sip_enabled: false
  chat_input_enabled: false
  chat_output_enabled: false
```

`use_for_sip`, `use_for_chat_voice`, and the former free-form `voice` value remain load-compatible for older configuration files. The voice value is ignored and removed on the next UI save because voice is owned by the active Speech Lab stack. API paths are fixed by contract and are not configurable.

`AURAGO_SPEECH_LAB_BASE_URL` overrides `base_url` at runtime without rewriting YAML. The configuration UI marks the URL as environment-managed. The Browser Lab opens at the signed-in AuraGo path `/speech-lab/`. In external mode, an administrator configures the separate `speech_lab.browser_backend_url`; the legacy `advanced_ui_url` remains load-compatible but never becomes a browser link.

In managed mode, choose the hardware profile in **Speech & telephony → Speech Lab**. `Auto` uses Vulkan when `/dev/dri` is available and otherwise falls back to CPU. Choose `CUDA` for NVIDIA, `Vulkan` for AMD or Intel, and `CPU` for compatibility tests. AuraGo never accepts arbitrary backend environment variables. CUDA uses a Docker NVIDIA GPU request; on Linux, managed Vulkan containers receive `/dev/dri` and validated numeric `render`/`video` group IDs when available. The runtime capability remains authoritative.

The signed bundle's default ASR is [Confucius4-R2T2 GGUF](https://huggingface.co/mradermacher/Confucius4-R2T2-GGUF), with pinned Q4_K_M model and Q8_0 audio projector in each CPU, CUDA, and Vulkan image. The gateway uses the OpenAI-compatible transcription endpoint and keeps the selected ASR backend visible in `/ready`. The model is subject to the NetEase model use license. Faster Whisper and other catalog ASR backends remain optional. The GPU profile selects the matching Confucius image before AuraGo pulls and starts the bundle; older signed bundles retain their original ASR service.

External stacks are not changed by AuraGo. Set `S2S_GPU=auto` or `S2S_GPU=vulkan` in the s2s stack, remove `GGML_BACKEND=CPU`, and use the Linux GPU Compose overlay where applicable.

Only credential-free HTTP(S) URLs without query or fragment are accepted. AuraGo resolves and connects only to loopback or private network addresses. The Browser Lab proxy has a fixed path and configuration-owned target; it requires an AuraGo admin session even when general authentication is disabled.

## Channel selection

- Telephone: first enable `sip_enabled`, then choose `speech_lab` independently for classic ASR and/or TTS in the Telephone agent. Hybrid combinations remain valid.
- Chat input: `chat_input_enabled` selects an AudioWorklet recorder that creates mono PCM16/16 kHz RIFF/WAV in the browser. It does not run Web Speech in parallel and does not fall back automatically.
- Speech-Lab-transcribed webchat: `chat_llm_provider_id` optionally selects a fast AuraGo provider for exactly that next chat turn. Typed chat, browser speech recognition, internal follow-ups, missions, and SIP retain their established providers. An unavailable selection fails with `speech_lab_llm_unavailable`; it never falls back to the main provider.
- Chat output: `chat_output_enabled` selects Speech Lab TTS for chat responses. If readiness or synthesis fails, the text response remains and the stream reports a structured audio error.
- Desktop Live Speech: create a Realtime Speech profile with provider `speech_lab`. The desktop app can start a managed container and then transcribe and speak through `/api/realtime-speech/transcribe` and `/api/realtime-speech/synthesize`. AuraGo never sends `llm_id`.

Every telephone call snapshots its selected providers, language, the active Speech Lab voice, Speech Lab backend IDs, behavior, and tool scope before answer or INVITE. A required component that is not ready rejects inbound calls with SIP 480 and outgoing requests with HTTP 503 (`speech_lab_not_ready`). No cloud provider is selected automatically.

## AuraGo API

| Method | Path | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/speech-lab/status` | authenticated | Sanitized channel and readiness status |
| `POST` | `/api/speech-lab/deployment/start` | administrator | Start a managed Speech Lab container (no extra confirm) |
| `POST` | `/api/realtime-speech/transcribe` | authenticated live session | Desktop Live Speech WAV ASR for an active `speech_lab` session |
| `POST` | `/api/realtime-speech/synthesize` | authenticated live session | Desktop Live Speech WAV TTS for an active `speech_lab` session |
| `GET` | `/api/speech-lab/capability` | administrator | Fixed capability endpoint |
| `GET` | `/api/speech-lab/catalog` | administrator | Available backend catalog |
| `GET` | `/api/speech-lab/suggestions` | administrator | Heuristic recommendations |
| `PUT` | `/api/speech-lab/stack` | administrator | Confirmed `{asr_id, tts_id, voice}` change |

AuraGo never sends `llm_id`. It validates backend IDs and voices against the catalog, checks the stack response `ok` field, and then checks `/ready`. A stack change is rejected while a Speech Lab operation or SIP call is active.

The native configuration page under **Speech & telephony → Speech Lab** displays connectivity, readiness, the active `ASR + TTS + voice` combination, capability, recommendations, and stable available catalog entries. Voice is selected only from the chosen TTS backend's catalog. `voice_mode` controls the editor:

- `fixed` offers only `default_voice`; the voice selector is read-only. Missing or empty modes use this rule for older external catalogs.
- `restart` offers catalog voices and explains that confirmed stack activation restarts the backend.
- `request` offers catalog voices; AuraGo still follows the active stack snapshot for each conversation instead of overriding its voice per request.
- Unknown modes block activation. Invalid local stack or voice selections return HTTP 400.

Recommendations show their heuristic score and reason. Selecting one only prefills an available ASR/TTS pair and a permitted default voice; it never installs a module or sends a stack update. Review the selection and confirm **Activate stack** to apply it. These scores are not measured benchmarks.

The Browser Lab and AuraGo stack editor both update the same s2s runtime stack; the next refresh or preflight observes either change. Experimental entries require an explicit visible filter. Downloads, Hugging Face tokens, benchmarks, and expert model management stay in the Speech Lab UI. The browser link is always `/speech-lab/`.

When Speech Lab is enabled, the chat integrations drawer shows it as running, starting, or offline. It preserves server-provided availability and sign-in hints, offers `/config#speech_lab` when attention is needed, and opens `/speech-lab/` only when the server advertises that route. The legacy `advanced_ui_url` does not override this link.

## s2s contract

AuraGo uses these fixed paths:

| Method | Path | Contract |
|---|---|---|
| `GET` | `/ready` | HTTP 200 when ready, otherwise 503; includes component status, backend IDs, and active voice from one runtime snapshot |
| `GET` | `/api/v1/capability` | Hardware capability profile |
| `GET` | `/api/v1/catalog` | Backend metadata, availability, stability, languages, voices, and `voice_mode` |
| `GET` | `/api/v1/suggestions` | Heuristic stable-first recommendations |
| `POST` | `/api/v1/modules/{backend_id}/install` | Confirmed model and immutable runtime installation; returns an operation ID |
| `GET` | `/api/v1/modules/{backend_id}/install` | Separate model, image, and runtime progress for the selected variant |
| `DELETE` | `/api/v1/modules/{backend_id}/install` | Cancel an in-progress installation without changing the active stack |
| `DELETE` | `/api/v1/modules/{backend_id}` | Remove only an inactive managed runtime and its model state |
| `PUT` | `/api/v1/stack` | HTTP 200 only for `ok:true`; omitted `llm_id` preserves the s2s LLM |
| `POST` | `/v1/audio/transcriptions` | Raw or multipart PCM-WAV, maximum 8 MiB; response includes `asr_id` |
| `POST` | `/v1/audio/speech` | JSON speech request; WAV response includes `X-S2S-TTS-ID` and `X-S2S-Voice` |

AuraGo verifies the returned ASR/TTS backend IDs against the operation snapshot and uses the `/ready` voice for chat TTS and newly started SIP calls. Unexpected external stack drift fails the local speech path instead of silently changing models.

A runtime voice mismatch on a `restart` or `fixed` backend returns HTTP 409 with `voice_not_active`; refresh the active stack before retrying. Missing modules return `module_not_provisioned`, `model_not_installed`, or `host_module_delivery_pending`; inspect their installation state in the Browser Lab. AuraGo recognizes gateway `code` and stack `error_code`, preserves known conflicts in its existing `{error, message}` REST envelope, and retains the code in chat `speech_lab_error` events. Messages are application-owned; raw upstream diagnostics are never forwarded. Unknown conflicts become `speech_lab_conflict` with HTTP 409, while other failures keep a generic gateway/unavailable response. Error bodies are limited to 1 MiB, including failed TTS requests.

## Deployment

New installations use the managed mode. Bundle v1 remains readable for the
fixed legacy base stack. On-demand module management requires bundle v2. A v2
release contains the complete catalog/runtime/image matrix and an Ed25519
signature over the exact manifest bytes. Configure the corresponding public
key as base64 in `AURAGO_SPEECH_LAB_MANIFEST_PUBLIC_KEY_B64`, or inject it at
build time with
`-X aurago/internal/speechlab/deployer.speechLabManifestPublicKeyB64=<base64>`.
AuraGo fails closed when the key, signature, architecture, or immutable image
digest does not match.

The first image pull always requires
an administrator confirmation in **Speech & telephony → Speech Lab**; setting `enabled: true`
alone never downloads images. AuraGo fetches the fixed s2s release asset and
its detached Ed25519 signature,
accepts only `ghcr.io/antibyte/*@sha256:…` images, creates labeled resources,
and waits for `/health` plus `/ready`. After a restart an already installed
bundle may be started automatically. Updates remain explicit and roll back if
the replacement does not become ready.

**Start Speech Lab** also repairs stale container references. AuraGo verifies
the installed release manifest and its saved digest, then matches the existing
services by ownership, role, bundle, image, hardware fingerprint and network.
Pruned one-shot initialization containers do not invalidate a previously
published installation; completed initializers are not run again. Repair pulls
no images, replaces no services and preserves the active stack. It clears the
deployment error only after readiness succeeds. If the installed manifest is
unavailable or a service no longer matches, the error remains; use the explicit
managed update action after reviewing it. A healthy speech endpoint alone does
not establish ownership of the deployment.

A status repair of an already-running, ready stack leaves inactive optional
modules stopped, even when an earlier Stop snapshot listed them as running.
An actual service start or an incomplete startup still resumes its saved modules.
If the gateway reports that the stack is unready, Start and AutoStart can also
resume a stopped ASR or TTS container selected by the active stack. This works
even when the main services are already running and there is no saved Stop
snapshot. Recovery checks the selected variant and deployment identity before
starting the existing container.

Chat audio downloads retain the response or URL filename and its actual format,
including WAV from Speech Lab or Phonon.

Bundle v2 adds a private, host-port-free controller. The controller is the only
Speech Lab container with a read-only Docker socket mount. A one-shot internal
initializer creates the per-deployment bearer token; gateway and controller
receive that token through read-only mounts. The controller accepts only the
signed runtime variants and only pull, create, inspect, start, stop, and removal
of exact managed module containers. It exposes no exec, logs, copy, or generic
Docker API surface. Module images are pulled only after the Browser Lab shows
the estimated image/model size and license or authentication requirements and
the administrator confirms the selected variant.

`PUT /api/v1/stack` performs provisioning checks before changing any stage. A
missing runtime returns HTTP 409 with `module_not_provisioned`; failed activation
restores the previous stack. A successful rollback keeps `/ready` available and
reports the transition error separately. Only a failed rollback marks the whole
service as failed. Remote variants become activatable only after their endpoint,
server-side credentials, and health check are valid. Experimental variants
remain hidden until explicitly enabled; host-only Windows variants report
`host_module_delivery_pending` until their separate delivery exists.

The status endpoint exposes deployment state (`pulling`, `starting`, `ready`,
`stopped`, or `error`), bundle version, digest, progress, and a sanitized error
code. Managed resources use the `aurago.managed=speech-lab` label; unrelated
containers, networks, and volumes are never removed. Removing a deployment
leaves model volumes intact unless an administrator performs a separate Docker
cleanup.

Containerized AuraGo should use [the Docker network overlay](../deploy/docker/docker-compose.s2s.yml). Port 8765 stays inside the shared Docker network and is not published to the LAN.

The standalone s2s Browser Lab binds `127.0.0.1:${WEB_PORT:-8088}`; its controller has no published host port. Remote browsers reach the Lab solely through AuraGo's authenticated `/speech-lab/` path. In external mode, set `speech_lab.browser_backend_url` to `http://s2s-web:80` when AuraGo shares the s2s Docker network.

For a native AuraGo process, managed mode publishes only `127.0.0.1:8765` and
`127.0.0.1:8766`. Tailscale uses the same AuraGo `/speech-lab/` route; it has no separate port 8766 listener. External mode can still use the optional host overlay and an explicit `base_url: http://127.0.0.1:8765`, with a separately configured `browser_backend_url`.

For production chat or telephony, configure:

```text
S2S_LAB_IDLE_UNLOAD_SECS=0
S2S_ALLOW_EXPERIMENTAL=false
```

Start with stable ASR and TTS backends. Automatic downloads, automatic stack switching, LAN publication, audio persistence, and silent provider fallback are deliberately outside the integration contract.
