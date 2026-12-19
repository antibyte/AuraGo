' help.bas - the help page: what Lens is good at, what it is not, where the prepared results come from, and the keys.
' The numbers are from the probe of the model on these eight pictures (the same answer every time, about 3 s a picture).
Import Store
Import Ui

' DrawHelp covers the screen with the help page.
Public Sub DrawHelp()
    Dim t(25) As String, i As Integer, y As Integer = 42, tc As Integer
    t(0) = "Lens shows what the vision model mirage makes of a picture: the text it reads, the things"
    t(1) = "it names with outlines, and a short scene caption. It runs on this device."
    t(2) = "WHAT WORKS"
    t(3) = "Large printed text is read well: both signs came back word for word. A word that is split"
    t(4) = "at a line end gets its hyphen joined by Lens. Outlines usually land on the right thing,"
    t(5) = "even when the name is wrong. The same picture gives the same answer every time."
    t(6) = "WHAT THE MODEL THINKS"
    t(7) = "Object names are guesses. On the six photos about 4 in 10 names were right, 4 vague and 2"
    t(8) = "wrong, some of them with a high score. Scores are display only and do not tell right from"
    t(9) = "wrong. The slider (key S, or click it) only hides entries below the value, from 0.30 to"
    t(10) = "0.90, and starts at 0.40. Counts are not exact. Small things, screenshots and drawings"
    t(11) = "are weak. Handwriting is not read: the market signs come back as noise, shown dimmed as unclear."
    t(12) = "PREPARED RESULTS"
    t(13) = "The pictures start with the model's own saved answers, so Lens works without a model. They"
    t(14) = "show at most 12 things per picture, the 12 with the highest scores. On the two signs the"
    t(15) = "object layer starts off, because the model names bolts and bricks there (press 1)."
    t(16) = "ENTER asks the model now (about 3 s). Without the model a chip says so and the prepared"
    t(17) = "results stay. Without a camera, C says so. A green dot on a tile marks a live answer."
    t(18) = "KEYS"
    t(19) = "LEFT/RIGHT picture   ENTER describe   UP/DOWN pick an object   ESC no pick"
    t(20) = "1 objects  2 text  3 scene: show a layer, and ask for it on the next describe"
    t(21) = "S score slider   G language of new answers (English / German)   M measure all pictures"
    t(22) = "C camera on/off   SPACE snapshot and describe   A auto mode (a new snapshot after each job)"
    SetAlpha 0.9
    Rect 0, 0, 960, 540, &H000000
    SetAlpha 1
    Plate 40, 6, 880, 528, &H7A8AD0
    Say 62, 14, "LENS", &HFFFFFF, 22
    For i = 0 To 22
        If i = 2 OrElse i = 6 OrElse i = 12 OrElse i = 18 Then
            y = y + 6
            tc = AMB
        ElseIf i >= 19 Then
            tc = &H9AE8FF
        Else
            tc = INK
        End If
        Say 62, y + 8, t(i), tc, 15
        y = y + 19
    Next
    Say 62, 514, "Press any key to close.", DIM1, 15
End Sub
