package ui

import (
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"

	"aurago/internal/desktop"
)

var auraDriftModules = []string{
	"aura-drift-core.js",
	"aura-drift-physics.js",
	"aura-drift-track.js",
	"aura-drift-style.js",
	"aura-drift-conditions.js",
	"aura-drift-tricks.js",
	"aura-drift-features.js",
	"aura-drift-spider-ai.js",
	"aura-drift-zombie.js",
	"aura-drift-weapons.js",
	"aura-drift-projectiles.js",
	"aura-drift-modes.js",
	"aura-drift-ai.js",
	"aura-drift-race.js",
	"aura-drift-banter.js",
	"aura-drift-camera.js",
	"aura-drift-look.js",
	"aura-drift-assets.js",
	"aura-drift-surfaces.js",
	"aura-drift-ground.js",
	"aura-drift-cars.js",
	"aura-drift-scenery.js",
	"aura-drift-render.js",
	"aura-drift-terrain.js",
	"aura-drift-road.js",
	"aura-drift-wet.js",
	"aura-drift-sky.js",
	"aura-drift-envmap.js",
	"aura-drift-bridges.js",
	"aura-drift-foliage.js",
	"aura-drift-city.js",
	"aura-drift-props.js",
	"aura-drift-heroes.js",
	"aura-drift-env-fx.js",
	"aura-drift-ambient.js",
	"aura-drift-pet-decor.js",
	"aura-drift-landmarks.js",
	"aura-drift-flora.js",
	"aura-drift-flora-pack.js",
	"aura-drift-spider.js",
	"aura-drift-zombie-view.js",
	"aura-drift-weapon-meshes.js",
	"aura-drift-animals.js",
	"aura-drift-pickups.js",
	"aura-drift-actors.js",
	"aura-drift-carlight.js",
	"aura-drift-paint.js",
	"aura-drift-fx-resources.js",
	"aura-drift-fx.js",
	"aura-drift-flames.js",
	"aura-drift-fx-weapons.js",
	"aura-drift-post.js",
	"aura-drift-celebrate.js",
	"aura-drift-garage.js",
	"aura-drift-render3d.js",
	"aura-drift-pictures.js",
	"aura-drift-hud.js",
	"aura-drift-hud-fx.js",
	"aura-drift-hud-widgets.js",
	"aura-drift-audio-bank.js",
	"aura-drift-engine.js",
	"aura-drift-space.js",
	"aura-drift-audio.js",
	"aura-drift-music.js",
	"aura-drift-career.js",
	"aura-drift-ui.js",
	"aura-drift-ui-cards.js",
	"aura-drift-ui-career.js",
	"aura-drift-woof-lines.js",
	"aura-drift-woof.js",
	"aura-drift-shell-support.js",
	"aura-drift.js",
}

