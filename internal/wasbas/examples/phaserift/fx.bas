' Phase Rift — fx.bas: SIMD128 quantum horizon ribbon, popups, HUD, telemetry, overlays & spectrum.
Import state
Import entities
Import audio

Public Dim ribbon(255) As Single
Public Dim kernelMs As Integer

Sub IntegrateRibbon(seed As Double, bias As Single, keep As Single)
    Dim cell(255) As Single
    Dim i, pass As Integer
    For i = 0 To 255
        cell(i) = CSng((i - 128) * 0.009 + seed)
    Next
    ' Pure independent Single array traversal eligible for Release f32x4 SIMD128.
    For pass = 1 To 12
        For i = 0 To 255
            cell(i) = cell(i) * cell(i) - bias
        Next
    Next
    For i = 0 To 255
        ribbon(i) = ribbon(i) * keep + cell(i)
    Next
End Sub

Public Sub SolveRibbon(tm As Double, energy As Double)
    Dim stamp As Integer = Millisecs()
    Dim seed As Double = 0.018 * Sin(tm * 0.55)
    Dim bias As Single = CSng(1.68 + 0.26 * energy)
    IntegrateRibbon seed, bias, CSng(0)
    IntegrateRibbon seed + 0.004, bias, CSng(0.35)
    kernelMs = Millisecs() - stamp
End Sub

Public Sub DrawRibbon()
    Dim i, x0, y0, x1, y1, col As Integer
    col = PhaseAccent(phase)
    SetBlend 1
    SetAlpha 0.34
    For i = 0 To 254
        x0 = i * 5
        x1 = (i + 1) * 5
        y0 = CInt(618 + ClampD(CDbl(ribbon(i)), -1.5, 1.5) * 26.0)
        y1 = CInt(618 + ClampD(CDbl(ribbon(i + 1)), -1.5, 1.5) * 26.0)
        Line x0, y0, x1, y1, col
    Next
    SetBlend 0
    SetAlpha 1
End Sub

Public Sub DrawPopups(stepDt As Double)
    Dim i As Integer
    TextSize 15
    For i = 0 To MAX_POPUPS - 1
        If popLife(i) > 0 Then
            popLife(i) -= stepDt
            popY(i) -= stepDt * 38.0
            If popLife(i) > 0.02 Then
                SetAlpha QA(popLife(i))
                DrawText CInt(popX(i) - Len(popText(i)) * 4.2), CInt(popY(i)), popText(i), popCol(i)
            End If
        End If
    Next
    SetAlpha 1
End Sub

Public Sub DrawHUD(avgTxt As String, p95Ms As Integer, medMs As Integer)
    Dim i, prim, acc, resW, pCol As Integer
    Dim camTxt, simdTxt, phaseTxt As String
    prim = PhasePrimary(phase)
    acc = PhaseAccent(phase)
    phaseTxt = "SOLAR PHASE"
    If phase = 1 Then phaseTxt = "VOID PHASE"

    ' Top-left status cluster
    SetAlpha 0.56
    Rect 18, 16, 296, 86, RGB(8, 10, 22)
    SetAlpha 1
    Rect 18, 16, 5, 86, prim
    TextSize 18
    DrawText 34, 24, "PHASE RIFT", RGB(240, 248, 255)
    TextSize 12
    DrawText 174, 28, phaseTxt, prim
    DrawText 34, 52, "WAVE " & wave & "    x" & mult & " COMBO", acc
    For i = 0 To maxShield - 1
        If i < shield Then pCol = acc Else pCol = RGB(36, 46, 72)
        Rect 34 + i * 50, 76, 44, 10, pCol
    Next

    ' Top-right score & mode cluster
    SetAlpha 0.56
    Rect 966, 16, 296, 86, RGB(8, 10, 22)
    SetAlpha 1
    Rect 1257, 16, 5, 86, acc
    TextSize 20
    DrawText 984, 24, "SCORE  " & score, RGB(255, 244, 214)
    TextSize 12
    DrawText 984, 54, "BEST   " & bestScore, RGB(165, 190, 225)
    camTxt = "CHASE"
    If camMode = 1 Then camTxt = "COCKPIT"
    If camMode = 2 Then camTxt = "ORTHO"
    DrawText 984, 76, "CAM " & camTxt & "   GRAZE " & grazes & "   GATES " & gatesHit, acc

    ' Resonance / Overdrive bar
    SetAlpha 0.6
    Rect 450, 650, 380, 22, RGB(8, 10, 22)
    SetAlpha 1
    resW = CInt(372.0 * ClampD(resonance / 100.0, 0.0, 1.0))
    Rect 454, 654, resW, 14, prim
    Rect 450, 650, 380, 22, acc, False
    TextSize 12
    If resonance >= 100.0 Then
        DrawText 544, 632, "OVERDRIVE READY  [E / SHIFT]", RGB(125, 255, 235)
    Else
        DrawText 558, 632, "RESONANCE  " & CInt(resonance) & "%", RGB(180, 200, 230)
    End If

    ' Optional F Telemetry Panel (kept before DrawSpectrum so expect.log tail is invariant)
    If hud Then
        simdTxt = "SCALAR"
        If simdFlag Then simdTxt = "SIMD x4"
        SetAlpha 0.65
        Rect 18, 114, 340, 92, RGB(8, 10, 22)
        SetAlpha 1
        TextSize 13
        DrawText 30, 124, "CPU   avg " & avgTxt & " ms   p95 " & p95Ms & " ms", RGB(170, 255, 195)
        DrawText 30, 144, "FRAME median " & medMs & " ms   WASM " & simdTxt, acc
        DrawText 30, 164, "3D    " & bodyCount & " bodies   KILLS " & kills, RGB(225, 235, 250)
        DrawText 30, 184, "AUDIO M mute   V voice   C cam", RGB(225, 235, 250)
    End If
