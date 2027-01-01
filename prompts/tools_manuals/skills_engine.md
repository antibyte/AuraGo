# Skills Engine (`skills_engine`)

Use `list_skills` to distinguish built-in handlers from scripts. A `builtin` such as `pdf_extractor` runs inside AuraGo. The marker `__builtin__` names no script file. Built-ins have no separate Markdown manual. Their manifest defines the parameters. Only request a manual if `has_documentation` is true. If `enabled` or `executable` is false, report the restriction and stop. Each integration also enforces its own permissions.

Python skills in the `skills/` directory use managed path resolution, vault secret injection and output scrubbing. They run in the sandbox unless host execution is explicitly allowed and the sandbox is optional.

> **IMPORTANT:** Never run skills via `execute_shell` or `execute_python` directly. Always use `execute_skill` — guessing filesystem paths will fail.

## Operations

| Operation | Description |
|-----------|-------------|
| `list_skills` | Discover available skills (MANDATORY first step) |
| `execute_skill` | Execute a discovered skill |
| `list_skill_templates` | List templates for creating new skills |
| `create_skill_from_template` | Create a new skill from a template |
| `get_skill_documentation` | Read the Markdown manual attached to a script skill |
| `set_skill_documentation` | Write or replace a script skill's Markdown manual |

## Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `skill` | string | for execute_skill | Skill name from `list_skills` |
| `skill_args` | object | for execute_skill | Arguments matching the skill's parameter schema |
| `vault_keys` | array | optional for execute_skill | Additional vault keys to inject as `AURAGO_SECRET_<KEY>` for this run |
| `credential_ids` | array | optional for execute_skill | Credential UUIDs to inject as `AURAGO_CRED_<NAME>_<FIELD>` for this run |
| `template` | string | for create_skill_from_template | Template name (e.g., `minimal_skill`, `api_client`) |
| `name` | string | for create_skill_from_template | Name for the new skill |

## Examples

**Discover available skills (MANDATORY before writing custom code):**
```json
{"action": "list_skills"}
```

**Execute a skill:**
```json
{"action": "execute_skill", "skill": "pdf_reader", "skill_args": {"filepath": "doc.pdf"}}
```

**List skill templates:**
```json
{"action": "list_skill_templates"}
```

**Create a new skill from template:**
```json
{"action": "create_skill_from_template", "template": "api_client", "name": "my_api_client"}
```

**Create a skill WITH a manual (recommended):**
```json
{"action": "create_skill_from_template", "template": "api_client", "name": "weather_api",
 "documentation": "## Description\nFetches the current weather for a city.\n\n## Parameters\n- `city` (string, required)\n\n## Output\n`{ \"status\": \"ok\", \"result\": { \"temp_c\": 21.4 } }`\n\n## Example\n`{ \"city\": \"Berlin\" }`\n\n## Errors\n- `status: \"error\"` with `message` on network failure"}