// Aura Drift is a first-party offline racing app. These checks keep its shell
// registration, module order, assets and sixteen locale bundles aligned.
func TestAuraDriftAppRegistration(t *testing.T) {
	t.Parallel()

	loader := readDesktopAssetText(t, "js/desktop/core/module-loader.js")
	modules := auraDriftModules
	previous := strings.Index(loader, "'aura-drift': {")
	if previous < 0 {
		t.Fatal("module loader has no aura-drift entry")
	}
	runtimeIndex := strings.Index(loader[previous:], "'/js/vendor/aura-drift/three-runtime.js'")
	coreIndex := strings.Index(loader[previous:], "'/js/desktop/apps/aura-drift-core.js'")
	if runtimeIndex < 0 || coreIndex < 0 || runtimeIndex > coreIndex {
		t.Fatal("the three.js runtime must load before aura-drift-core.js")
	}
	for _, name := range modules {
		index := strings.Index(loader, "/js/desktop/apps/"+name)
		if index <= previous {
			t.Fatalf("module %s is missing or out of order in the loader", name)
		}
		previous = index
		if _, err := os.Stat(filepath.Join("js", "desktop", "apps", name)); err != nil {
			t.Fatalf("module %s does not exist: %v", name, err)
		}
	}
	if !strings.Contains(loader, "/css/desktop-app-aura-drift.css") {
		t.Fatal("module loader misses the Aura Drift stylesheet")
	}
	if !strings.Contains(loader, "'aura-drift': ['aura_drift']") {
		t.Fatal("module loader misses the aura_drift i18n section")
	}
	for _, path := range []string{
		filepath.Join("css", "desktop-app-aura-drift.css"),
		filepath.Join("img", "desktop-icons", "aura-drift.svg"),
		// The voice commentary runs in a worker of its own.
		filepath.Join("js", "desktop", "apps", "aura-drift-woof-worker.js"),
		filepath.Join("js", "desktop", "apps", "aura-drift-woof-runtime.js"),
		filepath.Join("js", "desktop", "apps", "aura-drift-woof-text.js"),
		// The weights of the voice ship with the game: the racer stays offline.
		filepath.Join("3d", "aura-drift", "voice", "woof_int8.npz"),
		filepath.Join("3d", "aura-drift", "voice", "LICENSE.txt"),
		filepath.Join("3d", "aura-drift", "voice", "NOTICE.txt"),
	} {
		if _, err := os.Stat(path); err != nil {
			t.Fatalf("missing Aura Drift asset %s: %v", path, err)
		}
	}

	for _, manifest := range []string{
		filepath.Join("3d", "aura-drift", "v1", "manifest.json"),
		filepath.Join("3d", "aura-drift", "audio", "manifest.json"),
	} {
		if info, err := os.Stat(manifest); err != nil || info.Size() < 20 {
			t.Fatalf("missing or empty Aura Drift manifest %s: %v", manifest, err)
		}
	}

	css := readDesktopAssetText(t, "css/desktop-app-aura-drift.css")
	if !strings.Contains(css, ":focus-visible") || !strings.Contains(css, ".agdrift-sr-only") {
		t.Fatal("Aura Drift stylesheet must keep keyboard focus and screen-reader affordances")
	}
	if !strings.Contains(css, ".agdrift-load-error") {
		t.Fatal("Aura Drift stylesheet must style the visible stale-assets error panel")
	}
	canvasRuleRe := regexp.MustCompile(`\.agdrift-gl,\s*\.agdrift-world,\s*\.agdrift-hud\s*\{([^}]*)\}`)
	canvasRule := canvasRuleRe.FindStringSubmatch(css)
	if len(canvasRule) < 2 || !strings.Contains(canvasRule[1], "width: 100%") || !strings.Contains(canvasRule[1], "height: 100%") {
		t.Fatal("Aura Drift canvases must declare width: 100% and height: 100% so HiDPI backing stores do not overflow")
	}
	uiSource := readDesktopAssetText(t, "js/desktop/apps/aura-drift-ui.js")
	if !strings.Contains(uiSource, "aria-hidden") {
		t.Fatal("pointer-only touch controls must be hidden from screen readers")
	}
	/* The stale-loader guard itself lives in aura-drift-shell-support.js; the shell must still
	   show the error when a stale loader does not know that file. */
	support := readDesktopAssetText(t, "js/desktop/apps/aura-drift-shell-support.js")
	for _, marker := range []string{"shellMissingModules", "shellNoopPost"} {
		if !strings.Contains(support, marker) {
			t.Fatalf("Aura Drift shell support lost its stale-loader guard %s", marker)
		}
	}
	shell := readDesktopAssetText(t, "js/desktop/apps/aura-drift.js")
	for _, marker := range []string{"shellMissingModules", "showLoadError"} {
		if !strings.Contains(shell, marker) {
			t.Fatalf("Aura Drift shell lost its stale-loader guard %s", marker)
		}
	}

	routing := readDesktopAssetText(t, "js/desktop/core/menus-and-routing.js")
	if !strings.Contains(routing, "appId === 'aura-drift'") || !strings.Contains(routing, "window.AuraDriftApp.render") {
		t.Fatal("desktop routing does not mount Aura Drift")
	}
	bundle := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	if !strings.Contains(bundle, "'aura-drift': 'AuraDriftApp'") {
		t.Fatal("main bundle is stale; run npm run build:ui")
	}

	var found *desktop.AppManifest
	apps := desktop.BuiltinApps()
	for i := range apps {
		if apps[i].ID == "aura-drift" {
			found = &apps[i]
			break
		}
	}
	if found == nil {
		t.Fatal("builtin app catalog has no aura-drift entry")
	}
	if found.Category != "games" {
		t.Fatalf("aura-drift category = %q, want games", found.Category)
	}
	if found.Metadata["open_maximized"] != "true" {
		t.Fatal("Aura Drift must open maximized")
	}
	if found.Metadata["logo_path"] != "/img/desktop-icons/aura-drift.svg" {
		t.Fatalf("aura-drift logo_path = %q", found.Metadata["logo_path"])
	}
}

