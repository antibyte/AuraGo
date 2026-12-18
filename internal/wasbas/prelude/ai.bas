' ai.bas: Understand, Extract, Embed, Similarity, Job(Of T) and the readiness
' state of the AI models (AI plan 2, contracts K5 and K8). Host access goes
' only through the __Ai intrinsics. The Tool Subs of the program are reached
' through __AiTools(k) (the tools JSON of set k, set 0 = every Tool Sub) and
' __AiRun(tool, values), which converts the JSON values and calls the Sub.
' Every call of the engine is checked here, in BASIC, against the tools JSON
' before __AiRun is called, so no Tool Sub runs on a call that fails a check.

Dim __aiConf As Double
Dim __aiReason As String
Dim __aiOk As Boolean

' ToolCall is one Tool Sub call that Understand ran. Arguments reads like
' item = "lantern", sorted by name.
Public Class ToolCall
    Public Name As String
    Public Arguments As String
End Class

' Understanding is the result of Understand: the calls that ran, the count of
' withheld and refused calls, the engine's confidence and the reason.
Public Class Understanding
    Public Calls As List(Of ToolCall)
    Public Rejected As Integer
    Public Confidence As Double
    Public Reason As String

    Public Sub New()
        Calls = New List(Of ToolCall)()
    End Sub
End Class

' Job is a model call that runs in the background. T is Understanding, a Type
' that Extract fills, or Single() for Embed. States of the host job: 0 queued,
' 1 running, 2 done, 3 failed, 4 unavailable, 5 cancelled, -1 unknown.
Public Class Job(Of T)
    Private __id As Integer
    Private __k As Integer
    Private __fail As Integer
    Private __sample As T
    Private __val As T
    Private __has As Boolean
    Private __ok As Boolean

    Public Sub New()
    End Sub

    Public Sub New(id As Integer, k As Integer, sample As T)
        __id = id
        __k = k
        __sample = sample
    End Sub

    ' Done is True when the job finished, failed or was cancelled. While it is
    ' pending, a call yields one turn.
    Public ReadOnly Property Done As Boolean
        Get
            If __has Then Return True
            Dim st As Integer = __AiState(__id)
            If st = 0 OrElse st = 1 Then
                __AiWait(__id, 0)
                st = __AiState(__id)
            End If
            Return st <> 0 AndAlso st <> 1
        End Get
    End Property

    ' Wait waits until Done. It never raises.
    Public Sub Wait()
        If Not __has Then __AiWait(__id, 1)
    End Sub

    ' Result waits and returns the value; a failed job raises 92, 93 or 94 on
    ' every read.
    Public ReadOnly Property Result As T
        Get
            __Finish()
            If __fail <> 0 Then __Raise(__fail)
            Return __val
        End Get
    End Property

    ' Success is False unless the job is done; it is True for a record, a
    ' text, an executed call or a vector.
    Public ReadOnly Property Success As Boolean
        Get
            If Not Done Then Return False
            __Finish()
            Return __ok
        End Get
    End Property

    Public Sub Cancel()
        If Not __has Then __AiCancel(__id)
    End Sub

    ' __Finish decodes the answer once and frees the host job.
    Private Sub __Finish()
        If __has Then Exit Sub
        __AiWait(__id, 1)
        Dim st As Integer = __AiState(__id)
        If st = 2 Then
            __aiOk = True
            __val = __AiResult(__sample, __id, __k)
            __ok = __aiOk
        Else
            Select Case st
                Case 3
                    __fail = 93
                Case 4
                    __fail = 92
                Case 5
                    __fail = 94
                Case Else
                    __fail = 5
            End Select
            __aiReason = __AiError(__id)
            __aiConf = 0
            __ok = False
        End If
        __has = True
        __AiFree(__id)
    End Sub
End Class

Public Function AiConfidence() As Double
    Return __aiConf
End Function

Public Function AiReason() As String
    Return __aiReason
End Function

' Understand lets needle3 pick Tool Subs for the text and runs them. Sema turns
' a call with Tool Sub names into __AiUnderstand with the number k of that set.
Public Function Understand(text As String) As Understanding
    Return __AiUnderstand(text, 0)
