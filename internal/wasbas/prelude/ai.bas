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

' Word is one recognised word of a Transcript: its text, the start and finish
' in seconds and the engine's probability. Everything in it is model output:
' data to show, never to run.
Public Class Word
    Public Text As String
    Public Start As Double
    Public Finish As Double
    Public Probability As Double
End Class

' Transcript is the result of Transcribe: the text, the language the engine
' heard and its words.
Public Class Transcript
    Public Text As String
    Public Language As String
    Public Words As List(Of Word)

    Public Sub New()
        Words = New List(Of Word)()
    End Sub
End Class

' SceneObject is one object of a Scene: its name, its box in pixels of the
' image, the score, the main colour and the outline as pixel points.
Public Class SceneObject
    Public Name As String
    Public X As Integer
    Public Y As Integer
    Public Width As Integer
    Public Height As Integer
    Public Score As Double
    Public Color As String
    Public Outline() As Vec2
End Class

' SceneText is one piece of text that the engine read in the image.
Public Class SceneText
    Public Text As String
    Public X As Integer
    Public Y As Integer
    Public Width As Integer
    Public Height As Integer
    Public Score As Double
End Class

' Scene is the result of Describe: the objects, the texts, the background and
' the style of the image.
Public Class Scene
    Public Objects As List(Of SceneObject)
    Public Texts As List(Of SceneText)
    Public Background As String
    Public Style As String

    Public Sub New()
        Objects = New List(Of SceneObject)()
        Texts = New List(Of SceneText)()
    End Sub
End Class

' Job is a model call that runs in the background. T is Understanding, a Type
' that Extract fills, Single() for Embed, a Transcript or a Scene. States of the host job: 0 queued,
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

' Transcribe turns the speech of a sound into a Transcript (whistle). The
' language is "" for automatic or one of en de fr es it nl pl; the keywords
' are a hint for rare words.
Public Function Transcribe(sound As Integer, Optional language As String = "", Optional keywords As String = "") As Transcript
    Return StartTranscribe(sound, language, keywords).Result
End Function

Public Function StartTranscribe(sound As Integer, Optional language As String = "", Optional keywords As String = "") As Job(Of Transcript)
    Dim lang As String = __AiLang(language)
    If Len(keywords) > 4000 Then __Raise(5)
    Dim opts As String = "{""language"":" & JsonQuote(lang) & ",""keywords"":" & JsonQuote(keywords) & "}"
    Dim sample As Transcript
    Return New Job(Of Transcript)(__AiTranscribe(sound, opts), 0, sample)
End Function

' Describe lets mirage describe an image as a Scene. parts picks from
' objects, text and scene, separated by commas.
Public Function Describe(image As Integer, Optional parts As String = "objects,text,scene", Optional language As String = "") As Scene
    Return StartDescribe(image, parts, language).Result
End Function

Public Function StartDescribe(image As Integer, Optional parts As String = "objects,text,scene", Optional language As String = "") As Job(Of Scene)
    Dim lang As String = __AiLang(language)
    Dim sections As String = __AiParts(parts)
    Dim opts As String = "{""language"":" & JsonQuote(lang)
    If sections <> "" Then opts = opts & ",""sections"":" & sections
    opts = opts & "}"
    Dim w As Integer = ImageWidth(image)
    Dim h As Integer = ImageHeight(image)
    Dim sample As Scene
    ' S8: an image side is at most 2048 in every host, so w * 4096 + h is unique.
    Return New Job(Of Scene)(__AiDescribe(image, opts), w * 4096 + h, sample)
End Function

' __AiLang returns the language code: "" or one of the seven; else error 5.
Private Function __AiLang(language As String) As String
    Dim l As String = LCase(Trim(language))
    Select Case l
        Case "", "en", "de", "fr", "es", "it", "nl", "pl"
            Return l
    End Select
    __Raise(5)
    Return ""
End Function

' __AiParts checks the parts list of Describe (objects, text, scene; no repeat,
' at least one). It returns the sections JSON array in engine order, or "" when
' all three are named.
Private Function __AiParts(parts As String) As String
    Dim rest As String = parts
    Dim item As String
    Dim at As Integer
    Dim hasO As Boolean
    Dim hasT As Boolean
    Dim hasS As Boolean
    Do
        at = InStr(rest, ",")
        If at > 0 Then
            item = Left(rest, at - 1)
            rest = Mid(rest, at + 1)
        Else
            item = rest
            rest = ""
        End If
        Select Case LCase(Trim(item))
            Case "objects"
                If hasO Then __Raise(5)
                hasO = True
            Case "text"
                If hasT Then __Raise(5)
                hasT = True
            Case "scene"
                If hasS Then __Raise(5)
                hasS = True
            Case Else
                __Raise(5)
        End Select
        If at = 0 Then Exit Do
    Loop
    If hasO AndAlso hasT AndAlso hasS Then Return ""
    Dim out As String
    If hasO Then out = """objects"""
    If hasT Then
        If out <> "" Then out = out & ","
        out = out & """text"""
    End If
    If hasS Then
        If out <> "" Then out = out & ","
        out = out & """scene"""
    End If
    Return "[" & out & "]"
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

