' One private GGUF session per program. The browser owns the model and the worker.
Public Function LlmStartLoad(Optional source As String = "auto") As Boolean
    Return __AiLlm("load", source, "", 0, 0.0) = "1"
End Function

Public Function LlmReady() As Boolean
    Return __AiLlm("ready", "", "", 0, 0.0) = "1"
End Function

Public Function LlmBusy() As Boolean
    Return __AiLlm("busy", "", "", 0, 0.0) = "1"
End Function

Public Function LlmProgress() As Double
    Return Val(__AiLlm("progress", "", "", 0, 0.0))
End Function

Public Function LlmBackend() As String
    Return __AiLlm("backend", "", "", 0, 0.0)
End Function

Public Function LlmText() As String
    Return __AiLlm("text", "", "", 0, 0.0)
End Function

Public Function LlmError() As String
    Return __AiLlm("error", "", "", 0, 0.0)
End Function

Public Function LlmStart(prompt As String, Optional maxTokens As Integer = 128, Optional temperature As Double = 0.6, Optional instruction As String = "", Optional jsonMode As Boolean = False) As Boolean
    Dim action As String = "start"
    If jsonMode Then action = "json"
    Return __AiLlm(action, prompt, instruction, maxTokens, temperature) = "1"
End Function

Public Sub LlmCancel()
    Dim ignored As String = __AiLlm("cancel", "", "", 0, 0.0)
End Sub

Public Sub LlmUnload()
    Dim ignored As String = __AiLlm("unload", "", "", 0, 0.0)
End Sub

Public Function LlmLoad(Optional source As String = "auto") As Boolean
    If Not LlmStartLoad(source) Then Return False
    While LlmBusy()
        Sleep 16
    Wend
    Return LlmReady()
End Function

Public Function LlmGenerate(prompt As String, Optional maxTokens As Integer = 128, Optional temperature As Double = 0.6, Optional instruction As String = "", Optional jsonMode As Boolean = False) As String
    If Not LlmStart(prompt, maxTokens, temperature, instruction, jsonMode) Then Return ""
    While LlmBusy()
        Sleep 16
    Wend
    Return LlmText()
End Function
