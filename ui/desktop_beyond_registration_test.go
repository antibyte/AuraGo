package ui

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"

	"aurago/internal/beyond"
	"aurago/internal/beyond/incognito"
	"aurago/internal/beyond/oracle"
	"aurago/internal/beyond/robinson"
	"aurago/internal/beyond/stuhkreis"
	"aurago/internal/desktop"
)

// Registration guards of Beyond: the stylesheet scope, the text keys of the modules against the enumerations of
// the backend in all sixteen locales, the sprite tables against the atlas, and the places where the desktop shell
// learns about the app (BuiltinApps row, module loader entry, icon, window preset, bundle, locale names).

const (
	beyondRegStylesheet = "css/desktop-app-beyond.css"
	beyondRegModuleDir  = "js/desktop/apps/beyond"
	beyondRegArtDir     = "img/beyond"
	beyondRegIcon       = "img/beyond/icon.webp"
	beyondRegAtlas      = "img/beyond/atlas.json"
	// The base atlas has a 1.5 MB limit. Scene packs have separate lazy-load budgets.
	beyondRegArtBudget = 1500 << 10
	beyondRegIconLimit = 512 << 10
)

// beyondRegModules lists the modules in the order the loader loads them.
var beyondRegModules = []string{
	"core.js", "i18n.js", "net.js", "store.js", "art.js", "home.js", "stuhkreis.js",
	"scene-sound.js", "cinema.js", "incognito.js", "oracle.js", "episode.js", "studio.js",
	"robinson-world.js", "robinson-terrain.js", "robinson-render.js", "robinson-anim.js", "robinson-log.js", "app.js",
}

var beyondRegLocales = []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}

var (
	beyondRegCommentRE = regexp.MustCompile(`(?s)/\*.*?\*/`)
	beyondRegURLRE     = regexp.MustCompile(`url\(\s*['"]?([^'")]*)`)
	beyondRegKeyRE     = regexp.MustCompile(`'(desktop\.(?:app_beyond|beyond_[A-Za-z0-9_]*))'`)
	beyondRegPairRE    = regexp.MustCompile(`([A-Za-z_][A-Za-z0-9_]*)\s*:\s*'?([A-Za-z0-9_]+)'?`)
)

func beyondRegRead(t *testing.T, rel string) string {
	t.Helper()
	raw, err := os.ReadFile(rel)
	if err != nil {
		t.Fatalf("read %s: %v", rel, err)
	}
	return string(raw)
}

func beyondRegTables(t *testing.T) map[string]map[string]string {
	t.Helper()
	out := make(map[string]map[string]string, len(beyondRegLocales))
	for _, code := range beyondRegLocales {
		var values map[string]string
		if err := json.Unmarshal([]byte(beyondRegRead(t, "lang/desktop/"+code+".json")), &values); err != nil {
			t.Fatalf("parse lang/desktop/%s.json: %v", code, err)
		}
		out[code] = values
	}
	return out
}

func beyondRegKey(key string) bool {
	return key == "desktop.app_beyond" || strings.HasPrefix(key, "desktop.beyond_")
}

// beyondRegPairs reads a frozen table of a module: `name: value` pairs between `NAME = Object.freeze({` and `});`.
func beyondRegPairs(t *testing.T, src, name string) map[string]string {
	t.Helper()
	start := strings.Index(src, name+" = Object.freeze({")
	if start < 0 {
		t.Fatalf("no %s table", name)
	}
	rest := src[start:]
	end := strings.Index(rest, "});")
	if end < 0 {
		t.Fatalf("the %s table is not closed", name)
	}
	out := map[string]string{}
	for _, m := range beyondRegPairRE.FindAllStringSubmatch(rest[:end], -1) {
		out[m[1]] = m[2]
	}
	if len(out) == 0 {
		t.Fatalf("the %s table is empty", name)
	}
	return out
}

