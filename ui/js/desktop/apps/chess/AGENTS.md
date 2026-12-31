# Chess

## Purpose

Play chess against Stockfish or the AuraGo agent on a 2D or 3D board.

## Ownership

- Files in `ui/js/desktop/apps/`: `chess*.js`. Styles in `ui/css/`: `desktop-app-chess.css`.
- `chess*.js` implements Chess, a desktop chess app using `cm-chessboard`,
  `chess.js`, a local Stockfish WebWorker, and the optional AuraGo agent move
  endpoint. Features four opponent modes (Computer, Agent, Local 2P,
  Computer vs Computer),
  optional chess clocks (3/5/10 min) in the player plates, player plates with
  captured-material trays and material lead, material balance bar, board-skin
  selector (green/blue/wood/classic/marble/slate, persisted in
  `aurago.desktop.chess.boardSkin`), move-evaluation panel, hint engine
  (Stockfish), move-history click-to-review with first/prev/next/last scrubber,
  last-move, selection and check markers, engraved rim coordinates, resign/draw
  confirmation modals with cancel, game-over result overlay with win confetti,
  CSS move/capture/check/thinking effects (`prefers-reduced-motion` aware), Web
  Audio Staunton wood/baize move/capture/check/castle/promote/game-over sounds
  with a mute pill, a keyboard legend, and an optional sarcastic Phonon TTS
  commentator (`chess-commentary.js` → `POST /api/desktop/chess/commentary`,
  default off, `aurago.desktop.chess.commentary`). Split across `chess.js`
  (core game loop), `chess-fx.js` (template, effects, audio, chrome helpers via
  `window.ChessChrome`, skin helpers, the promotion dialog, the move list and
  the tab strip), `chess-table.js` (`window.ChessTable`: player plates, clocks,
  capture trays, rim coordinates and the accessible 2D board), `chess-commentary.js` (situation
  classifier and TTS client), `chess-engine.js` (Stockfish worker bridge),
  `chess-agent.js` (AuraGo agent move API client), `chess-coach.js`
  (`window.ChessCoach`: computer vs computer, the cheat button and the hint,
  driven through `window.ChessCoachApi`), `chess-3d-stage.js`
  (`window.ChessStage3D`: grain, studio environment, rim-label, lamp-pool,
  felt, contact-shadow and backdrop texture builders),
  `chess-3d-markers.js` (`window.ChessMarkers3D`: the flat marks on the
  squares), the capture duels (`chess-3d-duel*.js`, `chess-3d-grip.js`,
  `chess-3d-shatter.js`) and `chess-3d.js` (the optional 3D board).
- `chess.js` / `chess-fx.js` / `chess-table.js` / `chess-commentary.js` -
  Chess app, board FX, the table around the board and optional Phonon
  commentary. Result-modal fallbacks use
  `desktop.chess_new_game` and `desktop.ok`; pass `t` into `createChessFx`.
  Opponent-move errors use `desktop.chess_*` codes via
  `window.ChessChrome.formatOpponentError`. Vendor-load status and the
  missing-template fallback use `desktop.chess_load_failed`. The draw
  action ends the game and uses `desktop.chess_draw` with
  `desktop.chess_confirm_draw`. Sound/commentary chrome, move audio and
  PGN/FEN copy live in `chess-fx.js` (`window.ChessChrome`,
  `window.ChessInfoTools`, `window.ChessMoveList`, `window.ChessTabs`);
  `chess-table.js` exposes `window.ChessTable` (`mount`, `update`).
  Commentary phrases and Phonon synthesis stay server-owned. Exposes
  `window.ChessApp`, `window.createChessFx` and
  `window.createChessCommentary`. Verify `TestDesktopChess*` and
  `TestDesktopChessCommentary*`.

## Local Contracts

- Tab from the commentary control enters the current 2D square directly.
  Skip the SVG group in both directions. Keep the coordinate, occupant, selection
  and legal destinations on the visible SVG squares when cm-chessboard
  replaces them. Arrows follow the board orientation. Enter and Space use
  the normal move validation, Escape cancels the selection. If Undo is activated
  while its button has focus and then becomes disabled, return focus to the
  current square only when that 2D square is displayed; otherwise focus the
  visible New Game action. Do not move focus there when Undo runs from another
  control or menu. Keep review and watching read-only.
  Verify with `node scripts/test-chess-browser.mjs`.
