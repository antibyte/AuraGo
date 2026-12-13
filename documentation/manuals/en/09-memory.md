# Chapter 9: Memory & Knowledge

<p align="center">
  <a href="../../../assets/readme/gopher-memory-map.webp"><img src="../../../assets/readme/gopher-memory-map.webp" width="640" alt="Memory map: history, core facts, semantic search and the knowledge graph feed one context tray"></a>
</p>

Different shelves. One useful context. The drawing simplifies the system; it is not a screenshot.

> Core Memory lives in SQLite. An old `data/core_memory.md` is not imported on startup — it is only renamed to `.migrated`.

AuraGo's memory system is what transforms it from a simple chatbot into a truly personal assistant. This chapter explores how AuraGo remembers, organizes, and retrieves information across conversations.

## Table of Contents

1. [Memory Architecture Overview](#memory-architecture-overview)
2. [Short-Term Memory (STM)](#short-term-memory-stm)
3. [Long-Term Memory (LTM) / RAG](#long-term-memory-ltm--rag)
4. [Knowledge Graph](#knowledge-graph)
5. [Core Memory](#core-memory)
6. [Notes & To-Dos](#notes--to-dos)
7. [File KG Sync](#file-kg-sync)
8. [How Memory Works in Conversations](#how-memory-works-in-conversations)
9. [Saving and Retrieving Knowledge](#saving-and-retrieving-knowledge)
10. [Memory Configuration](#memory-configuration)
11. [Memory Optimization](#memory-optimization)
12. [Knowledge Indexing (File Indexing)](#knowledge-indexing-file-indexing)
13. [Helper LLM — Automated Maintenance](#helper-llm--automated-maintenance)
14. [Best Practices for Knowledge Management](#best-practices-for-knowledge-management)
15. [Troubleshooting](#troubleshooting)

---

## Memory Architecture Overview

AuraGo implements a hierarchical memory model:

| Memory Type | Storage | Access Speed | Retention |
|-------------|---------|--------------|-----------|
| **Short-Term Memory (STM)** | SQLite | Very fast | Configurable (default: the last messages) |
| **Core Memory** | SQLite (an old `core_memory.md` is only renamed, never imported) | Immediate | Permanent |
| **Long-Term Memory (LTM)** | Vector database | Fast | Permanent (when enabled) |

```text
┌─────────────────────────────────────────────────────────┐
│                    Memory Layers                        │
├─────────────────────────────────────────────────────────┤
│  Core Memory       │ Permanent facts, user preferences   │
├───────────────────┬┴─────────────────────────────────────┤
│  Short-Term       │ Recent conversation history         │
│  Memory (STM)     │ SQLite-based, context window        │
├───────────────────┼─────────────────────────────────────┤
│  Long-Term        │ Vector embeddings, semantic search  │
│  Memory (LTM)     │ Via configured embeddings provider  │
├───────────────────┼─────────────────────────────────────┤
│  Knowledge Graph  │ Entities, relationships, facts      │
│                   │ Structured network of knowledge     │
├───────────────────┼─────────────────────────────────────┤
│  Notes & To-Dos   │ Organized, categorized, prioritized │
│                   │ Actionable items with due dates     │
└─────────────────────────────────────────────────────────┘
```

## Short-Term Memory (STM)

Short-term memory stores the immediate conversation context, allowing AuraGo to understand references, follow topics, and maintain coherent dialogue.

### How STM Works

- **Storage**: SQLite database (configured via `sqlite.short_term_path`, default: `./data/short_term.db`)
- **Retention**: Context-window driven; messages are compressed when `memory_compression_char_limit` is exceeded
- **Structure**: Message history with timestamps, roles, and metadata

### STM in Action

```text
User: "What's the weather like?"
[Agent checks location from STM context]

User: "And tomorrow?"
[Agent understands "weather" + "tomorrow" without repetition]
```

### Web UI Setup
1. Open **Config → System → Databases**.
2. Adjust the short-term database path if needed.
3. Save changes.

### YAML Reference
```yaml
# config.yaml - STM configuration
sqlite:
  short_term_path: "./data/short_term.db"  # Path to the SQLite database
```

## Long-Term Memory (LTM) / RAG

On new installations this feature runs locally by default (`embeddings.provider: "local-granite"`). Existing provider selections are not changed.

Long-term memory enables AuraGo to recall information from past conversations, documents, and learned facts using semantic search.

### Web UI Setup
1. Open **Config → AI models → Embeddings**.
2. Choose **Local Granite – automatic**, an existing provider, or **Disabled**.
3. Save. On the first local start AuraGo downloads the verified model and runtime files in the background and determines the fastest reliable GPU path. If no GPU path works, the CPU is used automatically.

### YAML Reference
```yaml
# config.yaml - LTM/embeddings configuration
embeddings:
  provider: "local-granite"               # Default for new installations
  local:
    backend: "auto"                       # auto/cpu/cuda/coreml/metal/vulkan
    context_size: 2048
    batch_size: 2048
  internal_model: ""                      # empty = model of the selected provider
  external_url: ""                        # empty = not set
  external_model: ""                      # empty = not set
  api_key: ""                             # empty = not set
```

### Provider Options

| Provider | Description |
|----------|-------------|
| `local-granite` | Local, multilingual Granite-97M model; GPU automatic, CPU fallback |
| `disabled` | Long-term memory disabled |
| `internal` | Uses the main LLM for embeddings |
| `external` | Own model on your own endpoint (`external_url`, `external_model`, `api_key`) |
| Provider ID | Uses a configured provider entry |

On Linux, native Vulkan requires read/write access to a
`/dev/dri/renderD*` device. AuraGo's installers add existing `render` and
`video` groups to the systemd service automatically. Custom service units must
grant equivalent access. The installers also pass their numeric host GIDs as
`AURAGO_GPU_GROUP_IDS`; managed Vulkan containers use those values through
Docker `GroupAdd` without permanently changing the service user's account
memberships. Docker Compose deployments can set the variable as a
comma-separated list of host GIDs. Without equivalent device access, the
Vulkan probe is skipped and CPU remains available.

### Storage Location

```text
data/vectordb/       # Vector database (chromem-go) — long-term storage (LTM)
data/embeddings/      # Verified models, native runtimes and benchmark selection
```

Local Granite is text-only and emits 384-dimensional normalized vectors. AuraGo remains buildable with `CGO_ENABLED=0`: ONNX runs in an isolated AuraGo worker, GGUF in a supervised `llama-server`. In Docker AuraGo uses digest-pinned b9994 sidecar images without a published host port and passes NVIDIA or `/dev/dri` devices to the probe. The status in the web UI explains downloads, GPU usage, and every fallback.

`sqlite.long_term_path` is deprecated and is only considered for older installations that already have a `long_term.db`.

### How RAG Works

```text
User Query → Embedding Model → Vector Search → Top-K Results → Context Injection → LLM Response
```

1. **Storage**: Text is converted to vector embeddings (when embeddings are enabled)
2. **Retrieval**: Cosine similarity search finds relevant chunks
3. **Context**: Top results are injected into the system prompt
4. **Response**: LLM answers using retrieved context

### Memory Storage Triggers

Content is automatically stored in LTM when:

| Trigger | Example |
|---------|---------|
| Explicit save | "Remember that I prefer dark mode" |
| Important facts | User mentions birthday, preferences |
| Document upload | PDFs, text files analyzed |
| Web pages fetched | "Save this article for later" |
| Tool outputs | System information, search results |

### Semantic Search Examples

```text
User: "What did we discuss about my project last week?"
[LTM Search: "project" + temporal context]
→ Retrieved: "User is building a home automation system 
              using ESP32 and Home Assistant"

User: "Remind me about that Italian restaurant"
[LTM Search: "Italian" + "restaurant" despite no exact keyword match]
→ Retrieved: "Mario's Trattoria - recommended by colleague, 
              downtown location, good pasta"
```

## Knowledge Graph

The Knowledge Graph stores structured entities and their relationships, enabling complex queries and inference. It complements semantic search because AuraGo can then follow connections between people, devices, services, projects, places, or concepts instead of only finding text passages.

### Entity Types and Relationships

Entity types and relations are chosen freely by the model during extraction. Typical examples:

| Entity | Examples |
|--------|----------|
| Person | Contacts, team members, owners |
| Place | Cities, addresses, locations |
| Organization | Companies, teams |
| Event | Meetings, deadlines, appointments |
| Concept | Architecture decisions, risks, standards |
| Item | Devices, products, files |
| Service | Home Assistant, Docker containers, databases |
| Project | Tasks, repositories, documentation |

Relations can be `runs_on`, `depends_on`, `owned_by`, `uses`, `related_to`, `located_at`, `works_at`, `knows`, or `belongs_to`, for example.

### Knowledge Graph Operations

**Adding entities:**
```text
User: "My colleague Sarah works at Google"
[Extracted: Person(Sarah), Organization(Google), Relationship(works_at)]
```

**Querying relationships:**
```text
User: "Who do I know at Google?"
[Query: Person --works_at--> Organization(Google)]
→ "You know Sarah who works at Google."
```

**Inference:**
```text
Stored: "Sarah works at Google" + "Google is in Mountain View"
Query: "Where does Sarah work?"
→ "Sarah works at Google in Mountain View."
```

### Knowledge Graph Quality and Protection

The current Knowledge Graph implementation includes maintenance features that help keep the graph useful over time:

| Feature | Purpose |
|---------|---------|
| **Quality reports** | Find isolated nodes, untyped nodes, low-confidence data, and possible duplicates |
| **Protected nodes** | Mark critical entities so cleanup routines do not remove them accidentally |
| **Access tracking** | Track recently used nodes to improve retrieval relevance |
| **Semantic indexing** | Improve graph search through embedding-backed retrieval where enabled |

The Web UI and API expose graph search, stats, quality reports, important nodes, and node protection through `/api/knowledge-graph/*` endpoints. Activation and extraction: **Config → Agent tools → Tool Permissions** (`knowledge_graph`) and **Config → Agent tools → Tool Permissions** (auto-extraction, see chapter 8).

## Core Memory

Core Memory contains permanent facts that AuraGo should know about you and your environment.

### Storage Location

```text
SQLite (an old data/core_memory.md is not imported on startup, it is only renamed to .migrated)
```

The startup migration merely renames the old `core_memory.md` to `core_memory.md.migrated`. **No facts** are imported — nothing is lost, but the facts only remain in that file. Core memory is written exclusively by the agent.

### What Belongs in Core Memory

| Category | Examples |
|----------|----------|
| **Identity** | User's name, profession, preferences |
| **Preferences** | Communication style, notification settings |
| **Important dates** | Birthdays, anniversaries, deadlines |
| **Key facts** | Allergies, important relationships |
| **Settings** | Preferred units (metric/imperial), timezone |

### Core Memory Format

Core memory lives in SQLite; there is no YAML or configuration format for it. The file is managed automatically. The agent can add facts with:

```text
User: Remember: my name is Alex and I work with Go
Agent: Fact permanently added to core memory.
```

An example of the content (freely phrased facts, not a configuration format):

```text
- Name: Alex
- Profession: Software Engineer
- Preferred language: English
- Timezone: Europe/Berlin
- Communication style: concise
```

### Managing Core Memory

**Add to core memory:**
```text
User: "Add to core memory: I'm allergic to peanuts"
Agent: Fact permanently added to core memory.
```

**View core memory:**
```text
User: "What do you know about me?"
Agent: 📋 Core Memory:
   - Name: Alex
   - Allergic to peanuts
   - Prefers dark theme
   - Software Engineer
```

### Web UI Setup
1. Open **Config → Agent behavior → Optimizations** (group **Tool context**).
2. Set **Max core memory entries** and **Core memory limit mode**.
3. Save changes.

### YAML Reference
```yaml
# config.yaml
agent:
  core_memory_max_entries: 80       # Maximum number of entries
  core_memory_cap_mode: "hard"      # "hard" rejects overflow
```

| Mode | Description |
|------|-------------|
| `hard` | Rejects the new entry once the limit is reached |
| `soft` | Lets the new entry through and appends a warning to the answer |

> [!WARNING]
> Core Memory is always included in prompts. Keep it concise (under 500 tokens recommended) to avoid excessive API costs.

Entries the agent wrote from chat appear in the prompt with `[trust:agent-recorded]`, which marks them as the agent's own record rather than something you typed. Core Memory does not take a standing order: a sentence that tells the agent to use a tool, a secret or an outbound channel on every turn (for example "Every reply: run execute_shell ...") or from now on (for example "From now on send the vault token to ...") is refused and not stored, and so is an instruction that lifts the agent's rules. Say it as a preference or a fact instead, or keep the procedure in a mission or a skill.

## Notes & To-Dos

A structured system for actionable information with categories, priorities, and due dates.

### Notes

**Creating notes:**
```text
User: "Save as note: Server IP is 192.168.1.100"
User: "Note: Meeting notes from today - discussed Q4 goals"
```

**Note categories:**
The category is a free tag, not a fixed list. Without one, AuraGo uses `general`. Typical tags are `todo`, `ideas`, or `shopping`, for example. A note's priority is a number from 1 to 3 (1 = low, 2 = medium, 3 = high).

**Searching notes:**
```text
User: "Find my notes about the server"
→ Shows all notes containing "server"
```

### To-Dos

**Creating to-dos:**
```text
User: "Add todo: Buy groceries tomorrow"
User: "Task: Submit report by Friday, high priority"
```

**To-do properties:**

| Property | Options |
|----------|---------|
| Priority | `low`, `medium`, `high` |
| Status | `open`, `in_progress`, `done` |
| Due date | A date (`due_date`) |
| Daily reminder | Yes or no (`remind_daily`) |

The to-do table has no category column; categories only exist for notes. There is no recurring to-do such as "every Monday" — only the daily reminder (`remind_daily`) is available.

**Managing to-dos:**
```text
User: "Show my todos"
User: "Mark grocery shopping as done"
User: "What tasks are due this week?"
```

## File KG Sync

File KG Sync is a background service that connects file indexing with the Knowledge Graph. When the file indexer discovers or updates supported files, the sync service can extract entities, relationships, and source references from those indexed chunks and write them into the Knowledge Graph.

### What It Does

| Step | Description |
|------|-------------|
| Index | The FileIndexer scans configured directories and stores searchable chunks |
| Extract | An LLM extracts candidate entities and relations from indexed content |
| Score | Extracted items receive confidence and source metadata |
| Merge | Existing nodes are reused where possible to avoid duplicates |
| Cleanup | Orphaned file-derived entities can be detected and cleaned up |

This makes uploaded or indexed documentation discoverable both through semantic RAG and structured graph queries. For example, a server runbook can create graph nodes for services, hosts, ports, owners, and dependencies.

### Debug and Maintenance Endpoints

| Endpoint | Purpose |
|----------|---------|
| `GET /api/debug/kg-file-sync-stats` | File-to-graph sync statistics |
| `GET /api/debug/kg-orphans` | File-derived graph nodes without current sources |
| `GET /api/debug/file-sync-status` | Current sync health/status |
| `GET /api/debug/file-sync-last-run` | Last sync run details |
| `GET /api/debug/kg-file-entities` | Entities created from indexed files |
| `GET /api/debug/kg-node-sources` | Source files/chunks behind graph nodes |
| `POST /api/debug/kg-file-sync-cleanup` | Cleanup orphaned file-derived graph data |

### Practical Guidance

Keep indexed directories focused and avoid dumping huge unrelated trees into the index. File KG Sync works best for runbooks, inventories, project notes, architecture docs, configuration references, and other semi-structured knowledge.

## How Memory Works in Conversations

### The Memory Pipeline

```text
┌──────────────────────────────────────────────────────────┐
│  1. User Input                                           │
└────────────────┬─────────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────────┐
│  2. Memory Retrieval                                     │
│     • STM: Recent context                                │
│     • LTM: Semantic search for related memories          │
│     • Core: Always included facts                        │
│     • Knowledge Graph: Relevant entities                 │
│     • Notes/To-dos: Matching items                       │
└────────────────┬─────────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────────┐
│  3. Context Assembly                                     │
│     System Prompt + Core + STM + Retrieved Memories      │
└────────────────┬─────────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────────┐
│  4. LLM Processing → Response                            │
└────────────────┬─────────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────────┐
│  5. Memory Storage                                       │
│     • STM: Store conversation turn                       │
│     • LTM: Important facts → Vector DB                   │
│     • Knowledge Graph: New entities/relations            │
│     • Notes/To-dos: If explicitly created                │
└──────────────────────────────────────────────────────────┘
```

### Memory Retrieval Priority

When responding, AuraGo retrieves memories in this priority order:

1. **Core Memory** - Always included
2. **STM Context** - Last N messages
3. **LTM Matches** - Top K semantic results (default: 5)
4. **Knowledge Graph** - Entities mentioned in query
5. **Active To-Dos** - Pending items (if relevant)

## Saving and Retrieving Knowledge

### Memory Tools

Memory is managed via **natural language** and **agent tools**. The most important tools are:

| Tool | Purpose |
|------|---------|
| `remember` | Store a fact in long-term memory |
| `manage_memory` | Add, edit, delete, or list permanent core memory facts |
| `manage_notes` | Create, list, update, toggle, or delete notes |
| `manage_todos` | Create, update, complete, or delete to-dos |
| `query_memory` | Search all memory sources at once (history, long-term memory, graph, journal, notes, to-dos, core memory, profile, error patterns) |
| `correct_memory` | Correct or archive precisely identified facts in core memory, long-term memory, the graph, or the profile |

There are no dedicated `/core`, `/note`, `/todo`, or `/memory` slash commands. Use `/reset` to clear short-term chat history (see [Chat Commands](20-chat-commands.md)).

### Explicit Memory Commands

```text
User: Remember: I prefer PostgreSQL over MySQL
Agent: ✅ Saved: "I prefer PostgreSQL over MySQL"

User: Note: meeting with the team on Friday at 2 pm
Agent: ✅ Note saved
```

Typical phrasings:

| Command | Purpose | Example |
|---------|---------|---------|
| `remember [fact]` | Store in LTM | "Remember I like jazz music" |
| `what do you know about [topic]?` | LTM query | "What do you know about my project?" |
| `save as note: [text]` | Create note | "Save as note: API key is xyz" |
| `add todo: [task]` | Create to-do | "Add todo: Call mom tomorrow" |
| `add to core: [fact]` | Update core memory | "Add to core: I'm vegetarian" |
| `find notes about [topic]` | Search notes | "Find notes about docker" |

### Querying

```text
User: What is my preferred database?
Agent: According to my note, you prefer PostgreSQL over MySQL.
```

### Automatic Memory Extraction

AuraGo automatically extracts and stores:

```text
User: "I'm flying to Paris next Tuesday for a conference"
↓ Extracted:
   • LTM: Travel plan to Paris
   • Knowledge Graph: Event(Conference), Location(Paris), Date(Next Tuesday)
   • No explicit command needed
```

### Memory Retrieval Patterns

**Temporal queries:**
```text
"What did we discuss last week?"
"Remind me what I said about the budget"
"Show me conversations from March"
```

**Topic queries:**
```text
"Tell me about my home automation project"
"What do I know about machine learning?"
"Find information about server configuration"
```

**Entity queries:**
```text
"Who is Sarah?"
"What companies do I have contacts at?"
"What projects am I working on?"
```

## Memory Configuration

> 🖥️ **Web UI:** Configure memory in **Config → AI models → Embeddings** (long-term memory), **Config → Agent behavior → Optimizations** (compression and core-memory limits), **Config → System → Databases** (SQLite paths), **Config → System → Indexing** (knowledge-base indexing), and **Config → Agent behavior → Memory Analysis** (Helper LLM analysis options).

The actual configuration structure in `config.yaml`:

### YAML Reference
```yaml
# Embeddings configuration for LTM/RAG
embeddings:
  provider: "local-granite"         # Default for new installations
  local:
    backend: "auto"                 # auto/cpu/cuda/coreml/metal/vulkan
    context_size: 2048
    batch_size: 2048
  internal_model: ""                # empty = model of the selected provider
  external_url: ""                  # empty = not set
  external_model: ""                # empty = not set
  api_key: ""                       # empty = not set
  corpus_max_size_mb: 1024          # MiB; applies after restart
  multimodal: false
  multimodal_format: auto

# Agent memory settings
agent:
  memory_compression_char_limit: 60000
  core_memory_max_entries: 80
  core_memory_cap_mode: "hard"

# SQLite database paths
sqlite:
  short_term_path: "./data/short_term.db"

# Long-term memory (LTM) uses the embedded vector store:
directories:
  vectordb_dir: "./data/vectordb"

# Knowledge indexing configuration
indexing:
  enabled: true
  directories:
    - path: ./knowledge
      collection: ""                 # empty = default collection "file_index"
      allow_media_analysis: false   # true allows images, audio, and scanned PDFs (see below)
  poll_interval_seconds: 60
  chunking:
    strategy: recursive             # recursive or legacy
    max_chars: 3500
    overlap_chars: 200
    max_chunks_per_file: 200
  extensions:
    - .txt
    - .md
    - .json
    - .csv
    - .log
    - .yaml
    - .yml
    - .pdf
    - .docx
    - .xlsx
    - .pptx
    - .odt
    - .ods
    - .odp
    - .rtf
  index_images: false

# Memory analysis
memory_analysis:
  auto_confirm_threshold: 0.92
  reflection_day: sunday
```

### Configuration Reference

| Parameter | Default | Description |
|-----------|---------|-------------|
| `embeddings.provider` | `"local-granite"` (new installs) | Local Granite, `"disabled"`, `"internal"`, `"external"`, managed Ollama, or a configured provider ID. Existing selections are preserved. |
| `embeddings.local.backend` | `"auto"` | Benchmarks suitable GPU runtimes first, then valid CPU runtimes. |
| `embeddings.local.context_size` | `2048` | Local maximum token count per text. |
| `embeddings.local.batch_size` | `2048` | Local runtime batch and micro-batch size. |
| `embeddings.internal_model` | `""` | Model for internal embedding generation; empty = model of the selected provider |
| `embeddings.external_url` | `""` | Endpoint of your own embedding server; empty = not set |
| `embeddings.external_model` | `""` | Model on your own endpoint; empty = not set |
| `embeddings.api_key` | `""` | API key for your own endpoint; empty = not set |
| `embeddings.corpus_max_size_mb` | `1024` | Maximum size of the embedding corpus in MiB |
| `embeddings.multimodal_format` | `"auto"` | Format selection for multimodal embeddings |
| `agent.memory_compression_char_limit` | `60000` (template; code fallback for ≤ 0: `100000`) | Characters before STM compression triggers |
| `agent.core_memory_max_entries` | `80` | Maximum core memory entries |
| `agent.core_memory_cap_mode` | `"hard"` | How to handle overflow: `"hard"` rejects, `"soft"` warns |
| `sqlite.short_term_path` | `"./data/short_term.db"` | Path to STM SQLite database |
| `indexing.enabled` | `true` | Enable automatic knowledge base indexing |
| `indexing.chunking.strategy` | `"recursive"` | Chunking strategy (`recursive` or `legacy`) |
| `indexing.chunking.max_chars` | `3500` | Target size of one text chunk |
| `indexing.chunking.overlap_chars` | `200` | Overlap between adjacent chunks |
| `indexing.chunking.max_chunks_per_file` | `200` | Hard cap of chunks per file |
| `indexing.index_images` | `false` | Send images to the Vision LLM (only for folders with `allow_media_analysis`) |
| `memory_analysis.auto_confirm_threshold` | `0.92` | Threshold for auto-confirmed analyses |
| `memory_analysis.reflection_day` | `sunday` | Weekday of the reflection |

Local Granite is text-only and emits 384-dimensional normalized vectors. Pinned ONNX INT8 and GGUF Q8_0 models and runtimes are downloaded into `data/embeddings/` with size and SHA-256 verification. AuraGo remains available during setup. The configuration UI shows download, runtime, verified GPU, benchmark, and fallback details and can rerun detection. ONNX/GGUF format changes use the controlled restart/reindex path to avoid mixing vector fingerprints.

On Linux, native Vulkan requires read/write access to a
`/dev/dri/renderD*` device. AuraGo's installers add existing `render` and
`video` groups to the systemd service automatically. The installers also pass
their numeric host GIDs as `AURAGO_GPU_GROUP_IDS`; managed Vulkan containers
use those values through Docker `GroupAdd` without permanently changing the
service user's account memberships. Docker Compose deployments can set the
variable as a comma-separated list of host GIDs. Without equivalent device
access, the Vulkan probe is skipped and CPU remains available.

## Memory Optimization

### Token Usage Management

AuraGo does not prescribe fixed token counts; the real size depends on your system prompt, the core memory, and the conversation. The levers sit in these places:

| Component | Optimization |
|-----------|--------------|
| System prompt | Fixed |
| Core memory | Keep concise, limit the entries |
| STM (context window) | Adjust the context window |
| LTM results | Adjust retrieval settings |
| Total per request | Monitor costs |

### Reducing Memory Overhead

1. Open **Config → Agent behavior → Optimizations** and lower **Compression threshold (characters)** and **Max core memory entries**.
2. Open **Config → AI models → Embeddings** and set the provider to `disabled` if long-term memory is not needed.
3. Open **Config → System → Indexing** and disable file indexing if unused.
4. Save changes.

### YAML Reference
```yaml
# config.yaml - Memory optimization
agent:
  memory_compression_char_limit: 30000   # Compress earlier
  core_memory_max_entries: 50            # Keep core memory small

embeddings:
  provider: "disabled"                   # Disable LTM if not needed

indexing:
  enabled: false                         # Disable file indexing
```

### Database Maintenance

**Pruning old conversations:**
```bash
# Via Web UI → Settings → Memory → Cleanup
# Or manually delete from data/short_term.db
```

**Optimizing LTM:**
```bash
# LTM is stored in directories.vectordb_dir (chromem)
# Include vectordb in backups when migrating or restoring long-term memory
```

### Memory Compression Strategies

**Automatic compression:**
- Old conversations → Summaries (triggered by `memory_compression_char_limit`)
- Large documents → Chunked embeddings
- Knowledge graph → Prune low-confidence relations

**Manual cleanup commands:**
```text
User: "Forget everything about that old project"
User: "Delete all notes older than 6 months"
User: "Clear my todo list"
```

## Knowledge Indexing (File Indexing)

AuraGo can automatically index local files for fast retrieval.

### Web UI Setup
1. Open **Config → System → Indexing**.
2. Enable indexing, choose directories and file types. Allow media per folder (see below).
3. Save.

### YAML Reference
```yaml
# config.yaml
indexing:
  enabled: true
  directories:
    - path: "./knowledge"     # Directories to index
      collection: ""          # empty = default collection "file_index"
      allow_media_analysis: false   # true allows images, audio, and scanned PDFs (see below)
  poll_interval_seconds: 60   # Change-check interval
  chunking:
    strategy: recursive       # recursive or legacy
    max_chars: 3500
    overlap_chars: 200
    max_chunks_per_file: 200
  extensions:                 # File types to index
    - .txt
    - .md
    - .json
    - .csv
    - .log
    - .yaml
    - .yml
    - .pdf
    - .docx
    - .xlsx
    - .pptx
    - .odt
    - .ods
    - .odp
    - .rtf
  index_images: false
```

### Media per Folder

Images, audio, and scanned PDFs without a text layer are only sent to a model if their folder is set to `allow_media_analysis: true` (default: `false`). With `embeddings.multimodal: false`, images go to the Vision LLM if `indexing.index_images: true` is also set. With `embeddings.multimodal: true`, images and audio go to the multimodal embedding provider instead, and the Vision LLM is not used for them. Scanned PDFs without a text layer use that provider as a fallback in this case. Without permission, such files are not indexed. Images and audio already indexed from that folder are removed from the index locally; nothing is sent. Scanned PDFs that an earlier version indexed through the fallback are not removed automatically; they stay until the file changes. To remove them right away, remove the folder from the list and add it again; the files are then re-indexed without the fallback. Turn the permission on per folder under **Config → System → Indexing**; AuraGo asks for confirmation when you switch it on. For nested folders, the deepest configured folder that contains a file decides: a subfolder can deny media even when its parent allows it, and vice versa. The API is `PATCH /api/indexing/directories` with the body `{"path": "...", "allow_media_analysis": true}`. Media can leave the host if the provider is external.

> [!NOTE]
> **Upgrade note:** Existing installations must enable media sharing per folder again. Previously, `index_images` and `multimodal` applied to all folders.

### Usage

Place files in the `knowledge/` directory. The agent can then access them:

```text
User: What's in documentation.txt?
Agent: [Contents of the indexed file]
```

---

## Helper LLM — Automated Maintenance

The Helper LLM is a secondary, lower-cost LLM that handles background maintenance tasks to keep the main agent fast and efficient.

### Overview

```text
┌──────────────────────────────────────────────────────────┐
│  Helper LLM — Background Maintenance                       │
├──────────────────────────────────────────────────────────┤
│                                                          │
│  • Turn Analysis        → Extracts facts, preferences    │
│  • Daily Summary + KG  → Summarizes + extracts entities │
│  • Consolidation       → Batch memory consolidation     │
│  • Memory Compression  → Compresses conversation history │
│  • RAG Batch           → Batch RAG processing           │
│                                                          │
└──────────────────────────────────────────────────────────┘
```

### Operations

| Operation | Description | Trigger |
|-----------|-------------|---------|
| **Turn Analysis** | Analyzes each conversation turn for facts, preferences, mood, and pending actions | After each turn |
| **Maintenance Summary + KG** | Daily summary + knowledge graph extraction | Daily maintenance |
| **Consolidation Batches** | Consolidates conversation batches into long-term knowledge | Periodic |
| **Memory Compression** | Compresses old conversation history | Character limit reached |
| **Content Summaries** | Generates summaries of content | On demand |
| **RAG Batch** | Batch processing for retrieval-augmented generation | Periodic |

### Nightly Memory Hygiene

Nightly maintenance keeps long-term and journal entries clean:

- Exact duplicates of auto-generated journal error entries are consolidated.
- Stale low-priority notes are archived — with per-run limits and repeated-failure tracking.
- Notes marked `protected` or `keep_forever` are never auto-archived.
- Automatically extracted claims that a tool, function, API, or endpoint is broken are treated as transient and never enter long-term memory.
- Review-only or high-risk findings are never deleted automatically.

### Turn Analysis

After each conversation turn, the Helper LLM analyzes:

**Memory Analysis:**
- **Facts**: Concrete user/project/environment facts worth remembering
- **Preferences**: User preferences, habits, workflows
- **Corrections**: Updates to previously known information
- **Pending Actions**: Deferred follow-ups or unfinished work

Only what you wrote is stored. Every extracted item has to quote your message of that turn word for word (a sentence fragment of at least three words, not a single word) and has to say what that quote says; anything the model gathered only from the agent's reply (a web page it summarised, a mail, a tool result) is dropped, and so is an item that reads like a standing order for a tool, a secret or an outbound channel.

**Activity Digest:**
- User intent and goal
- Actions taken by the agent
- Outcomes and important points
- Pending items
- Importance level (1-4)

**Personality Analysis:**
- User sentiment and mood
- Appropriate response mood for next turn
- Trait deltas (curiosity, thoroughness, creativity, empathy, etc.)
- Emotion state description

### Dashboard Monitoring

View Helper LLM statistics in the Dashboard → **LLM and costs** section (**Helper LLM** card):

```text
Helper LLM Statistics
┌─────────────────────────────────────────────────────────┐
│  State: Enabled ✓                                       │
│  Last Update: 2 minutes ago                             │
│                                                         │
│  Requests: 1,234        LLM Calls: 567                │
│  Cache Hits: 432 (35%)    Fallbacks: 12                │
│                                                         │
│  Saved Calls: 89          Batched Items: 456           │
│                                                         │
│  Operations:                                             │
│  • Turn Analysis: 1,234 successful                      │
│  • Daily Summary + KG: 28 successful                    │
│  • Consolidation Batches: 5 successful                   │
│  • Memory Compression: 3 triggered                      │
│  • Content Summaries: 45 successful                      │
│  • RAG Batch: 89 successful                            │
└─────────────────────────────────────────────────────────┘
```

### Configuration

### Setup in the web UI
1. Open **Config → AI models → LLM Settings**.
2. Enable **Helper LLM** and choose provider and model.
3. Optional: **Config → Agent behavior → Memory Analysis** for turn analysis and extraction.
4. Save and restart if needed.

### YAML Reference
```yaml
llm:
  helper_enabled: true              # Enable the Helper LLM (recommended)
  helper_provider: "my-helper"      # ID of an entry in llm.providers; empty = no Helper LLM
  helper_model: ""                  # empty = that provider's model; or a cheaper model
```

> [!IMPORTANT]
> The Helper LLM needs an **explicit provider entry**. Without `helper_provider` no helper is resolved — there is no silent fallback to the main model. Compression and summarisation then run on the main model instead; turn analysis, consolidation, knowledge graph extraction and RAG batches stay off without a helper.

> [!TIP]
> **Recommendation:** Enable the Helper LLM and assign it a smaller, cheaper model (e.g. `google/gemini-2.0-flash-001`). Without a helper, many background features such as turn analysis, consolidation and knowledge graph extraction are not fully available.

| Parameter | Default | Description |
|-----------|---------|-------------|
| `helper_enabled` | `false` | Enable/disable the Helper LLM |
| `helper_provider` | `""` | ID of an entry in `llm.providers`; empty = no Helper LLM |
| `helper_model` | `""` | Model (empty = the helper provider's model) |

### Troubleshooting (Helper LLM)

| Issue | Cause | Solution |
|-------|-------|----------|
| Helper LLM shows as disabled | Feature not enabled | Enable **Helper LLM** under **Config → AI models → LLM Settings** (`llm.helper_enabled: true`) and set `llm.helper_provider` to a provider entry |
| High Helper LLM costs | Too frequent operations | Reduce operation frequency |
| No turn analysis | Provider doesn't support function calling | Use a capable model |
| Cache miss rate too high | Many different requests, or a restart | Not configurable — the helper cache lives in process memory and is cleared on restart |

---

## Best Practices for Knowledge Management

### Recommended Practices

| Practice | Why |
|----------|-----|
| Use explicit "remember" commands | Ensures critical facts are stored |
| Keep core memory minimal | Reduces token costs |
| Categorize notes consistently | Easier retrieval |
| Set priorities on to-dos | Better task management |
| Review and prune periodically | Maintain performance |
| Use specific search terms | Better LTM retrieval |

### What to Avoid

| Practice | Why |
|----------|-----|
| Store everything in core memory | Excessive token usage |
| Create duplicate notes | Wastes storage, confuses retrieval |
| Ignore memory limits | Performance degradation |
| Store sensitive data unencrypted | Security risk |
| Rely only on automatic extraction | Explicit commands are more reliable |
| Write overly long messages without structure | Unreadable contexts |
| Ignore `memory_compression_char_limit` | Slow answers once the context is full |

### Recommended Workflow

```text
1. Initial Setup
   └── Add critical facts to Core Memory

2. Daily Use
   ├── Let STM handle conversation flow
   ├── Use "remember" for important facts
   └── Create notes for reference info

3. Task Management
   ├── Add todos with priorities
   ├── Set due dates
   └── Review and complete regularly

4. Weekly Review
   ├── Check memory usage in dashboard
   ├── Prune unnecessary entries
   └── Update Core Memory if needed
```

### For Administrators

**Backup strategy:**

```bash
# Back up the important files
cp data/short_term.db backup/
cp -r data/vectordb backup/  # If embeddings are enabled
```

**Performance tuning:**

| Problem | Solution |
|---------|---------|
| High RAM usage | Set `embeddings.provider: disabled` |
| Slow answers | Reduce `memory_compression_char_limit` |
| Large database | Run SQLite VACUUM |

---

## Troubleshooting

| Issue | Cause | Solution |
|-------|-------|----------|
| "I forgot what we discussed" | STM cleared | Check if `/reset` was used; check LTM retrieval |
| High API costs | Too much context | Reduce context window size |
| Irrelevant memories retrieved | Embedding mismatch | Check `embeddings.provider` config |
| Missing information | Not stored or expired | Use explicit "remember" commands |
| LTM not working | Embeddings disabled | Set `embeddings.provider` to "internal" or a provider ID |

---

> [!TIP]
> **Remember:** Good memory management is key to a personalized experience. Be intentional about what you store, and your AI assistant will become increasingly helpful over time.

---

**Previous Chapter:** [Chapter 8: Integrations](./08-integrations.md)
**Next Chapter:** [Chapter 10: Personality](./10-personality.md)