func TestAuraDriftLocaleKeysCoverAllLanguages(t *testing.T) {
	t.Parallel()

	required := []string{
		"desktop.app_aura_drift", "aura_drift.title", "aura_drift.subtitle",
		"aura_drift.quick_race", "aura_drift.time_trial", "aura_drift.cup",
		"aura_drift.daily", "aura_drift.track", "aura_drift.laps",
		"aura_drift.quality", "aura_drift.auto", "aura_drift.low",
		"aura_drift.medium", "aura_drift.high", "aura_drift.ultra",
		"aura_drift.sound", "aura_drift.music", "aura_drift.muted", "aura_drift.weapons_off",
		"aura_drift.reduced_motion", "aura_drift.show_ghost",
		"aura_drift.voice", "aura_drift.voice_note",
		"aura_drift.voice_credit", "aura_drift.voice_credit_url",
		"aura_drift.controls_hint", "aura_drift.best_lap", "aura_drift.record",
		"aura_drift.start", "aura_drift.pause", "aura_drift.resume",
		"aura_drift.restart", "aura_drift.menu", "aura_drift.results",
		"aura_drift.finish", "aura_drift.position", "aura_drift.new_record",
		"aura_drift.next_track", "aura_drift.ready", "aura_drift.lap",
		"aura_drift.weapon", "aura_drift.loading", "aura_drift.catchup",
		"aura_drift.load_error_hint",
		"aura_drift.style", "aura_drift.combo", "aura_drift.sector",
		"aura_drift.best_combo", "aura_drift.conditions",
		"aura_drift.daily_route", "aura_drift.rivals", "aura_drift.garage.hint",
	}
	// Every id-based key the shell, HUD, banter and props build at run time.
	ids := func(prefix, suffix string, list ...string) {
		for _, id := range list {
			required = append(required, "aura_drift."+prefix+id+suffix)
		}
	}
	drivers := []string{"viktor", "rosi", "bruno", "heidi", "ilse", "gustav", "kurt", "dolores"}
	cars := []string{"vektor", "kobalt", "lumen", "tundra", "softeis", "maehkoenig", "couch", "bertha"}
	biomes := []string{"alpine", "desert", "harbour", "salt", "forest", "industry", "glacier", "metro"}
	tracks := []string{"alpenpass", "wuesten-canyon", "neon-hafen", "salzsee", "wald-rallye", "industrie-ring", "gletscherpass", "metropolis"}
	weapons := []string{
		"oil", "gnome_mine", "emp", "rocket", "mg", "shield", "ducks", "railgun", "flamethrower",
		"frost", "air_horn", "black_hole", "disco", "glove", "harpoon", "cow", "cloak", "overdrive",
		"popcorn", "bubblegum", "stink_bomb", "nitro_thief", "sticky_bomb",
		"banana", "trampoline", "anvil", "shrink_ray",
	}
	modes := []string{"quick", "time_trial", "cup", "daily", "drift_attack", "elimination", "hot_potato"}
	ids("mode.", ".desc", modes...)
	ids("mode.", ".name", "drift_attack", "elimination", "hot_potato")
	ids("car.", ".tag", cars...)
	ids("car.", ".quirk", cars...)
	ids("driver.", ".bio", drivers...)
	ids("biome.", "", biomes...)
	ids("track.", ".blurb", tracks...)
	ids("weapon.", ".name", weapons...)
	ids("weapon.", ".hint", weapons...)
	ids("gift.", "", "nitro", "shield", "repair")
	ids("hud.", "", "super_turbo")
	ids("stat.", "", "power", "grip", "mass", "top", "air")
	ids("trick.", "",
		"air_time", "barrel_roll", "double_barrel", "front_flip", "back_flip", "flat_spin", "spin_720", "corkscrew",
		"cow_vault", "perfect_start", "drift_blue", "drift_orange", "drift_pink", "slingshot", "reverse_hero", "j_turn")
	ids("landing.", "", "perfect", "good", "wobble", "pancake")
	ids("title.", "",
		"pacifist", "brake_coward", "cow_bowler", "air_force", "pancake_chef", "wall_lover", "drift_king", "reverse_hero",
		"sausage_baron", "disco_fever", "gardener", "ice_man", "sofa_king", "big_bertha", "last_but_loud", "solid_driver")
	ids("medal.", "", "bronze", "silver", "gold", "none")
	ids("hud.", "",
		"final_lap", "lap_of", "eliminated", "next_out", "bomb", "have_bomb", "pass_it", "clock", "score", "perfect_start",
		"wheelspin", "slingshot", "drift1", "drift2", "drift3", "near_miss", "boost", "strike", "cow_bowling", "respawn",
		"shield", "frozen", "toast", "disco", "cloak", "overdrive", "wrong_way", "sweeper", "delta",
		"spider_ahead", "spider_hit", "spider_web", "spider_web_snap", "webbed", "zombie_hit",
		"mini", "squashed", "rear_view", "lock", "hit_confirm", "clean_lap", "hit_streak", "warn_anvil", "warn_shrink")
	ids("settings.", "",
		"camera", "camera_chase", "camera_high", "camera_drone", "camera_bumper", "car", "livery", "tab_mode", "tab_car",
		"tab_track", "tab_settings", "tab_controls", "loading_assets", "fallback_note", "credits", "reset_bests")
	ids("controls.", "",
		"steer", "throttle", "brake_reverse", "handbrake", "drift_turbo", "nitro", "fire", "camera", "look_back", "horn", "rescue",
		"pause", "restart", "air_roll", "air_flip", "air_spin", "arsenal_title")
	ids("weather.", "", "clear", "fog", "snow", "heat", "glare", "rain", "mist", "haze", "sparks")
	ids("surface.", "", "asphalt", "salt", "wet", "gravel", "mud", "ice", "oil", "sand", "snow")
	ids("sign.", "",
		"cow_priority", "brake_is_cowardly", "sofa_lane", "gnomes_watching", "no_wheelies", "speed_limit_ish", "caution_ducks",
		"free_hugs_ahead", "last_exit_pizza", "mind_the_gap", "drift_zone", "you_are_here", "turn_left_maybe", "wrong_way_fun",
		"hold_my_nitro", "honk_for_cow")
	ids("brand.", "", "wurstwerk", "muhmilch", "turbotoast", "sofaspeed", "gnombau", "nebelhorn", "entenbank", "plueschreifen")
	ids("result.", "", "score", "tricks", "air_time", "animals", "smashed", "cup_total", "eliminated_at", "survived", "top_speed")
	ids("photo.", "", "label", "air", "drift", "speed", "duck", "cow")
	for _, driver := range drivers {
		ids("banter."+driver+".", "", "pass", "passed", "hit", "got_you", "wreck", "win", "style", "spider", "zombie")
	}
	for n := 1; n <= 30; n++ {
		required = append(required, "aura_drift.marshal."+strconv.Itoa(n))
	}
	// The career: ranks, chapters, goal texts, event card and results page.
	required = append(required,
		"aura_drift.settings.tab_career", "aura_drift.nav_hint",
		"aura_drift.career.continue", "aura_drift.career.begin", "aura_drift.career.chapter", "aura_drift.career.locked",
		"aura_drift.career.stars_of", "aura_drift.career.rank", "aura_drift.career.next_rank", "aura_drift.career.event",
		"aura_drift.career.goals", "aura_drift.career.start_event", "aura_drift.career.back", "aura_drift.career.retry",
		"aura_drift.career.next_event", "aura_drift.career.next_up", "aura_drift.career.no_star", "aura_drift.career.new_stars",
		"aura_drift.career.chapter_open", "aura_drift.career.rank_up", "aura_drift.career.complete", "aura_drift.career.night",
		"aura_drift.career.day", "aura_drift.career.laps", "aura_drift.career.rivals", "aura_drift.career.you",
		"aura_drift.career.cup_note", "aura_drift.career.all_tracks", "aura_drift.career.star_on", "aura_drift.career.star_off",
		"aura_drift.result.standings", "aura_drift.result.sectors", "aura_drift.result.laps", "aura_drift.result.out",
		"aura_drift.result.winner")
	ids("career.chapter.", ".name", "1", "2", "3", "4")
	ids("career.chapter.", ".desc", "1", "2", "3", "4")
	ids("career.rank.", "", "rookie", "club", "challenger", "contender", "pro", "veteran", "champion", "legend")
	ids("career.goal.", "", "finish", "pos", "win", "won", "time", "score", "clean", "clean0", "drifts", "combo", "survive", "cup")

	placeholder := regexp.MustCompile(`\{\w+\}`)
	english := readMergedLangMap(t, "en")
	var driftKeys []string
	for key := range english {
		if strings.HasPrefix(key, "aura_drift.") {
			driftKeys = append(driftKeys, key)
		}
	}
	if len(driftKeys) < 330 {
		t.Fatalf("en has %d aura_drift keys, want at least 330", len(driftKeys))
	}
	// The explicit list must be part of en, and every en key must stay in the list's family.
	for _, key := range required {
		if strings.TrimSpace(english[key]) == "" {
			t.Fatalf("en missing required Aura Drift key %s", key)
		}
	}
	driftKeys = append(driftKeys, "desktop.app_aura_drift")

	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		values := readMergedLangMap(t, lang)
		for _, key := range required {
			if strings.TrimSpace(values[key]) == "" {
				t.Fatalf("%s missing Aura Drift translation key %s", lang, key)
			}
		}
		for _, key := range driftKeys {
			value := values[key]
			if strings.TrimSpace(value) == "" {
				t.Fatalf("%s missing Aura Drift translation key %s", lang, key)
			}
			if strings.ContainsRune(value, rune(0xFFFD)) {
				t.Fatalf("%s key %s contains U+FFFD", lang, key)
			}
			for _, token := range placeholder.FindAllString(english[key], -1) {
				if !strings.Contains(value, token) {
					t.Fatalf("%s key %s dropped placeholder %s", lang, key, token)
				}
			}
		}
		if lang == "en" {
			continue
		}
		differ, total := 0, 0
		for _, key := range driftKeys {
			if strings.HasPrefix(key, "aura_drift.banter.") {
				total++
				if values[key] != english[key] {
					differ++
				}
			}
		}
		if total == 0 || differ*100 < total*60 {
			t.Fatalf("%s translates only %d of %d banter lines (need 60 percent)", lang, differ, total)
		}
	}
}

