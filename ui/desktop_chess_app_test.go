package ui

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"strings"
	"testing"
)

func TestDesktopChessAppAssetsAreLocalAndLazy(t *testing.T) {
	t.Parallel()

	loader := readEmbeddedText(t, "js/desktop/core/module-loader.js")
	for _, want := range []string{
		"'chess'",
		"'/css/cm-chessboard.css'",
		"'/css/desktop-app-chess.css'",
		"'/js/desktop/apps/chess-engine.js'",
		"'/js/desktop/apps/chess-agent.js'",
		"'/js/desktop/apps/chess-commentary.js'",
		"'/js/desktop/apps/chess-fx.js'",
		"'/js/desktop/apps/chess-table.js'",
		"'/js/desktop/apps/chess-coach.js'",
		"'/js/desktop/apps/chess-3d-stage.js'",
		"'/js/desktop/apps/chess-3d-markers.js'",
		"'/js/desktop/apps/chess-3d-sound.js'",
		"'/js/desktop/apps/chess-3d-queue.js'",
		"'/js/desktop/apps/chess-3d-duel-kit.js'",
		"'/js/desktop/apps/chess-3d-duel-fx.js'",
		"'/js/desktop/apps/chess-3d-duel-camera.js'",
		"'/js/desktop/apps/chess-3d-grip.js'",
		"'/js/desktop/apps/chess-3d-duel-pack.js'",
		"'/js/desktop/apps/chess-3d-duel.js'",
		"'/js/desktop/apps/chess-3d-shatter.js'",
		"'/js/desktop/apps/chess-3d-figures.js'",
		"'/js/desktop/apps/chess-3d.js'",
		"'/js/desktop/apps/chess-3d-mode.js'",
		"'/js/desktop/apps/chess.js'",
		"'/js/vendor/three.min.js'",
		"'/js/vendor/GLTFLoader.min.js'",
		"'/js/vendor/OrbitControls.min.js'",
	} {
		if !strings.Contains(loader, want) {
			t.Fatalf("desktop chess lazy asset registry missing marker %q", want)
		}
	}

	app := readEmbeddedText(t, "js/desktop/apps/chess.js")
	for _, want := range []string{
		"import('/js/vendor/chess-vendor.esm.js')",
		"createChessEngine",
		"createChessAgentClient",
		"createChessFx",
		"window.ChessApp = { render, dispose }",
		"requestPromotionChoice",
		"ResizeObserver",
		"fitBoardToShell",
		"desktop.cancel",
		/* the coordinates live in the wood rim and the plates paint the clocks */
		"showCoordinates: false",
		"window.ChessTable?.mount(state)",
		"window.ChessTable?.update(state)",
		"state.refs.root.classList.toggle('is-flipped', black)",
	} {
		if !strings.Contains(app, want) {
			t.Fatalf("desktop chess app missing marker %q", want)
		}
	}

	fx := readEmbeddedText(t, "js/desktop/apps/chess-fx.js")
	for _, want := range []string{
		"window.createChessFx",
		"window.createChessAudio",
		"window.renderChessTemplate",
		"playMoveFx",
		"showResult",
		"vd-chess-material-bar",
		"data-board-skin",
		"prefers-reduced-motion",
		/* the table around the board and the lit playing surface */
		"data-plate=\"' + side + '\"",
		"data-plate-clock",
		"data-rim-coords",
		"vd-chess-surface",
		"vd-chess-keys",
		/* six skins: the vendor four plus marble and slate */
		"'marble', 'slate'",
		"state.refs.root.dataset.chessSkin = skin",
	} {
		if !strings.Contains(fx, want) {
			t.Fatalf("desktop chess fx missing marker %q", want)
		}
	}

	table := readEmbeddedText(t, "js/desktop/apps/chess-table.js")
	for _, want := range []string{
		"window.ChessTable = { mount, update, bindSquares }",
		"desktop.chess_square_empty",
		"desktop.chess_square_keys",
		"desktop.chess_legal_target",
		/* the plate on top belongs to the side that is not at the bottom */
		"renderPlate(ui.top, state, blackAtBottom ? 'w' : 'b')",
		"renderPlate(ui.bottom, state, blackAtBottom ? 'b' : 'w')",
		/* the rim is a 10x10 grid: one rim cell around eight board cells */
		"span.style.gridArea = row + ' / ' + col;",
		"desktop.chess_you",
		"desktop.chess_opponent_computer",
	} {
		if !strings.Contains(table, want) {
			t.Fatalf("desktop chess table missing marker %q", want)
		}
	}

	stage := readEmbeddedText(t, "js/desktop/apps/chess-3d-stage.js")
	for _, want := range []string{
		"window.ChessStage3D",
		"createGrainVariants",
		"createStudioEnvironment",
		"createCoordLabels",
		/* the table of solid wood, the contact shadow and the room behind the board */
		"createWoodTextures",
		"createWoodTable",
		"createShadowTexture",
		"createBackdropTexture",
	} {
		if !strings.Contains(stage, want) {
			t.Fatalf("desktop chess 3D stage missing marker %q", want)
		}
	}

	markers := readEmbeddedText(t, "js/desktop/apps/chess-3d-markers.js")
	for _, want := range []string{
		"window.ChessMarkers3D",
		/* the layer decides which marks a position and a selection ask for */
		"function show(data, view)",
		/* marks are kept by key, so a new position only touches what changed */
		"const marks = new Map();",
		"if (!wanted.has(key)) drop(key);",
		/* a mark fades in, and reduced motion gets the steady opacity instead */
		"FADE_MS",
		"reduced",
	} {
		if !strings.Contains(markers, want) {
			t.Fatalf("desktop chess 3D markers missing marker %q", want)
		}
	}

	engine := readEmbeddedText(t, "js/desktop/apps/chess-engine.js")
	for _, want := range []string{
		"'/js/vendor/stockfish/stockfish-19-lite-single.js'",
		"new Worker(workerUrl)",
		"postMessage('uci')",
		"postMessage('go depth '",
		"' movetime '",
		"postMessage('stop')",
		"pendingSearch",
	} {
		if !strings.Contains(engine, want) {
			t.Fatalf("desktop chess engine missing marker %q", want)
		}
	}

	agent := readEmbeddedText(t, "js/desktop/apps/chess-agent.js")
	for _, want := range []string{
		"'/api/desktop/chess/agent-move'",
		"legal_moves",
		"player_color",
	} {
		if !strings.Contains(agent, want) {
			t.Fatalf("desktop chess agent client missing marker %q", want)
		}
	}

	view3d := readEmbeddedText(t, "js/desktop/apps/chess-3d.js")
	for _, want := range []string{
		"window.createChess3D",
		"'/3d/chess/v1/'",
		"GLTFLoader",
		"OrbitControls",
		/* A capture keeps the mover's code, and a taken piece shares the target
		   square with its captor, so reconciliation must retire leftovers by
		   entry instead of by square key. */
		"const live = new Set();",
		"if (!live.has(entry)) removePiece(entry);",
		/* the wooden table under the board, the marks layer and the camera glide
		   that starts after the first frame */
		"createWoodTable",
		"createBackdropTexture",
		"window.ChessMarkers3D",
		"markers.show(",
		"createGrainVariants",
		"state.introPending = false",
		"!window.ChessStage3D",
	} {
		if !strings.Contains(view3d, want) {
			t.Fatalf("desktop chess 3D board missing marker %q", want)
		}
	}
}

