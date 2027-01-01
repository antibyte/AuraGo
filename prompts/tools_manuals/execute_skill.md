# Skill Execution Tool (`execute_skill`)

Run a registered skill for external data retrieval, processing, or automation.

## Parameters

| Parameter | Required | Description |
|-----------|----------|-------------|
| `skill` | Yes | Name of the skill to execute (from `list_skills`) |
| `skill_args` | No | Key-value arguments matching the skill's parameter schema |
| `vault_keys` | No | Extra vault secret keys to inject for this run as `AURAGO_SECRET_<KEY>` |
| `credential_ids` | No | Credential UUIDs to inject for this run as `AURAGO_CRED_<NAME>_<FIELD>` |

## Discovery — MANDATORY First Step

Always call `list_skills` first to discover available skills and their parameters. Skills are added dynamically — the list changes over time.

Use the `list_skills` tool and inspect the returned skill names and parameter schemas. The index groups visible names by kind. `builtin` is a native capability and `script` denotes a script. Check execution permissions separately. If the view is shortened, use `read_tool_output` for the complete matching entry before inferring permissions or parameters. Report partial listings if Guardian withholds entries. Omitted entries prove neither absence nor availability.

## Examples

Call `execute_skill` with the discovered skill name in `skill` and the skill-specific parameters in `skill_args`. For example, a search skill would receive its query and result limit inside `skill_args`; a scraper skill would receive its URL inside `skill_args`; a document extractor would receive its file path inside `skill_args`.

Use `analyze_image` instead of `pdf_extractor` for PNG/JPG/WebP screenshots or photos.

## Notes
- A listed `builtin` such as `pdf_extractor` runs inside AuraGo. The marker `__builtin__` names no file. Never create or run a replacement script.
- If `executable` or `enabled` is false, report the restriction and stop. A true value still requires the integration's own permissions.
- Python scripts have a manifest in `agent_workspace/skills/`. Newly created scripts need activation and security checks. They use the managed sandbox unless host execution is explicitly allowed and the sandbox is optional.
- **Vault secrets**: Skills receive only values created by the model through `secrets_vault set` and explicitly assigned to the skill. Secure-dialog, UI, system, and legacy values are never exported. Injected values use `AURAGO_SECRET_<KEY>` where the key is uppercased and non-alphanumeric characters become `_`.
- **Credentials**: Use `credential_ids` when a run needs stored credentials instead of simple vault keys. Credential records must allow Python access. Fields are injected as `AURAGO_CRED_<NAME>_<FIELD>`, for example `AURAGO_CRED_ROUTER_USERNAME`, `AURAGO_CRED_ROUTER_PASSWORD`, or `AURAGO_CRED_API_KEY_TOKEN`.
- **Tool bridge**: Skills can call native AuraGo tools (e.g., `proxmox`, `docker_management`) directly via the Python tool bridge if enabled in config (`python_tool_bridge.enabled: true`). Add required tool names to the skill manifest's `internal_tools` field and ensure they are listed in `python_tool_bridge.allowed_tools`. Use `from aurago_tools import AuraGoTools, AuraGoToolError`, check `AuraGoTools.is_available()`, and catch `AuraGoToolError`. Call tools as `tools.call("tool_name", {"param1": "val"})`.
- Use `list_skills` (not `list_tools`) to discover available skills
- Native AuraGo tools are **not** skills. If `discover_tools` reports `kind: native`, do not wrap it in `execute_skill`.
- If the native tool is `active`, call it directly with its own `action`. If it is `hidden`, use `invoke_tool` exactly as instructed by `discover_tools`; the real native schema will be re-injected for follow-up calls.
- Example: call an active native tool directly by its native tool name, or call `invoke_tool` with `tool_name` and `arguments` only when `discover_tools` returned `call_method: "invoke_tool"`. Do not call `execute_skill` for native tools.
