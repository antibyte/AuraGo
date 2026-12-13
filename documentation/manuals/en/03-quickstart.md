# Chapter 3: Quick Start

<p align="center">
  <a href="../images/manual-chat.webp"><img src="../images/manual-chat.webp" width="560" alt="AuraGo gopher chatting at a retro computer"></a>
</p>

Five minutes. Click through setup, ask something harmless, do not poke the config file.

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [The Quick Setup Wizard](#the-quick-setup-wizard)
3. [The First Chat](#the-first-chat)
4. [Important Chat Commands](#important-chat-commands)
5. [Uploading Files](#uploading-files)
6. [Getting to Know the First Tools](#getting-to-know-the-first-tools)
7. [Navigation in the Web UI](#navigation-in-the-web-ui)
8. [Dark/Light Theme](#darklight-theme)
9. [Next Steps](#next-steps)
10. [Quick Checklist](#quick-checklist)

---

## Prerequisites

- AuraGo is [installed](02-installation.md) and running
- You have configured an [API key](02-installation.md#1-configure-api-key-web-ui--recommended)
- The Web UI is reachable at the address the installer printed at the end. Fresh installations run HTTPS with a locally generated certificate: natively `https://localhost` (port 443) or `https://localhost:8443`, in Docker `https://localhost:8443`. Your browser warns about the self-signed certificate on the first visit.

## The Quick Setup Wizard

On first start AuraGo opens the setup wizard at `/setup`. At the top of the first page you pick the language (16 languages); the choice applies to the interface and to the agent's working language.

### Step 1: Choose Your Setup Plan

You pick a pre-configured provider profile or manual setup. Every profile ships a complete LLM stack (main model, vision, speech-to-text, embeddings, helper LLM) — you only enter an API key and an admin password.

| Profile | What you get |
|---------|--------------|
| **OpenRouter** (recommended) | Access to 200+ models from all major providers; main model `google/gemini-3.1-flash-lite`, vision, speech-to-text and embeddings through the same key |
| **Agnes AI** | OpenAI-compatible text, image and video models; free usage available |
| **MiniMax Coding Plan** | Token plan with `MiniMax-M2.7` (optional High-Speed); plus image, music and video generation and speech output |
| **Alibaba Coding Plan** | Qwen-Max models with coding optimizations |
| **StepFun Step Plan** | Fast agentic models with a dedicated helper LLM |
| **Kimi Code** | Moonshot models with very long context |
| **Local (Ollama)** | Runs on your own machine, no API key; the wizard detects the running Ollama server and its models |
| **Custom** | Configure everything manually |

### Step 2: Setup

With a profile this step is short: **admin password** (at least 8 characters, with a strength meter and confirmation) and **API key** plus **Test Connection**. On the MiniMax plan you also choose the region (international or China) and High-Speed. On the Ollama profile there is no API key; instead you pick a detected model or enter one by hand.

If you choose **Custom**, you walk through four pages instead:

1. **Connection** — provider (OpenRouter, Agnes AI, OpenAI, Anthropic, Google, Ollama, Custom), API key, model (with a model browser on OpenRouter) and admin password. "Advanced" holds the base URL, native function calling and the agent's working language as free text.
2. **Capabilities** — embeddings (local, internal, Ollama or off), vision and speech-to-text with a mode (multimodal, Whisper, local).
3. **Personality** — helper LLM, core personality and maintenance.
4. **Security** — the trust level, see the next step.

### Step 3: Courage Test (Trust Level)

The last page decides what the agent may do. Level 2 is preselected and recommended; you can change it in Config at any time.

| Level | Permissions |
|-------|-------------|
| 1 — "I don't trust it yet" | minimal permissions only: everything read-only, no shell, no Python, no file writes |
| 2 — "I'm cautious" (recommended) | some safe capabilities: web access, sandbox Python, memory management |
| 3 — "I'm brave" | shell, Python, file system and network access, but no sudo and no self-update |
| 4 — "I don't care" | full unrestricted access |

Under "Advanced" on this page you can also set up a **local LLM** (family Qwen, Ling or Spark; backend CUDA, SYCL, Vulkan or CPU; variant, MTP and role) and test it with **Probe**.

### After Setup: Success Screen

The **success screen** confirms that the settings were saved and shows an optional **restart recommended** notice plus a hint about a running local LLM job. **Try your first message** offers three ready-made prompts ("What can you do?", "Summarize a web page for me: ", "Remind me tomorrow at 9 am to "). Below that follow **recommended next steps** as deep links to `/config#providers`, `/config#web_config`, `/config#server` and `/config#backup_restore`, plus **Go to Chat**.


## The First Chat

After setup, you'll land in the **Chat** – the heart of AuraGo.

### The Chat Interface

```text
┌─────────────────────────────────────────────┐
│ ⚡ AURAGO              🌙         ≡         │  ← Header
├─────────────────────────────────────────────┤
│                                             │
│  👤 Hello! How can I help you?             │  ← Agent
│                                             │
│  🤖 Hi! I'm your new assistant.            │  ← You
│                                             │
├─────────────────────────────────────────────┤
│  📎  [Enter message...]         [➤]        │  ← Input
└─────────────────────────────────────────────┘
```

### Your First Messages

**Test 1: Simple greeting**
```text
You: Hello!
Agent: Hello! Nice to meet you. How can I help you today?
```

**Test 2: Create a file**
```text
You: Create a file test.txt with the content "Hello World"
Agent: ✅ I created the file test.txt.
   📄 Content: "Hello World"
   📁 Path: agent_workspace/workdir/test.txt
```

**Test 3: System information**
```text
You: Show me system information
Agent: 🔍 System information:
   💻 CPU: 4 cores, 15% usage
   🧠 RAM: 8 GB total, 3.2 GB free
   💾 Disk: 100 GB total, 45 GB free
   🖥️  OS: Linux x86_64
```

## Important Chat Commands

AuraGo understands special commands starting with `/`:

| Command | Function |
|---------|----------|
| `/help` | Show all available commands |
| `/reset` | Clear chat history, fresh start |
| `/stop` | Cancel running agent action |
| `/debug on` | Show detailed tool outputs |
| `/debug off` | Compact outputs (default) |
| `/budget` | Show today's API costs |
| `/personality friend` | Switch personality |

### Examples

```text
You: /help
Agent: 📋 Available commands:
   /help, /reset, /stop, /debug on/off, 
   /budget, /personality <name>

You: /budget
Agent: 💰 Budget Overview (today):
   Input: 1,245 tokens
   Output: 3,892 tokens
   Estimated cost: $0.0023
```

## Uploading Files

1. **Click** the paperclip icon 📎 below the chat
2. **Select** a file
3. **Send** a message with context

```text
You: [File: document.pdf]
You: Summarize this document
Agent: 📄 Summary of document.pdf:
   The document covers...
```

> [!TIP]
> Supported formats: TXT, PDF, images (JPG, PNG), code files, and more.

## Getting to Know the First Tools

AuraGo has around 250 built-in tools. Here are some to try:

### Filesystem
```text
You: List all files in the current directory
You: Create a folder "projects"
You: Show me system information
```

File tools stay inside `agent_workspace`. `config.yaml` and `data/` are not readable from there — that is the workspace jail, not a bug.

### Web & Search
```text
You: Search the web for "Go 1.21 Release Notes"
You: Fetch the page example.com and show the title
```

### System
```text
You: What time is it?
You: Show the current path
You: Which operating system is running here?
```

### Notes
```text
You: Save as note: "Don't forget to move tomorrow"
You: Show all my notes
```

## Navigation in the Web UI

Click the **Radial Menu** (☰ top right) for the main menu:

| Area | Function |
|------|----------|
| Chat | Main conversation |
| Dashboard | Metrics, issues, affect |
| Desktop | Virtual Desktop with apps, windows and spaces |
| Missions | Scheduled work — not eggs/nests |
| Cheat Sheets | Cheat sheets with markdown and attachments |
| Media View | Images, audio, videos and documents |
| Knowledge Center | Contacts, files, devices, credentials and appointments |
| Containers | Docker containers with logs, inspect and terminal |
| Skills | Manage skills and agent skills |
| Config | Settings |
| Invasion | Remote eggs on nests |

## Dark/Light Theme

Click the **Moon/Sun icon** (🌙/☀️) in the header to toggle between dark and light mode.

## Next Steps

| If you want to... | Then... |
|-------------------|---------|
| Learn more about the UI | → [Chapter 4: Web Interface](04-webui.md) |
| Learn to chat better | → [Chapter 5: Chat Basics](05-chat-basics.md) |
| Explore all tools | → [Chapter 6: Tools](06-tools.md) |
| Set up Telegram | → [Chapter 8: Integrations](08-integrations.md) |
| Understand configuration | → [Chapter 7: Configuration](07-configuration.md) |

## Quick Checklist

- [ ] AuraGo installed and started
- [ ] Quick Setup Wizard completed
- [ ] First chat message sent
- [ ] Tried a tool (/help, create file, etc.)
- [ ] Uploaded a file (optional)
- [ ] Switched theme (optional)
- [ ] Clicked all UI areas

> 🎉 **Congratulations!** You have successfully set up AuraGo and taken the first steps.

---

**Previous Chapter:** [Chapter 2: Installation](./02-installation.md)
**Next Chapter:** [Chapter 4: Web UI](./04-webui.md)