End Function

Public Function StartUnderstand(text As String) As Job(Of Understanding)
    Return __AiStartUnderstand(text, 0)
End Function

Private Function __AiUnderstand(text As String, k As Integer) As Understanding
    Dim j As Job(Of Understanding) = __AiStartUnderstand(text, k)
    Return j.Result
End Function

Private Function __AiStartUnderstand(text As String, k As Integer) As Job(Of Understanding)
    __AiCheckText(text)
    Dim sample As Understanding
    Return New Job(Of Understanding)(__AiComplete(text, __AiTools(k)), k, sample)
End Function

' Extract fills the fields of target that the text names; it returns True when
' a record came back.
Public Function Extract(Of T)(text As String, ByRef target As T) As Boolean
    Dim j As Job(Of T) = StartExtract(text, target)
    target = j.Result
    Return j.Success
End Function

Public Function StartExtract(Of T)(text As String, sample As T) As Job(Of T)
    __AiCheckText(text)
    Return New Job(Of T)(__AiComplete(text, __AiSchema(sample)), -1, sample)
End Function

Public Function Embed(text As String) As Single()
    Dim j As Job(Of Single()) = StartEmbed(text)
    Return j.Result
End Function

Public Function StartEmbed(text As String) As Job(Of Single())
    __AiCheckText(text)
    Dim sample() As Single
    Return New Job(Of Single())(__AiEmbed(text), -1, sample)
End Function

' Similarity is the cosine of two vectors of equal length; a zero vector gives 0.
Public Function Similarity(a() As Single, b() As Single) As Double
    If UBound(a) < 0 OrElse UBound(a) <> UBound(b) Then __Raise(5)
    Dim i As Integer
    Dim x As Double
    Dim y As Double
    Dim dot As Double
    Dim na As Double
    Dim nb As Double
    For i = 0 To UBound(a)
        x = a(i)
        y = b(i)
        dot = dot + x * y
        na = na + x * x
        nb = nb + y * y
    Next
    If na = 0 OrElse nb = 0 Then Return 0
    Return dot / (Sqr(na) * Sqr(nb))
End Function

' __AiCheckText raises error 5 for an empty text or one over 4000 units.
Private Sub __AiCheckText(text As String)
    If Len(text) < 1 OrElse Len(text) > 4000 Then __Raise(5)
End Sub

' __AiEsc escapes a key for a JSON Pointer.
Private Function __AiEsc(s As String) As String
    Return Replace(Replace(s, "~", "~0"), "/", "~1")
End Function

' __AiArg checks the value at ptr of doc against the property prop of the tools
' JSON. It returns "" when the value fits, else "type", "whole", "choice" or
' "range". out gets the value as JSON text for __AiRun (enums as the index) and
' shown the readable form.
Private Function __AiArg(tools As String, prop As String, doc As String, ptr As String, ByRef out As String, ByRef shown As String) As String
    Dim kind As String = JsonGet(tools, prop & "/type")
    Dim ty As String = JsonType(doc, ptr)
    Dim i As Integer
    Dim v As Double
    Select Case kind
        Case "boolean"
            If ty <> "boolean" Then Return "type"
            If JsonGet(doc, ptr) = "true" Then
                out = "true"
                shown = "True"
            Else
                out = "false"
                shown = "False"
            End If
        Case "string"
            If ty <> "string" Then Return "type"
            If JsonHas(tools, prop & "/enum") = 0 Then
                out = JsonQuote(JsonGet(doc, ptr))
                shown = out
            Else
                Dim want As String = LCase(JsonGet(doc, ptr))
                For i = 0 To JsonCount(tools, prop & "/enum") - 1
                    If LCase(JsonGet(tools, prop & "/enum/" & i)) = want Then
                        out = Str(i)
                        shown = JsonGet(tools, prop & "/enum/" & i)
                        Return ""
                    End If
                Next
                Return "choice"
            End If
        Case Else
            If ty <> "number" Then Return "type"
            out = JsonGet(doc, ptr)
            shown = out
            v = Val(out)
            If kind = "integer" AndAlso v <> Int(v) Then Return "whole"
            If JsonHas(tools, prop & "/minimum") <> 0 Then
                If v < Val(JsonGet(tools, prop & "/minimum")) Then Return "range"
            End If
            If JsonHas(tools, prop & "/maximum") <> 0 Then
                If v > Val(JsonGet(tools, prop & "/maximum")) Then Return "range"
            End If
    End Select
    Return ""