func TestAuraDriftBanterLinesCarrySeveralWordings(t *testing.T) {
	t.Parallel()

	// Every spoken line holds its wordings, one per line of its value. The radio
	// shows one of them and the voice speaks the english original of the same one,
	// so a line never sounds the same twice in a row.
	english := readMergedLangMap(t, "en")
	lines := 0
	for key, value := range english {
		if !strings.HasPrefix(key, "aura_drift.banter.") && !strings.HasPrefix(key, "aura_drift.marshal.") {
			continue
		}
		lines++
		words := strings.Split(value, "\n")
		if len(words) < 5 {
			t.Fatalf("en %s has %d wordings, want at least 5", key, len(words))
		}
		seen := map[string]bool{}
		for _, word := range words {
			word = strings.TrimSpace(word)
			if word == "" {
				t.Fatalf("en %s has an empty wording", key)
			}
			if seen[word] {
				t.Fatalf("en %s repeats the wording %q", key, word)
			}
			seen[word] = true
		}
	}
	if lines < 70 {
		t.Fatalf("en has %d banter lines, want at least 70", lines)
	}

	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		values := readMergedLangMap(t, lang)
		for key, value := range english {
			if !strings.HasPrefix(key, "aura_drift.banter.") && !strings.HasPrefix(key, "aura_drift.marshal.") {
				continue
			}
			words := strings.Split(value, "\n")
			local := strings.Split(values[key], "\n")
			if len(local) != len(words) {
				t.Fatalf("%s %s has %d wordings, want %d", lang, key, len(local), len(words))
			}
			seen := map[string]bool{}
			for _, word := range local {
				word = strings.TrimSpace(word)
				if word == "" {
					t.Fatalf("%s %s has an empty wording", lang, key)
				}
				if seen[word] {
					t.Fatalf("%s %s repeats the wording %q", lang, key, word)
				}
				seen[word] = true
			}
		}
	}
}

