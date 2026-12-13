package agent

import (
	"slices"
	"strings"

	"aurago/internal/storymaker"

	openai "github.com/sashabaranov/go-openai"
)

// StorymakerNames lists a phase's catalog names and optional Forma grant. An
// empty list leaves that field a plain string for Studio to validate.
type StorymakerNames struct {
	Poses, Gestures, Expressions, Environments, Characters []string
	FormaProps                                             bool // current job may author project-local props
}

// StorymakerFormaTool is scoped to an enabled catalog authoring phase.
const StorymakerFormaTool = "storymaker_forma"

// StorymakerFormaPhase reports which catalog phases can place project props.
func StorymakerFormaPhase(mode, phase string) bool {
	return storymaker.EffectiveMode(mode) == storymaker.ModeCatalog &&
		(phase == storymaker.PhaseFill || phase == storymaker.PhaseRevise || phase == storymaker.PhaseCheck)
}

// storymakerSceneFields are the scene fields patch_scene can remove with null.
var storymakerSceneFields = []string{"kind", "environment", "variant", "narration", "speaker", "transition", "duration", "camera", "actors", "props", "beats"}

// StorymakerPhaseToolSchemas returns the closed job tool schemas of one phase in the catalog mode.
func StorymakerPhaseToolSchemas(phase string, compact bool, names StorymakerNames) []openai.Tool {
	return StorymakerPhaseToolSchemasFor(storymaker.ModeCatalog, phase, compact, names)
}

// StorymakerPhaseToolSchemasFor returns the closed job tool schemas of one phase for the mode of a project.
// The tools never join the normal catalog: a job profile is their only route.
func StorymakerPhaseToolSchemasFor(mode, phase string, compact bool, names StorymakerNames) []openai.Tool {
	out := []openai.Tool{}
	for _, name := range storymaker.PhaseToolsFor(mode, phase) {
		var definition openai.Tool
		switch name {
		case storymaker.ToolStory:
			definition = storymakerStoryTool(mode, phase, compact, names)
		case storymaker.ToolCatalog:
			definition = storymakerCatalogTool(mode, phase, compact)
		case storymaker.ToolCheck:
			definition = storymakerCheckTool(mode, phase)
		default:
			continue
		}
		params := definition.Function.Parameters.(map[string]interface{})
		normalizeProviderFragileObjectSchemas(params)
		injectAdditionalPropertiesRec(params)
		if name == storymaker.ToolStory && slices.Contains(storymaker.PhaseOperationsFor(mode, phase, name), "patch_scene") {
			storymakerAllowNullRemoval(params)
		}
		out = append(out, definition)
	}
	if names.FormaProps && StorymakerFormaPhase(mode, phase) {
		out = append(out, storymakerFormaToolSchema())
	}
	return out
}

func storymakerFormaToolSchema() openai.Tool {
	definition := tool(StorymakerFormaTool,
		"Read the local Forma-Pipe reference or generate a static prop for this Storymaker project. Place the returned item ID in props or a show beat.",
		schema(map[string]interface{}{
			"operation": storymakerEnum("reference", "generate"),
			"source":    prop("string", "generate: complete Forma-Pipe source, for example part = box(1, 1, 1)"),
			"name":      prop("string", "generate: optional prop display name"),
		}, "operation"))
	injectAdditionalPropertiesRec(definition.Function.Parameters.(map[string]interface{}))
	return definition
}

// StorymakerViewToolSchema is the screenshot tool of a job whose model can see. It is offered in the check and revise
// phases only, so it is not part of StorymakerPhaseToolSchemasFor. Like the phase tools it gets no strict schema.
func StorymakerViewToolSchema() openai.Tool {
	definition := tool(storymaker.ToolView,
		"Look at the saved story as pictures from the real player: one to four scenes (scene_ids), or no scene_ids for one overview sheet of all scenes. at_s picks seconds into a single scene; default is the moment the scene has settled. Pictures arrive in the next message.",
		schema(map[string]interface{}{
			"operation": storymakerEnum("screenshot"),
			"scene_ids": map[string]interface{}{"type": "array", "maxItems": 4, "items": storymakerTyped("string")},
			"at_s":      map[string]interface{}{"type": "number", "minimum": 0},
			"times_s":   map[string]interface{}{"type": "array", "maxItems": 4, "items": storymakerTyped("number")},
			"draft":     prop("boolean", "Preview the last successful dry_run without saving."),
		}, "operation"))
	params := definition.Function.Parameters.(map[string]interface{})
	normalizeProviderFragileObjectSchemas(params)
	injectAdditionalPropertiesRec(params)
	return definition
}

