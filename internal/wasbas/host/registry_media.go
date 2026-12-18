package host

// FirstMedia is the registry index of the first media row; the media rows follow the wb_par rows.
const FirstMedia = 315

// Registry indexes of the media rows: pixels, polygons, sound samples, microphone and camera.
const (
	IdxGfxPolygon = FirstMedia + iota
	IdxGfxImagePixels
	IdxGfxSetImagePixels
	IdxGfxDrawImageRect
	IdxSndSoundSamples
	IdxMicRequest
	IdxMicState
	IdxMicOff
	IdxMicRecord
	IdxMicStart
	IdxMicStop
	IdxMicUtterance
	IdxMicSamples
	IdxCamRequest
	IdxCamState
	IdxCamOff
	IdxCamImage
	IdxCamFrame
	IdxCamSnapshot
	IdxCamWidth
	IdxCamHeight
)

// mediaImports are the 21 media rows appended after the wb_par rows. Blobs are opaque String values.
var mediaImports = []Import{
	{Module: "wb_gfx", Name: "polygon", Params: []ValType{VStr, VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 7, Doc: "Draws a polygon outline or fill from a point blob; error 5 when malformed or above 4096 points, fewer than 3 points draw nothing."},
	{Module: "wb_gfx", Name: "image_pixels", Params: []ValType{VI32, VI32}, Results: []ValType{VStr}, Stmt: true, JSFile: "gfx2d.js", Phase: 7, Doc: "Returns all pixels of an image as a blob; error 5 for a bad handle."},
	{Module: "wb_gfx", Name: "set_image_pixels", Params: []ValType{VI32, VStr}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 7, Doc: "Replaces all pixels of an image from a blob; error 5 for a bad handle, a malformed blob or bounds other than the image."},
	{Module: "wb_gfx", Name: "draw_image_rect", Params: []ValType{VI32, VF64, VF64, VF64, VF64}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 7, Doc: "Draws a whole image scaled into a rectangle and opens the screen; error 5 for a bad handle, a width or height of 0 or less draws nothing."},
	{Module: "wb_snd", Name: "sound_samples", Params: []ValType{VI32, VI32}, Results: []ValType{VStr}, Stmt: true, JSFile: "audio.js", Phase: 7, Doc: "Returns the 16 kHz samples of a sound as a blob; error 5 for a bad handle or a sound without samples."},
	{Module: "wb_mic", Name: "request", Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", JSFile: "mic.js", Phase: 7, Doc: "Asks for the microphone through the consent bar; -1 = on, 0 = not."},
	{Module: "wb_mic", Name: "state", Results: []ValType{VI32}, JSFile: "mic.js", Phase: 7, Doc: "Returns -1 while the microphone is on, else 0."},
	{Module: "wb_mic", Name: "off", JSFile: "mic.js", Phase: 7, Doc: "Turns the microphone off for this run."},
	{Module: "wb_mic", Name: "record", Params: []ValType{VF64, VI32}, Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", Stmt: true, JSFile: "mic.js", Phase: 7, Doc: "Records the next 0.1 to 30 seconds and returns the clip handle or 0; error 5 outside that range or when not finite."},
	{Module: "wb_mic", Name: "start", JSFile: "mic.js", Phase: 7, Doc: "Marks the start of a free recording."},
	{Module: "wb_mic", Name: "stop", Results: []ValType{VI32}, JSFile: "mic.js", Phase: 7, Doc: "Returns the clip handle from the start mark to now, or 0 without a mark."},
	{Module: "wb_mic", Name: "utterance", Results: []ValType{VI32}, JSFile: "mic.js", Phase: 7, Doc: "Returns the next finished utterance as a clip handle or 0; never waits."},
	{Module: "wb_mic", Name: "samples", Params: []ValType{VI32, VI32}, Results: []ValType{VStr}, Stmt: true, JSFile: "mic.js", Phase: 7, Doc: "Returns the latest microphone samples as a blob; error 5 when the count is outside 1..16000."},
	{Module: "wb_cam", Name: "request", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", Stmt: true, JSFile: "cam.js", Phase: 7, Doc: "Asks for the camera through the consent bar; -1 = on, 0 = not; error 5 for sizes outside 16..1280 by 16..960, 7 for the live image."},
	{Module: "wb_cam", Name: "state", Results: []ValType{VI32}, JSFile: "cam.js", Phase: 7, Doc: "Returns -1 while the camera is on, else 0."},
	{Module: "wb_cam", Name: "off", JSFile: "cam.js", Phase: 7, Doc: "Turns the camera off for this run."},
	{Module: "wb_cam", Name: "image", Params: []ValType{VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "cam.js", Phase: 7, Doc: "Returns the live camera image handle; error 7 when it cannot be created."},
	{Module: "wb_cam", Name: "frame", Results: []ValType{VI32}, JSFile: "cam.js", Phase: 7, Doc: "Returns the number of camera frames received so far."},
	{Module: "wb_cam", Name: "snapshot", Params: []ValType{VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "cam.js", Phase: 7, Doc: "Returns a new image with a copy of the current camera frame; error 7 at the image limit."},
	{Module: "wb_cam", Name: "width", Results: []ValType{VI32}, JSFile: "cam.js", Phase: 7, Doc: "Returns the width of the live camera image (640 before any frame)."},
	{Module: "wb_cam", Name: "height", Results: []ValType{VI32}, JSFile: "cam.js", Phase: 7, Doc: "Returns the height of the live camera image (480 before any frame)."},
}