End Sub

Public Sub DrawTitleOverlay()
    Dim prim As Integer = PhasePrimary(phase)
    Dim acc As Integer = PhaseAccent(phase)
    SetAlpha 0.62
    Rect 310, 188, 660, 268, RGB(8, 10, 24)
    SetAlpha 1
    Rect 310, 188, 660, 268, acc, False
    TextSize 44
    DrawText 478, 214, "PHASE RIFT", prim
    TextSize 15
    DrawText 402, 272, "2D VECTOR INTERCEPTOR   x   3D CRYSTALLINE RIFT", acc
    TextSize 13
    DrawText 366, 314, "MATCH PHASE TO ABSORB ORBS & SURF 3D GATES", RGB(228, 238, 252)
    DrawText 366, 338, "GRAZE CLOSE TO CHARGE OVERDRIVE NOVA [E]", RGB(228, 238, 252)
    DrawText 346, 376, "MOVE: WASD / MOUSE   FIRE: CLICK / J   SHIFT: SPACE / R-CLICK", RGB(170, 196, 228)
    DrawText 378, 398, "CAM: C   STATS: F   MUTE: M   VOICE: V   PAUSE: P", RGB(170, 196, 228)
    TextSize 18
    DrawText 494, 424, "PRESS SPACE OR CLICK TO LAUNCH", RGB(255, 238, 175)
End Sub

Public Sub DrawStateOverlay()
    Dim msg As String = "PAUSED — PRESS P TO RESUME"
    If mode = 3 Then msg = "RIFT COLLAPSED — SCORE " & score & " — PRESS R OR SPACE"
    SetAlpha 0.68
    Rect 340, 286, 600, 96, RGB(8, 10, 24)
    SetAlpha 1
    Rect 340, 286, 600, 96, PhasePrimary(phase), False
    TextSize 22
    DrawText CInt(640 - Len(msg) * 6.2), 322, msg, RGB(255, 242, 210)
End Sub

' DrawSpectrum MUST remain the last draw call before Flip: emits 64 deterministic Rect calls.
Public Sub DrawSpectrum()
    Dim i, h, col As Integer
    Dim band As Double
    col = PhaseAccent(phase)
    SetAlpha 0.8
    For i = 0 To 31
        If i < 10 Then
            band = lvlBass
        ElseIf i < 22 Then
            band = lvlMid
        Else
            band = lvlAir
        End If
        h = 4 + CInt(ClampD(band * 46.0 + Abs(Sin(t * 4.5 + i * 0.45)) * 10.0, 0.0, 36.0))
        Rect 384 + i * 16, 712 - h, 11, h, col
        Rect 384 + i * 16, 709 - h, 11, 2, PhasePrimary(phase)
    Next
    SetAlpha 1
End Sub