- Chess captures in the 3D view are staged duels. `chess-3d-duel.js` conducts:
  `chess-3d-figures.js` hands it each capture as one step of the move queue,
  and it runs the duel clock, slow motion, freezes and events.
  `chess-3d-duel-pack.js` loads `/3d/chess/duel-v1/`, `chess-3d-duel-camera.js`
  borrows the player's camera and must give it back in the same pose,
  `chess-3d-duel-fx.js` and `chess-3d-duel-kit.js` draw blood, sparks, fire and
  ash, `chess-3d-grip.js` closes the hands around the weapon, and
  `chess-3d-shatter.js` breaks the captured piece of the classic set. A click
  on the board or Escape skips a duel. New game, undo, review, flip, a set
  switch and dispose must end it with camera, light, materials and geometry
  restored. Reduced motion never starts one, and a missing pack falls back to
  the figures' own `attack` and `fall` clips. The camera, times, effects and
  sounds of a scene live in `assets/chess-3d/duel/scenes.py`, not in the
  runtime; its README has the build steps. Verify with
  `npm run test:chess-duel` and `go test ./ui/ -run TestDesktopChess`.
- `chess-coach.js` owns the computer vs computer loop, the cheat button and
  the hint; `chess.js` only wires them through `window.ChessCoachApi`. The
  loop plays the next engine move only after `window.ChessView3D.busy(state)`
  reports a finished board (a queued move, or living figures still walking,
  fighting or falling) and a `PAUSE_MS` breath; the 15 s retry cap keeps a
  stuck board from stalling the game, and a hidden page never waits. A cheat
  search (Skill Level 20, depth 16) must never start while the engine itself
  searches, and the hint keeps its own token so it never cuts a cheat short.
- `chess-engine.js` keeps one Stockfish search slot: a superseded or timed-out
  search is rejected, sent `stop`, and its late `bestmove` is consumed before
  `pendingSearch` may post the next `position`/`go`; a worker failure rejects
  ready and search waiters, and the next search respawns it. `newGame` cancels
  searches, sends `stop`, then `ucinewgame`. `strengthDepth` maps the 1..20
  slider to depth 3..15; normal moves carry a `movetime` cap (5 s, explicit
  depth analyses 12 s) below the caller's timeout. Stay on
  `stockfish-19-lite-single` (about 1.8 MB, no cross-origin isolation): the
  threaded lite build needs COOP/COEP and the full net is about 95 MB. Verify
  `npm run test:chess-engine` and `go test ./ui -run TestDesktopChessApp`.
- `chess-3d.js` owns the optional 3D board mode of the Chess app. It renders
  the live position with the original AuraGo piece kit from `/3d/chess/v1/`
  through the vendored global Three.js, GLTFLoader and OrbitControls, and
  exposes `window.createChess3D` plus `window.ChessView3D` (view switch, sync
  and disposal). The module never owns game state: `chess.js` owns the
  position, the turn, the board skin and the orientation, and the 3D view
  mirrors the snapshot it is given. Piece reconciliation keeps pieces that
  still match their square and code, retires every other previous piece by
  entry identity (a taken piece shares its target square with its captor, so a
  square-keyed sweep leaks it), animates the mover onto its target and swaps a
  promoted pawn for the promoted piece. Player intent (select, move) is reported
  back to `chess.js`, which applies the move through the regular player-move
  path including the promotion dialog. The 2D board stays the default and
  stays mounted; switching modes hides one surface and shows the other, and
  the 3D view is disposed with the window. A missing WebGL context or a failed
  asset load shows a localized note instead of a blank canvas. Its textures and
  the image-based lighting come from `chess-3d-stage.js` (no stage module, no
  3D view); the board stands on a round felt table with a wooden rim and a
  contact shadow, a gradient dome keeps the room behind it from being a black
  void, the squares share four offsets of one grain, and the camera glides in
  from a wider stand when the view opens or resets (starting after the first
  rendered frame, never under reduced motion). The marks on the squares (last
  move, selection, hover, legal targets, hint, check) belong to
  `chess-3d-markers.js`: they are kept by key, so a new position only adds and
  removes what changed, each mark fades in, and the hint and check marks pulse
  (steady under reduced motion); without the module the board simply shows no
  marks. Verify with `go test ./ui/ -run TestDesktopChess` and
  `node scripts/test-chess-assets.mjs`.
