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
'   S worker to main: channel i32, value        (a Send)
'   Q worker to main: channel i32, mode i32     (mode 1 waits for a value, 0 polls)
'   V main to worker: channel i32, value        (also the shape of main's queue entries)
'   N main to worker: channel i32               (a poll found the channel empty)
'   C main to worker: self i32, loop i32, chunk i32, lo i64, hi i64, seed i64, captures, slices
'   D worker to main: loop i32, chunk i32, reductions, slices
' Main owns every channel queue. A worker's Send, Receive and Available are messages
' to main, so the order of values is the order of the sends (one sender per channel).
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

    Protected Sub __Drop()
        __ThrDrop(__id)
    End Sub

    Private Sub __Start(kind As Integer, payload As String)
        __id = __ThrStart(kind, payload)
    End Sub
End Class

Public Class Thread(Of R)
    Inherits ThreadBase

    ' Result waits for the thread and returns its value; a failure or a
    ' cancel is raised as a ThreadError at the reading statement.
    ' The first successful read decodes the reply and drops it; later reads
    ' return the stored value. A failure raises on every read.
    Private __val As R
    Private __has As Boolean

    ReadOnly Property Result As R
        Get
            If Not __has Then
                Dim sample As R
                __val = __ParDecode(sample, __Take(), 3)
                __has = True
                __Drop()
            End If
            Return __val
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

' Channel is a typed queue between threads and the main program. It holds only its
' id, so the class codec copies it to a thread as that id; the queues live in the
' tables of the instance that owns them (main).
Public Class Channel(Of T)
    Private __id As Integer

    Sub New()
        __id = __ChanNew()
    End Sub

    Sub Send(value As T)
        __ChanSend(__id, "V" & __ParEncode(__id) & __ParEncode(value))
    End Sub

    ' Receive waits for the next value; the program may deadlock (error 81).
    Function Receive() As T
        Dim sample As T
        Return __ParDecode(sample, __ChanTake(__id), 3)
    End Function

    ReadOnly Property Available As Boolean
        Get
            Return __ChanAvail(__id)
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
    Public chn As Integer
    Public cnext As Integer
    Public ch() As __ParChan
    Public pc() As Integer
    Public lw As __ParLoop
    Public act As Integer

    Public Sub New()
        cap = 15
        ReDim ch(7)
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
        ReDim pc(63)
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

    ' Chan is the queue of channel id; the first use creates it.
    Public Function Chan(id As Integer) As __ParChan
        Dim i As Integer
        For i = 0 To chn - 1
            If ch(i).id = id Then Return ch(i)
        Next
        If chn > UBound(ch) Then ReDim Preserve ch(chn * 2 + 1)
        ch(chn) = New __ParChan()
        ch(chn).id = id
        chn += 1
        Return ch(chn - 1)
    End Function

    ' Forget kills the worker of slot s and empties the slot.
    Public Sub Forget(s As Integer)
        Dim i As Integer
        For i = 0 To chn - 1
            ch(i).DropWaiter(pw(s))
        Next
        __ParKill(pw(s))
        pw(s) = 0
        pt(s) = 0
        pcount -= 1
    End Sub
End Class

' __ParLoop is the state of one Parallel For, held by its site: the chunks, their
' replies and failures. mode 1 sends the chunks to loop workers (pool slots whose
' pt is -1), mode 0 runs them in order on this instance. At most one loop with
' mode 1 exists at a time; ParTab.lw points to it so replies can be routed. ParTab.act
' counts the inline chunks of such a loop that are running on this instance: a loop
' opened inside one of them runs inline and leaves the state of the outer loop alone.
' act0 is that count when the loop was opened; __ThrLoopAbort puts it back when an error
' leaves the loop.
Private Class __ParLoop
    Public mode As Integer
    Public n As Integer
    Public kind As Integer
    Public got As Integer
    Public nxt As Integer
    Public done As Integer
    Public fail As Integer
    Public act0 As Integer
    Public st() As Integer
    Public res() As String
    Public msg() As String
    Public num() As Integer
    Public stmt() As Integer
    Public text() As String

    Public Sub New(chunks As Integer, kind As Integer)
        n = chunks
        Me.kind = kind
        fail = chunks
        ReDim st(chunks - 1)
        ReDim res(chunks - 1)
        ReDim msg(chunks - 1)
        ReDim num(chunks - 1)
        ReDim stmt(chunks - 1)
        ReDim text(chunks - 1)
    End Sub
