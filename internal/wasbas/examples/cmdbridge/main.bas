' main.bas - Command Bridge. Steer a starship by typing or speaking: course, warp, shields and a hail change a 3D bridge view within
' a second (the stars stretch into streaks, the view turns, a shield bubble brightens, a ship flies in and a comm panel opens).
' The verb table in orders.bas plays the whole demo without a model or a microphone; the AI model (needle3) reads free sentences,
' and F2 turns the microphone on (whistle transcribes each phrase). Until the first key press the bridge tours by itself and types
' a few orders into the input line. Every value is range-checked before anything moves, whoever suggested it.
' Files: words.bas reads a line (numbers, parts, ships), orders.bas holds the four Tool Subs and the verb table, flow.bas sends a
' line through them, voice.bas listens, bridge.bas and ships.bas build the 3D world, hud.bas and deck.bas draw over it.
' Output: one line per part, > part | verb, ai or none | actions (course:<n>, speed:<n>, shields:<n>, hail:<ship>).
Import Words
Import Bridge
Import Deck
Import Hud
Import Status
Import Orders
Import Voice
Import Flow
Import Help

Screen 960, 540
SetFPS 60
Dim inp As String, ft As Integer, dt As Double
Dim hist(7) As String, histN As Integer, histPos As Integer
Dim touring As Boolean = True, tourI As Integer, tourNext As Integer = 40, tourPos As Integer, tourTxt As String, tourWait As Integer
Dim pendVoice As String, heardInp As Boolean

' TourText is the n-th typed order of the self-running tour.
Function TourText(n As Integer) As String
    Select Case n Mod 10
        Case 0: Return "course 270"
        Case 1: Return "warp 6"
        Case 2: Return "shields 80"
        Case 3: Return "hail the polaris"
        Case 4: Return "course 45"
        Case 5: Return "warp 9"
        Case 6: Return "kurs 180 und warp 3"
        Case 7: Return "hail the kestrel"
        Case 8: Return "shields 100"
    End Select
    Return "warp 2"
End Function

' Tour types the next tour order into the input line, letter by letter, and sends it.
Sub Tour()
    If tourTxt = "" Then
        If ft >= tourNext AndAlso Not LineBusy() Then
            tourTxt = TourText(tourI)
            tourPos = 0
            tourWait = 0
        End If
        Exit Sub
    End If
    If ft Mod 3 = 0 AndAlso tourPos < Len(tourTxt) Then
        tourPos = tourPos + 1
        inp = Left(tourTxt, tourPos)
    End If
    If tourPos >= Len(tourTxt) Then
        tourWait = tourWait + 1
        If tourWait > 24 Then
            Submit tourTxt, False
            inp = ""
            tourTxt = ""
            tourI = tourI + 1
            tourNext = ft + 150
        End If
    End If
End Sub

' Enter keeps the line in the history and sends it.
Sub Enter()
    Dim t As String = Trim(inp), i As Integer, heard As Boolean = heardInp
    inp = ""
    heardInp = False
    If t = "" Then Exit Sub
    histN = Min(histN + 1, 8)
    For i = 7 To 1 Step -1
        hist(i) = hist(i - 1)
    Next
    hist(0) = t
    histPos = -1
    Submit t, heard
End Sub

' ReadKeys is a one-line editor on InKey: Enter sends, Backspace and Esc edit, Up and Down recall, F1 to F4 are the switches.
' It reads at most eight keys per frame.
Sub ReadKeys()
    Dim ch As String, c As Integer, n As Integer, hit As Integer
    If MouseHit(1) Then
        hit = StatusClick(MouseX(), MouseY())
        If touring Then touring = False: tourTxt = "": inp = ""
        If helpOn Then
            helpOn = False
        ElseIf hit = 1 Then
            ToggleVoice
        ElseIf hit = 2 Then
            CycleHint
        ElseIf hit = 3 Then
            ToggleConfirm
        ElseIf hit = 4 Then
            ShowHelp
        End If
    End If
    Do While n < 8
        ch = InKey
        If ch = "" Then Exit Do
        n = n + 1
        c = Asc(ch)
        If touring Then
            touring = False
            tourTxt = ""
            inp = ""
        End If
        If helpOn Then
            helpOn = False
            Exit Do
        End If
        If c = 13 Then
            Enter
            Exit Do
        ElseIf c = 8 Then
            heardInp = False
            If Len(inp) > 0 Then inp = Left(inp, Len(inp) - 1)
        ElseIf c = 27 Then
            inp = ""
            heardInp = False
        ElseIf c = 0 Then
            ch = InKey
            Select Case ch
                Case "H"
                    heardInp = False
                    If histPos < histN - 1 Then histPos = histPos + 1: inp = hist(histPos)
                Case "P"
                    heardInp = False
                    If histPos > 0 Then
                        histPos = histPos - 1
                        inp = hist(histPos)
                    Else
                        histPos = -1
                        inp = ""
                    End If
                Case ";"
                    ShowHelp
                Case "<"
                    ToggleVoice
                Case "="
                    CycleHint
                Case ">"
                    ToggleConfirm
            End Select
        ElseIf c >= 32 AndAlso Len(inp) < 120 Then
            heardInp = False
            inp = inp & ch
        End If
    Loop
End Sub

' Hear takes a finished phrase from the microphone: it shows SAID, then runs it (or, with confirm on, waits for Enter).
Sub Hear()
    Dim h As String = Poll()
    If h <> "" Then
        Tell "SAID " & h, 4
        Print "SAID " & h
        saidT = h
        saidF = 90
        If confirm Then
            If inp = "" OrElse heardInp Then
                inp = h
                heardInp = True
            Else
                Tell "Your draft stays in the input line; the heard text is in this log only.", 0
            End If
        ElseIf pendVoice = "" Then
            pendVoice = h
        Else
            Tell "The bridge was busy and did not take that phrase: please say it again.", 3
        End If
    End If
    If pendVoice <> "" AndAlso Not LineBusy() Then
        Submit pendVoice, True
        pendVoice = ""
    End If
End Sub

BuildWorld
wp = 2: wpT = 2: sh = 40: shT = 40
Tell "COMMAND BRIDGE. Type an order: course 270, warp 5, shields 80 or hail the nautilus.", 0
Tell "English and German work. F1 shows the help, F2 the microphone.", 0
Do
    ft = ft + 1
    dt = Min(DeltaTime(), 0.05)
    If Not LineBusy() Then ReadKeys
    If touring Then Tour
    Hear
    Pump
    If saidF > 0 Then saidF = saidF - 1
    StepWorld dt
    DrawHud
    DrawStatus AiReady() AndAlso Not aiOff, AiProgress(), asked, HintName(), confirm
    DrawConsole ft, inp, thinking OrElse Hearing()
    DrawDial 898, 433, 42
    If helpOn Then DrawHelp
    Flip
Loop
