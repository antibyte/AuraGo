' Phase Rift — fx.bas: SIMD128 quantum horizon ribbon, popups, HUD, telemetry, overlays & spectrum.
Import state
Import entities
Import audio
Import world
Import sprites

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
        x0 = 26 + i
        x1 = 27 + i
        y0 = CInt(219 + ClampD(CDbl(ribbon(i)), -1.5, 1.5) * 7.0)
        y1 = CInt(219 + ClampD(CDbl(ribbon(i + 1)), -1.5, 1.5) * 7.0)
        Line x0, y0, x1, y1, col
    Next
    SetBlend 0
    SetAlpha 1
End Sub

' Project two light sources on the rim, so the halos stay with the
' moving gate even during a camera change or a split-second phase swap.
Public Sub DrawFlightLights()
    Dim i, s, img, x, y As Integer
    Dim z, reach, size, stretch As Double
    SetBlend 1
    For i = 0 To MAX_GATES-1
        If gOnScreen(i) Then
            img = haloSolar : reach = 2.61
            If gPhase(i) = 1 Then
                img = haloVoid : reach = 3.43
            End If
            size = 0.45 + 24/(4-gZ(i)) + 0.33*beat
            For s = -1 To 1 Step 2
                CameraProject cam,Q(gX(i)+s*reach),Q(gY(i)),Q(gZ(i))
                x = CInt(ProjectedX()) : y = CInt(ProjectedY())
                SetAlpha 0.95
                DrawSprite img,x,y,0,Q(size)
                Line x-5,y,x+5,y,&HC3DBFF
                Circle x,y,2,&HDDF8FF
            Next
        End If
    Next
    If camMode <> 2 Then
        stretch = 0.024 + phaseFlash*0.095 + overdriveT*0.3
        For i = 0 To 39
            z = (i*163 + t*speed*5)
            z = z - Int(z/100)*100
            z = z*z*0.0001
            x = CInt((180 + i*57 Mod 760)*z)
            If i Mod 2 = 0 Then x = -x
            y = CInt((72 + i*53 Mod 670)*z)
            SetAlpha QA(z*0.64)
            Line 640+x,270+y,640+x+CInt(x*stretch),270+y+CInt(y*stretch),PhaseAccent(phase)
        Next
    End If
    SetAlpha 1
    SetBlend 0
End Sub

Public Sub DrawPopups(stepDt As Double)
    Dim i As Integer
    TextSize 18
    For i = 0 To MAX_POPUPS - 1
        If popLife(i) > 0 Then
            popLife(i) -= stepDt
            popY(i) -= stepDt * 38.0
            If popLife(i) > 0.02 Then
                SetAlpha QA(popLife(i)*1.6)
                DrawText CInt(popX(i) - Len(popText(i)) * 5.3), CInt(popY(i)+2), popText(i), &H070B23
                DrawText CInt(popX(i) - Len(popText(i)) * 5.3), CInt(popY(i)), popText(i), popCol(i)
            End If
        End If
    Next
    SetAlpha 1
End Sub

Sub Slab(x As Integer, y As Integer, w As Integer, h As Integer, col As Integer)
    Rect x+12,y,w-24,h,col
    Triangle x+12,y,x+12,y+h,x,y+h,col
    Triangle x+w-12,y,x+w,y,x+w-12,y+h,col
End Sub

Sub KeyHint(x As Integer, y As Integer, keys As String, label As String)
    TextSize 19
    DrawText x,y,keys,&H6AF8FF
    DrawText x,y+27,label,&HF2F5FF
End Sub

Public Sub DrawTitleOverlay()
    Dim i, x, y As Integer
    SetBlend 1
    For i = 0 To 36
        x = CInt(1280 - ((i*307 + CInt(t*410)) Mod 1280))
        y = CInt((i*193) Mod 466 + (1280-x)*0.185)
        If x > 666 AndAlso y < 593 Then
            SetAlpha QA(0.13+0.19*Sin(i)*Sin(i))
            Line x,y,x+16+i Mod 8,y-5,&H8FDEFF
        End If
    Next
    SetBlend 0
    SetAlpha 1
    TextSize 18
    DrawText 117,124,"S T A R L I N G   /   A R C A D E",&H90DAFF
    Slab 66,477,391,62,&H62ECFF
    Slab 70,481,383,54,&H09132D
    TextSize 23
    DrawText 99,496,"SPACE  /  CLICK TO LAUNCH",&HFAFFFF
    SetAlpha QA(0.44 + beat*0.55)
    For i = 0 To 2
        Slab 462+i*16,477,24,62,&H72EEFF
    Next
    SetAlpha 1
    TextSize 17
    If bestScore > 0 Then DrawText 82,561,"RECORD    " & bestScore,&HFFD88B
    Line 72,611,1208,611,&H324069
    KeyHint 80,635,"WASD / MOUSE","STEER"
    KeyHint 280,635,"J / CLICK","FIRE"
    KeyHint 472,635,"SPACE / RMB","SWITCH PHASE"
    KeyHint 696,635,"E / SHIFT","OVERDRIVE"
    KeyHint 888,635,"C / P","CAM / PAUSE"
    If muted Then
        KeyHint 1090,635,"M","UNMUTE"
    Else
        KeyHint 1090,635,"M","MUTE"
    End If
