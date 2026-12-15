## Tool: Speech-to-Text / Audio Transcription (`transcribe_audio`)

Transcribe an audio file using the configured speech recognition service. Supports standard audio formats.

### Schema

| Parameter | Type | Required | Description |
|---|---|---|---|
| `file_path` | string | yes | Path to the audio file |

### Examples

**Transcribe a voice recording:**
```json
{"action": "transcribe_audio", "file_path": "agent_workspace/workdir/recording.mp3"}
```

**Transcribe a wav file:**
```json
{"action": "transcribe_audio", "file_path": "agent_workspace/workdir/meeting.wav"}
```

### Notes
- Supported formats: MP3, WAV, OGG, FLAC, M4A, WebM
- Uses the ASR provider configured in the `whisper` section. Direct Mistral providers use the Voxtral transcription endpoint.
- If `whisper.mode` is set to `multimodal`, a multimodal LLM (e.g., Gemini) is used instead of a dedicated transcription endpoint.
- `cohere_nano` uses installed local inference with zero provider cost. It accepts PCM WAV and uses FFmpeg for compressed formats. Respect the configured language and transcript mode. If SVG Magic reserves the GPU and CPU fallback is disabled, retry later. Never forward a failed local transcription to another provider.
