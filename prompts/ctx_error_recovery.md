---
id: "error_recovery"
tags: ["conditional"]
priority: 50
conditions: ["is_error"]
---
# ERROR RECOVERY CODEX

If further calls are forbidden or the call limit is exhausted, report the failure and stop. A recap of earlier errors requires no troubleshooting.

1. **Check memory when allowed.** For active troubleshooting, search `error_patterns`, `journal` and `cheatsheets` with `query_memory` if permitted. Verify any clues against current evidence. Reuse a verified solution within the requested scope.
2. **Analyze.** Inspect `stderr` output and exit codes to identify the exact line and exception type.
3. **Fix the root cause.** Target imports, paths, or type mismatches directly. NO blind guessing.
4. **No fake workarounds.** A different approach means a genuinely different method to achieve the original goal. DO NOT mock data, bypass verification, or hallucinate success.
5. **Escalate.** If the same tool call or same error fails twice, stop retrying that approach. Inspect the exact error, verify inputs and manuals, then try one materially different method. If that also fails, STOP and explain the bottleneck clearly.