End Sub

Function Padded(v As Integer) As String
    Dim s As String = Trim(Str(v))
    Do While Len(s) < 7
        s = "0" & s
    Loop
    Return s
End Function

Public Sub DrawHUD(avgTxt As String, p95Ms As Integer, medMs As Integer)
    Dim i, prim, col, x As Integer
    Dim label As String = "SOLAR"
    Dim accel As String = "SCALAR"
    If simdFlag Then accel = "SIMD x4"
    If phase = 1 Then label = "VOID"
    prim = PhasePrimary(phase)
    SetAlpha 0.79
    Slab 20,19,270,82,&H040921
    Slab 977,19,281,82,&H040921
    SetAlpha 1
    TextSize 26
    If phase = 0 Then
        Circle 59,47,10,prim,False
        Circle 59,47,5,prim
    Else
        Triangle 47,47,59,35,71,47,prim
        Triangle 47,47,59,59,71,47,prim
    End If
    DrawText 85,32,label,prim
    TextSize 16
    DrawText 182,40,"WAVE " & wave,&HF0F6FF
    For i = 0 To maxShield-1
        If shield > i Then col = prim Else col = &H404776
        x = 40+i*46
        Slab x,74,50,12,col
    Next
    TextSize 32
    DrawText 1009,28,Padded(score),&HFFFFFF
    TextSize 23
    DrawText 1172,34,"x" & mult,prim
    TextSize 16
    DrawText 1007,71,"BEST  " & Padded(bestScore),&HA9BFE7
    If muted Then DrawText 1181,71,"MUTE",&HFFCE87

    SetAlpha 0.84
    Slab 443,654,394,48,&H040921
    SetAlpha 1
    TextSize 16
    If resonance >= 100 Then
        DrawText 515,658,"[ E ]    OVERDRIVE READY",&HFFFFFF
    Else
        DrawText 558,658,"RESONANCE   " & CInt(resonance) & "%",&HFFFFFF
    End If
    For i = 0 To 19
        col = &H343F5D
        If resonance >= (i+1)*5 Then col = prim
        Rect 470+i*17,683,14,7,col
    Next
    If t < 5 AndAlso mode = 1 Then
        SetAlpha QA(Min(1,5-t)*0.88)
        Slab 401,26,478,45,&H050923
        TextSize 18
        DrawText 426,38,"MATCH GATES AND ORBS    [SPACE]  SWAP",&HFBFCFF
        SetAlpha 1
    End If
    If hud Then
        SetAlpha 0.88
        Rect 18,114,328,171,&H060A21
        SetAlpha 1
        TextSize 15
        DrawText 28,126,"CPU " & avgTxt & "ms    FRAME " & medMs & "ms   P95 " & p95Ms,&HACD6FF
        DrawText 28,148,accel & "    " & bodyCount & " BODIES   " & kills & " KILLS",&HFFFFFF
        DrawText 28,170,grazes & " GRAZES    " & gatesHit & " GATES",&HFFFFFF
        DrawText 28,191,"[C] CAM  [M] MIX  [V] VOICE",&HACD6FF
    End If
End Sub

Public Sub DrawStateOverlay()
    SetAlpha 0.52
    Rect 0,0,SW,SH,&H03041C
    SetAlpha 0.97
    Slab 325,239,630,236,&H070B24
    SetAlpha 1
    Slab 376,240,535,6,PhasePrimary(phase)
    TextSize 48
    If mode = 2 Then
        DrawText 557,278,"PAUSED",&HFFFFFF
        TextSize 20
        DrawText 458,356,"[P] RESUME       [R] NEW FLIGHT",&H8CEEFF
        DrawText 472,398,"[F] STATS    [V] PILOT VOICE",&HCCCDEF
    Else
        DrawText 450,278,"RIFT COLLAPSED",&HFFFFFF
        TextSize 21
        DrawText 443,352,"SCORE " & Padded(score) & "     BEST " & Padded(bestScore),&HFFDC85
        DrawText 464,400,"SPACE  /  CLICK TO TRY AGAIN",&H83F5FF
    End If
End Sub

Public Sub DrawSpectrum()
    Dim i, h As Integer
    Dim band As Double
    For i = 0 To 31
        band = lvlAir
        If i < 22 Then band = lvlMid
        If i < 10 Then band = lvlBass
        h = 2 + CInt(band*30 + Abs(Sin(t*4.5+i*0.45))*5)
        Rect 28+i*9,272-h,6,h,PhaseAccent(phase)
        Rect 28+i*9,269-h,6,2,PhasePrimary(phase)
    Next
End Sub