func TestDesktopChessCaptureDuelContracts(t *testing.T) {
	t.Parallel()

	for path, wants := range map[string][]string{
		"js/desktop/apps/chess-3d-duel.js": {
			"window.ChessDuel", "'/3d/chess/duel-v1/'", "window.ChessDuelFx", "window.ChessShatter",
			"window.ChessDuelCamera", "window.ChessDuelPack", "'Escape'", "visibilitychange",
		},
		"js/desktop/apps/chess-3d-duel-pack.js":   {"window.ChessDuelPack", "'DuelWeapon'", "DuelWeapon.quaternion"},
		"js/desktop/apps/chess-3d-grip.js":        {"window.ChessGrip", "'RightHand'", "'LeftHand'"},
		"js/desktop/apps/chess-3d-duel-camera.js": {"window.ChessDuelCamera", "chooseSide: chooseSide", "THREE.SpotLight"},
		"js/desktop/apps/chess-3d-duel-kit.js":    {"window.ChessDuelKit"},
		"js/desktop/apps/chess-3d-duel-fx.js":     {"window.ChessDuelFx"},
		"js/desktop/apps/chess-3d-shatter.js":     {"window.ChessShatter"},
		"js/desktop/apps/chess-3d-figures.js":     {"ctx.duel.step(", "ctx.duel.ready("},
		"js/desktop/apps/chess-3d.js": {
			/* reduced motion never builds the duel stage; a click or Escape only skips */
			"window.ChessDuel && !reduced", "skipDuel: skipDuel", "if (skip) { skipDuel(); return; }",
		},
	} {
		source := readEmbeddedText(t, path)
		for _, want := range wants {
			if !strings.Contains(source, want) {
				t.Fatalf("%s is missing duel marker %q", path, want)
			}
		}
	}
}

