package agent

import openai "github.com/sashabaranov/go-openai"

// wasbasSchema is the always-on WasBas BASIC tool (Part 0 P2-4, P2-25): check and run programs headless, search the
// language reference, save .bas files below WasBas/ and open them in the WasBas app. The manual
// (prompts/tools_manuals/wasbas.md) carries the details, so every property keeps to a short hint. The names that
// ToolCall owns keep its types: code, path and query are strings, limit and timeout_ms integers.
func wasbasSchema() openai.Tool {
	params := schema(map[string]interface{}{
		"operation":  operationProperty("check compiles, run executes headless, docs searches the reference, save writes a .bas file, open shows WasBas", []string{"check", "run", "docs", "save", "open"}),
		"code":       prop("string", "BASIC source; check and run use it instead of path; save writes it"),
		"path":       prop("string", "A .bas file or project folder below WasBas/, e.g. WasBas/hello (save: the .bas file)"),
		"stdin":      map[string]interface{}{"type": "array", "items": map[string]interface{}{"type": "string"}, "description": "run: one line per Input or Line Input"},
		"keys":       prop("string", "run: InKey queue, one character per key press"),
		"max_steps":  prop("integer", "run: step limit (default 50000000)"),
		"timeout_ms": prop("integer", "run: time limit in ms (default 5000, max 30000)"),
		"seed":       prop("integer", "run: virtual clock start in ms (Timer, Randomize)"),
		"query":      prop("string", "docs: builtin name, keyword or topic; empty lists the topics"),
		"limit":      prop("integer", "docs: max results 1-25 (default 10)"),
		"frames":     prop("integer", "run: Flip limit of a graphics program (default 300, max 6000)"),
		"key_events": map[string]interface{}{"type": "array", "items": map[string]interface{}{"type": "object", "additionalProperties": true}, "description": "run: key presses [{frame, key, hold}]; key is a KEY_ name without KEY_ (right, space, a), held for hold frames"},
	}, "operation")
	params["additionalProperties"] = false
	return tool("wasbas", "WasBas BASIC: check or run a program (inline code, or a .bas file or project below WasBas/), search the language docs, save code as a .bas file, or open it in the WasBas app.", params)
}
