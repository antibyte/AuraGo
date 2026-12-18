' main.bas - Hall of Mirrors: your camera, bent through six mirrors.
' Keys: C camera on or off, 1-6 choose an effect, SPACE auto-cycle, F freeze the picture, P take a photo,
' M print the frame time of the current effect to the output.
' Each frame the source (the camera, or an animated scene when there is none) becomes a 320 x 240 pixel array,
' an effect (fx.bas) turns it into a new array, and DrawImage scales that into the gold frame (chrome.bas).
' Without a camera, which is what the gallery test sees, the scene in scene.bas is the subject (the effects then work
' at 160 x 120 when there is no clock, see UseRes); the HUD numbers show
' "--" without a clock. Switching effects cross-fades for six frames.
Import Scene
Import Fx
Import Chrome

Screen 640, 480
SetFPS 30
Dim names() As String = {"KALEIDOSCOPE", "THERMAL", "FUNHOUSE", "SLIT-SCAN ECHO", "NEON EDGES", "HEX MOSAIC"}
Dim outImg(1) As Integer
Dim lite As Boolean
Dim photo(3) As Integer
Dim cur As Integer = 1, curImg As Integer, prevImg As Integer, fade As Integer
Dim fr As Integer, ft As Integer, held As Integer, photoN As Integer
Dim auto As Boolean = True, frozen As Boolean, camAsked As Boolean
Dim t0 As Double, ms As Double, tInit As Double
Dim i As Integer

' SetEffect switches to effect n; the last picture of the old one fades out underneath.
Sub SetEffect(n As Integer)
    If n <> cur Then
        If cur <> 6 Then
            prevImg = outImg(curImg)
            curImg = 1 - curImg
        Else
            prevImg = 0
        End If
        cur = n
        fade = 6
    End If
End Sub

' MakeImages (re)creates the two effect images at the working size of the effects.
Sub MakeImages()
    If outImg(0) <> 0 Then
        FreeImage outImg(0)
        FreeImage outImg(1)
    End If
    outImg(0) = CreateImage(ew, eh)
    outImg(1) = CreateImage(ew, eh)
    curImg = 0: prevImg = 0: fade = 0
End Sub

' UseRes switches the effects between the cheap 160 x 120 mode (small = True) and the full 320 x 240 mode.
Sub UseRes(small As Boolean)
    lite = small
    If small Then bsz = 8 Else bsz = 2
    If small Then pstep = 2 Else pstep = 1
    If small Then SetRes 2 Else SetRes 1
    MakeImages
End Sub

' GrabSource fills src from the live camera image or from the scene. The camera image is mirrored, like a real mirror;
' the drawn subject is not, on purpose. A camera that is not 4:3 (most are 16:9) is copied with one scale for both
' directions and cropped at the centre, so faces keep their proportions.
Sub GrabSource()
    Dim x As Integer, y As Integer, rw As Integer, rh As Integer, cw As Integer, ch As Integer, ox As Integer, oy As Integer
    If CamOn() And CamFrame() > 0 Then
        Dim raw(,) As Integer = ImagePixels(CamImage())
        rh = UBound(raw, 1) + 1: rw = UBound(raw, 2) + 1
        If rw * SH >= rh * SW Then
            ch = rh: cw = rh * SW \ SH
        Else
            cw = rw: ch = rw * SH \ SW
        End If
        ox = (rw - cw) \ 2: oy = (rh - ch) \ 2
        ' No moving ball to follow here: the kaleidoscope turns around the middle of the picture.
        ballX = SW \ 2: ballY = SH \ 2
        For y = 0 To SH - 1
            For x = 0 To SW - 1
                src(y, x) = raw(oy + y * ch \ SH, ox + (SW - 1 - x) * cw \ SW)
            Next
        Next
    Else
        Subject fr
    End If
End Sub

