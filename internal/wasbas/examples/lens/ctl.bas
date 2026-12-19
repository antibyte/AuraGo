' ctl.bas - what the keys and the mouse do, the tour and the frame. The demo starts a tour by itself: it shows sign-1,
' lets its prepared result play and moves on through the strip until the first key press or click.
Import Store
Import Ui
Import Work
Import View
Import Reader
Import Panels
Import Help
Public Dim touring As Boolean = True, helpOn As Boolean, dt As Double, dwell As Double, objOn(NP) As Boolean, seenBanner As String

' SetDwell is how long the tour stays on a picture: the entrance of its results, then a rest.
Sub SetDwell()
    Dim a As Double, b As Double
    If lyT Then a = 0.5 + Len(rd(sel)) / CPS
    If lyO Then b = 0.9 + 0.26 * NVis(sel) + 1.1
    dwell = 1.3 + Max(a, b) + 2.4
End Sub

' Pick shows a slot (0 to 7 a picture, CAMS the camera) and restarts the entrance of its results.
Public Sub Pick(k As Integer)
    sel = k: selObj = -1: pickT = tt: dirty = True
    camMode = (k = CAMS)
    lyO = objOn(k)
    Restart False
    SetDwell
    If k < NP Then Print "PHOTO " & pFile(k) & " objects=" & oCnt(k) & " texts=" & tCnt(k)
End Sub

Sub StepPic(d As Integer)
    Dim n As Integer = (sel + d + NP) Mod NP
    If sel = CAMS Then
        If d > 0 Then Pick 0 Else Pick NP - 1
    Else
        Pick n
    End If
End Sub

' SetThr moves the score slider; entries that the new value lets through enter one after another.
Sub SetThr(v As Integer)
    Dim before As Integer = NVis(sel), nv As Integer, i As Integer
    thr = Clampi(v, 30, 90)
    nv = NVis(sel)
    For i = before To nv - 1
        If oAt(i) < tt Then oAt(i) = tt + 0.12 * (i - before)
    Next
    If selObj >= nv Then selObj = nv - 1
    dirty = True
End Sub

' Ask describes the picture on show with the layers that are switched on.
Sub Ask()
    If aiOff Then
        Notify "No AI model here - the prepared results stay"
        Exit Sub
    End If
    If running >= 0 Then
        Notify "Still looking ..."
        Exit Sub
    End If
    If Not (lyO OrElse lyT OrElse lyS) Then
        Notify "Switch on a layer first: 1, 2 or 3"
        Exit Sub
    End If
    If sel = CAMS AndAlso Not snapOn Then
        Notify "Press SPACE for a snapshot first"
        Exit Sub
    End If
    If StartJob(sel, lyO, lyT, lyS) Then
        If Not autoOn Then Notify "Looking with the AI model ..."
    End If
End Sub

Sub ToggleCamera()
    If CamOn() Then
        CamStop
        If sel = CAMS Then Pick 0
        Notify "Camera off"
    ElseIf CamRequest(640, 480) Then
        Pick CAMS
        Notify "Camera on - SPACE takes a snapshot"
    Else
        Notify "Camera not available"
    End If
End Sub

Sub SnapShot()
    If Not CamOn() Then
        Notify "Camera not available"
        Exit Sub
    End If
    If sel <> CAMS Then Pick CAMS
    If Not Snap() Then
        Notify "No camera picture yet"
        Exit Sub
    End If
    selObj = -1: dirty = True
    If aiOff Then Notify "Snapshot taken - no AI model here" Else Ask
End Sub

