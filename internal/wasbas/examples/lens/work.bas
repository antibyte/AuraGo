' work.bas - the describe jobs and the camera. StartDescribe never waits: one job runs at a time, Pump polls Job.Done on
' every frame and reads the Result of the finished job, so that its place is freed. Error 92 (no model) switches the demo
' to its prepared results for good; any other error shows AiReason() in the banner and the demo goes on. A live result
' replaces only the parts that were asked for. Model output is display text: Store copies it, clamped to the picture.
Import Store
Public Dim running As Integer = -1, aiOff As Boolean, asked As Boolean, banner As String, descLang As String = ""
Public Dim camMode As Boolean, snapImg As Integer, snapOn As Boolean, autoOn As Boolean, measuring As Boolean, mDone As Boolean
Public Dim fresh As Integer = -1, lastDone As Double
Dim job As Job(Of Scene)
Dim jO As Boolean, jT As Boolean, jS As Boolean, jT0 As Integer
Dim queue(NP) As Integer, qn As Integer, mMs(NP) As Integer

Public Function CamLive() As Boolean
    Return CamOn() AndAlso CamFrame() > 0
End Function

' ShownImage is the handle of the picture in the lens: a shipped picture, the camera snapshot or the live view.
Public Function ShownImage() As Integer
    If sel <> CAMS Then Return pImg(sel)
    If snapOn Then Return snapImg
    If CamLive() Then Return CamImage()
    Return 0
End Function

Public Function PartsText(o As Boolean, t As Boolean, s As Boolean) As String
    Dim r As String = ""
    If o Then r = "objects"
    If t Then
        If r <> "" Then r = r & ","
        r = r & "text"
    End If
    If s Then
        If r <> "" Then r = r & ","
        r = r & "scene"
    End If
    Return r
End Function

Sub Fail(number As Integer)
    If number = 92 Then
        aiOff = True
        banner = "AI model not available: prepared results"
    Else
        banner = "AI request failed (" & AiReason() & ")"
    End If
    If measuring Then
        measuring = False
        If number = 92 Then Print "MEASURE unavailable: AI model missing" Else Print "MEASURE stopped: AI request failed"
    End If
    running = -1: qn = 0
End Sub

' StartJob starts a describe job for a slot with the chosen parts. It returns False when nothing was started.
Public Function StartJob(s As Integer, o As Boolean, t As Boolean, sc As Boolean) As Boolean
    Dim parts As String = PartsText(o, t, sc)
    If running >= 0 OrElse aiOff OrElse parts = "" OrElse pImg(s) = 0 Then Return False
    asked = True
    running = s: jO = o: jT = t: jS = sc: jT0 = Millisecs()
    Try
        job = StartDescribe(pImg(s), parts, descLang)
    Catch e As RuntimeError
        Fail e.Number
        Return False
    End Try
    Return True
End Function

Function Strong(s As Integer) As Integer
    Dim i As Integer, n As Integer
    For i = 0 To oCnt(s) - 1
        If oSc(s * MAXO + i) >= 50 Then n = n + 1
    Next
    Return n
End Function

Function TopName(s As Integer) As String
    If oCnt(s) > 0 Then Return oName(s * MAXO)
    Return "-"
End Function

Function TopScore(s As Integer) As Integer
    If oCnt(s) > 0 Then Return oSc(s * MAXO)
    Return 0
End Function

Sub FinishMeasure()
    Dim p As Integer, sum As Integer, i As Integer, t As String
    For p = 0 To NP - 1
        t = ""
        For i = 0 To tCnt(p) - 1
            If i > 0 Then t = t & " | "
            t = t & tTxt(p * MAXT + i)
        Next
        If t = "" Then t = "-"
        Print "READ " & pFile(p) & " " & t
        sum = sum + mMs(p)
    Next
    Print "MEASURE pictures=" & NP & " ms_mean=" & sum \ NP
    measuring = False: mDone = True
End Sub

' Pump runs every frame: it starts the next queued picture and collects a finished job.
Public Sub Pump()
    Dim sc As Scene, s As Integer, ms As Integer, k As Integer
    If running < 0 Then
        If qn > 0 Then
            s = queue(0)
            For k = 1 To qn - 1
                queue(k - 1) = queue(k)
            Next
            qn = qn - 1
            StartJob s, True, True, True
        End If
        Exit Sub
    End If
    If Not job.Done Then Exit Sub
    s = running
    running = -1
    ms = Millisecs() - jT0
    Try
        sc = job.Result
        StoreScene s, sc, jO, jT, jS, ms
        fresh = s
        lastDone = tt
        If Not aiOff Then banner = ""
        Print "DESCRIBE " & pFile(s) & " ms=" & ms & " objects=" & oCnt(s) & " texts=" & tCnt(s) & " score=" & TopScore(s) & " top=" & TopName(s)
        If measuring Then
            mMs(s) = ms
            Print "M " & pFile(s) & " ms=" & ms & " objects=" & oCnt(s) & " strong=" & Strong(s) & " texts=" & tCnt(s)
            For k = 0 To oCnt(s) - 1
                Print "ENTRY " & pFile(s) & " " & oSc(s * MAXO + k) & " " & oName(s * MAXO + k)
            Next
            If qn = 0 Then FinishMeasure
        End If
    Catch e As RuntimeError
        Fail e.Number
    End Try
End Sub

' StartMeasure queues the eight pictures with every part for the M key.
Public Sub StartMeasure()
    Dim p As Integer
    measuring = True
    qn = 0
    For p = 0 To NP - 1
        queue(qn) = p: qn = qn + 1
    Next
End Sub

' CamStop turns the camera off for the rest of the run and drops the snapshot.
Public Sub CamStop()
    CamOff
    If snapOn Then FreeImage snapImg
    snapOn = False: camMode = False: autoOn = False
    pImg(CAMS) = 0
End Sub

' Snap copies the current camera frame into slot 8 and clears its results. It returns False without a frame.
Public Function Snap() As Boolean
    Dim h As Integer
    If Not CamLive() Then Return False
    h = CamSnapshot()
    If h = 0 Then Return False
    If snapOn Then FreeImage snapImg
    snapImg = h: snapOn = True
    pImg(CAMS) = h: pW(CAMS) = ImageWidth(h): pH(CAMS) = ImageHeight(h)
    oCnt(CAMS) = 0: tCnt(CAMS) = 0: scBg(CAMS) = "": scSty(CAMS) = "": rd(CAMS) = ""
    srcO(CAMS) = 0: srcT(CAMS) = 0: srcS(CAMS) = 0
    Return True
End Function
