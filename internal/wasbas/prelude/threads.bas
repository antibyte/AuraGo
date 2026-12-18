' threads.bas: Thread, ThreadError, WaitAll, WaitAny, CpuCount and UseCores of the
' prelude, and the scheduler behind them (threads design section 4.4).
' Host access goes only through the __Par intrinsics. There is no Try and no
' Throw in this file: failures reach main as F and X messages that the host
' makes, and __ParRaise turns them into a ThreadError (contract C9).
' Scheduler state lives in tables indexed by id, held by one __ParTab that the
' first use creates, so a program that merely names Thread gets no start-up
' code. The tables, the pool, __parSelf and __parCores are per instance and
' never part of a snapshot.
'
' Messages (units are UTF-16, __ParEncode gives i32 as 2 and i64 as 4 units):
'   T main to worker: self i32, id i32, kind i32, seed i64, args, snapshot
'   R worker to main: id i32, result
'   F host-made:      number i32, stmt i32, message str
'   X host-made:      the worker died; main treats it as number 7
' The tag is unit 0. Thread ids count from 1, thread state is 0 never started,
' 1 queued, 2 running, 3 done, 4 failed, 5 cancelled.

Dim __ps As __ParTab
Dim __parSelf As Integer
Dim __parCores As Integer
Dim __parQuiet As Integer

Public Class ThreadBase
    Private __id As Integer

    Sub New()
    End Sub

    ' Done is True when the thread finished, failed or was cancelled, and also
    ' for a handle that was never started. While it is pending, a call pumps
    ' the message queue and yields one turn when nothing arrived.
    ReadOnly Property Done As Boolean
        Get
            Return __ThrDone(__id)
        End Get
    End Property

    ' Wait waits until Done. It never raises.
    Sub Wait()
        __ThrWait(__id)
    End Sub

    ' Cancel stops the thread at once, unless main already processed its
    ' result or failure message.
    Sub Cancel()
        __ThrCancel(__id)
    End Sub

    Protected Function __Take() As String
        Return __ThrTake(__id)
    End Function

    Private Sub __Start(kind As Integer, payload As String)
        __id = __ThrStart(kind, payload)
    End Sub
End Class

Public Class Thread(Of R)
    Inherits ThreadBase

    ' Result waits for the thread and returns its value; a failure or a
    ' cancel is raised as a ThreadError at the reading statement.
    ReadOnly Property Result As R
        Get
            Dim sample As R
            Return __ParDecode(sample, __Take(), 3)
        End Get
    End Property
End Class

Public Class ThreadError
    Inherits RuntimeError
    Private __text As String

    Sub New(number As Integer, message As String)
        MyBase.New(number)
        __text = message
    End Sub

    Overrides ReadOnly Property Message As String
        Get
            If __text <> "" Then Return __text
            Return MyBase.Message
        End Get
    End Property
End Class

Public Sub WaitAll(ParamArray ts() As ThreadBase)
    Dim i As Integer
    For i = 0 To UBound(ts)
        If Not (ts(i) Is Nothing) Then ts(i).Wait()
    Next
End Sub

' WaitAny returns the 0-based index of the first finished thread, or -1 when
' there is none to wait for.
Public Function WaitAny(ParamArray ts() As ThreadBase) As Integer
    Dim i As Integer
    Dim live As Integer
    Dim got As Integer
    For i = 0 To UBound(ts)
        If Not (ts(i) Is Nothing) Then live += 1
    Next
    If live = 0 Then Return -1
    Do
        got = __ThrPumpN()
        __parQuiet = 1
        For i = 0 To UBound(ts)
            If Not (ts(i) Is Nothing) Then
                If ts(i).Done Then
                    __parQuiet = 0
                    Return i
                End If
            End If
        Next
        __parQuiet = 0
        If got = 0 Then __ParWait(1)
    Loop
End Function

Public Function CpuCount() As Integer
    Return Max(1, __ParCores())
End Function

' UseCores caps the workers a Parallel For uses; it clamps n to 1..CpuCount().
Public Sub UseCores(n As Integer)
    __parCores = Max(1, Min(n, CpuCount()))
End Sub

' __ThrUsable is the worker count a Parallel For may use.
Private Function __ThrUsable() As Integer
    If __parCores < 1 Then Return CpuCount()
    Return Min(__parCores, CpuCount())
End Function

