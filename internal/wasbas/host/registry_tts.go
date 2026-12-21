package host

// FirstTTS is the registry index of the first speech output row; the rows follow the AI rows.
const FirstTTS = 351

// Registry indexes of the speech output rows (module wb_tts, the on-device narrator).
const (
	IdxTtsNarrate = FirstTTS + iota
	IdxTtsNarrating
	IdxTtsLevel
	IdxTtsStop
	IdxTtsSound
	IdxTtsReadyWait
	IdxTtsReady
	IdxTtsProgress
	IdxTtsVoices
	IdxTtsVoiceName
	IdxTtsVoiceLanguage
)

// ttsImports follow the AI rows. A text is 1 to 2000 UTF-16 units; a language is "" or one of en fr de es pt.
var ttsImports = []Import{
	{Module: "wb_tts", Name: "narrate", Params: []ValType{VStr, VStr, VStr}, Results: []ValType{VI32}, ErrCode: true, JSFile: "tts.js", Phase: 7, Doc: "Queues text with a voice and a language and returns at once; 5 for a bad text or language, 95 without the speech model, 96 for an unknown voice, 7 when 16 lines wait."},
	{Module: "wb_tts", Name: "narrating", Results: []ValType{VI32}, JSFile: "tts.js", Phase: 7, Doc: "Returns -1 while a line is queued or heard, else 0."},
	{Module: "wb_tts", Name: "level", Results: []ValType{VF64}, JSFile: "tts.js", Phase: 7, Doc: "Returns the level 0..1 of the narration heard now."},
	{Module: "wb_tts", Name: "stop", JSFile: "tts.js", Phase: 7, Doc: "Stops the narration now and clears the queue."},
	{Module: "wb_tts", Name: "sound", Params: []ValType{VStr, VStr, VStr, VI32}, Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", Stmt: true, JSFile: "tts.js", Phase: 7, Doc: "Synthesizes text with a voice and a language into a new sound and returns its handle; 5 for a bad text or language or above 120 s, 95 without the speech model, 96 for an unknown voice."},
	{Module: "wb_tts", Name: "ready_wait", Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", JSFile: "tts.js", Phase: 7, Doc: "Waits until the speech model and its voices are loaded (-1) or not available (0)."},
	{Module: "wb_tts", Name: "ready", Results: []ValType{VI32}, JSFile: "tts.js", Phase: 7, Doc: "Returns -1 when the speech model and its voices are loaded, else 0."},
	{Module: "wb_tts", Name: "progress", Results: []ValType{VF64}, JSFile: "tts.js", Phase: 7, Doc: "Returns the load progress 0..1 of the speech model."},
	{Module: "wb_tts", Name: "voices", Results: []ValType{VI32}, JSFile: "tts.js", Phase: 7, Doc: "Returns the number of voices this run can use."},
	{Module: "wb_tts", Name: "voice_name", Params: []ValType{VI32}, Results: []ValType{VStr}, JSFile: "tts.js", Phase: 7, Doc: "Returns the name of the voice at a zero-based index, or \"\"."},
	{Module: "wb_tts", Name: "voice_language", Params: []ValType{VI32}, Results: []ValType{VStr}, JSFile: "tts.js", Phase: 7, Doc: "Returns the language code of the voice at a zero-based index, or \"\"."},
}