// beyondRegSplitTop splits a selector list at commas outside brackets and parentheses.
func beyondRegSplitTop(list string) []string {
	var out []string
	depth := 0
	start := 0
	for i := 0; i < len(list); i++ {
		switch list[i] {
		case '(', '[':
			depth++
		case ')', ']':
			depth--
		case ',':
			if depth == 0 {
				out = append(out, strings.TrimSpace(list[start:i]))
				start = i + 1
			}
		}
	}
	return append(out, strings.TrimSpace(list[start:]))
}

// beyondRegWalkCSS visits every style rule of css and reports the selectors that do not start with .by-app. Grouping
// at-rules (media, supports, container, starting-style, layer) are entered; a declaration block is skipped.
func beyondRegWalkCSS(t *testing.T, css string) {
	t.Helper()
	i := 0
	n := len(css)
	for i < n {
		for i < n && strings.ContainsRune(" \t\r\n;", rune(css[i])) {
			i++
		}
		if i >= n {
			return
		}
		start := i
		depth := 0
		var quote byte
		for ; i < n; i++ {
			c := css[i]
			if quote != 0 {
				if c == '\\' {
					i++
				} else if c == quote {
					quote = 0
				}
				continue
			}
			if c == '\'' || c == '"' {
				quote = c
			} else if c == '(' || c == '[' {
				depth++
			} else if c == ')' || c == ']' {
				depth--
			} else if depth == 0 && (c == '{' || c == ';') {
				break
			}
		}
		if i >= n || css[i] == ';' {
			i++
			continue
		}
		prelude := strings.TrimSpace(css[start:i])
		i++
		bodyStart := i
		level := 1
		quote = 0
		for ; i < n && level > 0; i++ {
			c := css[i]
			if quote != 0 {
				if c == '\\' {
					i++
				} else if c == quote {
					quote = 0
				}
				continue
			}
			switch c {
			case '\'', '"':
				quote = c
			case '{':
				level++
			case '}':
				level--
			}
		}
		body := css[bodyStart : i-1]
		if strings.HasPrefix(prelude, "@") {
			word := strings.ToLower(strings.FieldsFunc(prelude[1:], func(r rune) bool { return r == ' ' || r == '(' })[0])
			switch word {
			case "media", "supports", "container", "starting-style", "layer":
				beyondRegWalkCSS(t, body)
			case "keyframes", "-webkit-keyframes", "font-face":
				t.Errorf("%s: @%s is not used by this sheet", beyondRegStylesheet, word)
			default:
				t.Errorf("%s: unsupported at-rule %q", beyondRegStylesheet, prelude)
			}
			continue
		}
		for _, sel := range beyondRegSplitTop(prelude) {
			if !strings.HasPrefix(sel, ".by-app") {
				t.Errorf("%s: selector %q does not start with .by-app", beyondRegStylesheet, sel)
			}
		}
	}
}

func TestBeyondSoundAssets(t *testing.T) {
	var pack struct {
		Assets []struct {
			File, Role, SHA256 string
			Bytes              int
		}
	}
	if err := json.Unmarshal([]byte(beyondRegRead(t, "../assets/beyond/sound.json")), &pack); err != nil {
		t.Fatal(err)
	}
	src := beyondRegRead(t, beyondRegModuleDir+"/scene-sound.js")
	seen := make(map[string]bool)
	counts := make(map[string]int)
	for _, entry := range pack.Assets {
		if filepath.Base(entry.File) != entry.File || !strings.HasSuffix(entry.File, ".ogg") || seen[entry.File] {
			t.Fatalf("invalid or duplicate Beyond audio file %q", entry.File)
		}
		seen[entry.File] = true
		counts[entry.Role]++
		path := beyondRegArtDir + "/sound/" + entry.File
		if !strings.Contains(src, "'/"+path+"'") {
			t.Errorf("%s is missing from the sound table", path)
		}
		b, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		if len(b) < 4 || string(b[:4]) != "OggS" || len(b) != entry.Bytes || fmt.Sprintf("%x", sha256.Sum256(b)) != entry.SHA256 {
			t.Errorf("%s differs from the Beyond sound manifest", path)
		}
	}
	if counts["music"] != 4 || counts["ambience"] != 1 || counts["effect"] != 10 {
		t.Errorf("unexpected Beyond sound pack contents: %v", counts)
	}
}

