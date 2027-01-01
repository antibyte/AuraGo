# run_agent_skill_script

Runs an approved helper script from an enabled Agent Skill package. Pass `args` as one JSON object. The helper receives that object on standard input. An omitted object defaults to `{}`. Invalid arguments stop the run before the script starts. Check both `status` and `output` and report a failing `message` even when the script printed data.

Only registered files under `scripts/` can run. Supported extensions are `.py`, `.sh`, and `.js`. Python requires `agent.allow_python: true`; Bash and JavaScript require `tools.skill_manager.allowed_script_languages` to include `bash` or `javascript` and also require `agent.allow_shell: true`.

Use this only after the Agent Skill package has been verified, approved if necessary, enabled, and activated/read. Do not run helper scripts by guessing paths with `execute_shell` or `execute_python`.