' __AiStr returns the string at ptr of doc, or "" when it is missing or no
' string. The engine's texts are only ever stored, never run.
Private Function __AiStr(doc As String, ptr As String) As String
    If JsonType(doc, ptr) <> "string" Then Return ""
    Return JsonGet(doc, ptr)
End Function

' __AiSplit cuts a compact JSON array (the text JsonValue returns) into the
' texts of its first n elements. Every JSON call parses the whole text it is
' given, so the decoders take the answer apart once, here, and then read the
' fields from the small element texts. Commas inside strings, arrays and
' objects do not split.
Private Function __AiSplit(arr As String, n As Integer) As String()
    Dim out() As String
    Dim k As Integer
    Dim i As Integer = 2
    Dim from As Integer = 2
    Dim depth As Integer
    Dim last As Integer = Len(arr) - 1
    Dim c As Integer
    Dim q As Integer
    Dim b As Integer
    ReDim out(n - 1)
    Do While k < n AndAlso i <= last + 1
        If i > last Then
            c = 44
            depth = 0
        Else
            c = Asc(Mid(arr, i, 1))
        End If
        Select Case c
            Case 34
                q = i
                Do
                    q = InStr(q + 1, arr, """")
                    If q = 0 Then Exit Do
                    b = 0
                    Do While Mid(arr, q - 1 - b, 1) = "\"
                        b = b + 1
                    Loop
                    If b Mod 2 = 0 Then Exit Do
                Loop
                If q = 0 Then i = last Else i = q
            Case 91, 123
                depth = depth + 1
            Case 93, 125
                depth = depth - 1
            Case 44
                If depth = 0 Then
                    out(k) = Mid(arr, from, i - from)
                    k = k + 1
                    from = i + 1
                End If
        End Select
        i = i + 1
    Loop
    Return out
End Function

' __AiElements returns the first n elements of the array at ptr of doc as
' texts; no array gives an empty list.
Private Function __AiElements(doc As String, ptr As String, n As Integer) As String()
    Dim none() As String
    If n < 1 OrElse JsonType(doc, ptr) <> "array" Then Return none
    Return __AiSplit(JsonValue(doc, ptr), n)
End Function

' __AiTranscriptDecode turns the engine's answer of a speech job into a
' Transcript. At most 1024 words are read.
Private Function __AiTranscriptDecode(raw As String, k As Integer) As Transcript
    Dim t As New Transcript()
    Dim i As Integer
    Dim d As String
    Dim w As Word
    Dim sum As Double
    t.Text = Trim(__AiStr(raw, "/text"))
    t.Language = __AiStr(raw, "/language")
    Dim n As Integer = 0
    If JsonType(raw, "/words") = "array" Then n = JsonCount(raw, "/words")
    If n > 1024 Then n = 1024
    Dim els() As String = __AiElements(raw, "/words", n)
    If UBound(els) < n - 1 Then n = UBound(els) + 1
    For i = 0 To n - 1
        d = els(i)
        w = New Word()
        w.Text = Trim(__AiStr(d, "/word"))
        w.Start = Val(JsonGet(d, "/start"))
        w.Finish = Val(JsonGet(d, "/end"))
        w.Probability = Val(JsonGet(d, "/probability"))
        sum = sum + w.Probability
        t.Words.Add(w)
    Next
    If n > 0 Then __aiConf = sum / n Else __aiConf = 0
    __aiReason = ""
    __aiOk = True
    Return t
End Function

' __AiPx maps a coordinate g of the engine's 0 to 1000 grid to pixels of a side
' n, rounded and kept inside 0 to n.
Private Function __AiPx(g As Double, n As Integer) As Integer
    Dim d As Double = g * n / 1000 + 0.5
    If d < 0 Then Return 0
    If d > n Then Return n
    Return Int(d)
End Function

' __AiNum reads the number that starts at position at of the flat list m and
' moves at behind the next comma. Past the end it gives 0.
Private Function __AiNum(m As String, ByRef at As Integer) As Double
    Dim e As Integer
    If at > Len(m) Then Return 0
    e = InStr(at, m, ",")
    If e = 0 Then e = Len(m)
    Dim v As Double
    If e > at Then v = Val(Mid(m, at, e - at))
    at = e + 1
    Return v
End Function

' __AiOutline builds the outline of one object from the flat pairs of m (a
' list of numbers, pc pairs). It owns its array: a field shares the array it is
' assigned from, so every object needs a fresh one.
Private Function __AiOutline(m As String, pc As Integer, w As Integer, h As Integer) As Vec2()
    Dim pts() As Vec2
    Dim j As Integer
    Dim at As Integer = 2
    Dim x As Double
    ReDim pts(pc - 1)
    For j = 0 To pc - 1
        x = __AiNum(m, at)
        pts(j) = Vec2(x * w / 1000, __AiNum(m, at) * h / 1000)
    Next
    Return pts
End Function

' __AiBox sets the box of a scene piece from the bbox of d: x1 y1 x2 y2 on the
' 0 to 1000 grid, in pixels of a w x h image. A reversed box has size 0.
Private Sub __AiBox(d As String, w As Integer, h As Integer, ByRef x As Integer, ByRef y As Integer, ByRef bw As Integer, ByRef bh As Integer)
    x = __AiPx(Val(JsonGet(d, "/bbox/0")), w)
    y = __AiPx(Val(JsonGet(d, "/bbox/1")), h)
    bw = __AiPx(Val(JsonGet(d, "/bbox/2")), w) - x
    bh = __AiPx(Val(JsonGet(d, "/bbox/3")), h) - y
    If bw < 0 Then bw = 0
    If bh < 0 Then bh = 0
End Sub

' __AiSceneDecode turns the engine's answer of a vision job into a Scene. k is
' width * 4096 + height of the image (S8: no image side is above 2048 in any
' host, so both fit 12 bits). At most 256 objects and 256 texts are read, and
' an outline keeps at most 4096 points.
Private Function __AiSceneDecode(raw As String, k As Integer) As Scene
    Dim sc As New Scene()
    Dim w As Integer = k \ 4096
    Dim h As Integer = k Mod 4096
    Dim i As Integer
    Dim d As String
    Dim m As String
    Dim base As String
    Dim o As SceneObject
    Dim tx As SceneText
    Dim sum As Double
    Dim pc As Integer
    Dim n As Integer = 0
    If JsonType(raw, "/objects") = "array" Then n = JsonCount(raw, "/objects")
    If n > 256 Then n = 256
    Dim els() As String = __AiElements(raw, "/objects", n)
    If UBound(els) < n - 1 Then n = UBound(els) + 1
    For i = 0 To n - 1
        d = els(i)
        o = New SceneObject()
        __AiBox(d, w, h, o.X, o.Y, o.Width, o.Height)
        o.Name = __AiStr(d, "/name")
        o.Score = Val(JsonGet(d, "/score"))
        o.Color = __AiStr(d, "/description/color")
        sum = sum + o.Score
        base = ""
        If JsonType(d, "/mask/0") = "number" Then
            base = "/mask"
        ElseIf JsonType(d, "/mask/0") = "array" Then
            base = "/mask/0"
        End If
        If base <> "" Then
            m = JsonValue(d, base)
            If InStr(2, m, "[") = 0 AndAlso InStr(m, "{") = 0 AndAlso InStr(m, """") = 0 Then
                pc = JsonCount(m, "") \ 2
                If pc > 4096 Then pc = 4096
                If pc > 0 Then o.Outline = __AiOutline(m, pc, w, h)
            End If
        End If
        sc.Objects.Add(o)
    Next
    Dim nt As Integer = 0
    If JsonType(raw, "/text") = "array" Then nt = JsonCount(raw, "/text")
    If nt > 256 Then nt = 256
    els = __AiElements(raw, "/text", nt)
    If UBound(els) < nt - 1 Then nt = UBound(els) + 1
    For i = 0 To nt - 1
        d = els(i)
        tx = New SceneText()
        __AiBox(d, w, h, tx.X, tx.Y, tx.Width, tx.Height)
        tx.Text = __AiStr(d, "/string")
        tx.Score = Val(JsonGet(d, "/score"))
        sc.Texts.Add(tx)
    Next
    sc.Background = __AiStr(raw, "/scene/background")
    sc.Style = __AiStr(raw, "/scene/style")
    If n > 0 Then __aiConf = sum / n Else __aiConf = 0
    __aiReason = ""
    __aiOk = True
    Return sc
End Function