// storymakerJobScope reports whether every tool the run may call is a Storymaker
// job tool. The chat tool is named storymaker, without the underscore, and does
// not count.
func storymakerJobScope(dc *DispatchContext) bool {
	if dc == nil || !dc.ToolScopeRestricted || len(dc.AllowedTools) == 0 {
		return false
	}
	for name := range dc.AllowedTools {
		if !strings.HasPrefix(strings.ToLower(strings.TrimSpace(name)), "storymaker_") {
			return false
		}
	}
	return true
}

// storymakerAllowNullRemoval keeps a null in a native patch_scene call:
// stripStrictNulls deletes it unless the schema of that field allows null.
// It runs after injectAdditionalPropertiesRec, which skips a type list, so each
// object field is closed here before it is made nullable.
func storymakerAllowNullRemoval(params map[string]interface{}) {
	data, _ := params["properties"].(map[string]interface{})["data"].(map[string]interface{})
	fields, _ := data["properties"].(map[string]interface{})
	for _, name := range storymakerSceneFields {
		if field, ok := fields[name].(map[string]interface{}); ok {
			injectAdditionalPropertiesRec(field)
			makeSchemaNullable(field)
		}
	}
}

func storymakerStoryTool(mode, phase string, compact bool, names StorymakerNames) openai.Tool {
	operations := storymaker.PhaseOperationsFor(mode, phase, storymaker.ToolStory)
	properties := map[string]interface{}{
		"operation":    storymakerEnum(operations...),
		"scene_id":     storymakerTyped("string"),
		"expected_rev": storymakerTyped("string"),
		"data":         schema(storymakerDataProperties(mode, phase, compact, names)),
	}
	if slices.Contains(operations, "move_scene") {
		properties["after"] = storymakerTyped("string")
		fields := properties["data"].(map[string]interface{})["properties"].(map[string]interface{})
		for _, key := range []string{"direction", "motifs", "palette", "visual"} {
			fields[key] = storymakerTyped("string")
		}
	}
	if slices.Contains(operations, "dry_run") {
		modes := []string{"patch_scene"}
		if slices.Contains(operations, "put_scene") {
			modes = append(modes, "put_scene")
		}
		if slices.Contains(operations, "insert_code_scene") {
			modes = append(modes, "insert_code_scene")
		}
		properties["op"] = storymakerEnum(modes...)
		if compact && phase == storymaker.PhaseRevise {
			properties["op"] = storymakerTyped("string")
		}
	}
	description := "Job storyboard via data; positions: spot or x,y 0..100."
	if storymaker.EffectiveMode(mode) == storymaker.ModeFree {
		description = "Job scenes via data: every scene is a code scene (kind, narration, transition, duration); put_code takes data.source."
	}
	return tool(storymaker.ToolStory, description, schema(properties, "operation"))
}

