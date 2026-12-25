package ui

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/beyond"
	"aurago/internal/beyond/robinson"
	"aurago/internal/beyond/stuhkreis"
	"aurago/internal/voice"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/proto"
)

// The browser contract of Beyond: the real desktop shell, the real modules, the real sprite atlas and the German
// text table, with a fixture behind /api/desktop/beyond/ that answers with the documents of the server. The island
// and every action of the fixture's castaway come from the real dispatcher; only the model is missing.

const (
	beyondBrowserSeedA uint64 = 20261206
	beyondBrowserSeedB uint64 = 20261207
	beyondBrowserSeedC uint64 = 20261208
	beyondBrowserSeedD uint64 = 20261209

	beyondBrowserCallsLeft   = 42
	beyondBrowserMaxTurns    = 12
	beyondBrowserMaxSteps    = 40
	beyondBrowserMaxDays     = 3
	beyondBrowserModel       = "fixture-model"
	beyondBrowserProvider    = "openai"
	beyondBrowserChosenModel = "gpt-fixture"
	beyondBrowserPersona     = "thinker"

	beyondBrowserCastBody  = 4 << 10
	beyondBrowserStartBody = 8 << 10
	beyondBrowserModelBody = 4 << 10
)

// The steps a Robinson run may take and the steps one refill adds to them.
const (
	beyondBrowserStepBudget     = 2000
	beyondBrowserMaxRefillSteps = 5000
)

// The contributions of the fixture's discussion: one line each, so that the client's plain() leaves them as they are.
var beyondBrowserTurnTexts = []string{
	"Ich habe heute den ganzen Tag darüber nachgedacht, warum wir uns eigentlich jeden Morgen vornehmen, vernünftig zu sein, und dann doch wieder mitten im Chaos landen. Vielleicht ist das gar kein Fehler, sondern die einzige Art, wie ein Mensch mit einer Welt umgeht, die sich nicht an unsere Pläne hält. Wer das nicht aushält, wird bitter oder langweilig, und beides will ich nicht sein.",
	"Vernünftig sein ist leicht, wenn nichts auf dem Spiel steht. Sobald es um etwas geht, das wir wirklich wollen, sind wir alle wieder kleine Kinder, die mit dem Löffel gegen den Topf schlagen.",
	"Dann lasst uns doch einfach den Topf behalten und den Löffel wegwerfen. Ohne Widerstand kein Rhythmus, ohne Rhythmus keine Musik, und ohne Musik ist diese Runde hier nur ein Haufen Stühle.",
	"Mir gefällt der Gedanke, den Tag mit einer kleinen Überraschung zu beginnen.",
}

var beyondBrowserTurnMoods = []string{"amused", "skeptical", "excited", "warm"}

const beyondBrowserSummary = "Wir sind uns einig, dass Überraschungen zum Alltag gehören. Wie viel Planung dabei hilft, beurteilen wir verschieden."

// The inner voice of the fixture's castaway, one sentence per tool.
var beyondBrowserThoughts = map[string]string{
	robinson.ToolLook:       "Ich schaue mich erst einmal um.",
	robinson.ToolWalkTo:     "Ich gehe zu dem, was am nächsten liegt.",
	robinson.ToolPickUp:     "Ich hebe es auf.",
	robinson.ToolThrow:      "Ich werfe es ein Stück weiter.",
	robinson.ToolDrop:       "Ich lege es wieder ab.",
	robinson.ToolDig:        "Ich grabe mit der Schaufel.",
	robinson.ToolWait:       "Ich warte kurz.",
	robinson.ToolRest:       "Ich ruhe mich aus.",
	robinson.ToolExtinguish: "Ich schlage das Feuer aus.",
	robinson.ToolLightFire:  "Ich mache ein Feuer.",
}

const beyondBrowserDrownThought = "Ich versuche, ins tiefe Wasser zu laufen."
const beyondBrowserGroundThought = "Ich suche festen Boden für die Schaufel."
const beyondBrowserFireThought = "Neben mir brennt die Insel."
const beyondBrowserCraftThought = "Aus Stock, Wedel und Liane mache ich eine Fackel."

// ---- small helpers ------------------------------------------------------------

func beyondBrowserInt(v int) *int { return &v }

// beyondBrowserJSON marshals without HTML escaping: the result is compared with what JSON.stringify produces.
func beyondBrowserJSON(t *testing.T, v any) string {
	t.Helper()
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		t.Fatalf("marshal %v: %v", v, err)
	}
	return strings.TrimRight(buf.String(), "\n")
}

func beyondBrowserJSString(s string) string {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(s); err != nil {
		return `""`
	}
	return strings.TrimRight(buf.String(), "\n")
}

func beyondBrowserFill(text string, vars map[string]string) string {
	for name, value := range vars {
		text = strings.ReplaceAll(text, "{{"+name+"}}", value)
		text = strings.ReplaceAll(text, "{"+name+"}", value)
	}
	return text
}

// beyondBrowserClock renders the island time the way the HUD does.
func beyondBrowserClock(c robinson.Clock) string {
	m := ((c.Minutes % 1440) + 1440) % 1440
	return fmt.Sprintf("%02d:%02d", m/60, m%60)
}

func beyondBrowserVital(v float64) string {
	n := int(math.Round(v))
	if n < 0 {
		n = 0
	}
	if n > 100 {
		n = 100
	}
	return strconv.Itoa(n)
}

func beyondBrowserIsNight(c robinson.Clock) bool {
	m := ((c.Minutes % 1440) + 1440) % 1440
	return m >= 20*60 || m < 6*60
}

// beyondBrowserMap turns a state into the language-neutral map a client starts from.
func beyondBrowserMap(v any) map[string]any {
	data, err := json.Marshal(v)
	if err != nil {
		return map[string]any{}
	}
	var m map[string]any
	if json.Unmarshal(data, &m) != nil {
		return map[string]any{}
	}
	return m
}

// beyondBrowserLocale maps a locale of a request to a supported code; anything else is English.
func beyondBrowserLocale(raw string) string {
	code := strings.ToLower(strings.TrimSpace(raw))
	if len(code) > 2 {
		code = code[:2]
	}
	for _, l := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		if l == code {
			return l
		}
	}
	return "en"
}

// ---- the documents of the server ------------------------------------------------

type beyondBrowserLimits struct {
	MaxCallsPerDay  int `json:"max_calls_per_day"`
	MaxParallelRuns int `json:"max_parallel_runs"`
	MaxTurns        int `json:"max_turns"`
	TurnDelayMs     int `json:"turn_delay_ms"`
	MaxSteps        int `json:"max_steps"`
	MaxDays         int `json:"max_days"`
}

type beyondBrowserTopic struct {
	ID       string `json:"id"`
	Level    int    `json:"level"`
	Category string `json:"category"`
	Text     string `json:"text"`
}

type beyondBrowserMeta struct {
	Available bool                 `json:"available"`
	Reason    string               `json:"reason"`
	Model     string               `json:"model"`
	Fallback  bool                 `json:"fallback"`
	CallsLeft int                  `json:"calls_left"`
	Admin     bool                 `json:"admin"`
	Readonly  bool                 `json:"readonly"`
	ReadAloud bool                 `json:"read_aloud"`
	Limits    beyondBrowserLimits  `json:"limits"`
	Personas  []beyond.Persona     `json:"personas"`
	Topics    []beyondBrowserTopic `json:"topics"`
	Tools     []robinson.ToolInfo  `json:"tools"`
}

type beyondBrowserChoice struct {
	Provider string `json:"provider"`
	Model    string `json:"model"`
}

type beyondBrowserModelProvider struct {
	ID     string   `json:"id"`
	Name   string   `json:"name"`
	Model  string   `json:"model"`
	Models []string `json:"models"`
}

type beyondBrowserModels struct {
	Choice    beyondBrowserChoice          `json:"choice"`
	Default   beyondBrowserChoice          `json:"default"`
	Fallback  bool                         `json:"fallback"`
	Providers []beyondBrowserModelProvider `json:"providers"`
}

type beyondBrowserStuhkreisState struct {
	Cast   stuhkreis.Cast     `json:"cast"`
	Topic  beyondBrowserTopic `json:"topic"`
	Locale string             `json:"locale"`
	Turns  []stuhkreis.Turn   `json:"turns"`
}

type beyondBrowserRobinsonState struct {
	World   robinson.Snapshot `json:"world"`
	Persona beyond.Persona    `json:"persona"`
	Seed    uint64            `json:"seed"`
}

type beyondBrowserRunAnswer struct {
	PauseRemainingMS int64          `json:"pause_remaining_ms,omitempty"`
	ID               string         `json:"id"`
	Kind             beyond.Kind    `json:"kind"`
	Status           beyond.Status  `json:"status"`
	Reason           string         `json:"reason"`
	Seq              int64          `json:"seq"`
	Resync           bool           `json:"resync"`
	Events           []beyond.Event `json:"events"`
	Snapshot         map[string]any `json:"snapshot,omitempty"`
}

// ---- the run of the fixture ----------------------------------------------------

type beyondBrowserStep struct {
	events   []beyond.Event
	snapshot map[string]any
}

type beyondBrowserRun struct {
	id       string
	kind     beyond.Kind
	status   beyond.Status
	reason   string
	seq      int64
	events   []beyond.Event
	steps    []beyondBrowserStep
	released int
	snapshot map[string]any
	stop     bool
	budget   int
}

func beyondBrowserTerminal(status beyond.Status) bool {
	return status == beyond.StatusFinished || status == beyond.StatusFailed || status == beyond.StatusStopped
}

// beyondBrowserStepInfo is the island as it is after one step of the script.
type beyondBrowserStepInfo struct {
	Tool    string
	OK      bool
	Error   string
	Hand    []string
	Clock   robinson.Clock
	Vitals  robinson.Vitals
	Weather robinson.Weather
	Temp    float64
	Felt    int
	Status  []robinson.Status
}

// beyondBrowserScript is one island with the calls its castaway makes, all applied through the real dispatcher.
type beyondBrowserScript struct {
	seed    uint64
	persona beyond.Persona
	world   *robinson.World
	initial map[string]any
	steps   []beyondBrowserStep
	info    []beyondBrowserStepInfo
	// fireTile is the tile that burns and fireStep the position in steps of the call that lets it burn;
	// the next step beats the fire out.
	fireTile robinson.Point
	fireStep int
}

// beyondBrowserHash3 is the hash of the client (ui/js/desktop/apps/beyond/core.js): the sharks and
// the decoration of the map stand on it.
func beyondBrowserHash3(a, b, c int) float64 {
	h := uint32(a)*374761393 + uint32(b)*668265263 + uint32(c)*2147483647
	h = (h ^ (h >> 13)) * 1274126177
	h = h ^ (h >> 16)
	return float64(h) / 4294967296
}

// beyondBrowserSharkTile returns a tile of the water of the sharks that carries nothing else, so
// that the pointer over it finds the shark and not one of the things of the wreck.
func beyondBrowserSharkTile(script *beyondBrowserScript) (int, int, bool) {
	wreck := robinson.Point{}
	for _, s := range script.world.Structures {
		if s.Kind == robinson.StructureWreck {
			wreck = robinson.Point{X: s.X, Y: s.Y}
		}
	}
	for dy := -3; dy <= 3; dy++ {
		for dx := -3; dx <= 3; dx++ {
			x, y := wreck.X+dx, wreck.Y+dy
			if script.world.At(x, y) != robinson.ShallowWater {
				continue
			}
			orthLand := 0
			for _, d := range [][2]int{{1, 0}, {-1, 0}, {0, 1}, {0, -1}} {
				if script.world.At(x+d[0], y+d[1]) > robinson.ShallowWater {
					orthLand++
				}
			}
			if orthLand >= 2 {
				continue
			}
			if beyondBrowserHash3(int(script.seed), x, y) > 0.6 {
				continue
			}
			busy := false
			for _, o := range script.world.Objects {
				if !o.Removed && o.X == x && o.Y == y {
					busy = true
				}
			}
			if busy {
				continue
			}
			return x, y, true
		}
	}
	return 0, 0, false
}

// stateAt returns the island as it is after the given number of released steps.
func (s *beyondBrowserScript) stateAt(released int) beyondBrowserStepInfo {
	if released < 1 {
		released = 1
	}
	if released > len(s.info) {
		released = len(s.info)
	}
	return s.info[released-1]
}

// stepIndex returns the position in info of the first call with the tool and the outcome.
func (s *beyondBrowserScript) stepIndex(tool string, ok bool) int {
	for i, info := range s.info {
		if i == 0 || info.Tool != tool || info.OK != ok {
			continue
		}
		return i
	}
	return -1
}

func (s *beyondBrowserScript) after(tool string, ok bool) beyondBrowserStepInfo {
	if i := s.stepIndex(tool, ok); i > 0 {
		return s.info[i]
	}
	return s.info[0]
}

// actionArgs returns the arguments of the call of the named tool in the script: the place it digs at
// and the place it beats out the fire.
func (s *beyondBrowserScript) actionArgs(tool string) (robinson.Args, bool) {
	for _, step := range s.steps {
		for _, ev := range step.events {
			if ev.Type != "action" {
				continue
			}
			data := ev.Data
			if data["tool"] != tool {
				continue
			}
			args, ok := data["args"].(robinson.Args)
			if !ok {
				continue
			}
			return args, true
		}
	}
	return robinson.Args{}, false
}

func (s *beyondBrowserScript) summary() string {
	parts := make([]string, 0, len(s.info))
	for i, info := range s.info {
		if i == 0 {
			continue
		}
		state := "ok"
		if !info.OK {
			state = info.Error
		}
		parts = append(parts, info.Tool+":"+state)
	}
	return strings.Join(parts, " ")
}

func beyondBrowserStateOf(w *robinson.World, tool string, ok bool, code string) beyondBrowserStepInfo {
	hand := []string{}
	for _, id := range w.Agent.Hand {
		if o, found := w.ObjectByID(id); found {
			hand = append(hand, o.Type)
		}
	}
	return beyondBrowserStepInfo{
		Tool: tool, OK: ok, Error: code, Hand: hand, Clock: w.Clock, Vitals: w.Agent.Vitals,
		Weather: w.Weather(), Temp: w.Agent.Temp, Felt: w.Agent.Felt, Status: w.Agent.Status,
	}
}

// beyondBrowserTemp renders a temperature the way the HUD rounds it.
func beyondBrowserTemp(celsius float64) string {
	return strconv.Itoa(int(math.Floor(celsius + 0.5)))
}

// weatherChip renders the weather chip of the HUD.
func (f *beyondBrowserFixtures) weatherChip(t *testing.T, weather robinson.Weather) string {
	text := f.word(t, "desktop.beyond_weather_"+weather.Kind)
	if weather.Wind > 0 {
		text += " · " + beyondBrowserFill(f.word(t, "desktop.beyond_robinson_wind"), map[string]string{"wind": strconv.Itoa(weather.Wind)})
	}
	return text
}

// tempChip renders the temperature chip of the HUD and the level it carries.
func (f *beyondBrowserFixtures) tempChip(t *testing.T, celsius float64, felt int) (string, string) {
	level := strconv.Itoa(felt)
	if felt > 0 {
		level = "+" + level
	}
	text := beyondBrowserFill(f.word(t, "desktop.beyond_robinson_temp"), map[string]string{"temp": beyondBrowserTemp(celsius)})
	if felt != 0 {
		key := "desktop.beyond_robinson_heat"
		if felt < 0 {
			key = "desktop.beyond_robinson_cold"
		}
		text += " · " + beyondBrowserFill(f.word(t, key), map[string]string{"level": strconv.Itoa(beyondBrowserAbs(felt))})
	}
	return text, level
}

func beyondBrowserAbs(v int) int {
	if v < 0 {
		return -v
	}
	return v
}

func beyondBrowserHasOnTop(w *robinson.World, id int) bool {
	for _, o := range w.Objects {
		if !o.Removed && o.Stack == id {
			return true
		}
	}
	return false
}

// beyondBrowserNearestObject returns the thing the castaway can reach with the fewest steps.
func beyondBrowserNearestObject(w *robinson.World) *robinson.Object {
	var best *robinson.Object
	bestLen := 0
	from := robinson.Point{X: w.Agent.X, Y: w.Agent.Y}
	for _, o := range w.Objects {
		if o.Removed || o.Carried || o.Stack != 0 || o.Type == robinson.TypeCrab || beyondBrowserHasOnTop(w, o.ID) {
			continue
		}
		path, _, ok := w.Path(from, robinson.Point{X: o.X, Y: o.Y})
		if !ok || len(path) == 0 {
			continue
		}
		if best == nil || len(path) < bestLen {
			best, bestLen = o, len(path)
		}
	}
	return best
}

func beyondBrowserThrowTarget(w *robinson.World) (robinson.Point, bool) {
	offsets := []robinson.Point{
		{X: 3, Y: 0}, {X: -3, Y: 0}, {X: 0, Y: 3}, {X: 0, Y: -3},
		{X: 2, Y: 2}, {X: -2, Y: 2}, {X: 2, Y: -2}, {X: -2, Y: -2},
		{X: 4, Y: 0}, {X: -4, Y: 0}, {X: 0, Y: 4}, {X: 0, Y: -4},
	}
	for _, d := range offsets {
		if d.X*d.X+d.Y*d.Y > robinson.ThrowRange*robinson.ThrowRange {
			continue
		}
		p := robinson.Point{X: w.Agent.X + d.X, Y: w.Agent.Y + d.Y}
		if !w.InBounds(p.X, p.Y) || !w.At(p.X, p.Y).Passable() {
			continue
		}
		return p, true
	}
	return robinson.Point{}, false
}

func beyondBrowserDigTarget(w *robinson.World) (robinson.Point, bool) {
	diggable := func(x, y int) bool {
		if !w.InBounds(x, y) {
			return false
		}
		switch w.At(x, y) {
		case robinson.Sand, robinson.Grass, robinson.Jungle, robinson.Rock:
			return true
		}
		return false
	}
	if diggable(w.Agent.X, w.Agent.Y) {
		return robinson.Point{X: w.Agent.X, Y: w.Agent.Y}, true
	}
	for dy := -1; dy <= 1; dy++ {
		for dx := -1; dx <= 1; dx++ {
			if diggable(w.Agent.X+dx, w.Agent.Y+dy) {
				return robinson.Point{X: w.Agent.X + dx, Y: w.Agent.Y + dy}, true
			}
		}
	}
	return robinson.Point{}, false
}

// beyondBrowserNearestDiggable returns the diggable tile the castaway can reach with the fewest steps.
func beyondBrowserNearestDiggable(w *robinson.World) (robinson.Point, bool) {
	from := robinson.Point{X: w.Agent.X, Y: w.Agent.Y}
	best := robinson.Point{}
	bestLen := 0
	found := false
	for y := 0; y < robinson.Height; y++ {
		for x := 0; x < robinson.Width; x++ {
			switch w.At(x, y) {
			case robinson.Sand, robinson.Grass, robinson.Jungle, robinson.Rock:
			default:
				continue
			}
			path, _, ok := w.Path(from, robinson.Point{X: x, Y: y})
			if !ok || len(path) == 0 {
				continue
			}
			if !found || len(path) < bestLen {
				best, bestLen, found = robinson.Point{X: x, Y: y}, len(path), true
			}
		}
	}
	return best, found
}

func beyondBrowserWaterTile(w *robinson.World) (robinson.Point, bool) {
	for y := 0; y < robinson.Height; y++ {
		for x := 0; x < robinson.Width; x++ {
			if w.At(x, y) == robinson.DeepWater {
				return robinson.Point{X: x, Y: y}, true
			}
		}
	}
	return robinson.Point{}, false
}