func TestBeyondStylesheetScoped(t *testing.T) {
	css := beyondRegCommentRE.ReplaceAllString(beyondRegRead(t, beyondRegStylesheet), "")
	if strings.Contains(css, "@import") {
		t.Error("@import is not allowed")
	}
	for _, m := range beyondRegURLRE.FindAllStringSubmatch(css, -1) {
		target := strings.TrimSpace(m[1])
		if strings.Contains(target, "://") || strings.HasPrefix(target, "//") {
			t.Errorf("remote url(%s)", target)
		}
	}
	if !strings.Contains(css, "--vd-mat-") {
		t.Error("the sheet must read the desktop material tokens (--vd-mat-*)")
	}
	if strings.Count(css, "{") != strings.Count(css, "}") {
		t.Fatal("unbalanced braces")
	}
	beyondRegWalkCSS(t, css)
}

// TestBeyondTextKeysComplete keeps every key the modules ask for in every locale: the literal keys of the modules,
// the keys the backend enumerations build at run time, and the error groups of the log.
func TestBeyondTextKeysComplete(t *testing.T) {
	tables := beyondRegTables(t)
	require := func(key string) {
		t.Helper()
		for _, code := range beyondRegLocales {
			if strings.TrimSpace(tables[code][key]) == "" {
				t.Errorf("lang/desktop/%s.json lacks %s", code, key)
			}
		}
	}

	// The German table is the reference: every locale carries the same keys, none of them empty.
	var ref []string
	for key := range tables["de"] {
		if beyondRegKey(key) {
			ref = append(ref, key)
		}
	}
	sort.Strings(ref)
	if len(ref) < 140 {
		t.Fatalf("lang/desktop/de.json has only %d beyond keys", len(ref))
	}
	for _, code := range beyondRegLocales {
		var got []string
		for key := range tables[code] {
			if beyondRegKey(key) {
				got = append(got, key)
			}
		}
		sort.Strings(got)
		if strings.Join(got, "\n") != strings.Join(ref, "\n") {
			t.Errorf("lang/desktop/%s.json: the beyond keys differ from de.json (%d keys, want %d)", code, len(got), len(ref))
		}
		for _, key := range ref {
			if strings.TrimSpace(tables[code][key]) == "" {
				t.Errorf("lang/desktop/%s.json: %s is empty", code, key)
			}
		}
		if tables[code]["desktop.app_beyond"] != "Beyond" {
			t.Errorf("lang/desktop/%s.json: desktop.app_beyond = %q, want Beyond", code, tables[code]["desktop.app_beyond"])
		}
	}

	// The literal keys of the modules and the prefixes they complete at run time.
	used := map[string]bool{"desktop.app_beyond": true} // the shell names the app with this key
	var prefixes []string
	literals := 0
	for _, file := range beyondRegModules {
		src := beyondRegRead(t, filepath.Join(beyondRegModuleDir, file))
		for _, m := range beyondRegKeyRE.FindAllStringSubmatch(src, -1) {
			key := m[1]
			if strings.HasSuffix(key, "_") {
				// A prefix the code completes at run time: at least one key must answer it.
				for _, code := range beyondRegLocales {
					found := false
					for candidate := range tables[code] {
						if strings.HasPrefix(candidate, key) {
							found = true
							break
						}
					}
					if !found {
						t.Errorf("lang/desktop/%s.json has no key with the prefix %s of %s", code, key, file)
					}
				}
				prefixes = append(prefixes, key)
				continue
			}
			literals++
			used[key] = true
			require(key)
		}
	}
	if literals < 50 {
		t.Errorf("only %d literal beyond keys found in the modules: the scan is broken", literals)
	}

	// The keys the backend builds at run time.
	dynamic := func(key string) {
		t.Helper()
		used[key] = true
		require(key)
	}
	for _, status := range []beyond.Status{beyond.StatusStarting, beyond.StatusRunning, beyond.StatusStopping, beyond.StatusStopped, beyond.StatusFinished, beyond.StatusFailed} {
		dynamic("desktop.beyond_status_" + string(status))
	}
	for _, reason := range []string{
		beyond.ReasonLimit, beyond.ReasonStopped, beyond.ReasonRevoked, beyond.ReasonProvider, beyond.ReasonBudget,
		beyond.ReasonDailyLimit, beyond.ReasonNoModel, beyond.ReasonNoTools, beyond.ReasonInvalid, beyond.ReasonCut,
		beyond.ReasonUnusable, beyond.ReasonWithheld, beyond.ReasonContext, beyond.ReasonDead, beyond.ReasonGaveUp,
		beyond.ReasonTimeLimit,
	} {
		dynamic("desktop.beyond_reason_" + reason)
	}
	// Episode tables also drive the labels and translated newspaper.
	for _, m := range incognito.Missions {
		dynamic("desktop.beyond_scene_" + m.ID)
	}
	for _, effect := range oracle.Miracles {
		dynamic("desktop.beyond_fx_" + effect)
	}
	for i := range oracle.Tales {
		key := "desktop.beyond_story_" + strconv.Itoa(i)
		dynamic(key)
		for _, code := range beyondRegLocales {
			if strings.Count(tables[code][key], "{pet}") != 1 {
				t.Errorf("%s: %s needs the animal name exactly once", code, key)
			}
		}
	}
	// Robinson ends with its own text when the agent keeps trying steps the world refuses.
	dynamic("desktop.beyond_robinson_reason_invalid")
	// The reasons GET meta can report.
	for _, reason := range []string{"disabled", "budget", "daily_limit", "no_model"} {
		dynamic("desktop.beyond_unavailable_" + reason)
	}
	for _, mood := range stuhkreis.Moods {
		dynamic("desktop.beyond_mood_" + mood)
	}
	categories := map[string]bool{}
	for _, topic := range beyond.Topics {
		dynamic(topic.Key)
		categories[topic.Category] = true
	}
	if len(beyond.Topics) != 10 {
		t.Errorf("the backend has %d topics, want 10", len(beyond.Topics))
	}
	for category := range categories {
		dynamic("desktop.beyond_topic_cat_" + category)
	}
	for _, tool := range robinson.ToolNames {
		dynamic("desktop.beyond_tool_" + tool)
		// Every tool has its plain text for the diary: what the agent did, in the words of the user.
		dynamic("desktop.beyond_action_" + tool)
	}
	for typeName := range robinson.ObjectTypes {
		dynamic("desktop.beyond_obj_" + typeName)
	}
	// The weather, the daylight phases, the tides, the conditions of the agent and the facts the world produces on its own.
	for _, kind := range robinson.WeatherKinds {
		dynamic("desktop.beyond_weather_" + kind)
	}
	for _, phase := range robinson.PhaseKinds {
		dynamic("desktop.beyond_phase_" + phase)
	}
	for _, tide := range robinson.TideKinds {
		dynamic("desktop.beyond_tide_" + tide)
	}
	for _, kind := range robinson.StatusKinds {
		dynamic("desktop.beyond_status_" + kind)
	}
	// A reaction of the world is one fact kind with the reaction in its type.
	for _, kind := range robinson.ReactionKinds {
		dynamic("desktop.beyond_reaction_" + kind)
	}
	logSource := beyondRegRead(t, filepath.Join(beyondRegModuleDir, "robinson-log.js"))
	if !strings.Contains(logSource, "desktop.beyond_reaction_") {
		t.Error("robinson-log.js shows no text for the reactions of the world")
	}
	// What a thing on the map is called when the pointer is over it: the structures, a tile that burns and the decoration.
	for _, kind := range []string{
		robinson.StructureCampfire, robinson.StructureWoodPile, robinson.StructureShelter,
		robinson.StructureCairn, robinson.StructureRainCatcher, robinson.StructureHut, robinson.StructureWreck,
		robinson.StructureFishTrap, robinson.StructureGarden, robinson.StructureStill, robinson.StructureHammock,
	} {
		dynamic("desktop.beyond_build_" + kind)
	}
	for _, kind := range []string{robinson.StructureFishTrap, robinson.StructureGarden, robinson.StructureStill, robinson.StructureHammock} {
		dynamic("desktop.beyond_shop_" + kind)
	}
	dynamic("desktop.beyond_fire_tile")
	// The sharks of the wreck are named on the map.
	dynamic("desktop.beyond_robinson_shark")
	for _, kind := range []string{"palm", "bush", "boulder", "grass", "log", "flowers"} {
		dynamic("desktop.beyond_deco_" + kind)
	}
	for terrain := robinson.DeepWater; terrain <= robinson.Mountain; terrain++ {
		dynamic("desktop.beyond_terrain_" + terrain.String())
	}
	for _, vital := range []string{"hunger", "thirst", "energy", "health"} {
		dynamic("desktop.beyond_robinson_" + vital)
	}
	world, err := robinson.Generate(1)
	if err != nil {
		t.Fatalf("generate an island: %v", err)
	}
	places := map[string]bool{}
	for _, place := range world.Places {
		places[place.ID] = true
	}
	if len(places) != 10 {
		t.Fatalf("the island has %d places, want 10", len(places))
	}
	for id := range places {
		dynamic("desktop.beyond_place_" + id)
	}

	// Every error code of the dispatcher lands in one of the groups of the log, and every group has a text.
	groups := beyondRegPairs(t, beyondRegRead(t, filepath.Join(beyondRegModuleDir, "robinson-log.js")), "ERROR_GROUP")
	codes := []string{
		robinson.ErrUnknownTool, robinson.ErrBadArgs, robinson.ErrUnknownObject, robinson.ErrUnknownTarget,
		robinson.ErrUnreachable, robinson.ErrTooFar, robinson.ErrHandFull, robinson.ErrNotCarried,
		robinson.ErrAlreadyCarried, robinson.ErrStacked, robinson.ErrStackFull,
		robinson.ErrBadTarget, robinson.ErrSameObject, robinson.ErrNoTarget, robinson.ErrNoRecipe,
		robinson.ErrNoMaterials, robinson.ErrNoWater, robinson.ErrNotEdible, robinson.ErrCrabAlive,
		robinson.ErrBadTerrain, robinson.ErrAlreadyDug, robinson.ErrAlreadyForaged, robinson.ErrNotWoodPile, robinson.ErrNotBurning,
		robinson.ErrNoFire, robinson.ErrNotDrinkable, robinson.ErrNoTool,
	}
	for _, code := range codes {
		group, ok := groups[code]
		if !ok {
			t.Errorf("robinson-log.js does not group the error code %q", code)
			continue
		}
		dynamic("desktop.beyond_err_" + group)
	}
	if len(groups) != len(codes) {
		t.Errorf("robinson-log.js groups %d error codes, the dispatcher has %d", len(groups), len(codes))
	}

	// No key of the table is dead: it is used literally, covered by a prefix or built by the backend.
	for _, key := range ref {
		if used[key] {
			continue
		}
		covered := false
		for _, prefix := range prefixes {
			if strings.HasPrefix(key, prefix) {
				covered = true
				break
			}
		}
		if !covered {
			t.Errorf("%s is neither used by a module nor covered by a prefix", key)
		}
	}
}