End Class

' __ParChan is one channel queue: V-shaped values, oldest first, and on main the
' receivers that wait for a value, oldest first. Worker 0 stands for main itself: a value
' that is due to it lands in mail, and mw is 1 while main's request is queued.
Private Class __ParChan
    Public id As Integer
    Public q() As String
    Public qh As Integer
    Public qn As Integer
    Public cw() As Integer
    Public wh As Integer
    Public wn As Integer

    Public mail As String
    Public mw As Integer

    Public Sub New()
        ReDim q(7)
        ReDim cw(7)
    End Sub

    Public Sub Push(b As String)
        Dim i As Integer
        If qh = qn Then
            qh = 0
            qn = 0
        End If
        If qn > UBound(q) Then
            If qh > 0 Then
                For i = qh To qn - 1
                    q(i - qh) = q(i)
                Next
                qn -= qh
                qh = 0
            Else
                ReDim Preserve q(qn * 2 + 1)
            End If
        End If
        q(qn) = b
        qn += 1
    End Sub

    Public Function Pop() As String
        Dim b As String = q(qh)
        q(qh) = ""
        qh += 1
        Return b
    End Function

    Public Sub PushWaiter(w As Integer)
        Dim i As Integer
        If wh = wn Then
            wh = 0
            wn = 0
        End If
        If wn > UBound(cw) Then
            If wh > 0 Then
                For i = wh To wn - 1
                    cw(i - wh) = cw(i)
                Next
                wn -= wh
                wh = 0
            Else
                ReDim Preserve cw(wn * 2 + 1)
            End If
        End If
        cw(wn) = w
        wn += 1
    End Sub

    Public Function PopWaiter() As Integer
        Dim w As Integer = cw(wh)
        wh += 1
        Return w
    End Function

    ' DropWaiter forgets the requests of worker w.
    Public Sub DropWaiter(w As Integer)
        Dim i As Integer
        Dim k As Integer = wh
        For i = wh To wn - 1
            If cw(i) <> w Then
                cw(k) = cw(i)
                k += 1
            End If
        Next
        wn = k
    End Sub
End Class

Private Function __ThrTab() As __ParTab
    If __ps Is Nothing Then __ps = New __ParTab()
    Return __ps
End Function

' __ThrStat tells the host how many threads are pending and how many started. The workers
' of a running Parallel For count as running and started threads while the loop holds them.
Private Sub __ThrStat(t As __ParTab)
    Dim lw As Integer
    If Not (t.lw Is Nothing) Then lw = __ThrLoopWorkers(t)
    __ParStat(t.queued + t.live + lw, t.n + lw)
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
    ElseIf tag = "D" Then
        __ThrLoopDone(t, m, w)
    ElseIf tag = "S" Then
        __ChanPut(t.Chan(__ParDecode(0, m, 1)), "V" & Mid(m, 2))
    ElseIf tag = "Q" Then
        If t.SlotOf(w) >= 0 Then __ChanRequest(t.Chan(__ParDecode(0, m, 1)), w, __ParDecode(0, m, 3))
    End If
End Sub

' __ChanPut hands blob to the oldest waiting receiver, or queues it.
Private Sub __ChanPut(c As __ParChan, blob As String)
    Dim w As Integer
    If c.wn > c.wh Then
        w = c.PopWaiter()
        If w = 0 Then
            c.mail = blob
            c.mw = 0
        Else
            __ParPost w, blob
        End If
    Else
        c.Push blob
    End If
End Sub

' __ChanRequest answers a Q of worker w: a queued value, else N for a poll, else w waits.
Private Sub __ChanRequest(c As __ParChan, w As Integer, mode As Integer)
    If c.qn > c.qh Then
        __ParPost w, c.Pop()
    ElseIf mode = 1 Then
        c.PushWaiter w
    Else
        __ParPost w, "N" & __ParEncode(c.id)
    End If