func TestDesktopChess3DAssetPackIsComplete(t *testing.T) {
	t.Parallel()

	manifestRaw, err := Content.ReadFile("3d/chess/v1/manifest.json")
	if err != nil {
		t.Fatalf("chess 3D manifest missing: %v", err)
	}
	var manifest struct {
		Units       string  `json:"units"`
		UpAxis      string  `json:"up_axis"`
		SquareSize  float64 `json:"square_size"`
		License     string  `json:"license"`
		BudgetBytes int64   `json:"budget_bytes"`
		Pieces      map[string]struct {
			File   string  `json:"file"`
			Bytes  int64   `json:"bytes"`
			SHA256 string  `json:"sha256"`
			Height float64 `json:"height"`
			Radius float64 `json:"radius"`
		} `json:"pieces"`
	}
	if err := json.Unmarshal(manifestRaw, &manifest); err != nil {
		t.Fatalf("chess 3D manifest is not valid JSON: %v", err)
	}
	if manifest.Units != "metres" || manifest.UpAxis != "Y" {
		t.Fatalf("chess 3D manifest must be metric Y-up, got %q/%q", manifest.Units, manifest.UpAxis)
	}
	if manifest.License != "MIT" {
		t.Fatalf("chess 3D manifest must keep the MIT license, got %q", manifest.License)
	}
	if manifest.SquareSize <= 0 {
		t.Fatalf("chess 3D manifest must declare the board square size, got %v", manifest.SquareSize)
	}
	want := []string{"pawn", "knight", "bishop", "rook", "queen", "king"}
	if len(manifest.Pieces) != len(want) {
		t.Fatalf("chess 3D manifest must describe %d pieces, got %d", len(want), len(manifest.Pieces))
	}
	var total int64
	for _, name := range want {
		entry, ok := manifest.Pieces[name]
		if !ok {
			t.Fatalf("chess 3D manifest missing piece %q", name)
		}
		if entry.File != name+".glb" {
			t.Fatalf("chess 3D piece %q must use file %q, got %q", name, name+".glb", entry.File)
		}
		if entry.Height <= 0 || entry.Radius <= 0 {
			t.Fatalf("chess 3D piece %q must declare height and radius", name)
		}
		if entry.Radius*2 >= manifest.SquareSize {
			t.Fatalf("chess 3D piece %q base must stay inside its square", name)
		}
		raw, err := Content.ReadFile("3d/chess/v1/" + entry.File)
		if err != nil {
			t.Fatalf("chess 3D piece file missing %s: %v", entry.File, err)
		}
		if int64(len(raw)) != entry.Bytes {
			t.Fatalf("chess 3D piece %q size mismatch: manifest %d, file %d", name, entry.Bytes, len(raw))
		}
		sum := sha256.Sum256(raw)
		if hex.EncodeToString(sum[:]) != entry.SHA256 {
			t.Fatalf("chess 3D piece %q hash mismatch", name)
		}
		if !bytes.HasPrefix(raw, []byte("glTF")) {
			t.Fatalf("chess 3D piece %q is not a glTF binary", name)
		}
		total += entry.Bytes
	}
	if total > manifest.BudgetBytes {
		t.Fatalf("chess 3D pack is %d bytes, over the %d byte budget", total, manifest.BudgetBytes)
	}
	if _, err := Content.ReadFile("3d/chess/v1/LICENSE.txt"); err != nil {
		t.Fatalf("chess 3D pack must ship its license: %v", err)
	}
}

