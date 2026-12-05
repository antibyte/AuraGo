package host

import "strings"

// Key is one keyboard key: its BASIC name (constant KEY_<Name>), its DirectInput scancode and the
// browser KeyboardEvent.code that produces it.
type Key struct {
	Name   string
	Code   int
	JSCode string
}

// Keys is the P3 key table in scancode order (Part 0 section 4.5).
var Keys = []Key{
	{"ESCAPE", 1, "Escape"},
	{"1", 2, "Digit1"},
	{"2", 3, "Digit2"},
	{"3", 4, "Digit3"},
	{"4", 5, "Digit4"},
	{"5", 6, "Digit5"},
	{"6", 7, "Digit6"},
	{"7", 8, "Digit7"},
	{"8", 9, "Digit8"},
	{"9", 10, "Digit9"},
	{"0", 11, "Digit0"},
	{"MINUS", 12, "Minus"},
	{"EQUALS", 13, "Equal"},
	{"BACKSPACE", 14, "Backspace"},
	{"TAB", 15, "Tab"},
	{"Q", 16, "KeyQ"},
	{"W", 17, "KeyW"},
	{"E", 18, "KeyE"},
	{"R", 19, "KeyR"},
	{"T", 20, "KeyT"},
	{"Y", 21, "KeyY"},
	{"U", 22, "KeyU"},
	{"I", 23, "KeyI"},
	{"O", 24, "KeyO"},
	{"P", 25, "KeyP"},
	{"LBRACKET", 26, "BracketLeft"},
	{"RBRACKET", 27, "BracketRight"},
	{"ENTER", 28, "Enter"},
	{"CTRL", 29, "ControlLeft"},
	{"A", 30, "KeyA"},
	{"S", 31, "KeyS"},
	{"D", 32, "KeyD"},
	{"F", 33, "KeyF"},
	{"G", 34, "KeyG"},
	{"H", 35, "KeyH"},
	{"J", 36, "KeyJ"},
	{"K", 37, "KeyK"},
	{"L", 38, "KeyL"},
	{"SEMICOLON", 39, "Semicolon"},
	{"APOSTROPHE", 40, "Quote"},
	{"GRAVE", 41, "Backquote"},
	{"SHIFT", 42, "ShiftLeft"},
	{"BACKSLASH", 43, "Backslash"},
	{"Z", 44, "KeyZ"},
	{"X", 45, "KeyX"},
	{"C", 46, "KeyC"},
	{"V", 47, "KeyV"},
	{"B", 48, "KeyB"},
	{"N", 49, "KeyN"},
	{"M", 50, "KeyM"},
	{"COMMA", 51, "Comma"},
	{"PERIOD", 52, "Period"},
	{"SLASH", 53, "Slash"},
	{"RSHIFT", 54, "ShiftRight"},
	{"ALT", 56, "AltLeft"},
	{"SPACE", 57, "Space"},
	{"F1", 59, "F1"},
	{"F2", 60, "F2"},
	{"F3", 61, "F3"},
	{"F4", 62, "F4"},
	{"F5", 63, "F5"},
	{"F6", 64, "F6"},
	{"F7", 65, "F7"},
	{"F8", 66, "F8"},
	{"F9", 67, "F9"},
	{"F10", 68, "F10"},
	{"F11", 87, "F11"},
	{"F12", 88, "F12"},
	{"RCTRL", 157, "ControlRight"},
	{"RALT", 184, "AltRight"},
	{"HOME", 199, "Home"},
	{"UP", 200, "ArrowUp"},
	{"PGUP", 201, "PageUp"},
	{"LEFT", 203, "ArrowLeft"},
	{"RIGHT", 205, "ArrowRight"},
	{"END", 207, "End"},
	{"DOWN", 208, "ArrowDown"},
	{"PGDN", 209, "PageDown"},
	{"INSERT", 210, "Insert"},
	{"DELETE", 211, "Delete"},
}

// keyCodes maps an upper-case key name to its scancode.
var keyCodes = func() map[string]int {
	m := make(map[string]int, len(Keys))
	for _, k := range Keys {
		m[k.Name] = k.Code
	}
	return m
}()

// keyKnown marks the scancodes of the key table.
var keyKnown = func() (known [256]bool) {
	for _, k := range Keys {
		known[k.Code] = true
	}
	return known
}()

// KeyCode returns the scancode of a key name (case-insensitive), or false.
func KeyCode(name string) (int, bool) {
	c, ok := keyCodes[strings.ToUpper(name)]
	return c, ok
}

// keyIndex returns a scancode of the key table as an index into the key counters, or false.
func keyIndex(code int32) (int, bool) {
	if code < 0 || code > 255 || !keyKnown[code] {
		return 0, false
	}
	return int(code), true
}
