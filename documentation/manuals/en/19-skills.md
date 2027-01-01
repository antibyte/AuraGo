# Chapter 19: Skills

<p align="center">
  <a href="../images/manual-tools.webp"><img src="../images/manual-tools.webp" width="480" alt="AuraGo gopher in front of the toolbox"></a>
</p>

Two families: **Python skills** for execution, **Agent Skills** (`SKILL.md`) for repeatable workflows. Create new Agent Skills through the Skill Manager — do not drop folders in by hand.

Some entries in `list_skills`, including `pdf_extractor`, run directly in AuraGo. The label `builtin` identifies these handlers. They need no Python installation. The Skill Manager and each integration still enforce their own settings. If `executable` is false, check the enabled state and security decision before trying again.

After startup, Agent Skill verification runs in the background so a slow Guardian or SkillSpector cannot delay the web interface or trigger an update rollback. Game Maker remains unavailable until its skills are verified. Shutdown cancels unfinished checks without approving them; the startup verification has a five-minute limit.

---

## Table of Contents

1. [What Are Skills?](#what-are-skills)
2. [Skill Architecture](#skill-architecture)
3. [Using Vault Secrets in Skills](#using-vault-secrets-in-skills)
4. [Examples](#examples)
5. [Creating and Managing Skills](#creating-and-managing-skills)
6. [Best Practices](#best-practices)
7. [Using Predefined Templates](#using-predefined-templates)
8. [Troubleshooting](#troubleshooting)
9. [Summary](#summary)
10. [Skill Manual (Documentation)](#skill-manual-documentation)
11. [Agent Skills (Markdown Packages)](#agent-skills-markdown-packages)

---

## What Are Skills?

Skills are custom Python scripts that are made available as extended tools in the agent. They complement the built-in tools and are ideal for:

- **Recurring tasks** with complex logic
- **API integrations** with authentication
- **Data processing** and transformation
- **Web scraping** with specific requirements
- **Connections to external services**

---

## Skill Architecture

A skill consists of two files:

```text
agent_workspace/skills/
├── my_skill.json       # Manifest (description, parameters)
└── my_skill.py         # Python code (implementation)
```

### The Manifest (JSON)

The manifest describes the skill for the agent:

```json
{
  "name": "weather_query",
  "description": "Fetches current weather data for a city",
  "parameters": {
    "type": "object",
    "properties": {
      "city": {
        "type": "string",
        "description": "Name of the city"
      },
      "unit": {
        "type": "string",
        "enum": ["celsius", "fahrenheit"],
        "default": "celsius"
      }
    },
    "required": ["city"]
  },
  "returns": {
    "type": "object",
    "description": "Temperature, humidity and weather description"
  },
  "executable": "weather_query.py",
  "dependencies": ["requests"],
  "vault_keys": ["openweather_api_key"]
}
```

> [!NOTE]
> `parameters` may be a full JSON Schema (`type`, `properties`, `required`) or a simplified key→description map (as above).

**Fields explained:**

| Field | Description | Required |
|-------|-------------|----------|
| `name` | Unique name of the skill | Yes |
| `description` | What the skill does (visible to the agent) | Yes |
| `parameters` | JSON schema or simplified parameter map | Yes |
| `returns` | Description of return values | No |
| `executable` | Python file to execute (relative filename) | Yes |
| `dependencies` | List of pip packages | No |
| `vault_keys` | List of vault secret names | No |
| `internal_tools` | Native AuraGo tools the skill may call via the Python Tool Bridge | No |
| `daemon` | Background daemon configuration | No |
| `category`, `tags` | Metadata for Skill Manager | No |
| `cheatsheet_ids` | Linked cheat sheet IDs | No |
| `documentation` | Path to a Markdown manual relative to `skills_dir`; defaults to `<name>.md` | No |

> [!NOTE]
> `internal_tools` only works when `tools.python_tool_bridge.enabled: true` is set **and** `tools.python_tool_bridge.allowed_tools` contains at least one tool name. Both are off by default (`enabled: false`, `allowed_tools: []`). The switch lives under **Config → Agent tools → Tool Permissions**.

### The Python Code

The Python code contains the actual logic:

```python
#!/usr/bin/env python3
"""
Skill: Weather Query
Fetches current weather data from OpenWeatherMap.
"""

import os
import sys
import json
import requests


def main(city: str, unit: str = "celsius") -> dict:
    """
    Main function of the skill.
    
    Args:
        city: Name of the city
        unit: celsius or fahrenheit
    
    Returns:
        Dictionary with weather data
    """
    # API key from vault
    api_key = os.environ.get('AURAGO_SECRET_OPENWEATHER_API_KEY')
    
    if not api_key:
        return {
            "status": "error",
            "message": "API key not configured. Please store it in the vault under 'openweather_api_key'."
        }
    
    # Unit for API
    units = "metric" if unit == "celsius" else "imperial"
    
    # API request
    url = "https://api.openweathermap.org/data/2.5/weather"
    params = {
        "q": city,
        "appid": api_key,
        "units": units
    }
    
    try:
        response = requests.get(url, params=params, timeout=30)
        response.raise_for_status()
        data = response.json()
        
        return {
            "status": "success",
            "data": {
                "city": data["name"],
                "country": data["sys"]["country"],
                "temperature": data["main"]["temp"],
                "unit": unit,
                "humidity": data["main"]["humidity"],
                "description": data["weather"][0]["description"],
                "wind_speed": data["wind"]["speed"]
            }
        }
        
    except requests.exceptions.RequestException as e:
        return {
            "status": "error",
            "message": f"API error: {str(e)}"
        }


if __name__ == "__main__":
    # Parameters are passed as JSON via stdin
    try:
        params = json.load(sys.stdin)
        result = main(**params)
        print(json.dumps(result, ensure_ascii=False))
    except Exception as e:
        print(json.dumps({
            "status": "error",
            "message": str(e)
        }), file=sys.stderr)
        sys.exit(1)
```

---

## Using Vault Secrets in Skills

Skills can access secrets from the vault to use API keys, tokens, or passwords.

### Step 1: Store Secret in Vault

1. **Open Web-UI** → "Secrets" → "New Secret"
2. **Enter name**: e.g., `openweather_api_key`
3. **Enter value**: Your API key
4. **Save**

> [!IMPORTANT]
> Only secrets the agent itself created via `secrets_vault` are available in skills. Values you enter in the UI or in the secure secret dialog, and system secrets, are blocked and never passed to a skill.

### Step 2: Declare in Manifest

```json
{
  "vault_keys": ["openweather_api_key", "other_keys"]
}
```

### Step 3: Use in Python Code

```python
import os

# Secrets are available as: AURAGO_SECRET_<KEY_NAME>
# The name is automatically: uppercase, special chars become _
api_key = os.environ.get('AURAGO_SECRET_OPENWEATHER_API_KEY')
```

### Security Notes

> [!IMPORTANT]
> An isolated Python worker cannot receive host credentials or vault secrets. The examples using environment variables require explicit host execution permission and an eligible assignment in Skill Manager.
>
> A Python virtual environment separates dependencies. The host process can read its environment variables. Grant only the values it needs.
>
> **Recommendation:**
> - Use dedicated, restricted API keys for skills (not your main keys)
> - Only enable `tools.python_secret_injection.enabled` when necessary
> - Review code from skills from unknown sources before execution

- AuraGo scrubs registered secrets from output. Keep all secrets out of results, diagnostics and manuals.
- Requires **Config → Agent tools → Tool Permissions** → **Python Secret Injection** enabled (YAML: `tools.python_secret_injection.enabled: true`)

---

## Examples

### Example 1: Simple File Analyzer

**Manifest** (`file_analyzer.json`):
```json
{
  "name": "file_analyzer",
  "description": "Analyzes a text file and returns statistics",
  "parameters": {
    "type": "object",
    "properties": {
      "filepath": {
        "type": "string",
        "description": "Path to the file to analyze"
      }
    },
    "required": ["filepath"]
  },
  "executable": "file_analyzer.py",
  "function": "main"
}
```

**Python** (`file_analyzer.py`):
```python
#!/usr/bin/env python3
import os
import json
import sys


def main(filepath: str) -> dict:
    """Analyze a file and return statistics."""
    
    if not os.path.exists(filepath):
        return {
            "status": "error", 
            "message": f"File not found: {filepath}"
        }
    
    with open(filepath, 'r', encoding='utf-8', errors='ignore') as f:
        content = f.read()
    
    lines = content.split('\n')
    words = content.split()
    
    return {
        "status": "success",
        "data": {
            "filepath": filepath,
            "size_bytes": os.path.getsize(filepath),
            "line_count": len(lines),
            "word_count": len(words),
            "char_count": len(content)
        }
    }


if __name__ == "__main__":
    params = json.load(sys.stdin)
    result = main(**params)
    print(json.dumps(result, ensure_ascii=False))
```

**Usage in chat:**
```text
You: Use the file_analyzer skill for the file document.txt
Agent: 🛠️ Skill: file_analyzer
       
       ✅ Analysis complete:
       - Size: 12,450 bytes
       - Lines: 234
       - Words: 1,892
       - Characters: 12,448
```

### Example 2: GitHub Repository Info

**Manifest** (`github_repo.json`):
```json
{
  "name": "github_repo",
  "description": "Fetches information about a GitHub repository",
  "parameters": {
    "type": "object",
    "properties": {
      "owner": {
        "type": "string",
        "description": "Repository owner"
      },
      "repo": {
        "type": "string",
        "description": "Repository name"
      }
    },
    "required": ["owner", "repo"]
  },
  "executable": "github_repo.py",
  "function": "main",
  "dependencies": ["requests"],
  "vault_keys": ["gh_access_token"]
}
```

> [!NOTE]
> Use a custom name like `gh_access_token` for your GitHub Personal Access Token. Store it in the vault under that name. `github_token` is reserved for system use.

**Python** (`github_repo.py`):
```python
#!/usr/bin/env python3
import os
import json
import sys
import requests


def main(owner: str, repo: str) -> dict:
    """Fetch GitHub repository information."""
    
    token = os.environ.get('AURAGO_SECRET_GH_ACCESS_TOKEN')
    
    url = f"https://api.github.com/repos/{owner}/{repo}"
    headers = {}
    
    if token:
        headers["Authorization"] = f"token {token}"
    
    try:
        response = requests.get(url, headers=headers, timeout=30)
        response.raise_for_status()
        data = response.json()
        
        return {
            "status": "success",
            "data": {
                "name": data["name"],
                "description": data["description"],
                "stars": data["stargazers_count"],
                "forks": data["forks_count"],
                "language": data["language"],
                "created_at": data["created_at"][:10],
                "last_update": data["updated_at"][:10]
            }
        }
    except requests.exceptions.RequestException as e:
        return {"status": "error", "message": f"API error: {str(e)}"}


if __name__ == "__main__":
    params = json.load(sys.stdin)
    result = main(**params)
    print(json.dumps(result, ensure_ascii=False))
```

### Example 3: Data Converter

**Manifest** (`data_converter.json`):
```json
{
  "name": "data_converter",
  "description": "Converts data between JSON, CSV and YAML formats",
  "parameters": {
    "type": "object",
    "properties": {
      "data": {
        "type": "string",
        "description": "The data to convert as a string"
      },
      "from_format": {
        "type": "string",
        "enum": ["json", "csv", "yaml"],
        "description": "Source format"
      },
      "to_format": {
        "type": "string",
        "enum": ["json", "csv", "yaml"],
        "description": "Target format"
      }
    },
    "required": ["data", "from_format", "to_format"]
  },
  "executable": "data_converter.py",
  "function": "main",
  "dependencies": ["pyyaml", "pandas"]
}
```

**Python** (`data_converter.py`):
```python
#!/usr/bin/env python3
import json
import sys
from io import StringIO


def main(data: str, from_format: str, to_format: str) -> dict:
    """Convert data between different formats."""
    
    try:
        # Parse input
        if from_format == "json":
            parsed = json.loads(data)
        elif from_format == "yaml":
            import yaml
            parsed = yaml.safe_load(data)
        elif from_format == "csv":
            import pandas as pd
            df = pd.read_csv(StringIO(data))
            parsed = df.to_dict('records')
        
        # Convert output
        if to_format == "json":
            output = json.dumps(parsed, indent=2, ensure_ascii=False)
        elif to_format == "yaml":
            import yaml
            output = yaml.dump(parsed, allow_unicode=True, default_flow_style=False)
        elif to_format == "csv":
            import pandas as pd
            if isinstance(parsed, list) and len(parsed) > 0:
                df = pd.DataFrame(parsed)
                output = df.to_csv(index=False)
            else:
                return {"status": "error", "message": "CSV requires list of objects"}
        
        return {
            "status": "success",
            "data": {
                "output": output,
                "entries": len(parsed) if isinstance(parsed, list) else 1
            }
        }
        
    except Exception as e:
        return {"status": "error", "message": f"Conversion error: {str(e)}"}


if __name__ == "__main__":
    params = json.load(sys.stdin)
    result = main(**params)
    print(json.dumps(result, ensure_ascii=False))
```

---

## Creating and Managing Skills

### Security Scanning

Uploads, generated skills, and Agent Skill packages are scanned before activation. AuraGo always runs its built-in static checks and can optionally add VirusTotal, LLM Guardian, and NVIDIA SkillSpector.

SkillSpector is disabled by default and is not installed automatically. When you enable it under **Config → Agent tools → Skill Manager**, AuraGo calls the configured CLI in static mode:

```text
skillspector scan <target> --no-llm --format json
```

No SkillSpector MCP server, sidecar, or LLM credentials are used. Results are folded into the normal security status: `SAFE` becomes `clean`, `CAUTION` becomes `warning`, and `DO_NOT_INSTALL` becomes `dangerous`. Use the **Test Scanner** button in the Skill Manager settings to check whether the configured command is available.

### Quality Maintenance for Agent-Created Skills

Nightly maintenance reviews Python skills and `SKILL.md` packages whose persisted provenance is exactly `agent`. User, system, and curated skills are never touched and remain immutable. Improvement requires high classifier confidence (at least 0.95) plus complete staging validation and a clean security result; deletion requires at least 0.98 plus deterministic objective evidence and permanently removes files, registry, and versions — only a maintenance tombstone without source references remains. Missing usage alone never justifies deletion. Read-only skills, ambiguity, cancellation, credential signals, scan warnings, fixed references, or failed daemon stops always prevent mutation.

### Create a Skill

1. Open **Skills → Python Skills**. Choose a template, upload a `.py` file, import an exported bundle or review an **AI draft** before saving. Generating a draft does not install it. Closing the dialog cancels the pending request.
2. Review the code, inputs, output and scan status. Bundle import keeps the parameters and return description. Imports remain disabled until you enable them. Use **Verify** in the details if the scan is pending.
3. Test the enabled skill with a small example and compare the actual result to the manual. A clean security scan cannot establish that the calculation is correct.

In the sandbox, `execute_skill` calls the template function named after the skill with the fields in `skill_args`. Standalone Python programs without that function read a JSON object using `sys.stdin` or `input()` and print their result to stdout. A nonzero exit signals failure. Keep the template's main block so that the manager can also run the script with standard input.

For an **Agent Skill**, create the instructions or import a package in Agent Skill Manager. Once verified and enabled, `activate_agent_skill` loads the instructions. Use `run_agent_skill_script` with a JSON object in `args` to run a registered helper.

### View Skills

```text
You: What skills are available?
Agent: 🛠️ Available skills:
       - file_analyzer: Analyzes text files
       - github_repo: GitHub repository information
       - data_converter: Converts JSON/CSV/YAML
```

### Execute a Skill

```text
You: Run the file_analyzer skill with filepath="readme.txt"

Or simpler:
You: Analyze the file readme.txt with the file_analyzer
```

### Delete a Skill

Select the matching entry and use **Delete** in Skill Manager. Export the bundle first if you need to restore it later.

---

## Best Practices

### 1. Parameter Validation

Always validate inputs:

```python
def main(url: str, max_items: int = 10) -> dict:
    # Validate URL
    if not url.startswith(('http://', 'https://')):
        return {"status": "error", "message": "URL must start with http:// or https://"}
    
    # Validate range
    if not (1 <= max_items <= 100):
        return {"status": "error", "message": "max_items must be between 1 and 100"}
```

### 2. Set Timeouts

Always use timeouts for HTTP requests:

```python
import requests

# Timeout in seconds
response = requests.get(url, timeout=30)
```

### 3. Error Handling

Catch specific errors:

```python
try:
    # Your logic
    return {"status": "success", "data": result}
except FileNotFoundError:
    return {"status": "error", "message": "File not found"}
except requests.exceptions.RequestException as e:
    return {"status": "error", "message": f"Network error: {e}"}
except Exception as e:
    return {"status": "error", "message": f"Unexpected error: {e}"}
```

### 4. Close Resources

Use context managers:

```python
# Good - file is automatically closed
with open(filepath, 'r') as f:
    content = f.read()

# Bad - file remains open
f = open(filepath, 'r')
content = f.read()
```

### 5. Declare Dependencies

List all required pip packages in the manifest:

```json
{
  "dependencies": ["requests", "beautifulsoup4", "pandas"]
}
```

Packages are automatically installed on first call.

---

## Using Predefined Templates

AuraGo offers 15 templates for common skill types.

### View Templates

```text
You: What skill templates are available?
Agent: 📋 Available templates:
       - minimal_skill: Minimal stdlib-only starter skill
       - api_client: REST API client with auth
       - data_transformer: Data format conversion
       - notification_sender: Notifications via Telegram, Discord, email, or webhook
       - monitor_check: Health check for HTTP endpoints, TCP ports, and DNS
       - log_analyzer: Parse log files, find errors, summarize statistics
       - docker_manager: Manage Docker containers via the Docker Engine API
       - backup_runner: Create compressed backups with rotation
       - database_query: Run SQL queries against SQLite, PostgreSQL, or MySQL
       - ssh_executor: Execute commands on remote hosts via SSH
       - mqtt_publisher: Publish and subscribe to MQTT topics
       - daemon_monitor: Daemon that watches a resource and wakes the agent
       - daemon_watcher: Daemon that watches a directory for file changes
       - daemon_listener: Daemon that listens on a Unix socket or named pipe
       - daemon_mission: Daemon that watches a backup directory and can trigger a mission
```

### Create Skill from Template

```text
You: Create a skill from the minimal_skill template named my_helper
```

The agent calls the `create_skill_from_template` tool for this:

```json
{
  "action": "create_skill_from_template",
  "template": "minimal_skill",
  "name": "my_helper",
  "description": "Small custom helper skill"
}
```

The `list_skill_templates` tool lists the available templates.

---

## Troubleshooting

### Skill Not Found

| Problem | Solution |
|---------|----------|
| Wrong filename | Check that `.json` and `.py` are named identically |
| Invalid JSON | Validate JSON with an online validator |
| Missing permissions | Ensure files are readable |
| Stale cache | Call `list_skills` to refresh the cache |

### Import Error

```text
ModuleNotFoundError: No module named 'requests'
```

**Solution:** Add `requests` to the `dependencies` in the manifest.

### Vault Key Not Available

```text
AURAGO_SECRET_MY_KEY is None
```

**Solution:**
1. Enable **Config → Agent tools → Tool Permissions** → **Python Secret Injection** (YAML: `tools.python_secret_injection.enabled: true`)
2. Ensure the key exists in the vault
3. Verify that the agent itself created the value through `secrets_vault`. Values entered in the UI or secure secret dialog, system secrets, and unclassified legacy values are intentionally not exported to skills.

### Timeout During Execution

**Solution:**
- Increase timeout in configuration
- Run long operations in the background
- Optimize code (e.g., streaming for large data)

---

## Summary

| Aspect | Description |
|--------|-------------|
| **Structure** | 2 files: `.json` (manifest) + `.py` (code) |
| **Location** | `agent_workspace/skills/` |
| **Secrets** | Declare via `vault_keys` in manifest, use as `AURAGO_SECRET_*`; only agent-created values |
| **Dependencies** | Specify in manifest, auto-installed |
| **Parameters** | Passed as JSON via stdin |
| **Return** | JSON string via stdout |

---

## Skill Manual (Documentation)

Each skill can have an optional **manual** — a Markdown file that explains to the agent (and to humans) how the skill works, what its parameters mean, what it returns, and any usage tips.

### Why Add a Manual?

The agent reads the manual **on demand** before calling a skill, rather than keeping it permanently in the system prompt. This means:

- Long, detailed instructions do not bloat the context window
- The agent only loads the manual when it is actually needed
- You can document edge cases, example calls, and error codes freely

### File Location

```text
agent_workspace/skills/
├── my_skill.json    # Manifest
├── my_skill.py      # Code
└── my_skill.md      # Manual (optional, same base name)
```

The manual shares the **same base name** as the manifest and Python file. AuraGo detects it automatically on startup.

### Size Limit

Manuals are capped at **64 KB**. This is more than enough for any real-world skill documentation.

### Creating a Manual

**Via Web-UI:**

1. Open **Skills** and click on a skill
2. Click **📖 Add Manual** (or the pencil icon if one already exists)
3. Write or paste Markdown content in the editor
4. Optionally, use **Upload file** to import a `.md` or `.txt` file from disk
5. Click **Save**

**Via agent tools:**

The agent can create and update manuals itself using the built-in tools:

```text
get_skill_documentation  – read the current manual for a skill
set_skill_documentation  – write or replace the manual for a skill
```

Example chat:
```text
You:   Write a usage manual for my file_analyzer skill.
Agent: 🛠️ set_skill_documentation(name="file_analyzer", documentation="# file_analyzer\n…")
       ✓ Manual saved.
```

**Via REST API:**

```http
PUT /api/skills/{id}/documentation
Content-Type: application/json

{
  "content": "# My Skill\n\nDescribes parameters and usage.\n"
}
```

### Skills API Overview

The skill management exposes the following routes:

| Route | Purpose |
|-------|---------|
| `GET /api/skills` | List skills |
| `POST /api/skills` | Create a skill |
| `POST /api/skills/upload` | Upload a skill file |
| `GET /api/skills/templates` | List templates |
| `POST /api/skills/templates` | Create a skill from a template |
| `GET /api/skills/stats` | Statistics about the skills |
| `GET /api/skills/available-tools` | Tools released for the Python Tool Bridge |
| `GET /api/skills/skillspector/status` | Status of the SkillSpector scan |
| `GET /api/skills/{id}/documentation` | Read the manual |
| `PUT /api/skills/{id}/documentation` | Write or replace the manual |
| `DELETE /api/skills/{id}/documentation` | Delete the manual |
| `POST /api/skills/{id}/documentation/upload` | Upload the manual as a file |
| `POST /api/skills/{id}/test` | Test the skill |
| `POST /api/skills/{id}/approve-warning` | Approve a security warning |
| `POST /api/skills/generate` | Generate a skill draft |
| `POST /api/skills/import` | Import a skill |

### Recommended Manual Structure

```markdown
# skill_name

One-sentence description of what this skill does.

#### Parameters

| Name     | Type   | Required | Description        |
|----------|--------|----------|--------------------|
| `city`   | string | yes      | Name of the city   |
| `unit`   | string | no       | `celsius` (default) or `fahrenheit` |

#### Return value

```json
{
  "status": "success",
  "data": {
    "temperature": 22.5,
    "description": "partly cloudy"
  }
}
```

#### Example call

Ask the agent: "What is the weather in Berlin?"

#### Notes

- Requires the vault secret `openweather_api_key`
- Rate-limited to 60 calls per minute on the free tier
```

---

## Agent Skills (Markdown Packages)

Separate from Python skills in `agent_workspace/skills/`, **Agent Skills** are Markdown-first packages managed by the Agent Skill Manager.

### Included: Modern Web Guidance

`modern-web-guidance` is installed and enabled automatically, including on
existing installations after updating AuraGo. It provides 209 bundled HTML,
CSS, accessibility, performance and browser-API guides from
[GoogleChrome's Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance-src).
The agent activates the skill for relevant web work and reads only the local
references it needs. No Node.js, npm, network download or API key is required.
The browser compatibility data belongs to the bundled version, not a live feed.

You can disable it on the **Skills** page; this choice survives restart and
bundle upgrades. Startup checks the complete package against the binary before
granting system trust. Local edits or a conflicting user package are preserved
and prevent automatic replacement. Use a differently named copy for custom
instructions. The guides normally live below
`agent_workspace/agent_skills/modern-web-guidance/references/`; custom skill
directories must remain within the agent's permitted file roots to be readable.

### API

- `GET/POST /api/agent-skills`
- `GET/PUT/DELETE /api/agent-skills/{id}`
- `POST /api/agent-skills/{id}/files`
- `POST /api/agent-skills/{id}/files/rename`
- `POST /api/agent-skills/{id}/files/upload`
- `GET /api/agent-skills/{id}/files/raw`
- `POST /api/agent-skills/{id}/test`
- `POST /api/agent-skills/{id}/verify`
- `POST /api/agent-skills/{id}/approve-warning`
- `POST /api/agent-skills/import`

The agent loads them via the `list_agent_skills`, `activate_agent_skill`, and `run_agent_skill_script` tools.

---

**Next Steps**

- **[Chapter 6: Tools](06-tools.md)** – Learn about built-in tools
- **[Chapter 14: Security](14-security.md)** – Security policies for skills
- **Web-UI** → Skills → Discover new skills

*End of Part 4 — Care and Depth. On to Part 5: Look Up.*

---

**Previous Chapter:** [Chapter 18: Appendix](./18-appendix.md)
**Next Chapter:** [Chapter 20: Chat commands](./20-chat-commands.md)