func TestDesktopChessBoardLayoutKeepsStatusVisible(t *testing.T) {
	t.Parallel()

	css := readEmbeddedText(t, "css/desktop-app-chess.css")
	for _, want := range []string{
		"grid-template-rows: auto minmax(0, 1fr) auto;",
		".vd-chess-board-shell",
		".vd-chess-board-frame",
		"overflow: hidden;",
		/* the board fits one square box that never leaves the pane height */
		"container-type: size;",
		"width: min(100%, var(--chess-column), 100cqh);",
		".vd-chess-pane-head",
		/* the turn status is a pill in the head row, the remark a thin strip
		   under the board - both keep their height off the board */
		".vd-chess-status",
		".vd-chess-comment",
		/* a wrapped head row costs board height and starves the board in a loop */
		"flex-wrap: nowrap;",
		".vd-chess-material-bar",
		/* The turn text sits in its own box: text-overflow only shortens a block
		   container, so text straight inside the flex pill was cut without an
		   ellipsis. The label shrinks and shortens instead. */
		".vd-chess-status-label",
		/* The pill keeps its word (min-content) and the label has an upper
		   bound, so a long message shortens with an ellipsis instead of
		   pushing the window sideways. */
		"min-width: min-content;",
		"max-width: 28em;",
		/* Only a narrow board pane lets the turn text shorten - the pane is the
		   reference width of the head row. */
		"container-type: inline-size;",
		"@container (max-width: 640px)",
		/* The head keeps its own width, so the pane column must not grow with it -
		   otherwise the head pushes the pane wider than the window. */
		"grid-template-columns: minmax(0, 1fr);",
		"is-capture-fx",
		"prefers-reduced-motion",
		/* cm-chessboard context must not own the wood-rim padding */
		"cm-chessboard sizes its SVG to context.clientWidth",
		/* the app sizes the frame through a variable, the 3D scene fills the area */
		".vd-chess-board-frame.is-sized",
		".vd-chess.is-3d .vd-chess-board-frame",
		/* the sidebar folds its settings away and scrolls instead of clipping */
		".vd-chess-settings",
		".vd-chess-settings-grid",
		"overflow-y: auto;",
		/* panels carry their own display rule and need the hidden reset */
		".vd-chess-moves[hidden]",
		/* the table stacks the plates around the board and the surface is lit above the squares */
		".vd-chess-table",
		".vd-chess-plate",
		".vd-chess-rim-coords",
		".vd-chess-surface",
		/* the stacked layout gives the sidebar a share of the window height, never the viewport */
		"grid-template-rows: minmax(0, 1fr) clamp(150px, 34%, 280px);",
	} {
		if !strings.Contains(css, want) {
			t.Fatalf("desktop chess layout CSS missing marker %q", want)
		}
	}
	if strings.Contains(css, "100vh") {
		t.Fatal("desktop chess board must not size itself from the browser viewport")
	}

	fx := readEmbeddedText(t, "js/desktop/apps/chess-fx.js")
	if !strings.Contains(fx, `data-chess-board-frame`) || !strings.Contains(fx, `data-chess-board`) {
		t.Fatal("chess template must keep a separate board frame and cm-chessboard context")
	}
	app := readEmbeddedText(t, "js/desktop/apps/chess.js")
	if !strings.Contains(app, "boardFrame:") || !strings.Contains(app, "handleResize") {
		t.Fatal("chess app must size the frame and reflow the board view")
	}
	if !strings.Contains(app, "state.refitBoard") || !strings.Contains(app, "--chess-frame-size") {
		t.Fatal("chess app must let the 3D view refit the board frame")
	}
	mode3d := readEmbeddedText(t, "js/desktop/apps/chess-3d-mode.js")
	for _, want := range []string{
		"window.ChessView3D",
		"classList.toggle('is-3d'",
		/* the view mode is remembered, 3D is the default, and the table can go fullscreen */
		"aurago.desktop.chess.viewMode",
		"requestFullscreen",
		"webkitfullscreenchange",
	} {
		if !strings.Contains(mode3d, want) {
			t.Fatalf("desktop chess view mode module missing marker %q", want)
		}
	}
	view3d := readEmbeddedText(t, "js/desktop/apps/chess-3d.js")
	for _, want := range []string{
		/* the camera fits the projected board, not its circumscribed sphere */
		"fitCorners",
		"applyDefaultAngle",
		/* The brass fillet must stay in the board plane: rotateY would tip
		   this 4-segment ring into a giant square crossing the scene. */
		"filletRing.rotateZ(Math.PI / 4);",
	} {
		if !strings.Contains(view3d, want) {
			t.Fatalf("desktop chess 3D board missing marker %q", want)
		}
	}
	if strings.Contains(view3d, "filletRing.rotateY") {
		t.Fatal("desktop chess 3D fillet must rotate inside its plane, not tip out of the board")
	}
}

