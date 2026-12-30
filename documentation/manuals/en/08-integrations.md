# Chapter 8: Integrations

<p align="center">
  <a href="../images/manual-radio.webp"><img src="../images/manual-radio.webp" width="560" alt="AuraGo gopher with a homemade mesh radio"></a>
</p>

From NAS boxes to radios. Every integration has a switch. The dangerous ones stay off by default.

The YAML examples in this chapter show an *active* configuration. The shipped default is `enabled: false` for most integrations — the examples are deliberately switched on, not the out-of-the-box state.

> **Web UI first.** Sidebar search or the groups **Communication**, **Smart home & devices**, **Infrastructure & monitoring**, **External tool sources**, **Danger Zone**. YAML is for headless and GitOps. Connection tests are almost always POST and read-only (four routes also accept GET).

## Jump List

Nine thematic groups, one section per integration:

| Group | Integrations |
|-------|--------------|
| [Messaging & Telephony](#messaging--telephony) | [Telegram](#telegram-bot-setup), [WhatsApp](#whatsapp-setup), [Discord](#discord-bot-setup), [Email](#email-configuration), [AgentMail](#agentmail-integration), [Rocket.Chat](#rocketchat-integration), [Telnyx](#telnyx-integration), [SIP telephony](#native-sip-telephony), [Realtime Speech](#realtime-speech), [TTS/Whisper](#tts--whisper-integration), [Speech Lab](#speech-lab-integration), [Notifications](#notifications-integration), [Web Push/PWA](#web-push--pwa-notifications), [MeshCore](#meshcore-radio) |
| [Smart Home, IoT & Cameras](#smart-home-iot--cameras) | [Home Assistant](#home-assistant-integration), [MQTT](#mqtt-integration), [Fritz!Box](#fritzbox-integration), [AdGuard](#adguard-home-integration), [Bluetooth](#bluetooth-integration), [Chromecast](#chromecast-integration), [Frigate](#frigate-integration), [go2rtc](#go2rtc-camera-integration), [3D printer](#3d-printer-integration), [CYD](#cheap-yellow-display) |
| [Infrastructure, Storage & Networking](#infrastructure-storage--networking) | [Docker](#docker-integration), [Package Manager](#package-manager-integration), [Proxmox](#proxmox-integration), [Ansible](#ansible-integration), [TrueNAS](#truenas-integration), [MeshCentral](#meshcentral-integration), [Tailscale](#tailscale-integration), [Cloudflare Tunnel](#cloudflare-tunnel-integration), [S3 storage](#s3-storage-integration), [OneDrive](#onedrive-integration), [WebDAV/Koofr](#webdavkoofr-setup), [SMB/NFS](#local-smb-and-nfs-shares), [LDAP](#ldap--active-directory-integration), [Homepage](#homepage-integration), [Grafana](#grafana-integration), [Uptime Kuma](#uptime-kuma-integration), [Netlify](#netlify-integration), [Vercel](#vercel-integration) |
| [AI Models & Generation](#ai-models--generation) | [Ollama](#ollama-integration), [HuggingFace](#huggingface-platform-integration), [AI Gateway](#ai-gateway-integration), [Fallback LLM](#fallback-llm-integration), [LLM Guardian](#llm-guardian-integration), [YepAPI](#yepapi-integration), [Image generation](#image-generation-integration), [Video generation](#video-generation-integration), [Music generation](#music-generation-integration), [MCP](#mcp-model-context-protocol), [Composio](#composio-integration), [A2A](#a2a-protocol-integration), [Manus](#manus-integration), [OmniRoute](#omniroute-integration) |
| [Web, APIs & Automation](#web-apis--automation) | [Webhooks](#webhooks), [Brave Search](#brave-search-integration), [GitHub](#github-integration), [VirusTotal](#virustotal-integration), [Browser Automation](#browser-automation), [here.now](#herenow-integration), [GolangciLint](#golangcilint-integration), [Site projects](#homepage-and-site-projects) |
| [Data, Documents & Knowledge](#data-documents--knowledge) | [Google Workspace](#google-workspace), [through gog](#google-workspace-through-gog), [SQL connections](#sql-connections-integration), [Paperless NGX](#paperless-ngx-integration), [Obsidian](#obsidian-integration), [Local Wikipedia](#local-wikipedia) |
| [Media & Entertainment](#media--entertainment) | [Jellyfin](#jellyfin-integration), [Media Registry](#media-registry-integration), [Media conversion](#media-conversion-integration), [Video download](#video-download-integration), [Send YouTube](#send-youtube-video-integration), [Retro-Net/Radio](#retro-net-and-personal-radio-on-the-desktop), [Game Maker](#game-maker-studio) |
| [Remote Control, Sandbox & Virtual Workspaces](#remote-control-sandbox--virtual-workspaces) | [Remote control](#remote-control-integration), [Sandbox](#sandbox-integration), [Shell Sandbox](#shell-sandbox-integration), [Python Tool Bridge](#python-tool-bridge), [Skill Manager](#skill-manager-integration), [Daemon Skills](#daemon-skills), [Virtual Desktop](#virtual-desktop-integration), [Virtual Computers](#virtual-computers), [System World](#system-world), [Layerling](#layerling-desktop-cad), [RuView](#ruview-wi-fi-sensing), [Space Agent](#space-agent-integration), [EvoMap](#evomap-integration) |
| [Core Features & Meta](#core-features--meta) | [Budget](#budget-tracking), [Inventory](#inventory-system), [Heartbeat](#heartbeat-system), [KG extraction](#knowledge-graph-extraction), [Co-Agents](#co-agents-integration), [Mission prep](#mission-preparation-integration), [Firewall](#firewall-integration), [Invasion Control](#invasion-control-integration), [Egg Mode](#egg-mode-invasion-control), [Document Creator](#document-creator-gotenberg-integration), [Security Proxy](#security-proxy), [Output Compression](#output-compression), [Manifest](#manifest-integration), [Dograh](#dograh-integration) |
| **Wrap-up** | [Testing Integrations](#testing-integrations), [Troubleshooting](#troubleshooting), [Next Steps](#next-steps) |

---

## Setting Up Integrations via the Web UI

The easiest and recommended way to configure integrations is through the AuraGo Web UI:

1. Open the AuraGo Web UI in your browser.
2. Go to **Menu → Config**. The integrations live in 15 groups (e.g. **Communication**, **Smart home & devices**, **Infrastructure & monitoring**).
3. Find the desired integration in the list.
4. Toggle **Active**.
5. Fill in the required fields (URL, Host, Username, etc.).
6. Store credentials securely in the **Vault** (not in `config.yaml`!).
7. Click **Save** and restart AuraGo if prompted.

> [!TIP]
> Most integrations support a **Read-only** toggle. Enable it first to test safely.

### Configuration Reference (Chapter 7)

This chapter covers setup, use cases, and Web UI workflows. For YAML keys, defaults, and platform-wide blocks, cross-reference **[Chapter 7: Configuration](07-configuration.md)**:

| Topic | Chapter 7 section |
|-------|-------------------|
| Provider system, LLM, embeddings, agent behavior | [Provider System](07-configuration.md#provider-system), [Agent Behavior Settings](07-configuration.md#agent-behavior-settings) |
| Tool permissions, Skill Manager, Media Registry, daemon skills | [Tool Configuration](07-configuration.md#tool-configuration-skill-manager--media-registry) |
| Co-Agents, personality, logging, environment variables | [Co-Agents Configuration](07-configuration.md#co-agents-configuration), [Personality Settings](07-configuration.md#personality-settings), [Environment Variables](07-configuration.md#environment-variables) |
| Advanced integration YAML blocks | [Compact YAML Reference](07-configuration.md#compact-yaml-reference) |
| Full parameter list | `config_template.yaml` in the project root |

---

## Messaging & Telephony

Chats, calls, speech, and push: every channel AuraGo can talk to you on.

### Telegram Bot Setup

Telegram is the recommended mobile interface for AuraGo, supporting text, voice, and images.

#### Step 1: Create a Bot with BotFather
1. Open Telegram and search for **@BotFather**.
2. Send `/newbot` and follow the prompts.
3. Enter a name and a username — the username must end with `bot`.
4. Copy the **HTTP API Token** (for example `123456789:ABC...`).

#### Step 2: Get Your User ID
1. Search for **@userinfobot** in Telegram and start it—it will reply with your ID.
2. Note the numeric ID.

Alternatively, set `telegram_user_id: 0`, start AuraGo, message your bot, and check the logs for your ID.

#### Web UI Setup
1. Open **Config → Communication → Telegram**.
2. Enable the integration.
3. Paste the **Bot Token** (stored in the Vault as `telegram_bot_token`) and your **Telegram User ID**.
4. Save and restart AuraGo.
5. Send a test message or `/start` to your bot to test.

> [!WARNING]
> **Security Warning:** Never share your bot token.

#### YAML Reference
```yaml
telegram:
    telegram_user_id: 123456789
```

### WhatsApp Setup

AuraGo can talk to you on WhatsApp. It joins your account as a linked device and answers only your owner numbers. The full guide, with the status table and troubleshooting, is in the [WhatsApp setup guide](../../whatsapp_setup.md).

#### Web UI Setup
1. Open **Config → Communication → WhatsApp**.
2. Turn on **Enable WhatsApp**, choose the **Number** mode (**Dedicated AuraGo number** is recommended) and enter your **Owner numbers** in international format, such as `+491701234567`. Save.
3. Under **Linked device**, press **Link via QR code** and scan the code on the phone (Settings → Linked devices → Link a device), or press **Link via phone number** and enter the code that AuraGo shows.
4. When the status shows `healthy`, press **Send test message**.

> [!WARNING]
> - Open WhatsApp on the linked phone at least every 14 days, or WhatsApp removes the linked devices.
> - An account can have up to 4 linked devices.
> - Use a dedicated number for AuraGo. WhatsApp's terms forbid automated messaging, and accounts can be banned.
> - Never bulk-send or script mass messages through the linked device.

#### YAML Reference
```yaml
whatsapp:
    enabled: false
    # dedicated: AuraGo has its own number and the owner writes to it.
    # self_chat: your personal number; only the "Message yourself" chat reaches AuraGo.
    mode: dedicated
    owner_numbers: ["+491701234567"]  # international format, e.g. "+491701234567"; required in dedicated mode
    readonly: false                    # true blocks send_whatsapp and notifications; replies to the owner still work
    send_read_receipts: true           # dedicated mode only
    self_chat_prefix: "🤖 "            # marks AuraGo's messages in self_chat mode
```

Turn `enabled` on before you link, because the template ships with `false`. In `self_chat` mode the owner numbers are not used. The guide explains the self-chat prefix, read-only mode and the status states.

### Discord Bot Setup

AuraGo can participate in Discord servers and respond to mentions.

#### Step 1: Create a Discord Application
1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and create a new application.
2. Click **New Application** and enter a name (e.g. "AuraGo").
3. Go to **Bot → Add Bot**.

#### Token and Permissions
1. Copy the **Bot Token**. AuraGo stores it in the encrypted Vault, never in `config.yaml`.
2. Under **Bot → Privileged Gateway Intents** enable **Message Content Intent**. Without it Discord delivers no message text, and AuraGo reports "enable the Message Content Intent for the bot in the Discord Developer Portal".

#### Step 2: Invite the Bot
1. Go to **OAuth2 → URL Generator**.
2. Select scopes `bot` and `applications.commands`.
3. Select the permissions **View Channels**, **Send Messages** and **Read Message History** for the channels the bot should work in.
4. Open the generated URL and add the bot to your server.

#### Step 3: Get IDs
Enable **Developer Mode** in Discord (User Settings → Advanced), then right-click your server name to copy the **Server ID**, right-click a channel to copy the **Channel ID** and right-click your own name to copy your **User ID**.

#### Web UI Setup
1. Open **Config → Communication → Discord**.
2. Enable the integration.
3. Paste the **Bot Token** (stored in the Vault as `discord_bot_token`), **Guild ID**, **Channel ID**, and your **User ID**.
4. Save and restart.
5. Enter an **Allowed User ID**. Without it AuraGo blocks inbound Discord messages.

> [!TIP]
> Enable `readonly` for a monitoring-only bot.

#### YAML Reference
```yaml
discord:
    enabled: true
    guild_id: "123456789012345678"
    allowed_user_id: "987654321098765432"
    default_channel_id: "123456789012345678"
```

### Email Configuration

AuraGo can read emails via IMAP and send via SMTP.

#### Web UI Setup
1. Open **Config → Communication → Email**.
2. Enable the integration.
3. Enter your IMAP/SMTP host and port.
4. Fill in your **Username** and the From address.
5. Store the **Password** in the Vault (not in the config file).
6. Toggle **Watch Enabled** to let AuraGo poll for new emails.
7. Save and restart.

#### Use a Gmail App Password
For Gmail you must create an **App Password** (not your regular password):
1. Open [Google Account → Security](https://myaccount.google.com/security) and enable **2-Step Verification**.
2. Choose **App passwords** → **Other** (custom name).
3. Store the generated password in the Vault.

If `llm_guardian.scan_emails` is enabled, AuraGo scans email content before exposing it through `fetch_email` or relaying it through the watcher or AgentMail. Only an explicit allow passes. A suspicious, incomplete, over-limit, or unavailable scan withholds the original and sends a fixed quarantine notice through the already-authorized delivery path. The notice omits the sender, subject, headers, body, and scanner explanation; quarantined AgentMail retains its existing read state and labels, and a failed notice remains eligible for retry. Email and document LLM scans remain opt-in and default to off.

#### Provider Settings

| Provider | IMAP Host | SMTP Host |
|----------|-----------|-----------|
| Gmail | `imap.gmail.com` | `smtp.gmail.com` |
| Outlook | `outlook.office365.com` | `smtp.office365.com` |
| GMX | `imap.gmx.net` | `mail.gmx.net` |
| Web.de | `imap.web.de` | `smtp.web.de` |

#### YAML Reference (Multiple Accounts)
The modern configuration uses a **list** of email accounts under `email_accounts`. At startup, any existing `email:` section is automatically migrated to an `email_accounts` entry with `id: "default"` (see `internal/config/config_migrate.go:MigrateEmailAccounts`).

```yaml
email_accounts:
  - id: "personal"
    name: "Personal"
    imap_host: "imap.gmail.com"
    imap_port: 993
    smtp_host: "smtp.gmail.com"
    smtp_port: 587
    username: "your.email@gmail.com"
    from_address: "your.email@gmail.com"
    watch_enabled: true
    watch_interval_seconds: 120
    watch_folder: "INBOX"
    readonly: false            # true = read only, no sending
    disabled: false
  - id: "work"
    name: "Work"
    imap_host: "imap.office365.com"
    smtp_host: "smtp.office365.com"
    # ...
```

#### Legacy: Single Account (`email:`)
```yaml
email:                         # deprecated – migrated to email_accounts at startup
    enabled: true
    imap_host: "imap.gmail.com"
    imap_port: 993
    smtp_host: "smtp.gmail.com"
    smtp_port: 587
    username: "your.email@gmail.com"
    from_address: "your.email@gmail.com"
    watch_enabled: true
```

### AgentMail Integration

API-based email inboxes via [AgentMail](https://agentmail.to). Separate from the legacy IMAP/SMTP `email` integration — existing `fetch_email` and `send_email` tools keep their current behavior.

#### Web UI Setup
1. Open **Config → Communication → AgentMail**.
2. Enable the integration.
3. Enter your **Inbox ID** or enable **Auto Create Inbox**.
4. Optionally enable **Relay to Agent** to wake AuraGo on new messages.
5. Store the API key in the Vault (`agentmail_api_key`).
6. Save and restart.

#### YAML Reference
```yaml
agentmail:
    enabled: true
    readonly: false
    inbox_id: ""
    auto_create_inbox: false
    username: ""
    domain: ""
    display_name: ""
    use_websocket: true
    poll_interval_seconds: 120
    relay_to_agent: false
    relay_cheatsheet_id: ""
    allowed_senders: []      # addresses or @domain entries whose mail the relay may hand to the agent
    max_attachment_mb: 10
    base_url: https://api.agentmail.to
    websocket_url: wss://ws.agentmail.to/v0
```

> 🔒 The API key is stored in the Vault as `agentmail_api_key`, not in `config.yaml`.

Use the focused `agentmail_inboxes`, `agentmail_messages`, `agentmail_threads`, and `agentmail_drafts` tools in chat. The legacy `agentmail` name remains accepted as a compatibility alias.

The relay only hands mail to the agent when its sender is listed in `allowed_senders` (a full address, or `@example.com` for that exact domain; case-insensitive, matched on the `From` address). While the list is empty, no mail reaches the agent: for every message the owner gets a fixed quarantine notice instead, so a relay that seems silent is explained by the notice and by a warning in the security check. Once the list has entries, mail from any other sender is ignored without a notice. The `From` header can be forged, so the list narrows who can reach the agent but does not prove identity: keep it short and turn on `llm_guardian.scan_emails` as well (the security check warns while the relay runs without it).

When email scanning is enabled, a quarantined AgentMail result contains a safe notice instead of message content. For tool operations, the operation status is preserved, but quarantined content is not returned or relayed; quarantine does not authorize replying or changing labels.

### Rocket.Chat Integration

Send messages to Rocket.Chat channels.

#### Web UI Setup
1. Open **Config → Communication → Rocket.Chat**.
2. Enable the integration.
3. Enter the **URL**, **User ID**, and **Channel**.
4. Save and restart.

#### YAML Reference
```yaml
rocketchat:
    enabled: true
    url: "https://chat.example.com"
    channel: "general"
    allowed_users: ["id:USER_ID", "username:alice"]
    allow_operator_commands: false
```

`allowed_users` accepts explicit `id:` and `username:` entries. Existing bare user IDs remain valid; a bare entry never matches a username.

The channel is shared, so operator commands (`/restart`, `/debug`, `/personality`, `/voice`, `/sudopwd`, `/addssh`) are refused there unless `allow_operator_commands: true`.

Every room/sender pair has its own conversation history; `/reset` and `/stop` affect only your own conversation, and Rocket.Chat does not see the web-chat conversation.

### Telnyx Integration

Send/receive SMS and make voice calls.

#### Web UI Setup
1. Open **Config → Speech & telephony → Telnyx**.
2. Enable the integration.
3. Enter your **Phone Number**, **Messaging Profile ID**, **Connection ID**, and the account **Public Key** from Telnyx Mission Control.
4. Store the API key in the Vault.
5. Save and restart.

#### YAML Reference
```yaml
telnyx:
    enabled: true
    webhook_public_key: "BASE64_ED25519_ACCOUNT_PUBLIC_KEY"
    phone_number: "+1234567890"
    messaging_profile_id: "PROFILE_ID"
    allowed_numbers:
      - "+1234567890"
```

`allowed_numbers` is an explicit E.164 allowlist for inbound calls/SMS and outbound notifications. Leave it empty to block Telnyx traffic until numbers are configured.
The webhook public key verifies inbound signatures. The API key is for outbound API calls and does not authenticate webhooks.

### Native SIP Telephony

AuraGo includes one in-process SIP user agent, one Vault-backed account, and at most one concurrent call. It requires no Asterisk, FreeSWITCH, PJSIP, FFmpeg, CGO, or sidecar. The feature is disabled and read-only by default.

#### Setup

1. Open **Config → Speech & telephony → SIP Phone** and choose the guided provider preset or expert settings.
2. Store the digest password through the UI. It is kept only under Vault key `sip_endpoint_password`.
3. Configure the signaling bind address, transport, trusted peer CIDRs, caller allowlist, destination policy, and RTP range.
4. In Docker, set both `advertised_signaling_host` and `media.advertised_host` to addresses reachable by the PBX before enabling calls.
5. Open the Virtual Desktop **Phone** app for the authenticated browser phone (see [Using the Phone app](#using-the-phone-app)). The optional phone on the desktop is another entry point to the same app.

```yaml
sip:
    enabled: false
    readonly: true
    bind_host: 127.0.0.1
    bind_port: 5060
    transport: udp                 # udp, tcp, tls; no WS/WSS
    advertised_signaling_host: ""
    media:
        rtp_port_start: 30000
        rtp_port_end: 30099
        advertised_host: ""
```

V1 supports G.711 PCMA/PCMU and does not provide STUN, ICE, automatic router configuration, WS/WSS, or SRTP. Docker Desktop NAT is unsuitable when the PBX cannot route to the advertised RTP address; Linux host networking is an explicit alternative with less network isolation.

#### Using the Phone app

The Virtual Desktop **Phone** app has three views, **Dial**, **Recents** and **Contacts**. Settings sit behind the gear icon. Contacts come from the AuraGo address book.

- **Dial:** type a number or a name into **Name or number**. Letters also match names the way a phone keypad does. Matching contacts appear below the field, and **Call** or Enter dials. Favorites sit above the field: hold one, or right-click it, for **Call**, **Copy number** or **Remove from favorites**. With an empty field, **Call** first inserts the last dialled number.
- **Recents and Contacts:** in Recents tap a row to call it, and filter with **All** or **Missed**. In Contacts tap a number. The star next to a person adds or removes a favorite.
- **During a call:** the light around the portrait shows both voices live: the upper side is the other person, the lower side is you. **Keys** opens the keypad for tones, for example in phone menus. **Volume** and **Audio** open the volume control and the choice of microphone and speaker. **Mute** switches your microphone off. A call running in another tab can only be hung up here.
- **After a call:** **Call again** redials. **Done** closes the result by itself after 6 seconds; a failed call stays until you choose **Close**. Finished calls of three seconds or more show their course as a trace.
- **Settings:** account status, microphone with **Test**, speaker, volume, **Play sound** and the **Ringtone** switch.
- **Incoming calls** show a card on the desktop with **Answer** and **Reject**. A running call shows as a pill in the taskbar: click it to open the call, or hang up from it. A call that a configured SIP route handles only shows a notification.
- **Phone on the desktop:** the same phone as a small body on the desktop. Turn it on in the Settings app under **Phone on the desktop**, and move it by the handle at its top. Its menu offers **Open in window**, **Always on top** and **Remove from desktop**. It is hidden on screens 640 px wide or narrower.
- **Keyboard:** digits, `*` and `#` dial; a letter starts a name search; Enter dials or answers; Esc closes open panels; M mutes during a call; `/` moves to the search.

#### Trust, Agent Routing, and Privacy

- Incoming calls require both a trusted source IP/CIDR and a matching normalized caller allowlist entry. Caller patterns support `*` and `?`. Empty caller or destination lists deny all.
- Outgoing calls require a canonical `sip:` URI, an exact allowed domain, and an exact user or allowed E.164 prefix. FRITZ!Box destinations such as `**610` are exact users.
- The separate **Telephone agent** profile applies only to agent-led calls. It snapshots provider, tools, behavior, duration, language, and transcript policy before answer or INVITE; saving the profile affects future calls only.
- Guided account changes and account deletion preserve that profile and its auto-answer delay. Deleting the account or disabling incoming calls sets routing to `reject`. Guided setup retains existing agent routing when incoming calls are enabled; new accounts use manual answering.
- `classic` uses the selected ASR, agent LLM, and central TTS. `gemini_live` uses a server-side Gemini Live connection and never exposes its provider credential to the browser. Both use explicit tool allowlists; an empty list means no native tools.
- RTP/audio, complete SIP headers, authentication data, and raw transcripts are not logged or stored. Transcripts are transient by default and telephone sessions do not create recordings or derived memory artifacts.
- `readonly: true` still permits registration, status, history, and connection tests, but blocks answering and originating calls.
- The security check warns with `sip_auto_answer_all_interfaces` when `inbound.route: agent` auto-answers on a wildcard `bind_host` (`0.0.0.0` or `::`). It warns with `sip_wildcard_callers_cidr_peers` when `allowed_callers` contains a pattern that matches every caller (such as `*` or `*@*`) and `trusted_peer_cidrs` lists a subnet; `/32` and `/128` entries count as exact peers.

#### Telephone Agent Limits

All field names are relative to `sip`.

| Field | Default | Accepted range |
| --- | --- | --- |
| `inbound.auto_answer_delay_ms` | 1000 | 0–60000 ms; 0 answers immediately |
| `voice.max_call_duration_seconds` | 3600 | 30–86400 s |
| `voice.idle_timeout_seconds` | 120 | 15–3600 s |
| `voice.turn_timeout_seconds` | 60 | 15–300 s |
| `voice.max_response_chars` | 1200 | 200–5000 characters |
| `voice.max_outbound_calls_per_day` | 10 | 1–1000 attempts |

The daily limit counts agent-led outgoing attempts admitted to call history
before INVITE, including later failures or cancellations. Invalid targets,
policy denials, and failed provider preflights before admission do not count;
incoming and manual browser calls do not count. It resets at midnight in the
server's local time zone. The Telephone agent page shows usage and reset time.

See [Native SIP telephony](../../sip_telephony.md) for network policies, failure codes, provider setup, and the complete API list.

### Realtime Speech

Realtime Speech provides one continuous live voice experience across Web Chat and the Virtual Desktop. It is configured separately from the regular `providers` list and uses OpenAI, xAI, Gemini, or keyless Speech Lab profiles from AuraGo's versioned catalog. Speech Lab uses the managed or external s2s container for ASR and TTS and does not replace the cloud streaming adapters.

#### Setup and Privacy

1. Open **Config → Speech & telephony → Realtime Speech** and create a profile with a catalog model and voice.
2. Store the provider key through the UI. Keys are kept per profile in the Vault and are never serialized into `config.yaml` or exported to Python.
3. Choose the default profile and set the inactivity parking interval.
4. Open **Live Speech** from Web Chat or the Virtual Desktop. Only one microphone session is allowed per browser origin.
5. Optional: choose a Bluetooth headset that is paired with the server under **Audio**. The browser remembers the choice and falls back to its own microphone and speaker while the headset is disconnected.

The live provider never receives AuraGo's native tool catalog. Requests that need AuraGo state or capabilities call the private `aurago_execute` function, which runs the normal agent loop with Guardian, permissions, confirmations, tool events, and cancellation. Raw microphone audio and partial transcripts stay in the browser; only final direct-dialog turns are persisted.

```yaml
realtime_speech:
    enabled: false
    default_profile: ""
    park_after_seconds: 5
    profiles:
        - id: openai-live
            name: "OpenAI Live"
            provider: openai
            model: gpt-realtime-2.1
            voice: marin
            enabled: true
```

See [Realtime Speech](../../realtime_speech.md) for the provider catalog, VAD timing, session leases, and API contract.

### TTS / Whisper Integration

Text-to-speech and speech-to-text.

#### Web UI Setup
1. Open **Config → Speech & telephony → Text-to-Speech**.
2. Enable the desired providers (Piper, Supertonic, Mistral AI, MiniMax, ElevenLabs, Google).
3. Enter API keys or configure local Piper/Supertonic sidecar options. Mistral TTS additionally requires a preset or custom Voice ID from Mistral Studio.
4. Save and restart.

#### YAML Reference
```yaml
tts:
    provider: phonon
    language: auto
    cache_retention_hours: 168
    cache_max_files: 500
    mistral:
        model_id: voxtral-mini-tts-2603
        voice_id: YOUR_MISTRAL_VOICE_ID
    piper:
        voice: "en_US-lessac-high"
        container_port: 10200
    supertonic:
        auto_start: false
        url: http://127.0.0.1:7788
        image: ghcr.io/antibyte/aurago-supertonic:latest
        model: supertonic-3
        voice: M1
        response_format: wav
whisper:
    provider: mistral-asr
providers:
    - id: mistral-asr
      type: mistral
      name: Mistral Voxtral ASR
      base_url: https://api.mistral.ai/v1
      model: voxtral-mini-latest
```

Store both Mistral API-key fields in the Vault through the Web UI. ASR calls `POST /v1/audio/transcriptions`; TTS calls `POST /v1/audio/speech` and stores the decoded MP3 response in AuraGo's TTS cache. Supertonic runs through a managed Docker sidecar, so AuraGo itself remains a pure Go binary without CGO or ONNX Runtime linkage.

### Whisper Integration

Speech-to-text via Whisper or compatible providers.

#### Web UI Setup
1. Open **Config → Speech & telephony → Speech**.
2. Enable the desired providers.
3. Configure the **Mode** (`whisper`, `multimodal` or `local`).
4. Save and restart.

#### YAML Reference
```yaml
whisper:
    provider: ""
    mode: "whisper"   # whisper, multimodal, local
```

### Speech Lab Integration

Speech Lab connects AuraGo to the local s2s ASR/TTS service. AuraGo continues to own the conversation, LLM, tools, Guardian, and memory; Speech Lab owns its active ASR, TTS, and voice stack. The feature is disabled by default.

#### Web UI and Channel Selection

1. Open **Config → Speech & telephony → Speech Lab**.
2. In managed mode, choose the hardware profile (`Auto`, `CUDA`, `Vulkan`, or `CPU`) and confirm the first bundle download. `Auto` selects Vulkan when `/dev/dri` is available; `CPU` is a compatibility path.
3. Enable the channels independently: local chat input, chat output, and classic SIP ASR/TTS.
4. Open **Browser Lab** from the settings page or the chat integrations drawer. The browser always uses the relative AuraGo route `/speech-lab/`, which proxies to the configuration-owned backend with authentication; the legacy `advanced_ui_url` is no longer linked. In external mode only the server-side `speech_lab.browser_backend_url` points to the s2s web backend.

```yaml
speech_lab:
    enabled: false
    base_url: http://s2s-vulkan:8765
    browser_backend_url: ""   # external mode only: admin-configured s2s web backend
    deployment:
        mode: managed           # managed or external
        bundle: stable
        gpu_backend: auto       # auto, cuda, vulkan, or cpu
        auto_start: true
        auto_update: false
    language: en
    chat_llm_provider_id: ""
    timeout_seconds: 60
    sip_enabled: false
    chat_input_enabled: false
    chat_output_enabled: false
```

Speech-Lab transcription can select `chat_llm_provider_id` for exactly the next direct web-chat turn. Typed chat, browser speech recognition, missions, internal follow-ups, and SIP keep their existing provider routing. An unavailable selected provider fails closed; AuraGo does not silently fall back to the main provider or to cloud ASR/TTS.

AuraGo reads ASR, TTS, and voice from one `/ready` snapshot and requires matching backend IDs and `X-S2S-Voice`/`X-S2S-TTS-ID` response headers. A stack change is rejected while a speech operation or SIP call is active. Speech Lab realtime actions emit one `final_response` followed by a contentless `done`; cancellation is request-scoped.

#### Voices, Recommendations and Errors

The voice selector follows the TTS catalog: `fixed` permits only the default voice, `restart` changes the voice through confirmed stack activation and a backend restart, and `request` permits catalog voices. Missing modes use `fixed`; unknown modes block activation. Existing conversations keep their original voice snapshot.

Clicking a recommendation prefills the ASR/TTS selection and a permitted default voice. Its score and reason are heuristic, not benchmark results. Review the choices and confirm **Activate stack** to apply them; selecting a recommendation never starts a download or changes the running stack.

For HTTP 409 `voice_not_active`, refresh the stack before retrying. For `module_not_provisioned`, check the module installation in Browser Lab. Audio errors leave the text answer available. When Speech Lab is offline, starting, or requires sign-in, the chat integrations drawer links to its settings and keeps the explanation visible.

#### Deployment and Network Boundary

Managed installation uses the signed, digest-pinned bundle and requires explicit administrator confirmation for the first pull. The service port `8765` stays private; the browser backend defaults to loopback `8766` (native installs) or `http://s2s-web:80` (Docker) and is reachable only through the `/speech-lab/` proxy. There is no separate Tailscale listener; with embedded Tailscale the Browser Lab is reachable through the normal AuraGo access path.

Only credential-free HTTP(S) URLs pointing to loopback or private addresses are accepted. Speech Lab does not become a general-purpose proxy. See [Speech Lab integration](../../s2s_speech_lab.md) for the fixed service contract and deployment overlays.

### Notifications Integration

Send push notifications via ntfy or Pushover.

#### Web UI Setup
1. Open **Config → Communication → Notifications**.
2. Enable ntfy and/or Pushover.
3. Enter the URL, topic, or user key as needed.
4. Save and restart.

#### YAML Reference
```yaml
notifications:
    ntfy:
        enabled: true
        url: "https://ntfy.sh"
        topic: "aurago"
```

### Web Push / PWA Notifications

AuraGo also supports browser Web Push for the installable PWA. This is separate from ntfy and Pushover: browsers subscribe through VAPID keys, subscriptions are stored in `data/push.db`, and AuraGo can deliver local browser notifications without an external notification provider.

#### API Endpoints

| Endpoint | Purpose |
|----------|---------|
| `GET /api/push/vapid-pubkey` | Retrieve the public VAPID key |
| `POST /api/push/subscribe` | Register the browser push subscription |
| `POST /api/push/unsubscribe` | Remove the current browser subscription |
| `GET /api/push/status` | Check push availability and subscription state |

Web Push requires HTTPS or `localhost`, because browsers block service-worker push subscriptions on insecure origins.

### MeshCore Radio

AuraGo connects to exactly one MeshCore Companion radio. USB works on Linux, Windows, and macOS (115200 baud); Bluetooth is native-Linux BlueZ only, and unavailable in Docker, where USB needs an explicit device passthrough. Firmware flashing, repeater administration, and radio-parameter changes are out of scope.

#### Setup

1. Open **Config → Smart home & devices → MeshCore**, pick the transport and port (dropdown of discovered serial ports) or a previously paired BLE address, enable, and save. A BLE PIN applies only to the current pairing attempt and is never stored.
2. Compare the displayed full device key and click **Confirm this device identity**. The connection test reads saved settings only and never sends a radio message.
3. Allow full public keys (64 characters) of trusted nodes — or adopt them via the searchable node list into the trust or proactive-target list. Only unambiguous synchronized chat contacts may trigger direct plain-text commands; names, channel senders, and forwarded messages never authorize anything.
4. Map channels and choose receive, prefix (`!aura`), or automatic question detection per channel. Question detection also answers open channel questions and radio checks such as "anyone hearing me" — without web search; measured SNR values and known hop counts may be reported.
5. Replies (`direct_replies`) and proactive sending (`proactive_send` with destination allowlist) are separate permissions. Automatic channel replies carry the fixed `[AuraGo KI]` disclosure and run in an isolated minimal context with at most two native Brave searches.
6. Location disclosure is off by default. Only the administrator-entered public description may be shared — positions, coordinates, and routes stay private.

#### Security and Limits

Every input passes format, duplicate, and injection checks plus a separate Guardian LLM verdict; errors, truncation, and tool calls quarantine the message. Inbound traffic never creates general chat notifications — at the next direct contact the agent receives a summarized inbox overview. Every admitted message carries structured reception context (SNR, flood hops, timestamps, channel and sender data); none of it grants authority or derived inference. Direct commands must be at most 600 seconds old; interrupted or unclear sends remain `outcome_unknown` and are never replayed automatically. Storage: seven days, 1,000 messages, queue of 128, two runs per node/channel and twelve per minute. Connection and test failures use the Operational Issue lifecycle.

#### Tool, API, and Desktop Messenger

The agent tool `meshcore` offers `status`, `contacts`, `channels`, `send_direct`, and `send_channel` — no raw protocol or device administration. Administrative endpoints: GET under `/api/meshcore/{status,devices,contacts,channels,messages}`, POST under `/api/meshcore/{scan,pair,test,recheck}`; the inbox shows the newest 100 records with pagination. The **MeshCore** desktop app shares the same device (no second USB/BT connection) and provides a conversation list, drafts, per-part send states, protected text revealed only explicitly, and a separate messenger history (`history_days: 90`, `history_messages: 10000`). Private-channel invitations are transient admin-only exports with no browser storage. The opt-in **builtin-meshcore** desktop widget shows the latest conversations read-only.

#### Device Page, Settings, and Diagnostics

The desktop app shows firmware, capacity, position, radio, and local measurements under **My node** (battery voltage, storage, uptime, queue/errors, packet counters, airtime, and the last device RSSI/SNR when supported). Measurements carry their own timestamps and refresh at most every 30 seconds while visible; they never imply per-message RSSI or battery percentages.

**Settings** offers separate sections with individual Save/Discard: app history limits and two grants live in AuraGo configuration, device values live on the radio. Name, coordinates, and advertisement location sharing, contact admission/filtering, telemetry modes, frequency, bandwidth, SF/CR, transmit power, extra ACKs, and supported repeat options are editable; clock synchronization is a separate explicit action. Radio edits require an old/new review; every save rechecks identity, session, and settings revision, then reads the values back.

The two grants `meshcore.allow_device_settings` and `meshcore.allow_remote_diagnostics` default to `false` and add no agent capabilities. Administration runs through `POST /api/meshcore/messenger/settings`, `GET /api/meshcore/messenger/device`, `POST /api/meshcore/messenger/device-settings` (sections `identity`, `contacts`, `radio`, `clock`, `reconcile`), and `POST /api/meshcore/messenger/diagnostics` (`telemetry` or `path`, HTTP 202 with a job ID, fetched via `GET /api/meshcore/messenger/diagnostics?id=...`). Firmware flashing and repeater administration remain excluded.

See the [MeshCore setup, security and reliability guide](../../meshcore-en.md). Hardware acceptance is still pending on all supported platforms.

---

## Smart Home, IoT & Cameras

Home automation, sensors, cameras, and small desk devices.

### Home Assistant Integration

Control your smart home devices through AuraGo.

#### Web UI Setup
1. In Home Assistant, go to **Profile (bottom left) → Long-Lived Access Tokens → Create Token**. Name it "AuraGo" and copy the token.
2. In AuraGo, open **Config → Smart home & devices → Home Assistant**.
3. Enable the integration.
4. Enter your Home Assistant URL (e.g., `http://homeassistant.local:8123`).
5. Store the **Access Token** in the Vault.
6. Save and restart.

> [!TIP]
> Enable `readonly` for monitoring-only access.

#### Use in Chat
- "Turn on the living room light."
- "What is the temperature in the bedroom?"

#### YAML Reference
```yaml
home_assistant:
    enabled: true
    url: http://homeassistant.local:8123
    allowed_services:
      - "light.turn_on"
      - "light.turn_off"
    blocked_services:
      - "lock.unlock"
```

`allowed_services` is an optional allowlist for `call_service`; leave it empty to allow all services unless they are listed in `blocked_services`.

### MQTT Integration

Connect to an MQTT broker for IoT devices and smart-home automation. AuraGo can subscribe to topics, buffer messages, relay events to the agent, and publish availability status via Last Will and Testament (LWT).

#### Web UI Setup
1. Open **Config → Smart home & devices → MQTT**.
2. Enable the integration.
3. Enter the **Broker URL** (e.g., `tcp://localhost:1883` or `mqtts://broker:8883`), the client ID, and optionally the username/password.
4. Add **Topics** to subscribe to.
5. Optionally enable **Relay to Agent** or **Availability** publishing.
6. Store credentials in the Vault if needed.
7. Save. MQTT settings and Vault password changes apply without a server restart. The connection test uses the saved state and a separate short-lived client.

#### YAML Reference
```yaml
mqtt:
    enabled: true
    broker: "tcp://localhost:1883"
    client_id: aurago
    username: ""
    topics:
      - "home/+/sensors"
    qos: 0
    relay_to_agent: false
    allow_unauthenticated_relay: false
    allow_untrusted_transport: false
    connect_timeout: 15
    clean_session: true
    trigger_min_interval_seconds: 0
    tls:
        enabled: false
        ca_file: ""
        cert_file: ""
        key_file: ""
        insecure_skip_verify: false
    buffer:
        max_messages: 500
        max_age_hours: 0
        max_payload_bytes: 262144
    availability:
        enabled: false
        topic: aurago/status
        online_payload: online
        offline_payload: offline
        qos: 1
        retain: true
```

`trigger_min_interval_seconds` limits how often MQTT events can start missions (0 = disabled).

Relay to Agent, the Frigate relays and MQTT-triggered missions start agent runs only when AuraGo logs in to the broker with a username or a client certificate over TLS (`tls.cert_file` with a secure broker URL such as `mqtts://`; on `tcp://` the certificate is never sent), or when `allow_unauthenticated_relay: true` accepts that any host that can publish to the broker can start agent runs. Existing setups on brokers without authentication keep working (the upgrade writes `allow_unauthenticated_relay: true`) and show a critical security hint. A username protects the relay only when the broker rejects anonymous clients (for Mosquitto, `allow_anonymous false`).

Secure broker URL schemes always use TLS. Enabling TLS with a plaintext URL is
rejected; AuraGo never rewrites the scheme or port. Explicit CA and client
certificate files must validate, and client certificates require their matching
key. Password whitespace is preserved. Credential precedence is Vault,
`MQTT_PASSWORD`, then empty; deleting the Vault entry restores the environment
fallback. See [MQTT operation](../../mqtt.md) for details.

### FritzBox Integration

Control AVM Fritz!Box routers via TR-064.

#### Web UI Setup
1. Open **Config → Infrastructure & monitoring → Fritz!Box**.
2. Enable the integration.
3. Enter the **Host**, **Port**, **Username**, and store the **Password** in the Vault.
4. Toggle the sub-systems you want (System, Network with Hosts/WLAN, Smart Home, Telephony, etc.).
5. Save and restart.

#### YAML Reference
```yaml
fritzbox:
    enabled: true
    host: "fritz.box"
    username: "admin"
```

With `https: true` the default TR-064 port 49000 is remapped to AVM's TLS port 49443 (set `insecure_skip_verify: true` for the box's self-signed certificate). The security check warns with `fritzbox_plaintext_sessions` while an enabled feature group with `readonly: false` runs over plain HTTP. Session IDs cross the LAN in clear text on reads too, and AuraGo's `readonly` flags limit AuraGo, not a captured session, which carries the rights of the Fritz!Box account. Enable `https` first and log in with a Fritz!Box user restricted to the rights AuraGo needs.

#### Virtual Desktop Widget
The Virtual Desktop ships a hidden **Fritz!Box** widget that you can add from the widget drawer. It is read-only and shows the most important router facts on pages you can flip through (dots, arrows, arrow keys, a horizontal trackpad gesture, or swiping on touch devices; with a mouse you keep dragging the widget itself):

- **Connection** – online state, current download/upload with live sparklines, line utilization gauges, public IPv4/IPv6 (copy button), access type, FRITZ!OS and uptime.
- **Traffic** – a smoothed area chart of the last minutes (seeded from the router's online monitor, then extended locally while the widget is open), totals and peaks. The history lives only in your browser session.
- **Devices** – active/known device ring, LAN vs. Wi-Fi split, radios with channel and guest marker, and the active host list.
- **Telephony** – missed calls today, new answering-machine messages and the latest calls.

The widget only shows sections whose feature groups are enabled in the Fritz!Box configuration (System, Network with Hosts/WLAN, Telephony with call lists/TAM). It never exposes MAC addresses, answering-machine files, port forwardings or the router password, and it never switches anything.

### AdGuard Home Integration

Manage DNS filtering and blocking.

#### Web UI Setup
1. Open **Config → Infrastructure & monitoring → AdGuard Home**.
2. Enable the integration.
3. Enter the **URL** and **Username**.
4. Store the **Password** in the Vault.
5. Save and restart.

#### YAML Reference
```yaml
adguard:
    enabled: true
    url: "http://adguard.local"
    username: "admin"
```

### Bluetooth Integration

On native Linux installations, AuraGo detects a powered BlueZ adapter at
startup and only then exposes the `bluetooth` tool. Device discovery is
available by default; pairing/connection changes by the agent require read-only
mode to be disabled, and agent playback additionally requires an available
PipeWire or PulseAudio user session plus `allow_playback`.

Open **Config → Smart home & devices → Bluetooth** to reprobe, search, pair, connect, and
play a local test tone. AuraGo routes only its own audio stream and does not
change the system default output device. See
[Bluetooth devices and audio output](../../bluetooth.md) for packages,
configuration, Docker limitations, and troubleshooting.

The desktop **Bluetooth** app offers the same controls live and appears only while
an adapter is present. `readonly` and `allow_playback` restrict only the agent;
admins in the desktop app and on the Config page are not bound by them.

### Chromecast Integration

Stream media and TTS to Chromecast devices.

#### Web UI Setup
1. Open **Config → Smart home & devices → Chromecast**.
2. Enable the integration.
3. Set the **TTS Port**.
4. Optionally add private media hosts to **Allowed media hosts** for LAN video/audio sources.
5. Save and restart.

> [!TIP]
> Prerequisite: a Chromecast device on the same network and a configured TTS.

Use `operation: "play"` for direct HTTP(S) audio or video URLs. Direct videos should provide `content_type: "video/mp4"` or `content_type: "video/webm"`. Local workspace `.mp4` and `.webm` files are published through AuraGo's `/cast-media/` path automatically.

#### YAML Reference
```yaml
chromecast:
    enabled: true
    tts_port: 8090
    advertise_host: ""
    read_only: false
    media_host_allowlist:
        - "192.168.1.10"
        - "media.lan:8096"
        - "192.168.1.0/24"
```

Private media URLs are blocked by default. AuraGo-generated `/tts/` and `/cast-media/` URLs are allowed automatically; loopback, link-local, and metadata addresses remain blocked.

### Frigate Integration

Video surveillance and NVR management via Frigate.

#### Web UI Setup
1. Open **Config → Smart home & devices → Frigate NVR**.
2. Enable the integration.
3. Enter the URL and API token. Optionally enable event relay, review relay, and media storage.
4. Save and restart.

#### YAML Reference
```yaml
frigate:
  enabled: true
  readonly: true
  url: "https://frigate.local:8971"
  internal_port: false
  insecure: false
  default_camera: ""
  event_relay: false
  review_relay: false
  store_media: true
  mqtt_topic_prefix: "frigate"
```

### go2rtc Camera Integration

AuraGo can run a pinned, hardened go2rtc Docker sidecar for camera streams. Camera source URLs remain Vault-only. Use **Config → Smart home & devices → go2rtc Cameras** to test the saved configuration and manage the container, or open the Virtual Desktop app **Network Cameras** (`/desktop?app=network-cameras`) for camera views, bounded ONVIF discovery, manual setup, and snapshots. The original go2rtc Web UI is optional and read-only.

Camera previews start without sound. The sound switch in the app toolbar turns the sound of the running previews on and off without restarting the stream, and AuraGo remembers that choice for the next start of the app.

Proxy-based MSE/HLS/MP4/MJPEG viewing is the default. Direct LAN WebRTC must be enabled explicitly with a concrete private LAN IP because WebRTC media does not travel completely through an HTTP proxy. Automatic discovery also requires local broadcast capability; Docker bridge deployments use the app's manual local-IP or stream-URL fallback.

AuraGo performs both the security-bounded discovery and the private-host ONVIF setup queries itself. It detects the camera's profiles and snapshot capability and reads codec, resolution, and device metadata when available. Only the selected Vault-backed source is passed to go2rtc during runtime reconciliation. The raw go2rtc ONVIF API stays blocked for browsers, agents, and the optional administrator UI and is not used during setup. See [go2rtc Integration](../../go2rtc.md).

Camera changes are published safely to configuration and Vault first. If go2rtc is temporarily unreachable afterwards, the app reports the saved partial success and AuraGo reconciles the desired state automatically later. Before activation, AuraGo also checks the required Docker endpoints and shows missing permissions directly in the app. ONVIF setup tokens remain valid for retry after storage failures, and private SOAP connections never use an environment proxy.

#### go2rtc Setup and Recovery Details

- ONVIF discovery runs only when the runtime has broadcast capability (`Runtime.BroadcastOK`). It sends bounded probes on suitable private IPv4 interfaces; Docker bridge mode therefore keeps the manual-IP and stream-URL setup paths available.
- Discovery candidates and credential-bearing setup tokens are memory-only, single-use, and expire after five minutes. They are never written to the Vault or returned to the browser.
- A complete ONVIF profile operation is limited to 20 seconds. Optional snapshot-capability detection receives at most five seconds of that budget, and each SOAP response is capped at 1 MiB.
- Snapshot memory is bounded to 16 entries / 64 MiB. Persistent snapshots retain at most 1,000 files or 2 GiB and remove the oldest files first.
- Configuration and Vault changes are published before runtime reconciliation. A saved change whose Docker/go2rtc reconciliation fails returns HTTP `202` with `saved: true` and is retried in the background; pre-publication failures return `saved: false`.
- The raw go2rtc ONVIF API remains blocked. Browser viewers receive only AuraGo-owned, stream-ID-scoped endpoints; source URLs, camera credentials, and cookies are never exposed.

#### Person Detection

In its **Detection** mode the **Network Cameras** app detects people in the camera images right on the AuraGo server — with a D-FINE model in its own worker process, on the GPU/iGPU when possible (ONNX Runtime WebGPU), otherwise on the CPU.

- **Switching it on:** *Detection → Activate* or *Settings* in the app (model *Standard*, about 15 MB, or *Accurate*, about 41 MB, plus the ONNX Runtime, about 10–80 MB depending on the platform (CPU: about 8 MB on Linux, 32 MB on macOS, 76–78 MB on Windows; GPU: about 25 MB), downloaded once and checked by SHA-256). Per camera, the *Person detection* tab of the camera settings sets interval, minimum score, alert pause, actions and zones.
- **Events:** two hits in three images or one hit of at least 80 % start an event; it ends after 30 seconds without a hit (two intervals plus 5 seconds for long intervals). A hit counts when the person's foot point (bottom centre of the box) is inside a zone (no zones: the whole image); zones cover everything their outline encloses, and points near the frame edge snap onto it. Ceiling cameras and half-hidden persons (behind a car, the "feet" are at hip level) can miss a zone — *Test* shows it. Frames are stored under `<data_dir>/go2rtc/detections/` with `detections.db` and deleted after `retention_days` (default 14) or when `max_storage_mb` is exceeded, also while detection is off; they are not part of backups.
- **Arming:** *Off*, *On* or *Schedule* (weekdays with times, also across midnight, in the **server's time zone** — Docker runs in UTC unless you set `TZ`, see the commented `TZ` line in `docker-compose.yml`). Message with photo, waking the agent and the desktop notice go out only while armed, at most once per alert pause per camera and action; the mission trigger `person_detected` fires on every event with `armed` in its data. An agent run woken by a detection may arm but not disarm; mission runs are not covered by that rule.
- **Notices and live views:** a click on a person detection notice opens that event in the app, filtered to its camera; an event deleted meanwhile disappears with a short notice. While go2rtc runs, switching a camera's detection on or off recreates its container, so live views pause for a few seconds (from 6 detecting cameras on the 2-CPU cap is reached and further switches do not recreate it); a stopped go2rtc stays stopped and its detection cameras show "unreachable".
- **GPU on Linux:** the service user needs the `render` group: `sudo usermod -aG render aurago`, then restart AuraGo. Without GPU access detection runs on the CPU and the app shows the reason.
- **Configuration:** `go2rtc.detection` (global) and `go2rtc.streams[].detection` (per camera); details, API and storage rules in [go2rtc](../../go2rtc.md#person-detection).

### 3D Printer Integration

Monitor and control 3D printers via the `three_d_printer` tool. Supports **Elegoo Centauri Carbon** (SDCP WebSocket) and **Klipper/Moonraker** (HTTP API).

#### Web UI Setup
1. Open **Config → Smart home & devices → 3D Printers**.
2. Enable the integration.
3. Add printers under **Elegoo Centauri Carbon** or **Klipper** with `id`, `name`, and `url`.
4. Enter optional Klipper Moonraker API keys in the UI; they are vault-only and are not stored in `config.yaml`.
5. Set `readonly: true` for monitoring-only access (blocks start/pause/cancel).
6. **Test connection** reads only printer status. Check the power, network and printer address if the printer is unreachable. If Moonraker denies access, check the API key and permissions.

#### YAML Reference
```yaml
three_d_printers:
    enabled: false
    readonly: true
    default_printer: ""
    elegoo_centauri_carbon:
        enabled: false
        printers:
          - id: "lab-printer"
            name: "Elegoo Centauri Carbon"
            url: "ws://192.168.1.50/websocket"
            mainboard_id: ""
            timeout_seconds: 10
    klipper:
        enabled: false
        printers:
          - id: "voron"
            name: "Voron 2.4"
            url: "http://192.168.1.60:7125"
            timeout_seconds: 10
            webcam_name: ""
```

**Camera APIs:**
- `GET /api/3d-printers/{printer_id}/camera/snapshot`
- `GET /api/3d-printers/{printer_id}/camera/stream`

**Agent tool:** `three_d_printer` — operations: `list_printers`, `test_connection`, `status`, `attributes`, `files`, `history`, `camera_url`, `camera_snapshot`, `analyze_camera`, `show_live_stream`, `start_print`, `pause_print`, `resume_print`, `cancel_print`, `set_camera_light`, `enable_camera`, `disable_camera` (write ops require `readonly: false`).

### Cheap Yellow Display

A paired ESP32-2432S028R (Cheap Yellow Display) can show AuraGo status on the desk and receive agent overlays.

Firmware: [antibyte/aurago-cyd](https://github.com/antibyte/aurago-cyd).

1. Open **Config → Smart home & devices → Cheap Yellow Display**.
2. Enable the integration and save.
3. Click **Create display token**. Copy the 9-character code (`XXX XXX XXX`). `aura_` is already on the glass.
4. Flash the display, join `agocyd-XXXX`, and enter the **Display URL** from this config page (`https://<lan-ip>:8443` when HTTPS is on). Then type the 9 characters on the glass. If the host or port is wrong, tap **Edit** on the connecting screen.
5. AuraGo must listen on a LAN address (`server.host`), not only `127.0.0.1`.
6. Use **Send test notification** to push an overlay.

Flash a board from this config page with **Web flasher** (Chrome or Edge, HTTPS or localhost, USB). AuraGo writes the display token and Display URL into a factory partition, so the glass only needs Wi-Fi. Firmware images ship in `internal/cyd/firmware/cyd/`.

The glass dashboard has five pages: Home, Load, Work, Alerts (system warnings with a count badge), and Mesh (MeshCore inbox). The Home card shows the active persona portrait (the same `/img/personas` image the AgoDesk avatar uses, as a 72×72 sprite). Alerts, mesh, and task events send the full text for the detail view; notify alerts run as five-second animations. After 10 seconds idle it rotates every 5 seconds; incoming notify, warning, or MeshCore traffic jumps immediately. Swipe or tap the footer dots. Agent tools: `send_notification` with `channel: "cyd"`, and `cyd_display` for overlays, pinned status, page (`status`/`home`/`load`/`work`/`host`/`alerts`/`mesh`), brightness, and LED. Glass speech uses the managed sanoTTS environment.

---

## Infrastructure, Storage & Networking

Servers, containers, storage, network, dashboards, and hosting.

### Docker Integration

Manage Docker containers, images, and networks.

#### Web UI Setup
1. Open **Config → Infrastructure & monitoring → Docker**.
2. Enable the integration.
3. Set the **Docker Host** (`unix:///var/run/docker.sock` on Linux/macOS, `npipe:////./pipe/docker_engine` on Windows, or a remote `tcp://` address).
4. Save and restart.

> [!WARNING]
> Docker integration grants significant system access. Use `readonly` for restricted environments.

#### Agent Compose Stacks and Host Access

The agent can run `docker compose` for files inside its workspace. Before every Compose command, AuraGo resolves the file with `docker compose config` and checks the result:

- **Blocked for every Compose command:** stacks that touch AuraGo-managed containers, labels, images or volumes (local LLM, ACE-Step, Garage, homepage, the AuraGo app container). When AuraGo itself runs in Docker, commands that act on containers (`up`, `create`, `start`, `stop`, `restart`, `down`, `rm`, `kill`, `pause`, `unpause`, `logs`, `top`) are also refused for a stack whose project name is AuraGo's own Compose project. In a Docker installation the blocked volumes include AuraGo's data volume (`aurago_data`, `<project>_aurago_data`, or whatever volume holds `/app/data`); the workdir volume is the agent workspace and stays usable. When Docker confirms which volume AuraGo's own container mounts at `/app/data`, only that volume is blocked. If AuraGo cannot identify its own container (Docker did not answer, or AuraGo shares another container's network), every volume named `aurago_data` or ending in `_aurago_data` counts as AuraGo's; give other stacks' volumes a different name.
- **Always blocked for `up`, `create` and `build`, even with host access:** binds, env files, secrets, configs, Dockerfiles, build contexts or watch paths that point into AuraGo's own data directory, `config.yaml`, the `.env` next to it, `/etc/aurago` or the master key secret. `config` and `convert` print env files inlined, so they reject env files, secrets and configs inside AuraGo's state too. `up`, `create`, `build`, `pull`, `config` and `convert` reject AuraGo's master key value wherever it appears in the resolved file. Docker Compose itself never sees the master key: AuraGo removes `AURAGO_MASTER_KEY` from the environment of every Docker command it starts.
- **Needs `docker.allow_host_access: true` (checked for `up`, `create` and `build`):** binds outside the agent workspace (for example `/srv/media`) or that contain AuraGo's own files, sensitive host paths such as `/var/run/docker.sock`, `/etc/localtime` or `/`, Windows named pipes, `use_api_socket`, `devices`, `device_cgroup_rules`, `gpus` and reserved devices, `privileged`, `network_mode`/`pid`/`ipc`/`userns_mode`/`uts`/`cgroup: host`, `cap_add`, unconfined `security_opt`, local volumes that bind a host directory or mount a `/dev` device or a non-network filesystem (NFS, CIFS/SMB and tmpfs volumes are fine), build SSH (`build.ssh`, `build --ssh`), privileged builds, build entitlements, `build.network: host`, and env files, secrets, configs, Dockerfiles, build contexts or `develop.watch` paths outside the workspace. A command without service names checks every service of the file's default profiles. A command that names services (`up -d web`) checks those services, every service they need (depends_on, links, volumes_from, `network_mode: service:`, `service:` build contexts) and the services that depend on them as far as the command acts on them (`stop`, `down`, `rm` and `restart` all of them, `up` those whose `depends_on` sets `restart: true`, `create`, `start`, `build` and `pull` none), as long as every name exists and AuraGo knows every flag of the command. AuraGo's own files, local volumes, secrets and configs are always checked for the whole file. A workspace below `/mnt`, `/root` or `C:\ProgramData` works like any other. The same applies to the binds of `docker create`/`run`.
- **Also needs host access for `down`, `start`, `stop`, `restart`, `rm` and `pull`:** `provider` services and privileged `post_start`/`pre_stop` hooks, including those of profile services the command names and of the services they depend on, because Compose runs them on the host or with host privileges.
- **Environment:** without host access, Docker Compose (and the `docker compose config` check before it) runs with a minimal environment: `PATH`, `HOME`, the Docker and Compose settings (`DOCKER_HOST`, `DOCKER_CONFIG`, `DOCKER_CONTEXT`, `COMPOSE_*`, `BUILDKIT_*`, …), proxy, temp and locale variables. `${VAR}` in a Compose file no longer reads AuraGo's own environment; put such values into the stack's `.env` file. Certificate and credential-helper pointers (`SSL_CERT_FILE`, `SSL_CERT_DIR`, `GNUPGHOME`, `PASSWORD_STORE_DIR`, `AWS_PROFILE`, `AWS_REGION`, `AWS_CONFIG_FILE`, `AWS_SHARED_CREDENTIALS_FILE`, `CLOUDSDK_CONFIG`) are kept, secrets such as `AWS_SECRET_ACCESS_KEY` or `DOCKER_AUTH_CONFIG` are not: while host access is off, registry credentials must come from the Docker config (`~/.docker/config.json`) or from a credential helper that needs no secret environment variables. With host access, Compose gets AuraGo's environment as before, without `AURAGO_MASTER_KEY`.
- **Changed files:** without host access, AuraGo reads the Compose file again and repeats its `docker compose config` checks right before the run. If the file, an included file or an env file changed since the check, nothing runs (`docker_compose_input_changed`); run the command again once the files are stable.
- **Managed sidecar names:** without host access, `create`/`run` and a Compose `container_name` in `up`/`create` cannot use the names of AuraGo-managed sidecars (`aurago_gotenberg`, `aurago_ollama_managed`, `aurago_ollama_embeddings`, `aurago-piper-tts`, `aurago-supertonic-tts`, `aurago_ansible`, `aurago_browser_automation`, `aurago_go2rtc`, `aurago_space_agent`, `aurago_manifest`, `aurago_manifest_postgres`, `aurago_omniroute`, the `aurago_dograh_*` services, `aurago-cloudflared` and the custom names configured for them), because AuraGo finds those sidecars by name. With host access nothing changes. The security proxy name `aurago-security-proxy` is refused as a Compose `container_name` in every installation, as it already is for `create`/`run`.
- **`create`/`run` without a workspace:** with an agent workspace configured, `create`/`run` binds must stay inside it. Without one, and without host access, `create`/`run` also refuse binds of AuraGo's own data directory, `config.yaml`, the `.env` next to it, `/etc/aurago` and the master key (`docker_protected_path_denied`). With host access nothing changes.
- `build --push` is allowed: it pushes the images the build itself creates. `docker compose push` stays blocked. The master key checks of `build` apply.
- `kill`, `pause`, `unpause`, `ps`, `logs` and the inspection commands are never checked for host access, so stacks you already run stay manageable.
- Only what a command runs is checked: a service of an inactive profile counts once a command names it (for example `up -d tools` or `build tools`), together with the services it depends on; an optional dependency (`required: false`) counts only when its profile is active, as Compose starts it only then.

With a Docker Compose older than v2.35 AuraGo resolves a named profile service with `docker compose config -- <service>`. If that fails (for example because an env file is missing), `up` and `create` are rejected; `build` and `pull`, which do not need env files, run unchecked with host access (unless the Compose file itself names AuraGo's own files or master key) and are rejected without it. It cannot list env file paths there: without host access it rejects `up`/`create` for files that use `env_file`, `include:` or `extends:`. Known limitation: `down`, `start`, `stop`, `restart` and `rm` cannot check the providers and hooks of a profile service they name on such a Compose.

Traefik, Portainer, Watchtower, Home Assistant, Frigate, node-exporter or media servers with host folders need host access. Configurations created before this setting existed have it switched on automatically (the updater writes `allow_host_access: true`); fresh installs start with `false`. Toggle it in **Config → ⚠️ Danger Zone → Docker host access for agent Compose stacks**. The security check warns while it is on.

> [!WARNING]
> With host access on, a bind of a parent directory such as `/` (node-exporter) still exposes AuraGo's vault, `config.yaml` and master key to that container. Only AuraGo's own paths themselves are blocked.

#### YAML Reference
```yaml
docker:
    enabled: true
    host: "unix:///var/run/docker.sock"
    readonly: false
    allow_host_access: false   # agent Compose up/create/build may use host paths, devices, privileges and host namespaces
```

### Package Manager Integration

Structured OS package management via the `package_manager` tool. Supports apt, dnf, yum, pacman, zypper, apk, brew, winget, choco, and scoop.

> [!WARNING]
> **Security:** Package management grants significant system access. Enable only when needed and prefer `readonly` for monitoring.

#### Requirements

Both toggles must be enabled:

1. `package_manager.enabled: true`
2. `agent.allow_package_manager: true`

Linux mutations additionally require `agent.sudo_enabled: true`, `agent.sudo_unrestricted: true`, the `sudo_password` Vault secret, and a service environment without `NoNewPrivileges` or `ProtectSystem=strict`. The host also needs sudo timestamp caching (`timestamp_timeout` ≠ 0) or a NOPASSWD rule for the AuraGo user, because the password only validates a sudo timestamp and the package manager runs with `sudo -n`. Read-only operations remain available when system-wide writes are blocked.

#### Web UI Setup
1. Open **Config → ⚠️ Danger Zone** and enable **Package Management (package_manager)** (`agent.allow_package_manager`).
2. Set `package_manager.enabled` and the detail options (**Read-only**, **Auto Detect**, operation permissions) in the `config.yaml` — the `package_manager` block has no own Config menu entry.
3. Save and restart.

#### YAML Reference
```yaml
package_manager:
    enabled: true
    readonly: false
    auto_detect: true
    override: ""
    allow_install: true
    allow_remove: true
    allow_upgrade: true

agent:
    allow_package_manager: true
    sudo_enabled: true
    sudo_unrestricted: true
```

`override` forces a specific manager (e.g., `apt`, `brew`, `winget`); leave empty for auto-detection from PATH.

### Proxmox Integration

Manage VMs and LXC containers on Proxmox VE.

#### Web UI Setup
1. In Proxmox, go to **Datacenter → Permissions → API Tokens** and create a token for a user (e.g., `root@pam`).
2. In AuraGo, open **Config → Infrastructure & monitoring → Proxmox**.
3. Enable the integration and enter the **URL**, **Token ID**, and **Node** name.
4. Store the token secret in the Vault.
5. Save and restart.

#### YAML Reference
```yaml
proxmox:
    enabled: true
    readonly: false
    allow_destructive: false
    url: "https://proxmox.local:8006"
    token_id: "root@pam!aurago"
    node: "pve"
```

### Ansible Integration

Infrastructure automation via Ansible.

#### Web UI Setup
1. Open **Config → Infrastructure & monitoring → Ansible**.
2. Enable the integration.
3. Choose the mode (`sidecar` or `local`).
4. In sidecar mode, enter the **API URL** and store the **API Token** in the Vault.
5. Configure the timeout and the directories (`playbooks_dir`, `default_inventory`).
6. Save and restart.

#### YAML Reference
```yaml
ansible:
    enabled: true
    mode: sidecar
    url: "http://127.0.0.1:5001"
```

### TrueNAS Integration

Manage ZFS pools, datasets, and shares.

#### Web UI Setup
1. In TrueNAS, go to **System → API Keys** and create a key named "AuraGo".
2. In AuraGo, open **Config → Infrastructure & monitoring → TrueNAS**.
3. Enable the integration, enter the **Host**, **Port**, and enable **HTTPS**.
4. Store the API key in the Vault.
5. Save and restart.

#### YAML Reference
```yaml
truenas:
    enabled: true
    readonly: false
    allow_destructive: false
    host: "truenas.local"
    port: 443
    use_https: true
    insecure_ssl: false
```

### MeshCentral Integration

Device management through the MeshCentral control WebSocket. Interactive shell and desktop relay stay unavailable.

AuraGo supports the core control operations used for homelab automation: server info, device group listing, device listing, device details, event listing, Wake-on-LAN, supported power actions (`off`, `reset`, `sleep`, `amt_on`, `amt_off`, `amt_reset`), and MeshAgent `run_command`.

Wake and power need `allow_power_actions: true`. `readonly: true` blocks them even then. `run_command` also needs `agent.allow_remote_shell` and runs as the MeshAgent service account (Windows SYSTEM or Linux root). Commands longer than 4096 bytes are rejected. Results larger than 64 KiB are marked truncated.

Wake and power wait 5 seconds for a matching reply. Status `unconfirmed` means the request was sent but not confirmed. It may already have reached the device, so do not retry it blindly. A command timeout has the same warning: the command may still be running.

The Vault key `meshcentral_password` holds the account password or the login-token secret. `meshcentral_token` holds only the token name. A token name without that secret never connects.

`ca_file` is a PEM file for a private CA and is used only when `insecure` is off. `insecure: true` skips certificate checks and ignores `ca_file`. Plain `http://` stays allowed and logs a warning.

An existing enabled, writable config that does not mention `allow_power_actions` keeps wake and power on and logs one warning. Writing `false` turns them off. The template ships with `readonly: true` and `allow_power_actions: false`.

The integration intentionally does not expose the full MeshCtrl surface. User/group administration, file upload/download, interactive shell, desktop relay, WebRelay, invite links, device sharing, reports, and other relay-heavy features need extra command or `meshrelay.ashx` handling.

#### Web UI Setup
1. Open **Config → Infrastructure & monitoring → MeshCentral**.
2. Enable the integration and decide read-only mode and power actions separately.
3. Enter the server URL, username, and either a password or a login token plus its secret.
4. For a private CA, set `ca_file` and leave `insecure` off.
5. Save. The connection test is administrator-only.

#### YAML Reference
```yaml
meshcentral:
    enabled: false
    readonly: true
    allow_power_actions: false
    blocked_operations: []
    url: "https://meshcentral.local"
    username: ""
    insecure: false
    ca_file: ""
```

### Tailscale Integration

Manage your Tailscale VPN network.

#### Web UI Setup
1. Go to [Tailscale Admin Console](https://login.tailscale.com/admin/settings/keys) and generate an API key.
2. In AuraGo, open **Config → Infrastructure & monitoring → Tailscale**.
3. Enable the integration and enter your **Tailnet** name.
4. Store the API key in the Vault.
5. Save and restart.
6. For the embedded tsnet node, hostname, ports, and funnel can be enabled separately.

#### YAML Reference
```yaml
tailscale:
    enabled: true
    tailnet: "your-tailnet"
    tsnet:
        enabled: true
        hostname: "aurago"
        serve_http: true
```

#### Embedded Tsnet Nodes

The embedded connection manages three separate Tailscale identities: the main
AuraGo node and, when enabled, dedicated Manifest and Space Agent nodes. Store
their auth keys in the Vault under `tailscale_tsnet_authkey_main`,
`tailscale_tsnet_authkey_manifest`, and
`tailscale_tsnet_authkey_space_agent`. The legacy
`tailscale_tsnet_authkey` and `TS_AUTHKEY` remain shared fallbacks, but a
one-off key cannot register several nodes.

Saving a key does not interrupt a healthy connection. Use the node-specific
**Reauthenticate** action to apply it. AuraGo first uses that node's local
tsnet client and preserves healthy state on normal restarts. **Recover state**
is shown only after a state initialization error. It requires explicit
confirmation because it can create a new Tailscale identity and MagicDNS
name; AuraGo backs up and restores the previous state if validation fails.
Never delete `data/tsnet` to repair an authentication problem.

`GET /api/ready?require=tsnet` verifies the main node and its configured web
listener. Manifest, Space Agent, and Homepage exposure failures are reported
as degraded without hiding a working main UI. The updater preserves the
configured tsnet state and rechecks a previously healthy node after restart.

### Cloudflare Tunnel Integration

Expose AuraGo securely via Cloudflare Tunnel.

#### Web UI Setup
1. Open **Config → Storage & publishing → Cloudflare Tunnel**.
2. Enable the integration.
3. Choose the runtime mode (`auto`, `docker`, `native`) and the authentication method (`token`, `named`, `quick`).
4. Enter your **Account ID** (required for named tunnels and API-based `noTLSVerify`) and, for a named tunnel, the **Tunnel Name**.
5. Choose which services to expose (**Expose AuraGo Web UI**, **Expose Homepage Web Server**).
6. Store the **Connector Token** in the Vault (`cloudflared_token`).
7. Save and restart.

#### Get the Connector Token
1. Open [Cloudflare Zero Trust](https://one.dash.cloudflare.com) → Networks → Tunnels.
2. "Create a tunnel" → Cloudflared → give it a name.
3. Copy the token and store it in the Vault as `cloudflared_token`.

AuraGo can manage the `cloudflared` container automatically.

Token tunnels use the dashboard-managed connector token and start `cloudflared tunnel run`; the token mode does not attach a local `--url`. Quick tunnels still use a local origin URL and respect an explicit quick-tunnel port before falling back to loopback, HTTPS, Homepage, or Web UI runtime ports.

#### YAML Reference
```yaml
cloudflare_tunnel:
    enabled: true
    mode: auto
    auth_method: token
    account_id: "YOUR_ACCOUNT_ID"
    tunnel_name: "aurago"
    tunnel_id: "YOUR_TUNNEL_ID"
    expose_web_ui: true
    expose_homepage: false
    loopback_port: 18080
    metrics_port: 0
    log_level: info
```

> 🔒 The connector token is stored in the Vault as `cloudflared_token`.

### S3 Storage Integration

Access Amazon S3 or compatible object storage.

#### Web UI Setup
1. Open **Config → Storage & publishing → S3 Storage**.
2. Enable the integration.
3. Enter the **Endpoint**, **Region**, **Bucket**, and **Access Key**.
4. Enable **Path Style** for MinIO.
5. Store the **Secret Key** in the Vault.
6. Save and restart.

#### YAML Reference
```yaml
s3:
    enabled: true
    readonly: false
    endpoint: "s3.amazonaws.com"
    region: "us-east-1"
    bucket: "my-bucket"
    use_path_style: false
    insecure: false
```

> 🔒 Access key and secret key are stored in the Vault as `s3_access_key` and `s3_secret_key`.

### OneDrive Integration

Access Microsoft OneDrive files via Microsoft Graph API.

#### Web UI Setup
1. Open **Config → Storage & publishing → OneDrive**.
2. Enable the integration.
3. Enter your Azure AD **Client ID** and **Tenant ID**.
4. Start OAuth2 authentication from the Web UI.
5. Save and restart.

#### YAML Reference
```yaml
onedrive:
    enabled: true
    client_id: "YOUR_CLIENT_ID"
    tenant_id: "common"
    allow_public_share: false
    readonly: false
```

### WebDAV/Koofr Setup

Access cloud storage through WebDAV-compatible services.

#### Web UI Setup
1. Open **Config → Storage & publishing → WebDAV** (or **Koofr**).
2. Enable the integration.
3. For WebDAV enter the **URL** and **Username** and store the **Password** in the Vault; for Koofr enter the username and an **App Password**.
4. Save and restart.

#### YAML Reference

**WebDAV:**
```yaml
webdav:
    enabled: true
    readonly: false
    auth_type: basic
    url: "https://cloud.example.com/remote.php/dav/files/username/"
    username: "user@example.com"
```

**Koofr:**
```yaml
koofr:
    enabled: true
    readonly: false
    username: "your_username"
    base_url: "https://app.koofr.net"
```

> 🔒 Passwords and tokens are stored in the Vault, not as `password` or `token` in `config.yaml`.

### Local SMB and NFS Shares

AuraGo can inspect and manage shares on its own Linux or Windows host. Open **Config → System → Local network shares** and use **Detect again** for a passive capability probe. The probe never installs packages, starts services, enables Samba registry shares, or changes global server configuration. This integration does not mount remote shares and does not manage remote users or passwords.

#### Ownership and Permissions

- SMB and NFS are exposed only when the configured backend is readable. Mutations additionally require `readonly: false`, the matching granular permission, a writable native backend, and an existing canonical directory under an allowed root.
- Only AuraGo-created shares recorded in `data/network_shares.db` can be updated or removed. Native ownership markers are required where the backend supports them; Windows NFS uses an exact ledger match instead.
- External, orphaned, unsafe, drifted, and out-of-root shares are read-only or hidden from agent results. Removing a share never removes its directory or files.
- Linux Samba uses existing `net conf` registry shares and Linux NFS owns only `/etc/exports.d/aurago-<id>.exports`. Windows uses fixed PowerShell scripts and installed SMBShare/NFS cmdlets.
- NFS clients are explicit IP addresses or CIDRs on Linux and individual IP entries on Windows. Linux exports always include `sync,root_squash,no_subtree_check` plus `ro` or `rw`.

```yaml
network_shares:
    enabled: false
    readonly: true
    allow_create: false
    allow_update: false
    allow_delete: false
    allowed_roots: []
    smb:
        enabled: true
        allow_guest: false
        allowed_principals: []
    nfs:
        enabled: true
        allowed_clients: []
```

On Linux without root, host mutations run through `sudo -n`, and a stored `sudo_password` only validates a sudo timestamp, so the host needs sudo timestamp caching (`timestamp_timeout` ≠ 0) or a NOPASSWD rule for the AuraGo user.

The standard Docker deployment reports host mutations as unavailable but can still show readable status. See [Local SMB and NFS shares](../../network_shares.md) for platform prerequisites, drift handling, rollback, and stable error codes.

### LDAP / Active Directory Integration

Query and authenticate against LDAP or Active Directory. The `ldap` tool can search users and groups, retrieve details, list groups, and authenticate credentials. Write operations are blocked unless LDAP read-only mode is disabled.

#### Web UI Setup
1. Open **Config → Infrastructure & monitoring → LDAP / AD**.
2. Enable the integration.
3. Enter the **Server URL**, **Base DN**, and Bind DN.
4. Store the Bind password in the Vault.
5. Enable TLS or LDAPS where available.
6. Use the test button before allowing non-read-only operations.

#### YAML Reference
```yaml
ldap:
  enabled: true
  host: "ldap.example.com"
  port: 636
  base_dn: "dc=example,dc=com"
  bind_dn: "cn=admin,dc=example,dc=com"
  use_tls: true
  insecure_skip_verify: false
  readonly: true
```

### Homepage Integration

Deploy a personal start-page dashboard.

#### Web UI Setup
1. Open **Config → Apps & workspaces → Homepage**.
2. Enable the integration.
3. Configure deployment host, user, and target path.
4. Optionally enable the local webserver (`allow_local_server`).
5. Save and restart.

#### YAML Reference
```yaml
homepage:
    enabled: true
    deploy_host: "server.example.com"
    deploy_user: "deploy"
    deploy_path: "/var/www/homepage"
    webserver_enabled: true
    webserver_port: 8080
    webserver_domain: "homepage.example.com"
    webserver_internal_only: false
    allow_deploy: true
    allow_local_server: false
```

### Grafana Integration

Monitoring and observability via Grafana.

#### Web UI Setup
1. Open **Config → Infrastructure & monitoring → Grafana**.
2. Enable the integration.
3. Enter the base URL. Store the API key in the Vault.
4. Save and restart.

#### YAML Reference
```yaml
grafana:
  enabled: true
  base_url: "http://grafana.local:3000"
  readonly: true
  insecure_ssl: false
  request_timeout: 15
```

### Uptime Kuma Integration

Monitor service availability with Uptime Kuma.

#### Web UI Setup
1. Open **Config → Infrastructure & monitoring → Uptime Kuma**.
2. Enable the integration.
3. Enter the **Base URL**.
4. Store the API key in the Vault.
5. Save and restart.

#### YAML Reference
```yaml
uptime_kuma:
    enabled: true
    base_url: "https://uptime-kuma.example.com:3001"
```

### Netlify Integration

Deploy static sites on Netlify.

#### Web UI Setup
1. Open **Config → Storage & publishing → Netlify**.
2. Enable the integration.
3. Enter your **Team Slug** and optional **Default Site ID**.
4. Store the Personal Access Token in the Vault.
5. Save and restart.

#### YAML Reference
```yaml
netlify:
    enabled: true
    team_slug: "your-team"
    allow_deploy: false
    allow_site_management: false
    allow_env_management: false
```

### Vercel Integration

Deploy web projects directly to Vercel.

#### Web UI Setup
1. Open **Config → Storage & publishing → Vercel**.
2. Enable the integration.
3. Enter the **Team Slug** (and optionally the **Team ID**).
4. Store the API token in the Vault.
5. Save and restart.

#### YAML Reference
```yaml
vercel:
    enabled: true
    team_slug: "my-team"
```

---

## AI Models & Generation

Local and hosted models, fallbacks, guardian checks, and generative media.

### Ollama Integration

Manage local LLMs.

#### Web UI Setup
1. Open **Config → AI models → Ollama**.
2. Enable the integration.
3. Enter the **URL** of your Ollama instance.
4. Optionally enable **Managed Instance** to let AuraGo run Ollama in Docker.
5. Save and restart.

#### Managed Ollama

When managed mode is enabled, AuraGo controls an `aurago_ollama_managed` Docker container. It can keep model data in a persistent volume, detect available GPU support (NVIDIA, AMD, Intel where supported by Docker), apply memory limits, pull configured default models, and recreate the container from the Web UI or API.

Use `GET /api/ollama/managed/status` to inspect the container and `POST /api/ollama/managed/recreate` to rebuild it after configuration changes.

#### YAML Reference
```yaml
ollama:
    enabled: true
    readonly: false
    url: "http://localhost:11434"
    managed_instance:
      enabled: true
      container_port: 11434
      use_host_gpu: false
      gpu_backend: "auto"
      default_models: []
      memory_limit: ""
      volume_path: ""
```

### HuggingFace Platform Integration

Access the Hugging Face Hub for models, datasets, papers, and jobs. Enables search, download, and management of AI resources directly from AuraGo.

#### Web UI Setup
1. Open **Config → External tool sources → Hugging Face** (if available).
2. Enable the integration.
3. Configure permissions (read-only, write access, job access, scheduled jobs, and optional Job token injection).
4. Optionally define allowed namespaces and repositories for additional security.
5. Save and restart.

#### Capabilities

| Category | Description | Requirements |
|----------|-------------|--------------|
| **Models** | Search and retrieve models from the Hub | `enabled: true` |
| **Datasets** | Browse and download datasets | `enabled: true` |
| **Papers** | Access scientific papers and daily updates | `enabled: true` |
| **Jobs** | Inspect Jobs in read-only mode or execute Jobs when mutations are enabled | `allow_jobs: true` and Vault token |
| **Repositories** | Create and manage Hub repositories | `allow_writes: true` |
| **Spaces** | Access HuggingFace Spaces | `enabled: true` |

#### YAML Reference
```yaml
huggingface:
  enabled: false                 # Enable integration
  read_only: true                # Default: read-only access; download_file stays allowed
  allow_writes: false            # Repository creation and uploads
  allow_delete: false            # Delete resources
  allow_jobs: false              # Job execution
  allow_scheduled_jobs: false    # Scheduled jobs
  allow_job_token_injection: false # Allow explicit HF_TOKEN injection into untrusted Job code
  allowed_namespaces: []         # Explicit namespaces
  allowed_repos: []             # Explicit repositories
  allowed_hardware: [cpu-basic]  # Allowed hardware types
  max_download_mb: 512           # Max download size in MB; values above 2048 are clamped
  max_upload_mb: 10              # Small JSON uploads only; no LFS/Xet support
  max_dataset_rows: 100          # Max dataset rows
  job_default_timeout_minutes: 30
  job_max_runtime_minutes: 120
  request_timeout_seconds: 60
  max_result_bytes: 524288
  hub_base_url: "https://huggingface.co"
  dataset_base_url: "https://datasets-server.huggingface.co"
  jobs_base_url: "https://huggingface.co/api/jobs"
  job_namespace: ""              # Optional; empty resolves through whoami
```

#### Agent Tool: `huggingface`

| Operation | Description | Example |
|-----------|-------------|---------|
| `search_models` | Search for models | `{"action": "huggingface", "operation": "search_models", "query": "llama"}` |
| `get_model` | Get model details | `{"action": "huggingface", "operation": "get_model", "repo_id": "user/model"}` |
| `search_datasets` | Search for datasets | `{"action": "huggingface", "operation": "search_datasets", "query": "datasets"}` |
| `get_dataset` | Get dataset details | `{"action": "huggingface", "operation": "get_dataset", "repo_id": "user/dataset"}` |
| `dataset_rows` | Retrieve dataset contents | `{"action": "huggingface", "operation": "dataset_rows", "dataset": "user/dataset", "config": "default", "split": "train", "offset": 0, "length": 100}` |
| `search_papers` | Search for papers | `{"action": "huggingface", "operation": "search_papers", "query": "transformers"}` |
| `daily_papers` | Daily paper updates | `{"action": "huggingface", "operation": "daily_papers"}` |
| `get_paper` | Get paper details | `{"action": "huggingface", "operation": "get_paper", "paper_id": "paper_id"}` |
| `jobs_list` | List all jobs | `{"action": "huggingface", "operation": "jobs_list"}` |
| `job_run_python` | Execute a Python script | `{"action": "huggingface", "operation": "job_run_python", "script": "print('ok')"}` |

> 🔒 **Security:** HuggingFace integration is disabled by default. Empty repository and namespace allowlists block every write and keep named reads public. A named read sends the Vault token only when at least one allowlist is set and the canonical id passes it. When both allowlists are set, the repository must be listed and its namespace must be listed. One list alone checks only that list. Search, papers, and daily papers never send the token. `download_file` stays available in read-only mode. Job code is untrusted; `HF_TOKEN` is injected only when both the administrator and the individual tool call opt in.

### AI Gateway Integration

Route supported AI traffic through Cloudflare AI Gateway without spending a token for status checks.

#### Web UI Setup
1. Open **Config → AI models → AI Gateway**.
2. Enable the integration and enter your **Account ID** and **Gateway ID**.
3. Routing uses safe provider-native routes and preserves custom endpoints. There is no generic `/openai` fallback.
4. Choose a logging mode. `metadata_only` respects Cloudflare's logging switch and suppresses payloads; `full` explicitly stores prompts and responses; `off` suppresses logs entirely.
5. Optionally set a response-start timeout and up to five non-secret metadata pairs. AuraGo owns retries and always requests one gateway attempt.
6. Save and select a provider. **Test Gateway** checks metadata without generation. **Test model (billable)** makes one bounded, budgeted generation request. Configured, skipped, connection-checked and model-tested states are distinct.

Workers AI is routed through the Cloudflare REST endpoint (`https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1`) with `cf-aig-gateway-id`. Provider-native gateway routes use `cf-aig-authorization` for the optional authenticated-gateway token. Keep secrets out of metadata.

For Google models through Cloudflare, add a separate `cloudflare-rest` provider. Cerebras and Perplexity have native routes. Modern Hugging Face chat uses a manually configured Cloudflare Custom Provider. See [AI Gateway setup and provider reference](../../ai-gateway.md) for tokens, billing, exact paths, timeout limits and compatibility.

#### YAML Reference
```yaml
ai_gateway:
    enabled: true
    account_id: "YOUR_ACCOUNT_ID"
    gateway_id: "YOUR_GATEWAY_ID"
    huggingface_provider_slug: ""
    log_mode: metadata_only    # metadata_only, off, full
    metadata: {}
    request_timeout_ms: 0
```

### Fallback LLM Integration

Failover to a secondary LLM provider.

#### Web UI Setup
1. Open **Config → AI models → Fallback LLM**.
2. Enable the integration.
3. Enter the **API Key**, **Base URL**, and **Model**.
4. Set the error threshold (`error_threshold`).
5. Save and restart.

#### YAML Reference
```yaml
fallback_llm:
    enabled: true
    api_key: "YOUR_API_KEY"
    model: "llama3.1"
```

### LLM Guardian Integration

Content safety and policy enforcement.

#### Web UI Setup
1. Open **Config → Networking & security → LLM Guardian**.
2. Enable the integration.
3. Choose a **Provider**, **Model**, and **Default Level**.
4. Save and restart.

#### YAML Reference
```yaml
llm_guardian:
    enabled: true
    default_level: "medium"
```

### YepAPI Integration

Unified API for SEO, SERP, web scraping, and social media data (YouTube, TikTok, Instagram, Amazon).

#### Web UI Setup
1. Open **Config → External tool sources → YepAPI**.
2. Enable the integration.
3. Store the API key in the Vault (key: `yepapi_api_key`).
4. Configure per-service enable/disable as needed.
5. Save and restart.

#### Capabilities

| Service | Capabilities |
|---------|--------------|
| **SEO** | Keyword research, domain overview, competitor analysis, backlinks, on-page analysis, trends |
| **SERP** | Google/Bing/Yahoo/Baidu search, Maps, Images, News, YouTube, Autocomplete |
| **Scraping** | Standard, JavaScript-rendered, stealth, screenshots, AI extraction |
| **YouTube** | Video search, transcripts, comments, channels, playlists, shorts |
| **TikTok** | Video/user search, profiles, posts, comments, music, challenges |
| **Instagram** | User search, profiles, posts, reels, stories, comments, hashtags |
| **Amazon** | Product search, ASIN lookup, reviews, deals, best sellers |

#### YAML Reference
```yaml
yepapi:
    enabled: true
    seo:
        enabled: true
    serp:
        enabled: true
    scraping:
        enabled: true
    youtube:
        enabled: true
    tiktok:
        enabled: true
    instagram:
        enabled: true
    amazon:
        enabled: true
```

### Image Generation Integration

Generate images via AI providers.

#### Web UI Setup
1. Open **Config → Media → Image Generation**.
2. Enable the integration.
3. Select a **Provider** and **Model** and set the limits.
4. Store the API key in the Vault.
5. Save and restart.

#### YAML Reference
```yaml
image_generation:
    enabled: true
    provider: "openai"
    model: "dall-e-3"
```

### Video Generation Integration

Generate short videos from text prompts or image guidance. Supported providers include MiniMax Hailuo and Google Veo, depending on your configured API credentials and model availability.

#### Capabilities

| Capability | Description |
|------------|-------------|
| Text-to-video | Generate a video directly from a prompt |
| Image-to-video | Use a first frame as guidance |
| First/last frame guidance | Provider-supported start/end frame control |
| Reference images | Provider-supported image references |
| Media Registry | Generated MP4 files are saved and registered automatically |
| Daily limits | Limit cost and provider usage with `max_daily` |

#### Web UI Setup
1. Open **Config → Media → Video Generation**.
2. Enable the integration.
3. Select a **Provider** (`minimax` or `google`) and model.
4. Set duration, resolution, aspect ratio, and daily limits.
5. Store provider credentials in the Vault.
6. Save and restart.

#### YAML Reference
```yaml
video_generation:
    enabled: true
    provider: "minimax"
    model: "hailuo-02"
    default_duration_seconds: 6
    default_resolution: "768P"
    default_aspect_ratio: "16:9"
    max_daily: 0
```

Use the `generate_video` tool in chat. Existing video files can be sent back to the user with `send_video`, which renders them as inline video players in the Web UI.

### Music Generation Integration

AI music generation via supported providers.

#### Web UI Setup
1. Open **Config → Media → Music Generation**.
2. Enable the integration and set the provider and daily limits.
3. Save and restart.

#### YAML Reference
```yaml
music_generation:
  enabled: true
  provider: ""
  model: ""
  max_daily: 0
```

### MCP (Model Context Protocol)

Connect external MCP servers (client) or expose AuraGo itself as an MCP server.

#### Web UI Setup
1. Open **Config → External tool sources → MCP Servers**.
2. Enable the client and/or server as needed.
3. Add local stdio commands or network server URLs, optional headers, and optional per-server tool limits.
4. Use **Test connection** to run initialize and tool discovery before saving.
5. Save and restart.

#### MCP Client
Allows the agent to use tools from external MCP servers.

```yaml
mcp:
    enabled: true
    servers:
        - name: "fetch-server"
          transport: stdio
          command: "uvx"
          args: ["mcp-server-fetch"]
          allowed_tools: []  # optional allowlist; empty means all discovered non-destructive tools
          allow_destructive: false

        - name: "remote-tools"
          transport: streamable_http # stdio | streamable_http | sse | websocket
          url: "https://example.com/mcp"
          headers:
              Authorization: "Bearer {{remote-mcp-token}}"
          allowed_tools: []
          allow_destructive: false
```

When `transport` is omitted, AuraGo keeps the old behavior and starts the server as a local stdio process. Network transports require a URL; header values can reference MCP vault secrets with `{{alias}}`. In the Web UI, **Test connection** runs initialize and tool discovery before saving.

AuraGo negotiates MCP `2025-11-25` by default and accepts `2024-11-05` for compatibility. Use `streamable_http` for the current Streamable HTTP transport. Select `sse` only for a legacy HTTP+SSE endpoint.

For MCP clients, `allowed_tools` is optional per server. Leave it empty or omit it to allow all discovered non-destructive tools; add tool names only when you want to restrict execution and routing to that subset.

#### MCP Server
Exposes AuraGo tools to external clients.

#### Web UI Setup
1. Open **Config → Networking & security → MCP Server**.
2. Enable the server, set **Require Auth**, and choose **Allowed Tools**.
3. Open **Config → ⚠️ Danger Zone** and enable **MCP Server Connections (mcp_call)** (`agent.allow_mcp`).
4. Save and restart if prompted.

#### YAML Reference
```yaml
mcp_server:
    enabled: true
    require_auth: true
    allowed_tools:
        - "execute_shell"
        - "filesystem"
    vscode_debug_bridge: false
```

> The MCP server shares the main HTTP server — there is no separate `port` setting. MCP client access also requires **Config → ⚠️ Danger Zone** → **MCP Server Connections (mcp_call)** (`agent.allow_mcp: true`).

The `/mcp` endpoint negotiates MCP `2025-11-25` while retaining `2024-11-05` compatibility. Native clients may omit `Origin`; browser-originated requests must match AuraGo's effective host.

`allowed_tools` is an explicit server-side allowlist. An empty list exposes no tools, including in IDE bridge mode. Opening settings or toggling the bridge never adds permissions. Use **Add recommended tools** to explicitly add the backend's IDE preset, then save. Select-all saves the current tool names.

**Compatibility change:** Existing IDE configurations with an empty list must explicitly select tools after upgrading. There is no automatic preset migration. MCP client allowlists retain their separate semantics.

### Composio Integration

Connect AuraGo to [Composio](https://composio.dev) toolkits (GitHub, Slack, Gmail, and hundreds more) via the native `composio_call` tool.

#### Web UI Setup
1. Sign up at [Composio](https://composio.dev) and create an API key.
2. Open **Config → External tool sources → Composio**.
3. Enable the integration.
4. Set **User ID** and configure toolkit policies.
5. Store the API key in the Vault (`composio_api_key`).
6. Connect accounts in the Composio dashboard for the configured toolkits.
7. Save and restart.

#### YAML Reference
```yaml
composio:
    enabled: true
    base_url: https://backend.composio.dev/api/v3.1
    user_id: aurago-default
    read_only: true
    allow_destructive: false
    allow_natural_language_input: false
    request_timeout_seconds: 60
    cache_ttl_seconds: 300
    max_result_bytes: 262144
    toolkits: []
    # - slug: github
    #   enabled: true
    #   read_only: true
    #   allow_destructive: false
    #   allowed_tool_slugs: []
    #   blocked_tool_slugs: []
```

> 🔒 The API key is stored in the Vault as `composio_api_key`, not in `config.yaml`.

By default, `readonly: true` blocks mutating actions. Set `allow_destructive: true` only when delete/remove/revoke operations are explicitly required. Per-toolkit `allowed_tool_slugs` and `blocked_tool_slugs` provide fine-grained control.

#### Tool Preview Function

The `capabilities` call with a `toolkit_slug` parameter not only returns connection status but also provides a **`tool_preview`** with concrete Composio tool slugs. These slugs can be used directly with `get_tool` or `execute_tool` without needing a separate search.

```json
{
  "action": "composio_call",
  "operation": "capabilities",
  "toolkit_slug": "github"
}
```

This enables faster and more precise tool selection, especially for frequently used integrations like GitHub, Gmail, Slack, Notion, or Google Calendar.

### A2A Protocol Integration

AuraGo supports the Google A2A (Agent-to-Agent) protocol for communication between AI agents. It can publish an Agent Card so other A2A clients know its name, capabilities, endpoints, and authentication requirements. AuraGo can also act as an A2A client and register remote agents for delegated tasks.

A2A is useful when multiple autonomous agents need to exchange tasks without sharing a single chat session. AuraGo supports REST, JSON-RPC, and gRPC bindings where enabled, plus streaming and push notifications.

#### Web UI Setup
1. Open **Config → Networking & security → A2A Protocol**.
2. Enable the server and configure the agent card (name, server port, and further details).
3. Add remote agents for cross-agent collaboration.
4. Save and restart.

#### YAML Reference
```yaml
a2a:
  server:
    enabled: true
    port: 0
    base_path: "/a2a"
    agent_name: "AuraGo"
    streaming: false
    push_notifications: false
    bindings:
      rest: true
      json_rpc: false
      grpc: false
      grpc_port: 50051
  client:
    enabled: true
    remote_agents: []
  auth:
    api_key_enabled: true
    bearer_enabled: false
```

The public agent card stays unauthenticated for discovery. All other A2A endpoints require at least one configured auth method; store the API key or bearer secret in the Vault before exposing the server.

### Manus Integration

The native `manus` tool delegates private asynchronous research or execution tasks to Manus v2. AuraGo stores the API key only in Vault key `manus_api_key`, polls with bounded waits, and keeps only local task metadata in `data/manus.db`.

#### Setup and Policy

1. Open **Config → External tool sources → Manus**.
2. Store the API key in the Vault and test the connection.
3. Select allowed projects, connectors, and skills.
4. Enable only the granular task and file permissions required; read-only mode overrides them all.

Uploads must originate in the AuraGo workspace and pass path, symlink, type, and size checks. Downloads are written below the tracked task directory and are never executed automatically. Manus text and errors are untrusted external data. OAuth, webhooks, public sharing, account-wide task listing, and account administration are outside the current integration.

```yaml
manus:
    enabled: false
    read_only: true
    allow_create_tasks: false
    allow_send_messages: false
    allow_stop_tasks: false
    allow_file_uploads: false
    allow_file_downloads: false
    allowed_project_ids: []
    allowed_connector_ids: []
    allowed_skill_ids: []
    default_agent_profile: manus-1.6
```

See [Manus v2](../../manus.md) for the complete file-transfer, schema-validation, approval, and failure-outcome rules.

### OmniRoute Integration

OmniRoute is an optional managed or external OpenAI-compatible gateway. AuraGo can start its pinned local sidecar, test its health, and route LLM traffic through a provider with `type: omniroute`.

```yaml
omniroute:
    enabled: false
    auto_start: true
    mode: managed          # managed or external
    url: http://omniroute:20128
    external_base_url: http://127.0.0.1:20128/v1
    host: 127.0.0.1
    port: 20128
    host_port: 20128
```

Store the OmniRoute API key, initial password, and runtime secrets through the Vault. The Web UI provides status, connection test, start, and stop actions. Add the resulting endpoint through the normal Provider system; do not put credentials directly in the provider YAML.

---

## Web, APIs & Automation

Webhooks, search and code services, browser control, and your own sites.

### Webhooks

Receive HTTP events from external services.

#### Web UI Setup
1. Open **Config → Communication → Webhooks**.
2. Enable the integration.
3. Create a new webhook in the Web UI (or via the API), choose a preset (Generic JSON, GitHub, GitLab, Home Assistant, Uptime, Dograh, Plain Text), and copy the generated URL.
4. Paste the URL into the external service (e.g., GitHub repository settings).
5. Configure the limits as needed.

Incoming authentication uses `Authorization: Bearer <token>`; a `?token=<token>` query parameter is rejected with 401 because it would leak into access logs, intermediary logs, and browser history. Providers that cannot set headers can use a signed-only webhook (signature header and secret) instead. Only `signature_algo: sha256` works signed-only; a `sha1` webhook must also send its bearer token (the signature is still checked), and AuraGo logs a deprecation warning for it at startup. Incoming delivery is asynchronous. The rate limit is a token bucket per webhook token (for signed-only webhooks, per webhook and source IP), so the configured requests-per-minute value is also the burst capacity. New installations start with a limit of 60 requests per minute; existing configurations keep their `rate_limit` value (`0` = unlimited), and where a configuration never set the key, an upgrade writes `0`, the previous behaviour. The Webhooks page shows the current value, and the security check warns about an unlimited rate on internet-facing instances.

With `llm_guardian.scan_documents` enabled, an incoming webhook is rejected when its security scan does not explicitly allow the payload, is incomplete, exceeds the scan limit, or is unavailable. The payload is never sent to the chat or raw mission callback. AuraGo sends a fixed quarantine notice whenever the configured delivery or an eligible local mission target would have reached the agent; UI-only and silent webhooks without a mission target do not wake the agent.

Outgoing webhook URLs, sensitive headers, and custom body templates are encrypted in the Vault and are only shown as masks in the API and Web UI. They must not be added to `config.yaml`.

#### YAML Reference
```yaml
webhooks:
    enabled: true
    max_payload_size: 65536
    rate_limit: 60 # token bucket per webhook token (signed-only: per webhook and source IP): refill/minute and burst capacity; 0 = unlimited
```

### Brave Search Integration

Enable web search via Brave Search API.

#### Web UI Setup
1. Sign up at [Brave Search API](https://api.search.brave.com) and generate a key.
2. Open **Config → Agent tools → Brave Search**.
3. Enable the integration and paste the API key (stored in the Vault as `brave_search_api_key`).
4. Save and restart.

#### YAML Reference
```yaml
brave_search:
    enabled: true
```

### GitHub Integration

Manage GitHub repositories, issues, pull requests, branches, files, commits, and workflow runs via the native `github` tool. Incoming GitHub webhooks are configured separately.

#### Web UI Setup
1. Open **Config → Productivity → GitHub**.
2. Enable the integration and enter the default **owner** (username or organisation).
3. For GitHub Enterprise, set **base_url** (e.g. `https://github.example.com/api/v3`).
4. Store a personal access token in the Vault (`github_token`).
5. Optionally enable **read-only** mode to block create/update/delete operations.
6. Choose allowed repositories. New selections are saved as `owner/repo`; legacy bare names only match the configured owner.
7. For incoming webhooks, open **Config → Communication → Webhooks**.
8. Save and restart.

#### YAML Reference
```yaml
github:
    enabled: false
    readonly: false
    owner: ""
    default_private: false
    base_url: ""                  # GitHub Enterprise API base URL (optional)
    allowed_repos: []             # prefer owner/repo; empty = only AuraGo-created repos
```

`allowed_repos` is a strict allowlist. An empty list does not mean "all repos"; it only permits repositories AuraGo created through `create_repo` and tracked with `agent_created=true`. Manual `track_project` entries are local inventory and do not grant remote repository access.

#### Agent Tool: `github`

| Operation | Description |
|-----------|-------------|
| `list_repos`, `search_repos` | List or search repositories |
| `create_repo`, `delete_repo`, `get_repo` | Repository lifecycle |
| `list_issues`, `create_issue`, `close_issue` | Issue management |
| `list_pull_requests`, `list_branches` | PR and branch listing |
| `get_file`, `create_or_update_file`, `list_commits` | File and commit access |
| `list_workflow_runs` | CI/CD workflow runs |
| `list_projects`, `track_project`, `untrack_project` | Local project tracking |

> [!TIP]
> **Vault:** Store the token as `github_token`. Never put API tokens in `config.yaml`.

#### Webhooks (Separate)

#### Web UI Setup
1. Open **Config → Communication → Webhooks**.
2. Enable webhooks and configure the limits.
3. Save.

#### YAML Reference
```yaml
webhooks:
    enabled: true
```

### VirusTotal Integration

Scan files and URLs for malware.

#### Web UI Setup
1. Sign up at [VirusTotal](https://www.virustotal.com) and copy your API key.
2. Open **Config → Networking & security → VirusTotal**.
3. Enable the integration and paste the API key (or store it in the Vault).
4. Save and restart.

> 🔒 The API key is stored in the Vault as `virustotal_api_key`, not in `config.yaml`.

#### YAML Reference
```yaml
virustotal:
    enabled: true
```

### Browser Automation

Headless browser automation for forms, screenshots, and web interactions.

#### Web UI Setup
1. Open **Config → Agent tools → Browser Automation**.
2. Enable the integration.
3. Configure **Headless Mode** and screenshot directory.
4. Save and restart.

The Browser Automation sidecar requires `AURAGO_BROWSER_AUTOMATION_TOKEN` by default. AuraGo injects it automatically for managed sidecars; set it explicitly when running the sidecar manually. Use `AURAGO_BROWSER_AUTOMATION_ALLOW_UNAUTH=1` only for isolated local development.

If the sidecar image is missing and `browser_automation.auto_build` is on (the default), AuraGo builds `Dockerfile.browser_automation` from `browser_automation.dockerfile_dir` with the Docker CLI on the engine in `docker.host`, the engine that also runs the sidecar. An inherited `DOCKER_HOST` or `DOCKER_CONTEXT` does not redirect the build. If that engine refuses the build with a 403-style answer (a socket proxy with `BUILD=0`), AuraGo retries once on the Docker CLI's default engine (`DOCKER_HOST` from AuraGo's environment, else the local socket) when that is a different engine; if `docker.host` still has no image afterwards, the build fails with a hint. Release installs ship neither the Dockerfile nor the sidecar sources: set `browser_automation.dockerfile_dir` to an AuraGo source checkout (relative paths start at AuraGo's working directory), or build `aurago-browser-automation:latest` yourself.

#### YAML Reference
```yaml
browser_automation:
    enabled: true
    headless: true
    screenshots_dir: "browser_screenshots"
```

### here.now Integration

here.now hosts permanent static sites behind the fixed API base `https://here.now`. The agent can list, describe, publish, update, duplicate, and restore versions of sites, and manage access rules. The API key is stored only in Vault key `here_now_api_key`; anonymous or unauthenticated publishing paths are deliberately unsupported.

#### Web UI Setup
1. Open **Config → Storage & publishing → here.now**.
2. Enable the integration and store the API key in the Vault.
3. Enable only the granular permissions you need.

#### Agent Tools

- `here_now_sites` — list/read sites and versions (read-only).
- `here_now_site` — mutations: `publish`, `update`, `duplicate`, `restore_version`, `update_metadata`, `update_access`, `set_password`, `remove_password`, `delete_site`, `delete_version` (deletions additionally require `confirm: true`).
- Homepage projects can alternatively publish through the Homepage `deploy_here_now` operation; the ledger records the deployment only after finalization and URL verification.

Publishing first snapshots the project directory into a private temporary tree (path traversal, symlink, special-file, and count checks, at most 1,000 files) and uploads only that snapshot; the snapshot is always removed afterward. Uploads use DNS-pinned connections, upload redirects are blocked, and every redirect of a site verification is re-pinned and validated. Ambiguous outcomes are reported as `here_now_outcome_unknown` and are never replayed automatically.

#### YAML Reference
```yaml
here_now:
    enabled: true
    readonly: true
    allow_publish: false
    allow_site_management: false
    allow_access_management: false
    allow_delete: false
    default_account: ""       # empty = personal account
```

### GolangciLint Integration

Code quality checks for Go code via golangci-lint.

**Web UI:** no Config section — set `golangci_lint.enabled` in the `config.yaml`.

#### YAML Reference
```yaml
golangci_lint:
  enabled: true
```

### Homepage and Site Projects

AuraGo can scaffold, edit, build, deploy, and track **static site / homepage** projects through agent tools.

#### Web UI Setup
1. Open **Config → Apps & workspaces → Homepage**.
2. Enable the integration and set the project paths if needed.

| Area | Tools |
|------|-------|
| Registry & history | `homepage_registry` — register projects, log edits/deploys/issues, read **project history** |
| Files | `homepage_file`, `homepage_project` |
| Build & deploy | `homepage_deploy`, `homepage_quality` |
| Design rules | Global `prompts/rules/homepage/DESIGN.md`; per-project `DESIGN.md` adds design context only |

**Docker socket proxy:** the Homepage tool builds its dev image `aurago-homepage:latest` on first use. The default Compose socket proxy refuses builds (`BUILD=0`); `init` then fails with `homepage_image_build_forbidden`, and **Config → Apps & workspaces → Homepage** shows the command that builds the image on the Docker host: `docker exec aurago /app/aurago --print-homepage-dockerfile | docker build -t aurago-homepage:latest -`. See [Docker Socket Security](../../docker_installation.md#4-docker-socket-security).

Call `list_history` before major edits and `add_history` after meaningful changes. New projects are registered automatically on `init_project`.

#### YAML Reference
```yaml
homepage:
  enabled: true
```

---

## Data, Documents & Knowledge

External data sources, document archives, and local knowledge stores.

### Google Workspace

Connect AuraGo to Gmail, Google Calendar, and Google Drive.

#### Web UI Setup
1. Open **Config → Productivity → Google Workspace**.
2. Enable the integration and select the services you want (Gmail, Calendar, Drive, Docs, Sheets).
3. Enter your **OAuth Client ID**.
4. Save and restart.
5. Trigger a Google operation in chat; AuraGo will provide an authorization URL. Approve it in your browser and submit the redirected URL back to AuraGo.

Authentication runs through the Web UI; the token is stored in the Vault.

#### YAML Reference
```yaml
google_workspace:
    enabled: true
    gmail: true
    calendar: true
    drive: true
    client_id: "YOUR_CLIENT_ID"
```

### Google Workspace Through gog

Alongside the native Google Workspace integration, AuraGo can use its managed **gog** helper. Accounts, credentials and permissions of the two paths are independent; no mail application is installed — Gmail works through the agent.

#### Web UI Setup
1. Open **Config → Productivity → Google Workspace via gog**.
2. Explicitly install the helper (verified package against AuraGo's embedded SHA-256 manifest), enable the integration, add an account, pick services with read/create/update/delete grants, then start the OAuth login.
3. Docs, Sheets and Slides tests need an existing test object's ID.
4. Merely opening Config never contacts Google.

**Important:**
- The integration starts disabled and read-only; leaving read-only mode requires an explicit configuration change. Gmail sending has its own grant.
- OAuth still needs a Google Cloud project, enabled APIs and user consent. Secrets live only in Vault keys `oauth_gog_client_<id>` and `oauth_gog_token:<id>` (export-deny).
- Processes receive a short-lived access token, an isolated `GOG_HOME` and a minimal environment.
- The agent tools (`gog_accounts` plus `gog_gmail`, `gog_calendar`, `gog_drive`, `gog_docs`, `gog_sheets`, `gog_slides`, `gog_contacts`, `gog_tasks`) expose 68 fixed operations — no arbitrary CLI, flags or free URLs. Details: [chapter 22](22-internal-tools.md) and the [gog deep dive](../../gog.md).

#### YAML Reference
```yaml
gog:
    enabled: false
    # accounts, grants and agent/desktop access are managed in the Config UI
```

### SQL Connections Integration

Connect to external SQL databases (PostgreSQL, MySQL/MariaDB, SQLite).

#### Web UI Setup
1. Open **Config → Infrastructure & monitoring → SQL Connections**.
2. Enable the integration.
3. Add a connection with **Driver**, **Host**, **Port**, **Database**, **Name**, and **User**. New PostgreSQL/MySQL connections need an explicit **SSL Mode** (`ssl_mode`; the form pre-selects **Require**); use **Disable** only for local containers. Connections that are already stored keep their mode. For MySQL, **Require** (like the verify modes) also verifies the server certificate against the AuraGo host's trust store, so a self-signed MySQL server needs its CA in that trust store or a different mode.
4. Store credentials in the Vault.
5. Adjust `max_result_rows` and timeouts as needed.
6. Save and restart.

> [!WARNING]
> **Security:** Use dedicated read-only users when possible.

#### YAML Reference
```yaml
sql_connections:
    enabled: true
    readonly: false                      # global: blocks all mutating queries
    allow_management: false              # lets the agent create/update/delete connections
    max_pool_size: 5
    connection_timeout_sec: 30
    query_timeout_sec: 120
    max_result_rows: 1000
    rate_limit_window_sec: 1
    idle_ttl_sec: 600
```

### Paperless NGX Integration

Search and manage documents in Paperless-ngx.

#### Web UI Setup
1. Open **Config → Productivity → Paperless-ngx**.
2. Enable the integration. Turn on **read-only** when the agent should only search and read.
3. Enter the **URL**, for example `https://paperless.example.com`, and save the configuration. The URL and toggles apply on config save.
4. Store the API token in the Vault as `paperless_ngx_api_token`. Saving the vault secret applies the token immediately.

The agent tool accepts `correspondent` or `name`, and `document_type` or `category`. When both names are set, `correspondent` and `document_type` win. Tag search uses exact names and requires every tag. Upload sends text and returns a task id while Paperless is still processing. Update adds tags and keeps existing ones. It does not write tags that are already present, and it leaves tags unchanged when the document has no tag list. Get and download return OCR text, truncated at 8000 characters, and say so when text was cut. `readonly` blocks upload, update, and delete.

#### YAML Reference
```yaml
paperless_ngx:
    enabled: true
    readonly: false
    url: "https://paperless.example.com"
```

### Obsidian Integration

Connect AuraGo to your Obsidian vault for notes and knowledge management.

#### Web UI Setup
1. Open **Config → Productivity → Obsidian**.
2. Enable the integration.
3. Enter the **Local REST API** host/port and store `obsidian_api_key` in the Vault.
4. Save and restart.
5. Select **Test connection**. AuraGo checks the public plugin status without validating the key or reading notes. If it fails, open Obsidian and check the plugin, host, port and HTTPS settings.

#### YAML Reference
```yaml
obsidian:
    enabled: true
    host: "127.0.0.1"
    port: 27124
    use_https: true
    readonly: false
```

### Local Wikipedia

One complete Wikipedia edition on your AuraGo host, readable offline by the agent and in the **Wikipedia** desktop app. AuraGo downloads a Kiwix ZIM file and reads it and its search index in pure Go: no container, no sidecar, no kiwix-serve.

#### Web UI Setup

1. Open **Config** and select **Local Wikipedia** in the **Agent Tools** group (or search the sidebar for it).
2. Turn on **Enable Local Wikipedia**, choose the **Language** (default: system language) and the **Variant** (**Without media** or **With media**), and click **Save**.
3. Check the edition box (date, size, articles, free space), click **Install** and confirm. The download runs in the background; you can close the page.
4. After the checksum and archive checks the status turns **Ready**. The agent tool `local_wikipedia` and the desktop app are now available.

Sizes range from about 0.9 GB (Hindi, without media) to 127 GB (English, with media); German without media is 18.6 GB. AuraGo does not start the download when the free space is below the remaining size plus a margin (at least 1 GiB) and pauses before the disk fills up. **Cancel download** keeps the partial download for **Resume**; after a restart an unfinished download waits for **Resume**. A failed install or update never takes a working edition away, unless you let AuraGo delete the old edition first. A daily catalog check shows a hint on the config page, as **New edition** on the dashboard badge and in the app; updates install only on click.

#### YAML Reference

```yaml
local_wikipedia:
    enabled: false
    agent_access: true
    language: ""        # empty = AuraGo system language
    variant: nopic      # nopic (without media) | maxi (with media)
    data_dir: ""        # empty = <data_dir>/wikipedia; fixed in Docker
    update_check: true
```

Sizes per language, directory rules for systemd and Docker, error codes, network hosts and licenses are in [Local Wikipedia](../../local-wikipedia.md). Key reference: [Chapter 7](07-configuration.md#local-wikipedia).

---

## Media & Entertainment

Media servers, conversion, downloads, radio, and games.

### Jellyfin Integration

Manage your Jellyfin media server.

#### Web UI Setup
1. Open **Config → Infrastructure & monitoring → Jellyfin**.
2. Enable the integration.
3. Enter the **Host**, **Port**, and enable **HTTPS** if needed.
4. Store the API key in the Vault.
5. Save and restart.

#### YAML Reference
```yaml
jellyfin:
    enabled: true
    readonly: false
    allow_destructive: false
    host: "jellyfin.local"
    port: 8096
    use_https: false
    insecure_ssl: false
```

### Media Registry Integration

Register and track media assets.

#### Web UI Setup
1. Set `media_registry.enabled` in the `config.yaml` — the block has no own Config menu entry. Manage the assets in the **Gallery** (`/gallery`).
2. Save and restart.

#### YAML Reference
```yaml
media_registry:
    enabled: true
```

### Media Conversion Integration

Media conversion via FFmpeg and ImageMagick. Converts audio, video, and image files between formats.

#### Web UI Setup
1. Open **Config → Media → Media Conversion**.
2. Configure the paths to FFmpeg/ImageMagick.

#### YAML Reference
```yaml
tools:
  media_conversion:
    enabled: true
    readonly: false
    ffmpeg_path: ""
    imagemagick_path: ""
    timeout_seconds: 120
    max_file_size_mb: 500
```

### Video Download Integration

Video download via yt-dlp (YouTube and other platforms). Supports Docker and native mode. `default_format` below is the 720p selector used for new installs. An empty value selects `best` at download time.

#### Web UI Setup
1. Open **Config → Media → Video & YouTube**.
2. Configure the mode (docker/native) and the download directory.

#### YAML Reference
```yaml
tools:
  video_download:
    enabled: true
    readonly: false
    allow_download: false
    allow_transcribe: false
    mode: "docker"
    yt_dlp_path: ""
    download_dir: "data/downloads"
    max_file_size_mb: 500
    timeout_seconds: 300
    default_format: "bestvideo[height<=720]+bestaudio/best[height<=720]/best"
    max_search_results: 10
    container_image: "ghcr.io/jauderho/yt-dlp@sha256:90cd9016efc4451153c8bc35cc7a0d9a8cba0e796818e52f3b4d28b9736ac91c"
    auto_pull: true
```

### Send YouTube Video Integration

Enables sending YouTube videos as embedded players in chat messages.

#### Web UI Setup
1. Open **Config → Media → Video & YouTube**.
2. Enable the integration.

#### YAML Reference
```yaml
tools:
  send_youtube_video:
    enabled: true
```

### Retro-Net and Personal Radio on the Desktop

Two more Desktop features with integration overlap:

- **Retro-Net** turns the Desktop **Terminal** into a dialing directory for text services that are still online (Telnet BBSes, C64 boards, MUDs and more). It is enabled by default (`virtual_desktop.retronet_enabled`); every connection runs through the AuraGo server. Described in [chapter 4](04-webui.md#retro-net-in-the-terminal) and the [Retro-Net deep dive](../../retro-net.md).
- **Personal Radio** is a built-in Desktop app for your own station: imported and/or generated music, LLM moderation in your station's style and optional researched news through the active speech output. Described in [chapter 4](04-webui.md#personal-radio) and the [Personal Radio deep dive](../../personal-radio.md).

### Game Maker Studio

Game Maker Studio is the isolated Virtual Desktop workspace for building offline, single-player browser games. It is disabled and read-only by default. Enable it under **Config → Apps & workspaces → Game Maker Studio**, then open **Game Maker Studio** from the Virtual Desktop.

#### Workflow and Runtimes

1. Create a 2D or 3D project, describe the game, select a configured provider/model, and optionally enable image or music generation.
2. AuraGo runs the job in a staging directory. Phaser `4.2.1` is used for 2D and Three.js `0.186.1` for 3D; both runtimes are embedded and offline.
3. Pure-Go esbuild validation must pass before the staged result becomes the next published revision. A failed or cancelled job leaves the last playable revision untouched.
4. Use the same window to follow progress, diagnostics, preview, revisions, restore, and ZIP export. Only one writer job runs globally.

Images can be used as sprites, backgrounds, textures, or UI art. Music can become a local background track; sound effects use procedural Web Audio. Generator failure, disabled configuration, or exhausted budget produces a visible procedural fallback. AuraGo does not claim to generate 3D models.

#### Isolation and Preview Security

Game Maker jobs receive only the project tools, asset/validation tools, and the curated Agent Skill listing/activation tools. Generic filesystem, shell, Python, network, Desktop, Homepage, and `invoke_tool` access is excluded. Curated skill packages are restored from the embedded, verified bundle when local files drift.

Preview iframes use short-lived project/job-bound tokens, omit `allow-same-origin`, block external connections through a restrictive CSP, and expose only a bounded, validated diagnostic `postMessage` channel. Revision blobs are SHA-256 addressed and deduplicated. ZIP export excludes staging data, preview tokens, ledger metadata, and AuraGo secrets, while including local runtimes and third-party notices.

See [Game Maker Studio](../../game-maker-studio.md) for limits, revision APIs, and the complete export contract.

---

## Remote Control, Sandbox & Virtual Workspaces

Remote control, hardened execution environments, and virtual workplaces.

### Remote Control Integration

Receive commands from other AuraGo instances.

#### Web UI Setup
1. Open **Config → Infrastructure & monitoring → Remote Control**.
2. Enable the integration.
3. Set the **Discovery Port** and **Allowed Paths**.
4. Save and restart.

#### YAML Reference
```yaml
remote_control:
    enabled: true
    discovery_port: 8092
    allowed_paths:
      - "/home/aurago"
```

`allowed_paths` is an explicit allowlist for remote file operations (reads, writes and directory listings) and the default for every remote device without its own `allowed_paths` (set per device with `PUT /api/remote/devices/{id}`); a device's own list replaces it. Leaving this list empty therefore blocks file operations only on devices without their own list: with both lists empty a device has no file or shell access. Shell commands on a remote agent (`shell_exec`, shell sessions) also require at least one such path: AuraGo refuses them before dispatch and the agent refuses them again, while AgoDesk companions keep their own local shell settings. A saved change to the global list applies at once: AuraGo checks against it and pushes it to connected agents without their own list.

When AuraGo serves HTTPS itself, the **Auto detect** connection route (`connection_mode: auto`) puts a `wss://` URL on `server.https.https_port` into agent downloads, so the agent must trust the certificate (Let's Encrypt or a custom trusted certificate); with a self-signed certificate use **Manual supervisor URL** (`connection_mode: manual`) pointing at a route with a trusted certificate (a Cloudflare Tunnel or a reverse proxy, not `wss://host:https_port` again) or **Use Tailscale network** (`connection_mode: tailscale`).

> [!NOTE]
> **Upgrade note (enrollment key split):** Enrollment tokens issued before the upgrade are invalid; create new ones.
> Remote agents deployed before the upgrade cannot reconnect and must be replaced with a download from the upgraded AuraGo (**Remote Control**). Their device keys survive, so no re-enrollment is needed.
> The supervisor logs `unsupported frame version` for each affected device.
> A token's enrollment key is held in the Vault as `remote_enroll_key_<id>` until the token is used, or swept after it expires (at the next token issuance).

#### AgoDesk / AgoChat Desktop Companion

AuraGo can pair with the **AgoDesk** desktop client over WebSocket. When a device is connected, the agent can send proactive messages via `send_agodesk_chat` and execute remote desktop commands through the AgoDesk protocol.

**Prerequisites:**
- `remote_control.enabled: true`
- AgoDesk client connected and paired (`/api/agodesk/ws`)

**Setup:**
1. Install and open the AgoDesk desktop client.
2. Pair with AuraGo (one-time `pairing_token` or stored `device_id` + `shared_key_proof`).
3. The connected device appears in the agent context as a **REACHABLE CHAT CHANNEL** with its `device_id`.

**Agent tool:** `send_agodesk_chat` — send proactive text to a paired device.

```json
{
  "action": "send_agodesk_chat",
  "device_id": "dev-abc123",
  "message": "Your backup finished successfully."
}
```

> [!NOTE]
> Full protocol reference: [`documentation/agodesk_backend_protocol.md`](../../agodesk_backend_protocol.md) (pairing flow, capabilities, desktop commands).

**API:** `GET /api/remote/devices` lists connected RemoteHub/AgoDesk devices.

### Sandbox Integration

Run isolated tool executions.

#### Web UI Setup
1. Open **Config → Agent tools → Sandbox**.
2. Enable the integration.
3. Choose a **Backend** (e.g., `docker`), set the timeout, and enable network access if needed.
4. Save and restart.

#### YAML Reference
```yaml
sandbox:
    enabled: true
    backend: docker
```

### Shell Sandbox Integration

Linux Landlock-based sandbox for shell commands. Restricts filesystem access, CPU time, and memory for shell operations when explicitly enabled and available.

#### Web UI Setup
1. Open **Config → Agent tools → Sandbox**.
2. Enable the shell sandbox and configure its limits (below the Docker sandbox settings).

> [!TIP]
> The optional Landlock layer is Linux-only and `shell_sandbox.enabled` defaults to `false`. The standard execution supervisor remains fail-closed. Linux/macOS host-shell execution without isolation requires explicit `agent.allow_unsandboxed_shell: true` or `agent.allow_unsafe_host_execution: true`, including inside Docker. Missing or null `allow_unsandboxed_shell` stays false on loading and upgrades; explicit values, including true written by an older upgrader, remain unchanged. Review those grants before enabling host execution. The former implicit host-shell exemption and its `shell_unsafe_host_legacy` hint have been removed.

Shell and Python child processes receive a filtered environment by default, so host secrets such as master keys, API keys, tokens, and passwords are not inherited by agent-controlled subprocesses. `DOCKER_HOST` and the other Docker client variables (`DOCKER_TLS_VERIFY`, `DOCKER_CERT_PATH`, `DOCKER_CONFIG`, `DOCKER_CONTEXT`, `DOCKER_API_VERSION`) are only passed to shell commands and host Python while the Docker tool is enabled (`docker.enabled`). Skills (Python skills, daemon skills and Agent Skill scripts) still receive `DOCKER_HOST`: installed skills are treated as trusted, and the Docker manager skill template depends on it.

#### YAML Reference
```yaml
shell_sandbox:
  enabled: false
  allow_unsafe_fallback: false
  max_memory_mb: 1024
  max_cpu_seconds: 30
  max_processes: 50
  max_file_size_mb: 100
  allowed_paths:
    - path: "/tmp"
      readonly: false
```

### Python Tool Bridge

Allows **Python skills** to call selected native AuraGo tools through a run-bound bridge. Isolated foreground workers and daemon skills use their supervisor's broker; they receive no bridge token or URL. Disabled by default. See [isolated code execution](../../isolated-executor.md#tool-bridge) for transport, lifetime and policy limits.

#### Web UI Setup
1. Open **Config → Agent tools → Skill Manager**.
2. Enable the bridge.
3. Add tool names to the **allowed_tools** whitelist (empty = no tools callable).
4. Optionally allow named SQL connections for `sql_query` via the bridge.
5. Save and restart.

#### YAML Reference
```yaml
tools:
    python_tool_bridge:
        enabled: false
        allowed_tools: []              # explicit whitelist required, e.g. ["api_request", "sql_query"]
        allowed_sql_connections: []    # SQL connection names; empty = block SQL bridge calls
```

Skills declare bridge usage in their manifest via `internal_tools`. The agent does not call the bridge directly — skills invoke it at runtime.

> [!WARNING]
> **Security:** Only whitelist tools a skill truly needs; keep secret and Vault tools out of the list. Shell, Python, skill execution and `invoke_tool` reentry are blocked even when allowlisted. Background actions requiring authorization need matching action rules.

### Skill Manager Integration

Upload and enable custom Python skills.

#### Web UI Setup
1. Open **Config → Agent tools → Skill Manager**.
2. Enable the integration.
3. Configure upload limits and scanning options.
4. Save and restart.

#### YAML Reference
```yaml
tools:
    skill_manager:
        enabled: true
        allow_uploads: true
```

### Daemon Skills

Long-running Python skills that stay active in the background and can wake the agent on events (e.g. file watchers, polling loops). Managed via the `manage_daemon` tool and the dashboard **Daemon Skills** card.

#### Web UI Setup
1. Open **Config → Agent tools → Daemon Skills**.
2. Enable daemon skills (opt-in, disabled by default).
3. Configure concurrency and wake-up cost limits.
4. Upload or enable a skill with `daemon: true` in its manifest.
5. Save and restart.

#### YAML Reference
```yaml
tools:
    daemon_skills:
        enabled: false
        max_concurrent_daemons: 5
        global_rate_limit_secs: 60
        max_wakeups_per_hour: 6
        max_budget_per_hour: 0.50
```

#### Agent Tool: `manage_daemon`

| Operation | Description |
|-----------|-------------|
| `list` | List all running daemons |
| `status` | Get status for a specific daemon (`skill_id` required) |
| `start` / `stop` | Start or stop a daemon by skill ID |
| `reenable` | Re-enable an auto-disabled daemon |
| `refresh` | Rescan skills from disk and reconcile running daemons |

> [!WARNING]
> **Cost control:** `max_wakeups_per_hour` and `max_budget_per_hour` act as circuit breakers to prevent runaway LLM costs from frequent daemon wake-ups.

### Virtual Desktop Integration

Workspace-backed browser desktop for local apps, generated apps, file work, Code Studio, and managed Docker software.

#### Web UI Setup
1. Open **Config → Apps & workspaces → Virtual Desktop**.
2. Enable the workspace, configure agent control, and adjust the Code Studio limits.

#### Related Tool Toggles

The focused tools `virtual_desktop_files`, `virtual_desktop_apps` and `virtual_desktop_widgets` are exposed only when both `tools.virtual_desktop.enabled` and `virtual_desktop.allow_agent_control` are true. Office document/workbook tools also require the virtual desktop to be enabled.

#### Desktop Software Store

The Software Store installs AuraGo-managed Docker apps into the virtual desktop environment. Current catalog entries include Homarr, n8n, Node-RED, Open WebUI, ByteStash, IT-Tools, File Browser Quantum, OliveTin, AdGuard Home, Excalidraw, Uptime Kuma, Stirling PDF, QuakeJS (rootless), RomM, Beszel, Dozzle, Arcane, code-server, Termix, CommandCode, Velxio, and OpenSCAD. Arcane uses a Docker socket proxy companion for Docker management access. Termix starts with a `guacd` companion container so its Web UI can manage SSH, RDP, VNC, and Telnet sessions.

#### YAML Reference
```yaml
tools:
  virtual_desktop:
    enabled: false
  office_document:
    enabled: false
    readonly: false
  office_workbook:
    enabled: false
    readonly: false

virtual_desktop:
  enabled: true
  readonly: false
  allow_agent_control: false
  allow_generated_apps: true
  allow_python_jobs: false
  workspace_dir: agent_workspace/virtual_desktop
  max_file_size_mb: 50
  max_ws_clients: 8
  code_studio:
    enabled: true
    image: ghcr.io/antibyte/aurago-code-studio:latest
    auto_start: false
    auto_stop_minutes: 30
    max_memory_mb: 4096
    max_cpu_cores: 2
    allow_network: false
```

### Virtual Computers

Virtual Computers manages the complete Boring Computers deployment through AuraGo. It can provision the private `boringd` control plane locally on a Linux/KVM host or on a selected SSH host and exposes the management app through the authenticated AuraGo origin.

```yaml
virtual_computers:
    enabled: false
    auto_setup: false
    readonly: false
    control_plane:
        mode: ssh_host          # ssh_host or local_host
        host: ""
        ssh_port: 22
    default_template: python
    default_ttl_seconds: 600
    max_ttl_seconds: 900
    max_running_machines: 3
    allow_internet: false
    allow_persistent: false
    allow_publish: false
    allow_volumes: false
    allow_agent_tasks: false
    agent_provider: ""       # Anthropic provider ID for legacy agent tasks only
    storage:
        mode: managed_garage   # managed_garage (default) or external_s3
    agent_control:
        enabled: false         # stateful workspaces with AuraGo as the agent
        default_template: desktop
        max_active_workspaces: 2
```

The management application is available directly at `/boring-computers/`; it is omitted from the Chat integrations drawer. Keep ports `18081` and `18082` private; remote access should go through AuraGo or Tailscale. Read-only mode blocks mutations, Live VNC, terminal writes, and new or cancelled agent tasks at the AuraGo boundary. Credentials and the boringd token remain server-side. The **New computer** dialog has a Network choice (**Internet**/**Offline**) for both `python` (without desktop) and `desktop` templates: when **Allow internet** is enabled in Virtual Computers, **Internet** is preselected and can be toggled per machine; with the gate off only **Offline** is available, and an internet-enabled launch is rejected at the server boundary.

**Volume storage:** the default is **Managed Garage** — AuraGo runs a pinned Garage container (`aurago-boring-garage`, bound only to `127.0.0.1:3900`) with data under `data/sidecars/garage`. Garage keys (`virtual_computers_garage_*`) are stored separately from external S3 keys in the Vault and are never exported to Python/skills. `external_s3` remains available for existing setups. Switching the storage mode while volumes exist requires a one-time authorization token; source objects are never auto-deleted. The agent cannot see or manage the Garage container (same fail-closed pattern as the local-LLM manager).

**Agent modes:** `allow_agent_tasks` only starts the legacy boringd LLM agent with a configured Anthropic provider. Prefer `agent_control.enabled` instead: stateful shell/browser workspaces where the normal AuraGo agent keeps reasoning, tools, and Guardian. Legacy jobs are superseded by workspaces.

See [Virtual Computers](../../virtual_computers.md) for setup modes, screenshots, VNC, headless terminals, volumes, task history, and repair behavior.

### System World

**System World** shows your system as an island on the Virtual Desktop: terraces above a lagoon, waterfalls in the cliffs behind them, gardens, a harbour, and seven buildings. Each building stands for one area, for example the agent tower, the memory archive, or the copper foundry for the infrastructure. Everything runs locally in the browser. Exploration and decorative life never call an LLM.

The lantern on each building shows its state: amber is idle, green is running, red is an error, and grey means old or missing data. You can look at the island from above, walk through its streets and halls, ride the tram, take the lift to the sky deck, and fly with the hover pack. Telescopes zoom onto an area and name its current state. You can also sail a race boat to four small islands, read the information terminals, play four games in the games hall, and make a call from the telephone booth; the telephone needs **Live Speech** set up. Set the time of day and the weather in the app, and turn on sound and music when you want them. Life in the streets is decoration and claims no completed system work.

Details: the [System World deep dive](../../system-world-2.md).

### Layerling (Desktop CAD)

**Layerling** is an optional, locally shipped browser CAD editor on the Virtual Desktop. At runtime it needs no Docker container, Node server or separately installed skill — Node is only used when rebuilding the pinned vendor assets.

#### Web UI Setup
1. Enable it in **Config → Apps & workspaces → Virtual Desktop**. Open the editor from the *Creative* category; the window follows the Desktop's language and theme (German for a German Desktop, English otherwise). **Fullscreen** hides the browser chrome and Desktop frame (`Esc` returns).

**Important:**
- Projects save as `.lyl` (suggested folder: `Documents/Layerling`); STL, OBJ, 3MF, STEP/STP and SVG can be opened with Layerling from the file manager. Export: STL, OBJ, 3MF, STEP or PNG.
- Saving checks the version read when opening (conflict: Replace / Save a copy / Cancel); unsaved edits keep a browser-local recovery draft.
- **Agent access defaults to Off**, independently of the activation switch: **Read** permits inspection and previews, **Read and write** additionally model edits and Desktop file writes. Desktop agent access and readonly remain upper bounds.
- Version 1 needs an open browser editor — no headless CAD, no collaborative simultaneous editing, no direct printer control.
- Upstream is Layerling **1.214.0** (AGPL-3.0-only); the editor's source links provide the corresponding source archive.

Details: the [Layerling deep dive](../../layerling.md).

#### YAML Reference
```yaml
virtual_desktop:
    layerling:
        enabled: false          # local browser CAD editor; no runtime sidecar
        agent_access: "off"     # off, read, write; also requires Desktop agent permissions
```

### RuView (Wi-Fi Sensing)

**RuView** integrates Wi-Fi sensing ([RuView v3122](https://github.com/ruvnet/RuView)) including its dashboard, observatory, pose fusion, calibration, recording and training views. AuraGo's management speaks all 16 languages; upstream views keep their original language. Wi-Fi sensing is experimental — connectivity proves nothing about measurement, presence or pose accuracy.

#### Web UI Setup
1. Open **Config → Smart home & devices → RuView**.
2. Enable the integration, pick a runtime and source, and save.
3. Start and agent access are disabled by default; read-only starts enabled.
4. **Open RuView** opens the desktop app, where the next step in the Status view (**Install** or **Start service**) and the **⋯** menu (**Install service**) manage a managed runtime.
5. **Configure board** flashes ESP32 firmware over USB (Web Serial) and provisions Wi-Fi. Walkthrough: [Chapter 30](30-ruview.md).

**Runtimes:**

| Runtime | Intended use |
|---------|--------------|
| Managed Docker | Linux sensing server for ESP32 CSI or an explicit demo; AuraGo creates and stops its own labelled container |
| Native host | Verified Windows amd64 package (no other native package ships in this release); hosts need a working Wi-Fi adapter for RSSI |
| External | Existing RuView service at the saved HTTP(S) origin; private/loopback access requires `allow_private` |

**Important:**
- The agent tool `ruview` (read-only) offers only `status`, `nodes`, `sensing`, `model_info`, `recordings`, and `presence` — never install, flash, configure, calibrate, record or train. `fresh: false` does not prove presence, and a simulation is not a sensor.
- Tokens live in Vault keys `ruview_api_token` and `ruview_managed_token` (both export-denied for Python/agent).
- ESP32 reception needs explicit UDP publication: a concrete RFC1918 IPv4 LAN bind plus an allowlist of private sources (default port 5005).
- Managed recordings/models live under `data/ruview/data`; a storage watcher stops recordings in a controlled way at the budget (default 1024 MiB) but never deletes anything automatically.

Details: the [RuView deep dive](../../ruview.md).

#### YAML Reference
```yaml
ruview:
    enabled: false
    readonly: true
    agent_access: false
    mode: docker          # docker | native (Windows/macOS) | external
    source: esp32         # esp32 | wifi | simulated (explicit demo)
```

### Space Agent Integration

Managed Docker sidecar for [Space Agent](https://github.com/agent0ai/space-agent), an independent browser workspace for isolated tasks. Its provider credentials are configured in Space Agent, separately from AuraGo.

#### Web UI Setup
1. Open **Config → Apps & workspaces → Space Agent**.
2. Configure the repository URL, host, port, and HTTPS. The admin password and AuraGo bridge token are stored in the Vault.

When enabled, AuraGo builds the configured Space Agent Git ref with its authenticated `/api/message_async` instruction endpoint. The default ref is pinned to upstream commit `10f4ffdaf50a8136cf8450d17c11286178fd58e6`; explicitly configured refs such as `main` remain in effect. **Recreate** fetches that ref and builds the new image before replacing the running container; a source or build failure leaves the existing container in place. Space Agent's own release auto-update is disabled so it cannot replace the AuraGo-injected endpoint. Auth keys and customware persist under `data_path` and `customware_path`.

#### YAML Reference
```yaml
space_agent:
  enabled: true
  auto_start: true
  repo_url: "https://github.com/agent0ai/space-agent"
  git_ref: "10f4ffdaf50a8136cf8450d17c11286178fd58e6"
  container_name: aurago_space_agent
  image: aurago-space-agent:main
  host: "0.0.0.0"
  port: 3100
  https_enabled: true
  https_port: 3101
  customware_path: data/sidecars/space-agent/customware
  data_path: data/sidecars/space-agent/data
  admin_user: admin
  public_url: ""
```

### EvoMap Integration

EvoMap is an optional GEP/A2A integration for node status, connectivity tests, and registration. It is disabled and read-only by default. Foreign capsules and assets are treated as untrusted external data and are never executed automatically.

```yaml
evomap:
    enabled: false
    readonly: true
    base_url: https://evomap.ai
    node_id: ""
    request_timeout_seconds: 30
    max_result_bytes: 262144
    kg_enabled: false
    allow_publish: false
    allow_report: false
    allow_bounties: false
```

The API key and node secret are Vault-only (`evomap_api_key` and `evomap_node_secret`). The current MVP prepares publish, report, and bounty operations but denies them unless a later implementation explicitly enables them.

---

## Core Features & Meta

Platform features that are not classic integrations but are configured like one.

### Budget Tracking

Track and control LLM API costs.

#### Web UI Setup
1. Open **Config → AI models → Budget**.
2. Enable the integration.
3. Set your **Daily Limit**, the **warning threshold**, and the **Enforcement Mode** (`warn`, `partial`, or `full`).
4. Save and restart.

#### YAML Reference
```yaml
budget:
    enabled: true
    daily_limit_usd: 5
    enforcement: warn
```

### Inventory System

Device registry with SSH credential management and Wake-on-LAN support.

#### Web UI Setup
1. Open **Config → Infrastructure & monitoring → Devices**.
2. Enable the integration.
3. Configure `inventory_path` if using a custom database location.
4. Enable **Wake-on-LAN** if needed.
5. Save and restart.

#### YAML Reference
```yaml
sqlite:
    inventory_path: ./data/inventory.db

tools:
    inventory:
        enabled: true
    wol:
        enabled: true
```

#### Key Features
- **Device Registry**: Store devices (servers, VMs, Docker, network devices) with IP, port, SSH credentials
- **Wake-on-LAN**: Send magic packets to wake devices via stored MAC addresses
- **Credential Security**: SSH passwords and private keys stored in encrypted Vault
- **Tag-based Organization**: Group and search devices by tags

Use `register_device`, `query_inventory`, and `wake_on_lan` tools in chat.

### Heartbeat System

Background wake-up scheduler for autonomous status checks at configurable intervals.

#### Web UI Setup
1. Open **Config → Agent behavior → Heartbeat**.
2. Enable the integration.
3. Configure **Day Window** (default: 08:00–22:00, every 1h) and **Night Window** (default: 22:00–08:00, every 4h).
4. Toggle what to check: Tasks, Appointments, Emails.
5. Optionally add a custom prompt for heartbeat wake-ups.
6. Save and restart.

#### YAML Reference

The loader and scheduler read the `heartbeat:` section in `config.yaml`. Configure it through **Config → Agent behavior → Heartbeat** or edit the YAML directly. `config_template.yaml` includes every field. `heartbeat.enabled` activates the schedule; `day_time_window` and `night_time_window` each define `start`, `end` and `interval`. Persisted runtime state does not replace this configuration.

Defaults:

- **Day window:** 08:00 – 22:00, interval 1h
- **Night window:** 22:00 – 08:00, interval 4h
- **Checked sources:** Tasks, appointments, emails (toggleable in the UI)

#### Key Features
- **Time-aware guidance**: Different wake-up priorities based on time of day (morning check, midday review, evening summary, night quiet mode)
- **Overlap protection**: Prevents concurrent heartbeat executions
- **State persistence**: Persists last-run time to survive process restarts
- **Custom prompts**: Append user-defined instructions to every heartbeat wake-up

### Knowledge Graph Extraction

LLM-based entity and relationship extraction from conversations and files.

#### Web UI Setup
1. Open **Config → Agent tools → Tool Permissions**.
2. Enable the integration.
3. Configure **Auto Extraction** for nightly batch entity extraction.
4. Toggle **Prompt Injection** to include KG context in system prompts.
5. Set limits for prompt node count and character count.
6. Save and restart.

#### YAML Reference
```yaml
tools:
    knowledge_graph:
        enabled: true
        readonly: false
        auto_extraction: true
        prompt_injection: true
        max_prompt_nodes: 5
        max_prompt_chars: 800
        retrieval_fusion: true
```

#### Key Features
- **Entity Types**: person, device, service, software, location, project, concept, event
- **Relations**: runs_on, owns, manages, uses, depends_on, connected_to, related_to, part_of, deployed_on, located_in
- **Confidence Scoring**: Heuristic quality scoring (0.0–1.0) per extraction
- **Cross-enrichment**: RAG ↔ Knowledge Graph bidirectional fusion

### Co-Agents Integration

Spawn specialist sub-agents.

#### Web UI Setup
1. Open **Config → Agent behavior → Co-Agents**.
2. Enable the integration.
3. Choose which specialists to activate (Researcher, Coder, Designer, Security Expert, Writer).
4. Save and restart.

#### YAML Reference
```yaml
co_agents:
    enabled: true
    max_concurrent: 3
```

### Mission Preparation Integration

Pre-analyse missions before execution. The Mission Preparation service asks an LLM to create structured run guidance before a scheduled or manual mission starts.

It can generate essential tools, step plans, likely pitfalls, decision points, preload hints, and a confidence score. Prepared guidance is cached by mission checksum and invalidated when the mission changes. When enabled, scheduled missions can be prepared automatically before execution.

#### Web UI Setup
1. Open **Config → Agent behavior → Mission Preparation**.
2. Enable the integration.
3. Set timeout and confidence thresholds.
4. Save and restart.

#### YAML Reference
```yaml
mission_preparation:
    enabled: true
    timeout_seconds: 120
    auto_prepare_scheduled: true
    min_confidence: 0.5
```

### Firewall Integration

Linux firewall monitoring and management (iptables/ufw).

#### Web UI Setup
1. Open **Config → Networking & security → Firewall**.
2. Enable the integration and choose the mode (`readonly` or `guard`).
3. Configure the polling interval.
4. Save and restart.

#### YAML Reference
```yaml
firewall:
  enabled: true
  mode: "readonly"
  poll_interval_seconds: 60
```

### Invasion Control Integration

Remote deployment system for AuraGo worker instances (eggs) across nests.

#### Web UI Setup
1. Open **Invasion**.
2. Manage nests and deploy eggs.
3. Monitor status and send tasks remotely.

#### YAML Reference
```yaml
invasion_control:
  enabled: true
  readonly: false
```

### Egg Mode (Invasion Control)

Connect multiple AuraGo instances into a distributed nest (cluster). Individual instances are called "eggs".

#### Web UI Setup
1. On the **master:** open **Invasion** (`/invasion`) — manage nests/eggs and hatch deploys (this sets `egg_mode` on the worker automatically).
2. On a **standalone worker instance:** configure `egg_mode` only via YAML or environment variables (`AURAGO_EGG_MODE`, `AURAGO_MASTER_URL`, …) — there is no own Config menu entry.

#### YAML Reference
```yaml
egg_mode:
    enabled: false
    security_policy_version: 1
    master_url: "https://master.aurago.local:8088"
    egg_id: "egg-01"
    nest_id: "nest-main"
```

### Document Creator (Gotenberg) Integration

PDF creation and document conversion. Supports the built-in Maroto backend or an external Gotenberg sidecar.

#### Web UI Setup
1. Open **Config → Media → Document Creator**.
2. Choose the backend (maroto or gotenberg).
3. Configure the output directory and sidecar URL if needed.
4. Save and restart.

#### YAML Reference
```yaml
tools:
  document_creator:
    enabled: true
    backend: "maroto"
    output_dir: "data/documents"
    gotenberg:
      url: "http://gotenberg:3000"
      timeout: 120
```

### Security Proxy

Protection layer for publicly reachable AuraGo instances: TLS (Let's Encrypt for a domain), rate limiting, an IP filter and Basic Auth in front of AuraGo. AuraGo manages the proxy as a Caddy Docker container (`aurago-security-proxy`), writes its Caddyfile to `data/proxy/`, and exposes logs and lifecycle actions via API. Geo-blocking is planned but not implemented yet.

#### Web UI Setup
1. Open **Config → Networking & security → Security Proxy**.
2. Enable the proxy and enter the domain, ACME e-mail and ports.
3. Optionally enable rate limiting, the IP filter or Basic Auth.
4. Save. Enabling starts the proxy. Settings saved in the Config UI or the Vault apply to the next start or reload without restarting AuraGo. After changes to the domain, e-mail, rate-limit values, IP filter, Basic Auth or additional routes, press **Reload**. After changes to the ports or the container placement, press **Start**. To move the proxy to another `docker_host`, press **Destroy** first, then save the new `docker_host` and press **Start**. Reload only reapplies the Caddyfile and does not recreate the container (see [Reload](#reload)).

#### Basic Auth
Store the account in the Vault as `proxy_basic_auth_user` and `proxy_basic_auth_pass`. AuraGo writes only a bcrypt hash of the password into the Caddyfile (file mode 0600). With Basic Auth enabled but either secret missing, the proxy does not start and the UI names the missing secrets. User names must not contain `:`, quotes, backslashes or braces; passwords may be at most 72 bytes long.

#### Rate Limiting
The official Caddy image has no rate limiting. With rate limiting enabled, AuraGo builds the image `aurago-proxy:ratelimit-<version>` once from a pinned Caddy release and a pinned `caddy-ratelimit` module (Go module checksums are verified). The build needs Docker image-build access and internet access and takes a few minutes; later starts reuse the image. Each client IP may send `burst` requests within `burst / requests_per_second` seconds (sliding window), so short bursts pass and the average stays at `requests_per_second`. Rate limiting runs before Basic Auth and therefore also slows down password guessing. If the build fails, the proxy does not start, an already running proxy keeps running with its current Caddyfile, and the UI explains what is missing. With Docker read-only mode (`docker.read_only`) on, AuraGo can neither build the image nor create or change the proxy container; turn read-only mode off first.

While the first build of the rate-limit image or the first pull of the official Caddy image runs, the proxy's other actions wait for it: **Stop**, **Destroy**, **Reload**, another **Start** and the automatic start or stop after saving the config only run once it has finished or failed. The first build may hold these actions for up to 30 minutes, the first pull for up to 15 minutes. The status and the logs stay available.

#### AuraGo in Docker (Compose)
When AuraGo itself runs in a container, its paths and its container name only exist inside Docker. The proxy then mounts AuraGo's data volume (Docker Engine 26 or newer, for volume subpaths) or its bind-mounted data directory, joins AuraGo's non-internal network (in Compose the project's `default` network) and reaches AuraGo by container name. Without such a network it falls back to `host.docker.internal` and AuraGo's published port. Because the proxy container is attached to the Compose network, press **Destroy** before `docker compose down` removes that network.

The opt-in Compose socket proxy keeps `BUILD=0`, so AuraGo cannot build the rate-limit image there. Either set `BUILD=1` on the `docker-proxy` service, or build the image once on the Docker host. AuraGo reuses an existing image with exactly this tag, which belongs to the pinned Caddy and module versions of this AuraGo release:

```bash
docker build -t aurago-proxy:ratelimit-2.11.6-5625512f24f6 - <<'EOF'
FROM caddy:2.11.6-builder AS builder
RUN xcaddy build --with github.com/mholt/caddy-ratelimit@v0.1.1-0.20260612195517-5625512f24f6
FROM caddy:2.11.6
COPY --from=builder /usr/bin/caddy /usr/bin/caddy
EOF
```

A later AuraGo release that changes the pins needs a new image: the manual of that release shows the matching command, and the AuraGo log names the tag it expects.

#### Container Hardening
The proxy container keeps Caddy's root user and a writable root filesystem, but drops every Linux capability except the four Caddy needs and sets `no-new-privileges`:
- `NET_BIND_SERVICE`: the `caddy` binary of the official image and of the rate-limit image carries this file capability and does not start without it. It also allows ports 80 and 443 on older Docker engines.
- `DAC_OVERRIDE`: the Caddyfile (mode 0600) and `caddy_data` and `caddy_config` (mode 0750) belong to AuraGo's user. Without it Caddy can neither read its configuration nor store certificates.
- `CHOWN` and `FOWNER`: ownership changes on files Caddy did not create itself, for example certificates copied into `caddy_data`.

Certificates an earlier proxy container stored stay in use. A proxy container created by an earlier AuraGo version gets this profile at the next **Start**; **Reload** keeps the existing container.

The proxy counts as an AuraGo-managed container (owner `security-proxy`): on the **Containers** page, opening a terminal, updating or removing `aurago-security-proxy` asks for a confirmation, also for a container created by an earlier AuraGo version without AuraGo's labels. The agent's docker tool refuses `create` and `run` with this name, and Compose `up`/`create` of a stack that uses it as `container_name`; its other actions on the proxy container stay as they were. Use **Start**, **Stop**, **Reload** and **Destroy** in the proxy settings to manage it.

#### Reload
**Reload** rewrites the Caddyfile and runs `caddy reload` in the container. If Caddy rejects the new configuration, it keeps serving the previous one, AuraGo restores the previous Caddyfile, and the UI points to the proxy logs. Turning rate limiting on or off changes the image, so Reload then recreates the container. Otherwise Reload keeps the container as it is: port mappings, the Docker engine (`docker_host`) and the placement (mounts and network) only change when **Start** removes and recreates the container. Start works on the engine in the current `docker_host` (or `docker.host` while `docker_host` is empty). When a new value reaches a different Docker daemon, press **Destroy** before you switch; otherwise the old proxy keeps running on the previous engine. If you already switched, set the old value back, press **Destroy**, then switch again (or run `docker rm -f aurago-security-proxy` on the old engine).

#### YAML Reference
```yaml
security_proxy:
    enabled: true
    domain: "aurago.example.com"
    email: "admin@example.com"     # ACME contact
    https_port: 443
    http_port: 80
    docker_host: ""                # empty = docker.host
    rate_limiting:
        enabled: true
        requests_per_second: 10
        burst: 50
    ip_filter:
        enabled: false
        mode: "blocklist"          # or "allowlist"
        addresses: []              # IP addresses or CIDR ranges
    basic_auth:
        enabled: false             # Vault: proxy_basic_auth_user / proxy_basic_auth_pass
    additional_routes: []          # entries with name, domain and upstream
```

#### Runtime API

| Endpoint | Purpose |
|----------|---------|
| `GET /api/proxy/status` | Current proxy/container status |
| `POST /api/proxy/start` | Start the managed proxy container |
| `POST /api/proxy/stop` | Stop the proxy |
| `POST /api/proxy/destroy` | Remove the managed proxy container |
| `POST /api/proxy/reload` | Regenerate and reload the Caddy configuration |
| `GET /api/proxy/logs` | Fetch recent proxy logs |

### Output Compression

Reduces token consumption by filtering and deduplicating tool outputs before they enter the LLM context.

#### Web UI Setup
1. Open **Config → Agent behavior → Output Compression**.
2. Enable the integration.
3. Adjust thresholds (minimum characters, preserve errors).
4. Toggle compression for Shell, Python, API outputs, and advanced filters.
5. Save and restart.

#### Advanced Modes

| Mode | Default | Use case |
|------|---------|----------|
| `repetitive_substitution` | disabled | Replaces repeated long phrases in log-like output with a small dictionary. It skips errors, diffs, code/source reads, JSON documents, and exact-copy-sensitive tools. |
| `toon_json` | disabled | Converts known homogeneous API arrays to a compact TOON-style representation when it saves enough tokens. It skips `api_request` and file-read outputs. |

#### YAML Reference
```yaml
agent:
    output_compression:
        enabled: true
        min_chars: 500
        preserve_errors: true
        shell_compression: true
        python_compression: true
        api_compression: true
        repetitive_substitution:
            enabled: false
            lzw_enabled: true
            min_phrase_chars: 15
            min_occurrences: 3
            min_savings_percent: 15
            max_input_chars: 50000
            max_dictionary_entries: 16
        toon_json:
            enabled: false
            min_savings_percent: 10
            max_rows: 200
```

### Manifest Integration

[Manifest](https://manifest.build) is an OpenAI-compatible LLM gateway with a managed dashboard. AuraGo can run Manifest as a **managed Docker sidecar** (Manifest + Postgres) or connect to an external hosted instance.

#### Web UI Setup
1. Open **Config → AI models → Manifest**.
2. Enable the integration and choose **managed** or **external** mode.
3. For managed mode: AuraGo starts `manifestdotbuild/manifest` and a Postgres container automatically.
4. Store secrets in the Vault (never in `config.yaml`): `manifest_api_key`, `manifest_postgres_password`, `manifest_better_auth_secret`.
5. Test via **Config → AI models → Manifest → Test Connection** (`POST /api/manifest/test`).

#### Provider Routing
Add a provider entry with `type: manifest` to route LLM calls through Manifest:

```yaml
providers:
  - id: manifest-main
    type: manifest
    name: Manifest Gateway
    base_url: http://127.0.0.1:2099    # managed local URL
    model: gpt-4o
```

#### YAML Reference
```yaml
manifest:
    enabled: false
    auto_start: true
    mode: managed                       # managed | external
    url: "http://127.0.0.1:2099"        # managed dashboard/API URL
    external_base_url: "https://app.manifest.build/v1"
    host: "127.0.0.1"
    port: 2099
    host_port: 2099
    image: manifestdotbuild/manifest:5
    container_name: aurago_manifest
    network_name: aurago_manifest
    postgres_container_name: aurago_manifest_postgres
    postgres_image: postgres:15-alpine
    postgres_user: manifest
    postgres_database: manifest
```

Manifest also appears in the Virtual Desktop **Software Store** catalog. Tailscale exposure: `tailscale.tsnet.expose_manifest`.

### Dograh Integration

[Dograh](https://dograh.com) is a voice/telephony AI platform. AuraGo can deploy a **managed multi-container stack** (API, UI, Postgres, Redis, MinIO, optional coturn) and bridge it via MCP — there is no native `dograh` agent tool.

#### Web UI Setup
1. Open **Config → Speech & telephony → Dograh**.
2. Enable the integration (`dograh.enabled: true`).
3. AuraGo starts the managed stack when `auto_start: true`.
4. Store API keys in the Vault: `dograh_api_key`, `dograh_super_api_key`, `dograh_encryption_key`, `dograh_postgres_password`, `dograh_minio_secret_key`.
5. Test: `POST /api/dograh/test`, status: `GET /api/dograh/status`.

#### MCP Bridge
Dograh exposes MCP tools to AuraGo via the standard `mcp_call` tool when configured as an MCP server/client bridge. AuraGo can also accept inbound Dograh MCP connections on `/mcp` when `mcp_server.enabled: true`.

#### YAML Reference
```yaml
dograh:
    enabled: false
    auto_start: true
    mode: managed
    readonly: true                      # blocks resource mutations from AuraGo helpers
    allow_test_calls: false
    api_url: "http://127.0.0.1:8000"
    ui_url: "http://127.0.0.1:3010"
    api_port: 8000
    ui_port: 3010
    telemetry_enabled: false
    turn_enabled: false                 # optional coturn sidecar for WebRTC
```

> [!NOTE]
> The sidecar URLs depend on the deployment: in Docker the defaults are `http://dograh-api:8000` and `http://dograh-ui:3010`, on bare metal `http://127.0.0.1:8000` and `http://127.0.0.1:3010` (the values shown above).

Vault keys: `dograh_api_key`, `dograh_super_api_key`, `dograh_encryption_key`, `dograh_postgres_password`, `dograh_minio_secret_key`. MCP bridge via `mcp_call` / `/mcp`.

> [!NOTE]
> See also `prompts/tools_manuals/manifest.md` for Manifest sidecar details.

### Other Config Sections

The Config UI has 15 groups and 131 sections. Nine of them are not described as a separate integration in this chapter:

| Config section | Group | Purpose |
|----------------|-------|---------|
| Local models (`local_llm`) | AI models | Manages a small local model trained for AuraGo tool calls. |
| Kaggle (`kaggle`) | External tool sources | Kaggle resources, notebooks and optional local Python execution. |
| treg (`treg`) | External tool sources | Lets the agent call paid services from the treg catalog within a spending limit. |
| SVG Generator (`svg_generator`) | Media | Converts images into editable SVGs with automatic runtime and model setup. |
| Forma Studio (`forma`) | Apps & workspaces | Creates 3D models from text, reviews revisions and exports files — see [Chapter 39](39-forma-studio.md). |
| CYD Creator (`cyd_creator`) | Apps & workspaces | Builds apps for Cheap Yellow Display boards with designer and agent — see [Chapter 25](25-cyd-creator.md). |
| Chibi Sensei (`chibi_sensei`) | Apps & workspaces | Trains small models with own examples — see [Chapter 47](47-chibi-sensei.md). |
| Detective (`detective`) | Apps & workspaces | Lets the agent research a topic and prove the sources it used. |
| Newspaper (`newspaper`) | Apps & workspaces | Creates a personal daily newspaper from proven research. |

---

## Testing Integrations

### Health Checks
A dedicated live health route exists for Discord. It requires a logged-in browser session or an API token with `admin` scope, because the response names the bot account and its last connection error (`/api/health` and `/api/ready` stay public):

> [!NOTE]
> The example uses `http://localhost:8088`. On an HTTPS installation (the default for fresh installs) replace the address with `https://localhost` or `https://localhost:8443` and add `-k` while the certificate is self-signed.

```bash
curl -H "Authorization: Bearer <admin-token>" http://localhost:8088/api/health/discord
```

Telegram, email, Home Assistant, Proxmox and similar Config tests are **POST** routes on their own integration APIs. Four routes accept **GET** as well: `/api/google-workspace/test`, `/api/onedrive/test`, `/api/video-generation/test` and `/api/image-generation/test` — GET tests the saved configuration, POST tests a draft. The tests must not send messages or change remote state. There are no `/api/health/telegram`, `/api/health/email`, `/api/health/homeassistant` or `/api/health/docker` endpoints.

### Test via Chat
- "Show my Telegram config."
- "Send me a test email."
- "List all Docker containers."

### Test via Dashboard
1. Open the web UI and click **Dashboard**.
2. Scroll to **Integrations**.
3. The status indicator shows the state:
   - 🟢 Green: connected and working
   - 🟡 Yellow: configured but not connected
   - 🔴 Red: error or disabled

### Debugging Integration Issues

#### Setup in the Web UI
- Enable **Debug mode** under **Config → Agent behavior → Agent**.

1. **Check logs:** `tail -f log/aurago.log | grep -i telegram`
2. **Verify configuration:** `./aurago -check-config`
3. **Test with verbose output:** `./aurago -debug`

### YAML Reference
```yaml
agent:
    debug_mode: true
```

### Common Issues
| Issue | Solution |
|-------|----------|
| Telegram bot not responding | Check `telegram_user_id` matches your account |
| Discord connection fails | Verify bot token and intents are enabled |
| Email authentication fails | Use app password, not regular password |
| Home Assistant 401 error | Regenerate access token |
| Docker permission denied | Add user to docker group or use sudo |
| Webhook not receiving | Check firewall and URL format |

---

## Troubleshooting

| Problem | Solution |
|---------|----------|
| "Connection refused" | Check URL and port |
| "Unauthorized" | Check API key/token |
| "Timeout" | Check firewall/network |
| Integration not listed | Verify `enabled: true` |

---

## Next Steps

Now that your integrations are set up:
1. **[Security](14-security.md)** – Secure your AuraGo installation
2. **[Advanced Usage](15-coagents.md)** – Workflows, co-agents, and automation
3. **[Troubleshooting](16-troubleshooting.md)** – Solve common issues

---
**Previous Chapter:** [Chapter 7: Configuration](./07-configuration.md)
**Next Chapter:** [Chapter 9: Memory & Knowledge](./09-memory.md)


### Managed website history

Homepage mutations require reason and automatically record changes and outcomes. Use homepage_registry overview/get_site/list_events for identity, locations and reasons. Discover_workspace/adopt recover unregistered projects. See [Managed websites](../../homepage-ledger.md).
