package host

// FirstAI is the registry index of the first AI row; the AI rows follow the media rows.
const FirstAI = 336

// Registry indexes of the AI rows: readiness, text jobs, job control, then the speech and vision jobs.
const (
	IdxAiReadyWait = FirstAI + iota
	IdxAiReady
	IdxAiProgress
	IdxAiContext
	IdxAiComplete
	IdxAiEmbed
	IdxAiWait
	IdxAiState
	IdxAiResult
	IdxAiError
	IdxAiCancel
	IdxAiFree
	IdxAiTranscribe
	IdxAiDescribe
	IdxAiLlm
)

// aiImports follow the media rows. Blobs are opaque String values.
var aiImports = []Import{
	{Module: "wb_ai", Name: "ready_wait", Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", JSFile: "ai.js", Phase: 7, Doc: "Waits until every model the program needs is loaded (-1) or one failed (0)."},
	{Module: "wb_ai", Name: "ready", Results: []ValType{VI32}, JSFile: "ai.js", Phase: 7, Doc: "Returns -1 when every needed model is loaded, else 0."},
	{Module: "wb_ai", Name: "progress", Results: []ValType{VF64}, JSFile: "ai.js", Phase: 7, Doc: "Returns 0..1 over the bytes of all needed models; 1 when none is needed."},
	{Module: "wb_ai", Name: "context", Params: []ValType{VStr}, Results: []ValType{VI32}, ErrCode: true, JSFile: "ai.js", Phase: 7, Doc: "Sets the system text for later complete jobs; \"\" = none; 5 above 4000 UTF-16 units."},
	{Module: "wb_ai", Name: "complete", Params: []ValType{VStr, VStr, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "ai.js", Phase: 7, Doc: "Starts a text job with a tools JSON and returns its id; error 7 when 64 jobs are live."},
	{Module: "wb_ai", Name: "embed", Params: []ValType{VStr, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "ai.js", Phase: 7, Doc: "Starts an embedding job and returns its id; error 7 when 64 jobs are live."},
	{Module: "wb_ai", Name: "wait", Params: []ValType{VI32, VI32}, Suspends: true, JSFile: "ai.js", Phase: 7, Doc: "With block 1 returns when the job is finished; with 0 yields one turn."},
	{Module: "wb_ai", Name: "state", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "ai.js", Phase: 7, Doc: "Returns the job state: -1 unknown, 0 queued, 1 running, 2 done, 3 failed, 4 unavailable, 5 cancelled."},
	{Module: "wb_ai", Name: "result", Params: []ValType{VI32}, Results: []ValType{VStr}, JSFile: "ai.js", Phase: 7, Doc: "Returns a done job's JSON text, or for an embed job a Single() blob; \"\" otherwise."},
	{Module: "wb_ai", Name: "error", Params: []ValType{VI32}, Results: []ValType{VStr}, JSFile: "ai.js", Phase: 7, Doc: "Returns the reason of a failed or unavailable job, or \"\"."},
	{Module: "wb_ai", Name: "cancel", Params: []ValType{VI32}, JSFile: "ai.js", Phase: 7, Doc: "Cancels a queued or running job; a finished job is unchanged."},
	{Module: "wb_ai", Name: "free", Params: []ValType{VI32}, JSFile: "ai.js", Phase: 7, Doc: "Drops a job id; later calls with it see state -1."},
	{Module: "wb_ai", Name: "transcribe", Params: []ValType{VI32, VStr, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "ai.js", Phase: 7, Doc: "Starts a speech job on a sound with 16 kHz PCM and an options JSON; returns its id. 5 for a sound without PCM, above 120 s, or bad options; 7 when 64 jobs are live."},
	{Module: "wb_ai", Name: "describe", Params: []ValType{VI32, VStr, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "ai.js", Phase: 7, Doc: "Starts a vision job on an image and an options JSON; returns its id. 5 for an invalid image or bad options; 7 when 64 jobs are live."},
	{Module: "wb_ai", Name: "llm", Params: []ValType{VStr, VStr, VStr, VI32, VF64}, Results: []ValType{VStr}, JSFile: "ai.js", Phase: 7, Doc: "Controls one browser GGUF session: operation, source or prompt, system, token limit, temperature. Returns status or generated text."},
}