End Function

' __AiClean shortens a name or key that the model supplied to 40 units and turns
' control characters into spaces, so a refusal text stays short and plain.
Private Function __AiClean(s As String) As String
    Dim i As Integer
    Dim c As Integer
    Dim out As String
    If Len(s) > 40 Then s = Left(s, 40)
    If Len(s) > 0 Then
        c = Asc(Mid(s, Len(s), 1))
        If c >= 55296 AndAlso c <= 56319 Then s = Left(s, Len(s) - 1)
    End If
    For i = 1 To Len(s)
        c = Asc(Mid(s, i, 1))
        If c < 32 OrElse (c >= 127 AndAlso c <= 159) OrElse c = 8232 OrElse c = 8233 Then
            out = out & " "
        Else
            out = out & Mid(s, i, 1)
        End If
    Next
    Return out
End Function

' __AiCheck checks one function call of the engine against set k. It returns ""
' when the call is valid, else the refusal text. A valid call gives the global
' number of its tool, the values object for __AiRun and the readable arguments.
Private Function __AiCheck(k As Integer, fc As String, ByRef tool As Integer, ByRef values As String, ByRef shown As String) As String
    Dim tools As String = __AiTools(k)
    Dim all As String = __AiTools(0)
    Dim name As String = JsonGet(fc, "/name")
    Dim j As Integer
    Dim at As Integer = -1
    If JsonType(fc, "/name") <> "string" Then Return "unknown tool " & __AiClean(name)
    For j = 0 To JsonCount(tools, "") - 1
        If LCase(JsonGet(tools, "/" & j & "/name")) = LCase(name) Then
            at = j
            Exit For
        End If
    Next
    If at < 0 Then Return "unknown tool " & __AiClean(name)
    name = JsonGet(tools, "/" & at & "/name")
    tool = 0
    For j = 0 To JsonCount(all, "") - 1
        If JsonGet(all, "/" & j & "/name") = name Then tool = j + 1
    Next
    Dim props As String = "/" & at & "/parameters/properties"
    Dim hasArgs As Integer = JsonHas(fc, "/arguments")
    If hasArgs <> 0 AndAlso JsonType(fc, "/arguments") <> "object" Then Return name & ": wrong type for arguments"
    Dim n As Integer
    Dim key As String
    Dim prop As String
    Dim ptr As String
    Dim out As String
    Dim show As String
    Dim why As String
    values = "{"
    shown = ""
    If hasArgs <> 0 Then n = JsonCount(fc, "/arguments")
    For j = 0 To n - 1
        key = JsonKey(fc, "/arguments", j)
        prop = props & "/" & __AiEsc(key)
        If JsonHas(tools, prop) = 0 Then Return name & ": unknown argument " & __AiClean(key)
        ptr = "/arguments/" & __AiEsc(key)
        why = __AiArg(tools, prop, fc, ptr, out, show)
        If why = "type" Then Return name & ": wrong type for " & key
        If why = "whole" Then Return name & ": " & key & " is not a whole number"
        If why = "choice" Then Return name & ": " & key & " is no choice"
        If why = "range" Then Return name & ": " & key & " out of range"
        If j > 0 Then
            values = values & ","
            shown = shown & ", "
        End If
        values = values & JsonQuote(key) & ":" & out
        shown = shown & key & " = " & show
    Next
    values = values & "}"
    For j = 0 To JsonCount(tools, "/" & at & "/parameters/required") - 1
        key = JsonGet(tools, "/" & at & "/parameters/required/" & j)
        If hasArgs = 0 OrElse JsonHas(fc, "/arguments/" & __AiEsc(key)) = 0 Then Return name & ": " & key & " missing"
    Next
    Return ""
End Function

