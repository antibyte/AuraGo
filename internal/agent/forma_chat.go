package agent

import (
	"context"
	"strings"
	"sync/atomic"

	"github.com/sashabaranov/go-openai"
)

// FormaChatRequest is the bounded, owner-scoped contract between dispatch and the
// live server runtime. None of its fields grants a workspace or owner identity.
type FormaChatRequest struct {
	Operation, ID, Name, Source, Topic, Query, Format string
	Revision, Offset                                  int
	Visual                                            bool
}

type FormaChatHandler func(context.Context, FormaChatRequest, *DispatchContext) map[string]any

// FormaStudioDraftTool is private to the bounded server-owned Studio loop.
const FormaStudioDraftTool = "forma_studio_draft"

var formaChatHandler atomic.Pointer[FormaChatHandler]

func RegisterFormaChatHandler(handler FormaChatHandler) func() {
	formaChatHandler.Store(&handler)
	return func() { formaChatHandler.CompareAndSwap(&handler, nil) }
}

func formaPrivateTurn(source, session string, webOwner bool) bool {
	if session == "" || session == "maintenance" || isCoAgentSession(session) {
		return false
	}
	switch source {
	case "web_chat", "virtual_desktop_chat":
		return webOwner
	case "telegram", "whatsapp":
		// The channel adapters route verified private owners to the shared
		// default session. Group and non-owner conversations are separate.
		return session == "default"
	default:
		return false
	}
}

func isFormaIntent(query string) bool {
	query = " " + query + " "
	for _, term := range []string{"forma studio", "forma model", "forma modell", "3d modell", "3d model", "cad model", "cad modell", "parametric", "parametrisch", "stl", "3mf"} {
		if strings.Contains(query, " "+term) {
			return true
		}
	}
	return false
}

func formaModelSchema() openai.Tool {
	return tool("forma_model",
		"Create and revise editable CAD models in Forma-Pipe, e.g. part = box(1, 1, 1). Read the local language reference, list the private library, inspect geometry (optionally request PNG visual feedback), recover editable source, or export a pinned revision.",
		schema(map[string]any{
			"operation": operationProperty("reference, list, create, inspect, read source, revise, or export", []string{"reference", "list", "create", "inspect", "read", "revise", "export"}),
			"topic":     prop("string", "reference: optional local language reference topic"),
			"query":     prop("string", "list: optional name search"),
			"id":        prop("string", "library model ID from create or list"),
			"revision":  prop("integer", "explicit revision for revise and export, optional exact revision for read and inspect"),
			"name":      prop("string", "create: model name; revise: optional replacement name"),
			"source":    prop("string", "complete Forma-Pipe source for create or revise, optional unsaved source for inspect"),
			"offset":    prop("integer", "read and reference: byte offset from the prior next_offset, default 0"),
			"format":    map[string]any{"type": "string", "enum": []string{"forma", "glb", "stl", "3mf", "png"}},
			"visual":    prop("boolean", "inspect: request actual rendered PNG feedback using an available private multimodal route"),
		}, "operation"),
	)
}

func formaChatRestriction(dc *DispatchContext, operation string) string {
	if dc == nil || dc.IsCoAgent || dc.IsMaintenance || dc.MissionID != "" || dc.FlowID != "" ||
		!formaPrivateTurn(dc.MessageSource, dc.SessionID, dc.FormaWebOwner) {
		return "Forma requires a private owner chat."
	}
	if dc.Cfg == nil || !dc.Cfg.Forma.Enabled || dc.Cfg.EggMode.Enabled {
		return "Forma is disabled."
	}
	write := operation == "create" || operation == "revise"
	grant := dc.Cfg.Forma
	if write && (!grant.AgentWrite || grant.ReadOnly) || !write && !grant.AgentRead {
		return "Forma permission is required for this operation."
	}
	return ""
}

func dispatchFormaModel(ctx context.Context, tc ToolCall, dc *DispatchContext) string {
	operation := strings.ToLower(strings.TrimSpace(firstNonEmptyToolString(tc.Operation, toolArgString(tc.Params, "operation"))))
	if reason := formaChatRestriction(dc, operation); reason != "" {
		return toolErrorJSON(reason)
	}
	handler := formaChatHandler.Load()
	if handler == nil {
		return toolErrorJSON("Forma is unavailable.")
	}
	visual, _ := toolArgBool(tc.Params, "visual")
	req := FormaChatRequest{
		Operation: operation,
		ID:        toolArgString(tc.Params, "id"), Name: toolArgString(tc.Params, "name"), Source: toolArgString(tc.Params, "source"),
		Topic: toolArgString(tc.Params, "topic"), Query: toolArgString(tc.Params, "query"), Format: toolArgString(tc.Params, "format"),
		Revision: toolArgInt(tc.Params, 0, "revision"), Offset: toolArgInt(tc.Params, 0, "offset"), Visual: visual,
	}
	return storymakerToolAnswer((*handler)(ctx, req, dc))
}
