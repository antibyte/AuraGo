package robinson

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

// ErrInvalidCall marks tool arguments that cannot be decoded. The dispatcher answers such a call
// with the error code "bad_args".
var ErrInvalidCall = errors.New("robinson: invalid tool call")

// ToolNames lists the tools of the agent in the order of the tool list.
var ToolNames = []string{
	ToolLook, ToolWalkTo, ToolPickUp, ToolDrop, ToolCarryTo, ToolUse, ToolThrow, ToolStack,
	ToolDig, ToolForage, ToolLightFire, ToolExtinguish, ToolCraft, ToolEat, ToolDrink, ToolRest, ToolWait,
}

// KnownTool reports whether the name is one of the agent's tools.
func KnownTool(name string) bool {
	for _, n := range ToolNames {
		if n == name {
			return true
		}
	}
	return false
}

// ParseCall decodes the arguments of a tool call. An empty argument string is an empty argument
// set; unknown fields are ignored. Whether the arguments fit the tool is decided by the dispatcher.
func ParseCall(name string, raw []byte) (Call, error) {
	call := Call{Tool: strings.TrimSpace(name)}
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		return call, nil
	}
	var args Args
	if err := json.Unmarshal([]byte(trimmed), &args); err != nil {
		return call, fmt.Errorf("%w: arguments are not an object of the expected types", ErrInvalidCall)
	}
	call.Args = args
	return call, nil
}

// ToolSchema describes one tool for the model.
type ToolSchema struct {
	Name        string
	Description string
	Parameters  map[string]any
}

// ToolInfo is the short form of a tool for the user interface.
type ToolInfo struct {
	Name   string   `json:"name"`
	Params []string `json:"params"`
}

func intProp(description string, min, max int) map[string]any {
	p := map[string]any{"type": "integer", "description": description}
	if min != 0 {
		p["minimum"] = min
	}
	if max != 0 {
		p["maximum"] = max
	}
	return p
}

func objectSchema(props map[string]any, required ...string) map[string]any {
	s := map[string]any{"type": "object", "properties": props, "additionalProperties": false}
	if len(required) > 0 {
		s["required"] = required
	}
	return s
}

func pointProps() map[string]any {
	return map[string]any{
		"x": intProp("column on the map, 0 to 39", 0, Width-1),
		"y": intProp("row on the map, 0 to 27", 0, Height-1),
	}
}

func withPoint(extra map[string]any) map[string]any {
	props := pointProps()
	for k, v := range extra {
		props[k] = v
	}
	return props
}