func TestAuraDriftShipsNoExternalResources(t *testing.T) {
	t.Parallel()

	// The voice commentary runs in a worker of its own, so it is not in the module
	// list, but it belongs to the racer and must stay offline as well.
	names := append(append([]string{}, auraDriftModules...),
		"aura-drift-woof-worker.js", "aura-drift-woof-runtime.js", "aura-drift-woof-text.js")
	for _, name := range names {
		source := readDesktopAssetText(t, filepath.Join("js", "desktop", "apps", name))
		for _, forbidden := range []string{"https://", "http://", "fetch(", "XMLHttpRequest", "import("} {
			if forbidden == "fetch(" && name == "aura-drift-assets.js" {
				// The asset loader may fetch only versioned same-origin URLs.
				if strings.Count(source, "fetch(") != strings.Count(source, "fetch(AD.assetURL(") {
					t.Fatalf("%s calls fetch( without AD.assetURL(", name)
				}
				continue
			}
			if strings.Contains(source, forbidden) {
				t.Fatalf("%s contains %q; the racer must stay fully offline", name, forbidden)
			}
		}
	}
}

// AdGuard/EasyList hide [class^="ad-"] with display:none !important. The racer
// once shipped ad-overlay/ad-panel and was invisible with no console error.
// agdrift- contains no "ad" substring, so even [class*="ad"] rules miss it.
func TestAuraDriftAvoidsAdBlockerClassPrefix(t *testing.T) {
	t.Parallel()
	blockedPrefix := regexp.MustCompile(`(^|[^A-Za-z0-9_-])ad-[a-z]`)
	// Only shipped sources: this test file itself contains the pattern literal.
	paths := []string{
		"css/desktop-app-aura-drift.css",
		"js/desktop/apps/aura-drift.js",
		"js/desktop/apps/aura-drift-ui.js",
		"js/desktop/apps/aura-drift-ui-cards.js",
		"js/desktop/apps/aura-drift-ui-career.js",
		"js/desktop/apps/aura-drift-career.js",
	}
	for _, path := range paths {
		content := readDesktopAssetText(t, path)
		if loc := blockedPrefix.FindStringIndex(content); loc != nil {
			start := loc[0]
			if start > 40 {
				start -= 40
			}
			end := loc[1] + 40
			if end > len(content) {
				end = len(content)
			}
			t.Fatalf("%s still uses an ad blocker-vulnerable class: ...%s...", path, content[start:end])
		}
	}
	css := readDesktopAssetText(t, "css/desktop-app-aura-drift.css")
	for _, required := range []string{".agdrift-root", ".agdrift-overlay", ".agdrift-panel", ".agdrift-hud"} {
		if !strings.Contains(css, required) {
			t.Fatalf("Aura Drift stylesheet lost %s", required)
		}
	}
	ui := readDesktopAssetText(t, "js/desktop/apps/aura-drift-ui.js")
	for _, required := range []string{"agdrift-panel agdrift-menu", "agdrift-primary", "agdrift-touch-btn"} {
		if !strings.Contains(ui, required) {
			t.Fatalf("Aura Drift UI lost %s", required)
		}
	}
}