' Photo copies the picture you see (as 80 x 60 pixels) into the next of the four photo slots.
Sub TakePhoto()
    Dim x As Integer, y As Integer, a As Integer, b As Integer, c As Integer, d As Integer
    Dim px(59, 79) As Integer
    Dim s As Integer = ew \ 80
    Dim img As Integer = photo(photoN Mod 4)
    For y = 0 To 59
        For x = 0 To 79
            If cur = 6 Then
                px(y, x) = HexAt(x * 4 + 2, y * 4 + 2)
            Else
                a = dst(y * s, x * s): b = dst(y * s, x * s + 1): c = dst(y * s + 1, x * s): d = dst(y * s + 1, x * s + 1)
                px(y, x) = Mix(Mix(a, b, 128), Mix(c, d, 128), 128)
            End If
        Next
    Next
    SetImagePixels img, px
    photoN = photoN + 1
End Sub

Sub DrawPhotos()
    Dim k As Integer, n As Integer = Min(photoN, 4), x As Integer, y As Integer
    For k = 0 To n - 1
        x = 56 + k * 98: y = 346 + (k And 1) * 5
        SetAlpha 0.45
        Rect x + 4, y + 5, 90, 68, &H000000
        SetAlpha 1
        Rect x, y, 90, 68, &HF4F0E6
        DrawImage photo((photoN - 1 - k) Mod 4), x + 5, y + 5, 80, 60
        Rect x, y, 90, 3, &HFFFFFF
    Next
End Sub

' DrawView puts the effect picture into the mirror, cross-fading from the previous one.
Sub DrawView()
    Rect 0, 0, 640, 480, &H000000
    Rect 40, 40, 560, 420, &H0E081A
    If fade > 0 And prevImg <> 0 Then DrawImage prevImg, 40, 40, 560, 420
    If fade > 0 Then SetAlpha 1 - fade / 7
    If cur = 6 Then Hex ft Else DrawImage outImg(curImg), 40, 40, 560, 420
    SetAlpha 1
    If fade > 0 Then fade = fade - 1
End Sub

For i = 0 To 3
    photo(i) = CreateImage(80, 60)
Next
tInit = Timer
SceneInit
FxInit
UseRes Timer - tInit <= 0
Do
    t0 = Timer
    ' Without a clock (the gallery test, headless runs) the effects work at 160 x 120 to stay within the step budget.
    If lite And ms > 0 Then UseRes False
    If Not lite And ft = 1 And ms <= 0 Then UseRes True
    If KeyHit(KEY_1) Then SetEffect 1: auto = False
    If KeyHit(KEY_2) Then SetEffect 2: auto = False
    If KeyHit(KEY_3) Then SetEffect 3: auto = False
    If KeyHit(KEY_4) Then SetEffect 4: auto = False
    If KeyHit(KEY_5) Then SetEffect 5: auto = False
    If KeyHit(KEY_6) Then SetEffect 6: auto = False
    If KeyHit(KEY_SPACE) Then auto = Not auto: held = 0
    If KeyHit(KEY_F) Then frozen = Not frozen
    ' M prints the frame time of the current effect to the output (the timing test of the screenshot harness uses it).
    If KeyHit(KEY_M) Then Print names(cur - 1) & " " & CInt(ms * 10) & " tenths of ms"
    If KeyHit(KEY_C) Then
        If CamOn() Then CamOff Else If CamRequest(SW, SH) Then frozen = False
    End If
    If auto Then
        held = held + 1
        If held >= 210 Then SetEffect cur Mod 6 + 1: held = 0
    End If

    If Not frozen Then GrabSource: fr = fr + 1
    Select Case cur
        Case 1
            Kaleido ft
        Case 2
            Thermal
        Case 3
            Funhouse ft
        Case 4
            Slit ft
        Case 5
            Neon
    End Select
    If cur <> 6 Then SetImagePixels outImg(curImg), dst
    If KeyHit(KEY_P) Then TakePhoto

    DrawView
    DrawGlass ft
    DrawFrame ft, cur
    If CamOn() Then
        If CamFrame() > 0 Then DrawChips cur, names(cur - 1), auto, frozen, 2, ms Else DrawChips cur, names(cur - 1), auto, frozen, 1, ms
    Else
        DrawChips cur, names(cur - 1), auto, frozen, 0, ms
    End If
    DrawPhotos
    DrawGuide
    ms = (Timer - t0) * 1000
    ft = ft + 1
    Flip
    If ft = 1 And Not camAsked Then camAsked = True: If CamRequest(SW, SH) Then frozen = False
Loop Until KeyHit(KEY_ESCAPE)