func TestDesktopChessAppFilesStaySmall(t *testing.T) {
	t.Parallel()

	for _, path := range []string{
		"js/desktop/apps/chess.js",
		"js/desktop/apps/chess-engine.js",
		"js/desktop/apps/chess-agent.js",
		"js/desktop/apps/chess-commentary.js",
		"js/desktop/apps/chess-fx.js",
		"js/desktop/apps/chess-table.js",
		"js/desktop/apps/chess-coach.js",
		"js/desktop/apps/chess-3d-stage.js",
		"js/desktop/apps/chess-3d-markers.js",
		"js/desktop/apps/chess-3d-sound.js",
		"js/desktop/apps/chess-3d-queue.js",
		"js/desktop/apps/chess-3d-duel-kit.js",
		"js/desktop/apps/chess-3d-duel-fx.js",
		"js/desktop/apps/chess-3d-duel-camera.js",
		"js/desktop/apps/chess-3d-grip.js",
		"js/desktop/apps/chess-3d-duel-pack.js",
		"js/desktop/apps/chess-3d-duel.js",
		"js/desktop/apps/chess-3d-shatter.js",
		"js/desktop/apps/chess-3d-figures.js",
		"js/desktop/apps/chess-3d.js",
		"js/desktop/apps/chess-3d-mode.js",
	} {
		source := readEmbeddedText(t, path)
		lines := strings.Count(strings.ReplaceAll(source, "\r\n", "\n"), "\n") + 1
		if lines > 1150 {
			t.Fatalf("%s has %d lines, want at most 1150", path, lines)
		}
	}
}

func TestDesktopChessUsesThemeIcons(t *testing.T) {
	t.Parallel()

	foundation := readEmbeddedText(t, "js/desktop/core/desktop-foundation.js")
	if !strings.Contains(foundation, "chess: 'chess'") {
		t.Fatal("desktop app icon map must route chess to the chess theme icon")
	}
	for _, path := range []string{
		"img/papirus/manifest.json",
		"img/whitesur/manifest.json",
		"img/papirus/icons/chess.svg",
		"img/whitesur/icons/chess.svg",
	} {
		if _, err := Content.ReadFile(path); err != nil {
			t.Fatalf("embedded chess theme icon asset missing %s: %v", path, err)
		}
	}
	if !strings.Contains(readEmbeddedText(t, "img/papirus/manifest.json"), `"chess": "img/papirus/icons/chess.svg"`) {
		t.Fatal("Papirus manifest must expose the chess theme icon")
	}
	if !strings.Contains(readEmbeddedText(t, "img/whitesur/manifest.json"), `"chess":  "img/whitesur/icons/chess.svg"`) {
		t.Fatal("WhiteSur manifest must expose the chess theme icon")
	}
	for _, path := range []string{
		"img/papirus/icons/chess.svg",
		"img/whitesur/icons/chess.svg",
	} {
		icon := readEmbeddedText(t, path)
		if !strings.Contains(icon, "<title>Chess</title>") || !strings.Contains(icon, "chess-king") {
			t.Fatalf("chess theme icon must stay recognizable as a chess piece: %s", path)
		}
	}

	app := readEmbeddedText(t, "js/desktop/apps/chess.js")
	fx := readEmbeddedText(t, "js/desktop/apps/chess-fx.js")
	if !strings.Contains(app, "{ id: 'flip', labelKey: 'desktop.chess_flip', icon: 'refresh'") {
		t.Fatal("desktop chess flip menu must use the refresh theme icon")
	}
	for _, want := range []string{
		"data-flip>",
		"icon('refresh', 'F')",
		"icon('help', 'H')",
		"icon('stop', 'R')",
	} {
		if !strings.Contains(fx, want) {
			t.Fatalf("desktop chess template must use theme icon marker %q", want)
		}
	}
	// Every chess glyph is an action icon: the runtime then draws it in the colour of its own
	// control, while a plain theme image would keep the dark colour of its file.
	if !strings.Contains(fx, "classes.push('vd-chess-action-icon')") {
		t.Fatal("desktop chess icons must use the action icon role")
	}
	for _, source := range []string{app, fx} {
		for _, unwanted := range []string{
			"iconMarkup('rotate'",
			"icon: 'rotate'",
		} {
			if strings.Contains(source, unwanted) {
				t.Fatalf("desktop chess must not use unavailable rotate icon key %q", unwanted)
			}
		}
	}
}

