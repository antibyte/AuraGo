# Python Execution Tool (`execute_python`)

Run a Python program with `agent.allow_python`. Unless unsafe host execution is explicitly enabled, it runs in a temporary isolated worker. The worker has no agent workspace or host credentials. Worker files are discarded. Do not retry an isolation failure on the host.

## Parameters

| Parameter | Required | Description |
|-----------|----------|-------------|
| `code` | Yes | Complete Python code to execute |
| `description` | No | Brief description of what the script does |
| `background` | No | Queue a task in isolated mode or start a host process if authorized. A task ID proves acceptance only. Check System Tasks for completion. |
| `vault_keys` | No | List of vault secret key names to inject as environment variables (requires `tools.python_secret_injection.enabled: true`) |
| `credential_ids` | No | List of credential UUIDs to inject as environment variables (requires `tools.python_secret_injection.enabled: true` and per-credential `allow_python` flag) |
| `enable_tool_bridge` | No | Allow this foreground Python run to call allowlisted AuraGo tools through `import aurago` |
| `tool_bridge_call_limit` | No | Calls per run. Default 10, maximum 32 in isolation and 50 on the host. |

## Vault Secret Injection

Host execution only. When `tools.python_secret_injection.enabled` is set to `true` in the config, you can request vault secrets to be injected as environment variables into the Python process.

- Pass `vault_keys` as an array of secret key names from the vault
- Each secret is available as `AURAGO_SECRET_<KEY>` (key name uppercased, special chars replaced with `_`)
- **Only values created by the model through `secrets_vault set` are accessible**. Secure-dialog, UI, system, integration, and unclassified legacy values are blocked.
- Secret values are automatically scrubbed from all output to prevent leaks
- After the process exits, secrets are removed (child process env is isolated)

## Credential Injection

Host execution only. When `tools.python_secret_injection.enabled` is set to `true`, you can also inject credentials from the Knowledge Center into the Python process.

- Pass `credential_ids` as an array of credential UUIDs
- Each credential must have the `allow_python` flag enabled — credentials without this flag are silently rejected
- Credentials are available as environment variables:
  - `AURAGO_CRED_<NAME>_USERNAME` — the username
  - `AURAGO_CRED_<NAME>_PASSWORD` — the password (for SSH and Login types)
  - `AURAGO_CRED_<NAME>_TOKEN` — the token (for Token/Key type)
- `<NAME>` is the credential name uppercased with special characters replaced by `_`
- Secret values (password, token) are automatically scrubbed from output

### Example with credential_ids

```json
{"action": "execute_python", "code": "import os\nuser = os.environ['AURAGO_CRED_MY_DATABASE_USERNAME']\npwd = os.environ['AURAGO_CRED_MY_DATABASE_PASSWORD']\nprint(f'Connected as {user}')", "credential_ids": ["a1b2c3d4-..."]}
```

### Example with vault_keys

```json
{"action": "execute_python", "code": "import os\napi_key = os.environ['AURAGO_SECRET_MY_API_KEY']\nprint('Key loaded successfully')", "vault_keys": ["my_api_key"]}
```

An isolated background run cannot receive host credentials or use the Tool Bridge.

## Tool Bridge Reentry

Use `enable_tool_bridge: true` only when a foreground Python script needs to call AuraGo tools as part of a data-processing workflow. It is not available for `background: true`.

Prerequisites in config:

```yaml
tools:
  python_tool_bridge:
    enabled: true
    allowed_tools:
      - filesystem
      - web_scraper
```

Only tools in `allowed_tools` can be called. The bridge uses the internal loopback API and the same tool dispatch rules as normal AuraGo tool calls.

Inside Python:

```python
import aurago

resp = aurago.call_tool("filesystem", {
    "operation": "read_file",
    "path": "README.md"
})
print(resp["status"])
print(resp["result"])
```

Example tool call:

```json
{"action": "execute_python", "enable_tool_bridge": true, "tool_bridge_call_limit": 5, "code": "import aurago\nresp = aurago.call_tool('filesystem', {'operation': 'read_file', 'path': 'README.md'})\nprint(resp['result'][:500])"}
```

`aurago.call_tool(tool_name, parameters=None, timeout=60)` returns a dictionary with `status` and `result`. Catch `PermissionError` for a tool outside the allowlist. Other execution or transport errors may raise `RuntimeError`. Stop on denial and report the failure.

## Environment
- Use the standard library for portable code. Host-only packages and files in `agent_workspace/workdir/` are unavailable inside the worker.
- On the host the virtual environment is in `agent_workspace/workdir/venv`. A virtual environment does not isolate a process.
- Prefer `install_package` for additional venv packages. Installation requires shell, Python and unsafe-host grants; package requirements reject pip flags, URLs and local paths. Provisioning and environment creation honor cancellation.

## Examples

```json
{"action": "execute_python", "code": "import json\ndata = {'key': 'value'}\nprint(json.dumps(data, indent=2))", "description": "Print formatted JSON"}
```

```json
{"action": "execute_python", "code": "import requests\nr = requests.get('https://api.github.com')\nprint(r.status_code, r.json())", "description": "Test GitHub API"}
```

```json
{"action": "execute_python", "code": "import os\nfor f in os.listdir('.'):\n    print(f)", "description": "List working directory"}
```

## Notes
- Scripts run with a timeout (configurable in config.yaml)
- stdout and stderr are captured and returned
- For persistent tools, use `save_tool` instead
- For reusable capabilities, prefer `create_skill_from_template`. Test with `execute_skill` only when approved, enabled and authorized to run.