```

**Read a skill's manual before reusing it:**
```json
{"action": "get_skill_documentation", "name": "weather_api"}
```

**Write/replace a skill's manual:**
```json
{"action": "set_skill_documentation", "name": "weather_api", "documentation": "## Description\n…"}
```

## Notes

- **MANDATORY first step**: Call `list_skills` before writing custom Python code for web search, web scraping, API interactions, file conversion (PDF/Office), or database access.
- **Use existing skills**: Using an existing skill is strictly preferred over writing custom tools. Only create a custom tool if `list_skills` returns no suitable capability.
- **Skill templates**: Use `list_skill_templates` to see all available templates. Common templates: `minimal_skill`, `api_client`, `data_transformer`, `notification_sender`, `monitor_check`, `log_analyzer`, `docker_manager`, `backup_runner`, `database_query`, `ssh_executor`, `mqtt_publisher`. Daemon templates: `daemon_monitor`, `daemon_watcher`, `daemon_listener`, `daemon_mission`.
- For Python templates the sandbox calls the named function with keyword arguments. Standalone programs without that function read one JSON object with `sys.stdin` or `input()` and print JSON. Preserve explicit empty input values. A nonzero process exit is a failure even if stdout contains JSON. Never retry by changing execution paths.
- The generic sandbox rejects host secrets and credentials. Only an authorized host run can receive eligible assignments.
- **Dependency installation**: Host venv creation and dependency installation require Python, shell and explicit unsafe-host execution grants before creating the venv or installing packages. Manifest dependencies must be package names/extras/version constraints; URLs, local paths, pip options and requirement files are rejected. Cancellation stops the bounded installer and its children.
- **Shell/native skills**: Prepared executables follow the selected shell sandbox policy and filtered environment. A required sandbox that is unavailable stays blocked.
- `create_skill_from_template` reports registration, scan status and enablement. Stop after a create-only request. A disabled skill needs action in Skill Manager before execution. After an interruption check the saved state before any repeat. Report unknown outcomes as unverified.
- **Always document skills you create**: When you call `create_skill_from_template`, pass a `documentation` field — or call `set_skill_documentation` immediately afterwards. The Markdown manual is what lets future invocations (also after a context reset) reuse the skill correctly. Recommended sections: `## Description`, `## Parameters`, `## Output`, `## Example`, `## Errors`. Hard limit: 64 KB. Never paste secrets, API keys, or credentials into the manual.
- **Read manuals before calling unfamiliar skills**: Whenever `list_skills` shows a skill you didn't just create, call `get_skill_documentation` first if `has_documentation` is true. It is the canonical contract for parameters and output.
- **Skill manifest schema**: For manual manifest edits, read `skill_manifest_spec.md`. It documents `parameters`, `vault_keys`, `internal_tools`, daemon fields, and secret environment variable names.
- **Custom skill code**: If no specialized template fits, create `minimal_skill`, then edit only the generated agent-owned `.py` and manifest deliberately. Do not modify user-owned skills unless the user explicitly asks. After editing, update the Markdown manual and check the new scan before any authorized test.
- **Vault secret provenance is binding**: Skill injection accepts only values the model created through `secrets_vault set`, and the user must still assign the key in Skill Manager. Secure-dialog, UI, system, and legacy values remain opaque and are never exported to a skill. Assigned eligible keys are injected as `AURAGO_SECRET_<KEY>` where the key is uppercased and non-alphanumeric characters become `_`.
- **Credentials**: `execute_skill` can pass `credential_ids` for credentials that have Python access enabled. Credential fields are injected as `AURAGO_CRED_<NAME>_<FIELD>`, for example `AURAGO_CRED_ROUTER_PASSWORD` or `AURAGO_CRED_API_KEY_TOKEN`. For manifest-level credential requests, use `vault_keys` entries in the form `cred:<credential-id>`.
- **Tool bridge**: Skills can call native AuraGo tools directly via the Python tool bridge. Use `from aurago_tools import AuraGoTools, AuraGoToolError` in the skill code and add required tool names to `internal_tools` in the manifest JSON. Check `AuraGoTools.is_available()` before constructing the client and catch `AuraGoToolError`. The bridge must be enabled in config (`python_tool_bridge.enabled: true`) with the tool names whitelisted in `python_tool_bridge.allowed_tools`. This allows efficient automation (e.g., a monitoring skill calling `proxmox` or `docker_management`) without LLM token cost.
- **Testing**: Only test a verified, enabled skill when the user requests execution. Run `execute_skill` once with small safe `skill_args`. A daemon test uses `manage_daemon` with `refresh`, `start` and `status`. Report a blocked test without retrying.
- **WRONG paths**: Never use `execute_python` + manual file save to create reusable capabilities — they bypass vault injection and aren't registered. Never create a `manage_missions` mission for reusable code. Always use `create_skill_from_template` for new reusable Python skills.