func TestDesktopChessCommentaryAndPolishContracts(t *testing.T) {
	t.Parallel()

	commentary := readEmbeddedText(t, "js/desktop/apps/chess-commentary.js")
	for _, want := range []string{
		"'/api/desktop/chess/commentary'",
		"'aurago.desktop.chess.commentary'",
		"window.createChessCommentary",
		"AbortController",
	} {
		if !strings.Contains(commentary, want) {
			t.Fatalf("chess commentary module missing marker %q", want)
		}
	}

	fx := readEmbeddedText(t, "js/desktop/apps/chess-fx.js")
	for _, want := range []string{
		"data-sound-toggle",
		"data-commentary-toggle",
		"data-chess-reset-cam",
		"data-chess-fullscreen",
		"data-copy-pgn",
		"data-copy-fen",
		"playVoice",
		"stopVoice",
		"window.ChessChrome",
		"syncCommentaryUI",
		"playMoveSound",
	} {
		if !strings.Contains(fx, want) {
			t.Fatalf("chess fx/template missing polish marker %q", want)
		}
	}

	newKeys := []string{
		"desktop.chess_sound",
		"desktop.chess_sound_on",
		"desktop.chess_sound_off",
		"desktop.chess_commentary",
		"desktop.chess_commentary_hint",
		"desktop.chess_commentary_on",
		"desktop.chess_commentary_off",
		"desktop.chess_commentary_speaking",
		"desktop.chess_commentary_no_audio",
		"desktop.chess_reset_camera",
		"desktop.chess_fullscreen",
		"desktop.chess_fullscreen_exit",
		"desktop.chess_copy_pgn",
		"desktop.chess_copy_fen",
		"desktop.chess_copied",
		"desktop.chess_phase",
		"desktop.chess_phase_opening",
		"desktop.chess_phase_middlegame",
		"desktop.chess_phase_endgame",
		"desktop.chess_you",
		"desktop.chess_skin_marble",
		"desktop.chess_skin_slate",
		"desktop.chess_piece_set",
		"desktop.chess_piece_set_classic",
		"desktop.chess_piece_set_figures",
		"desktop.chess_shortcuts",
		/* computer vs computer and the cheat button */
		"desktop.chess_mode_watch",
		"desktop.chess_watch_pause",
		"desktop.chess_watch_resume",
		"desktop.chess_watch_paused",
		"desktop.chess_cheat",
		"desktop.chess_cheat_hint",
		"desktop.chess_cheat_thinking",
		"desktop.chess_cheat_failed",
		"desktop.chess_cheat_none",
		"desktop.chess_cheat_best",
		"desktop.chess_cheat_mate",
	}
	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		raw, err := Content.ReadFile("lang/desktop/" + lang + ".json")
		if err != nil {
			t.Fatalf("read %s locale: %v", lang, err)
		}
		var dict map[string]string
		if err := json.Unmarshal(raw, &dict); err != nil {
			t.Fatalf("parse %s locale: %v", lang, err)
		}
		for _, key := range newKeys {
			if strings.TrimSpace(dict[key]) == "" {
				t.Fatalf("locale %s missing %s", lang, key)
			}
		}
	}
}