' __AiUnderstandDecode turns the engine's answer into an Understanding: every
' function call that passes __AiCheck runs, in model order.
Private Function __AiUnderstandDecode(raw As String, k As Integer) As Understanding
    Dim u As New Understanding()
    Dim i As Integer
    Dim tool As Integer
    Dim values As String
    Dim shown As String
    Dim why As String
    Dim refused As String
    Dim extra As String
    Dim fc As String
    Dim conf As Double
    Dim tc As ToolCall
    If JsonType(raw, "/confidence") = "number" Then conf = Val(JsonGet(raw, "/confidence"))
    u.Rejected = JsonCount(raw, "/suppressed_calls")
    Dim total As Integer = JsonCount(raw, "/function_calls")
    If total > 8 Then
        ' One answer runs at most 8 calls: the rest are not looked at, only counted as refused.
        u.Rejected = u.Rejected + total - 8
        extra = "too many calls in one answer"
        total = 8
    End If
    For i = 0 To total - 1
        fc = JsonValue(raw, "/function_calls/" & i)
        why = __AiCheck(k, fc, tool, values, shown)
        If why = "" AndAlso __AiRun(tool, values) <> 0 Then why = __AiClean(JsonGet(fc, "/name")) & ": value out of range"
        If why = "" Then
            tc = New ToolCall()
            tc.Name = JsonGet(__AiTools(0), "/" & (tool - 1) & "/name")
            tc.Arguments = shown
            u.Calls.Add(tc)
        Else
            u.Rejected = u.Rejected + 1
            If refused = "" Then refused = why
        End If
    Next
    If refused = "" Then refused = extra
    u.Confidence = conf
    If u.Calls.Count > 0 Then
        u.Reason = ""
    ElseIf refused <> "" Then
        u.Reason = "refused: " & refused
    ElseIf JsonCount(raw, "/suppressed_calls") > 0 Then
        u.Reason = "withheld"
    Else
        u.Reason = "no call"
    End If
    __aiConf = conf
    __aiReason = u.Reason
    __aiOk = u.Calls.Count > 0
    Return u
End Function

' __AiExtractArgs reads the engine's answer of an Extract call against the
' one-tool schema. It returns the values object for the record, or "" when no
' record came back; AiReason says why.
Private Function __AiExtractArgs(raw As String, schema As String) As String
    Dim base As String = "/function_calls/0"
    Dim i As Integer
    Dim names As String
    Dim p As String
    Dim at As Integer
    __aiConf = 0
    __aiOk = False
    If JsonType(raw, "/confidence") = "number" Then __aiConf = Val(JsonGet(raw, "/confidence"))
    If JsonCount(raw, "/function_calls") = 0 Then base = "/suppressed_calls/0"
    If JsonHas(raw, base) = 0 Then
        __aiReason = "no record"
        Return ""
    End If
    For i = 0 To JsonCount(raw, "/validation/ungrounded") - 1
        p = JsonGet(raw, "/validation/ungrounded/" & i)
        at = InStr(p, ".")
        Do While at > 0
            p = Mid(p, at + 1)
            at = InStr(p, ".")
        Loop
        If names <> "" Then names = names & ", "
        names = names & p
    Next
    If names <> "" Then
        __aiReason = "not grounded: " & names
        Return ""
    End If
    If JsonGet(raw, "/validation/negation") = "true" Then
        __aiReason = "negated request"
        Return ""
    End If
    Dim values As String = "{"
    Dim n As Integer
    Dim key As String
    Dim prop As String
    Dim out As String
    Dim show As String
    Dim first As Boolean = True
    If JsonType(raw, base & "/arguments") = "object" Then n = JsonCount(raw, base & "/arguments")
    For i = 0 To n - 1
        key = JsonKey(raw, base & "/arguments", i)
        prop = "/0/parameters/properties/" & __AiEsc(key)
        If JsonHas(schema, prop) <> 0 Then
            If __AiArg(schema, prop, raw, base & "/arguments/" & __AiEsc(key), out, show) = "" Then
                If Not first Then values = values & ","
                first = False
                values = values & JsonQuote(key) & ":" & out
            End If
        End If
    Next
    __aiReason = ""
    __aiOk = True
    Return values & "}"
End Function