// TestBeyondSpriteTables keeps the frame tables of art.js inside the atlas and makes sure that every object type and
// every structure either has a sprite or is one of the two the plan leaves to the placeholder of the renderer.
func TestBeyondSpriteTables(t *testing.T) {
	art := beyondRegRead(t, filepath.Join(beyondRegModuleDir, "art.js"))
	var atlas struct {
		Version int `json:"version"`
		Sheets  map[string]struct {
			File   string      `json:"file"`
			Cols   int         `json:"cols"`
			Rows   int         `json:"rows"`
			CW     int         `json:"cw"`
			CH     int         `json:"ch"`
			Frames [][]float64 `json:"frames"`
		} `json:"sheets"`
	}
	if err := json.Unmarshal([]byte(beyondRegRead(t, beyondRegAtlas)), &atlas); err != nil {
		t.Fatalf("parse %s: %v", beyondRegAtlas, err)
	}
	if atlas.Version != 1 {
		t.Errorf("atlas version is %d, want 1", atlas.Version)
	}
	want := map[string]int{
		"agent": 16, "agent-actions": 6, "objects": 12, "crafted": 6, "camp": 6, "salvage": 8, "wreck": 3, "fire": 4,
		"builds": 4, "deco": 6, "terrain": 9, "spray": 6,
		"coast-beach": 6, "coast-rocks": 6, "coast-shallows": 6,
		"death": 4, "corpse": 8, "blood": 4,
		"logo": 1, "icon": 1, "stuhkreis-bg": 1, "robinson-bg": 1,
	}
	if len(atlas.Sheets) != len(want) {
		t.Errorf("the atlas has %d sheets, want %d", len(atlas.Sheets), len(want))
	}
	for id, frames := range want {
		sheet, ok := atlas.Sheets[id]
		if !ok {
			t.Errorf("the atlas lacks the sheet %s", id)
			continue
		}
		if len(sheet.Frames) != frames || sheet.Cols*sheet.Rows != frames {
			t.Errorf("sheet %s: %d frames in a %dx%d grid, want %d", id, len(sheet.Frames), sheet.Cols, sheet.Rows, frames)
		}
		if sheet.CW <= 0 || sheet.CH <= 0 {
			t.Errorf("sheet %s: cell size %dx%d", id, sheet.CW, sheet.CH)
		}
		if sheet.File == "" {
			t.Errorf("sheet %s has no file", id)
			continue
		}
		if _, err := os.Stat(filepath.Join(beyondRegArtDir, sheet.File)); err != nil {
			t.Errorf("sheet %s: %v", id, err)
		}
	}

	// The frame tables must stay inside their sheets and must not use a frame twice.
	check := func(name string, frames int) map[string]string {
		t.Helper()
		table := beyondRegPairs(t, art, name)
		seen := map[string]string{}
		for key, value := range table {
			index, err := strconv.Atoi(value)
			if err != nil || index < 0 || index >= frames {
				t.Errorf("%s[%s] = %s is outside the %d frames of the sheet", name, key, value, frames)
				continue
			}
			if other, ok := seen[value]; ok {
				t.Errorf("%s[%s] and %s[%s] share the frame %s", name, key, name, other, value)
			}
			seen[value] = key
		}
		if len(table) != frames {
			t.Errorf("%s has %d entries, the sheet has %d frames", name, len(table), frames)
		}
		return table
	}
	objects := check("OBJECT", want["objects"])
	crafted := check("CRAFTED", want["crafted"])
	salvage := check("SALVAGE", want["salvage"])
	camp := check("CAMP", want["camp"])
	check("WRECK", want["wreck"])
	check("BUILD", want["builds"])
	check("DECO", want["deco"])
	check("ACTION", want["agent-actions"])
	rows := beyondRegPairs(t, art, "AGENT_ROW")
	cols := beyondRegPairs(t, art, "AGENT_COL")
	if len(rows) != 4 || len(cols) != 4 {
		t.Errorf("the agent sheet needs four rows and four columns, the tables have %d and %d", len(rows), len(cols))
	}
	if !strings.Contains(art, "const FIRE_FRAMES = "+strconv.Itoa(want["fire"])+";") {
		t.Errorf("FIRE_FRAMES must be %d", want["fire"])
	}
	if !strings.Contains(art, "const TERRAIN_FRAMES = "+strconv.Itoa(want["terrain"])+";") {
		t.Errorf("TERRAIN_FRAMES must be %d", want["terrain"])
	}
	if !strings.Contains(art, "const SPRAY_FRAMES = "+strconv.Itoa(want["spray"])+";") {
		t.Errorf("SPRAY_FRAMES must be %d", want["spray"])
	}
	if !strings.Contains(art, "const COAST_FRAMES = "+strconv.Itoa(want["coast-beach"])+";") {
		t.Errorf("COAST_FRAMES must be %d", want["coast-beach"])
	}
	if !strings.Contains(art, "const DEATH_FRAMES = "+strconv.Itoa(want["death"])+";") {
		t.Errorf("DEATH_FRAMES must be %d", want["death"])
	}
	if !strings.Contains(art, "const CORPSE_FRAMES = "+strconv.Itoa(want["corpse"])+";") {
		t.Errorf("CORPSE_FRAMES must be %d", want["corpse"])
	}
	if !strings.Contains(art, "const BLOOD_FRAMES = "+strconv.Itoa(want["blood"])+";") {
		t.Errorf("BLOOD_FRAMES must be %d", want["blood"])
	}
	// Every cause of death has its own body.
	for _, cause := range robinson.DeathCauses {
		if !strings.Contains(art, cause+":") {
			t.Errorf("the cause of death %s has no body", cause)
		}
	}
	for _, kind := range []string{"palm", "bush", "boulder", "grass", "log", "flowers"} {
		if _, ok := beyondRegPairs(t, art, "DECO")[kind]; !ok {
			t.Errorf("the decoration kind %s has no frame", kind)
		}
	}

	// The plan's object sheet carries twelve sprites, the crafted sheet six more and the salvaged sheet
	// eight more; the root and the cairn have none, the renderer draws a placeholder for them. A new type
	// without a sprite must be a deliberate decision.
	var withoutSprite []string
	for typeName := range robinson.ObjectTypes {
		if _, ok := objects[typeName]; ok {
			continue
		}
		if _, ok := crafted[typeName]; ok {
			continue
		}
		if _, ok := salvage[typeName]; ok {
			continue
		}
		if _, ok := camp[typeName]; ok {
			continue
		}
		withoutSprite = append(withoutSprite, typeName)
	}
	sort.Strings(withoutSprite)
	if strings.Join(withoutSprite, ",") != robinson.TypeRoot {
		t.Errorf("object types without a sprite: %v, want [%s]", withoutSprite, robinson.TypeRoot)
	}
	builds := beyondRegPairs(t, art, "BUILD")
	wrecks := beyondRegPairs(t, art, "WRECK")
	var buildsWithoutSprite []string
	for _, kind := range []string{
		robinson.StructureCampfire, robinson.StructureWoodPile, robinson.StructureShelter,
		robinson.StructureCairn, robinson.StructureRainCatcher, robinson.StructureHut, robinson.StructureWreck,
		robinson.StructureFishTrap, robinson.StructureGarden, robinson.StructureStill, robinson.StructureHammock,
	} {
		if _, ok := builds[kind]; ok {
			continue
		}
		if _, ok := crafted[kind]; ok {
			continue
		}
		if _, ok := wrecks[kind]; ok {
			continue
		}
		if _, ok := camp[kind]; ok {
			continue
		}
		buildsWithoutSprite = append(buildsWithoutSprite, kind)
	}
	if strings.Join(buildsWithoutSprite, ",") != robinson.StructureCairn {
		t.Errorf("structures without a sprite: %v, want [%s]", buildsWithoutSprite, robinson.StructureCairn)
	}
}