// ToolSchemas returns the tools of the agent as function schemas.
func ToolSchemas() []ToolSchema {
	idProp := func(text string) map[string]any {
		return map[string]any{"type": "integer", "description": text, "minimum": 0}
	}
	return []ToolSchema{
		{
			Name:        ToolLook,
			Description: "Look around: lists the objects, places and terrain within the radius. Takes 2 minutes.",
			Parameters: objectSchema(map[string]any{
				"radius": intProp(fmt.Sprintf("how far to look, %d to %d tiles; default %d", LookMinRadius, LookMaxRadius, sightRadius), LookMinRadius, LookMaxRadius),
			}),
		},
		{
			Name:        ToolWalkTo,
			Description: "Walk to a tile along the safest, cheapest path. Deep water and cliffs cannot be entered. Shallow water speed varies with the tide; rope speeds mountain/rock climbing; storms and exhaustion slow movement.",
			Parameters:  objectSchema(pointProps(), "x", "y"),
		},
		{
			Name:        ToolPickUp,
			Description: fmt.Sprintf("Pick up an object within reach (your tile or a neighbour). You can carry at most %d objects, one more with a basket in your hand. A crab must be stunned first. Takes 1 minute.", MaxCarried),
			Parameters: objectSchema(map[string]any{
				"object_id": idProp("id of the object"),
			}, "object_id"),
		},
		{
			Name:        ToolDrop,
			Description: "Put down an object you carry on your tile. Takes 1 minute.",
			Parameters: objectSchema(map[string]any{
				"object_id": idProp("id of the carried object"),
			}, "object_id"),
		},
		{
			Name:        ToolCarryTo,
			Description: "Walk to an object, pick it up and carry it to a tile. Takes the walking time plus one minute for picking up and one for putting down.",
			Parameters: objectSchema(withPoint(map[string]any{
				"object_id": idProp("id of the object"),
			}), "object_id", "x", "y"),
		},
		{
			Name: ToolUse,
			Description: "Use one thing on another, 5 minutes. Includes: lighter (0) on wood pile or torch; lit torch on wood pile/campfire; " +
				"wood/plank/frond on campfire to refuel, or on damaged shelter/hut to repair; rope on shelter to reinforce; " +
				"coconut with stone/hammer/axe/shell/rock to open; sticks with fronds for shelter; poultice or bandage on yourself; " +
				"axe on palm/driftwood/plank/crab; hammer on rock/mountain (no target) or damaged shelter; shell near water to fill; " +
				"cloth (no target) to dry off; mushroom/root/berries on burning campfire to roast.",
			Parameters: objectSchema(map[string]any{
				"object_id": idProp("id of the object, or 0 for the lighter"),
				"target_id": idProp("id of the other object or structure; optional for coconut, axe, hammer, shell, cloth or roasting"),
			}, "object_id"),
		},
		{
			Name:        ToolThrow,
			Description: fmt.Sprintf("Throw an object you carry to a tile up to %d tiles away, 2 minutes. A palm that is hit drops a coconut, a crab is stunned, deep water swallows the object.", ThrowRange),
			Parameters: objectSchema(withPoint(map[string]any{
				"object_id": idProp("id of the carried object"),
			}), "object_id", "x", "y"),
		},
		{
			Name:        ToolStack,
			Description: "Put an object on top of another one within reach, 3 minutes. Any thing can be piled on any other: a stone on a frond, a frond on a stone, a tool on a plank. Three sticks or driftwood become a wood pile, three stones become a cairn; a pile of mixed things stays a pile.",
			Parameters: objectSchema(map[string]any{
				"object_id": idProp("id of the object to put on top"),
				"target_id": idProp("id of the object it is stacked on"),
			}, "object_id", "target_id"),
		},
		{
			Name:        ToolDig,
			Description: fmt.Sprintf("Dig with the shovel on your tile or a neighbouring tile of sand, grass, jungle or rock, %d minutes and %d energy. You may find a root, fresh water, or nothing. Dug holes act as firebreaks and collect rainwater.", DigMinutes, DigEnergyCost),
			Parameters:  objectSchema(pointProps(), "x", "y"),
		},
		{
			Name:        ToolForage,
			Description: fmt.Sprintf("Search your tile or a neighbouring tile for biome resources (berries, mushrooms, roots, sticks, fronds, vines, shells, driftwood, fish or crabs; 12h cooldown per tile), %d minutes and %d energy. On a mountain it also surveys far around.", ForageMinutes, ForageEnergyCost),
			Parameters:  objectSchema(pointProps()),
		},
		{
			Name:        ToolLightFire,
			Description: fmt.Sprintf("Light a wood pile within reach with the lighter. The campfire burns for %d hours and warms you by %.0f degrees; in the midday sun it can make you overheat. Takes %d minutes.", FireBurnMinutes/60, fireWarmth, LightFireMinutes),
			Parameters: objectSchema(map[string]any{
				"target_id": idProp("id of the wood pile"),
			}, "target_id"),
		},
		{
			Name:        ToolExtinguish,
			Description: fmt.Sprintf("Beat out the fire on a tile within reach (your tile or a neighbour). Takes %d minutes, %d with a palm frond in your hand or within reach.", ExtinguishMinutes, ExtinguishFrondMinutes),
			Parameters:  objectSchema(pointProps(), "x", "y"),
		},
		{
			Name: ToolCraft,
			Description: "Combine objects you carry or that lie within reach into one new thing. Recipes: " +
				"torch = stick + palm_frond + vine (10 minutes); poultice = palm_frond + vine (10); basket = vine + 2 palm_frond (15); " +
				"rain_catcher = 3 palm_frond + 2 stick (20, a structure that collects rain); " +
				"bandage = cloth (10, it heals 10); " +
				"hut = 3 plank + 2 nails + rope (30, a wooden shelter, with a hammer in your hand); " +
				"fish_cooked = fish and crab_cooked = a stunned crab, both at a burning campfire within reach (5).",
			Parameters: objectSchema(map[string]any{
				"object_ids": map[string]any{
					"type":        "array",
					"items":       map[string]any{"type": "integer", "minimum": 0},
					"description": fmt.Sprintf("ids of the objects to combine, at most %d", MaxCraftObjects),
				},
			}, "object_ids"),
		},
		{
			Name:        ToolEat,
			Description: "Eat an object you carry or that lies within reach: an open coconut, a crab, a fish, berries, a mushroom or a root. Food can be poisonous and raw fish and crab can make you sick; you learn it after eating. Takes 5 minutes.",
			Parameters: objectSchema(map[string]any{
				"object_id": idProp("id of the food"),
			}, "object_id"),
		},
		{
			Name:        ToolDrink,
			Description: fmt.Sprintf("Drink at the spring, from a full rain catcher (%d thirst), a rainwater hole (%d thirst), a filled shell (%d thirst), an open coconut, or rum from the wreck (with object_id). Takes 5 minutes.", RainCatcherThirst, DugWaterThirst, ShellWaterThirst),
			Parameters: objectSchema(map[string]any{
				"object_id": idProp("id of the bottle of rum or filled shell; optional"),
			}),
		},
		{
			Name:        ToolRest,
			Description: fmt.Sprintf("Sleep for %d to %d minutes. Energy returns, more in a shelter; hunger and thirst keep falling.", RestMinMinutes, RestMaxMinutes),
			Parameters: objectSchema(map[string]any{
				"minutes": intProp("how long to sleep", RestMinMinutes, RestMaxMinutes),
			}, "minutes"),
		},
		{
			Name:        ToolWait,
			Description: fmt.Sprintf("Wait for %d to %d minutes without doing anything.", WaitMinMinutes, WaitMaxMinutes),
			Parameters: objectSchema(map[string]any{
				"minutes": intProp("how long to wait", WaitMinMinutes, WaitMaxMinutes),
			}, "minutes"),
		},
	}
}

// ToolList returns the tools with their parameter names for the user interface.
func ToolList() []ToolInfo {
	schemas := ToolSchemas()
	out := make([]ToolInfo, 0, len(schemas))
	for _, s := range schemas {
		info := ToolInfo{Name: s.Name, Params: []string{}}
		if props, ok := s.Parameters["properties"].(map[string]any); ok {
			for _, name := range []string{"x", "y", "object_id", "target_id", "object_ids", "radius", "minutes"} {
				if _, ok := props[name]; ok {
					info.Params = append(info.Params, name)
				}
			}
		}
		out = append(out, info)
	}
	return out
}
