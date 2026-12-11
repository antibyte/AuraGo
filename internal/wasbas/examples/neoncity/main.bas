' Neon City
' ----------------------------------------------------------------------------
' Shows: 576 towers in one built mesh (CreateMesh, AddVertex, AddTriangle) with
' a SetPixel window texture as colour and emissive map, wet streets, neon signs,
' blinking aviation lights, neon outlines and billboards, a night WorldSky with
' haze, strong bloom, 3,200 star points, 61 flying cars with particle trails,
' rain from a streak sprite, and looping and positional sound. Six modules;
' the camera moves without Sin or Cos.
'
' A 60 s flyover rises from a skyline approach to the main avenue, races under the
' traffic lanes while a police cruiser crosses with its siren, climbs along a
' tower's windows and sweeps over the roofs. C switches to free flight: W A S D
' fly, Q E sink and rise, the arrow keys or a drag look around, Shift is fast.
' F shows the frame times, Esc quits.
Import city
Import air
Import traffic
Import skyline
Import flight

Dim st, dt, hintT As Double
Dim hud As Boolean
Dim t0, t1, tick, ringAt, cpuSum, mx, my, lastMX, lastMY As Integer
Dim cpuRing(63) As Integer
Dim frmRing(63) As Integer
Dim cpuHist(99) As Integer
Dim frmHist(99) As Integer

' Sample keeps the CPU and frame times (ms) of the last 64 frames in rings with histograms.
Sub Sample(cpu As Integer, frm As Integer)
    Dim j As Integer = ringAt Mod 64
    If ringAt >= 64 Then
        cpuSum -= cpuRing(j)
        cpuHist(cpuRing(j)) -= 1
        frmHist(frmRing(j)) -= 1
    End If
    cpuRing(j) = Max(0, Min(99, cpu))
    frmRing(j) = Max(0, Min(99, frm))
    cpuSum += cpuRing(j)
    cpuHist(cpuRing(j)) += 1
    frmHist(frmRing(j)) += 1
    ringAt += 1
End Sub

' Quantile is the smallest ms value that at least q percent of the sampled frames do not exceed.
Function Quantile(hist() As Integer, q As Integer) As Integer
    Dim n As Integer = Min(ringAt, 64)
    Dim acc, v As Integer
    For v = 0 To 99
        acc += hist(v)
        If acc * 100 >= q * n Then Return v
    Next
    Return 99
End Function

' Tenths writes sum / n with one decimal, from integers only.
Function Tenths(sum As Integer, n As Integer) As String
    Dim v As Integer
    If n = 0 Then Return "0.0"
    v = (sum * 10 + n \ 2) \ n
    Return (v \ 10) & "." & (v Mod 10)
End Function

' Titles: the title card at the bottom left, from 0.8 s to 6.5 s.
Sub Titles()
    Dim a As Double = Min(1.0, Max(0.0, st - 0.8)) * Min(1.0, Max(0.0, 6.5 - st))
    If a <= 0 Then Exit Sub
    SetAlpha a
    TextSize 34
    DrawText 64, 612, "NEON CITY", RGB(120, 236, 255)
    TextSize 14
    DrawText 66, 654, buildings & " towers    " & (CARS + 1) & " flying cars    5,460 raindrops    one wet night", RGB(214, 170, 236)
    SetAlpha 1
End Sub

' Label shows the flyover's clock (from integers) or FREE FLIGHT at the top right.
Sub Label()
    Dim s As Integer = CInt(Int(st - Int(st / LOOPLEN) * LOOPLEN))
    Dim txt As String = "FLYOVER   0:" & s
    If s < 10 Then txt = "FLYOVER   0:0" & s
    If freeMode Then txt = "FREE FLIGHT"
    SetAlpha 0.5
    Rect 1060, 20, 196, 34, RGB(8, 4, 16)
    SetAlpha 1
    TextSize 14
    DrawText 1074, 29, txt, RGB(120, 230, 255)
End Sub

' Panel is the F key's frame-time panel (P6 Part 0 section 10.3).
Sub Panel()
    SetAlpha 0.6
    Rect 16, 16, 392, 96, RGB(8, 6, 14)
    SetAlpha 1
    TextSize 14
    DrawText 28, 26, "CPU     avg " & Tenths(cpuSum, Min(ringAt, 64)) & " ms    p95 " & Quantile(cpuHist, 95) & " ms", RGB(170, 255, 190)
    DrawText 28, 46, "FRAME   median " & Quantile(frmHist, 50) & " ms", RGB(170, 255, 190)
    DrawText 28, 66, "CARS    " & (CARS + 1) & "    WHOOSHES " & whooshes, RGB(220, 230, 245)
    DrawText 28, 86, "RAIN    " & Min(rainCount, 5460) & " drops    TOWERS " & buildings, RGB(220, 230, 245)
End Sub

' DrawOverlay is the 2D layer: the title card, the controls hint for five seconds (top in the flyover,
' bottom in free flight), the clock and the F panel.
Sub DrawOverlay()
    Dim a As Double = Min(1.0, Max(0.0, 5 - hintT))
    Dim y As Double = 30
    Dim hint As String = "C free flight      W A S D Q E fly      ARROWS or DRAG look      SHIFT fast      F stats      ESC quit"
    If freeMode Then y = 688 Else Titles
    If a > 0 Then
        SetAlpha a * 0.45
        Rect 0, y - 12, 1280, 40, RGB(0, 0, 0)
        SetAlpha a
        TextSize 15
        DrawText 640 - Len(hint) * 4.1, y, hint, RGB(236, 220, 255)
        SetAlpha 1
    End If
    Label
    If hud Then Panel
End Sub

' The show: build once, then one frame per Flip until Esc. A frame's CPU time runs from the end of
' Flip to the end of the 2D layer (section 10.3).
Screen 1280, 720
BuildCity
BuildSkyline
BuildAir
MakeCamera
BuildTraffic
StartAmbience cam
Do
    If KeyHit(KEY_ESCAPE) Then End
    tick = Millisecs()
    Sample t1 - t0, tick - t0
    t0 = tick
    dt = Min(0.05, DeltaTime())
    st += dt
    hintT += dt
    mx = MouseX()
    my = MouseY()
    If KeyHit(KEY_F) Then hud = Not hud
    If KeyHit(KEY_C) Then
        If freeMode Then freeMode = False Else EnterFree
        hintT = 0
    End If
    If freeMode Then
        FlyFree dt, mx - lastMX, my - lastMY, MouseDown(1)
    Else
        Flyover st
    End If
    lastMX = mx
    lastMY = my
    UpdateSkyline st
    UpdateTraffic st, camX, camY, camZ
    UpdateRain camX + velX * 0.5, camY, camZ + velZ * 0.5, dt
    PositionEntity stars, camX, camY, camZ
    RenderWorld cam
    DrawOverlay
    t1 = Millisecs()
    Flip
Loop