Sub ReadKeys()
    Dim ch As String, any As Boolean, mc As Boolean, mx As Integer, my As Integer, nv As Integer, i As Integer
    Dim kL As Boolean, kR As Boolean, kU As Boolean, kD As Boolean, kEn As Boolean, kEs As Boolean, k1 As Boolean, k2 As Boolean
    Dim k3 As Boolean, kS As Boolean, kG As Boolean, kC As Boolean, kA As Boolean, kM As Boolean, kH As Boolean, kSp As Boolean
    Do
        ch = InKey
        If ch = "" Then Exit Do
        any = True
    Loop
    kL = KeyHit(KEY_LEFT): kR = KeyHit(KEY_RIGHT): kU = KeyHit(KEY_UP): kD = KeyHit(KEY_DOWN)
    kEn = KeyHit(KEY_ENTER): kEs = KeyHit(KEY_ESCAPE): k1 = KeyHit(KEY_1): k2 = KeyHit(KEY_2): k3 = KeyHit(KEY_3)
    kS = KeyHit(KEY_S): kG = KeyHit(KEY_G): kC = KeyHit(KEY_C): kA = KeyHit(KEY_A): kM = KeyHit(KEY_M)
    kH = KeyHit(KEY_H): kSp = KeyHit(KEY_SPACE)
    mc = MouseHit(1)
    mx = MouseX(): my = MouseY()
    If kL OrElse kR OrElse kU OrElse kD OrElse kEn OrElse kEs OrElse k1 OrElse k2 OrElse k3 OrElse kS OrElse kG OrElse kC OrElse kA OrElse kM OrElse kH OrElse kSp OrElse mc Then any = True
    If Not any Then Exit Sub
    touring = False
    If helpOn Then
        helpOn = False
        Exit Sub
    End If
    If mc Then
        For i = 0 To CAMS
            If mx >= 8 AndAlso mx < 116 AndAlso my >= TileY(i) AndAlso my < TileY(i) + 48 Then
                If i < NP Then
                    Pick i
                ElseIf CamOn() Then
                    Pick CAMS
                Else
                    ToggleCamera
                End If
            End If
        Next
        If mx >= RX + 8 AndAlso mx <= RX + 204 AndAlso my >= 362 AndAlso my <= 384 Then SetThr 30 + ((mx - RX - 14 + 7) \ 15) * 5
    End If
    If kL Then StepPic -1
    If kR Then StepPic 1
    nv = NVis(sel)
    If lyO AndAlso nv > 0 Then
        If kD Then
            selObj = selObj + 1
            If selObj >= nv Then selObj = -1
        End If
        If kU Then
            selObj = selObj - 1
            If selObj < -1 Then selObj = nv - 1
        End If
    End If
    If kEs Then selObj = -1
    If kEn Then Ask
    If k1 Then
        lyO = Not lyO: objOn(sel) = lyO: selObj = -1
        If lyO Then Notify "Objects on - what the model thinks" Else Notify "Objects off"
    End If
    If k2 Then
        lyT = Not lyT
        If lyT Then Notify "Text on" Else Notify "Text off"
    End If
    If k3 Then
        lyS = Not lyS
        If lyS Then Notify "Scene caption on" Else Notify "Scene caption off"
    End If
    If kS Then
        If thr >= 90 Then SetThr 30 Else SetThr thr + 5
    End If
    If kG Then
        If descLang = "" Then descLang = "de" Else descLang = ""
        If descLang = "de" Then Notify "New answers in German" Else Notify "New answers in English"
    End If
    If kC Then ToggleCamera
    If kSp Then SnapShot
    If kA Then
        If CamOn() Then
            autoOn = Not autoOn
            If autoOn Then Notify "Auto mode on - a new snapshot after each job" Else Notify "Auto mode off"
        Else
            Notify "Auto mode needs the camera (C)"
        End If
    End If
    If kM Then
        If aiOff Then
            Print "MEASURE unavailable: AI model missing"
            Notify "No AI model here - nothing to measure"
        ElseIf measuring OrElse running >= 0 Then
            Notify "Still looking ..."
        Else
            StartMeasure
            Notify "Measuring all pictures - see the output"
        End If
    End If
    If kH Then helpOn = True
    dirty = True
End Sub

' Tick runs the logic of one frame: keys, the job pump, a fresh result, auto mode and the tour.
Public Sub Tick()
    Dim n As Integer
    dt = Min(0.1, DeltaTime())
    tt = tt + dt
    ReadKeys
    Pump
    If banner <> seenBanner Then
        seenBanner = banner
        If aiOff Then Notify "No AI model here - the prepared results stay" Else Notify banner
    End If
    If fresh >= 0 Then
        If (measuring OrElse mDone) AndAlso fresh <> sel Then Pick fresh
        If fresh = sel Then
            Restart True
            dirty = True
            SetDwell
        End If
        fresh = -1
        noteT = 0
        mDone = False
    End If
    If autoOn Then
        If CamOn() AndAlso running < 0 AndAlso Not aiOff AndAlso Not measuring AndAlso sel = CAMS AndAlso tt - lastDone > 0.8 Then SnapShot
    End If
    If touring AndAlso running < 0 AndAlso tt - pickT > dwell Then
        n = (sel + 1) Mod NP
        Pick n
    End If
End Sub

Public Sub Start()
    Dim i As Integer
    LoadData
    For i = 0 To CAMS
        objOn(i) = True
    Next
    objOn(0) = False: objOn(1) = False
    Pick 0
End Sub

Public Sub DrawAll()
    SetBlend 0
    SetAlpha 1
    LineWidth 1
    Cls &H05070E
    DrawLens
    DrawCaption
    DrawRead
    DrawStrip
    DrawHeader
    DrawList
    DrawSlider
    DrawKeys
    DrawNote
    If helpOn Then DrawHelp
End Sub