// Only hud-fx.js declares TAU; the speedometer glow arc once used a bare TAU and
// threw ReferenceError as soon as boost or slipstream was active during a race.
func TestAuraDriftHUDUsesKitTAU(t *testing.T) {
	t.Parallel()
	hud := readDesktopAssetText(t, "js/desktop/apps/aura-drift-hud.js")
	if loc := regexp.MustCompile(`(^|[^.\w])TAU([^\w]|$)`).FindStringIndex(hud); loc != nil {
		t.Fatalf("aura-drift-hud.js uses a bare TAU (%q); use kit.TAU", hud[loc[0]:loc[1]])
	}
}

// A graphics tier change reallocates the WebGL drawing buffer, and the browser
// composites whatever the buffer holds. The tier is applied after the render, the
// buffer is empty and the screen goes black for one frame - once per tier change,
// for the whole race. The tier therefore has to be applied before the render, and
// a resize (the observer runs after the animation frame) has to repaint at once.
func TestAuraDriftKeepsTheCanvasFilledAcrossTierChanges(t *testing.T) {
	t.Parallel()

	shell := readDesktopAssetText(t, "js/desktop/apps/aura-drift.js")
	start := strings.Index(shell, "function frame(now, dt)")
	if start < 0 {
		t.Fatal("Aura Drift shell has no frame loop")
	}
	frame := shell[start:]
	governor := strings.Index(frame, "governor.sample(dt)")
	if governor < 0 {
		t.Fatal("Aura Drift frame loop lost the quality governor")
	}
	// The frame draws the race twice: the scene that is prepared before the start (that path
	// never samples the governor) and the race itself. The render that follows the sample is
	// the one a tier change has to precede.
	draw := strings.Index(frame[governor:], "renderer.render(race, lastPose")
	if draw < 0 {
		t.Fatal("Aura Drift frame loop must render the race after it sampled the governor")
	}
	resize := strings.Index(shell, "function resize()")
	if resize < 0 {
		t.Fatal("Aura Drift shell has no resize handler")
	}
	if !strings.Contains(shell[resize:], "repaint()") {
		t.Fatal("Aura Drift must repaint after a resize: the resize observer runs after the animation frame, so the empty buffer would be composited as a black frame")
	}
	if !strings.Contains(shell, "function repaint()") {
		t.Fatal("Aura Drift shell lost the repaint helper")
	}
	// A broken gauge must not take the 3D view down with it: the frame loop reads
	// a failed frame as a dead renderer and drops the race to the 2D view.
	if !strings.Contains(shell, "hudFailed") {
		t.Fatal("Aura Drift must contain a failing HUD instead of dropping the 3D view")
	}
	// The canvases are sized by the stylesheet (absolute, inset 0). An inline pixel
	// size makes the window content overflow, which brings a scrollbar and a
	// resize loop with it.
	for _, file := range []string{"aura-drift-render3d.js", "aura-drift-render.js", "aura-drift-hud.js"} {
		source := readDesktopAssetText(t, filepath.Join("js", "desktop", "apps", file))
		if strings.Contains(source, "canvas.style.width") {
			t.Fatalf("%s writes an inline pixel size on the canvas; the stylesheet sizes it", file)
		}
	}
	renderer := readDesktopAssetText(t, "js/desktop/apps/aura-drift-render3d.js")
	if !strings.Contains(renderer, "setSize(applied.w, applied.h, false)") {
		t.Fatal("the three.js renderer must not write an inline pixel size on the canvas")
	}
	if !strings.Contains(renderer, "applied.dpr") {
		t.Fatal("the three.js renderer must only reallocate the drawing buffer when the size really changed")
	}
}

