// Package host declares the WasBas host imports (Part 0 §4.7) and implements them in Go.
package host

import "aurago/internal/wasbas/ir"

// ValType is a logical host value type.
type ValType uint8

const (
	VI32 ValType = iota + 1
	VI64
	VF32
	VF64
	VStr
)

// Import describes one host import.
type Import struct {
	Module   string
	Name     string
	Params   []ValType
	Results  []ValType
	Suspends bool
	Fetch    string
	ErrCode  bool
	Stmt     bool // the last parameter is the statement id (P3-12); it is not a BASIC argument
	NoReturn bool
	JSFile   string
	Phase    int
	Doc      string
}

// Registry is exactly the Part 0 §4.7 table, in order (index = row number - 1).
var Registry = []Import{
	{Module: "wb", Name: "print_str", Params: []ValType{VStr}, JSFile: "console.js", Phase: 1, Doc: "Screen `print(text)` (§6.5) and append to the stdout stream"},
	{Module: "wb", Name: "print_zone", JSFile: "console.js", Phase: 1, Doc: "Zone advance (§6.5); its spaces or `\"\x5cn\"` also go to the stream"},
	{Module: "wb", Name: "cls", JSFile: "console.js", Phase: 1, Doc: "Clear, cursor 1,1"},
	{Module: "wb", Name: "locate", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "console.js", Phase: 1, Doc: "−1 = keep; valid ranges 1..H / 1..W, else return 5 with no change; else 0"},
	{Module: "wb", Name: "color", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "console.js", Phase: 1, Doc: "−1 = keep; 0..15 each, else 5"},
	{Module: "wb", Name: "width", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "console.js", Phase: 1, Doc: "cols ∈ {40,80}; rows −1 = keep or ∈ {25,43,50}; else 5; resize and clear"},
	{Module: "wb", Name: "input_line", Results: []ValType{VStr}, Suspends: true, Fetch: "res_str", JSFile: "console.js", Phase: 1, Doc: "Request one line. On delivery: echo `line+\"\x5cn\"` via print. No line left: stop `input_exhausted`"},
	{Module: "wb", Name: "inkey", Results: []ValType{VStr}, JSFile: "console.js", Phase: 1, Doc: "Next code unit of the key queue, or \"\""},
	{Module: "wb", Name: "sleep", Params: []ValType{VI32}, Suspends: true, JSFile: "core.js", Phase: 1, Doc: "Virtual clock += max(ms, 0); ms < 0 = \"until key\" (headless: no delay, key not consumed)"},
	{Module: "wb", Name: "timer", Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "Clock ms / 1000"},
	{Module: "wb", Name: "slice", Suspends: true, JSFile: "core.js", Phase: 1, Doc: "Fuel exhausted. Before continuing (status 0) the host refills fuel (`wb_set_fuel`)"},
	{Module: "wb", Name: "rt_error", Params: []ValType{VI32, VI32}, NoReturn: true, JSFile: "core.js", Phase: 1, Doc: "Runtime error; NoReturn"},
	{Module: "wb", Name: "end", Params: []ValType{VI32}, NoReturn: true, JSFile: "core.js", Phase: 1, Doc: "Program end with exit code; NoReturn"},
	{Module: "wb", Name: "math_sin", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "`Math.sin` / `math.Sin`"},
	{Module: "wb", Name: "math_cos", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "cos"},
	{Module: "wb", Name: "math_tan", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "tan"},
	{Module: "wb", Name: "math_atan", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "atan"},
	{Module: "wb", Name: "math_exp", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "exp"},
	{Module: "wb", Name: "math_log", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "natural log (caller guarantees > 0)"},
	{Module: "wb", Name: "math_pow", Params: []ValType{VF64, VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "`Math.pow` / `math.Pow`"},
	{Module: "wb", Name: "fmt_f64", Params: []ValType{VF64}, Results: []ValType{VStr}, JSFile: "core.js", Phase: 1, Doc: "`Str` text of a Double (§6.6)"},
	{Module: "wb", Name: "fmt_f32", Params: []ValType{VF32}, Results: []ValType{VStr}, JSFile: "core.js", Phase: 1, Doc: "`Str` text of a Single (§6.6)"},
	{Module: "wb", Name: "parse_f64", Params: []ValType{VStr}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "`Val` (§6.6)"},
	{Module: "wb", Name: "res_i32", Results: []ValType{VI32}, JSFile: "core.js", Phase: 1, Doc: "Pending i32 result (unused in P1)"},
	{Module: "wb", Name: "res_f64", Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "Pending f64 result (unused in P1)"},
	{Module: "wb", Name: "res_str", Results: []ValType{VStr}, JSFile: "core.js", Phase: 1, Doc: "Pending string result"},
	// P3 media rows (P3 Part 0 section 4.1), indexes 26..76.
	{Module: "wb_gfx", Name: "screen", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Screen w, h: both 16..2048, else 5; resizes and clears; opens the screen"},
	{Module: "wb_gfx", Name: "screen_width", Results: []ValType{VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Current screen width (640 at start)"},
	{Module: "wb_gfx", Name: "screen_height", Results: []ValType{VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Current screen height (360 at start)"},
	{Module: "wb_gfx", Name: "clear", Params: []ValType{VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Cls colour: clears the graphics screen; opens the screen"},
	{Module: "wb_gfx", Name: "pset", Params: []ValType{VF64, VF64, VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Fills pixel floor(x), floor(y); opens the screen"},
	{Module: "wb_gfx", Name: "line", Params: []ValType{VF64, VF64, VF64, VF64, VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Line x1, y1 to x2, y2 in the line width; opens the screen"},
	{Module: "wb_gfx", Name: "rect", Params: []ValType{VF64, VF64, VF64, VF64, VI32, VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Box x, y, w, h, colour, filled (0 strokes); opens the screen"},
	{Module: "wb_gfx", Name: "circle", Params: []ValType{VF64, VF64, VF64, VI32, VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Circle x, y, r, colour, filled (0 strokes); opens the screen"},
	{Module: "wb_gfx", Name: "ellipse", Params: []ValType{VF64, VF64, VF64, VF64, VI32, VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Ellipse x, y, rx, ry, colour, filled (0 strokes); opens the screen"},
	{Module: "wb_gfx", Name: "triangle", Params: []ValType{VF64, VF64, VF64, VF64, VF64, VF64, VI32, VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Triangle of three points, colour, filled (0 strokes); opens the screen"},
	{Module: "wb_gfx", Name: "line_width", Params: []ValType{VF64}, JSFile: "gfx2d.js", Phase: 3, Doc: "Line width clamped to 0.1..64; NaN gives 1"},
	{Module: "wb_gfx", Name: "set_alpha", Params: []ValType{VF64}, JSFile: "gfx2d.js", Phase: 3, Doc: "Alpha clamped to 0..1; NaN gives 1"},
	{Module: "wb_gfx", Name: "set_blend", Params: []ValType{VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "0 normal, 1 add, 2 multiply; else 5"},
	{Module: "wb_gfx", Name: "text_size", Params: []ValType{VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Text size 6..128 (default 16); else 5"},
	{Module: "wb_gfx", Name: "draw_text", Params: []ValType{VF64, VF64, VStr, VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "fillText with its top left at x, y; opens the screen"},
	{Module: "wb_gfx", Name: "camera", Params: []ValType{VF64, VF64, VF64, VF64}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "World x, y at the screen centre, zoom (finite > 0, else 5), angle in degrees clockwise"},
	{Module: "wb_gfx", Name: "camera_off", JSFile: "gfx2d.js", Phase: 3, Doc: "Identity camera"},
	{Module: "wb_gfx", Name: "load_image", Params: []ValType{VStr, VI32}, Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", Stmt: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Image handle; bad path 52, missing or undecodable 53, too many images 7"},
	{Module: "wb_gfx", Name: "create_image", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Transparent w x h image, both 1..2048, else 5; too many images 7"},
	{Module: "wb_gfx", Name: "free_image", Params: []ValType{VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Invalidates the handle; bad handle 5"},
	{Module: "wb_gfx", Name: "image_width", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Image width; bad handle 5"},
	{Module: "wb_gfx", Name: "image_height", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Image height; bad handle 5"},
	{Module: "wb_gfx", Name: "set_frames", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Frame size 1..width x 1..height, else 5; frames go row by row"},
	{Module: "wb_gfx", Name: "draw_image", Params: []ValType{VI32, VF64, VF64}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Whole image with its top left at x, y; bad handle 5; opens the screen"},
	{Module: "wb_gfx", Name: "draw_sprite", Params: []ValType{VI32, VF64, VF64, VF64, VF64, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "One frame centred on x, y, angle, scale; bad handle or frame 5; opens the screen"},
	{Module: "wb_gfx", Name: "set_pixel", Params: []ValType{VI32, VI32, VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Negative colour = transparent, else colour And &HFFFFFF; outside ignored; bad handle 5"},
	{Module: "wb_gfx", Name: "get_pixel", Params: []ValType{VI32, VI32, VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx2d.js", Phase: 3, Doc: "RGB colour, or -1 when transparent or outside; bad handle 5"},
	{Module: "wb_gfx", Name: "flip", Suspends: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Frame advance: frame limit, count, clock, dt, accumulator, key script"},
	{Module: "wb_gfx", Name: "set_fps", Params: []ValType{VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "0..1000 (0 = display rate); else 5"},
	{Module: "wb_gfx", Name: "delta_time", Results: []ValType{VF64}, JSFile: "gfx2d.js", Phase: 3, Doc: "dt of the last Flip; 1/60 before the first"},
	{Module: "wb_gfx", Name: "fixed_step", Params: []ValType{VF64, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx2d.js", Phase: 3, Doc: "True and acc -= step when acc + 1e-9 >= step; step finite > 0, else 5"},
	{Module: "wb_gfx", Name: "millisecs", Results: []ValType{VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Clock ms since the start, wrapped to Int32"},
	{Module: "wb_in", Name: "key_down", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "True while the key's down counter > 0"},
	{Module: "wb_in", Name: "key_hit", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "True when the key's hit counter > 0; resets it"},
	{Module: "wb_in", Name: "mouse_x", Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Pointer x in screen pixels; headless 0"},
	{Module: "wb_in", Name: "mouse_y", Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Pointer y in screen pixels; headless 0"},
	{Module: "wb_in", Name: "mouse_z", Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Sum of wheel steps; headless 0"},
	{Module: "wb_in", Name: "mouse_down", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Button 1..3 held; headless False"},
	{Module: "wb_in", Name: "mouse_hit", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Button 1..3 pressed since the last call; headless False"},
	{Module: "wb_in", Name: "joy_count", Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Connected gamepads; headless 0"},
	{Module: "wb_in", Name: "joy_down", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Button 0..16 of pad 1..4 held; headless False"},
	{Module: "wb_in", Name: "joy_axis", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, JSFile: "input.js", Phase: 3, Doc: "Axis 0..3 of pad 1..4, |v| < 0.15 reads 0; headless 0"},
	{Module: "wb_in", Name: "touch_count", Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Touches on the screen; headless 0"},
	{Module: "wb_in", Name: "touch_x", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Touch i x in screen pixels; headless 0"},
	{Module: "wb_in", Name: "touch_y", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Touch i y in screen pixels; headless 0"},
	{Module: "wb_snd", Name: "load_sound", Params: []ValType{VStr, VI32}, Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", Stmt: true, JSFile: "audio.js", Phase: 3, Doc: "Sound handle; bad path 52, missing 53"},
	{Module: "wb_snd", Name: "play_sound", Params: []ValType{VI32, VF64, VF64, VF64}, Results: []ValType{VI32}, ErrCode: true, JSFile: "audio.js", Phase: 3, Doc: "Plays with volume 0..4, pan -1..1, pitch 0.25..4 clamped; bad handle 5"},
	{Module: "wb_snd", Name: "stop_sound", Params: []ValType{VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "audio.js", Phase: 3, Doc: "Stops every voice of the sound; bad handle 5"},
	{Module: "wb_snd", Name: "free_sound", Params: []ValType{VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "audio.js", Phase: 3, Doc: "Stops the sound and invalidates the handle; bad handle 5"},
	{Module: "wb_snd", Name: "tone", Params: []ValType{VF64, VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "audio.js", Phase: 3, Doc: "Queues a tone: freq 0 or 20..20000, ms 1..10000, wave 0..3; else 5"},
	{Module: "wb_snd", Name: "beep", JSFile: "audio.js", Phase: 3, Doc: "Queues Sound 800, 250"},
	// P4a exception rows (P4a Part 0 section 9.2), indexes 77..78.
	{Module: "wb", Name: "err_take", Results: []ValType{VI32}, JSFile: "core.js", Phase: 4, Doc: "Returns and clears the error number a Stmt import recorded (0 = none); a module that imports it is catchable"},
	{Module: "wb", Name: "rt_exc", Params: []ValType{VI32, VI32, VStr}, NoReturn: true, JSFile: "core.js", Phase: 4, Doc: "Runtime error number at stmt with the message of an uncaught exception (error 1000); NoReturn"},
	// P4c QB screen row (P4c Part 0 section 8.2), index 79.
	{Module: "wb_gfx", Name: "qb_present", Params: []ValType{VStr, VI32, VI32, VStr}, JSFile: "qb-screen.js", Phase: 4, Doc: "Shows the QB framebuffer: w*h palette indexes row by row and 768 palette units R, G, B; w = 0 hides the QB screen"},
	// P4c storage rows (P4c Part 0 section 8.2, Part J), indexes 80..92: module wb_io on the program's store.
	{Module: "wb_io", Name: "open", Params: []ValType{VStr, VI32, VI32, VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "OPEN name FOR mode (1 INPUT, 2 OUTPUT, 3 APPEND) AS num; 5 mode, 52 num, 55 in use, 64 name, 53 missing, 61 quota"},
	{Module: "wb_io", Name: "close", Params: []ValType{VI32}, JSFile: "storage.js", Phase: 4, Doc: "CLOSE num, 0 = all; commits OUTPUT and APPEND text; a number not open is ignored"},
	{Module: "wb_io", Name: "write", Params: []ValType{VI32, VStr, VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "Appends text to an OUTPUT or APPEND file; 52 not open, 54 INPUT file, 61 quota"},
	{Module: "wb_io", Name: "zone", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "PRINT # comma: spaces to the next 14-unit zone of the current line; errors as write"},
	{Module: "wb_io", Name: "read_line", Params: []ValType{VI32, VI32}, Results: []ValType{VStr}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "LINE INPUT #: the text to the next LF without a CR before it; 52 not open, 54 not INPUT, 62 at the end"},
	{Module: "wb_io", Name: "read_item", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VStr}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "INPUT #: the next item, quoted or up to a comma or line end (numeric 1: also a space); errors as read_line"},
	{Module: "wb_io", Name: "eof", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "EOF(num): -1 at the end of an INPUT file, else 0; 52 not open, 54 not INPUT"},
	{Module: "wb_io", Name: "lof", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "LOF(num): the length in UTF-16 units; 52 not open"},
	{Module: "wb_io", Name: "freefile", Params: []ValType{VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "FREEFILE: the lowest number 1..255 not open; 67 when all are open"},
	{Module: "wb_io", Name: "kill", Params: []ValType{VStr, VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "KILL name; 64 bad name, 55 open, 53 missing"},
	{Module: "wb_io", Name: "save_data", Params: []ValType{VStr, VStr, VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "SaveData key, value; 5 key not 1..64 units, 61 quota"},
	{Module: "wb_io", Name: "load_data", Params: []ValType{VStr}, Results: []ValType{VStr}, JSFile: "storage.js", Phase: 4, Doc: "LoadData(key): the value, or an empty String for a missing key"},
	{Module: "wb_io", Name: "delete_data", Params: []ValType{VStr, VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "DeleteData key; 5 key not 1..64 units; a missing key is no error"},
}

// Registry indexes of the imports the Go machine dispatches on.
const (
	IdxPrintStr  = 0
	IdxPrintZone = 1
	IdxCls       = 2
	IdxLocate    = 3
	IdxColor     = 4
	IdxWidth     = 5
	IdxInputLine = 6
	IdxInkey     = 7
	IdxSleep     = 8
	IdxTimer     = 9
	IdxSlice     = 10
	IdxRtError   = 11
	IdxEnd       = 12
	IdxMathSin   = 13
	IdxMathCos   = 14
	IdxMathTan   = 15
	IdxMathAtan  = 16
	IdxMathExp   = 17
	IdxMathLog   = 18
	IdxMathPow   = 19
	IdxFmtF64    = 20
	IdxFmtF32    = 21
	IdxParseF64  = 22
	IdxResI32    = 23
	IdxResF64    = 24
	IdxResStr    = 25
)

// Registry indexes of the P3 media imports (P3 Part 0 section 4.1), in row order.
const (
	IdxGfxScreen = 26 + iota
	IdxGfxScreenWidth
	IdxGfxScreenHeight
	IdxGfxClear
	IdxGfxPset
	IdxGfxLine
	IdxGfxRect
	IdxGfxCircle
	IdxGfxEllipse
	IdxGfxTriangle
	IdxGfxLineWidth
	IdxGfxSetAlpha
	IdxGfxSetBlend
	IdxGfxTextSize
	IdxGfxDrawText
	IdxGfxCamera
	IdxGfxCameraOff
	IdxGfxLoadImage
	IdxGfxCreateImage
	IdxGfxFreeImage
	IdxGfxImageWidth
	IdxGfxImageHeight
	IdxGfxSetFrames
	IdxGfxDrawImage
	IdxGfxDrawSprite
	IdxGfxSetPixel
	IdxGfxGetPixel
	IdxGfxFlip
	IdxGfxSetFPS
	IdxGfxDeltaTime
	IdxGfxFixedStep
	IdxGfxMillisecs
	IdxInKeyDown
	IdxInKeyHit
	IdxInMouseX
	IdxInMouseY
	IdxInMouseZ
	IdxInMouseDown
	IdxInMouseHit
	IdxInJoyCount
	IdxInJoyDown
	IdxInJoyAxis
	IdxInTouchCount
	IdxInTouchX
	IdxInTouchY
	IdxSndLoadSound
	IdxSndPlaySound
	IdxSndStopSound
	IdxSndFreeSound
	IdxSndTone
	IdxSndBeep
)

// Registry indexes of the P4a exception imports (P4a Part 0 section 9.2).
const (
	IdxErrTake = 77
	IdxRtExc   = 78
)

// IdxQbPresent is the registry index of wb_gfx.qb_present (P4c Part 0 section 8.2).
const IdxQbPresent = 79

// Registry indexes of the storage imports (P4c Part 0 section 8.2), in row order.
const (
	IdxIoOpen = 80 + iota
	IdxIoClose
	IdxIoWrite
	IdxIoZone
	IdxIoReadLine
	IdxIoReadItem
	IdxIoEOF
	IdxIoLOF
	IdxIoFreeFile
	IdxIoKill
	IdxIoSaveData
	IdxIoLoadData
	IdxIoDeleteData
)

var index = func() map[string]int {
	ix := make(map[string]int, len(Registry))
	for i, imp := range Registry {
		ix[imp.Module+"."+imp.Name] = i
	}
	return ix
}()

// Lookup finds an import by its full name ("wb.print_str").
func Lookup(fullName string) (Import, bool) {
	i, ok := index[fullName]
	if !ok {
		return Import{}, false
	}
	return Registry[i], true
}

// IRType maps a logical host type to its IR type in m (VStr = ref $str).
func IRType(m *ir.Module, vt ValType) ir.Type {
	switch vt {
	case VI32:
		return ir.I32
	case VI64:
		return ir.I64
	case VF32:
		return ir.F32
	case VF64:
		return ir.F64
	case VStr:
		return ir.Ref(m.StrType())
	}
	panic("host: unknown value type")
}

func irTypes(m *ir.Module, vts []ValType) []ir.Type {
	if len(vts) == 0 {
		return nil
	}
	out := make([]ir.Type, len(vts))
	for i, vt := range vts {
		out[i] = IRType(m, vt)
	}
	return out
}

// Use returns m's HostImport for fullName, appending it to m.Hosts on first use.
// It panics on an unknown name.
func Use(m *ir.Module, fullName string) *ir.HostImport {
	for _, h := range m.Hosts {
		if h.FullName() == fullName {
			return h
		}
	}
	i, ok := index[fullName]
	if !ok {
		panic("host: unknown import " + fullName)
	}
	imp := Registry[i]
	h := &ir.HostImport{Index: len(m.Hosts), Registry: i, Module: imp.Module, Name: imp.Name, Params: irTypes(m, imp.Params), Results: irTypes(m, imp.Results), Suspends: imp.Suspends, Fetch: imp.Fetch, ErrCode: imp.ErrCode, NoReturn: imp.NoReturn}
	m.Hosts = append(m.Hosts, h)
	return h
}