' __ParTab holds the thread table (ids 1 to n) and the worker pool (64 slots).
Private Class __ParTab
    Public cap As Integer
    Public n As Integer
    Public qh As Integer
    Public queued As Integer
    Public live As Integer
    Public pcount As Integer
    Public st() As Integer
    Public kind() As Integer
    Public wk() As Integer
    Public seed() As Long
    Public body() As String
    Public num() As Integer
    Public stmt() As Integer
    Public text() As String
    Public pw() As Integer
    Public pt() As Integer

    Public Sub New()
        cap = 15
        qh = 1
        ReDim st(15)
        ReDim kind(15)
        ReDim wk(15)
        ReDim seed(15)
        ReDim body(15)
        ReDim num(15)
        ReDim stmt(15)
        ReDim text(15)
        ReDim pw(63)
        ReDim pt(63)
    End Sub

    ' Grow makes room for thread id.
    Public Sub Grow(id As Integer)
        Dim size As Integer = cap
        If id <= cap Then Exit Sub
        Do While size < id
            size = size * 2 + 1
        Loop
        ReDim Preserve st(size)
        ReDim Preserve kind(size)
        ReDim Preserve wk(size)
        ReDim Preserve seed(size)
        ReDim Preserve body(size)
        ReDim Preserve num(size)
        ReDim Preserve stmt(size)
        ReDim Preserve text(size)
        cap = size
    End Sub

    ' IdleSlot is a pool slot with a worker and no task, or -1.
    Public Function IdleSlot() As Integer
        Dim s As Integer
        For s = 0 To 63
            If pw(s) <> 0 AndAlso pt(s) = 0 Then Return s
        Next
        Return -1
    End Function

    ' FreeSlot is a pool slot without a worker, or -1.
    Public Function FreeSlot() As Integer
        Dim s As Integer
        For s = 0 To 63
            If pw(s) = 0 Then Return s
        Next
        Return -1
    End Function

    ' SlotOf is the pool slot of worker w, or -1.
    Public Function SlotOf(w As Integer) As Integer
        Dim s As Integer
        If w <= 0 Then Return -1
        For s = 0 To 63
            If pw(s) = w Then Return s
        Next
        Return -1
    End Function

    ' Forget kills the worker of slot s and empties the slot.
    Public Sub Forget(s As Integer)
        __ParKill(pw(s))
        pw(s) = 0
        pt(s) = 0
        pcount -= 1
    End Sub
End Class

Private Function __ThrTab() As __ParTab
    If __ps Is Nothing Then __ps = New __ParTab()
    Return __ps
End Function

' __ThrStat tells the host how many threads are pending and how many started.
Private Sub __ThrStat(t As __ParTab)
    __ParStat(t.queued + t.live, t.n)
End Sub

' __ThrStart registers a thread and hands it to a worker when one is free. It
' never pumps, so a Cancel right after a start is deterministic.
Private Function __ThrStart(kind As Integer, payload As String) As Integer
    Dim t As __ParTab = __ThrTab()
    Dim id As Integer = t.n + 1
    t.Grow(id)
    t.n = id
    t.st(id) = 1
    t.kind(id) = kind
    t.body(id) = payload
    t.seed(id) = __ParFork(id)
    t.queued += 1
    __ThrSchedule(t)
    __ThrStat(t)
    Return id
End Function

' __ThrSchedule gives queued threads, oldest first, an idle worker or a new
' one while fewer than 64 are alive.
Private Sub __ThrSchedule(t As __ParTab)
    Dim s As Integer
    Dim w As Integer
    Dim id As Integer
    Do While t.queued > 0
        Do While t.qh <= t.n
            If t.st(t.qh) = 1 Then Exit Do
            t.qh += 1
        Loop
        If t.qh > t.n Then Exit Do
        id = t.qh
        s = t.IdleSlot()
        If s < 0 Then
            If t.pcount >= 64 Then Exit Do
            w = __ParSpawn()
            If w = 0 Then Exit Do
            s = t.FreeSlot()
            t.pw(s) = w
            t.pcount += 1
        End If
        w = t.pw(s)
        t.pt(s) = id
        t.wk(id) = w
        t.st(id) = 2
        t.queued -= 1
        t.live += 1
        __ParPost w, "T" & __ParEncode(w) & __ParEncode(id) & __ParEncode(t.kind(id)) & __ParEncode(t.seed(id)) & t.body(id)
        t.body(id) = ""
    Loop
End Sub

' __ThrPumpN drains the messages that arrived, routes them and schedules
' queued threads. It never waits and returns the number of messages.
Private Function __ThrPumpN() As Integer
    Dim got As Integer
    Dim m As String
    Dim w As Integer
    If __ps Is Nothing Then Return 0
    m = __ParRecv()
    Do While m <> ""
        w = __ParFrom()
        got += 1
        __ThrRoute(__ps, m, w)
        m = __ParRecv()
    Loop
    If __ps.queued > 0 Then __ThrSchedule(__ps)
    Return got
