# Calculator

## Purpose

Calculator with standard, scientific and programmer modes.

## Ownership

- Files in `ui/js/desktop/apps/`: `calculator.js`. Styles in `ui/css/`: `desktop-app-calculator.css`.

## Local Contracts

- `calculator.js` implements the Calculator app, a three-mode calculator
  (standard, scientific, programmer) with expression tokenizer/parser, context
  menu for clipboard operations, and window cleanup. Loaded lazily by
  `module-loader.js` as a standalone app. Exposes `window.CalculatorApp`.
  The programmer section starts hidden; a compact viewport or narrow calculator
  window uses a native mode selector with complete translated option names.
  Wider windows keep one-line mode tabs with an explicit active state. Short
  windows collapse the history and programmer readouts, while the keypad keeps
  a scrollable area. Keep the history summary at its intrinsic height so flex
  shrink is absorbed by the keypad instead of clipping the collapsed heading;
  opening history remains bounded by its own scroll area.
  Compact and short workspace bounds include the full raised dock area so it
  cannot cover keys. Viewport clamps may temporarily reduce the registered
  calculator size, then restore it when the workspace grows; session-restored
  custom sizes are kept.
  Verify all three modes and portrait/landscape return in
  `TestDesktopCalculatorLayoutBrowser`.
- The calculator display is live: the result previews the expression while it is
  typed, an unfinished expression keeps the last result dimmed instead of showing
  an error, and only `=` reports the translated invalid-expression text
  (`desktop.calc_invalid_expression`). `CE` clears the entry that is being typed
  (the trailing number, otherwise the trailing operator), `C` clears everything,
  and the sign toggle negates the number that is being typed instead of
  wrapping the expression. Switching the mode or the number base carries the
  current value over instead of dropping it; in the programmer mode the digits
  the current base cannot hold are disabled. A finished calculation lands in the
  history, a history entry restores its result, and the display has a copy button
  that always reports its outcome, even when a clipboard write never settles.
  Every new string is a `desktop.calc_*` key in all sixteen locales.
  Verify `TestDesktopCalculatorUXBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`) and
  `TestDesktopCalculatorUXKeysAreTranslated`.
  Keep `.vd-calc-display` and `.vd-calc-result` heights independent of `--calc-result-scale`
  and `.error` (and bound horizontal flex/grid tracks with `minmax(0, 1fr)` / `min-width: 0`)
  so long inputs, errors and programmer readouts never resize keypad buttons.
  Display optical math keycap glyphs through `CALCULATOR_KEY_GLYPHS` while keeping ASCII
  `keySets` and `data-key` values intact; highlight trailing operators with `.op-active`,
  keep programmer base readout rows (`[data-prog-row]`) clickable and synced with the base
  selector, and reflect expression overflow/error state through `.has-overflow` and `.has-error`.
- The shared
  calculator parser lives in `shared/calculator-expression.js` and is reused by
  Calculator and shell search; preserve scientific mode semantics when changing it.

### Texts and formats

- Calculator backspace labels use `desktop.calc_back`. Do not hardcode
  English `Back` there.
- Calculator display maps the parser sentinel `Invalid expression` to
  `desktop.calc_invalid_expression`. Do not change the throw messages.

### App theme bridge

- Calculator programmer display (`.vd-calc-prog-display`) and history chrome
  paint from the `--vd-mat-well` surface with `--vd-theme-panel-bg` as the fallback. HEX,
  DEC, OCT, and BIN labels stay muted. Do not put `.vd-calc-base button.active`
  or `.vd-calc-tabs button.active` in a bridge group of `desktop-app-common.css`.

## Work Guidance

## Verification

- `go test ./ui/ -run TestDesktopCalculatorBackI18n`

## Child DOX Index

None.