End Sub

' __ChanNew makes the id of a new channel: the creating instance times 1,048,576 plus a counter.
Private Function __ChanNew() As Integer
    Dim t As __ParTab = __ThrTab()
    t.cnext += 1
    Return __parSelf * 1048576 + t.cnext
End Function

' __ChanSend is Channel.Send: main queues the value, a worker posts it to main.
Private Sub __ChanSend(id As Integer, blob As String)
    If __parSelf = 0 Then
        __ChanPut(__ThrTab().Chan(id), blob)
    Else
        __ParPost 0, "S" & Mid(blob, 2)
    End If
End Sub

' __ChanFile keeps a V message that a worker received in the queue of its channel.
Private Sub __ChanFile(t As __ParTab, m As String)
    Dim c As __ParChan
    If Left(m, 1) = "V" Then
        c = t.Chan(__ParDecode(0, m, 1))
        c.Push m
    End If
End Sub

' __ChanTake is Channel.Receive: it returns the V message of the next value. Main
' queues itself among the waiting receivers and keeps pumping other messages while it
' waits; a worker asks main and waits.
Private Function __ChanTake(id As Integer) As String
    Dim t As __ParTab = __ThrTab()
    Dim c As __ParChan = t.Chan(id)
    Dim blob As String
    If __parSelf = 0 Then
        If c.mail = "" AndAlso c.qn = c.qh Then
            If c.mw = 0 Then
                c.PushWaiter 0
                c.mw = 1
            End If
            Do While c.mail = ""
                If __ThrPumpN() = 0 Then
                    If c.mail = "" Then __ParWait(1)
                End If
            Loop
        End If
        If c.mail <> "" Then
            blob = c.mail
            c.mail = ""
            Return blob
        End If
    ElseIf c.qn = c.qh Then
        __ParPost 0, "Q" & __ParEncode(id) & __ParEncode(1)
        Do While c.qn = c.qh
            __ParWait(1)
            __ChanFile(t, __ParRecv())
        Loop
    End If
    Return c.Pop()
End Function

' __ChanAvail is Channel.Available. A worker asks main once; a value that comes back
' stays in its local queue for the next Receive.
Private Function __ChanAvail(id As Integer) As Boolean
    Dim t As __ParTab = __ThrTab()
    Dim c As __ParChan = t.Chan(id)
    Dim m As String
    If c.qn > c.qh Then Return True
    If __parSelf = 0 Then
        If c.mail <> "" Then Return True
        If __ThrPumpN() = 0 Then __ParWait(0)
        Return c.qn > c.qh OrElse c.mail <> ""
    End If
    __ParPost 0, "Q" & __ParEncode(id) & __ParEncode(0)
    Do
        __ParWait(1)
        m = __ParRecv()
        If Left(m, 1) = "V" Then
            __ChanFile(t, m)
            Return c.qn > c.qh
        End If
        If Left(m, 1) = "N" Then Return False
    Loop
End Function

' __ThrFail ends the task of worker w with an error and replaces the worker.
Private Sub __ThrFail(t As __ParTab, w As Integer, number As Integer, stmt As Integer, text As String)
    Dim s As Integer = t.SlotOf(w)
    Dim id As Integer
    If s < 0 Then Exit Sub
    id = t.pt(s)
    If id = -1 Then
        __ThrLoopFail(t, s, number, stmt, text)
        Exit Sub
    End If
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

' __ThrDrop frees the stored reply of thread id once its Result was decoded.
Private Sub __ThrDrop(id As Integer)
    Dim t As __ParTab = __ThrTab()
    t.body(id) = ""
End Sub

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

' The Parallel For procedures (contract C5, with a loop handle). A site calls
' __ThrLoopOpen, then __ThrLoopChunk for each chunk, __ThrLoopWait, __ThrLoopResult
' for each chunk in order and __ThrLoopClose. Loop workers are pool slots with
' pt = -1, and pc(slot) is the chunk the worker runs (-1 when it is free).