// beyondBrowserFlammableTile returns a tile within reach that burns. The figure of the castaway is 1.7 tiles high and
// stands in front of its own tile and of the one north of it, so the pointer would hit him instead of the fire there;
// the tiles beside, behind and diagonal to him come first and his own tile last.
func beyondBrowserFlammableTile(w *robinson.World) (robinson.Point, bool) {
	burns := func(x, y int) bool {
		if !w.InBounds(x, y) {
			return false
		}
		switch w.At(x, y) {
		case robinson.Sand, robinson.Grass, robinson.Jungle:
			return true
		}
		return false
	}
	for _, d := range []robinson.Point{
		{X: 1, Y: 0}, {X: -1, Y: 0}, {X: 0, Y: 1},
		{X: 1, Y: -1}, {X: -1, Y: -1}, {X: 1, Y: 1}, {X: -1, Y: 1},
		{X: 0, Y: -1}, {X: 0, Y: 0},
	} {
		p := robinson.Point{X: w.Agent.X + d.X, Y: w.Agent.Y + d.Y}
		if burns(p.X, p.Y) {
			return p, true
		}
	}
	return robinson.Point{}, false
}

// beyondBrowserRobinsonScript builds the island of a seed and plays the castaway's calls on it.
func beyondBrowserRobinsonScript(t *testing.T, seed uint64, persona beyond.Persona) *beyondBrowserScript {
	t.Helper()
	world, err := robinson.Generate(seed)
	if err != nil {
		t.Fatalf("robinson.Generate(%d): %v", seed, err)
	}
	// The second island opens on a working coastal camp, away from the agent's starting tile.
	if seed == beyondBrowserSeedB {
		world.Structures = append(world.Structures,
			&robinson.Structure{ID: 900, Kind: robinson.StructureGarden, X: 8, Y: 12, Goal: 720, Progress: 360},
			&robinson.Structure{ID: 901, Kind: robinson.StructureStill, X: 6, Y: 11, Goal: 240, Progress: 180},
			&robinson.Structure{ID: 902, Kind: robinson.StructureFishTrap, X: 3, Y: 12, Goal: 240, Progress: 240},
			&robinson.Structure{ID: 903, Kind: robinson.StructureHammock, X: 6, Y: 14},
		)
	}
	s := &beyondBrowserScript{seed: world.Seed, persona: persona, world: world}
	steps := 0
	state := func() map[string]any {
		m := beyondBrowserMap(beyondBrowserRobinsonState{World: world.Snapshot(), Persona: persona, Seed: world.Seed})
		// The steps of the run travel with the island: how many it has taken and how many it may take.
		m["steps"] = steps
		m["budget"] = beyondBrowserStepBudget
		return m
	}
	s.initial = state()
	s.steps = append(s.steps, beyondBrowserStep{
		events:   []beyond.Event{{Type: "snapshot", Data: map[string]any{"seed": world.Seed}}},
		snapshot: s.initial,
	})
	s.info = append(s.info, beyondBrowserStateOf(world, "", true, ""))

	apply := func(thought string, call robinson.Call, ignored int) robinson.Result {
		// What the call acts on, read before the world changes it: the diary names the action of the
		// agent in plain text and needs to know what it took, used or stacked.
		subject, target := world.ActionTypes(call.Args)
		res := robinson.Dispatch(world, call)
		entry := robinson.NewEntry(world, call, res)
		steps++
		data := map[string]any{
			"step": entry.Step, "tool": entry.Tool, "args": entry.Args, "ok": res.OK, "error": res.Error,
			"minutes": res.Minutes, "facts": res.Facts, "fx": res.FX, "world": res.World, "ignored": ignored,
			"subject": subject, "target": target,
			"steps": steps, "budget": beyondBrowserStepBudget,
		}
		s.steps = append(s.steps, beyondBrowserStep{
			events: []beyond.Event{
				{Type: "thought", Data: map[string]any{"step": entry.Step, "text": thought}},
				{Type: "action", Data: data},
			},
			snapshot: state(),
		})
		s.info = append(s.info, beyondBrowserStateOf(world, call.Tool, res.OK, res.Error))
		return res
	}

	apply(beyondBrowserThoughts[robinson.ToolLook], robinson.Call{Tool: robinson.ToolLook, Args: robinson.Args{Radius: beyondBrowserInt(4)}}, 0)
	if obj := beyondBrowserNearestObject(world); obj != nil {
		if obj.X != world.Agent.X || obj.Y != world.Agent.Y {
			apply(beyondBrowserThoughts[robinson.ToolWalkTo], robinson.Call{
				Tool: robinson.ToolWalkTo,
				Args: robinson.Args{X: beyondBrowserInt(obj.X), Y: beyondBrowserInt(obj.Y)},
			}, 0)
		}
		if res := apply(beyondBrowserThoughts[robinson.ToolPickUp], robinson.Call{
			Tool: robinson.ToolPickUp,
			Args: robinson.Args{ObjectID: beyondBrowserInt(obj.ID)},
		}, 0); res.OK {
			if target, ok := beyondBrowserThrowTarget(world); ok {
				apply(beyondBrowserThoughts[robinson.ToolThrow], robinson.Call{
					Tool: robinson.ToolThrow,
					Args: robinson.Args{ObjectID: beyondBrowserInt(obj.ID), X: beyondBrowserInt(target.X), Y: beyondBrowserInt(target.Y)},
				}, 1)
			} else {
				apply(beyondBrowserThoughts[robinson.ToolDrop], robinson.Call{
					Tool: robinson.ToolDrop,
					Args: robinson.Args{ObjectID: beyondBrowserInt(obj.ID)},
				}, 0)
			}
		}
	}
	digTarget, diggable := beyondBrowserDigTarget(world)
	if !diggable {
		// Nothing to dig within reach: walk to the nearest ground that takes the shovel.
		if p, ok := beyondBrowserNearestDiggable(world); ok {
			apply(beyondBrowserGroundThought, robinson.Call{
				Tool: robinson.ToolWalkTo,
				Args: robinson.Args{X: beyondBrowserInt(p.X), Y: beyondBrowserInt(p.Y)},
			}, 0)
			digTarget, diggable = beyondBrowserDigTarget(world)
		}
	}
	if diggable {
		apply(beyondBrowserThoughts[robinson.ToolDig], robinson.Call{
			Tool: robinson.ToolDig,
			Args: robinson.Args{X: beyondBrowserInt(digTarget.X), Y: beyondBrowserInt(digTarget.Y)},
		}, 0)
	}
	// A wildfire: a tile within reach burns, the castaway lets it burn for ten minutes and then beats it out.
	// The fire is put into the island directly, with enough fuel to survive one chunk of rain.
	fire, flammable := beyondBrowserFlammableTile(world)
	if !flammable {
		t.Fatalf("seed %d: no tile within reach burns", seed)
	}
	world.Fires = []robinson.Fire{{X: fire.X, Y: fire.Y, Minutes: 3 * robinson.FireTileMinutes}}
	apply(beyondBrowserFireThought, robinson.Call{Tool: robinson.ToolWait, Args: robinson.Args{Minutes: beyondBrowserInt(10)}}, 0)
	s.fireTile, s.fireStep = fire, len(s.steps)-1
	apply(beyondBrowserThoughts[robinson.ToolExtinguish], robinson.Call{
		Tool: robinson.ToolExtinguish,
		Args: robinson.Args{X: beyondBrowserInt(fire.X), Y: beyondBrowserInt(fire.Y)},
	}, 0)
	// Crafting: three things within reach become a torch, which the castaway carries from then on.
	// The ingredients are put into the island directly, with identifiers far above the ones it hands out.
	nextID := 1000
	for _, o := range world.Objects {
		if o.ID >= nextID {
			nextID = o.ID + 1000
		}
	}
	for _, s := range world.Structures {
		if s.ID >= nextID {
			nextID = s.ID + 1000
		}
	}
	ingredients := make([]int, 0, 3)
	for _, typ := range []string{robinson.TypeStick, robinson.TypePalmFrond, robinson.TypeVine} {
		nextID++
		world.Objects = append(world.Objects, &robinson.Object{ID: nextID, Type: typ, X: world.Agent.X, Y: world.Agent.Y})
		ingredients = append(ingredients, nextID)
	}
	apply(beyondBrowserCraftThought, robinson.Call{
		Tool: robinson.ToolCraft,
		Args: robinson.Args{ObjectIDs: ingredients},
	}, 0)
	// A fire of his own: the wood lies at his feet and the lighter takes it. The fire warms him and
	// stands on his tile, so it burns while he waits and rests.
	nextID++
	pile := &robinson.Structure{ID: nextID, Kind: robinson.StructureWoodPile, X: world.Agent.X, Y: world.Agent.Y}
	world.Structures = append(world.Structures, pile)
	apply(beyondBrowserThoughts[robinson.ToolLightFire], robinson.Call{
		Tool: robinson.ToolLightFire,
		Args: robinson.Args{TargetID: beyondBrowserInt(pile.ID)},
	}, 0)
	apply(beyondBrowserThoughts[robinson.ToolWait], robinson.Call{Tool: robinson.ToolWait, Args: robinson.Args{Minutes: beyondBrowserInt(30)}}, 0)
	if p, ok := beyondBrowserWaterTile(world); ok {
		apply(beyondBrowserDrownThought, robinson.Call{
			Tool: robinson.ToolWalkTo,
			Args: robinson.Args{X: beyondBrowserInt(p.X), Y: beyondBrowserInt(p.Y)},
		}, 0)
	}
	apply(beyondBrowserThoughts[robinson.ToolRest], robinson.Call{Tool: robinson.ToolRest, Args: robinson.Args{Minutes: beyondBrowserInt(60)}}, 0)

	for _, tool := range []struct {
		name string
		ok   bool
	}{{robinson.ToolWalkTo, true}, {robinson.ToolPickUp, true}, {robinson.ToolThrow, true}, {robinson.ToolDig, true}, {robinson.ToolExtinguish, true}, {robinson.ToolCraft, true}, {robinson.ToolLightFire, true}, {robinson.ToolWait, true}, {robinson.ToolRest, true}, {robinson.ToolWalkTo, false}} {
		if s.stepIndex(tool.name, tool.ok) < 0 {
			t.Fatalf("seed %d: the planned calls lack %s (ok=%v): %s", seed, tool.name, tool.ok, s.summary())
		}
	}
	return s
}

// ---- the fixture ---------------------------------------------------------------

type beyondBrowserFixtures struct {
	words map[string]string

	mu        sync.Mutex
	calls     map[string]int
	unknown   []string
	locales   []string
	castCount int
	casts     map[string]stuhkreis.Cast
	lastCast  stuhkreis.Cast
	runs      map[string]*beyondBrowserRun
	runCount  int
	lastRuns  map[beyond.Kind]string
	resyncAt  map[string]int
	polls     map[string]int
	stops     []string
	starts    map[string]map[string]any
	modelPuts []map[string]string
	spoken    []beyond.Event

	// What the test switches between the phases.
	admin       bool
	enabled     bool
	unavailable string
	busyNext    bool
	resyncNext  bool
	// A gated run releases its next step only after the test armed it, so a check does not race the client's clock.
	gated bool
	armed int
	// A held step is not released until the test opens it; the island then stays as it is for a check.
	holdStep    int
	holdOpen    bool
	turns       int
	withSummary bool
	speechWAV   []byte
	seedIndex   int
	modelName   string
	choice      beyondBrowserChoice
	providers   []beyondBrowserModelProvider

	seeds   []uint64
	scripts map[uint64]*beyondBrowserScript
}

func newBeyondBrowserFixtures(t *testing.T) *beyondBrowserFixtures {
	t.Helper()
	var words map[string]string
	if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/desktop/de.json")), &words); err != nil {
		t.Fatalf("parse lang/desktop/de.json: %v", err)
	}
	persona, ok := beyond.PersonaByID(beyondBrowserPersona)
	if !ok {
		t.Fatalf("the persona %q is missing", beyondBrowserPersona)
	}
	f := &beyondBrowserFixtures{
		words:     words,
		calls:     map[string]int{},
		casts:     map[string]stuhkreis.Cast{},
		runs:      map[string]*beyondBrowserRun{},
		lastRuns:  map[beyond.Kind]string{},
		resyncAt:  map[string]int{},
		polls:     map[string]int{},
		starts:    map[string]map[string]any{},
		enabled:   true,
		turns:     3,
		modelName: beyondBrowserModel,
		seeds:     []uint64{beyondBrowserSeedA, beyondBrowserSeedB, beyondBrowserSeedC, beyondBrowserSeedD},
		scripts:   map[uint64]*beyondBrowserScript{},
		providers: []beyondBrowserModelProvider{{
			ID: beyondBrowserProvider, Name: "OpenAI", Model: "gpt-fixture-default",
			Models: []string{"gpt-fixture-default", "gpt-fixture-mini"},
		}},
	}
	// The islands are built here, in the test's goroutine: the handlers only serve what is prepared.
	for _, seed := range f.seeds {
		script := beyondBrowserRobinsonScript(t, seed, persona)
		world, _ := script.initial["world"].(map[string]any)
		if tiles, isString := world["tiles"].(string); !isString || tiles == "" {
			t.Fatalf("seed %d: the tiles of the island are not a base64 string", seed)
		}
		f.scripts[seed] = script
	}
	return f
}

func (f *beyondBrowserFixtures) word(t *testing.T, key string) string {
	t.Helper()
	text, ok := f.words[key]
	if !ok || text == "" {
		t.Fatalf("the German table has no text for %s", key)
	}
	return text
}

func (f *beyondBrowserFixtures) countKeys(prefix string) int {
	n := 0
	for key, value := range f.words {
		if strings.HasPrefix(key, prefix) && value != "" {
			n++
		}
	}
	return n
}

func (f *beyondBrowserFixtures) day(t *testing.T, day int) string {
	return beyondBrowserFill(f.word(t, "desktop.beyond_robinson_day"), map[string]string{"day": strconv.Itoa(day)})
}

func (f *beyondBrowserFixtures) hand(t *testing.T, types []string) string {
	if len(types) == 0 {
		return f.word(t, "desktop.beyond_robinson_hand_empty")
	}
	names := make([]string, 0, len(types))
	for _, typ := range types {
		if name := f.words["desktop.beyond_obj_"+typ]; name != "" {
			names = append(names, name)
		} else {
			names = append(names, typ)
		}
	}
	return strings.Join(names, ", ")
}

func (f *beyondBrowserFixtures) with(fn func(f *beyondBrowserFixtures)) {
	f.mu.Lock()
	defer f.mu.Unlock()
	fn(f)
}

// release arms the next n steps of a gated run.
func (f *beyondBrowserFixtures) release(n int) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.armed += n
}

func (f *beyondBrowserFixtures) castTotal() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.castCount
}

func (f *beyondBrowserFixtures) castNames() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := make([]string, 0, len(f.lastCast.Seats))
	for _, s := range f.lastCast.Seats {
		out = append(out, s.Name)
	}
	return out
}

func (f *beyondBrowserFixtures) seat(i int) stuhkreis.Seat {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.lastCast.Seats[i]
}

func (f *beyondBrowserFixtures) script(seed uint64) *beyondBrowserScript {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.scripts[seed]
}

func (f *beyondBrowserFixtures) lastRun(kind beyond.Kind) string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.lastRuns[kind]
}

func (f *beyondBrowserFixtures) resyncStep(id string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.resyncAt[id]
}

func (f *beyondBrowserFixtures) pollCount(id string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.polls[id]
}

func (f *beyondBrowserFixtures) hasStop(id string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, s := range f.stops {
		if s == id {
			return true
		}
	}
	return false
}

func (f *beyondBrowserFixtures) puts() []map[string]string {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := make([]map[string]string, 0, len(f.modelPuts))
	out = append(out, f.modelPuts...)
	return out
}

func (f *beyondBrowserFixtures) lastLocale() string {
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.locales) == 0 {
		return ""
	}
	return f.locales[len(f.locales)-1]
}

func (f *beyondBrowserFixtures) unknownPaths() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := make([]string, 0, len(f.unknown))
	out = append(out, f.unknown...)
	return out
}

func (f *beyondBrowserFixtures) callCount(key string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.calls[key]
}

func (f *beyondBrowserFixtures) summary() string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return fmt.Sprintf("calls=%v casts=%d runs=%d stops=%v unknown=%v", f.calls, f.castCount, len(f.runs), f.stops, f.unknown)
}

func (f *beyondBrowserFixtures) write(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func (f *beyondBrowserFixtures) fail(w http.ResponseWriter, status int, code, message string) {
	f.write(w, status, map[string]string{"error": message, "code": code})
}

func (f *beyondBrowserFixtures) decode(w http.ResponseWriter, r *http.Request, dst any, limit int64) bool {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if err := d.Decode(dst); err != nil {
		f.fail(w, http.StatusBadRequest, "invalid_request", "The request body is not valid for this endpoint.")
		return false
	}
	return true
}

func (f *beyondBrowserFixtures) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/desktop/beyond"), "/"), "/")
	switch {
	case len(parts) == 1 && parts[0] == "meta" && r.Method == http.MethodGet:
		f.meta(w, r)
	case len(parts) == 1 && parts[0] == "model" && (r.Method == http.MethodGet || r.Method == http.MethodPut):
		f.model(w, r)
	case len(parts) == 2 && parts[0] == "stuhkreis" && parts[1] == "cast" && r.Method == http.MethodPost:
		f.cast(w, r)
	case len(parts) == 2 && parts[0] == "stuhkreis" && parts[1] == "start" && r.Method == http.MethodPost:
		f.startStuhkreis(w, r)
	case len(parts) == 2 && parts[0] == "robinson" && parts[1] == "start" && r.Method == http.MethodPost:
		f.startRobinson(w, r)
	case len(parts) == 2 && parts[0] == "run" && r.Method == http.MethodGet:
		f.run(w, r, parts[1])
	case len(parts) == 3 && parts[0] == "run" && parts[2] == "stop" && r.Method == http.MethodPost:
		f.stop(w, r, parts[1])
	case len(parts) == 3 && parts[0] == "run" && (parts[2] == "pause" || parts[2] == "resume") && r.Method == http.MethodPost:
		f.mu.Lock()
		defer f.mu.Unlock()
		run := f.runs[parts[1]]
		if run == nil || run.stop || beyondBrowserTerminal(run.status) {
			f.fail(w, 409, "run_ended", "Not active.")
			return
		}
		f.calls[parts[2]]++
		run.status = beyond.StatusRunning
		if parts[2] == "pause" {
			run.status = beyond.StatusPaused
		}
		f.write(w, 200, map[string]any{"paused": parts[2] == "pause", "remaining_ms": 3600000})
	case len(parts) == 3 && parts[0] == "run" && parts[2] == "steps" && r.Method == http.MethodPost:
		f.steps(w, r, parts[1])
	case len(parts) == 4 && parts[0] == "run" && parts[2] == "speech" && r.Method == http.MethodPost:
		f.speech(w, parts[1], parts[3])
	default:
		f.mu.Lock()
		f.unknown = append(f.unknown, r.Method+" "+r.URL.Path)
		f.mu.Unlock()
		f.fail(w, http.StatusNotFound, "not_found", "Endpoint not found.")
	}
}

func (f *beyondBrowserFixtures) topics() []beyondBrowserTopic {
	out := make([]beyondBrowserTopic, 0, len(beyond.Topics))
	for _, t := range beyond.Topics {
		out = append(out, beyondBrowserTopic{ID: t.ID, Level: t.Level, Category: t.Category, Text: f.words[beyond.TopicKey(t.Level)]})
	}
	return out
}

