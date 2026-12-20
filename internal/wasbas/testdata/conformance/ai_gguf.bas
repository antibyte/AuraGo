' Headless runs have no browser. No prompt, picker or download may escape the host.
Print LlmReady() & " " & LlmBusy() & " " & LlmProgress()
Print LlmLoad("hf") & " " & LlmError()
Print LlmStartLoad("local") & " " & LlmError()
Print LlmStart("one", 8, 0, "short", True) & " " & LlmError()
Print "[" & LlmGenerate("two") & LlmBackend() & LlmText() & "]"
LlmCancel
LlmUnload
Print "[" & LlmError() & "]"
