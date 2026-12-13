# Cloud speech output

Select a provider in **Config → Speech & telephony → Text-to-Speech**, enter its
API key in the provider section, then save the provider, voice and model
settings. Credentials are kept in the encrypted Vault and are never written to
`config.yaml` or exported to agent Python tools. New installations use bundled
[Phonon](phonon.md) with sanoTTS as local fallback; both remain selectable
alongside the providers below.

| Provider ID | Default model | Default voice | API documentation |
| --- | --- | --- | --- |
| `xai` | Selected by the service | `eve` | [xAI TTS](https://docs.x.ai/developers/model-capabilities/audio/text-to-speech) |
| `openai` | `gpt-4o-mini-tts` | `coral` | [OpenAI TTS](https://developers.openai.com/api/docs/guides/text-to-speech) |
| `stepfun` | `step-tts-mini` | `jingdiannvsheng` | [StepFun example](https://huggingface.co/spaces/stepfun-ai/Step-Audio/blob/main/yuewen_api.py) |
| `resemble` | Selected by the account voice | Required account voice UUID | [Resemble synchronous synthesis](https://docs.resemble.ai/api-reference/text-to-speech/synthesize) |
| `elevenlabs` | `eleven_multilingual_v2` | `21m00Tcm4TlvDq8ikWAM` (Rachel) | [ElevenLabs text to speech](https://elevenlabs.io/docs/api-reference/text-to-speech) |
| `minimax` | `speech-2.8-hd` | `English_expressive_narrator` | [MiniMax synchronous text to speech](https://platform.minimax.io/docs/api-reference/speech-t2a-http) |
| `mistral` | `voxtral-mini-tts-2603` | Required preset or custom voice ID | [Mistral text to speech](https://docs.mistral.ai/studio/audio/text-to-speech) |
| `google` | Not applicable | Selected by the request language | — (Google Translate speech, no API key) |
| `piper` | Not applicable | `de_DE-thorsten-high` | [wyoming-piper](https://github.com/rhasspy/wyoming-piper) (local container) |
| `supertonic` | `supertonic-3` | `M1` | — (local HTTP sidecar) |

`google` needs no API key: it calls the Google Translate speech endpoint and
accepts at most 200 characters per request. `piper` runs as a local container
that speaks the Wyoming protocol, `supertonic` as a local HTTP sidecar; both
produce WAV files. The cloud adapters `xai`, `openai`, `stepfun`, `resemble`,
`elevenlabs`, `minimax`, `mistral` and `google` deliver MP3. Bundled `phonon`,
`sanoTTS` and the Speech Lab (`speech_lab`) remain selectable local providers.

Use the custom option for account-specific voices or model IDs. Choose a voice
supported by the selected model. All adapters share the existing chat, agent
tools, Bluetooth, Chromecast, Personal Radio, AgoDesk and classic SIP output
paths. Credentials are specific to speech output; LLM provider keys are not
reused implicitly.

OpenAI documents shutdown of its Speech API models on **January 6, 2027**.
Its recommended replacement uses the separate [Realtime API](https://developers.openai.com/api/docs/guides/realtime).
The OpenAI entry here uses the Speech API until that shutdown.
An unknown `tts.provider` is an error. AuraGo does not send that request to Google Translate.

Resemble describes its hosted voice APIs as a [historical archive](https://docs.resemble.ai/voice-archive),
which does not guarantee continued commercial availability. This adapter can only
work with access that still accepts synthesis requests. For a local alternative,
consider its open Chatterbox models through an appropriate Speech Lab runtime.

## Audio cache

Synthesised audio is cached per provider, language, voice and model, so a
repeated request does not call the provider again. Two keys bound the cache:

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `tts.cache_max_files` | int | `500` | Maximum number of cached files. `0` disables the count-based cleanup. |
| `tts.cache_retention_hours` | int | `168` | Age in hours after which a cached file is removed. `0` disables the age-based cleanup. |