// A hidden or inactive window draws nothing, and the browser can drop the canvas
// texture while it is out of sight. The first frame back would then composite an
// empty canvas: the view has to be painted again as soon as the window returns.
func TestAuraDriftRepaintsWhenTheWindowComesBack(t *testing.T) {
	t.Parallel()

	shell := readDesktopAssetText(t, "js/desktop/apps/aura-drift.js")
	loop := strings.Index(shell, "function loop(now)")
	if loop < 0 {
		t.Fatal("Aura Drift shell has no frame loop")
	}
	if !strings.Contains(shell[loop:loop+900], "repaint()") {
		t.Fatal("Aura Drift must repaint when the window becomes active again: nothing is drawn while it is inactive, so the first frame back can be a black canvas")
	}
	visibility := strings.Index(shell, "onVisibility()")
	if visibility < 0 {
		t.Fatal("Aura Drift shell has no visibility handler")
	}
	if !strings.Contains(shell[visibility:visibility+700], "repaint()") {
		t.Fatal("Aura Drift must repaint when the tab becomes visible again: the browser can drop the canvas texture while the tab is hidden")
	}
	// The repaint has to draw the current view, not just poke the renderer.
	paint := strings.Index(shell, "function repaint()")
	if paint < 0 {
		t.Fatal("Aura Drift shell lost the repaint helper")
	}
	repaint := shell[paint : paint+600]
	if !strings.Contains(repaint, "renderer.render(") || !strings.Contains(repaint, "renderer.showcase(") {
		t.Fatal("the Aura Drift repaint must draw the current view")
	}
}

// A changed asset set reloads the page. The server answers a request for an older
// asset set with 409 "Asset version changed. Reload this page.". Running on with
// the old version means the model kit never arrives and the race shows stand-ins,
// so the asset loader reloads the page - once per conflict, at most three times per
// session, so a server that keeps changing cannot become a reload loop.
func TestAuraDriftReloadsWhenTheAssetSetChanged(t *testing.T) {
	t.Parallel()

	assets := readDesktopAssetText(t, "js/desktop/apps/aura-drift-assets.js")
	conflict := strings.Index(assets, "409")
	if conflict < 0 {
		t.Fatal("the Aura Drift asset loader must know the version conflict of the server")
	}
	if !strings.Contains(assets, "reloadForNewVersion") {
		t.Fatal("the Aura Drift asset loader must reload the page when the asset set changed")
	}
	if !strings.Contains(assets, "location.reload()") {
		t.Fatal("the Aura Drift asset loader must reload the page when the asset set changed")
	}
	// A server that keeps changing must not turn into a reload loop.
	if !strings.Contains(assets, "VERSION_RELOAD_MAX") {
		t.Fatal("the Aura Drift version reload must be bounded")
	}
}