- The chess board surface is skin-driven: `chess-fx.js` writes the normalized
  skin to `data-chess-skin` on the app root, and `css/desktop-app-chess.css`
  holds one variable set per skin (square colours, wood of the rim, metal
  inlay, engraved coordinates, last-move tint, legal-move dots and the grain
  of both square families). `chess-3d.js` mirrors the square, frame and brass
  values of these sets in `SKINS`; add a skin to both, to the selector, to
  `normalizeBoardSkin` and to all sixteen locales. The vendor square colours
  stay overridden by the app stylesheet. The coordinates sit in the wood rim
  (`data-rim-coords`, a 10x10 grid built by `chess-table.js`), not inside the
  squares (`showCoordinates: false`), and `is-flipped` on the root swaps the
  grain parity. Markers: the last move tints both squares (`marker-square`),
  the selected piece carries `marker-circle-primary`, a checked king sits on
  `marker-circle-danger-filled`, the hint is a marching `marker-frame`; the
  vendor stylesheet dims every marker, so each app rule sets its own opacity.
- Chess layout is one centered board column: the view switch and material score
  share the pane head row, the status ribbon closes the column below it, and
  the table between them stacks the opponent plate, the board shell and the
  player plate (`.vd-chess-table`). The head, the plates and the ribbon follow
  the measured board width (`--chess-frame-size`, written by `chess.js` on the
  app root) and fall back to `--chess-column`, so head, plates, board and
  ribbon share one optical column at every window size; the ribbon uses
  `border-box`, so its padding never widens it. The board box fits the pane
  height (`container-type: size` on the shell plus `100cqh` in the frame
  width), so a tall window gets a bigger board and a short one never clips it;
  `chess.js` measures the shell only, so a taller plate costs board height.
  The 2D board is that square box; the 3D board is a perspective scene and
  takes the whole board area (`.vd-chess.is-3d`), so a wide pane lets it spread
  into the free width and head, plates and ribbon follow the full width there.
  The right sidebar widens with the window (`clamp(340px, 22vw, 420px)`),
  folds its settings away into a disclosure, pairs the open fields in two
  columns and scrolls instead of clipping when the window gets short. Up to
  820px the app stacks: the sidebar takes `clamp(150px, 34%, 280px)` of the
  window height and scrolls, both plates share one row under the board, and
  head and ribbon span the pane (following the board width there would wrap
  the head, shrink the shell and starve the board in a loop). The panels carry
  their own display rule, so the tab switch needs the explicit `[hidden]`
  reset. Never let a compact row stretch across the full pane and never size
  the board from the browser viewport (`vh`).
- `chess-table.js` renders from the state `chess.js` owns: `ChessTable.update`
  paints both plates (name, captured tray, material lead, clock, active and
  thinking state) and the sidebar's captured tab, and is called from
  `updateCaptured` and every clock tick; `chess.js` no longer formats clocks.
  `state.captured.w` lists the white pieces that were taken, so the tray of a
  side is the list of the other colour. In local play the plates carry the
  colour names; otherwise the human is `desktop.chess_you` and the engine is
  `desktop.chess_opponent_computer` · `desktop.chess_strength` plus its level.
- Chess keeps the board input in one state: `chess.js` disables the move input
  before it enables it again, because `cm-chessboard` refuses a second enable
  and the local 2P mode keeps the input after every move. Review jumps set the
  position without animation: the vendor queues animated position changes
  without cancelling them, so a backlog of review glides delayed the next
  real move's animation and kept the move input locked in `moveDone` while a
  quick click was dropped. The move list is a
  widget of `chess-fx.js` (`window.ChessMoveList`), the tab strip a second one
  (`window.ChessTabs`): a move is a real button and carries `aria-current` for
  the move the board shows, the tabs form a tablist with a roving tabindex and
  arrow-key navigation, the status line is a polite live region and the
  keyboard legend (`.vd-chess-keys`) names the F/M/V and arrow shortcuts.
  Actions
  that do not apply rest instead of doing nothing: undo, hint, resign and draw
  are disabled while the opponent thinks or the game is over. The draw action
  ends the game, so it carries `desktop.chess_draw` and is confirmed with
  `desktop.chess_confirm_draw`; the offer wording stays unused. Verify with
  `go test ./ui/ -run TestDesktopChess`, `node scripts/test-chess-assets.mjs`
  and `node scripts/test-chess-browser.mjs` (plates, rim order and flip, skins,
  clocks, selection and legal-move markers, capture trays, the stacked layout).
- Every chess glyph is an action icon: the template in `chess-fx.js` gives every
  icon the `vd-chess-action-icon` role, so the shell runtime draws it in the
  colour of its own control (a packed atlas or a symbol in the current colour).
  A plain theme image keeps the dark colour of its file and disappears on the
  dark chess chrome, so the review scrubber and the settings row keep the role.
  Verify with `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run
  TestDesktopChessIconsStayVisible`.