End Function

' __ThrRoute handles one message m that worker w sent to main.
Private Sub __ThrRoute(t As __ParTab, m As String, w As Integer)
    Dim tag As String = Left(m, 1)
    Dim s As Integer
    Dim id As Integer
    If tag = "R" Then
        id = __ParDecode(0, m, 1)
        s = t.SlotOf(w)
        If s >= 0 AndAlso id >= 1 AndAlso id <= t.n Then
            If t.pt(s) = id AndAlso t.st(id) = 2 Then
                t.st(id) = 3
                t.body(id) = m
                t.live -= 1
                t.pt(s) = 0
                __ThrStat(t)
            End If
        End If
    ElseIf tag = "F" Then
        __ThrFail(t, w, __ParDecode(0, m, 1), __ParDecode(0, m, 3), __ParDecode("", m, 5))
    ElseIf tag = "X" Then
        __ThrFail(t, w, 7, -1, "")
    End If
End Sub

' __ThrFail ends the task of worker w with an error and replaces the worker.
Private Sub __ThrFail(t As __ParTab, w As Integer, number As Integer, stmt As Integer, text As String)
    Dim s As Integer = t.SlotOf(w)
    Dim id As Integer
    If s < 0 Then Exit Sub
    id = t.pt(s)
    t.Forget(s)
    If id >= 1 AndAlso t.st(id) = 2 Then
        t.st(id) = 4
        t.num(id) = number
        t.stmt(id) = stmt
        t.text(id) = text
        t.live -= 1
    End If
    __ThrStat(t)
End Sub

' __ThrDone is Thread.Done: it pumps, and yields one turn when nothing is
' pending and the thread is still unfinished.
Private Function __ThrDone(id As Integer) As Boolean
    Dim t As __ParTab
    If id = 0 Then Return True
    t = __ThrTab()
    If t.st(id) >= 3 Then Return True
    If __parQuiet = 0 Then
        If __ThrPumpN() = 0 Then
            If t.st(id) < 3 Then __ParWait(0)
        End If
    End If
    Return t.st(id) >= 3
End Function

' __ThrWait is Thread.Wait: it pumps until the thread is finished.
Private Sub __ThrWait(id As Integer)
    Dim t As __ParTab
    If id = 0 Then Exit Sub
    t = __ThrTab()
    Do While t.st(id) < 3
        If __ThrPumpN() = 0 Then
            If t.st(id) < 3 Then __ParWait(1)
        End If
    Loop
End Sub

' __ThrCancel is Thread.Cancel: a queued thread leaves the queue, a running
' one loses its worker. A thread main already finished is not touched.
Private Sub __ThrCancel(id As Integer)
    Dim t As __ParTab
    Dim s As Integer
    If id = 0 Then Exit Sub
    t = __ThrTab()
    If t.st(id) = 1 Then
        t.st(id) = 5
        t.queued -= 1
        t.body(id) = ""
    ElseIf t.st(id) = 2 Then
        s = t.SlotOf(t.wk(id))
        If s >= 0 Then t.Forget(s)
        t.st(id) = 5
        t.live -= 1
    Else
        Exit Sub
    End If
    __ThrStat(t)
End Sub

' __ThrTake is ThreadBase.__Take: it waits, raises a failure or a cancel as a
' ThreadError and otherwise returns the R message.
Private Function __ThrTake(id As Integer) As String
    Dim t As __ParTab
    If id = 0 Then __ParRaise(5, -1, "")
    __ThrWait(id)
    t = __ThrTab()
    If t.st(id) = 5 Then __ParRaise(80, -1, "")
    If t.st(id) = 4 Then __ParRaise(t.num(id), t.stmt(id), t.text(id))
    Return t.body(id)
End Function

' __ParPump is the pump hook: it drains and routes the messages of main and
' never waits.
Private Sub __ParPump()
    Dim got As Integer = __ThrPumpN()
End Sub

' __ParWorkerLoop is what a worker instance runs: it takes one message at a
' time, learns its own id from it, and answers with the dispatcher's reply.
Private Sub __ParWorkerLoop()
    Dim m As String
    Dim r As String
    Do
        __ParWait(1)
        m = __ParRecv()
        If m <> "" Then
            __parSelf = __ParDecode(0, m, 1)
            r = __ParDispatch(m)
            If r <> "" Then __ParPost 0, r
        End If
    Loop
End Sub