// A reallocated drawing buffer is empty, and the browser composites the empty
// canvas until the GPU hands over the new frame. That gap is the black play
// field, and it lasts as long as the GPU needs for one frame. The frame that
// follows the reallocation therefore has to wait for the GPU.
func TestAuraDriftWaitsForTheFrameAfterABufferChange(t *testing.T) {
	t.Parallel()

	renderer := readDesktopAssetText(t, "js/desktop/apps/aura-drift-render3d.js")
	if !strings.Contains(renderer, "needsPresent = true") {
		t.Fatal("the three.js renderer must mark the empty drawing buffer after a reallocation")
	}
	if !strings.Contains(renderer, "function presentNow()") {
		t.Fatal("the three.js renderer must present the frame after a reallocation")
	}
	if !strings.Contains(renderer, "getContext().finish()") {
		t.Fatal("the Aura Drift renderer must wait for the GPU after a reallocation, or the browser composites the empty canvas as a black play field")
	}
	// The wait belongs to the frame that follows the reallocation, not to the
	// reallocation itself.
	size := strings.Index(renderer, "renderer.setSize(applied.w, applied.h, false)")
	if size < 0 {
		t.Fatal("the three.js renderer must hand the size over to the drawing buffer")
	}
	present := strings.Index(renderer, "function presentNow()")
	render := strings.Index(renderer, "render(r, pose, dt, reduced) {")
	if present < 0 || render < 0 || present > render {
		t.Fatal("the Aura Drift renderer must wait for the frame after the reallocation")
	}
	body := renderer[render:]
	if end := strings.Index(body[1:], "\n            },"); end > 0 {
		body = body[:end+1]
	}
	if !strings.Contains(body, "presentNow()") {
		t.Fatal("the Aura Drift render must present the frame after a reallocation")
	}
}

// A tier change rebuilds the scene: shadow map, light pool, environment and
// composer. The drawing buffer is reallocated in the middle of that, and the
// browser composites the empty canvas until the new picture is there. On a slow
// GPU the rebuild takes a full second, and the play field stays black for that
// whole second - and a drifting car is what makes the governor change the tier
// in the first place. So the reallocation waits for the draw that fills the
// buffer again, and the rebuild runs before it.
func TestAuraDriftAllocatesTheDrawingBufferRightBeforeTheDraw(t *testing.T) {
	t.Parallel()

	renderer := readDesktopAssetText(t, "js/desktop/apps/aura-drift-render3d.js")
	// Applying a tier must not reallocate the drawing buffer.
	apply := strings.Index(renderer, "setQuality(name) {")
	if apply < 0 {
		t.Fatal("the three.js renderer has no quality setter")
	}
	applyBlock := renderer[apply:]
	if end := strings.Index(applyBlock, "\n            },"); end > 0 {
		applyBlock = applyBlock[:end]
	}
	if strings.Contains(applyBlock, "setSize(") {
		t.Fatal("a tier change must not reallocate the drawing buffer: the empty canvas would stand on the screen for the whole rebuild")
	}
	if !strings.Contains(applyBlock, "applySize()") {
		t.Fatal("a tier change has to hand the new size over")
	}
	// The reallocation waits for the draw that fills the buffer again.
	commit := strings.Index(renderer, "function commitSize()")
	if commit < 0 {
		t.Fatal("the three.js renderer must hand the size over to the drawing buffer in the draw")
	}
	if !strings.Contains(renderer[commit:commit+900], "setSize(") {
		t.Fatal("commitSize has to reallocate the drawing buffer")
	}
	render := strings.Index(renderer, "render(r, pose, dt, reduced) {")
	if render < 0 {
		t.Fatal("the three.js renderer has no race frame")
	}
	body := renderer[render:]
	if end := strings.Index(body[1:], "\n            },"); end > 0 {
		body = body[:end+1]
	}
	if !strings.Contains(body, "commitSize()") {
		t.Fatal("the race frame must hand the size over to the drawing buffer before it draws")
	}
	// The programs of the new tier are compiled while the canvas still holds the
	// old picture, so the empty canvas is not on screen while they compile.
	if !strings.Contains(body, "warmUp()") {
		t.Fatal("the race frame must compile the programs of a new tier before the drawing buffer is reallocated")
	}
}