' __ThrLoopOpen makes the loop state. It uses workers only on main and when at
' least two chunks and two usable cores exist; otherwise the chunks run inline.
Private Function __ThrLoopOpen(kind As Integer, chunks As Integer) As __ParLoop
    Dim t As __ParTab = __ThrTab()
    Dim lp As __ParLoop = New __ParLoop(chunks, kind)
    Dim want As Integer
    lp.act0 = t.act
    If __parSelf > 0 Then Return lp
    ' Inside an inline chunk of a loop with workers the outer loop is active: this one
    ' runs inline and does not touch its state.
    If t.act > 0 Then Return lp
    want = Min(chunks, __ThrUsable())
    If want < 2 Then Return lp
    ' No loop with workers can be running here, so a state that is left is stale
    ' (an error went through the loop and __ThrLoopAbort did not see it): free its workers.
    If Not (t.lw Is Nothing) Then __ThrLoopRelease(t)
    If __ThrLoopGrow(t, want) = 0 Then Return lp
    lp.mode = 1
    t.lw = lp
    __ThrStat(t)
    Return lp
End Function

' __ThrLoopGrow makes sure that want pool workers are loop workers, and returns how many are.
Private Function __ThrLoopGrow(t As __ParTab, want As Integer) As Integer
    Dim s As Integer
    Dim w As Integer
    Dim got As Integer
    For s = 0 To 63
        If t.pt(s) = -1 Then got += 1
    Next
    Do While got < want
        s = t.IdleSlot()
        If s < 0 Then
            If t.pcount >= 64 Then Exit Do
            w = __ParSpawn()
            If w = 0 Then Exit Do
            s = t.FreeSlot()
            t.pw(s) = w
            t.pcount += 1
        End If
        t.pt(s) = -1
        t.pc(s) = -1
        got += 1
    Loop
    Return got
End Function

' __ThrLoopRelease gives the loop workers back to the pool; a worker that still runs a chunk is killed.
Private Sub __ThrLoopRelease(t As __ParTab)
    Dim s As Integer
    For s = 0 To 63
        If t.pt(s) = -1 Then
            If t.pc(s) >= 0 Then
                t.Forget(s)
            Else
                t.pt(s) = 0
            End If
        End If
    Next
    t.lw = Nothing
    __ThrStat(t)
End Sub

' __ThrLoopChunk hands chunk c to the loop: inline it runs at once with self -1, with
' workers it waits for a free loop worker. msg is the C message without self.
Private Sub __ThrLoopChunk(lp As __ParLoop, chunk As Integer, msg As String)
    If lp.mode = 0 Then
        lp.res(chunk) = __ParDispatch(Left(msg, 1) & __ParEncode(-1) & Mid(msg, 2))
        lp.st(chunk) = 2
        lp.done += 1
        Exit Sub
    End If
    lp.msg(chunk) = msg
    lp.got = chunk + 1
    __ThrLoopFeed(__ThrTab(), lp)
End Sub

' __ThrLoopFeed sends the known chunks, in order, to the free loop workers. A chunk
' after a failed one is skipped, because the lowest failing chunk decides.
Private Sub __ThrLoopFeed(t As __ParTab, lp As __ParLoop)
    Dim s As Integer
    Dim c As Integer
    Dim w As Integer
    Dim m As String
    For s = 0 To 63
        If t.pt(s) = -1 AndAlso t.pc(s) = -1 Then
            Do While lp.nxt < lp.got AndAlso t.pc(s) = -1
                c = lp.nxt
                lp.nxt += 1
                If c > lp.fail Then
                    lp.st(c) = 4
                    lp.done += 1
                Else
                    w = t.pw(s)
                    m = lp.msg(c)
                    lp.msg(c) = ""
                    lp.st(c) = 1
                    t.pc(s) = c
                    __ParPost w, Left(m, 1) & __ParEncode(w) & Mid(m, 2)
                End If
            Loop
        End If
    Next
End Sub