func (f *beyondBrowserFixtures) topic(id string) (beyondBrowserTopic, bool) {
	for _, t := range f.topics() {
		if t.ID == strings.TrimSpace(id) {
			return t, true
		}
	}
	return beyondBrowserTopic{}, false
}

func (f *beyondBrowserFixtures) meta(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls["meta"]++
	locale := beyondBrowserLocale(r.URL.Query().Get("locale"))
	f.locales = append(f.locales, locale)
	maxTurns := beyondBrowserMaxTurns
	if f.withSummary {
		maxTurns = f.turns
	}
	answer := beyondBrowserMeta{
		CallsLeft: beyondBrowserCallsLeft,
		Admin:     f.admin,
		ReadAloud: len(f.speechWAV) != 0,
		Limits: beyondBrowserLimits{
			MaxCallsPerDay: 100, MaxParallelRuns: 2, MaxTurns: maxTurns,
			TurnDelayMs: 0, MaxSteps: beyondBrowserMaxSteps, MaxDays: beyondBrowserMaxDays,
		},
		Personas: beyond.Personas,
		Topics:   f.topics(),
		Tools:    robinson.ToolList(),
	}
	switch {
	case f.unavailable != "":
		answer.Reason = f.unavailable
	case f.enabled:
		answer.Available, answer.Model = true, f.modelName
	default:
		answer.Reason = "disabled"
	}
	f.write(w, http.StatusOK, answer)
}

func (f *beyondBrowserFixtures) models() beyondBrowserModels {
	return beyondBrowserModels{
		Choice:    f.choice,
		Default:   beyondBrowserChoice{Provider: beyondBrowserProvider, Model: beyondBrowserModel},
		Providers: f.providers,
	}
}

func (f *beyondBrowserFixtures) model(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls["model:"+r.Method]++
	if !f.admin {
		f.fail(w, http.StatusForbidden, "admin_required", "An administrator is required for this action.")
		return
	}
	if r.Method == http.MethodGet {
		f.write(w, http.StatusOK, f.models())
		return
	}
	var choice beyondBrowserChoice
	if !f.decode(w, r, &choice, beyondBrowserModelBody) {
		return
	}
	choice.Provider, choice.Model = strings.TrimSpace(choice.Provider), strings.TrimSpace(choice.Model)
	if choice.Provider != "" {
		found := false
		for _, p := range f.providers {
			if p.ID == choice.Provider {
				found = true
			}
		}
		if !found {
			f.fail(w, http.StatusUnprocessableEntity, "model_unavailable", "This provider is not available for Beyond.")
			return
		}
	}
	f.choice = choice
	f.modelName = choice.Model
	if choice.Model == "" {
		f.modelName = beyondBrowserModel
	}
	f.modelPuts = append(f.modelPuts, map[string]string{"provider": choice.Provider, "model": choice.Model})
	f.write(w, http.StatusOK, f.models())
}

func (f *beyondBrowserFixtures) cast(w http.ResponseWriter, r *http.Request) {
	var body struct{}
	if !f.decode(w, r, &body, beyondBrowserCastBody) {
		return
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls["cast"]++
	if !f.enabled {
		f.fail(w, http.StatusForbidden, "disabled", "Beyond is switched off.")
		return
	}
	f.castCount++
	start := (f.castCount * 3) % len(beyond.Personas)
	seats := make([]stuhkreis.Seat, 0, stuhkreis.Seats)
	for i := 0; i < stuhkreis.Seats; i++ {
		p := beyond.Personas[(start+i*2)%len(beyond.Personas)]
		seats = append(seats, stuhkreis.Seat{Seat: i, Persona: p.ID, Name: p.Name, Poster: p.Poster})
	}
	cast := stuhkreis.Cast{ID: fmt.Sprintf("cast-%d", f.castCount), Seats: seats}
	f.casts[cast.ID] = cast
	f.lastCast = cast
	f.write(w, http.StatusOK, cast)
}

// stuhkreisSteps builds the event list of a discussion: one poll releases one event.
func (f *beyondBrowserFixtures) stuhkreisSteps(cast stuhkreis.Cast, topic beyondBrowserTopic, locale string, turns int) ([]beyondBrowserStep, map[string]any) {
	state := func(soFar []stuhkreis.Turn) map[string]any {
		if soFar == nil {
			soFar = []stuhkreis.Turn{}
		}
		return beyondBrowserMap(beyondBrowserStuhkreisState{Cast: cast, Topic: topic, Locale: locale, Turns: soFar})
	}
	initial := state(nil)
	steps := []beyondBrowserStep{{events: []beyond.Event{{Type: "thinking", Data: map[string]any{"seat": 0}}}, snapshot: initial}}
	soFar := []stuhkreis.Turn{}
	for i := 0; i < turns; i++ {
		seat := cast.Seats[i%len(cast.Seats)]
		addressed := ""
		if i+1 < len(cast.Seats) {
			addressed = cast.Seats[(i+1)%len(cast.Seats)].Name
		}
		turn := stuhkreis.Turn{
			Seat: seat.Seat, Persona: seat.Persona, Name: seat.Name,
			Text: beyondBrowserTurnTexts[i], Mood: beyondBrowserTurnMoods[i], Addressed: addressed,
		}
		soFar = append(soFar, turn)
		steps = append(steps, beyondBrowserStep{events: []beyond.Event{{Type: "turn", Data: map[string]any{
			"seat": turn.Seat, "persona": turn.Persona, "name": turn.Name,
			"text": turn.Text, "mood": turn.Mood, "addressed": turn.Addressed,
		}}}, snapshot: state(soFar)})
		if i+1 < turns {
			next := cast.Seats[(i+1)%len(cast.Seats)]
			steps = append(steps, beyondBrowserStep{events: []beyond.Event{{Type: "thinking", Data: map[string]any{"seat": next.Seat}}}, snapshot: state(soFar)})
		}
	}
	if f.withSummary {
		seat := cast.Seats[0]
		steps = append(steps, beyondBrowserStep{events: []beyond.Event{{
			Type: "thinking", Data: map[string]any{"seat": seat.Seat, "summary": true},
		}}, snapshot: state(soFar)})
		closing := beyondBrowserMap(stuhkreis.Turn{Seat: seat.Seat, Persona: seat.Persona, Name: seat.Name, Text: beyondBrowserSummary})
		final := state(soFar)
		final["summary"] = closing
		steps = append(steps, beyondBrowserStep{events: []beyond.Event{{Type: "summary", Data: closing}}, snapshot: final})
	}
	return steps, initial
}

func (f *beyondBrowserFixtures) speech(w http.ResponseWriter, id, seq string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if run := f.runs[id]; run != nil && len(f.speechWAV) > 0 {
		for _, ev := range run.events {
			if strconv.FormatInt(ev.Seq, 10) == seq && (ev.Type == "turn" || ev.Type == "summary") {
				f.spoken = append(f.spoken, ev)
				w.Header().Set("Content-Type", "audio/wav")
				_, _ = w.Write(f.speechWAV)
				return
			}
		}
	}
	f.fail(w, http.StatusNotFound, "unknown_speech", "This contribution is not available.")
}

func (f *beyondBrowserFixtures) startStuhkreis(w http.ResponseWriter, r *http.Request) {
	var body struct {
		CastID   string `json:"cast_id"`
		TopicID  string `json:"topic_id"`
		Locale   string `json:"locale"`
		MaxTurns int    `json:"max_turns"`
	}
	if !f.decode(w, r, &body, beyondBrowserStartBody) {
		return
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls["stuhkreis/start"]++
	f.starts["stuhkreis"] = map[string]any{"cast_id": body.CastID, "topic_id": body.TopicID, "locale": body.Locale, "max_turns": body.MaxTurns}
	if !f.enabled {
		f.fail(w, http.StatusForbidden, "disabled", "Beyond is switched off.")
		return
	}
	if f.busyNext {
		f.busyNext = false
		f.fail(w, http.StatusTooManyRequests, "busy", "Too many runs are active.")
		return
	}
	cast, ok := f.casts[strings.TrimSpace(body.CastID)]
	if !ok {
		f.fail(w, http.StatusNotFound, "unknown_cast", "This cast is not known.")
		return
	}
	topic, ok := f.topic(body.TopicID)
	if !ok {
		f.fail(w, http.StatusNotFound, "unknown_topic", "This topic is not known.")
		return
	}
	turns := f.turns
	if turns < 1 {
		turns = 1
	}
	if turns > len(beyondBrowserTurnTexts) {
		turns = len(beyondBrowserTurnTexts)
	}
	steps, snapshot := f.stuhkreisSteps(cast, topic, beyondBrowserLocale(body.Locale), turns)
	f.runCount++
	id := fmt.Sprintf("stuhkreis-%d", f.runCount)
	f.runs[id] = &beyondBrowserRun{id: id, kind: beyond.KindStuhkreis, status: beyond.StatusStarting, steps: steps, snapshot: snapshot}
	f.lastRuns[beyond.KindStuhkreis] = id
	f.write(w, http.StatusOK, map[string]string{"run_id": id})
}

func (f *beyondBrowserFixtures) startRobinson(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Locale  string  `json:"locale"`
		Persona string  `json:"persona,omitempty"`
		Seed    *uint64 `json:"seed,omitempty"`
	}
	if !f.decode(w, r, &body, beyondBrowserStartBody) {
		return
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls["robinson/start"]++
	f.starts["robinson"] = map[string]any{"locale": body.Locale, "persona": body.Persona}
	if !f.enabled {
		f.fail(w, http.StatusForbidden, "disabled", "Beyond is switched off.")
		return
	}
	if f.busyNext {
		f.busyNext = false
		f.fail(w, http.StatusTooManyRequests, "busy", "Too many runs are active.")
		return
	}
	if id := strings.TrimSpace(body.Persona); id != "" {
		if _, found := beyond.PersonaByID(id); !found {
			f.fail(w, http.StatusBadRequest, "invalid_request", "This personality is not available.")
			return
		}
	}
	seed := f.seeds[f.seedIndex%len(f.seeds)]
	if body.Seed != nil {
		seed = *body.Seed
	}
	script, ok := f.scripts[seed]
	if !ok {
		f.fail(w, http.StatusServiceUnavailable, "island_failed", "No island could be generated for this seed.")
		return
	}
	f.seedIndex++
	f.runCount++
	id := fmt.Sprintf("robinson-%d", f.runCount)
	f.runs[id] = &beyondBrowserRun{id: id, kind: beyond.KindRobinson, status: beyond.StatusStarting, steps: script.steps, snapshot: script.initial, budget: beyondBrowserStepBudget}
	f.lastRuns[beyond.KindRobinson] = id
	f.write(w, http.StatusOK, map[string]string{"run_id": id})
}

// run answers GET run/{id}?since=N. Every poll releases the next step, so the client's own clock drives the run.
func (f *beyondBrowserFixtures) run(w http.ResponseWriter, r *http.Request, id string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls["run"]++
	var since int64
	if raw := strings.TrimSpace(r.URL.Query().Get("since")); raw != "" {
		v, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || v < 0 {
			f.fail(w, http.StatusBadRequest, "invalid_request", "The since parameter is not valid.")
			return
		}
		since = v
	}
	run, ok := f.runs[strings.TrimSpace(id)]
	if !ok {
		f.fail(w, http.StatusNotFound, "unknown_run", "This run is not known.")
		return
	}
	f.polls[run.id]++
	switch {
	case run.stop && !beyondBrowserTerminal(run.status):
		run.status, run.reason = beyond.StatusStopped, beyond.ReasonStopped
	case run.status == beyond.StatusStarting:
		run.status = beyond.StatusRunning
	case run.status == beyond.StatusRunning && run.released < len(run.steps):
		if f.gated {
			if f.armed <= 0 {
				break
			}
			f.armed--
		}
		if f.holdStep > 0 && run.released == f.holdStep && !f.holdOpen {
			break
		}
		step := run.steps[run.released]
		for _, ev := range step.events {
			run.seq++
			ev.Seq = run.seq
			run.events = append(run.events, ev)
		}
		run.snapshot = step.snapshot
		run.released++
		if run.released >= len(run.steps) {
			run.status, run.reason = beyond.StatusFinished, beyond.ReasonLimit
		}
	}
	events := []beyond.Event{}
	for _, ev := range run.events {
		if ev.Seq > since {
			events = append(events, ev)
		}
	}
	resync := false
	if f.resyncNext && !beyondBrowserTerminal(run.status) && run.released > 0 {
		f.resyncNext = false
		resync = true
		f.resyncAt[run.id] = run.released
	}
	answer := beyondBrowserRunAnswer{
		ID: run.id, Kind: run.kind, Status: run.status, Reason: run.reason,
		Seq: run.seq, Resync: resync, Events: events,
	}
	if run.status == beyond.StatusPaused {
		answer.PauseRemainingMS = 3600000
	}
	if since == 0 || resync {
		answer.Snapshot = run.snapshot
	}
	f.write(w, http.StatusOK, answer)
}

// steps answers POST run/{id}/steps: the run gets more steps and goes on where it stopped.
func (f *beyondBrowserFixtures) steps(w http.ResponseWriter, r *http.Request, id string) {
	var body struct {
		Steps int `json:"steps"`
	}
	if !f.decode(w, r, &body, beyondBrowserStartBody) {
		return
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls["run/steps"]++
	run, ok := f.runs[strings.TrimSpace(id)]
	if !ok {
		f.fail(w, http.StatusNotFound, "unknown_run", "This run is not known.")
		return
	}
	if run.kind != beyond.KindRobinson {
		f.fail(w, http.StatusBadRequest, "wrong_run", "This run is not a Robinson run.")
		return
	}
	if body.Steps < 1 || body.Steps > beyondBrowserMaxRefillSteps {
		f.fail(w, http.StatusBadRequest, "invalid_request", "The number of steps is not valid.")
		return
	}
	run.budget += body.Steps
	resumed := beyondBrowserTerminal(run.status)
	if resumed {
		// The run goes on where it stopped: the fixture gives it the steps it needs.
		run.status, run.reason = beyond.StatusRunning, ""
		run.steps = append(run.steps, f.beyondSteps(run)...)
	}
	f.write(w, http.StatusOK, map[string]any{"ok": true, "steps": run.budget, "resumed": resumed})
}

// beyondSteps gives a Robinson run two more steps to take, so that the log grows after the refill.
func (f *beyondBrowserFixtures) beyondSteps(run *beyondBrowserRun) []beyondBrowserStep {
	out := make([]beyondBrowserStep, 0, 2)
	for i := 0; i < 2; i++ {
		out = append(out, beyondBrowserStep{
			events: []beyond.Event{{Type: "action", Data: map[string]any{
				"tool": "wait", "args": map[string]any{"minutes": 10}, "ok": true, "minutes": 10,
				"steps": run.released + i + 1, "budget": run.budget,
			}}},
			snapshot: run.snapshot,
		})
	}
	return out
}

func (f *beyondBrowserFixtures) stop(w http.ResponseWriter, r *http.Request, id string) {
	var body struct{}
	if !f.decode(w, r, &body, beyondBrowserCastBody) {
		return
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls["stop"]++
	run, ok := f.runs[strings.TrimSpace(id)]
	if !ok {
		f.fail(w, http.StatusNotFound, "unknown_run", "This run is not known.")
		return
	}
	f.stops = append(f.stops, run.id)
	run.stop = true
	f.write(w, http.StatusOK, map[string]bool{"ok": true})
}

// ---- the browser ---------------------------------------------------------------

type beyondBrowser struct {
	t        *testing.T
	page     *rod.Page
	fx       *beyondBrowserFixtures
	mu       sync.Mutex
	problems []string
	started  time.Time
	shotDir  string
	shotNo   int
}

func newBeyondBrowser(t *testing.T, width, height int) *beyondBrowser {
	t.Helper()
	fx := newBeyondBrowserFixtures(t)
	page := desktopAuditBrowserWith(t, map[string]http.Handler{"/api/desktop/beyond/": fx}, nil).CancelTimeout().Timeout(5 * time.Minute)
	page.MustSetViewport(width, height, 1, false)
	b := &beyondBrowser{t: t, page: page, fx: fx, started: time.Now(), shotDir: os.Getenv("AURAGO_BEYOND_SCREENSHOTS")}
	go page.EachEvent(func(e *proto.RuntimeExceptionThrown) {
		text := ""
		if e.ExceptionDetails.Exception != nil {
			text = e.ExceptionDetails.Exception.Description
		}
		b.add(fmt.Sprintf("exception: %s %s", e.ExceptionDetails.Text, text))
	}, func(e *proto.RuntimeConsoleAPICalled) {
		if e.Type != proto.RuntimeConsoleAPICalledTypeError {
			return
		}
		parts := make([]string, 0, len(e.Args))
		for _, a := range e.Args {
			parts = append(parts, a.Value.String())
		}
		b.add("console error: " + strings.Join(parts, " "))
	}, func(e *proto.LogEntryAdded) {
		if e.Entry.Level != proto.LogLogEntryLevelError {
			return
		}
		text := e.Entry.Text
		lower := strings.ToLower(text)
		if strings.Contains(lower, "eventsource's response has a mime type") || strings.Contains(e.Entry.URL, "favicon") {
			return
		}
		// The fixture refuses two requests on purpose: a busy start and a cast while Beyond is switched off.
		if strings.Contains(e.Entry.URL, "/api/desktop/beyond/") && (strings.Contains(text, "429") || strings.Contains(text, "403")) {
			return
		}
		b.add(fmt.Sprintf("log error: %s %s", text, e.Entry.URL))
	})()
	if err := (proto.LogEnable{}).Call(page); err != nil {
		t.Fatalf("enable the log domain: %v", err)
	}
	return b
}

func (b *beyondBrowser) add(text string) {
	b.mu.Lock()
	b.problems = append(b.problems, text)
	b.mu.Unlock()
}

// check fails when the page logged an exception or a console error since the start.
func (b *beyondBrowser) check(label string) {
	b.t.Helper()
	b.mu.Lock()
	defer b.mu.Unlock()
	if fixture := b.page.MustEval(`()=>JSON.stringify(window.fixtureErrors||[])`).Str(); fixture != "[]" {
		b.problems = append(b.problems, "fixture errors: "+fixture)
	}
	if len(b.problems) > 0 {
		b.t.Fatalf("%s: %d page exception(s) or console error(s):\n%s", label, len(b.problems), strings.Join(b.problems, "\n"))
	}
	b.t.Logf("%6.1fs %s", time.Since(b.started).Seconds(), label)
}

// dump is the state of the view for a failure message.
func (b *beyondBrowser) dump() string {
	res, err := b.page.Eval(`()=>{const q=s=>document.querySelector(s);const app=q('.by-app');const txt=s=>{const n=q(s);return n?n.textContent:''};let art='';try{if(!window.Beyond){art='no Beyond';}else{const a=Beyond.art;const c=document.createElement('canvas');c.width=32;c.height=32;const g=c.getContext('2d');art='ready='+a.ready()+' '+['agent','agent-actions','objects','fire','builds','deco','salvage','wreck','terrain'].map(id=>{const s=a.sheet(id);const f=a.frame(id,0);return id+'='+(s?(a.drawSprite(g,id,0,16,24,24)?'drawn':(a.drawCell(g,id,0,0,0,24)?'cell':'none')):'no sheet')+(f?'':'(no frame)');}).join(' ');}}catch(e){art='error '+e;}return JSON.stringify({view:app?app.dataset.view:'',status:txt('.by-run-status'),thinking:txt('.by-thinking'),note:[...document.querySelectorAll('.by-hint')].map(n=>n.textContent).filter(Boolean),msgs:document.querySelectorAll('.by-msg').length,log:document.querySelectorAll('.by-log-item').length,caption:txt('.by-caption'),seed:txt('.by-seed'),day:txt('.by-hud-day'),time:txt('.by-hud-time'),hand:txt('.by-hud-hand-items'),caps:(window.__byCaps||[]).slice(-6),typed:(window.__byTyped||[]).slice(-6),art:art})}`)
	if err != nil || res == nil {
		return fmt.Sprintf("(no state: %v)", err)
	}
	return res.Value.Str()
}

func (b *beyondBrowser) wait(timeout time.Duration, label, condition string) {
	b.t.Helper()
	if err := b.page.Timeout(timeout).Wait(rod.Eval(condition)); err != nil {
		b.t.Fatalf("%s: %v; view: %s; fixture: %s", label, err, b.dump(), b.fx.summary())
	}
}

func (b *beyondBrowser) waitFixture(timeout time.Duration, label string, ok func(*beyondBrowserFixtures) bool) {
	b.t.Helper()
	deadline := time.Now().Add(timeout)
	for !ok(b.fx) {
		if time.Now().After(deadline) {
			b.t.Fatalf("%s: not reached; fixture: %s; view: %s", label, b.fx.summary(), b.dump())
		}
		time.Sleep(50 * time.Millisecond)
	}
}

// same reads a JSON string from the page and compares it with the marshalled want.
func (b *beyondBrowser) same(label, js string, want any) {
	b.t.Helper()
	res, err := b.page.Eval(js)
	if err != nil || res == nil {
		b.t.Fatalf("%s: %v; view: %s", label, err, b.dump())
	}
	got := res.Value.Str()
	if wantJSON := beyondBrowserJSON(b.t, want); got != wantJSON {
		b.t.Fatalf("%s: got %s, want %s; view: %s", label, got, wantJSON, b.dump())
	}
}

func (b *beyondBrowser) click(selector string) {
	b.t.Helper()
	if _, err := b.page.Eval(`(sel)=>{const n=document.querySelector(sel);if(!n){throw new Error('no element '+sel);}n.click();}`, selector); err != nil {
		b.t.Fatalf("click %s: %v; view: %s", selector, err, b.dump())
	}
}

func (b *beyondBrowser) clickText(selector, label string) {
	b.t.Helper()
	if _, err := b.page.Eval(`(sel,text)=>{const n=[...document.querySelectorAll(sel)].find(x=>x.textContent.trim()===text);if(!n){throw new Error('no element '+sel+' with the text '+text);}n.click();}`, selector, label); err != nil {
		b.t.Fatalf("click %s %q: %v; view: %s", selector, label, err, b.dump())
	}
}

// card opens the experiment card with the given title.
func (b *beyondBrowser) card(title string) {
	b.t.Helper()
	if _, err := b.page.Eval(`(label)=>{const c=[...document.querySelectorAll('.by-card')].find(n=>n.querySelector('.by-card-title').textContent===label);if(!c){throw new Error('no card '+label);}c.querySelector('.by-btn-primary').click();}`, title); err != nil {
		b.t.Fatalf("open the card %q: %v; view: %s", title, err, b.dump())
	}
}

// watch records the captions of the Robinson stage, the length of the typed text and the thought bubble while they change.
func (b *beyondBrowser) watch() {
	b.t.Helper()
	b.page.MustEval(`()=>{window.__byCaps=[];window.__byTyped=[];window.__byThoughts=[];const cap=document.querySelector('.by-caption');if(cap){new MutationObserver(()=>{const t=cap.textContent||'';if(t)window.__byCaps.push(t);}).observe(cap,{childList:true,characterData:true,subtree:true});}const log=document.querySelector('.by-chat-log');if(log){new MutationObserver(()=>{const items=log.querySelectorAll('.by-msg-text');if(!items.length)return;window.__byTyped.push((items[items.length-1].textContent||'').length);}).observe(log,{childList:true,characterData:true,subtree:true});}const th=document.querySelector('.by-thought');if(th){new MutationObserver(()=>{window.__byThoughts.push([Math.round(performance.now()),th.hidden,th.textContent||'']);}).observe(th,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['hidden']});}}`)
}

// open opens the app and waits for its start page.
func (b *beyondBrowser) open() {
	b.t.Helper()
	b.page.MustEval(`()=>auditTest.openApp('beyond')`)
	b.wait(30*time.Second, "the start page", `()=>!!document.querySelector('.by-app[data-view="home"]')`)
	b.page.MustEval(`()=>{window.__byWin=auditTest.state.activeWindowId;}`)
	if !b.page.MustEval(`()=>!!window.__byWin&&auditTest.state.activeWindowId===window.__byWin`).Bool() {
		b.t.Fatal("the Beyond window is not the active window")
	}
}

// reopen closes every window and opens the app again, so that it reads the fixture's meta anew.
func (b *beyondBrowser) reopen() {
	b.t.Helper()
	b.page.MustEval(`async()=>{const a=auditTest;for(const id of [...a.state.windows.keys()]){await a.closeWindow(id);}}`)
	b.wait(20*time.Second, "the windows are closed", `()=>auditTest.state.windows.size===0`)
	b.open()
}

// shot saves a screenshot for a human look when AURAGO_BEYOND_SCREENSHOTS names a folder.
func (b *beyondBrowser) shot(name string) {
	b.t.Helper()
	if b.shotDir == "" {
		return
	}
	if err := os.MkdirAll(b.shotDir, 0o755); err != nil {
		b.t.Fatal(err)
	}
	time.Sleep(250 * time.Millisecond)
	b.shotNo++
	file := filepath.Join(b.shotDir, fmt.Sprintf("beyond-%02d-%s.png", b.shotNo, name))
	if err := os.WriteFile(file, b.page.MustScreenshot(), 0o644); err != nil {
		b.t.Fatal(err)
	}
	b.t.Logf("screenshot %s", file)
}

func TestDesktopBeyondBrowserReadAloud(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	b := newBeyondBrowser(t, 1280, 800)
	wav, err := voice.EncodeWAVPCM16(make([]int16, 48000), 24000)
	if err != nil {
		t.Fatal(err)
	}
	b.fx.with(func(f *beyondBrowserFixtures) {
		f.turns, f.withSummary, f.gated, f.speechWAV = 4, true, true, wav
	})
	page := b.page
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "reduce"}}}).Call(page); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`()=>{window.SYSTEM_LANG='de';document.documentElement.lang='de';}`)
	b.open()
	b.card("Stuhlkreis")
	b.wait(20*time.Second, "cropped portraits and the enabled speech control", `()=>{
		const portraits=[...document.querySelectorAll('.by-seat-poster')];
		return portraits.length===4&&portraits.every(i=>i.complete&&i.naturalWidth>0&&getComputedStyle(i).clipPath.startsWith('inset(3%'))&&
			document.querySelector('.by-read-aloud')?.getAttribute('aria-pressed')==='true'&&
			document.querySelector('.by-stuhkreis .by-btn-primary')?.disabled===false;
	}`)
	page.MustEval(`()=>{
		const NativeAudio=window.Audio;
		window.__beyondAudio=[];window.__beyondEnded=0;
		window.__studioBeds=[];window.__studioSeats=[];
		window.Audio=function(url){
			const audio=url ? new NativeAudio(url) : new NativeAudio();
			if(url?.startsWith('blob:')){
				window.__beyondAudio.push(audio);
				audio.addEventListener('playing',()=>window.__studioSeats.push(document.querySelector('.by-screen')?.dataset.seat),{once:true});
				audio.addEventListener('ended',()=>window.__beyondEnded++);
			} else window.__studioBeds.push(audio);
			return audio;
		};
	}`)
	page.MustElement(".by-stuhkreis .by-btn-primary").MustClick()
	b.fx.release(2)
	b.wait(15*time.Second, "the first WAV starts playing", `()=>window.__beyondAudio.length===1&&window.__beyondAudio[0].currentTime>0&&!window.__beyondAudio[0].paused`)
	b.wait(5*time.Second, "reduced motion keeps the overview and speech ducks the studio", `()=>document.querySelector('.by-director').getAttribute('aria-pressed')==='false' &&
		window.__studioBeds.filter(s=>s.loop&&s.volume>0&&s.volume<0.02).length===2 &&
		window.__studioBeds.some(s=>s.src.endsWith('/studio.ogg')&&s.volume>0&&s.volume<.05)`)
	page.MustElement(".by-read-aloud").MustClick()
	b.wait(10*time.Second, "toggle pauses the in-flight audio", `()=>window.__beyondAudio[0].paused&&document.querySelector('.by-read-aloud').getAttribute('aria-pressed')==='false'`)
	b.fx.release(2)
	b.wait(15*time.Second, "second contribution appears while muted", `()=>document.querySelectorAll('.by-msg').length===2`)
	page.MustElement(".by-read-aloud").MustClick()
	b.fx.with(func(f *beyondBrowserFixtures) { f.gated = false; f.resyncNext = true })
	b.wait(30*time.Second, "four contributions and one separate summary", `()=>document.querySelector('.by-turns').textContent==='Züge: 4 von 4'&&document.querySelectorAll('.by-msg').length===5&&document.querySelector('.by-summary-label')?.textContent==='Zusammenfassung'`)
	b.wait(30*time.Second, "the remaining contributions and summary play in order", `()=>window.__beyondAudio.length===4&&window.__beyondEnded===3`)
	b.same("the illuminated seat follows playback across resync", `()=>JSON.stringify(window.__studioSeats)`, []string{"0", "2", "3", "0"})
	b.wait(5*time.Second, "the studio releases the loops after the summary", `()=>window.__studioBeds.filter(s=>s.loop).every(s=>s.paused&&!s.hasAttribute('src')) &&
		document.querySelector('.by-screen').dataset.phase==='overview'`)
	b.fx.with(func(f *beyondBrowserFixtures) {
		if len(f.spoken) != 4 || f.spoken[0].Data["text"] != beyondBrowserTurnTexts[0] ||
			f.spoken[1].Data["text"] != beyondBrowserTurnTexts[2] || f.spoken[2].Data["text"] != beyondBrowserTurnTexts[3] ||
			f.spoken[3].Type != "summary" || f.spoken[3].Data["text"] != beyondBrowserSummary {
			t.Errorf("unexpected speech order: %+v", f.spoken)
		}
	})
	b.check("Stuhkreis summary and speech lifecycle")
	b.shot("stuhkreis-summary-1280x800")
	page.MustElement(".by-read-aloud").MustClick()
	b.reopen()
	b.card("Stuhlkreis")
	b.wait(10*time.Second, "the off preference survives reopening", `()=>document.querySelector('.by-read-aloud')?.getAttribute('aria-pressed')==='false'`)
	page.MustSetViewport(390, 844, 1, true)
	page.MustEval(`()=>{const a=auditTest;a.refreshSpacesForViewport();a.applyWindowSnap(a.state.windows.get(a.state.activeWindowId).element,'maximize');}`)
	b.click(".by-mix summary")
	b.wait(10*time.Second, "all four faders and voice controls fit in portrait", `()=>{const rail=document.querySelector('.by-body');
		const controls=[...document.querySelectorAll('.by-mix input,.by-read-aloud')];
		return controls.length===5 && rail.scrollWidth<=rail.clientWidth+1 && controls.every(n=>{const r=n.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=390;});}`)
	b.shot("studio-mixer-portrait")
	b.check("studio mixer")
}

func TestDesktopBeyondBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	b := newBeyondBrowser(t, 1280, 800)
	page, fx := b.page, b.fx
	// A page check that throws must still report the state of the view.
	defer func() {
		if r := recover(); r != nil {
			t.Fatalf("a page check panicked: %v; view: %s; fixture: %s", r, b.dump(), fx.summary())
		}
	}()
	// The host's animation setting turns prefers-reduced-motion on in rod browsers; the phases below need the
	// normal animations, phase 8 emulates the reduced setting itself.
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(page); err != nil {
		t.Fatalf("emulate the motion preference: %v", err)
	}
	word := func(key string) string { return fx.word(t, key) }
	js := beyondBrowserJSString
	status := func(name, reason string) string {
		text := word("desktop.beyond_status_" + name)
		if reason != "" {
			text += " · " + word("desktop.beyond_reason_"+reason)
		}
		return text
	}
	// Robinson counts steps where the Stuhkreis counts turns, so it has its own text for the planned end.
	robinsonStatus := func(name, reason string) string {
		text := word("desktop.beyond_status_" + name)
		if reason != "" {
			text += " · " + word("desktop.beyond_robinson_reason_"+reason)
		}
		return text
	}
	full := len([]rune(beyondBrowserTurnTexts[0]))

	// ---- 1. the start page ----------------------------------------------------
	page.MustEval(`()=>{window.SYSTEM_LANG='de';document.documentElement.lang='de';}`)
	b.open()
	b.wait(30*time.Second, "the sprite sheets", `()=>{const c=document.createElement('canvas');c.width=64;c.height=64;const g=c.getContext('2d');return !!window.Beyond&&Beyond.art.ready()&&['agent','agent-actions','objects','fire','builds','deco','salvage','wreck','coast-beach','coast-rocks','coast-shallows'].every(id=>Beyond.art.drawSprite(g,id,0,32,60,60))&&Beyond.art.drawCell(g,'terrain',0,0,0,32);}`)
	if got := page.MustEval(`()=>document.querySelector('.by-title').textContent`).Str(); got != word("desktop.beyond_title") {
		t.Fatalf("start page: the title is %q", got)
	}
	if got := page.MustEval(`()=>document.querySelector('.by-hero-sub').textContent`).Str(); got != word("desktop.beyond_subtitle") {
		t.Fatalf("start page: the subtitle is %q", got)
	}
	b.same("the cards of the start page", `()=>JSON.stringify([...document.querySelectorAll('.by-card-title')].map(n=>n.textContent))`,
		[]string{word("desktop.beyond_home_incognito_title"), word("desktop.beyond_home_oracle_title"), word("desktop.beyond_home_stuhkreis_title"), word("desktop.beyond_home_robinson_title")})
	b.wait(10*time.Second, "all four experiments visible without scrolling", `()=>{const [a,b,c,d]=[...document.querySelectorAll('.by-card')].map(n=>n.getBoundingClientRect());
		return b.left>=a.right&&c.top>=a.bottom&&d.bottom<=document.querySelector('.by-body').getBoundingClientRect().bottom+1;}`)
	b.same("the facts of the start page", `()=>JSON.stringify([...document.querySelectorAll('.by-fact')].map(n=>{const l=n.querySelector('.by-fact-label'),v=n.querySelector('.by-fact-value');return [l?l.textContent:'',v?v.textContent:''];}))`,
		[][]string{
			{word("desktop.beyond_model"), beyondBrowserModel},
			{beyondBrowserFill(word("desktop.beyond_calls_left"), map[string]string{"count": strconv.Itoa(beyondBrowserCallsLeft)}), ""},
		})
	if !page.MustEval(`()=>{const i=document.querySelector('.by-hero-logo');return !!i&&i.complete&&i.naturalWidth>0;}`).Bool() {
		t.Fatal("start page: the logo is missing")
	}
	if page.MustHas(`.by-banner`) || page.MustHas(`.by-model`) {
		t.Fatal("start page: a banner or the model box is shown without a reason")
	}
	if page.MustEval(`()=>{const b=document.querySelector('.by-header .by-btn-ghost');return !!b&&getComputedStyle(b).display!=='none';}`).Bool() {
		t.Fatal("start page: the back button is shown")
	}
	if got := fx.lastLocale(); got != "de" {
		t.Fatalf("start page: the meta request asked for the locale %q", got)
	}
	b.check("start page")
	b.shot("home-1280x800")

	// ---- 2. Stuhkreis: the cast, the controls, one stopped run ------------------
	b.card(word("desktop.beyond_home_stuhkreis_title"))
	b.wait(20*time.Second, "the Stuhkreis view", `()=>!!document.querySelector('.by-stuhkreis')`)
	if page.MustEval(`()=>{const b=document.querySelector('.by-header .by-btn-ghost');return !b||getComputedStyle(b).display==='none';}`).Bool() {
		t.Fatal("Stuhkreis: the back button is hidden")
	}
	b.watch()
	b.wait(20*time.Second, "the cast", `()=>[...document.querySelectorAll('.by-seat-name')].filter(n=>n.textContent.trim()!=='').length===4`)
	b.same("the seats of the cast", `()=>JSON.stringify([...document.querySelectorAll('.by-seat-name')].map(n=>n.textContent))`, fx.castNames())
	b.wait(20*time.Second, "the posters", `()=>{const p=[...document.querySelectorAll('.by-seat-poster')];return p.length===4&&p.every(i=>i.complete&&i.naturalWidth>0);}`)
	if !page.MustEval(`()=>{const s=document.querySelector('.by-select.by-topic');return !!s&&s.options.length===10&&[...s.options].every(o=>!o.disabled&&o.textContent.trim()!=='');}`).Bool() {
		t.Fatalf("Stuhkreis: the topic list is not ten enabled entries: %s", b.dump())
	}
	first, _ := fx.topic("1")
	firstOption := beyondBrowserFill(word("desktop.beyond_stuhkreis_level"), map[string]string{"level": "1"}) + " · " + word("desktop.beyond_topic_cat_"+first.Category) + " · " + first.Text
	if got := page.MustEval(`()=>document.querySelector('.by-select.by-topic').options[0].textContent`).Str(); got != firstOption {
		t.Fatalf("Stuhkreis: the first topic is %q, want %q", got, firstOption)
	}
	b.same("the idle controls", `()=>{const bar=document.querySelector('.by-stuhkreis .by-toolbar');const start=bar.querySelector('.by-btn-primary');return JSON.stringify([start.disabled,start.textContent,document.querySelector('.by-run-status').textContent,document.querySelectorAll('.by-tempo [data-tempo]').length,bar.querySelector('.by-tempo [data-tempo="1"]').getAttribute('aria-pressed'),document.querySelectorAll('.by-msg').length]);}`,
		[]any{false, word("desktop.beyond_start"), "", 3, "true", 0})
	b.check("Stuhkreis idle")
	b.shot("stuhkreis-idle-1280x800")

	// A new cast: four other names, an empty chat.
	casts := fx.castTotal()
	b.clickText(".by-stuhkreis .by-toolbar .by-btn", word("desktop.beyond_stuhkreis_reshuffle"))
	b.waitFixture(20*time.Second, "the second cast", func(f *beyondBrowserFixtures) bool { return f.castTotal() == casts+1 })
	b.wait(20*time.Second, "the new seats", fmt.Sprintf(`()=>JSON.stringify([...document.querySelectorAll('.by-seat-name')].map(n=>n.textContent))===%s`, js(beyondBrowserJSON(t, fx.castNames()))))
	if got := page.MustEval(`()=>document.querySelectorAll('.by-msg').length`).Int(); got != 0 {
		t.Fatalf("Stuhkreis: the chat kept %d contributions of the old cast", got)
	}
	// A random topic is one of the ten.
	b.clickText(".by-stuhkreis .by-toolbar .by-btn", word("desktop.beyond_stuhkreis_topic_random"))
	if !page.MustEval(`()=>{const s=document.querySelector('.by-select.by-topic');return s.value!==''&&[...s.options].some(o=>o.value===s.value);}`).Bool() {
		t.Fatal("Stuhkreis: the random topic is not one of the list")
	}

	// A start that the server refuses: the note is a fixed sentence, the run does not begin.
	fx.with(func(f *beyondBrowserFixtures) { f.busyNext = true })
	b.clickText(".by-stuhkreis .by-toolbar .by-btn-primary", word("desktop.beyond_start"))
	b.wait(20*time.Second, "the busy note", fmt.Sprintf(`()=>document.querySelector('.by-stuhkreis > .by-hint').textContent===%s`, js(word("desktop.beyond_error_busy"))))
	b.same("the controls after the refusal", `()=>{const bar=document.querySelector('.by-stuhkreis .by-toolbar');const start=bar.querySelector('.by-btn-primary');return JSON.stringify([start.disabled,start.textContent,document.querySelector('.by-run-status').textContent,document.querySelectorAll('.by-msg').length]);}`,
		[]any{false, word("desktop.beyond_start"), "", 0})

	// The first run: one speaker thinks, speaks, the next one thinks, then the user stops it. The fixture is
	// gated, so every step waits for the test instead of the client's poll clock.
	fx.with(func(f *beyondBrowserFixtures) { f.turns = 3; f.gated = true; f.armed = 0 })
	seat0, seat1 := fx.seat(0), fx.seat(1)
	b.clickText(".by-stuhkreis .by-toolbar .by-btn-primary", word("desktop.beyond_start"))
	fx.release(1)
	b.wait(30*time.Second, "the first speaker thinks", fmt.Sprintf(`()=>document.querySelector('.by-thinking').textContent===%s&&document.querySelector('.by-seat[data-seat="0"]').classList.contains('is-active')&&document.querySelector('.by-run-status').textContent===%s`,
		js(beyondBrowserFill(word("desktop.beyond_stuhkreis_thinking"), map[string]string{"name": seat0.Name})), js(status("running", ""))))
	b.click(`.by-stuhkreis .by-tempo [data-tempo="4"]`)
	fx.release(1)
	if !page.MustEval(`()=>document.querySelector('.by-stuhkreis .by-tempo [data-tempo="4"]').getAttribute('aria-pressed')==='true'&&document.querySelector('.by-stuhkreis .by-tempo [data-tempo="1"]').getAttribute('aria-pressed')==='false'`).Bool() {
		t.Fatal("Stuhkreis: the tempo did not switch to 4x")
	}
	b.wait(30*time.Second, "the first contribution", `()=>document.querySelectorAll('.by-msg').length===1`)
	b.same("the head of the first contribution", `()=>{const m=document.querySelector('.by-msg');return JSON.stringify([m.dataset.seat,m.querySelector('.by-msg-name').textContent,m.querySelector('.by-msg-mood').textContent,m.querySelector('.by-msg-to').textContent]);}`,
		[]string{"0", seat0.Name, word("desktop.beyond_mood_amused"), beyondBrowserFill(word("desktop.beyond_stuhkreis_addressed"), map[string]string{"name": seat1.Name})})
	b.wait(20*time.Second, "the typing animation", fmt.Sprintf(`()=>window.__byTyped.some(n=>n>0&&n<%d)&&document.querySelector('.by-seat[data-seat="0"]').classList.contains('is-active')`, full))
	b.wait(30*time.Second, "the finished text", fmt.Sprintf(`()=>document.querySelector('.by-msg-text').textContent.length===%d`, full))
	if got := page.MustEval(`()=>document.querySelector('.by-msg-text').textContent`).Str(); got != beyondBrowserTurnTexts[0] {
		t.Fatalf("Stuhkreis: the first contribution is %q", got)
	}
	b.same("the turn counter", `()=>JSON.stringify(document.querySelector('.by-turns').textContent)`,
		beyondBrowserFill(word("desktop.beyond_stuhkreis_turns"), map[string]string{"count": "1", "max": strconv.Itoa(beyondBrowserMaxTurns)}))
	b.same("the mood of the seat", `()=>JSON.stringify(document.querySelector('.by-seat[data-seat="0"] .by-seat-mood').textContent)`, word("desktop.beyond_mood_amused"))
	fx.release(1)
	b.wait(30*time.Second, "the second speaker thinks", fmt.Sprintf(`()=>document.querySelector('.by-thinking').textContent===%s&&document.querySelector('.by-seat[data-seat="1"]').classList.contains('is-active')`,
		js(beyondBrowserFill(word("desktop.beyond_stuhkreis_thinking"), map[string]string{"name": seat1.Name}))))
	b.shot("stuhkreis-running-1280x800")
	b.clickText(".by-stuhkreis .by-toolbar .by-btn-primary", word("desktop.beyond_stop"))
	b.wait(30*time.Second, "the stopped run", fmt.Sprintf(`()=>document.querySelector('.by-run-status').textContent===%s`, js(status("stopped", "stopped"))))
	fx.with(func(f *beyondBrowserFixtures) { f.gated = false; f.armed = 0 })
	time.Sleep(2500 * time.Millisecond)
	b.same("the Stuhkreis after the stop", `()=>{const bar=document.querySelector('.by-stuhkreis .by-toolbar');const start=bar.querySelector('.by-btn-primary');return JSON.stringify([start.disabled,start.textContent,bar.querySelector('.by-select').disabled,document.querySelector('.by-thinking').textContent,document.querySelectorAll('.by-seat.is-active').length,document.querySelectorAll('.by-msg').length]);}`,
		[]any{false, word("desktop.beyond_start"), false, "", 0, 1})
	b.check("Stuhkreis stopped")
	b.shot("stuhkreis-stopped-1280x800")

	// ---- 3. Stuhkreis: a second run that ends, with a resync in the middle -----
	casts = fx.castTotal()
	b.clickText(".by-stuhkreis .by-toolbar .by-btn", word("desktop.beyond_stuhkreis_reshuffle"))
	b.waitFixture(20*time.Second, "the third cast", func(f *beyondBrowserFixtures) bool { return f.castTotal() == casts+1 })
	b.wait(20*time.Second, "the new seats", fmt.Sprintf(`()=>JSON.stringify([...document.querySelectorAll('.by-seat-name')].map(n=>n.textContent))===%s`, js(beyondBrowserJSON(t, fx.castNames()))))
	fx.with(func(f *beyondBrowserFixtures) { f.turns = 2; f.gated = true; f.armed = 0 })
	seat0, seat1 = fx.seat(0), fx.seat(1)
	b.clickText(".by-stuhkreis .by-toolbar .by-btn-primary", word("desktop.beyond_start"))
	fx.release(2)
	b.wait(40*time.Second, "the first contribution of the second run", `()=>document.querySelectorAll('.by-msg').length===1&&document.querySelectorAll('.by-msg-text')[0].textContent.length>0`)
	// The client fell behind: the next answer carries resync and the snapshot.
	fx.with(func(f *beyondBrowserFixtures) { f.resyncNext = true })
	fx.release(1)
	b.wait(40*time.Second, "the resync of the discussion", fmt.Sprintf(`()=>document.querySelectorAll('.by-msg').length===1&&document.querySelector('.by-thinking').textContent===%s&&document.querySelector('.by-turns').textContent===%s`,
		js(beyondBrowserFill(word("desktop.beyond_stuhkreis_thinking"), map[string]string{"name": seat1.Name})),
		js(beyondBrowserFill(word("desktop.beyond_stuhkreis_turns"), map[string]string{"count": "1", "max": strconv.Itoa(beyondBrowserMaxTurns)}))))
	fx.with(func(f *beyondBrowserFixtures) { f.gated = false; f.armed = 0 })
	b.wait(60*time.Second, "the end of the discussion", fmt.Sprintf(`()=>document.querySelector('.by-run-status').textContent===%s`, js(status("finished", "limit"))))
	b.wait(30*time.Second, "both contributions", fmt.Sprintf(`()=>{const n=[...document.querySelectorAll('.by-msg-text')];return n.length===2&&n[0].textContent===%s&&n[1].textContent===%s;}`,
		js(beyondBrowserTurnTexts[0]), js(beyondBrowserTurnTexts[1])))
	b.same("the transcript of the second run", `()=>JSON.stringify([...document.querySelectorAll('.by-msg')].map(m=>[m.dataset.seat,m.querySelector('.by-msg-name').textContent,m.querySelector('.by-msg-mood').textContent]))`,
		[][]string{{"0", seat0.Name, word("desktop.beyond_mood_amused")}, {"1", seat1.Name, word("desktop.beyond_mood_skeptical")}})
	b.same("the Stuhkreis after the end", `()=>{const bar=document.querySelector('.by-stuhkreis .by-toolbar');const start=bar.querySelector('.by-btn-primary');return JSON.stringify([start.disabled,start.textContent,document.querySelector('.by-thinking').textContent,document.querySelectorAll('.by-seat.is-active').length,document.querySelector('.by-turns').textContent]);}`,
		[]any{false, word("desktop.beyond_start"), "", 0, beyondBrowserFill(word("desktop.beyond_stuhkreis_turns"), map[string]string{"count": "2", "max": strconv.Itoa(beyondBrowserMaxTurns)})})
	b.check("Stuhkreis finished")

	// ---- 4. Robinson: the idle view and the first island -----------------------
	b.clickText(".by-header .by-btn-ghost", word("desktop.beyond_back"))
	b.wait(20*time.Second, "the start page again", `()=>!!document.querySelector('.by-app[data-view="home"]')`)
	b.card(word("desktop.beyond_home_robinson_title"))
	b.wait(20*time.Second, "the Robinson view", `()=>!!document.querySelector('.by-robinson')`)
	b.watch()
	script := fx.script(beyondBrowserSeedA)
	tools := len(robinson.ToolNames)
	terrains := fx.countKeys("desktop.beyond_terrain_")
	if terrains != 9 {
		t.Fatalf("Robinson: the table has %d terrain names, want 9", terrains)
	}
	b.same("the idle Robinson view", `()=>{const v=document.querySelector('.by-robinson');const idle=v.querySelector('.by-hint.by-idle');const bar=v.querySelector('.by-toolbar');const start=bar.querySelector('.by-btn-primary');return JSON.stringify([idle.hidden,idle.textContent,v.querySelector('.by-hud').hidden,start.disabled,start.textContent,v.querySelector('.by-seed').textContent,document.querySelectorAll('.by-tools .by-tool').length,document.querySelectorAll('.by-legend .by-legend-item').length,document.querySelectorAll('.by-places .by-place').length,bar.querySelector('.by-select').options.length,document.querySelectorAll('.by-tempo [data-tempo]').length,bar.querySelector('.by-select').options[0].textContent]);}`,
		[]any{false, word("desktop.beyond_robinson_idle"), true, false, word("desktop.beyond_start"), "", tools, terrains, 0, len(beyond.Personas) + 1, 3, word("desktop.beyond_robinson_persona_random")})
	b.shot("robinson-idle-1280x800")
	page.MustEval(`()=>{const Native=window.Audio;window.restoreIslandAudio=()=>{window.Audio=Native;};window.islandAudio=[];window.islandPlayed=[];
		window.Audio=function(url){const a=url?new Native(url):new Native();islandAudio.push(a);
			a.addEventListener('playing',()=>islandPlayed.push(a.src.split('/').pop()),{once:true});return a;};}`)
	b.click(".by-robinson .by-mix summary")
	b.wait(5*time.Second, "island mixer before playback", `()=>document.querySelectorAll('.by-mix input').length===3 &&
		document.querySelector('.by-mix [data-channel="music"]').getBoundingClientRect().width>0 && islandAudio.length===0`)
	b.click(".by-robinson .by-mix summary")

	// The diary stands above the log; the log, the tool list and the legend are folded, and their titles
	// are the buttons that open them.
	b.same("the diary above the log", `()=>{const side=document.querySelector('.by-robinson .by-side');const journal=side.querySelector('.by-side-journal'),log=side.querySelector('.by-side-log');return JSON.stringify([journal.querySelector('.by-side-title').textContent,log.querySelector('.by-side-toggle').textContent,journal.getBoundingClientRect().top<log.getBoundingClientRect().top]);}`,
		[]any{word("desktop.beyond_robinson_journal"), word("desktop.beyond_robinson_log"), true})
	b.same("the folded panels", `()=>{const t=[...document.querySelectorAll('.by-robinson .by-side-toggle')];return JSON.stringify(t.map(b=>[b.getAttribute('aria-expanded'),b.textContent,b.parentNode.querySelector('.by-side-body').hidden,getComputedStyle(b.parentNode.querySelector('.by-side-body')).display]));}`,
		[][]any{{"false", word("desktop.beyond_robinson_log"), true, "none"}, {"false", word("desktop.beyond_robinson_tools"), true, "none"}, {"false", word("desktop.beyond_robinson_legend"), true, "none"}})
	page.MustEval(`()=>{document.querySelectorAll('.by-robinson .by-side-toggle')[1].click();}`)
	b.same("the open tool list", `()=>{const t=document.querySelectorAll('.by-robinson .by-side-toggle')[1];const body=t.parentNode.querySelector('.by-side-body');return JSON.stringify([t.getAttribute('aria-expanded'),body.hidden,getComputedStyle(body).display,body.querySelectorAll('.by-tool').length]);}`,
		[]any{"true", false, "block", tools})
	page.MustEval(`()=>{document.querySelectorAll('.by-robinson .by-side-toggle')[1].click();}`)
	page.MustEval(`()=>{document.querySelectorAll('.by-robinson .by-side-toggle')[2].click();}`)
	b.same("the panels after the clicks", `()=>{const t=[...document.querySelectorAll('.by-robinson .by-side-toggle')];return JSON.stringify(t.map(b=>[b.getAttribute('aria-expanded'),b.parentNode.querySelector('.by-side-body').hidden,getComputedStyle(b.parentNode.querySelector('.by-side-body')).display]));}`,
		[][]any{{"false", true, "none"}, {"false", true, "none"}, {"true", false, "block"}})
	page.MustEval(`()=>{document.querySelectorAll('.by-robinson .by-side-toggle')[2].click();}`)

	page.MustEval(`(id)=>{const s=document.querySelector('.by-robinson .by-select');s.value=id;s.dispatchEvent(new Event('change'));}`, beyondBrowserPersona)
	// The run is held before the step that beats the fire out, so that the burning tile can be looked at.
	fx.with(func(f *beyondBrowserFixtures) { f.holdStep = script.fireStep + 1 })
	// Use a trusted pointer gesture so the browser permits audible playback.
	page.MustElement(".by-robinson .by-toolbar .by-btn-primary").MustClick()
	b.wait(40*time.Second, "the island", fmt.Sprintf(`()=>document.querySelector('.by-hint.by-idle').hidden&&document.querySelectorAll('.by-places .by-place').length===%d&&document.querySelector('.by-hud-time').textContent!==''&&document.querySelector('.by-run-status').textContent===%s`,
		len(script.world.Places), js(status("running", ""))))
	b.same("the seed label", `()=>JSON.stringify(document.querySelector('.by-seed').textContent)`, word("desktop.beyond_robinson_seed")+": "+strconv.FormatUint(script.seed, 10))
	size := page.MustEval(`()=>{const c=document.querySelector('canvas.by-canvas');const r=c.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]}`).Arr()
	if len(size) != 2 || size[0].Int() < 300 || size[1].Int() < 200 {
		t.Fatalf("Robinson: the canvas is %v, want at least 300x200", size)
	}
	colours := page.MustEval(`()=>{const c=document.querySelector('canvas.by-canvas');const x=document.createElement('canvas');x.width=64;x.height=48;const g=x.getContext('2d');g.drawImage(c,0,0,64,48);const d=g.getImageData(0,0,64,48).data,seen=new Set();for(let i=0;i<d.length;i+=4)seen.add(d[i]+','+d[i+1]+','+d[i+2]);return seen.size}`).Int()
	if colours < 8 {
		t.Fatalf("Robinson: the island is blank (%d distinct colours in a 64x48 sample)", colours)
	}
	b.wait(40*time.Second, "the walk animation", fmt.Sprintf(`()=>window.__byCaps.includes(%s)`, js(word("desktop.beyond_tool_walk_to"))))
	b.shot("robinson-walking-1280x800")
	b.wait(10*time.Second, "the island score and surf play together", `()=>['robinson.ogg','surf.ogg'].every(name=>islandPlayed.includes(name))`)
	b.click(`.by-robinson .by-tempo [data-tempo="4"]`)
	if !page.MustEval(`()=>document.querySelector('.by-robinson .by-tempo [data-tempo="4"]').getAttribute('aria-pressed')==='true'`).Bool() {
		t.Fatal("Robinson: the tempo did not switch to 4x")
	}
	picked := script.after(robinson.ToolPickUp, true)
	b.wait(40*time.Second, "the object in the hand", fmt.Sprintf(`()=>document.querySelector('.by-hud-hand-items').textContent===%s`, js(fx.hand(t, picked.Hand))))
	b.wait(40*time.Second, "the throw in the log", fmt.Sprintf(`()=>{const n=[...document.querySelectorAll('.by-log-item.by-log-action')].find(x=>x.querySelector('.by-log-tool').textContent.startsWith('throw('));return !!n&&!n.classList.contains('is-failed')&&n.querySelector('.by-log-ok')?.textContent===%s&&n.querySelector('.by-log-ignored')?.textContent===%s;}`,
		js(word("desktop.beyond_robinson_ok")), js(beyondBrowserFill(word("desktop.beyond_robinson_ignored"), map[string]string{"count": "1"}))))
	thrown := script.after(robinson.ToolThrow, true)
	b.wait(40*time.Second, "the hand is empty again", fmt.Sprintf(`()=>document.querySelector('.by-hud-hand-items').textContent===%s`, js(fx.hand(t, thrown.Hand))))

	// The client fell behind: the island is rebuilt from the snapshot, the log from the events of the answer.
	// The answer of the resync holds one step: its action in the log and its thought in the diary.
	runID := fx.lastRun(beyond.KindRobinson)
	fx.with(func(f *beyondBrowserFixtures) { f.resyncNext = true })
	b.waitFixture(30*time.Second, "the resync answer", func(f *beyondBrowserFixtures) bool { return f.resyncStep(runID) > 0 })
	resyncAt := fx.resyncStep(runID)
	resynced := script.stateAt(resyncAt)
	b.wait(30*time.Second, "the rebuilt island", fmt.Sprintf(`()=>document.querySelectorAll('.by-log-item').length===1&&document.querySelectorAll('.by-journal-item').length===1&&document.querySelector('.by-hud-time').textContent===%s&&document.querySelector('.by-hud-hand-items').textContent===%s`,
		js(beyondBrowserClock(resynced.Clock)), js(fx.hand(t, resynced.Hand))))
	b.same("the vitals after the resync", `()=>JSON.stringify(['hunger','thirst','energy','health'].map(n=>document.querySelector('.by-vital[data-vital="'+n+'"] .by-vital-value').textContent))`,
		[]string{beyondBrowserVital(resynced.Vitals.Hunger), beyondBrowserVital(resynced.Vitals.Thirst), beyondBrowserVital(resynced.Vitals.Energy), beyondBrowserVital(resynced.Vitals.Health)})

	// The wildfire: a tile next to the castaway burns, the tooltip names it, and the fire is gone once it is beaten out.
	burning := script.stateAt(script.fireStep + 1)
	b.wait(40*time.Second, "the burning tile", fmt.Sprintf(`()=>document.querySelector('.by-hud-time').textContent===%s`, js(beyondBrowserClock(burning.Clock))))
	// The view is zoomed in on the castaway, so the pointer looks for the burning tile around him: the
	// tip of the map names the tile under it.
	fireAt := page.MustEval(`(want)=>{const canvas=document.querySelector('canvas.by-canvas');const rect=canvas.getBoundingClientRect();const tip=document.querySelector('.by-tip');const cx=rect.left+rect.width/2,cy=rect.top+rect.height/2;for(let y=cy-260;y<=cy+260;y+=13){for(let x=cx-260;x<=cx+260;x+=13){canvas.dispatchEvent(new PointerEvent('pointermove',{clientX:x,clientY:y,bubbles:true}));if(!tip.hidden&&tip.textContent===want)return JSON.stringify({x:x,y:y});}}return '';}`, word("desktop.beyond_fire_tile")).Str()
	if fireAt == "" {
		t.Fatalf("Robinson: the burning tile is nowhere under the pointer; view: %s", b.dump())
	}
	var fire struct{ X, Y float64 }
	if err := json.Unmarshal([]byte(fireAt), &fire); err != nil {
		t.Fatalf("Robinson: the position of the burning tile: %v; view: %s", err, b.dump())
	}
	firePoint := proto.Point{X: fire.X, Y: fire.Y}
	if err := page.Mouse.MoveTo(firePoint); err != nil {
		t.Fatalf("Robinson: move the pointer over the burning tile: %v; view: %s", err, b.dump())
	}
	b.wait(20*time.Second, "the tooltip of the burning tile", fmt.Sprintf(`()=>{const t=document.querySelector('.by-tip');return !t.hidden&&t.textContent===%s;}`, js(word("desktop.beyond_fire_tile"))))
	b.shot("robinson-fire-1280x800")
	// The same live snapshot drives recipes, the diary and the observer's camera.
	b.click(".by-shop-tab")
	b.wait(15*time.Second, "the illustrated workshop", `()=>{
		const panel = document.querySelector('.by-workshop');
		const icons = [...panel.querySelectorAll('.by-recipe-icon')];
		return !panel.hidden && panel.querySelector('[data-recipe="fish_trap"]') &&
			panel.querySelectorAll('.by-benefit').length === 8 &&
			panel.querySelector('[data-recipe="fish_stew"] .by-benefit')?.textContent.includes('+75') &&
			icons.length === 18 && icons.every(c => c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v => v));
	}`)
	b.shot("robinson-workshop-1280x800")
	page.MustEval(`()=>{
		const panel = document.querySelector('.by-workshop');
		const trap = panel.querySelector('[data-recipe="fish_trap"]');
		panel.scrollTop += trap.getBoundingClientRect().top - panel.getBoundingClientRect().top;
	}`)
	b.shot("robinson-camp-1280x800")
	b.click(".by-side-journal .by-side-title")
	b.click(".by-camera-button:last-child")
	b.same("camera centered at maximum zoom", `()=>JSON.stringify([document.querySelector('.by-camera-button:nth-child(3)').disabled, document.querySelector('.by-journal').hidden])`, []bool{true, false})
	b.click(".by-camera-button:nth-child(2)")
	b.same("camera reset to whole island", `()=>JSON.stringify(document.querySelector('.by-camera-button').disabled)`, true)
	if err := page.Mouse.MoveTo(proto.Point{X: 2, Y: 2}); err != nil {
		t.Fatalf("Robinson: move the pointer off the map: %v; view: %s", err, b.dump())
	}
	fx.with(func(f *beyondBrowserFixtures) { f.holdOpen, f.holdStep = true, 0 })
	b.wait(40*time.Second, "the fire beaten out", fmt.Sprintf(`()=>{const n=[...document.querySelectorAll('.by-log-item.by-log-action')].find(x=>x.querySelector('.by-log-tool').textContent.startsWith('extinguish('));return !!n&&!n.classList.contains('is-failed')&&n.querySelector('.by-log-ok')?.textContent===%s;}`,
		js(word("desktop.beyond_robinson_ok"))))

	// The torch the castaway made of stick, frond and vine is in its hand, drawn from the crafted sheet.
	crafted := script.after(robinson.ToolCraft, true)
	b.wait(40*time.Second, "the torch in the hand", fmt.Sprintf(`()=>document.querySelector('.by-hud-hand-items').textContent===%s`, js(fx.hand(t, crafted.Hand))))
	if !page.MustEval(`()=>document.querySelector('.by-hud-hand-items').textContent.length>0`).Bool() {
		t.Fatalf("Robinson: the hand shows no torch: %s", b.dump())
	}

	// The run ends by its limit; the last state of the island is on screen.
	b.wait(120*time.Second, "the end of the run", fmt.Sprintf(`()=>document.querySelector('.by-run-status').textContent===%s`, js(robinsonStatus("finished", "limit"))))
	final := script.stateAt(len(script.steps))
	b.wait(40*time.Second, "the final island", fmt.Sprintf(`()=>document.querySelector('.by-hud-time').textContent===%s&&document.querySelector('.by-hud-day').textContent===%s&&document.querySelector('.by-hud-hand-items').textContent===%s&&document.querySelector('.by-caption').textContent===''&&document.querySelector('.by-hud-night').hidden===%v`,
		js(beyondBrowserClock(final.Clock)), js(fx.day(t, final.Clock.Day)), js(fx.hand(t, final.Hand)), !beyondBrowserIsNight(final.Clock)))
	b.same("the vitals at the end", `()=>JSON.stringify(['hunger','thirst','energy','health'].map(n=>document.querySelector('.by-vital[data-vital="'+n+'"] .by-vital-value').textContent))`,
		[]string{beyondBrowserVital(final.Vitals.Hunger), beyondBrowserVital(final.Vitals.Thirst), beyondBrowserVital(final.Vitals.Energy), beyondBrowserVital(final.Vitals.Health)})
	// The weather, the felt temperature and the conditions of the agent are chips of text.
	tempText, tempLevel := fx.tempChip(t, final.Temp, final.Felt)
	b.same("the weather and the temperature", `()=>JSON.stringify([document.querySelector('.by-chip-weather').textContent,document.querySelector('.by-chip-temp').textContent,document.querySelector('.by-chip-temp').dataset.level,document.querySelector('.by-chip-status').hidden])`,
		[]any{fx.weatherChip(t, final.Weather), tempText, tempLevel, len(final.Status) == 0})
	b.wait(30*time.Second, "the failed action in the log", fmt.Sprintf(`()=>{const n=[...document.querySelectorAll('.by-log-item.by-log-action.is-failed')];return n.length===1&&n[0].querySelector('.by-log-tool').textContent.startsWith('walk_to(')&&n[0].querySelector('.by-log-error')?.textContent===%s&&n[0].querySelector('.by-log-ok')?.textContent===%s;}`,
		js(word("desktop.beyond_err_unreachable")), js(word("desktop.beyond_robinson_failed"))))
	// The log holds what the agent did, the diary what it thought: both have one entry per step.
	wantEntries := len(script.steps) - resyncAt + 1
	if got := page.MustEval(`()=>document.querySelectorAll('.by-log-item').length`).Int(); got != wantEntries {
		t.Fatalf("Robinson: the log has %d entries after the resync at step %d, want %d", got, resyncAt, wantEntries)
	}
	if got := page.MustEval(`()=>document.querySelectorAll('.by-journal-item').length`).Int(); got != wantEntries {
		t.Fatalf("Robinson: the diary has %d thoughts after the resync at step %d, want %d", got, resyncAt, wantEntries)
	}
	b.same("the last entries of the log", `()=>{const n=[...document.querySelectorAll('.by-log-item')];const last=n[n.length-1],prev=n[n.length-2];return JSON.stringify([prev.querySelector('.by-log-tool').textContent.startsWith('walk_to('),prev.querySelector('.by-log-error')?.textContent,last.querySelector('.by-log-tool').textContent,last.querySelector('.by-log-ok').textContent]);}`,
		[]any{true, word("desktop.beyond_err_unreachable"), "rest(minutes=60)", word("desktop.beyond_robinson_ok")})
	b.same("the last thought of the diary", `()=>{const n=[...document.querySelectorAll('.by-journal-item')];const last=n[n.length-1];return JSON.stringify([last.querySelector('.by-journal-text').textContent]);}`,
		[]any{beyondBrowserThoughts[robinson.ToolRest]})
	// The diary tells in plain text what the agent did: the hole it dug, the fire it lit and beat out,
	// the torch it made. Every step that succeeded has its line; the step that failed has none.
	diary := page.MustEval(`()=>[...document.querySelectorAll('.by-journal-action')].map(n=>n.textContent)`).Arr()
	lines := make([]string, 0, len(diary))
	for _, line := range diary {
		lines = append(lines, line.Str())
	}
	tail := script.steps[len(script.steps)-wantEntries:]
	okSteps := 0
	for _, step := range tail {
		for _, ev := range step.events {
			if ev.Type != "action" {
				continue
			}
			if ev.Data["ok"] == true {
				okSteps++
			}
		}
	}
	if len(lines) != okSteps {
		t.Fatalf("Robinson: the diary holds %d actions, want %d", len(lines), okSteps)
	}
	digArgs, ok := script.actionArgs(robinson.ToolDig)
	if !ok || digArgs.X == nil || digArgs.Y == nil {
		t.Fatal("Robinson: the script digs nowhere")
	}
	fireArgs, ok := script.actionArgs(robinson.ToolExtinguish)
	if !ok || fireArgs.X == nil || fireArgs.Y == nil {
		t.Fatal("Robinson: the script beats out no fire")
	}
	for _, want := range []string{
		beyondBrowserFill(word("desktop.beyond_action_dig"), map[string]string{"x": strconv.Itoa(*digArgs.X), "y": strconv.Itoa(*digArgs.Y)}),
		beyondBrowserFill(word("desktop.beyond_action_extinguish"), map[string]string{"x": strconv.Itoa(*fireArgs.X), "y": strconv.Itoa(*fireArgs.Y)}),
		beyondBrowserFill(word("desktop.beyond_action_craft"), map[string]string{"object": word("desktop.beyond_obj_torch")}),
		word("desktop.beyond_action_light_fire"),
	} {
		found := false
		for _, got := range lines {
			if got == want {
				found = true
				break
			}
		}
		if !found {
			t.Fatalf("Robinson: the diary does not tell %q: %v", want, lines)
		}
	}
	b.same("the controls after the end", `()=>{const bar=document.querySelector('.by-robinson .by-toolbar');const start=bar.querySelector('.by-btn-primary');return JSON.stringify([start.disabled,start.textContent,bar.querySelector('.by-select').disabled]);}`,
		[]any{false, word("desktop.beyond_start"), false})
	b.check("Robinson finished")
	b.wait(10*time.Second, "island sound cleanup", `()=>islandAudio.every(a=>a.paused&&!a.hasAttribute('src'))`)
	// A step already included in the resync snapshot must never play again.
	for tool, clip := range map[string]string{robinson.ToolDig: "dig.ogg", robinson.ToolCraft: "craft.ogg", robinson.ToolLightFire: "fire.ogg"} {
		want := 1
		if script.stepIndex(tool, true)+1 == resyncAt {
			want = 0
		}
		b.same("live island effect "+clip, fmt.Sprintf(`()=>JSON.stringify(islandPlayed.filter(name=>name===%s).length)`, js(clip)), want)
	}

	// The steps of the run are counted in the head, and the button fills them up: the run goes on where
	// it stopped.
	b.same("the steps of the run", `()=>JSON.stringify([document.querySelector('.by-hud-steps-value').textContent,document.querySelector('.by-hud-steps .by-btn-small').disabled])`,
		[]any{beyondBrowserFill(word("desktop.beyond_robinson_steps_count"), map[string]string{"steps": strconv.Itoa(len(script.steps) - 1), "budget": strconv.Itoa(beyondBrowserStepBudget)}), false})
	entries := page.MustEval(`()=>document.querySelectorAll('.by-log-item').length`).Int()
	b.click(".by-hud-steps .by-btn-small")
	b.wait(30*time.Second, "the note of the refill", fmt.Sprintf(`()=>document.querySelector('.by-robinson > .by-hint').textContent===%s`, js(word("desktop.beyond_robinson_refill_done"))))
	b.wait(30*time.Second, "the filled up steps", `()=>document.querySelector('.by-hud-steps-value').textContent.indexOf('/ 2500')>=0`)
	b.wait(60*time.Second, "the run goes on", fmt.Sprintf(`()=>document.querySelectorAll('.by-log-item').length===%d`, entries+2))
	b.wait(60*time.Second, "the end of the run again", fmt.Sprintf(`()=>document.querySelector('.by-run-status').textContent===%s`, js(robinsonStatus("finished", "limit"))))
	b.shot("robinson-refill-1280x800")
	b.wait(10*time.Second, "refill resumes and releases both loops", `()=>islandAudio.filter(a=>a.loop).length===4 &&
		islandAudio.every(a=>a.paused&&!a.hasAttribute('src'))`)
	b.check("Robinson refilled")

	// ---- 4b. The renderer on its own: zoom, pan and what a pointer hits ----
	// A second renderer on a canvas of its own, so that the geometry can be read without the view around it.
	mapJSON := page.MustEval(`async (snap) => {
		const out = {};
		const c = document.createElement('canvas');
		c.style.cssText = 'position:fixed;left:0;top:0;width:800px;height:560px;z-index:2147483647;';
		document.body.appendChild(c);
		const r = Beyond.robinsonRender.create(c);
		const world = Beyond.robinsonWorld.create(snap);
		r.setWorld(world);
		const s = r.state;
		out.tile = s.tile;
		out.layer1 = s.layer.width * s.layer.height;
		// The world point under the pointer stays where it is while the zoom changes.
		const wx = (400 - s.ox) / s.tile;
		const wy = (280 - s.oy) / s.tile;
		r.zoomAt(400, 280, 2);
		out.tile2 = s.tile;
		out.drift = Math.abs((400 - s.ox) / s.tile - wx) + Math.abs((280 - s.oy) / s.tile - wy);
		// The pan is limited: a quarter of the island stays in the canvas, whichever way it is dragged.
		const overlap = () => [Math.min(s.ox + s.tile * world.width, s.cw) - Math.max(s.ox, 0), Math.min(s.oy + s.tile * world.height, s.ch) - Math.max(s.oy, 0)];
		out.keepX = Math.min(s.tile * world.width, s.cw) * 0.25;
		out.keepY = Math.min(s.tile * world.height, s.ch) * 0.25;
		r.panBy(5000, 5000);
		[out.keepRight, out.keepBottom] = overlap();
		r.panBy(-10000, -10000);
		[out.keepLeft, out.keepTop] = overlap();
		// The widest zoom on a display with twice the pixels keeps the terrain layer inside its budget.
		Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });
		r.zoomAt(400, 280, 100);
		await new Promise((res) => setTimeout(res, 300));
		out.zoomMax = s.zoom;
		out.tileMax = s.tile;
		out.layerTile = s.layerTile;
		out.layerMax = s.layer.width * s.layer.height;
		delete window.devicePixelRatio;
		r.resetView();
		out.tileReset = s.tile;
		out.panReset = [s.panX, s.panY];
		// pick() answers what draw() paints: the figure, decoration, an object, and the two placeholders.
		const at = (x, y, lift) => ({ x: s.ox + (x + 0.5) * s.tile, y: s.oy + (y + 1) * s.tile - lift * s.tile });
		const anchor = r.agentAnchor(null);
		out.agent = r.pick(anchor.x, anchor.top + 0.1 * s.tile, null);
		out.outside = r.pick(-40, -40, null);
		let deco = null;
		for (const d of world.deco) {
			const p = at(d.x + d.dx, d.y + d.dy, 0.2);
			const hit = r.pick(p.x, p.y, null);
			if (hit && hit.kind === 'deco' && hit.name === d.kind) { deco = hit; break; }
		}
		out.deco = deco;
		let object = null;
		for (const o of world.objects.values()) {
			if (o.carried || o.stack) continue;
			const p = at(o.x, o.y, 0.2);
			const hit = r.pick(p.x, p.y, null);
			if (!hit || hit.kind !== 'object' || hit.name !== o.type) continue;
			// Alone on its tile: without it nothing is hit there, so what the two tests below see is only about it.
			world.objects.delete(o.id);
			const alone = !r.pick(p.x, p.y, null);
			world.objects.set(o.id, o);
			if (!alone) continue;
			object = { id: o.id, type: o.type, p: p };
			break;
		}
		out.object = object ? { kind: 'object', name: object.type } : null;
		if (object) {
			const o = world.objects.get(object.id);
			o.carried = true;
			out.carried = r.pick(object.p.x, object.p.y, null);
			o.carried = false;
			out.hiddenHit = r.pick(object.p.x, object.p.y, { hidden: new Set([object.id]) });
		}
		let free = null;
		for (let y = 0; y < world.height && !free; y++) {
			for (let x = 0; x < world.width && !free; x++) {
				const p = at(x, y, 0.2);
				if (!r.pick(p.x, p.y, null)) free = { x: x, y: y, p: p };
			}
		}
		if (free) {
			world.objects.set(9001, { id: 9001, type: 'root', x: free.x, y: free.y });
			out.root = r.pick(free.p.x, free.p.y, null);
			world.structures.set(9002, { id: 9002, kind: 'cairn', x: free.x, y: free.y });
			out.cairn = r.pick(free.p.x, free.p.y, null);
			// A tile that burns is hit as fire; without the fire the tile is free again.
			world.objects.delete(9001);
			world.structures.delete(9002);
			world.fires = [{ x: free.x, y: free.y, minutes: 30 }];
			out.fire = r.pick(free.p.x, free.p.y, null);
			world.fires = [];
			out.fireGone = r.pick(free.p.x, free.p.y, null);
		}
		// The sharks of the wreck are hit as sharks: they swim in the water of their range.
		let shark = null;
		let sharkTile = null;
		for (const s of world.structures.values()) {
			if (s.kind !== 'wreck') continue;
			for (let dy = -3; dy <= 3 && !shark; dy++) {
				for (let dx = -3; dx <= 3 && !shark; dx++) {
					const x = s.x + dx;
					const y = s.y + dy;
					if (Beyond.robinsonWorld.terrainAt(world, x, y) !== 1) continue;
					// Only the tiles that carry a fin answer; the things of the wreck lie in the same water.
					let busy = false;
					for (const o of world.objects.values()) {
						if (!o.carried && o.x === x && o.y === y) { busy = true; break; }
					}
					if (busy) continue;
					const p = at(x, y, 0.5);
					const hit = r.pick(p.x, p.y, null);
					if (hit && hit.kind === 'shark') {
						shark = { kind: 'shark', name: hit.name };
						sharkTile = { x: x, y: y };
					}
				}
			}
		}
		out.shark = shark;
		// A thing that lies in the water of the sharks keeps its own name.
		if (sharkTile) {
			const p = at(sharkTile.x, sharkTile.y, 0.4);
			world.objects.set(9003, { id: 9003, type: 'root', x: sharkTile.x, y: sharkTile.y });
			out.sharkObject = r.pick(p.x, p.y, null);
			world.objects.delete(9003);
		}
		// A dug tile is a hole in the ground: the tile is painted darker than it was.
		let hole = null;
		for (let y = 0; y < world.height && !hole; y++) {
			for (let x = 0; x < world.width && !hole; x++) {
				const t = Beyond.robinsonWorld.terrainAt(world, x, y);
				if (t < 2 || t === 6 || t === 7) continue;
				if (x === world.agent.x && y === world.agent.y) continue;
				let busy = false;
				for (const o of world.objects.values()) {
					if (!o.carried && o.x === x && o.y === y) { busy = true; break; }
				}
				if (busy) continue;
				for (const d of world.deco) {
					if (Math.abs(d.x - x) <= 1 && Math.abs(d.y - y) <= 1) { busy = true; break; }
				}
				if (busy) continue;
				for (const st of world.structures.values()) {
					if (st.x === x && st.y === y) { busy = true; break; }
				}
				if (busy) continue;
				hole = { x: x, y: y };
			}
		}
		out.holeTile = hole;
		if (hole) {
			r.draw(0, null);
			const before = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
			world.dug = [hole];
			r.draw(0, null);
			const after = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
			let changed = 0;
			for (let i = 0; i < before.length; i += 4) {
				if (before[i] !== after[i] || before[i + 1] !== after[i + 1] || before[i + 2] !== after[i + 2]) changed++;
			}
			out.holePixels = changed;
		}
		// The mountain of the island: a terrain of its own on one side of the island, and the layer
		// paints it like the other grounds.
		let mountain = null;
		let mountains = 0;
		for (let y = 0; y < world.height; y++) {
			for (let x = 0; x < world.width; x++) {
				if (Beyond.robinsonWorld.terrainAt(world, x, y) !== 8) continue;
				mountains++;
				if (!mountain) mountain = { x: x, y: y };
			}
		}
		out.mountain = mountain;
		out.mountains = mountains;
		// The coast of the island is round: the corner of a land tile that looks to the water belongs
		// to the water, while the middle of the tile keeps the ground.
		const corners = [
			{ n1: [0, -1], n2: [-1, 0], at: [0, 0] },
			{ n1: [0, -1], n2: [1, 0], at: [1, 0] },
			{ n1: [1, 0], n2: [0, 1], at: [1, 1] },
			{ n1: [-1, 0], n2: [0, 1], at: [0, 1] }
		];
		const lt = Math.max(1, Math.round(s.layerTile * s.dpr));
		const lctx = s.layer.getContext('2d');
		const sea = (px, py) => {
			const d = lctx.getImageData(px, py, 1, 1).data;
			return d[2] > d[0] + 20 ? 1 : 0;
		};
		let coast = null;
		for (let y = 0; y < world.height && !coast; y++) {
			for (let x = 0; x < world.width && !coast; x++) {
				const t = Beyond.robinsonWorld.terrainAt(world, x, y);
				if (t < 2 || t > 5) continue;
				for (const co of corners) {
					const w1 = Beyond.robinsonWorld.terrainAt(world, x + co.n1[0], y + co.n1[1]) <= 1;
					const w2 = Beyond.robinsonWorld.terrainAt(world, x + co.n2[0], y + co.n2[1]) <= 1;
					if (!w1 || !w2) continue;
					const cx = x * lt + (co.at[0] ? lt - 4 : 0);
					const cy = y * lt + (co.at[1] ? lt - 4 : 0);
					const mx = x * lt + Math.floor(lt / 2) - 2;
					const my = y * lt + Math.floor(lt / 2) - 2;
					let blue = 0;
					for (let dy = 0; dy < 4; dy++) {
						for (let dx = 0; dx < 4; dx++) {
							blue += sea(cx + dx, cy + dy);
						}
					}
					let land = 0;
					for (let dy = 0; dy < 4; dy++) {
						for (let dx = 0; dx < 4; dx++) {
							land += sea(mx + dx, my + dy);
						}
					}
					coast = { blue: blue, land: land };
					break;
				}
			}
		}
		out.coast = coast;
		// Every rendered shark fin sits over open shallow water, never on sand.
		const sharkTiles = r.sharkTiles();
		let sharkDry = 0;
		let sharkChecked = 0;
		for (const st of sharkTiles) {
			const pos = r.sharkWorldPos(st, 0, true);
			if (!pos) continue;
			sharkChecked++;
			const px0 = Math.max(0, Math.min(s.layer.width - 1, Math.round(pos.x * lt)));
			const py0 = Math.max(0, Math.min(s.layer.height - 1, Math.round(pos.y * lt)));
			const pyBase = Math.max(0, Math.min(s.layer.height - 1, Math.round((pos.y + 0.16) * lt)));
			if (!sea(px0, py0) || !sea(px0, pyBase)) sharkDry++;
		}
		out.sharkWater = { checked: sharkChecked, dry: sharkDry };
		// The spray at the shore: the foam breaks and falls back. The water moves on its own, the
		// spray adds its own movement to it.
		out.shoreTiles = s.shore.length;
		out.reduced = Beyond.core.reducedMotion();
		const moved = (keep) => {
			const shore = s.shore;
			if (!keep) s.shore = [];
			r.draw(0, null);
			const a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
			r.draw(2400, null);
			const b = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
			s.shore = shore;
			let changed = 0;
			for (let i = 0; i < a.length; i += 4) {
				if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) changed++;
			}
			return changed;
		};
		out.sprayMoved = moved(true) - moved(false);
		// The death: the castaway lies where he fell, the blood around him and the frames of the fall
		// move while he goes down. Without the death his tile stays as it was.
		r.draw(0, null);
		const alivePixels = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
		world.agent.dead = true;
		world.agent.cause = 'sharks';
		r.draw(0, null);
		const deadPixels = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
		out.corpsePixels = 0;
		for (let i = 0; i < alivePixels.length; i += 4) {
			if (alivePixels[i] !== deadPixels[i] || alivePixels[i + 1] !== deadPixels[i + 1] || alivePixels[i + 2] !== deadPixels[i + 2]) out.corpsePixels++;
		}
		// The fall: the first and the last frame of the collapse are not the same.
		const fall = { death: { cause: 'sharks', x: world.agent.x, y: world.agent.y, p: 0 }, deathAt: 0 };
		r.draw(0, fall);
		const fallFirst = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
		fall.death.p = 0.99;
		r.draw(0, fall);
		const fallLast = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
		out.fallPixels = 0;
		for (let i = 0; i < fallFirst.length; i += 4) {
			if (fallFirst[i] !== fallLast[i] || fallFirst[i + 1] !== fallLast[i + 1] || fallFirst[i + 2] !== fallLast[i + 2]) out.fallPixels++;
		}
		// The picture for a human look: the body of the dead castaway in the middle of the map.
		r.setZoom(4);
		r.centerOnAgent(world.agent.x, world.agent.y);
		r.draw(0, null);
		c.id = 'by-death-scene';
		// The log names the cause of the death in one sentence.
		const T = Beyond.i18n.make({ t: (k, v) => window.t(k, v) });
		out.deathSentence = Beyond.robinsonLog.factText(T, { kind: 'death', type: 'sharks' });
		r.destroy();
		return JSON.stringify(out);
	}`, script.initial).Str()
	var mapState struct {
		Tile        int            `json:"tile"`
		Layer1      int            `json:"layer1"`
		Tile2       int            `json:"tile2"`
		Drift       float64        `json:"drift"`
		KeepX       float64        `json:"keepX"`
		KeepY       float64        `json:"keepY"`
		KeepRight   float64        `json:"keepRight"`
		KeepBottom  float64        `json:"keepBottom"`
		KeepLeft    float64        `json:"keepLeft"`
		KeepTop     float64        `json:"keepTop"`
		ZoomMax     float64        `json:"zoomMax"`
		TileMax     int            `json:"tileMax"`
		LayerTile   int            `json:"layerTile"`
		LayerMax    int            `json:"layerMax"`
		TileReset   int            `json:"tileReset"`
		PanReset    [2]int         `json:"panReset"`
		Agent       map[string]any `json:"agent"`
		Outside     map[string]any `json:"outside"`
		Deco        map[string]any `json:"deco"`
		Object      map[string]any `json:"object"`
		Carried     map[string]any `json:"carried"`
		HiddenHit   map[string]any `json:"hiddenHit"`
		Root        map[string]any `json:"root"`
		Cairn       map[string]any `json:"cairn"`
		Fire        map[string]any `json:"fire"`
		FireGone    map[string]any `json:"fireGone"`
		Shark       map[string]any `json:"shark"`
		SharkObject map[string]any `json:"sharkObject"`
		HoleTile    map[string]any `json:"holeTile"`
		HolePixels  int            `json:"holePixels"`
		Mountain    map[string]any `json:"mountain"`
		Mountains   int            `json:"mountains"`
		Coast       struct {
			Blue int `json:"blue"`
			Land int `json:"land"`
		} `json:"coast"`
		SharkWater struct {
			Checked int `json:"checked"`
			Dry     int `json:"dry"`
		} `json:"sharkWater"`
		ShoreTiles int    `json:"shoreTiles"`
		Reduced    bool   `json:"reduced"`
		SprayMoved int    `json:"sprayMoved"`
		CorpsePx   int    `json:"corpsePixels"`
		FallPx     int    `json:"fallPixels"`
		DeathText  string `json:"deathSentence"`
	}
	if err := json.Unmarshal([]byte(mapJSON), &mapState); err != nil {
		t.Fatalf("Robinson: the state of the renderer is not readable: %v (%s)", err, mapJSON)
	}
	if mapState.Tile != 20 || mapState.Tile2 != 40 || mapState.TileMax != 80 || mapState.TileReset != 20 || mapState.ZoomMax != 4 || mapState.PanReset != [2]int{0, 0} {
		t.Fatalf("Robinson: the renderer is at tile %d, %d after one zoom, %d and zoom %v at the end, %d and %v after the reset; want 20, 40, 80, 4, 20, [0 0]",
			mapState.Tile, mapState.Tile2, mapState.TileMax, mapState.ZoomMax, mapState.TileReset, mapState.PanReset)
	}
	if mapState.Drift > 0.06 {
		t.Fatalf("Robinson: the world point under the pointer moved by %.3f tiles while zooming", mapState.Drift)
	}
	if mapState.KeepRight != mapState.KeepX || mapState.KeepLeft != mapState.KeepX || mapState.KeepBottom != mapState.KeepY || mapState.KeepTop != mapState.KeepY {
		t.Fatalf("Robinson: the pan limit keeps %.0f/%.0f of the island to the right, %.0f/%.0f to the left, %.0f/%.0f at the bottom and %.0f/%.0f at the top",
			mapState.KeepRight, mapState.KeepX, mapState.KeepLeft, mapState.KeepX, mapState.KeepBottom, mapState.KeepY, mapState.KeepTop, mapState.KeepY)
	}
	if mapState.Layer1 > 9e6 || mapState.LayerMax > 9e6 || mapState.LayerTile > mapState.TileMax {
		t.Fatalf("Robinson: the terrain layer has %d pixels at 1x and %d at the widest zoom (tile %d of %d), the budget is 9000000",
			mapState.Layer1, mapState.LayerMax, mapState.LayerTile, mapState.TileMax)
	}
	mapHit := func(label string, got map[string]any, kind, name string) {
		t.Helper()
		if got == nil || got["kind"] != kind || got["name"] != name {
			t.Fatalf("Robinson: %s is hit as %v, want %s/%s", label, got, kind, name)
		}
	}
	mapHit("the figure", mapState.Agent, "agent", "")
	if mapState.Outside != nil {
		t.Fatalf("Robinson: a point outside the canvas is hit as %v", mapState.Outside)
	}
	if mapState.Deco == nil || mapState.Deco["kind"] != "deco" {
		t.Fatalf("Robinson: no decoration is hit where it stands: %v", mapState.Deco)
	}
	if mapState.Object == nil || mapState.Object["kind"] != "object" {
		t.Fatalf("Robinson: no object is hit where it lies: %v", mapState.Object)
	}
	if mapState.Carried != nil || mapState.HiddenHit != nil {
		t.Fatalf("Robinson: an object draw() leaves out is still hit: carried %v, hidden %v", mapState.Carried, mapState.HiddenHit)
	}
	mapHit("the root without a sprite", mapState.Root, "object", "root")
	mapHit("the cairn without a sprite", mapState.Cairn, "structure", "cairn")
	mapHit("the tile that burns", mapState.Fire, "fire", "fire")
	mapHit("the shark of the wreck", mapState.Shark, "shark", "shark")
	mapHit("the thing in the water of the sharks", mapState.SharkObject, "object", "root")
	if mapState.HoleTile == nil {
		t.Fatal("Robinson: the island has no tile to dig a hole into")
	}
	if mapState.HolePixels < 50 {
		t.Fatalf("Robinson: the hole of the dug tile is not painted (%d pixels changed)", mapState.HolePixels)
	}
	if mapState.FireGone != nil {
		t.Fatalf("Robinson: the tile is still hit as %v after the fire is out", mapState.FireGone)
	}
	if mapState.Mountains < 1 || mapState.Mountain == nil {
		t.Fatalf("Robinson: the island of the test has no mountain (%d tiles)", mapState.Mountains)
	}
	if mapState.Coast.Blue < 6 || mapState.Coast.Land != 0 {
		t.Fatalf("Robinson: the coast of the island is not round: %d pixels of the water in the corner of the land, %d in its middle",
			mapState.Coast.Blue, mapState.Coast.Land)
	}
	if mapState.SharkWater.Checked < 1 || mapState.SharkWater.Dry != 0 {
		t.Fatalf("Robinson: shark fins placed on non-water ground: %d dry of %d checked",
			mapState.SharkWater.Dry, mapState.SharkWater.Checked)
	}
	if mapState.ShoreTiles < 1 {
		t.Fatal("Robinson: the island of the test has no shore for the spray")
	}
	if !mapState.Reduced && mapState.SprayMoved < 200 {
		t.Fatalf("Robinson: the spray at the shore does not move (%d pixels)", mapState.SprayMoved)
	}
	if mapState.CorpsePx < 40 {
		t.Fatalf("Robinson: the body of the dead castaway is not drawn (%d pixels)", mapState.CorpsePx)
	}
	if mapState.FallPx < 40 {
		t.Fatalf("Robinson: the fall of the dead castaway does not move (%d pixels)", mapState.FallPx)
	}
	if mapState.DeathText != word("desktop.beyond_death_sharks") {
		t.Fatalf("Robinson: the log says %q about the death, want %q", mapState.DeathText, word("desktop.beyond_death_sharks"))
	}
	// The map with the body of the dead castaway: a picture for a human look. The canvas of the
	// scene covers the view, so it goes away before the pointer moves over the map again.
	if b.shotDir != "" {
		el, err := b.page.Element("#by-death-scene")
		if err != nil {
			t.Fatalf("Robinson: the canvas of the dead castaway: %v", err)
		}
		shot, err := el.Screenshot(proto.PageCaptureScreenshotFormatPng, 100)
		if err != nil {
			t.Fatalf("Robinson: the picture of the dead castaway: %v", err)
		}
		file := filepath.Join(b.shotDir, "beyond-robinson-death.png")
		if err := os.WriteFile(file, shot, 0o644); err != nil {
			t.Fatal(err)
		}
		t.Logf("screenshot %s", file)
	}
	page.MustEval(`()=>{const c=document.getElementById('by-death-scene');if(c)c.remove();}`)

	// ---- 4c. The map in the view: the tooltip, the wheel, the drag and the double click ----
	// The run is over and the island is at rest: the figure stands on its last tile and nothing moves.
	// A double click brings the whole island back, so every tile lies where the grid says it does.
	page.MustEval(`()=>{document.querySelector('canvas.by-canvas').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));}`)
	rect := page.MustEval(`()=>{const r=document.querySelector('canvas.by-canvas').getBoundingClientRect();return [r.left,r.top,r.width,r.height]}`).Arr()
	if len(rect) != 4 {
		t.Fatalf("Robinson: the canvas has no rectangle: %v", rect)
	}
	canvasX, canvasY, cw, ch := rect[0].Num(), rect[1].Num(), rect[2].Num(), rect[3].Num()
	tile := math.Max(6, math.Floor(math.Min(cw/float64(robinson.Width), ch/float64(robinson.Height))))
	ox := math.Floor((cw - tile*float64(robinson.Width)) / 2)
	oy := math.Floor((ch - tile*float64(robinson.Height)) / 2)
	// 1.4 tiles above the base of the figure: inside its frame, and nothing in front of it reaches that high.
	head := proto.Point{
		X: canvasX + ox + (float64(script.world.Agent.X)+0.5)*tile,
		Y: canvasY + oy + (float64(script.world.Agent.Y)+1)*tile - 1.4*tile,
	}
	beside := proto.Point{X: head.X + 0.62*tile, Y: head.Y}
	persona := script.persona.Name
	moveTo := func(label string, p proto.Point) {
		t.Helper()
		if err := page.Mouse.MoveTo(p); err != nil {
			t.Fatalf("Robinson: move the pointer %s: %v; view: %s", label, err, b.dump())
		}
	}
	// tip reads the tooltip after the frame loop had time to follow the pointer.
	tip := func() string {
		time.Sleep(300 * time.Millisecond)
		return page.MustEval(`()=>{const t=document.querySelector('.by-tip');return t.hidden?'':t.textContent||''}`).Str()
	}
	moveTo("over the figure", head)
	b.wait(5*time.Second, "the tooltip over the figure", fmt.Sprintf(`()=>{const t=document.querySelector('.by-tip');return !t.hidden&&t.textContent===%s;}`, js(persona)))
	b.shot("robinson-map-tooltip-1280x800")
	moveTo("beside the figure", beside)
	if got := tip(); got == persona {
		t.Fatalf("Robinson: beside the frame of the figure the tooltip still says %q", got)
	}
	// The sharks of the wreck are named when the pointer is over their water.
	sx, sy, ok := beyondBrowserSharkTile(script)
	if !ok {
		t.Fatal("Robinson: the island of the test has no shark in the water of the wreck")
	}
	shark := proto.Point{
		X: canvasX + ox + (float64(sx)+0.5)*tile,
		Y: canvasY + oy + (float64(sy)+1)*tile - 0.5*tile,
	}
	moveTo("over the water of the sharks", shark)
	b.wait(5*time.Second, "the tooltip of a shark", fmt.Sprintf(`()=>{const t=document.querySelector('.by-tip');return !t.hidden&&t.textContent===%s;}`, js(word("desktop.beyond_robinson_shark"))))
	b.shot("robinson-shark-1280x800")
	// The wheel zooms about the pointer: the frame of the figure grows over the point beside it.
	moveTo("over the figure", head)
	for i := 0; i < 2; i++ {
		if err := page.Mouse.Scroll(0, -100, 1); err != nil {
			t.Fatalf("Robinson: turn the wheel: %v; view: %s", err, b.dump())
		}
	}
	moveTo("beside the figure", beside)
	if got := tip(); got != persona {
		t.Fatalf("Robinson: after the zoom the point beside the old frame shows %q, want %q", got, persona)
	}
	b.shot("robinson-map-zoomed-1280x800")
	// A drag moves the island by the same pixels; the direction keeps the figure inside the canvas.
	dx, dy := -120.0, -60.0
	for _, d := range [][2]float64{{-120, -60}, {120, -60}, {-120, 60}, {120, 60}} {
		if head.X+d[0] > canvasX+40 && head.X+d[0] < canvasX+cw-40 && head.Y+d[1] > canvasY+40 && head.Y+d[1] < canvasY+ch-40 {
			dx, dy = d[0], d[1]
			break
		}
	}
	middle := proto.Point{X: canvasX + cw/2, Y: canvasY + ch/2}
	moveTo("to the middle of the map", middle)
	if err := page.Mouse.Down(proto.InputMouseButtonLeft, 1); err != nil {
		t.Fatalf("Robinson: press the map: %v; view: %s", err, b.dump())
	}
	moveTo("with the map pressed", proto.Point{X: middle.X + dx, Y: middle.Y + dy})
	if err := page.Mouse.Up(proto.InputMouseButtonLeft, 1); err != nil {
		t.Fatalf("Robinson: release the map: %v; view: %s", err, b.dump())
	}
	moveTo("to the moved figure", proto.Point{X: head.X + dx, Y: head.Y + dy})
	if got := tip(); got != persona {
		t.Fatalf("Robinson: after the drag the figure is not where the island was moved to: %q", got)
	}
	moveTo("to the old place of the figure", head)
	if got := tip(); got == persona {
		t.Fatalf("Robinson: the figure is still at its old place after the drag: %q", got)
	}
	// A double click brings the whole island back.
	moveTo("to the middle of the map", middle)
	if err := page.Mouse.Click(proto.InputMouseButtonLeft, 1); err != nil {
		t.Fatalf("Robinson: click the map: %v; view: %s", err, b.dump())
	}
	if err := page.Mouse.Click(proto.InputMouseButtonLeft, 2); err != nil {
		t.Fatalf("Robinson: double click the map: %v; view: %s", err, b.dump())
	}
	moveTo("over the figure", head)
	if got := tip(); got != persona {
		t.Fatalf("Robinson: after the double click the figure is not at its place: %q", got)
	}
	moveTo("beside the figure", beside)
	if got := tip(); got == persona {
		t.Fatalf("Robinson: after the double click the point beside the frame still shows the figure: %q", got)
	}
	// Open water has no tooltip, and the tooltip goes when the pointer leaves the map.
	moveTo("over the sea", proto.Point{X: canvasX + 3, Y: canvasY + 3})
	if got := tip(); got != "" {
		t.Fatalf("Robinson: the corner of the sea shows %q", got)
	}
	moveTo("beside the map", proto.Point{X: canvasX + cw + 40, Y: canvasY + ch/2})
	if got := tip(); got != "" {
		t.Fatalf("Robinson: the tooltip stays outside the map: %q", got)
	}

	// ---- 4d. The thought bubble: every thought of the run was over the figure, each for five seconds ----
	b.wait(10*time.Second, "the bubble to run out", `()=>document.querySelector('.by-thought').hidden`)
	var timeline [][3]any
	if err := json.Unmarshal([]byte(page.MustEval(`()=>JSON.stringify(window.__byThoughts||[])`).Str()), &timeline); err != nil {
		t.Fatalf("Robinson: the bubble timeline is not readable: %v", err)
	}
	if len(timeline) < 2 {
		t.Fatalf("Robinson: the bubble was never shown: %v", timeline)
	}
	var shown []string
	for _, entry := range timeline {
		if hidden, _ := entry[1].(bool); !hidden {
			text, _ := entry[2].(string)
			shown = append(shown, text)
		}
	}
	pos := 0
	for _, step := range script.steps {
		for _, ev := range step.events {
			if ev.Type != "thought" {
				continue
			}
			text, _ := ev.Data["text"].(string)
			found := -1
			for i := pos; i < len(shown); i++ {
				if shown[i] == text {
					found = i
					break
				}
			}
			if found < 0 {
				t.Fatalf("Robinson: the bubble never showed %q; it showed %v", text, shown)
			}
			pos = found + 1
		}
	}
	at := func(i int) float64 {
		value, _ := timeline[i][0].(float64)
		return value
	}
	// Every thought replaces the bubble or ends it within its five seconds, and the last one ends hidden.
	for i := 0; i+1 < len(timeline); i++ {
		if hidden, _ := timeline[i][1].(bool); hidden {
			continue
		}
		if gap := at(i+1) - at(i); gap > 5600 {
			t.Fatalf("Robinson: the bubble stayed %.0f ms after %q", gap, timeline[i][2])
		}
	}
	last := len(timeline) - 1
	if hidden, _ := timeline[last][1].(bool); !hidden {
		t.Fatalf("Robinson: the bubble is still open after the run: %v", timeline[last])
	}
	if stay := at(last) - at(last-1); stay < 4700 || stay > 5600 {
		t.Fatalf("Robinson: the last bubble stayed %.0f ms, want five seconds", stay)
	}
	if text, _ := timeline[last-1][2].(string); text != beyondBrowserThoughts[robinson.ToolRest] {
		t.Fatalf("Robinson: the last bubble showed %q, want the last thought", text)
	}
	b.check("Robinson map")
	b.shot("robinson-finished-1280x800")

	// ---- 5. A new island, and closing the window stops its run -----------------
	fx.with(func(f *beyondBrowserFixtures) { f.gated = true; f.armed = 0 })
	b.clickText(".by-robinson .by-toolbar .by-btn", word("desktop.beyond_robinson_new_island"))
	scriptB := fx.script(beyondBrowserSeedB)
	b.wait(40*time.Second, "the new island", fmt.Sprintf(`()=>document.querySelector('.by-seed').textContent===%s&&document.querySelector('.by-hint.by-idle').hidden&&document.querySelector('.by-run-status').textContent===%s`,
		js(word("desktop.beyond_robinson_seed")+": "+strconv.FormatUint(scriptB.seed, 10)), js(status("running", ""))))
	runB := fx.lastRun(beyond.KindRobinson)
	b.click(".by-shop-tab")
	b.wait(15*time.Second, "the production levels of the camp", `()=>{
		const progress = [...document.querySelectorAll('.by-station strong')].map(e => e.textContent);
		return document.querySelector('.by-workshop').scrollTop === 0 && progress.join() === '50%,75%,100%' &&
			document.querySelectorAll('.by-station.is-ready').length === 1;
	}`)
	b.click(`.by-station[data-station="900"]`)
	b.wait(15*time.Second, "the garden centered under the pointer", fmt.Sprintf(`()=>{
		const canvas = document.querySelector('canvas.by-canvas');
		const rect = canvas.getBoundingClientRect();
		canvas.dispatchEvent(new PointerEvent('pointermove', {clientX: rect.left + rect.width/2, clientY: rect.top + rect.height/2 - 18, bubbles:true}));
		const tip = document.querySelector('.by-tip');
		return !tip.hidden && tip.textContent === %s;
	}`, js(word("desktop.beyond_build_garden"))))
	b.shot("robinson-settlement-1280x800")
	page.MustEval(`async()=>{window.__byClose=await auditTest.closeWindow(window.__byWin);}`)
	b.wait(20*time.Second, "the closed window", `()=>auditTest.state.windows.size===0`)
	b.wait(5*time.Second, "closing the island releases its audio", `()=>islandAudio.every(a=>a.paused&&!a.hasAttribute('src'))`)
	b.waitFixture(20*time.Second, "the stop of the closed run", func(f *beyondBrowserFixtures) bool { return f.hasStop(runB) })
	time.Sleep(500 * time.Millisecond)
	polls := fx.pollCount(runB)
	if polls < 1 {
		t.Fatalf("Robinson: the closed run was never polled")
	}
	time.Sleep(2500 * time.Millisecond)
	if got := fx.pollCount(runB); got != polls {
		t.Fatalf("Robinson: the closed window went on polling: %d polls, then %d", polls, got)
	}
	b.check("Robinson closed")
	fx.with(func(f *beyondBrowserFixtures) { f.gated = false })

	// ---- 6. No model: the banner, no start, a refused cast ---------------------
	fx.with(func(f *beyondBrowserFixtures) { f.unavailable = "no_model" })
	b.open()
	b.wait(30*time.Second, "the warning", fmt.Sprintf(`()=>{const n=document.querySelector('.by-banner-warn');return !!n&&n.textContent===%s&&n.getAttribute('role')==='status';}`, js(word("desktop.beyond_unavailable_no_model"))))
	b.same("the facts without a model", `()=>JSON.stringify([...document.querySelectorAll('.by-fact')].map(n=>n.querySelector('.by-fact-label').textContent))`,
		[]string{beyondBrowserFill(word("desktop.beyond_calls_left"), map[string]string{"count": strconv.Itoa(beyondBrowserCallsLeft)})})
	b.card(word("desktop.beyond_home_stuhkreis_title"))
	b.wait(20*time.Second, "the Stuhkreis view", `()=>!!document.querySelector('.by-stuhkreis')`)
	b.wait(20*time.Second, "the cast", `()=>[...document.querySelectorAll('.by-seat-name')].filter(n=>n.textContent.trim()!=='').length===4`)
	if !page.MustEval(`()=>document.querySelector('.by-stuhkreis .by-toolbar .by-btn-primary').disabled`).Bool() {
		t.Fatal("Stuhkreis: the start button is enabled without a model")
	}
	fx.with(func(f *beyondBrowserFixtures) { f.enabled = false })
	b.clickText(".by-stuhkreis .by-toolbar .by-btn", word("desktop.beyond_stuhkreis_reshuffle"))
	b.wait(20*time.Second, "the refusal", fmt.Sprintf(`()=>document.querySelector('.by-stuhkreis > .by-hint').textContent===%s`, js(word("desktop.beyond_error_forbidden"))))
	b.clickText(".by-header .by-btn-ghost", word("desktop.beyond_back"))
	b.wait(20*time.Second, "the start page", `()=>!!document.querySelector('.by-app[data-view="home"]')`)
	b.card(word("desktop.beyond_home_robinson_title"))
	b.wait(20*time.Second, "the Robinson view", `()=>!!document.querySelector('.by-robinson')`)
	if !page.MustEval(fmt.Sprintf(`()=>{const bar=document.querySelector('.by-robinson .by-toolbar');const island=[...bar.querySelectorAll('.by-btn')].find(n=>n.textContent===%s);return bar.querySelector('.by-btn-primary').disabled&&!!island&&island.disabled;}`, js(word("desktop.beyond_robinson_new_island")))).Bool() {
		t.Fatal("Robinson: a start is offered without a model")
	}
	b.shot("no-model-1280x800")
	b.check("no model")

	// ---- 7. The administrator's model box --------------------------------------
	fx.with(func(f *beyondBrowserFixtures) { f.unavailable = ""; f.enabled = true; f.admin = true })
	b.reopen()
	b.wait(20*time.Second, "the model box", `()=>document.querySelectorAll('.by-model .by-select option').length===2`)
	page.MustEval(`()=>{const s=document.querySelector('.by-model .by-select');s.value='openai';s.dispatchEvent(new Event('change'));}`)
	if got := page.MustEval(`()=>document.querySelectorAll('#by-model-list option').length`).Int(); got != 2 {
		t.Fatalf("model box: the list of the provider has %d entries, want 2", got)
	}
	page.MustElement(".by-model .by-input").MustInput(beyondBrowserChosenModel)
	b.clickText(".by-model .by-btn", word("desktop.beyond_model_save"))
	b.wait(20*time.Second, "the saved model", fmt.Sprintf(`()=>document.querySelector('.by-model .by-hint').textContent===%s`, js(word("desktop.beyond_model_saved"))))
	b.waitFixture(20*time.Second, "the saved choice", func(f *beyondBrowserFixtures) bool { return len(f.puts()) == 1 })
	puts := fx.puts()
	if puts[0]["provider"] != beyondBrowserProvider || puts[0]["model"] != beyondBrowserChosenModel {
		t.Fatalf("model box: the saved choice is %v", puts[0])
	}
	b.wait(20*time.Second, "the new model in the facts", fmt.Sprintf(`()=>{const v=document.querySelector('.by-fact .by-fact-value');return !!v&&v.textContent===%s;}`, js(beyondBrowserChosenModel)))
	b.shot("admin-model-1280x800")
	b.check("model box")

	// ---- 8. Reduced motion: no typing, no animation queue ----------------------
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "reduce"}}}).Call(page); err != nil {
		t.Fatalf("emulate the motion preference: %v", err)
	}
	fx.with(func(f *beyondBrowserFixtures) { f.turns = 1 })
	b.reopen()
	b.card(word("desktop.beyond_home_stuhkreis_title"))
	b.wait(20*time.Second, "the Stuhkreis view", `()=>!!document.querySelector('.by-stuhkreis')`)
	b.watch()
	b.wait(20*time.Second, "the cast", `()=>[...document.querySelectorAll('.by-seat-name')].filter(n=>n.textContent.trim()!=='').length===4`)
	b.clickText(".by-stuhkreis .by-toolbar .by-btn-primary", word("desktop.beyond_start"))
	b.wait(60*time.Second, "the reduced-motion discussion", fmt.Sprintf(`()=>document.querySelector('.by-run-status').textContent===%s&&document.querySelectorAll('.by-msg').length===1`, js(status("finished", "limit"))))
	b.wait(10*time.Second, "the contribution", fmt.Sprintf(`()=>document.querySelector('.by-msg-text').textContent.length===%d`, full))
	if !page.MustEval(fmt.Sprintf(`()=>window.__byTyped.length>0&&window.__byTyped.every(n=>n===%d)`, full)).Bool() {
		t.Fatalf("Stuhkreis: the text was typed although the motion preference asks for none: %v", page.MustEval(`()=>JSON.stringify(window.__byTyped)`).Str())
	}
	b.clickText(".by-header .by-btn-ghost", word("desktop.beyond_back"))
	b.wait(20*time.Second, "the start page", `()=>!!document.querySelector('.by-app[data-view="home"]')`)
	b.card(word("desktop.beyond_home_robinson_title"))
	b.wait(20*time.Second, "the Robinson view", `()=>!!document.querySelector('.by-robinson')`)
	b.watch()
	page.MustEval(`()=>{islandPlayed.length=0;}`)
	b.clickText(".by-robinson .by-toolbar .by-btn-primary", word("desktop.beyond_start"))
	scriptC := fx.script(beyondBrowserSeedC)
	b.wait(120*time.Second, "the reduced-motion island", fmt.Sprintf(`()=>document.querySelector('.by-run-status').textContent===%s`, js(robinsonStatus("finished", "limit"))))
	b.same("digging plays once without animations", `()=>JSON.stringify(islandPlayed.filter(name=>name==='dig.ogg').length)`, 1)
	page.MustEval(`()=>window.restoreIslandAudio()`)
	finalC := scriptC.stateAt(len(scriptC.steps))
	b.wait(30*time.Second, "the final state", fmt.Sprintf(`()=>document.querySelector('.by-hud-time').textContent===%s&&document.querySelector('.by-hud-hand-items').textContent===%s`,
		js(beyondBrowserClock(finalC.Clock)), js(fx.hand(t, finalC.Hand))))
	if !page.MustEval(fmt.Sprintf(`()=>window.__byCaps.length>0&&window.__byCaps.every(t=>t===%s)`, js(word("desktop.beyond_robinson_waiting")))).Bool() {
		t.Fatalf("Robinson: an animation ran although the motion preference asks for none: %s", page.MustEval(`()=>JSON.stringify(window.__byCaps)`).Str())
	}
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(page); err != nil {
		t.Fatalf("reset the motion preference: %v", err)
	}
	b.check("reduced motion")

	// ---- 9. The narrow window --------------------------------------------------
	page.MustSetViewport(900, 620, 1, false)
	page.MustEval(`()=>auditTest.refreshSpacesForViewport()`)
	fx.with(func(f *beyondBrowserFixtures) { f.turns = 2 })
	b.reopen()
	if !page.MustEval(`()=>{const r=document.querySelector('.by-app').getBoundingClientRect();return r.width>=860&&r.right<=window.innerWidth+1&&document.documentElement.scrollWidth<=window.innerWidth+1;}`).Bool() {
		t.Fatalf("narrow window: the start page does not fit: %s", b.dump())
	}
	b.shot("home-900x620")
	b.card(word("desktop.beyond_home_stuhkreis_title"))
	b.wait(20*time.Second, "the Stuhkreis view", `()=>!!document.querySelector('.by-stuhkreis')`)
	b.watch()
	b.wait(20*time.Second, "the cast", `()=>[...document.querySelectorAll('.by-seat-name')].filter(n=>n.textContent.trim()!=='').length===4`)
	if !page.MustEval(`()=>{const seats=[...document.querySelectorAll('.by-seat')];return seats.length===4&&seats.every(s=>{const r=s.getBoundingClientRect();return r.width>=60&&r.left>=0&&r.right<=window.innerWidth+1;});}`).Bool() {
		t.Fatalf("narrow window: the seats do not fit: %s", b.dump())
	}
	b.clickText(".by-stuhkreis .by-toolbar .by-btn-primary", word("desktop.beyond_start"))
	b.wait(60*time.Second, "the first contribution", fmt.Sprintf(`()=>document.querySelectorAll('.by-msg').length>=1&&document.querySelector('.by-msg-text').textContent.length===%d`, full))
	if !page.MustEval(`()=>{const c=document.querySelector('.by-chat');const r=c.getBoundingClientRect();return r.height>=80&&r.bottom<=window.innerHeight+1;}`).Bool() {
		t.Fatalf("narrow window: the chat is squeezed out: %s", b.dump())
	}
	b.shot("stuhkreis-900x620")
	b.clickText(".by-header .by-btn-ghost", word("desktop.beyond_back"))
	b.wait(20*time.Second, "the start page", `()=>!!document.querySelector('.by-app[data-view="home"]')`)
	b.card(word("desktop.beyond_home_robinson_title"))
	b.wait(20*time.Second, "the Robinson view", `()=>!!document.querySelector('.by-robinson')`)
	b.watch()
	b.clickText(".by-robinson .by-toolbar .by-btn-primary", word("desktop.beyond_start"))
	b.wait(40*time.Second, "the island", `()=>document.querySelector('.by-hint.by-idle').hidden&&document.querySelector('.by-hud-time').textContent!==''`)
	if !page.MustEval(`()=>{const c=document.querySelector('canvas.by-canvas');const r=c.getBoundingClientRect();return r.width>=300&&r.height>=200&&r.right<=window.innerWidth+1&&document.documentElement.scrollWidth<=window.innerWidth+1;}`).Bool() {
		t.Fatalf("narrow window: the island does not fit: %s; canvas: %s", b.dump(),
			page.MustEval(`()=>{const c=document.querySelector('canvas.by-canvas');const r=c.getBoundingClientRect();const s=document.querySelector('.by-side').getBoundingClientRect();const m=document.querySelector('.by-robin-main').getBoundingClientRect();const h=document.querySelector('.by-hud').getBoundingClientRect();return JSON.stringify({canvas:[Math.round(r.width),Math.round(r.height),Math.round(r.top),Math.round(r.bottom)],side:[Math.round(s.width),Math.round(s.height),Math.round(s.top),Math.round(s.bottom)],main:[Math.round(m.width),Math.round(m.height)],hud:[Math.round(h.width),Math.round(h.height)],inner:[window.innerWidth,window.innerHeight],scroll:document.documentElement.scrollWidth});}`).Str())
	}
	if !page.MustEval(`()=>{
		const journal = document.querySelector('.by-side-journal').getBoundingClientRect();
		const app = document.querySelector('.by-app').getBoundingClientRect();
		const map = document.querySelector('canvas.by-canvas').getBoundingClientRect();
		return journal.height >= 90 && journal.bottom <= app.bottom + 1 && journal.top > map.bottom;
	}`).Bool() {
		t.Fatalf("narrow window: Robinson's journal is clipped or overlaps the island: %s", b.dump())
	}
	b.shot("robinson-900x620")
	b.click(".by-robinson .by-mix summary")
	b.wait(5*time.Second, "narrow island faders remain reachable", `()=>[...document.querySelectorAll('.by-mix input')].every(el=>{
		const r=el.getBoundingClientRect();
		return r.width>0&&r.right<=innerWidth&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el;
	})`)
	b.shot("robinson-mixer-900x620")
	b.check("narrow window")

	// ---- 10. Nothing reached the fixture that it does not know -----------------
	if unknown := fx.unknownPaths(); len(unknown) > 0 {
		t.Fatalf("the app called endpoints the server does not have: %v", unknown)
	}
	b.check("everything")
}