func TestBeyondRegistration(t *testing.T) {
	var row *desktop.AppManifest
	for _, app := range desktop.BuiltinApps() {
		if app.ID == "beyond" {
			a := app
			row = &a
		}
	}
	if row == nil {
		t.Fatal("desktop.BuiltinApps() has no beyond row")
	}
	if row.Name != "Beyond" || row.Version != "1.0.0" || row.Icon != "chat" || row.Entry != "builtin://beyond" ||
		row.Runtime != desktop.BuiltinRuntime || row.Category != "ai" {
		t.Errorf("beyond row has wrong fields: %+v", *row)
	}
	if row.Metadata["open_maximized"] != "true" || row.Metadata["logo_path"] != "/"+beyondRegIcon {
		t.Errorf("beyond row metadata is wrong: %v", row.Metadata)
	}
	if strings.TrimSpace(row.Description) == "" {
		t.Error("beyond row has no description")
	}

	icon, err := os.ReadFile(beyondRegIcon)
	if err != nil {
		t.Fatalf("read %s: %v", beyondRegIcon, err)
	}
	if len(icon) >= beyondRegIconLimit {
		t.Errorf("the icon is %d bytes, limit %d", len(icon), beyondRegIconLimit)
	}
	if len(icon) < 12 || string(icon[0:4]) != "RIFF" || string(icon[8:12]) != "WEBP" {
		t.Errorf("%s is not a WebP file", beyondRegIcon)
	}
	entries, err := os.ReadDir(beyondRegArtDir)
	if err != nil {
		t.Fatalf("read %s: %v", beyondRegArtDir, err)
	}
	total := 0
	for _, entry := range entries {
		if !strings.HasSuffix(entry.Name(), ".webp") {
			continue
		}
		info, err := entry.Info()
		if err != nil {
			t.Fatalf("stat %s: %v", entry.Name(), err)
		}
		total += int(info.Size())
	}
	if total > beyondRegArtBudget {
		t.Errorf("the WebP files of Beyond are %d bytes, the budget is %d", total, beyondRegArtBudget)
	}

	loader := beyondRegRead(t, "js/desktop/core/module-loader.js")
	at := strings.Index(loader, "beyond: {")
	if at < 0 {
		t.Fatal("module-loader.js has no beyond block")
	}
	block := loader[at:]
	if end := strings.Index(block, "\n        },"); end > 0 {
		block = block[:end]
	}
	if !strings.Contains(block, "appStyles('/"+beyondRegStylesheet+"')") {
		t.Errorf("the beyond loader block must load exactly /%s through appStyles", beyondRegStylesheet)
	}
	var got []string
	for _, m := range regexp.MustCompile(`'(/js/[^']+\.js)'`).FindAllStringSubmatch(block, -1) {
		got = append(got, m[1])
	}
	var want []string
	for _, file := range beyondRegModules {
		want = append(want, "/"+beyondRegModuleDir+"/"+file)
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("the loader scripts differ from the module list:\nloader:   %v\nmodules: %v", got, want)
	}

	needs := map[string][]string{
		"js/desktop/core/menus-and-routing.js":  {"if (appId === 'beyond')", "BeyondApp.render", "loadAppScript('beyond')"},
		"js/desktop/core/desktop-foundation.js": {"beyond: 'BeyondApp'", "beyond: 'By'"},
		"js/desktop/core/window-shell-runtime.js": {
			"beyond: { width: 1280, height: 800 }", "beyond: { width: 900, height: 620 }",
		},
		"js/desktop/bundles/main.bundle.js": {
			"if (appId === 'beyond')", "beyond: 'BeyondApp'", "beyond: 'By'",
			"beyond: { width: 1280, height: 800 }", "beyond: { width: 900, height: 620 }",
		},
	}
	for file, parts := range needs {
		text := beyondRegRead(t, file)
		for _, part := range parts {
			if !strings.Contains(text, part) {
				t.Errorf("%s does not contain %q (run node scripts/build-ui-bundles.js for the bundle)", file, part)
			}
		}
	}
	session := beyondRegRead(t, "js/desktop/core/session-runtime.js")
	if strings.Contains(strings.SplitN(session, "\n", 2)[0], "'beyond'") {
		t.Error("session-runtime.js must not skip the Beyond window")
	}
}
