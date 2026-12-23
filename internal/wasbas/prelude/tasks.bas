' Each invocation owns its closure and continuation. Only this instance
' runs the queue, so receivers, class results and callbacks retain identity.
Dim __taskHead As TaskBase
Dim __taskTail As TaskBase
Dim __taskCurrent As TaskBase
Dim __taskLastTick As Long
Dim __taskElapsed As Long

Public MustInherit Class TaskBase
    Public __nextTask As TaskBase
    Public __waiting As TaskBase
    Public __paused As Boolean
    Public __wake As Long
    Private __running As Boolean
    Private __completed As Boolean
    Private __cancelled As Boolean
    Private __failure As Exception

    Protected MustOverride Sub __Execute()
    Protected MustOverride Sub __Release()

    Public Sub __Run()
        If __completed Then Return
        __running = True
        __paused = False
        __waiting = Nothing
        __wake = 0
        Try
            __Execute()
        Catch issue As ThreadError
            __failure = issue
        Catch fault As RuntimeError
            __failure = New ThreadError(fault.Number, fault.Message)
        Catch problem As Exception
            __failure = problem
        Finally
            __running = False
        End Try
        If __paused AndAlso __failure Is Nothing Then
            __TaskEnqueue(Me)
        Else
            __completed = True
            __Release()
        End If
    End Sub

    Public ReadOnly Property IsCompleted As Boolean
        Get
            Return __completed
        End Get
    End Property

    Public ReadOnly Property IsCanceled As Boolean
        Get
            Return __cancelled
        End Get
    End Property

    Public ReadOnly Property IsFaulted As Boolean
        Get
            Return Not __cancelled AndAlso Not (__failure Is Nothing)
        End Get
    End Property

    Public ReadOnly Property Done As Boolean
        Get
            If Not __completed AndAlso Not __running Then __TaskStep(False)
            Return __completed
        End Get
    End Property

    Public Sub Wait()
        Do Until __completed
            If __running OrElse __taskHead Is Nothing Then Throw New ThreadError(5, "Circular task wait")
            __TaskStep(True)
        Loop
    End Sub

    Public Sub Cancel()
        If __completed Then Return
        __cancelled = True
        If Not __paused AndAlso Not __running Then
            __completed = True
            __Release()
        End If
    End Sub

    Protected Sub __CheckResult()
        Wait()
        If __cancelled Then Throw New ThreadError(80, "Task cancelled")
        If Not (__failure Is Nothing) Then Throw __failure
    End Sub
End Class

Public Class Task(Of T)
    Inherits TaskBase
    Private __work As Function() As T
    Private __action As Sub()
    Private __value As T

    Public Sub New(work As Function() As T)
        __work = work
        __TaskEnqueue(Me)
    End Sub

    Public Sub New(action As Sub(), completedValue As T)
        __action = action
        __value = completedValue
        __TaskEnqueue(Me)
    End Sub

    Protected Overrides Sub __Execute()
        If __work Is Nothing Then
            Dim invoke As Sub() = __action
            invoke()
        Else
            Dim compute As Function() As T = __work
            __value = compute()
        End If
    End Sub

    ' A retained result or failure need not keep the whole activation alive.
    Protected Overrides Sub __Release()
        __work = Nothing
        __action = Nothing
        __waiting = Nothing
    End Sub

    Public ReadOnly Property Result As T
        Get
            __CheckResult()
            Return __value
        End Get
    End Property
End Class

Private Sub __TaskEnqueue(item As TaskBase)
    If __taskTail Is Nothing Then
        __taskHead = item
    Else
        __taskTail.__nextTask = item
    End If
    __taskTail = item
End Sub

' Use elapsed milliseconds. The browser clock wraps at midnight and the
' headless clock advances on Sleep and Flip.
Private Function __TaskClock() As Long
    Dim tick As Long = CLng(Timer * 1000)
    Dim delta As Long = tick - __taskLastTick
    If delta < -43200000 Then delta += 86400000
    If delta > 0 Then __taskElapsed += delta
    __taskLastTick = tick
    Return __taskElapsed
End Function

Private Sub __TaskDelay(ms As Integer)
    If ms <= 0 Then
        Sleep ms
    Else
        __taskCurrent.__wake = __TaskClock() + ms
    End If
End Sub

' Skip blocked continuations in queue order. Only a blocking wait can sleep
' until the first deadline. Polling yields at most one clock tick.
Private Sub __TaskStep(blocking As Boolean)
    If __taskHead Is Nothing Then Return
    Dim item As TaskBase
    Dim lastItem As TaskBase = __taskTail
    Dim delay As Long = -1
    Do
        item = __taskHead
        __taskHead = item.__nextTask
        item.__nextTask = Nothing
        If __taskHead Is Nothing Then __taskTail = Nothing
        If item.IsCanceled OrElse item.IsCompleted Then Exit Do
        If item.__waiting Is Nothing OrElse item.__waiting.IsCompleted Then
            If item.__wake = 0 Then Exit Do
            Dim remaining As Long = item.__wake - __TaskClock()
            If remaining <= 0 Then Exit Do
            If delay < 0 OrElse remaining < delay Then delay = remaining
        End If
        __TaskEnqueue(item)
        If item Is lastItem Then
            If delay < 0 Then Throw New ThreadError(5, "Circular task wait")
            If Not blocking Then
                Sleep 1
                Return
            End If
            Sleep CInt(delay)
            delay = -1
        End If
    Loop
    Dim outer As TaskBase = __taskCurrent
    __taskCurrent = item
    Try
        item.__Run()
    Finally
        __taskCurrent = outer
    End Try
End Sub

Private Sub __TaskPoll()
    If __taskCurrent Is Nothing Then __TaskStep(False)
End Sub

Private Sub __TaskDrain()
    Do Until __taskHead Is Nothing
        __TaskStep(True)
    Loop
End Sub

' Record the dependency before yielding. A chain may point back to this
' task through a different invocation, including a synchronous Result read.
Private Function __TaskReady(dependency As TaskBase) As Boolean
    If dependency.IsCompleted Then Return True
    Dim cursor As TaskBase = dependency
    Do Until cursor Is Nothing
        If cursor Is __taskCurrent Then Throw New ThreadError(5, "Circular task wait")
        cursor = cursor.__waiting
    Loop
    __taskCurrent.__waiting = dependency
    Return False
End Function

Private Sub __TaskPause()
    __taskCurrent.__paused = True
End Sub

Private Sub __TaskResume()
    If __taskCurrent.IsCanceled Then Throw New ThreadError(80, "Task cancelled")
End Sub