- Chess exposes `window.ChessApp = { render, dispose }`; every desktop window
  instance must own and clean up its own `chess.js` game, `cm-chessboard`
  board, Stockfish worker, Agent client, event handlers, and pending search
  token state.
- Chess loads `ui/js/vendor/chess-vendor.esm.js` with dynamic `import()` from
  `chess.js`; the lazy loader remains classic-script based. `chess-table.js`,
  `chess-3d-stage.js` and `chess-3d-markers.js` are classic scripts in the same
  lazy list, after `chess-fx.js` and before `chess-3d.js`; none of them owns
  timers or listeners, and their GPU resources are disposed with the 3D view.
  `chess-coach.js` joins that list after `chess-table.js`; it owns the
  watch-mode move timer and clears it through `window.ChessCoach.dispose`.
- Chess engine code must load Stockfish only from
  `/js/vendor/stockfish/stockfish-19-lite-single.js` and browser-side agent
  moves must call `/api/desktop/chess/agent-move`.
- Chess visible UI strings use `desktop.*` keys in all
  `ui/lang/desktop/*.json` files.
- Chess disposes its AudioContext and scheduled tones.

### Texts and formats

- Chess result-modal fallbacks use `desktop.chess_new_game` and
  `desktop.ok`. Pass `t` into `createChessFx`. Callers may still
  pass localized labels. Do not hardcode English `New game` or
  `OK` there.
- Chess opponent-move toasts and status use
  `desktop.chess_agent_unavailable`, `desktop.chess_agent_no_move`,
  `desktop.chess_engine_unavailable`, `desktop.chess_engine_no_move`,
  `desktop.chess_engine_worker_failed`, `desktop.chess_engine_timeout`,
  `desktop.chess_engine_illegal`, `desktop.chess_opponent_illegal`,
  or `desktop.chess_move_failed`. Map `chessCode` or known English
  sentinels. Do not show raw Stockfish, worker, HTTP, or
  `err.message` text there.
- Chess vendor-load status uses `desktop.chess_load_failed`.
  Do not show raw vendor `err.message` there. Leave the hint
  path and opponent-error mapper unchanged. The missing-template
  HTML fallback reuses the same key via `ctx.t` and `ctx.esc`.
  Do not hardcode English `Chess UI failed to load.` there.
- Chess player plates and the keyboard legend use `desktop.chess_you`,
  `desktop.chess_skin_marble`, `desktop.chess_skin_slate` and
  `desktop.chess_shortcuts` in all sixteen locales; the engine plate composes
  `desktop.chess_opponent_computer` and `desktop.chess_strength`, local play
  the colour names. Clock digits, coordinates and material leads are numbers.

### App theme bridge

- Chess chrome uses `--chess-*` aliases mapped to `--vd-theme-*`. The wood
  frame (`--chess-board-frame*`) and felt (`--chess-felt`) stay the board
  surface; the six skins override them per `data-chess-skin`. Warn/danger/good
  stay semantic.

## Work Guidance

- Keep Chess split across `chess.js`, `chess-fx.js`, `chess-table.js`,
  `chess-commentary.js`, `chess-engine.js`, `chess-agent.js`, `chess-coach.js`,
  `chess-3d-stage.js`, `chess-3d-markers.js`, the duel modules
  (`chess-3d-duel*.js`, `chess-3d-grip.js`, `chess-3d-shatter.js`) and
  `chess-3d.js`, which sits just below the 1,100-line limit; do not fold
  worker, API bridge, template, FX/audio, table, coach, stage-texture,
  square-mark or commentary helpers into the main app file. `chess-fx.js`, `chess-table.js`,
  `chess-3d-stage.js`, `chess-3d-markers.js` and `chess-commentary.js` must
  load before `chess.js`.
- Rebuild chess vendor assets with `npm run build:chess-vendor` after changing
  vendored chess package versions or copied Stockfish assets.

## Verification

- `go test ./ui/ -run "TestDesktopChess|TestDesktopAppsExposeDisposeLifecycle|TestDesktopAppAssetsRegistry"`
- `go test ./ui/ -run TestDesktopChessResultI18n`
- `go test ./ui/ -run TestDesktopChessErrorI18n`
- `go test ./ui/ -run TestDesktopChessLoadI18n`
- `go test ./ui/ -run TestDesktopChessTemplateI18n`

## Child DOX Index

None.
