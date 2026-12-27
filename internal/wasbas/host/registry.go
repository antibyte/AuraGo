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
var Registry = append(baseRegistry, physicsImports()...)

var baseRegistry = append(append(append(append(append(append(append(append(append([]Import{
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
	// P6 3D rows (P6 Part 0 section 5.1), indexes 93..175: module wb_g3d in gfx3d.js. 5h = not a live entity
	// of the needed kind; every Stmt row raises 73 on a device without WebGL2 (real runtime only).
	{Module: "wb_g3d", Name: "render_world", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "RenderWorld camera (0 = the newest live camera): advance, place voices, draw; 5h, 5 no live camera"},
	{Module: "wb_g3d", Name: "clear_color", Params: []ValType{VI32}, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldClearColor color (sRGB 0xRRGGBB)"},
	{Module: "wb_g3d", Name: "fog", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldFog color, near, far (far 0 = off); 5 near < 0 or 0 < far <= near"},
	{Module: "wb_g3d", Name: "fog_density", Params: []ValType{VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldFogDensity color, density (0 = off); 5 density < 0"},
	{Module: "wb_g3d", Name: "sky", Params: []ValType{VI32, VI32, VI32}, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldSky top, horizon, ground: a gradient sky dome"},
	{Module: "wb_g3d", Name: "sun", Params: []ValType{VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldSun elevation, azimuth (degrees), turbidity: a physical sky; 5 turbidity outside 1..20"},
	{Module: "wb_g3d", Name: "environment", Params: []ValType{VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldEnvironment intensity of the sky light; 5 < 0"},
	{Module: "wb_g3d", Name: "shadows", Params: []ValType{VI32}, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldShadows on: shadow maps on or off"},
	{Module: "wb_g3d", Name: "exposure", Params: []ValType{VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldExposure exposure of the tone mapping; 5 <= 0"},
	{Module: "wb_g3d", Name: "bloom", Params: []ValType{VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "WorldBloom strength (0 = off), radius, threshold; 5 negative or radius > 1"},
	{Module: "wb_g3d", Name: "clear_world", JSFile: "gfx3d.js", Phase: 6, Doc: "ClearWorld: frees every entity and texture; the handle counters and world settings stay"},
	{Module: "wb_g3d", Name: "create_camera", Params: []ValType{VF64, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateCamera(fov): a perspective camera looking along -Z; 5 fov outside 1..179, 7"},
	{Module: "wb_g3d", Name: "camera_fov", Params: []ValType{VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CameraFOV camera, fov; 5h, 5 outside 1..179"},
	{Module: "wb_g3d", Name: "camera_range", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CameraRange camera, near, far; 5h, 5 near <= 0 or far <= near"},
	{Module: "wb_g3d", Name: "camera_ortho", Params: []ValType{VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CameraOrtho camera, height (0 = perspective); 5h, 5 < 0"},
	{Module: "wb_g3d", Name: "camera_pick", Params: []ValType{VI32, VF64, VF64, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CameraPick(camera, x, y): the entity under the screen pixel, else 0 (model: 0); 5h"},
	{Module: "wb_g3d", Name: "picked_entity", Results: []ValType{VI32}, JSFile: "gfx3d.js", Phase: 6, Doc: "PickedEntity(): the entity of the last CameraPick, else 0"},
	{Module: "wb_g3d", Name: "picked_x", Results: []ValType{VF64}, JSFile: "gfx3d.js", Phase: 6, Doc: "PickedX(): world x of the last pick"},
	{Module: "wb_g3d", Name: "picked_y", Results: []ValType{VF64}, JSFile: "gfx3d.js", Phase: 6, Doc: "PickedY(): world y of the last pick"},
	{Module: "wb_g3d", Name: "picked_z", Results: []ValType{VF64}, JSFile: "gfx3d.js", Phase: 6, Doc: "PickedZ(): world z of the last pick"},
	{Module: "wb_g3d", Name: "camera_project", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CameraProject camera, x, y, z: the screen point for ProjectedX/Y (model: 0, 0); 5h"},
	{Module: "wb_g3d", Name: "projected_x", Results: []ValType{VF64}, JSFile: "gfx3d.js", Phase: 6, Doc: "ProjectedX(): screen x of the last CameraProject"},
	{Module: "wb_g3d", Name: "projected_y", Results: []ValType{VF64}, JSFile: "gfx3d.js", Phase: 6, Doc: "ProjectedY(): screen y of the last CameraProject"},
	{Module: "wb_g3d", Name: "create_pivot", Params: []ValType{VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreatePivot(): an empty entity; 7"},
	{Module: "wb_g3d", Name: "create_cube", Params: []ValType{VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateCube(): a 1 m cube; 7"},
	{Module: "wb_g3d", Name: "create_sphere", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateSphere(segments): diameter 1 m; 5 segments outside 3..128, 7"},
	{Module: "wb_g3d", Name: "create_cylinder", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateCylinder(segments): 1 m high, diameter 1 m; 5 segments outside 3..128, 7"},
	{Module: "wb_g3d", Name: "create_cone", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateCone(segments): 1 m high, base diameter 1 m; 5 segments outside 3..128, 7"},
	{Module: "wb_g3d", Name: "create_plane", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreatePlane(divisions): 1 x 1 m in XZ facing +Y; 5 outside 1..256, 7"},
	{Module: "wb_g3d", Name: "create_torus", Params: []ValType{VF64, VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateTorus(thickness, segments): outer diameter 1 m; 5 thickness outside (0, 1) or segments outside 3..128, 7"},
	{Module: "wb_g3d", Name: "create_mesh", Params: []ValType{VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateMesh(): an empty mesh for AddVertex and AddTriangle; 7"},
	{Module: "wb_g3d", Name: "add_vertex", Params: []ValType{VI32, VF64, VF64, VF64, VF64, VF64, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "AddVertex(mesh, x, y, z, u, v): the new vertex index; 5h (not a CreateMesh mesh), 7 at 1,000,000"},
	{Module: "wb_g3d", Name: "add_triangle", Params: []ValType{VI32, VI32, VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "AddTriangle mesh, a, b, c; 5h, 9 vertex index, 7 at 2,000,000"},
	{Module: "wb_g3d", Name: "vertex_color", Params: []ValType{VI32, VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "VertexColor mesh, index, color; 5h, 9 index"},
	{Module: "wb_g3d", Name: "load_mesh", Params: []ValType{VStr, VI32}, Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "LoadMesh(path): .glb, .gltf, .obj or .stl from assets; 52 path or extension, 53 missing, 7; real only 53 decode, 73"},
	{Module: "wb_g3d", Name: "find_child", Params: []ValType{VI32, VStr, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "FindChild(entity, name): the named node below the entity, else an empty child, one per entity and lower-case name; never 0; 5h, 7"},
	{Module: "wb_g3d", Name: "copy_entity", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CopyEntity(entity): a top-level copy with the local transform; 5h (pivot, mesh, model or child), 7"},
	{Module: "wb_g3d", Name: "free_entity", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "FreeEntity entity: frees its subtree, handles, bodies and looping voices; 5h"},
	{Module: "wb_g3d", Name: "position_entity", Params: []ValType{VI32, VF64, VF64, VF64, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "PositionEntity entity, x, y, z, global; 5h"},
	{Module: "wb_g3d", Name: "move_entity", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "MoveEntity entity, x, y, z along its own axes; 5h"},
	{Module: "wb_g3d", Name: "translate_entity", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "TranslateEntity entity, x, y, z along its parent's axes; 5h"},
	{Module: "wb_g3d", Name: "rotate_entity", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "RotateEntity entity, pitch, yaw, roll (degrees, order YXZ); 5h"},
	{Module: "wb_g3d", Name: "turn_entity", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "TurnEntity entity, pitch, yaw, roll relative to the current rotation; 5h"},
	{Module: "wb_g3d", Name: "scale_entity", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "ScaleEntity entity, x, y, z; 5h"},
	{Module: "wb_g3d", Name: "point_entity", Params: []ValType{VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "PointEntity entity, target: turns -Z toward the target's world position; 5h"},
	{Module: "wb_g3d", Name: "look_at", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "LookAt entity, x, y, z: turns -Z toward the world point; 5h"},
	{Module: "wb_g3d", Name: "entity_parent", Params: []ValType{VI32, VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityParent entity, parent (0 = scene), keepWorld; 5h, 5 cycle"},
	{Module: "wb_g3d", Name: "show_entity", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "ShowEntity entity; 5h"},
	{Module: "wb_g3d", Name: "hide_entity", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "HideEntity entity; 5h"},
	{Module: "wb_g3d", Name: "entity_x", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityX(entity, global): local or world x; 5h"},
	{Module: "wb_g3d", Name: "entity_y", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityY(entity, global): local or world y; 5h"},
	{Module: "wb_g3d", Name: "entity_z", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityZ(entity, global): local or world z; 5h"},
	{Module: "wb_g3d", Name: "entity_pitch", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityPitch(entity): local Euler x in degrees; 5h"},
	{Module: "wb_g3d", Name: "entity_yaw", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityYaw(entity): local Euler y in degrees; 5h"},
	{Module: "wb_g3d", Name: "entity_roll", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityRoll(entity): local Euler z in degrees; 5h"},
	{Module: "wb_g3d", Name: "entity_distance", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityDistance(a, b): the distance of the world positions; 5h"},
	{Module: "wb_g3d", Name: "entity_pickable", Params: []ValType{VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityPickable entity, on; 5h"},
	{Module: "wb_g3d", Name: "entity_color", Params: []ValType{VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityColor entity, color: every mesh material below; 5h"},
	{Module: "wb_g3d", Name: "entity_pbr", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityPBR entity, metalness, roughness; 5h, 5 outside 0..1"},
	{Module: "wb_g3d", Name: "entity_emissive", Params: []ValType{VI32, VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityEmissive entity, color, intensity; 5h, 5 < 0"},
	{Module: "wb_g3d", Name: "entity_alpha", Params: []ValType{VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityAlpha entity, alpha; 5h, 5 outside 0..1"},
	{Module: "wb_g3d", Name: "entity_wireframe", Params: []ValType{VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityWireframe entity, on; 5h"},
	{Module: "wb_g3d", Name: "entity_flat", Params: []ValType{VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityFlat entity, on: faceted shading; 5h"},
	{Module: "wb_g3d", Name: "entity_shadow", Params: []ValType{VI32, VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityShadow entity, cast, receive; 5h"},
	{Module: "wb_g3d", Name: "entity_texture", Params: []ValType{VI32, VI32, VStr, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EntityTexture entity, texture (0 removes), slot; 5h, 5 unknown texture or slot"},
	{Module: "wb_g3d", Name: "load_texture", Params: []ValType{VStr, VI32}, Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "LoadTexture(path): an image file from assets as a texture; 52 path, 53 missing, 7; real only 53 decode"},
	{Module: "wb_g3d", Name: "create_texture", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateTexture(image): a texture with a copy of the image pixels; 5 unknown image, 7"},
	{Module: "wb_g3d", Name: "texture_repeat", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "TextureRepeat texture, u, v; 5 unknown texture, 5 <= 0"},
	{Module: "wb_g3d", Name: "free_texture", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "FreeTexture texture; 5 unknown texture"},
	{Module: "wb_g3d", Name: "create_light", Params: []ValType{VStr, VI32, VF64, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateLight(kind, color, intensity): -1 = the kind's default; 5 kind, 5 intensity < 0 other than -1, 7"},
	{Module: "wb_g3d", Name: "light_color", Params: []ValType{VI32, VI32, VF64, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "LightColor light, color, intensity, ground (hemisphere); 5h, 5 < 0"},
	{Module: "wb_g3d", Name: "light_range", Params: []ValType{VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "LightRange light, distance (point, spot; 0 = endless); 5h, 5 kind, 5 < 0"},
	{Module: "wb_g3d", Name: "light_cone", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "LightCone light, angle, penumbra (spot); 5h, 5 kind, 5 angle outside (0, 90] or penumbra outside 0..1"},
	{Module: "wb_g3d", Name: "light_shadow", Params: []ValType{VI32, VI32, VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "LightShadow light, on, size, range; 5h, 5 ambient or hemisphere, 5 size not a power of two in 256..4096"},
	{Module: "wb_g3d", Name: "create_emitter", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreateEmitter(max, texture): a particle emitter (model: no particles); 5 max outside 1..20000 or texture, 7"},
	{Module: "wb_g3d", Name: "emitter_rate", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EmitterRate emitter, perSecond, life; 5h, 5 rate < 0 or life <= 0"},
	{Module: "wb_g3d", Name: "emitter_motion", Params: []ValType{VI32, VF64, VF64, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EmitterMotion emitter, speed, spread, gx, gy, gz; 5h, 5 spread outside 0..180"},
	{Module: "wb_g3d", Name: "emitter_look", Params: []ValType{VI32, VI32, VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EmitterLook emitter, startColor, endColor, startSize, endSize; 5h, 5 size < 0"},
	{Module: "wb_g3d", Name: "emit_burst", Params: []ValType{VI32, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "EmitBurst emitter, count (model: no particles); 5h, 5 count < 0"},
	{Module: "wb_g3d", Name: "create_points", Params: []ValType{VF64, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "CreatePoints(size): an empty point cloud; 5 <= 0, 7"},
	{Module: "wb_g3d", Name: "add_point", Params: []ValType{VI32, VF64, VF64, VF64, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "AddPoint points, x, y, z, color; 5h, 7 at 200,000"},
	{Module: "wb_g3d", Name: "animate", Params: []ValType{VI32, VI32, VF64, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "Animate entity, clip (-1 stops), speed (model: no effect); 5h, 5 clip < -1"},
	{Module: "wb_g3d", Name: "animation_count", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 6, Doc: "AnimationCount(entity): the clips of a loaded model (model: 0); 5h"},
	// P6 physics rows (P6 Part 0 section 5.2), indexes 176..191: module wb_phys in physics.js. The model and the
	// Node model mode record the bodies and never simulate (section 6.3). "no body": the live entity has no body.
	{Module: "wb_phys", Name: "gravity", Params: []ValType{VF64, VF64, VF64}, JSFile: "physics.js", Phase: 6, Doc: "PhysicsGravity x, y, z (default 0, -9.81, 0)"},
	{Module: "wb_phys", Name: "add_body", Params: []ValType{VI32, VStr, VStr, VF64, VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "AddBody entity, kind, shape, mass; 5h, 5 kind, shape, a second body, a parent, a dynamic mesh, mass <= 0 or a shapeless entity"},
	{Module: "wb_phys", Name: "remove_body", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "RemoveBody entity; 5h, 5 no body"},
	{Module: "wb_phys", Name: "body_material", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "BodyMaterial entity, friction, bounce; 5h, 5 no body, 5 < 0"},
	{Module: "wb_phys", Name: "body_damping", Params: []ValType{VI32, VF64, VF64, VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "BodyDamping entity, linear, angular; 5h, 5 no body, 5 < 0"},
	{Module: "wb_phys", Name: "apply_impulse", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "ApplyImpulse entity, x, y, z at the centre (model: no effect); 5h, 5 no body"},
	{Module: "wb_phys", Name: "set_velocity", Params: []ValType{VI32, VF64, VF64, VF64, VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "SetVelocity entity, x, y, z (model: stored); 5h, 5 no body"},
	{Module: "wb_phys", Name: "velocity_x", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "VelocityX(entity) (model: the stored value); 5h, 5 no body"},
	{Module: "wb_phys", Name: "velocity_y", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "VelocityY(entity) (model: the stored value); 5h, 5 no body"},
	{Module: "wb_phys", Name: "velocity_z", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "VelocityZ(entity) (model: the stored value); 5h, 5 no body"},
	{Module: "wb_phys", Name: "body_sleeping", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "BodySleeping(entity): -1 when the body rests (model: 0); 5h, 5 no body"},
	{Module: "wb_phys", Name: "step", Params: []ValType{VF64}, JSFile: "physics.js", Phase: 6, Doc: "PhysicsStep dt (-1 = DeltaTime; model: no effect)"},
	{Module: "wb_phys", Name: "collision_count", Results: []ValType{VI32}, JSFile: "physics.js", Phase: 6, Doc: "CollisionCount(): contacts that started in the last PhysicsStep (model: 0)"},
	{Module: "wb_phys", Name: "collision_a", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "CollisionA(index): the first entity of a contact; 9 index"},
	{Module: "wb_phys", Name: "collision_b", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "CollisionB(index): the second entity of a contact; 9 index"},
	{Module: "wb_phys", Name: "collision_speed", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, Stmt: true, JSFile: "physics.js", Phase: 6, Doc: "CollisionSpeed(index): the closing speed of a contact; 9 index"},
	// P6 positional sound rows (P6 Part 0 section 5.3), indexes 192..193: module wb_snd in audio.js.
	{Module: "wb_snd", Name: "emit_sound", Params: []ValType{VI32, VI32, VF64, VF64, VI32, VI32}, Stmt: true, JSFile: "audio.js", Phase: 6, Doc: "EmitSound sound, entity, volume, pitch, looped: a voice at the entity; 5 unknown sound, 5h"},
	{Module: "wb_snd", Name: "sound_listener", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "audio.js", Phase: 6, Doc: "SoundListener entity (0 = the render camera); 5h"},
	// Live audio and module capabilities, indexes 194..197.
	{Module: "wb_snd", Name: "loop_sound", Params: []ValType{VI32, VF64, VF64, VF64}, Results: []ValType{VI32}, ErrCode: true, JSFile: "audio.js", Phase: 7, Doc: "Loops a sound with PlaySound parameters until stopped. Invalid handle raises 5."},
	{Module: "wb_snd", Name: "sound_level", Params: []ValType{VI32}, Results: []ValType{VF64}, JSFile: "audio.js", Phase: 7, Doc: "Output RMS or band energy, 0..1."},
	{Module: "wb_snd", Name: "mic_level", Params: []ValType{VI32}, Results: []ValType{VF64}, JSFile: "audio.js", Phase: 7, Doc: "Opt-in microphone level, -1 when unavailable."},
	{Module: "wb_gfx", Name: "simd_active", Results: []ValType{VI32}, JSFile: "gfx2d.js", Phase: 7, Doc: "True if the built module contains a vectorized loop."},
	// Form controls and event polling, indexes 198..201.
	{Module: "wb_gui", Name: "add", Params: []ValType{VStr, VStr, VStr, VI32, VI32, VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gui.js", Phase: 7, Doc: "Create a form or control. Invalid or duplicate name raises 5."},
	{Module: "wb_gui", Name: "set", Params: []ValType{VStr, VStr, VStr}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gui.js", Phase: 7, Doc: "Set a named property. Invalid target raises 5."},
	{Module: "wb_gui", Name: "get", Params: []ValType{VStr, VStr}, Results: []ValType{VStr}, JSFile: "gui.js", Phase: 7, Doc: "Read a property as a String."},
	{Module: "wb_gui", Name: "event", Results: []ValType{VStr}, JSFile: "gui.js", Phase: 7, Doc: "Return the next pending event or an empty String."},
	// JSON, XML, URL and asynchronous browser transports, indexes 202..240.
	{Module: "wb_data", Name: "json_valid", Params: []ValType{VStr}, Results: []ValType{VI32}, JSFile: "data.js", Phase: 7, Doc: "Returns 1 for valid JSON and 0 otherwise."},
	{Module: "wb_data", Name: "json_error", Params: []ValType{VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Returns a diagnostic for invalid JSON or an empty string on success."},
	{Module: "wb_data", Name: "json_type", Params: []ValType{VStr, VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Returns object, array, string, number, boolean or null for a JSON Pointer."},
	{Module: "wb_data", Name: "json_has", Params: []ValType{VStr, VStr}, Results: []ValType{VI32}, JSFile: "data.js", Phase: 7, Doc: "Returns 1 if the pointer exists, even for null, or 0 if missing."},
	{Module: "wb_data", Name: "json_get", Params: []ValType{VStr, VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Reads text without quotes or returns other values as compact JSON."},
	{Module: "wb_data", Name: "json_value", Params: []ValType{VStr, VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Extracts a JSON fragment, keeping string quotes."},
	{Module: "wb_data", Name: "json_count", Params: []ValType{VStr, VStr}, Results: []ValType{VI32}, JSFile: "data.js", Phase: 7, Doc: "Counts array elements or object keys, returning 0 for other values."},
	{Module: "wb_data", Name: "json_key", Params: []ValType{VStr, VStr, VI32}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Reads a zero-based object key in Unicode code point order."},
	{Module: "wb_data", Name: "json_set", Params: []ValType{VStr, VStr, VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Returns a copy with a JSON value set. Use /- to append to an array."},
	{Module: "wb_data", Name: "json_remove", Params: []ValType{VStr, VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Returns a copy without the selected object member or array element."},
	{Module: "wb_data", Name: "json_quote", Params: []ValType{VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Quotes and escapes plain text as a JSON string."},
	{Module: "wb_data", Name: "json_pretty", Params: []ValType{VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Formats JSON with two spaces per level."},
	{Module: "wb_data", Name: "json_compact", Params: []ValType{VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Serializes JSON without indentation or extra spaces."},
	{Module: "wb_data", Name: "xml_valid", Params: []ValType{VStr}, Results: []ValType{VI32}, JSFile: "data.js", Phase: 7, Doc: "Returns 1 for a supported XML document and 0 otherwise."},
	{Module: "wb_data", Name: "xml_error", Params: []ValType{VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Returns a diagnostic for unsupported XML or an empty string on success."},
	{Module: "wb_data", Name: "xml_name", Params: []ValType{VStr, VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Reads the selected element name, including any prefix."},
	{Module: "wb_data", Name: "xml_text", Params: []ValType{VStr, VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Joins all descendant text and CDATA in document order."},
	{Module: "wb_data", Name: "xml_attr", Params: []ValType{VStr, VStr, VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Reads a named attribute with entities decoded."},
	{Module: "wb_data", Name: "xml_count", Params: []ValType{VStr, VStr}, Results: []ValType{VI32}, JSFile: "data.js", Phase: 7, Doc: "Counts direct child elements, ignoring text and comments."},
	{Module: "wb_data", Name: "xml_child", Params: []ValType{VStr, VStr, VI32}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Serializes the child element at a zero-based index."},
	{Module: "wb_data", Name: "xml_get", Params: []ValType{VStr, VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Serializes the selected element as XML."},
	{Module: "wb_data", Name: "xml_set_text", Params: []ValType{VStr, VStr, VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Replaces element contents with plain text and returns the new XML."},
	{Module: "wb_data", Name: "xml_set_attr", Params: []ValType{VStr, VStr, VStr, VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Sets an attribute to plain text and returns the new XML."},
	{Module: "wb_data", Name: "xml_escape", Params: []ValType{VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Escapes text for XML content and quoted attributes."},
	{Module: "wb_data", Name: "url_encode", Params: []ValType{VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Percent-encodes one UTF-8 URL component."},
	{Module: "wb_data", Name: "url_decode", Params: []ValType{VStr}, Results: []ValType{VStr}, JSFile: "data.js", Phase: 7, Doc: "Decodes one percent-encoded UTF-8 component. A plus stays a plus."},
	{Module: "wb_net", Name: "http_get", Params: []ValType{VStr}, Results: []ValType{VI32}, JSFile: "net.js", Phase: 7, Doc: "Starts a GET and returns a request handle."},
	{Module: "wb_net", Name: "http_post", Params: []ValType{VStr, VStr}, Results: []ValType{VI32}, JSFile: "net.js", Phase: 7, Doc: "Posts UTF-8 text and returns a request handle."},
	{Module: "wb_net", Name: "http_request", Params: []ValType{VStr, VStr, VStr, VStr, VI32}, Results: []ValType{VI32}, JSFile: "net.js", Phase: 7, Doc: "Starts a custom HTTP request with JSON headers and a timeout in milliseconds."},
	{Module: "wb_net", Name: "http_status", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "net.js", Phase: 7, Doc: "Reads the HTTP status code or 0 before completion."},
	{Module: "wb_net", Name: "http_body", Params: []ValType{VI32}, Results: []ValType{VStr}, JSFile: "net.js", Phase: 7, Doc: "Reads the response body as UTF-8 text, including HTTP error responses."},
	{Module: "wb_net", Name: "http_header", Params: []ValType{VI32, VStr}, Results: []ValType{VStr}, JSFile: "net.js", Phase: 7, Doc: "Reads a browser-visible response header by name."},
	{Module: "wb_net", Name: "socket_open", Params: []ValType{VStr}, Results: []ValType{VI32}, JSFile: "net.js", Phase: 7, Doc: "Starts a text WebSocket and returns its handle."},
	{Module: "wb_net", Name: "socket_send", Params: []ValType{VI32, VStr}, Results: []ValType{VI32}, JSFile: "net.js", Phase: 7, Doc: "Queues a text message. Returns 1 if accepted for sending, 0 otherwise."},
	{Module: "wb_net", Name: "socket_available", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "net.js", Phase: 7, Doc: "Counts unread text messages."},
	{Module: "wb_net", Name: "socket_receive", Params: []ValType{VI32}, Results: []ValType{VStr}, JSFile: "net.js", Phase: 7, Doc: "Removes the oldest text message from the queue."},
	{Module: "wb_net", Name: "net_state", Params: []ValType{VI32}, Results: []ValType{VStr}, JSFile: "net.js", Phase: 7, Doc: "Reads pending, done, open, closed, error or offline."},
	{Module: "wb_net", Name: "net_error", Params: []ValType{VI32}, Results: []ValType{VStr}, JSFile: "net.js", Phase: 7, Doc: "Reads the last transport error or an empty string."},
	{Module: "wb_net", Name: "net_close", Params: []ValType{VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "net.js", Phase: 7, Doc: "Cancels a request or closes a socket and releases its handle."},
	// Sprite sheet queries and two-triangle rendering, indexes 241..244.
	{Module: "wb_gfx", Name: "frame_width", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx2d.js", Phase: 7, Doc: "Returns the width of one sprite frame in pixels."},
	{Module: "wb_gfx", Name: "frame_height", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx2d.js", Phase: 7, Doc: "Returns the height of one sprite frame in pixels."},
	{Module: "wb_gfx", Name: "frame_count", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx2d.js", Phase: 7, Doc: "Counts complete frames of a sprite sheet."},
	{Module: "wb_gfx", Name: "draw_sprite_quad", Params: []ValType{VI32, VF64, VF64, VF64, VF64, VF64, VF64, VF64, VF64, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 7, Doc: "Maps a frame to four world corners in top-left, top-right, bottom-right, bottom-left order."},
	// Synthesis, sequenced music and speech, indexes 245..264.
	{Module: "wb_synth", Name: "synth_patch", Params: []ValType{VI32, VStr}, Results: []ValType{VI32}, ErrCode: true, JSFile: "synth.js", Phase: 7, Doc: "Selects a voice on channel 1–16 and resets its envelope and filter."},
	{Module: "wb_synth", Name: "synth_envelope", Params: []ValType{VI32, VI32, VI32, VF64, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "synth.js", Phase: 7, Doc: "Sets attack, decay and release in ms and sustain from 0 to 1."},
	{Module: "wb_synth", Name: "synth_filter", Params: []ValType{VI32, VStr, VF64, VF64}, Results: []ValType{VI32}, ErrCode: true, JSFile: "synth.js", Phase: 7, Doc: "Sets the voice filter, cutoff in Hz and resonance (Q)."},
	{Module: "wb_synth", Name: "synth_effect", Params: []ValType{VI32, VStr, VF64, VF64}, Results: []ValType{VI32}, ErrCode: true, JSFile: "synth.js", Phase: 7, Doc: "Sets an effect on a channel or the master (0). Zero amount bypasses the effect."},
	{Module: "wb_synth", Name: "synth_note", Params: []ValType{VI32, VF64, VI32, VF64, VF64, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "synth.js", Phase: 7, Doc: "Plays a MIDI pitch (60 = middle C) with optional delay in ms. Duration 0 holds the note."},
	{Module: "wb_synth", Name: "synth_stop", Params: []ValType{VI32, VF64}, Results: []ValType{VI32}, ErrCode: true, JSFile: "synth.js", Phase: 7, Doc: "Releases a pitch, a channel or all synth notes."},
	{Module: "wb_synth", Name: "midi_message", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "synth.js", Phase: 7, Doc: "Sends a MIDI channel message to the internal synthesizer."},
	{Module: "wb_midi", Name: "load_midi", Params: []ValType{VStr, VI32}, Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", Stmt: true, JSFile: "midi.js", Phase: 7, Doc: "Loads a Standard MIDI File (0 or 1) as a sound handle."},
	{Module: "wb_mod", Name: "load_mod", Params: []ValType{VStr, VI32}, Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", Stmt: true, JSFile: "mod.js", Phase: 7, Doc: "Loads an Amiga tracker module as a sound handle."},
	{Module: "wb_mod", Name: "mod_row", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "mod.js", Phase: 7, Doc: "Returns the current tracker row or -1 when stopped."},
	{Module: "wb_mod", Name: "mod_order", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "mod.js", Phase: 7, Doc: "Returns the current order list index or -1 when stopped."},
	{Module: "wb_bfxr", Name: "load_bfxr", Params: []ValType{VStr, VI32}, Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", Stmt: true, JSFile: "bfxr.js", Phase: 7, Doc: "Loads an exported Bfxr patch as a sound handle."},
	{Module: "wb_bfxr", Name: "bfxr", Params: []ValType{VStr, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "bfxr.js", Phase: 7, Doc: "Creates a reusable arcade effect from a preset name."},
	{Module: "wb_snd", Name: "sound_playing", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "audio.js", Phase: 7, Doc: "True while a voice of this sound is playing."},
	{Module: "wb_snd", Name: "sound_position", Params: []ValType{VI32}, Results: []ValType{VF64}, JSFile: "audio.js", Phase: 7, Doc: "Playback position of the newest voice in seconds, or 0."},
	{Module: "wb_snd", Name: "sound_duration", Params: []ValType{VI32}, Results: []ValType{VF64}, JSFile: "audio.js", Phase: 7, Doc: "Returns the length of the sound at normal speed in seconds."},
	{Module: "wb_speech", Name: "speak", Params: []ValType{VStr, VStr, VF64, VF64, VF64}, Results: []ValType{VI32}, ErrCode: true, JSFile: "speech.js", Phase: 7, Doc: "Queues speech with a local browser voice by language or name."},
	{Module: "wb_speech", Name: "speaking", Results: []ValType{VI32}, JSFile: "speech.js", Phase: 7, Doc: "True while a spoken line is queued or playing."},
	{Module: "wb_speech", Name: "stop_speech", JSFile: "speech.js", Phase: 7, Doc: "Stops speech and clears the queue."},
	{Module: "wb_speech", Name: "speech_voice", Params: []ValType{VI32}, Results: []ValType{VStr}, JSFile: "speech.js", Phase: 7, Doc: "Returns a local voice name by zero-based index or an empty string."},
}, serviceImports()...), parImports...), mediaImports...), aiImports...), ttsImports...), particleImports...), textImports()...), animationImports...), Import{
	Module: "wb_fx", Name: "stamp", Params: []ValType{VI32, VI32, VF64, VF64, VF64, VF64, VF64, VF64, VF64, VI32, VF64},
	Results: []ValType{VI32}, ErrCode: true, JSFile: "effects.js", Phase: 7,
	Doc: "Rasterizes a projected effect layer or queues it in world space for RenderWorld.",
})

const IdxFxStamp = 369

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

// Registry indexes of the P6 3D imports (P6 Part 0 section 5.1), in row order.
const (
	IdxG3dRenderWorld = 93 + iota
	IdxG3dClearColor
	IdxG3dFog
	IdxG3dFogDensity
	IdxG3dSky
	IdxG3dSun
	IdxG3dEnvironment
	IdxG3dShadows
	IdxG3dExposure
	IdxG3dBloom
	IdxG3dClearWorld
	IdxG3dCreateCamera
	IdxG3dCameraFOV
	IdxG3dCameraRange
	IdxG3dCameraOrtho
	IdxG3dCameraPick
	IdxG3dPickedEntity
	IdxG3dPickedX
	IdxG3dPickedY
	IdxG3dPickedZ
	IdxG3dCameraProject
	IdxG3dProjectedX
	IdxG3dProjectedY
	IdxG3dCreatePivot
	IdxG3dCreateCube
	IdxG3dCreateSphere
	IdxG3dCreateCylinder
	IdxG3dCreateCone
	IdxG3dCreatePlane
	IdxG3dCreateTorus
	IdxG3dCreateMesh
	IdxG3dAddVertex
	IdxG3dAddTriangle
	IdxG3dVertexColor
	IdxG3dLoadMesh
	IdxG3dFindChild
	IdxG3dCopyEntity
	IdxG3dFreeEntity
	IdxG3dPositionEntity
	IdxG3dMoveEntity
	IdxG3dTranslateEntity
	IdxG3dRotateEntity
	IdxG3dTurnEntity
	IdxG3dScaleEntity
	IdxG3dPointEntity
	IdxG3dLookAt
	IdxG3dEntityParent
	IdxG3dShowEntity
	IdxG3dHideEntity
	IdxG3dEntityX
	IdxG3dEntityY
	IdxG3dEntityZ
	IdxG3dEntityPitch
	IdxG3dEntityYaw
	IdxG3dEntityRoll
	IdxG3dEntityDistance
	IdxG3dEntityPickable
	IdxG3dEntityColor
	IdxG3dEntityPBR
	IdxG3dEntityEmissive
	IdxG3dEntityAlpha
	IdxG3dEntityWireframe
	IdxG3dEntityFlat
	IdxG3dEntityShadow
	IdxG3dEntityTexture
	IdxG3dLoadTexture
	IdxG3dCreateTexture
	IdxG3dTextureRepeat
	IdxG3dFreeTexture
	IdxG3dCreateLight
	IdxG3dLightColor
	IdxG3dLightRange
	IdxG3dLightCone
	IdxG3dLightShadow
	IdxG3dCreateEmitter
	IdxG3dEmitterRate
	IdxG3dEmitterMotion
	IdxG3dEmitterLook
	IdxG3dEmitBurst
	IdxG3dCreatePoints
	IdxG3dAddPoint
	IdxG3dAnimate
	IdxG3dAnimationCount
)

// Registry indexes of the P6 physics and positional sound imports (P6 Part 0
// sections 5.2 and 5.3), in row order.
const (
	IdxPhysGravity = 176 + iota
	IdxPhysAddBody
	IdxPhysRemoveBody
	IdxPhysBodyMaterial
	IdxPhysBodyDamping
	IdxPhysApplyImpulse
	IdxPhysSetVelocity
	IdxPhysVelocityX
	IdxPhysVelocityY
	IdxPhysVelocityZ
	IdxPhysBodySleeping
	IdxPhysStep
	IdxPhysCollisionCount
	IdxPhysCollisionA
	IdxPhysCollisionB
	IdxPhysCollisionSpeed
	IdxSndEmitSound
	IdxSndSoundListener
	IdxSndLoopSound
	IdxSndSoundLevel
	IdxSndMicLevel
	IdxGfxSIMDActive
	IdxGuiAdd
	IdxGuiSet
	IdxGuiGet
	IdxGuiEvent
	IdxJsonValid
	IdxJsonError
	IdxJsonType
	IdxJsonHas
	IdxJsonGet
	IdxJsonValue
	IdxJsonCount
	IdxJsonKey
	IdxJsonSet
	IdxJsonRemove
	IdxJsonQuote
	IdxJsonPretty
	IdxJsonCompact
	IdxXmlValid
	IdxXmlError
	IdxXmlName
	IdxXmlText
	IdxXmlAttr
	IdxXmlCount
	IdxXmlChild
	IdxXmlGet
	IdxXmlSetText
	IdxXmlSetAttr
	IdxXmlEscape
	IdxUrlEncode
	IdxUrlDecode
	IdxHttpGet
	IdxHttpPost
	IdxHttpRequest
	IdxHttpStatus
	IdxHttpBody
	IdxHttpHeader
	IdxSocketOpen
	IdxSocketSend
	IdxSocketAvailable
	IdxSocketReceive
	IdxNetState
	IdxNetError
	IdxNetClose
	IdxGfxFrameWidth
	IdxGfxFrameHeight
	IdxGfxFrameCount
	IdxGfxDrawSpriteQuad
	IdxSynthPatch
	IdxSynthEnvelope
	IdxSynthFilter
	IdxSynthEffect
	IdxSynthNote
	IdxSynthStop
	IdxMidiMessage
	IdxLoadMidi
	IdxLoadMod
	IdxModRow
	IdxModOrder
	IdxLoadBfxr
	IdxBfxr
	IdxSoundPlaying
	IdxSoundPosition
	IdxSoundDuration
	IdxSpeak
	IdxSpeaking
	IdxStopSpeech
	IdxSpeechVoice
)

// FirstPar is the registry index of the first wb_par row; the thread rows follow the service rows.
const FirstPar = 307

// Registry indexes of the wb_par rows (threads, channels and Parallel For).
const (
	IdxParCores = FirstPar + iota
	IdxParSpawn
	IdxParPost
	IdxParRecv
	IdxParFrom
	IdxParWait
	IdxParKill
	IdxParStat
)

// parImports are the eight wb_par rows appended after the service rows. Messages are opaque String blobs.
var parImports = []Import{
	{Module: "wb_par", Name: "cores", Results: []ValType{VI32}, JSFile: "par.js", Phase: 7, Doc: "Returns the number of cores threads may use."},
	{Module: "wb_par", Name: "spawn", Results: []ValType{VI32}, JSFile: "par.js", Phase: 7, Doc: "Starts a worker instance and returns its id, or 0 when none is possible."},
	{Module: "wb_par", Name: "post", Params: []ValType{VI32, VStr}, JSFile: "par.js", Phase: 7, Doc: "Posts a message blob to an instance; 0 from a worker is the main program."},
	{Module: "wb_par", Name: "recv", Results: []ValType{VStr}, JSFile: "par.js", Phase: 7, Doc: "Returns the next message for the calling instance, or an empty string."},
	{Module: "wb_par", Name: "from", Results: []ValType{VI32}, JSFile: "par.js", Phase: 7, Doc: "Returns the sender of the last received message; 0 is the main program."},
	{Module: "wb_par", Name: "wait", Params: []ValType{VI32, VI32}, Suspends: true, JSFile: "par.js", Phase: 7, Doc: "With block 1 returns when the caller has a message; with 0 yields one turn. The second argument is the statement error 81 is reported at."},
	{Module: "wb_par", Name: "kill", Params: []ValType{VI32}, JSFile: "par.js", Phase: 7, Doc: "Terminates a worker and drops its messages."},
	{Module: "wb_par", Name: "stat", Params: []ValType{VI32, VI32}, JSFile: "par.js", Phase: 7, Doc: "Reports the running and the total thread count to the host."},
}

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