func storymakerCatalogTool(mode, phase string, compact bool) openai.Tool {
	if storymaker.EffectiveMode(mode) == storymaker.ModeFree {
		operations := storymaker.PhaseOperationsFor(mode, phase, storymaker.ToolCatalog)
		properties := map[string]interface{}{
			"operation": storymakerEnum(operations...),
			"topic":     storymakerEnum("code"),
		}
		description := "Read the code reference with operation reference and topic code. A free project has no catalog assets."
		if slices.Contains(operations, "search") {
			properties["query"] = storymakerTyped("string")
			properties["kind"] = storymakerEnum("icon")
			properties["limit"] = map[string]interface{}{"type": "integer", "minimum": 1, "maximum": 12}
			description = "Search icons (kind icon, English query) or read the code reference with operation reference and topic code. A free project has no other catalog assets."
		}
		return tool(storymaker.ToolCatalog, description, schema(properties, "operation"))
	}
	kinds := []string{"character", "prop", "environment", "pose", "gesture", "expression", "transition", "text_style", "sfx", "icon"}
	if !compact || phase != storymaker.PhaseCast {
		kinds = append(kinds, "voice")
	}
	return tool(storymaker.ToolCatalog,
		"Find exact asset ids, or read the animation/code reference with operation reference and topic. Search terms are English.",
		schema(map[string]interface{}{
			"operation":  storymakerEnum(storymaker.PhaseOperationsFor(mode, phase, storymaker.ToolCatalog)...),
			"topic":      storymakerEnum("animation", "code"),
			"query":      storymakerTyped("string"),
			"subjects":   map[string]interface{}{"type": "array", "maxItems": 4, "items": storymakerTyped("string")},
			"thumbnails": prop("boolean", "Include verified public thumbnails on visual routes."),
			"id":         storymakerTyped("string"),
			"limit":      map[string]interface{}{"type": "integer", "minimum": 1, "maximum": 12},
			"kind":       storymakerEnum(kinds...),
		}, "operation"))
}

func storymakerCheckTool(mode, phase string) openai.Tool {
	return tool(storymaker.ToolCheck,
		"Check the saved story. Returns the current issues, advice, scene timing and compile state.",
		schema(map[string]interface{}{
			"operation": storymakerEnum(storymaker.PhaseOperationsFor(mode, phase, storymaker.ToolCheck)...),
		}, "operation"))
}

// storymakerDataProperties is the data object of one phase. Revise offers both
// set_meta and the scene operations, so it carries both field groups.
func storymakerDataProperties(mode, phase string, compact bool, names StorymakerNames) map[string]interface{} {
	if storymaker.EffectiveMode(mode) == storymaker.ModeFree {
		switch phase {
		case storymaker.PhaseOutline:
			return storymakerOutlineProperties()
		case storymaker.PhaseRevise:
			properties := storymakerFreeSceneProperties()
			properties["title"] = storymakerTyped("string")
			properties["style"] = storymakerMetaProperties(compact, names)["style"]
			return properties
		default:
			return storymakerFreeSceneProperties()
		}
	}
	switch phase {
	case storymaker.PhaseOutline:
		return storymakerOutlineProperties()
	case storymaker.PhaseCast:
		return storymakerMetaProperties(compact, names)
	case storymaker.PhaseRevise:
		properties := storymakerSceneProperties(compact, names)
		for key, value := range storymakerMetaProperties(compact, names) {
			properties[key] = value
		}
		if compact {
			// The revision packet provides all beat names. Keep the same fields and
			// let the validator report unknown values without a second vocabulary.
			beats := properties["beats"].(map[string]interface{})["items"].(map[string]interface{})["properties"].(map[string]interface{})
			beats["pose"] = storymakerTyped("string")
			beats["do"] = storymakerTyped("string")
			beats["entry"] = storymakerTyped("string")
		}
		return properties
	default:
		return storymakerSceneProperties(compact, names)
	}
}

// storymakerFreeSceneProperties is the scene data of a free project: its picture is the code, so a scene has a kind, its
// narration and timing, and the source for put_code.
func storymakerFreeSceneProperties() map[string]interface{} {
	return map[string]interface{}{
		"kind":       storymakerEnum("code"),
		"source":     map[string]interface{}{"type": "string", "maxLength": storymaker.StudioCodeBytes, "description": "put_code or insert_code_scene"},
		"narration":  storymakerTyped("string"),
		"transition": storymakerEnum("cut", "fade", "slide-left", "wipe"),
		"duration":   prop("string", "auto or seconds"),
	}
}