' __ThrLoopWorkers is the number of loop workers.
Private Function __ThrLoopWorkers(t As __ParTab) As Integer
    Dim s As Integer
    Dim n As Integer
    For s = 0 To 63
        If t.pt(s) = -1 Then n += 1
    Next
    Return n
End Function

' __ThrLoopHere runs the next chunk on this instance when no worker is left for it.
' No loop worker exists at that point, so no lower chunk is still out and a chunk that
' fails here is the lowest failing one: its error goes up at once, and the site calls
' __ThrLoopAbort on its way out.
Private Sub __ThrLoopHere(lp As __ParLoop)
    Dim t As __ParTab = __ThrTab()
    Dim c As Integer = lp.nxt
    Dim m As String
    lp.nxt += 1
    If c > lp.fail Then
        lp.st(c) = 4
    Else
        m = lp.msg(c)
        lp.msg(c) = ""
        t.act += 1
        lp.res(c) = __ParDispatch(Left(m, 1) & __ParEncode(-1) & Mid(m, 2))
        t.act -= 1
        lp.st(c) = 2
    End If
    lp.done += 1
End Sub

' __ThrLoopDone files the D reply of worker w and frees the worker for the next chunk.
Private Sub __ThrLoopDone(t As __ParTab, m As String, w As Integer)
    Dim s As Integer = t.SlotOf(w)
    Dim lp As __ParLoop = t.lw
    Dim c As Integer
    If lp Is Nothing Then Exit Sub
    If s < 0 Then Exit Sub
    If t.pt(s) <> -1 Then Exit Sub
    c = t.pc(s)
    If c < 0 Then Exit Sub
    If lp.st(c) <> 1 Then Exit Sub
    lp.res(c) = m
    lp.st(c) = 2
    lp.done += 1
    t.pc(s) = -1
End Sub

' __ThrLoopFail ends the chunk of the loop worker in slot s with an error and drops the worker.
Private Sub __ThrLoopFail(t As __ParTab, s As Integer, number As Integer, stmt As Integer, text As String)
    Dim lp As __ParLoop = t.lw
    Dim c As Integer = t.pc(s)
    t.Forget(s)
    If lp Is Nothing Then Exit Sub
    If c < 0 Then Exit Sub
    If lp.st(c) <> 1 Then Exit Sub
    lp.st(c) = 3
    lp.num(c) = number
    lp.stmt(c) = stmt
    lp.text(c) = text
    lp.done += 1
    If c < lp.fail Then lp.fail = c
End Sub

' __ThrLoopWait pumps until every chunk has a reply, a failure or was skipped. It
' then frees the workers and raises the error of the lowest failing chunk.
Private Sub __ThrLoopWait(lp As __ParLoop)
    Dim t As __ParTab
    Dim f As Integer
    If lp.mode = 0 Then Exit Sub
    t = __ThrTab()
    Do
        __ThrLoopFeed(t, lp)
        If lp.done >= lp.n Then Exit Do
        If __ThrPumpN() = 0 Then
            If lp.nxt < lp.got AndAlso __ThrLoopWorkers(t) = 0 Then
                If __ThrLoopGrow(t, 1) = 0 Then __ThrLoopHere(lp)
            Else
                __ParWait(1)
            End If
        End If
    Loop
    f = lp.fail
    If f < lp.n Then
        __ThrLoopRelease(t)
        __ParRaise(lp.num(f), lp.stmt(f), lp.text(f))
    End If
End Sub

' __ThrLoopResult is the D reply of chunk c.
Private Function __ThrLoopResult(lp As __ParLoop, chunk As Integer) As String
    Return lp.res(chunk)
End Function

' __ThrLoopAbort is called by the site when an error leaves the loop: it puts the count of
' running inline chunks back and frees the loop state when this loop still holds it.
Private Sub __ThrLoopAbort(lp As __ParLoop)
    Dim t As __ParTab = __ThrTab()
    t.act = lp.act0
    If t.lw Is lp Then __ThrLoopRelease(t)
End Sub

' __ThrLoopClose gives the loop workers back to the pool.
Private Sub __ThrLoopClose(lp As __ParLoop)
    If lp.mode = 1 Then __ThrLoopRelease(__ThrTab())
End Sub
