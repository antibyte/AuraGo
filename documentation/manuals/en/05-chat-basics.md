# Chapter 5: Chat Basics

<p align="center">
  <a href="../images/manual-chat.webp"><img src="../images/manual-chat.webp" width="560" alt="AuraGo gopher at the chat computer"></a>
</p>

Say what you want. Not which tool to pick — unless you have to.

## Table of Contents

1. [How to Communicate Effectively with AuraGo](#how-to-communicate-effectively-with-aurago)
2. [Message Types and Formats](#message-types-and-formats)
3. [File Uploads and Handling](#file-uploads-and-handling)
4. [Secure Secret Prompts](#secure-secret-prompts)
5. [Image Analysis](#image-analysis)
6. [Voice Messages (Telegram)](#voice-messages-telegram)
7. [Chat History Management](#chat-history-management)
8. [Context and Memory in Conversations](#context-and-memory-in-conversations)
9. [Memory Systems Overview](#memory-systems-overview)
10. [Best Practices for Prompts](#best-practices-for-prompts)
11. [Example Conversations](#example-conversations)
12. [Troubleshooting](#troubleshooting)
13. [Quick Reference Card](#quick-reference-card)
14. [Summary: Dos and Don'ts](#summary-dos-and-donts)
15. [Next Steps](#next-steps)

---

## How to Communicate Effectively with AuraGo

AuraGo understands natural language, but a few principles help you get the best results:

### Language and Phrasing

AuraGo detects the language of your message automatically and replies in kind:

```text
You: Can you help me write a Python script?
You: Kannst du mir helfen, ein Python-Skript zu schreiben?
You: Peux-tu m'aider à écrire un script Python ?
```

> [!TIP]
> The agent's default language is set under **Config → Agent behavior → Agent** → System Language (YAML: `agent.system_language`). You can switch the language in the chat at any time.

### Clear vs. Complex Requests

| Type | Example | Result |
|------|---------|--------|
| **Simple** | "What is the capital of France?" | Direct answer |
| **Structured** | "List all files in folder X, filter by .txt and show the 5 newest" | Precise execution |
| **Contextual** | "What was the name of the project we talked about yesterday?" | Uses the memory system |

### Be Specific

| ❌ Vague | ✅ Specific |
|----------|-------------|
| "Do something with files" | "List all PDF files in /documents and sort by size" |
| "Check the system" | "Show CPU usage and available RAM" |
| "Fix it" | "Restart the Docker container named 'nginx'" |

### Provide Context

```text
You: Create a backup script
Agent: [Creates generic script]

You: Create a backup script for my PostgreSQL database 
      that runs daily at 2 AM and keeps 7 days of backups
Agent: [Creates specific, targeted script]
```

### Use Step-by-Step for Complex Tasks

For multi-part tasks, break them down:

```text
You: First, find all log files larger than 100MB
Agent: Found 3 files: /var/log/syslog.1, /var/log/nginx/access.log

You: Now compress them and move to /backup/logs
Agent: Compressed and moved files

You: Finally, create a summary of what was done
Agent: Summary created
```

## Message Types and Formats

### Plain Text Messages

The most common form of communication. It supports:

- **Plain text input** – standard conversations
- **Markdown formatting** – used by AuraGo in its answers
- **Code blocks** – rendered with syntax highlighting

```text
You: Explain the difference between REST and GraphQL
Agent: 🔍 **REST vs. GraphQL**

REST:
- Multiple endpoints (/users, /posts)
- Fixed data structure
- HTTP methods (GET, POST, PUT, DELETE)

GraphQL:
- Single endpoint
- Flexible queries
- Precise data fetching
```

```text
You: What is the weather like today?
You: Explain Docker containers
You: Write a Python function to calculate fibonacci numbers
```

### Code Blocks

Share code for analysis or modification:

```text
You:
    def calculate_total(items):
        return sum(item['price'] for item in items)

    Can you add error handling to this function?
```

### Structured Data

Provide data in JSON, YAML, or Markdown:

```text
You:
    {
      "server": "192.168.1.100",
      "port": 8080,
      "ssl": true
    }

Generate a curl command from this config.
```

### Commands and Parameters

Control commands for the chat:

| Command | Function | Example |
|---------|----------|----------|
| `/help` | Show all available commands | `/help` |
| `/reset` | Clear chat history | `/reset` |
| `/stop` | Cancel a running action | `/stop` |
| `/restart` | Restart AuraGo | `/restart` |
| `/debug on` | Detailed tool outputs | `/debug on` |
| `/debug off` | Compact outputs (default) | `/debug off` |
| `/budget` | Show today's API costs | `/budget` |
| `/personality <name>` | Switch personality | `/personality friend` |
| `/voice` | Toggle voice output | `/voice` |
| `/warnings` | Show system warnings | `/warnings` |
| `/sudopwd` | Store sudo password in the vault | `/sudopwd <password>` |
| `/credits` | Show OpenRouter credits | `/credits` |
| `/addssh` | Add an SSH server to the inventory | `/addssh host=server1 user=root pass=secret` |

Operator commands (`/restart`, `/debug`, `/personality`, `/voice`, `/sudopwd`, `/addssh`) change host or process state. They are accepted in the web console, the desktop chat, private Telegram chats, WhatsApp owner chats (your own DMs and the self-chat) and Discord DMs. Telegram groups, Discord server channels and the shared Rocket.Chat room reject them; Rocket.Chat accepts them with `rocketchat.allow_operator_commands: true`.

For tool calls, a clear parameter style works as well:

```text
You: Search web query="Go 1.21 release date" max_results=5
You: Create file path="config.yml" content="[YAML content]"
```

> [!TIP]
> AuraGo is flexible. Experiment to find the style that works best for your use case.

### Multiline Messages

Use `Shift + Enter` for line breaks:

```text
You: Write a function that:
- Takes a list of numbers
- Filters the even numbers
- Squares them

[Shift + Enter]

And please include type hints.
```

## File Uploads and Handling

### Supported File Types

| Category | Formats | Use Cases |
|----------|---------|-----------|
| **Text** | .txt, .md, .csv, .json, .yaml | Reading, analysis, editing |
| **Documents** | .pdf, .docx | Extraction, summarization |
| **Code** | .go, .py, .js, .ts, .html | Review, debugging, explaining |
| **Data** | .csv, .xlsx, .xml | Processing, conversion, reporting |
| **Images** | .jpg, .png, .gif, .webp | Analysis, OCR, description (see Image Analysis) |
| **Archives** | .zip, .tar, .tar.gz | Content inspection, extraction |

### Uploading Files

**In the Web UI:**
1. **Click** the paperclip icon 📎 below the chat input
2. **Select** one or more files
3. **Add context** in your message
4. **Send**

**Via Telegram:**
- Send the file directly to the bot
- Or use Telegram's "send file" function

### Upload Examples

```text
You: [File: server.log]
You: Analyze this log and find all ERROR entries

Agent: 🔍 Log analysis:
   Found: 3 ERROR entries
   
   [14:23:05] ERROR: Connection timeout to database
   [14:45:12] ERROR: Failed to authenticate user 'admin'
   [15:01:33] ERROR: Disk space critical (< 5%)
```

```text
You: [File: config.yaml]
You: Explain the most important settings in this configuration

Agent: 📄 Configuration overview:
   - Server runs on port 8088
   - LLM: OpenRouter with model trinity-large
   - Memory system enabled
   - Budget tracking disabled
```

**Document Analysis:**
```text
You: [Upload: report.pdf]
You: Summarize the key findings in this report
Agent: 📄 Summary: The report identifies three main trends...
```

**Code Review:**
```text
You: [Upload: main.go]
You: Review this code for security issues
Agent: 🔍 Code Review: Found 2 potential issues...
```

**Data Processing:**
```text
You: [Upload: sales.csv]
You: Calculate total revenue by month
Agent: 📊 Monthly Revenue:
   January: $12,450
   February: $15,230
   ...
```

> [!TIP]
> The request size limit is set by `server.max_body_bytes` (default 10 MB). For larger files, split them or put them in the workspace and refer to the path.

## Secure Secret Prompts

When the agent needs an API key, token, password, or similar credential in an
authenticated Web Chat or writable paired AgoDesk session, it can open a
dedicated secure dialog. The dialog shows the agent's explanation and the
named Vault key, but the masked value is sent directly to AuraGo's encrypted
Vault. The agent, model, chat history, tool trace, logs, and memories never
receive the value.

Never paste a secret into a normal chat message. If the secure dialog is not
available, use the appropriate trusted configuration or credential screen.
Keys created through the secure dialog can be referenced by name, while their
values remain hidden from agent-controlled Python, sandbox, custom-tool, and
skill execution.

## Image Analysis

AuraGo can analyze images using vision capabilities. This works in both Web UI and Telegram.

### How Image Analysis Works

Vision processing uses multimodal LLM capabilities, so the agent can:
- Recognize objects
- Extract text (OCR)
- Describe scenes
- Analyze code screenshots

**Web UI:**
1. Upload an image (JPG, PNG)
2. Ask your question about the image

```text
You: [Upload: screenshot.png]
You: What error message do you see in this screenshot?
Agent: 🔍 I can see an error dialog showing "Connection timeout"...
```

**Telegram:**
1. Send or forward an image
2. Add caption with your question

### Examples and Use Cases

```text
You: [Image: screenshot.png]
You: What does this screenshot show?

Agent: 📸 Image analysis:
   The image shows a VS Code editor with an open 
   main.go file. The code contains an HTTP handler 
   function. In the bottom right there is an error 
   indicator (red X), which points to a syntax error.
```

```text
You: [Image: diagram.jpg]
You: Create a text description of this architecture diagram

Agent: 📊 Architecture description:
   The diagram shows a 3-layer architecture:
   
   1. Presentation layer (Web UI, Telegram)
   2. Application layer (Agent Core, Tools)
   3. Data layer (SQLite, VectorDB)
   
   Arrows show bidirectional communication between 
   all layers.
```

| Scenario | Example Query |
|----------|---------------|
| **Screenshots** | "What error is shown?" / "Explain this UI element" |
| **Documents** | "Extract text from this scanned page" |
| **Diagrams** | "Explain this architecture diagram" |
| **Photos** | "What's in this image?" / "Identify this object" |
| **Charts** | "What trend does this graph show?" |
| **Code Screenshots** | "Convert this code snippet to text" |

> 🔍 **Deep Dive: Configuring the vision LLM**
> Vision processing uses multimodal LLM capabilities. The connection comes from the provider system: under *Config → AI models → Providers* you assign a connection to the `vision` role (YAML: `vision.provider` with the ID of a `providers` entry). If `vision.provider` is empty, the main model handles images; if it cannot read images, the optional local Mirage sidecar can step in (`vision.mirage`, see [chapter 7](07-configuration.md)). The older keys `vision.api_key`, `vision.base_url` and `vision.model` are only evaluated for legacy installations.

## Voice Messages (Telegram)

When using AuraGo via Telegram, you can send voice messages for hands-free interaction.

### Activation and Usage

In `config.yaml`:
```yaml
telegram:
  bot_token: "your-token"
  telegram_user_id: 12345678
```

1. **Record** a voice message in Telegram
2. **Send** it to the AuraGo bot
3. **Receive** text transcription + agent response
4. **Optional:** Get voice response (if TTS is enabled)

### Example

```text
[🎙️ Voice message received]
Transcription: "Send an email to Max with the subject 
Meeting tomorrow and the text Let's meet at 10 o'clock"

Agent: ✅ Preparing email...
   To: max@example.com
   Subject: Meeting tomorrow
   
   Do you want to send the email now?
```

```text
[You: 🎤 Voice message]
      ↓
[Transcription] → "What's the system CPU usage?"
      ↓
[Agent processes request]
      ↓
[Text response] → "💻 CPU Usage: 23% across 4 cores"
[Optional TTS] → 🔊 Voice response
```

### Best Practices for Voice

| Do | Don't |
|----|-------|
| Speak clearly and at moderate pace | Mumble or speak too fast |
| Use in quiet environments | Send from noisy locations |
| Keep messages under 1 minute for best results | Record very long monologues |
| Mention context explicitly | Assume previous context is known |

> [!TIP]
> Voice messages are transcribed using Whisper or similar services; the transcription accuracy affects the quality of responses. They are especially useful on the go or for longer requests.

## Chat History Management

### Understanding Conversation Flow

AuraGo maintains a continuous conversation context:

```text
You: Create a todo list for my project
Agent: ✅ List created with 5 default tasks

You: Add "write documentation"
Agent: ✅ Added "write documentation" to the list
       
       Current tasks:
       1. Create project structure
       2. Write README
       3. Write documentation
```

```text
You: My name is Alex
Agent: Nice to meet you, Alex!

You: What's my name?
Agent: Your name is Alex. ← Remembers from earlier
```

> [!TIP]
> **The agent remembers the previous context**, even if you do not explicitly repeat what you are talking about.

### When to Reset

Use `/reset` for a fresh start:
- Clears the current chat history
- Keeps stored notes and long-term memory
- Useful when the context is confused or you change topic

```text
You: /reset
Agent: 🔄 Chat history has been reset.
       How can I help you?
```

**Reset when:**
- Starting a completely new topic
- Previous context is confusing the agent
- Experiencing unexpected behavior
- Want to clear sensitive information

**Don't reset when:**
- In the middle of a multi-step task
- The agent needs previous context
- You want to build on earlier work

> [!WARNING]
> `/reset` clears short-term memory. Long-term memories, notes, and core facts are preserved.

### Message Threading (Web UI)

The Web UI displays messages in a threaded format:

```text
┌─────────────────────────────────────────┐
│ 👤 You: Task A                          │
│ 🤖 Agent: Working on Task A...          │
│    ├─ Tool: filesystem.list_files       │
│    ├─ Tool: filesystem.read_file        │
│    └─ Result: Done with Task A          │
├─────────────────────────────────────────┤
│ 👤 You: Now do Task B                   │
│ 🤖 Agent: Working on Task B...          │
└─────────────────────────────────────────┘
```

## Context and Memory in Conversations

### Types of Memory

AuraGo uses multiple memory systems:

| Memory Type | What It Stores | Duration |
|-------------|----------------|----------|
| **Short-term** | Chat history of the active session | Until archived or reset |
| **Core Memory** | Important facts about you | Permanent |
| **Long-term (RAG)** | Semantic search index | Permanent |
| **Knowledge Graph** | Entities and relationships | Permanent |
| **Notes/To-dos** | Explicitly saved items | Until deleted |

### How Context Works

**Within a Conversation:**
```text
You: Create a Python script to backup files
Agent: [Creates script]

You: Add error handling to it
Agent: [Modifies same script - knows what "it" refers to]
```

**Across Conversations (via Memory):**
```text
[Yesterday] You: I work as a software engineer
[Today]   You: What do I do for work?
Agent: You're a software engineer.
```

### Context Window Settings

| Setting | Default | Description |
|---------|---------|-------------|
| `agent.context_window` | 0 | Global cap on the context; 0 = no configured cap, provider and model limits still apply |
| `agent.memory_compression_char_limit` | 60000 | The history is compressed from this many characters |
| `agent.system_prompt_token_budget` | 0 | Reserved for system instructions; 0 = automatic |
| `consolidation.stm_retention_messages` | 500 | Maximum STM rows per session before archive and trim (0 = off) |

> 🔍 **Deep Dive: Context compression**
> When the context grows too large, AuraGo uses an intelligent compression system:
> 1. Older messages are summarized
> 2. Important facts are transferred to the long-term memory
> 3. The agent keeps the "sense" of the conversation

### Managing What the Agent Remembers

**Explicitly save important facts:**
```text
You: Remember that my database password is in /secrets/db.env
Agent: Fact permanently added to core memory.

You: Note: Server reboot scheduled for Sunday 2 AM
Agent: ✅ Created note with reminder
```

**Review stored information:**
```text
You: What do you know about me?
Agent: Here's what I remember:
   - Name: Alex
   - Work: Software engineer
   - Interests: AI, home automation
```

> 🔍 **Deep Dive:** The agent uses RAG (Retrieval-Augmented Generation) to fetch relevant memories. When you ask a question, it searches its memory store for semantically similar information and includes relevant facts in its context.

## Memory Systems Overview

AuraGo has several memory layers:

```text
┌─────────────────────────────────────────────────────┐
│  Short-Term Memory                                  │
│  Chat history of the active session                 │
├─────────────────────────────────────────────────────┤
│  Core Memory                                        │
│  Important facts that are always available          │
├─────────────────────────────────────────────────────┤
│  Long-Term Memory (RAG)                             │
│  Vector-based semantic search                       │
├─────────────────────────────────────────────────────┤
│  Knowledge Graph                                    │
│  Structured entities and relationships              │
└─────────────────────────────────────────────────────┘
```

### Short-Term Memory

The current conversation context. Managed automatically.

### Core Memory

Permanent facts AuraGo always keeps "in mind":

```text
User: Remember: My favorite editor is VS Code
Agent: ✅ Stored in Core Memory

[Later, new chat]
User: Which editor should I use?
Agent: You mentioned VS Code is your favorite editor. I recommend it!
```

### Long-Term Memory (RAG)

Semantic search across all past conversations:

```text
User: Do you remember the Python script we wrote last week for data processing?

Agent: 🔍 Searching Long-Term Memory...
       Yes! You probably mean 'data_processor.py' from 03/15, which parses CSV files and converts them to JSON.
```

### Knowledge Graph

Structured information about entities (people, projects, concepts):

```text
User: Create a knowledge graph for my project "Aura"
User: The project has 3 modules: Core, UI, and API
User: Max works on Core, Lisa on UI

[Knowledge Graph updates automatically]
```

## Best Practices for Prompts

### 1. Be Specific

| ❌ Too general | ✅ Specific |
|-----------------|-------------|
| "Write code" | "Write a Go function that validates an email address" |
| "Search for something" | "Search GitHub for the Go 1.22 release notes" |
| "Show files" | "List all .go files in the current directory" |

### 2. Provide Context

```text
You: I am working on a REST API project in Go.
    The structure follows the Clean Architecture pattern.
    
    Create a new endpoint for user registration.
```

### 3. Work Step by Step

```text
You: Step 1: Create the database connection
You: Step 2: Write the migration for the users table
You: Step 3: Implement the registration handler
```

### 4. Give Examples

```text
You: Create a regex that validates email addresses.
    Examples of valid addresses:
    - user@example.com
    - name.surname@company.co.uk
    
    Examples of invalid addresses:
    - @example.com
    - user@.com
```

### 5. Ask for a Format

```text
You: Show me the system information as a table
You: Summarize the document in 3 bullet points
You: Explain it to me like a beginner
```

### The 5 W Questions

Use the 5 W method for complex tasks:

| Question | Example |
|-------|----------|
| **What** | "Create a Python script" |
| **Who** | "For my development team" |
| **When** | "It should work immediately" |
| **Where** | "In the folder /projects/utils" |
| **Why** | "To automate backups" |

### Prompt Structure

Effective prompts typically include:

1. **Task** - What you want done
2. **Context** - Relevant background
3. **Format** - How you want the output
4. **Constraints** - Limitations or requirements

### Templates and Common Mistakes

**Analysis Task:**
```text
Analyze [thing] and provide:
- Key findings
- Risks or issues
- Recommendations

Context: [relevant background]
Format: [bullet points/paragraphs/table]
```

**Creation Task:**
```text
Create a [thing] that does [purpose].
Requirements:
- Must support [feature]
- Should handle [edge case]
- Use [technology/approach]
```

**Comparison Task:**
```text
Compare [option A] vs [option B] for [use case].
Consider:
- Performance
- Ease of use
- Maintenance
- Cost
```

| Technique | Example |
|-----------|---------|
| **Role assignment** | "Act as a senior DevOps engineer..." |
| **Step-by-step** | "First do X, then Y, finally Z" |
| **Output format** | "Return results as JSON..." |
| **Examples** | "For example, if input is A, output should be B" |
| **Constraints** | "Limit to 100 words" / "Exclude personal data" |

| Mistake | Better Approach |
|---------|-----------------|
| Too vague | Add specific details and constraints |
| Multiple unrelated tasks | Split into separate messages |
| Assuming knowledge | Provide necessary context |
| No output specification | State desired format clearly |

> [!TIP]
> If you're not getting the desired result, try rephrasing or breaking the request into smaller steps.

## Example Conversations

### Beginner Level

**Simple Greeting and Question:**
```text
You: Hello! What can you do?
Agent: Hello! 👋 I'm AuraGo, your personal 
       AI assistant. I can:
       
       📁 Manage files (create, read, edit)
       🔍 Search the web and find information
       💻 Write and explain code
       📧 Send emails (if configured)
       🏠 Control smart home devices
       
       And much more! What interests you?
```

**Creating a Simple File:**
```text
You: Create a file with my shopping list

Agent: Sure! What exactly should go into the file? 
       For example:
       
       shopping_list.txt:
       - Milk
       - Bread
       - Apples
       
       Should I create that list, or do you have 
       other items?

You: Yes, exactly that list

Agent: ✅ File created: agent_workspace/workdir/shopping_list.txt
       Content: Milk, Bread, Apples
```

**Simple Information Request:**
```text
You: What time is it?
Agent: 🕐 Current time: 14:32 UTC

You: Show me the files in my workspace
Agent: 📁 Workspace contents:
   - document.txt
   - backup.zip
   - notes/
```

**Basic File Operation:**
```text
You: Create a text file called hello.txt
Agent: ✅ Created hello.txt

You: Write "Hello, AuraGo!" in it
Agent: ✅ Updated hello.txt with content

You: Show me what's in the file
Agent: 📄 Content of hello.txt:
   Hello, AuraGo!
```

### Intermediate Level

**Code Review with a File:**
```text
You: [File: main.go]
You: Please review this code and suggest improvements

Agent: 🔍 Code review for main.go:

       ✅ Good:
       - Clear structure with main() and init()
       - Uses fmt for logging
       
       ⚠️ Suggestions:
       1. Line 23: Error handling missing at file.Open()
       2. Line 45: Hardcoded port – better via 
          environment variable
       3. Line 67: Goroutine without WaitGroup could lead 
          to race conditions
       
       🔧 Concrete changes:
       [Shows improved code version]
```

**Complex Search:**
```text
You: Search the web for current best practices for 
    Go error handling 2024
    
    Focus on:
    - Error wrapping
    - Custom error types
    - Error handling in goroutines

Agent: 🔍 Search running...
       📄 3 relevant articles found
       
       Summary of the 2024 best practices:
       
       1. **Error Wrapping**
          Use fmt.Errorf with %w:
          return fmt.Errorf("failed to connect: %w", err)
       
       2. **Custom Error Types**
          Define specific errors for your domain:
          type ValidationError struct { Field string }
       
       3. **Goroutine Errors**
          Use errgroup or channels for error propagation
```

**Web Research:**
```text
You: Search for the latest Go programming language release
Agent: 🔍 Searching...
   
   Go 1.21 was released in August 2023 with features:
   - Built-in min, max functions
   - New slog package for structured logging
   - Improved generics

You: Show me how to use the min/max functions
Agent: 📖 Example:
   minVal := min(10, 5, 8)  // returns 5
   maxVal := max(10, 5, 8)  // returns 10
```

**System Information:**
```text
You: Check system resources and alert me if disk usage is over 80%
Agent: 🔍 System check:
   💻 CPU: 12% usage
   🧠 RAM: 4.2 GB / 16 GB used
   💾 Disk: 67% used (334 GB / 500 GB)
   
   ✅ All metrics within normal range
```

### Advanced Level

**Multi-Step Workflow:**
```text
You: I want to create an automated backup script:

1. It should run every 6 hours
2. Backup of ~/Documents and ~/Projects
3. Compression as tar.gz with timestamp
4. Upload to WebDAV (if configured)
5. Deletion of backups older than 30 days
6. Status email on success/failure

Create the complete setup.

Agent: 🚀 Creating automated backup system...

Step 1/6: Create backup script
✅ backup.sh created with:
   - Timestamp generation
   - Incremental backup option
   - Error handling

Step 2/6: Configure cron job
✅ Cron entry: 0 */6 * * * /path/to/backup.sh

Step 3/6: WebDAV upload
✅ Upload function integrated
   Checks the connection before uploading

Step 4/6: Cleanup logic
✅ Deletes backups > 30 days
   Keeps at least 5 backups

Step 5/6: Email notification
✅ Success message with statistics
⚠️ Error message with log excerpt

Step 6/6: Test mode
🧪 Do you want to start a test run?
```

**Self-Modifying Agent:**
```text
You: I want you to create a new tool for yourself.

It should be called "weather_check" and:
- Query the current weather data for a location
- Give a short summary
- Use the Open-Meteo API (no API key needed)

Create the tool and test it with "Berlin".

Agent: 🛠️ Creating new tool "weather_check"...
       
       ✅ Tool created: agent_workspace/tools/weather_check.py
       ✅ Registered in the manifest
       ✅ Tool is now available
       
       🧪 Testing tool with Berlin...
       🌤️ Weather in Berlin:
       Current: 18°C, partly cloudy
       Feels like: 16°C
       Wind: 12 km/h from SW
       Precipitation: 0% chance
       
       Today: Max 21°C, Min 12°C
       Tomorrow: Max 23°C, sunny
```

**Multi-Step Automation:**
```text
You: I need to analyze all log files from last week
Agent: 🔍 Finding log files from last 7 days...
   Found: 12 files (45 MB total)

You: Extract all ERROR entries and save to a summary
Agent: 📊 Processing...
   - Parsed 12 log files
   - Found: 47 ERROR entries
   - Saved summary to: error_summary_2024.txt

You: Now create a script to do this automatically every Monday
Agent: ✅ Created weekly_log_analyzer.py
   - Scheduled via cron for Mondays at 9 AM
   - Outputs to /reports/weekly/
```

**Docker Management:**
```text
You: List all running containers and their resource usage
Agent: 🐳 Docker Containers:
   ┌─────────────┬────────┬─────────┬──────────┐
   │ Name        │ Status │ CPU     │ Memory   │
   ├─────────────┼────────┼─────────┼──────────┤
   │ nginx       │ Up 3d  │ 0.5%    │ 15 MB    │
   │ postgres    │ Up 3d  │ 2.1%    │ 128 MB   │
   │ redis       │ Up 3d  │ 0.3%    │ 8 MB     │
   └─────────────┴────────┴─────────┴──────────┘

You: Restart nginx and check it's healthy
Agent: 🔄 Restarting nginx...
   ✅ Container restarted successfully
   🔍 Health check: PASS
   📊 Response time: 23ms
```

**Custom Tool Creation:**
```text
You: Create a tool that fetches weather data for a given city
Agent: 🛠️ Creating weather tool...
   ✅ Created: get_weather.py
   
   Usage: get_weather(city="Berlin")
   
   Features:
   - Current temperature
   - Humidity
   - Weather condition
   - 3-day forecast

You: Test it with London
Agent: 🌤️ London Weather:
   Temperature: 14°C
   Condition: Light rain
   Humidity: 82%
   
   Forecast:
   - Tomorrow: 16°C, Cloudy
   - Day after: 18°C, Sunny
```

> [!TIP]
> Start simple and gradually increase complexity. AuraGo learns your preferences and working style over time.

## Troubleshooting

| Problem | Possible Cause | Solution |
|---------|----------------|----------|
| Agent doesn't understand what I want | Too complex a request | Break into smaller steps |
| Wrong tool execution | Unclear wording | Be more specific, give examples |
| No context from earlier chats | `/reset` was used | Store important info as notes |
| Responses too long | No format directive | Add "short answer" or "in bullet points" |
| Agent "hallucinates" facts | No web access for facts | Explicitly say "search the web for..." |

## Quick Reference Card

### Essential Commands
```text
/help          - Show all commands
/reset         - Clear chat history
/stop          - Cancel current action
/restart       - Restart AuraGo server
/debug on/off  - Toggle debug mode
/budget        - Show API costs
/personality   - Switch personality
/voice         - Toggle voice output
/warnings      - Show system warnings
/sudopwd       - Store sudo password in vault
/credits       - Show OpenRouter credits
/addssh        - Register SSH server
```

### Message Patterns That Work Well
```text
"Show me..."          - For information retrieval
"Create a..."         - For file/script generation
"Explain..."          - For learning and documentation
"Compare..."          - For analysis and decisions
"Fix/improve..."      - For code editing
"Set up..."           - For configuration tasks
"Remember that..."    - For storing facts
"What do you know..." - For memory retrieval
```

---

## Summary: Dos and Don'ts

| ✅ Do | ❌ Don't |
|-------|----------|
| Be specific in your requests | Be too vague ("do something with...") |
| Give context for complex tasks | Expect the agent to guess everything |
| Use `/reset` when starting a new topic | Carry the old context along forever |
| Store important info as notes | Mention everything in the chat only |
| Check tool outputs | Trust blindly, especially with critical operations |
| Use debug mode when something breaks | Give up in frustration |

---

> [!TIP]
> **Remember:** The better you communicate, the better the results. AuraGo is a tool — you are the architect!

## Next Steps

- **[Tools](06-tools.md)** – All available tools in detail
- **[Configuration](07-configuration.md)** – Fine-tuning your agent
- **[Integrations](08-integrations.md)** – Set up Telegram, Discord, Email

*End of Part 1 — Arrive. On to Part 2: The Toys.*

---

**Previous Chapter:** [Chapter 4: Web UI](./04-webui.md)
**Next Chapter:** [Chapter 6: Tools](./06-tools.md)