func storymakerOutlineProperties() map[string]interface{} {
	scene := schema(map[string]interface{}{
		"id":        storymakerTyped("string"),
		"narration": storymakerTyped("string"),
		"intent":    prop("string", "feeling and camera (wide, medium or close), at most 80 characters"),
		"visual":    prop("string", "Subject, before, cue, after and continuity, 240 characters"),
	}, "id", "narration")
	return map[string]interface{}{
		"logline":   prop("string", "the film in one sentence, at most 160 characters"),
		"template":  storymakerEnum("product_explainer", "how_to", "concept_explainer", "dialogue_story", "data_story", "onboarding", "custom"),
		"direction": storymakerTyped("string"), "motifs": storymakerTyped("string"), "palette": storymakerTyped("string"),
		"target_seconds": storymakerTyped("integer"),
		"scenes":         map[string]interface{}{"type": "array", "minItems": 2, "maxItems": 24, "items": scene},
	}
}

func storymakerMetaProperties(compact bool, names StorymakerNames) map[string]interface{} {
	character := storymakerNames(names.Characters)
	if compact {
		// Asset IDs already travel in the phase packet/catalog.
		character = storymakerTyped("string")
	}
	member := map[string]interface{}{
		"id":        storymakerTyped("string"),
		"name":      storymakerTyped("string"),
		"character": character,
	}
	rhythm := storymakerEnum("calm", "standard", "lively")
	if compact {
		rhythm = storymakerTyped("string")
	}
	properties := map[string]interface{}{
		"title": storymakerTyped("string"),
		"cast":  storymakerArray(schema(member)),
		"style": schema(map[string]interface{}{
			"rhythm":       rhythm,
			"auto_sfx":     storymakerTyped("boolean"),
			"music_volume": storymakerTyped("number"),
			"palette":      storymakerTyped("string"), "captions": storymakerTyped("boolean"),
		}),
	}
	if !compact {
		member["voice"] = storymakerVoiceSchema()
		properties["voice"] = storymakerVoiceSchema()
	}
	return properties
}

func storymakerVoiceSchema() map[string]interface{} {
	return schema(map[string]interface{}{
		"provider": storymakerTyped("string"),
		"voice":    storymakerTyped("string"),
		"language": storymakerTyped("string"),
	})
}

func storymakerSceneProperties(compact bool, names StorymakerNames) map[string]interface{} {
	environment := storymakerNames(names.Environments)
	pose, expression := storymakerNames(names.Poses), storymakerNames(names.Expressions)
	if compact {
		environment = storymakerTyped("string")
		// Names remain in the phase packet and beat enums; avoid duplicating them.
		pose, expression = storymakerTyped("string"), storymakerTyped("string")
	}
	source := map[string]interface{}{"type": "string", "maxLength": storymaker.StudioCodeBytes}
	variant, transition, duration := storymakerEnum("day", "night"), storymakerEnum("cut", "fade", "slide-left", "wipe"), storymakerTyped("string")
	framing, facing, layer := storymakerEnum("wide", "medium", "close"), storymakerEnum("left", "right", "auto"), storymakerEnum("back", "front")
	kind := storymakerEnum("storyboard", "code")
	if compact {
		kind = storymakerTyped("string")
		// The compact schema has no descriptions and leaves short closed names to the validator, which lists the valid ones.
		variant, transition, framing, facing, layer = storymakerTyped("string"), storymakerTyped("string"), storymakerTyped("string"), storymakerTyped("string"), storymakerTyped("string")
	} else {
		source["description"] = "JavaScript or put_drawing JSON"
		duration = prop("string", "auto or seconds")
	}
	return map[string]interface{}{
		"kind":        kind,
		"source":      source,
		"environment": environment,
		"variant":     variant,
		"narration":   storymakerTyped("string"),
		"speaker":     storymakerTyped("string"),
		"transition":  transition,
		"duration":    duration,
		"camera": schema(map[string]interface{}{
			"framing": framing,
			"target":  storymakerTyped("string"),
		}),
		"actors": storymakerArray(schema(map[string]interface{}{
			"cast":       storymakerTyped("string"),
			"at":         storymakerTyped("string"),
			"pose":       pose,
			"facing":     facing,
			"expression": expression,
			"scale":      storymakerTyped("number"),
		})),
		"props": storymakerArray(schema(map[string]interface{}{
			"id":    storymakerTyped("string"),
			"item":  storymakerTyped("string"),
			"at":    storymakerTyped("string"),
			"layer": layer,
			"scale": storymakerTyped("number"),
		})),
		"beats": storymakerArray(storymakerBeatSchema(compact, names)),
	}
}

