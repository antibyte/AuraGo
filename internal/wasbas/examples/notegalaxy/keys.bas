' keys.bas - the keyboard and the mouse. While you type a search or a note ReadKeys is a one-line editor; otherwise
' it is the key map. Keys that arrive before the map is built wait in "held" and are replayed afterwards.
Import Galaxy
Import Words
Import Scene
Import Flow
Import Camera
Dim wasDown As Boolean, moved As Integer, lastZ As Integer, lastMX As Integer, lastMY As Integer, held As String

' NextKey returns the next key. Keys typed while the map is still being built wait in "held" (help works at once),
' and they are replayed as soon as the map is there.
Public Function NextKey() As String
    Dim ch As String
    If stage = 2 AndAlso held <> "" Then
        ch = Left(held, 1)
        held = Mid(held, 2)
        Return ch
    End If
    Do
        ch = InKey
        If ch = "" OrElse stage = 2 Then Return ch
        If helpOn Then
            helpOn = False
        ElseIf held = "" AndAlso (ch = "h" OrElse ch = "H") Then
            helpOn = True
        ElseIf Len(held) < 300 Then
            held = held & ch
        End If
    Loop
End Function

' ReadKeys is a one-line editor while you type a search or a note, and the key map otherwise.
Public Sub ReadKeys()
    Dim ch As String, c As Integer
    Do
        ch = NextKey()
        If ch = "" Then Exit Do
        c = Asc(ch)
        If helpOn Then
            helpOn = False
        ElseIf typing > 0 Then
            If c = 13 Then
                If Trim(buf) <> "" Then
                    If typing = 1 Then SubmitQuery Trim(buf) Else SubmitNote Trim(buf)
                End If
                typing = 0: buf = ""
            ElseIf c = 27 Then
                typing = 0: buf = ""
            ElseIf c = 8 Then
                If Len(buf) > 0 Then buf = Left(buf, Len(buf) - 1)
            ElseIf c >= 32 AndAlso Len(buf) < 120 Then
                buf = buf & ch
            End If
        ElseIf c = 0 Then
            ch = InKey
            If ch = "M" Then StepNote 1
            If ch = "K" Then StepNote -1
            If ch = "H" Then SameSun -1
            If ch = "P" Then SameSun 1
        ElseIf c = 9 Then
            StepNote 1
        ElseIf c = 27 Then
            sel = -1: hitsOn = False: CameraHome
        ElseIf stage = 2 AndAlso pendKind = 0 AndAlso ch = "/" Then
            typing = 1: buf = ""
        ElseIf stage = 2 AndAlso pendKind = 0 AndAlso (ch = "n" OrElse ch = "N") Then
            typing = 2: buf = ""
        ElseIf stage = 2 AndAlso (ch = "m" OrElse ch = "M") Then
            Measure Not aiOff
        ElseIf ch = "h" OrElse ch = "H" Then
            helpOn = True
        ElseIf ch = " " Then
            autoSpin = Not autoSpin
        End If
    Loop
End Sub

Public Sub Mouse()
    Dim mx As Integer = MouseX(), my As Integer = MouseY(), z As Integer = MouseZ()
    If MouseDown(1) Then
        If Not wasDown Then moved = 0
        If wasDown Then CameraDrag mx - lastMX, my - lastMY, 0: moved = moved + Abs(mx - lastMX) + Abs(my - lastMY)
        wasDown = True
    ElseIf wasDown Then
        wasDown = False
        If moved < 5 AndAlso stage = 2 Then Pick mx, my
    End If
    If z <> lastZ Then CameraDrag 0, 0, (z - lastZ): lastZ = z
    lastMX = mx: lastMY = my
End Sub