// TestDesktopChessCoachContracts pins the computer vs computer mode and the
// cheat button. The coach owns both, the app only wires them, and the engine
// must never run two searches at once.
func TestDesktopChessCoachContracts(t *testing.T) {
	t.Parallel()

	coach := readEmbeddedText(t, "js/desktop/apps/chess-coach.js")
	for _, want := range []string{
		"window.ChessCoach = {",
		/* both sides are engines, and a pause or an open review stops the loop */
		"const WATCH_MODE = 'watch';",
		"function schedule(state, delayMs)",
		"bridge.engineMove(state)",
		"function togglePause(state)",
		"function hold(state)",
		/* the cheat searches at full strength and reports what it found */
		"const CHEAT_STRENGTH = 20;",
		"const CHEAT_DEPTH = 16;",
		"state.engine.analyse({",
		"function canCheat(state)",
		/* a gold frame keeps the cheat apart from the marching hint brackets */
		"markers.framePrimary",
		/* the engine scores from the side to move, the board shows white's view */
		"function scoreText(state, score)",
		/* the hint lives here too: modest strength, own token, never over a cheat */
		"function requestHint(state)",
		"function drawHintMarkers(state)",
		"markers.frame",
		"if (entry.busy) return;",
		/* the board must finish a move before the engines play on, then a breath */
		"function step(state)",
		"const SETTLE_MS = 150;",
		"const PAUSE_MS = 1000;",
		"bridge.boardBusy(state)",
	} {
		if !strings.Contains(coach, want) {
			t.Fatalf("chess coach module missing marker %q", want)
		}
	}

	app := readEmbeddedText(t, "js/desktop/apps/chess.js")
	for _, want := range []string{
		"window.ChessCoachApi = {",
		"engineMove: requestOpponentMove",
		/* watch mode: nobody moves by hand and the engine answers every turn */
		"if (state.mode === 'watch') return false;",
		"if (state.mode === 'watch') window.ChessCoach?.afterMove(state);",
		"state.mode === 'local' || state.mode === 'watch' || isPlayersTurn(state)",
		/* a watch game has no winner of its own, so no win or loss is claimed */
		"function isVersus(state) { return state.mode === 'computer' || state.mode === 'agent'; }",
		"window.ChessCoach?.requestCheat(state)",
		"window.ChessCoach?.requestHint(state)",
		"window.ChessCoach?.drawHintMarkers(state)",
		"window.ChessCoach?.togglePause(state)",
		"window.ChessCoach?.syncControls(state)",
		"quiet(() => window.ChessCoach?.dispose(state));",
		/* the coach asks the view whether the living figures still play a move */
		"boardBusy: state => !!window.ChessView3D?.busy?.(state)",
	} {
		if !strings.Contains(app, want) {
			t.Fatalf("chess app coach wiring missing marker %q", want)
		}
	}

	engine := readEmbeddedText(t, "js/desktop/apps/chess-engine.js")
	for _, want := range []string{
		/* analyse keeps the move contract of findMove and adds the score */
		"async function analyse(",
		"return { findMove, analyse, newGame, dispose };",
		"function parseScore(line)",
		"resolve({ move: normalized, score: score || null })",
	} {
		if !strings.Contains(engine, want) {
			t.Fatalf("chess engine analysis missing marker %q", want)
		}
	}

	fx := readEmbeddedText(t, "js/desktop/apps/chess-fx.js")
	for _, want := range []string{
		"<option value=\"watch\">",
		"<button type=\"button\" data-cheat",
		"data-watch-toggle hidden",
		"data-cheat-text",
	} {
		if !strings.Contains(fx, want) {
			t.Fatalf("chess template missing coach control %q", want)
		}
	}

	table := readEmbeddedText(t, "js/desktop/apps/chess-table.js")
	if !strings.Contains(table, "if (state.mode === 'watch') return t('desktop.chess_opponent_computer')") {
		t.Fatal("chess table must name both plates as the engine in watch mode")
	}

	view3d := readEmbeddedText(t, "js/desktop/apps/chess-3d.js")
	if !strings.Contains(view3d, "cheatMove: app.reviewActive ? null : (app.cheatMove || null)") {
		t.Fatal("chess 3D snapshot must carry the cheat move and hide it during a review")
	}
	markers := readEmbeddedText(t, "js/desktop/apps/chess-3d-markers.js")
	if !strings.Contains(markers, "want('cheat-to'") {
		t.Fatal("chess 3D markers must draw the cheat move on the board")
	}

	/* The view tells the coach whether a move is still being played: a queued
	   move or walking figures. Without it the engines would outrun the
	   animation of the living figures. */
	mode := readEmbeddedText(t, "js/desktop/apps/chess-3d-mode.js")
	if !strings.Contains(mode, "busy: function (state)") || !strings.Contains(mode, "!view.drawn()") {
		t.Fatal("the view mode must report a board that still plays a move")
	}
	if !strings.Contains(mode, "document.hidden) return false;") {
		t.Fatal("a hidden page must not hold the engines back for an unseen animation")
	}

	/* The cheat must not steal the search of a thinking engine: the button is
	   only live when no search is running. */
	if !strings.Contains(coach, "if (!state || !state.game || state.busy || state.gameOver || state.reviewActive) return false;") {
		t.Fatal("the cheat button must stay disabled while the engine searches")
	}
}