func storymakerBeatSchema(compact bool, names StorymakerNames) map[string]interface{} {
	gesture, expression, ease := storymakerNames(names.Gestures), storymakerNames(names.Expressions), storymakerEnum("linear", "ease-in", "ease-out", "ease-in-out", "back-out", "bounce-out")
	if compact {
		// The names travel in the phase packet and the validator lists the closest ones; the compact schema keeps its 900 tokens.
		gesture, expression, ease = storymakerTyped("string"), storymakerTyped("string"), storymakerTyped("string")
	}
	op, with := storymakerEnum("zoom", "pan", "focus", "shake", "wide", "medium", "close"), storymakerEnum("prev")
	cuePhrase := map[string]interface{}{"type": "string", "maxLength": 60}
	chartData := map[string]interface{}{
		"labels": storymakerArray(storymakerTyped("string")),
		"values": storymakerArray(storymakerTyped("number")),
		"unit":   storymakerTyped("string"),
	}
	node := map[string]interface{}{
		"id":         storymakerTyped("string"),
		"label":      storymakerTyped("string"),
		"icon":       storymakerTyped("string"),
		"cue_phrase": map[string]interface{}{"type": "string", "maxLength": 60},
	}
	diagramFields := map[string]interface{}{"layout": storymakerEnum("flow", "cycle", "hub", "stack", "compare")}
	var nodeRequired, diagramRequired []string
	if compact {
		op, with = storymakerTyped("string"), storymakerTyped("string")
	} else {
		cuePhrase["description"] = "narration words to cue on"
		chartData["title"] = storymakerTyped("string")
		node["points"] = storymakerArray(storymakerTyped("string"))
		diagramFields["flow"] = storymakerTyped("boolean")
		nodeRequired, diagramRequired = []string{"id", "label"}, []string{"layout", "nodes"}
	}
	diagramFields["nodes"] = storymakerArray(schema(node, nodeRequired...))
	diagram := schema(diagramFields, diagramRequired...)
	properties := map[string]interface{}{
		"do":         storymakerEnum("enter", "exit", "walk", "move", "pose", "gesture", "emote", "look", "say", "show", "hide", "highlight", "camera", "sfx", "wait"),
		"who":        storymakerTyped("string"),
		"target":     storymakerTyped("string"),
		"from":       storymakerTyped("string"),
		"to":         storymakerTyped("string"),
		"at":         storymakerTyped("string"),
		"pose":       storymakerNames(names.Poses),
		"gesture":    gesture,
		"expression": expression,
		"text":       storymakerTyped("string"),
		"style":      storymakerTyped("string"),
		"item":       storymakerTyped("string"),
		"icon":       storymakerTyped("string"),
		"chart":      storymakerEnum("bar", "line", "pie", "counter"),
		"data":       schema(chartData),
		"diagram":    diagram,
		"entry":      storymakerEnum("pop", "fade", "slide", "none", "draw"),
		"op":         op,
		"amount":     storymakerTyped("number"),
		"seconds":    storymakerTyped("number"),
		"with":       with,
		"cue":        storymakerTyped("integer"),
		"cue_phrase": cuePhrase,
	}
	properties["count"] = storymakerTyped("integer")
	properties["id"] = storymakerTyped("string")
	properties["sound"] = storymakerTyped("string")
	properties["delay"] = storymakerTyped("number")
	properties["duration"] = storymakerTyped("number")
	properties["ease"] = ease
	properties["scale"] = storymakerTyped("number")
	return schema(properties, "do")
}

func storymakerTyped(typ string) map[string]interface{} {
	return map[string]interface{}{"type": typ}
}

func storymakerEnum(values ...string) map[string]interface{} {
	return map[string]interface{}{"type": "string", "enum": slices.Clone(values)}
}

func storymakerNames(names []string) map[string]interface{} {
	if len(names) == 0 {
		return storymakerTyped("string")
	}
	return storymakerEnum(names...)
}

func storymakerArray(items map[string]interface{}) map[string]interface{} {
	return map[string]interface{}{"type": "array", "items": items}
}
