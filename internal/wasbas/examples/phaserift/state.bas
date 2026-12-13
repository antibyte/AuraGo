' Phase Rift — state.bas: constants, deterministic LCG, quantization, game state and popups.
Public Const SW = 1280
Public Const SH = 720
Public Const PI = 3.14159265358979
Public Const D2R = 0.0174532925199433
Public Const MAX_ENEMIES = 8
Public Const MAX_GATES = 4
Public Const MAX_BOLTS = 12
Public Const MAX_SHARDS = 20
Public Const MAX_ORBS = 10
Public Const MAX_POPUPS = 12

Public Dim rng As Integer = 73917
Public Dim mode As Integer ' 0=Title, 1=Play, 2=Pause, 3=GameOver
Public Dim phase As Integer ' 0=Solar (gold), 1=Void (cyan)
Public Dim score, bestScore, combo, mult, wave, kills, grazes, gatesHit As Integer
Public Dim shield, maxShield As Integer
Public Dim resonance, speed, t, dt, comboT, phaseFlash, phaseCD, hitFlash, shake, overdriveT As Double
Public Dim camMode As Integer ' 0=Chase, 1=Cockpit, 2=Iso Ortho
Public Dim hud, muted, voiceOn, simdFlag As Boolean
Public Dim lockIdx As Integer = -1

Public Dim shipX As Double = 640
Public Dim shipY As Double = 540
Public Dim shipVX, shipVY As Double
Public Dim aimX As Double = 640
Public Dim aimY As Double = 280
Public Dim shipWorldX, shipWorldY, fireCD, invulnT As Double
Public Dim lvlRms, lvlBass, lvlMid, lvlAir As Double
Public Dim bodyCount As Integer

Public Dim popText(11) As String
Public Dim popX(11), popY(11), popLife(11) As Double
Public Dim popCol(11) As Integer
Dim popHead As Integer

Public Sub ResetRNG()
    rng = 73917
End Sub

Public Function NextRandom(span As Integer) As Integer
    rng = rng * 1103515245 + 12345
    Return ((rng \ 65536) And 32767) Mod span
End Function

Public Function Q(v As Double) As Double
    Return CInt(v * 1000.0) / 1000.0
End Function

Public Function QA(a As Double) As Double
    Return CInt(Max(0.0, Min(1.0, a)) * 100.0) / 100.0
End Function

Public Function ClampD(v As Double, lo As Double, hi As Double) As Double
    Return Max(lo, Min(hi, v))
End Function

Public Function PhasePrimary(p As Integer) As Integer
    If p = 0 Then Return RGB(255, 171, 53)
    Return RGB(37, 235, 255)
End Function

Public Function PhaseAccent(p As Integer) As Integer
    If p = 0 Then Return RGB(255, 230, 160)
    Return RGB(162, 202, 255)
End Function

Public Function MixCol(c1 As Integer, c2 As Integer, f As Double) As Integer
    Dim k As Double = ClampD(f, 0.0, 1.0)
    Dim s As Double = 1.0 - k
    Return RGB(CInt((c1 \ 65536) * s + (c2 \ 65536) * k), CInt(((c1 \ 256) Mod 256) * s + ((c2 \ 256) Mod 256) * k), CInt((c1 Mod 256) * s + (c2 Mod 256) * k))
End Function

Public Sub LoadBest()
    Dim raw As String = LoadData("best")
    If raw <> "" Then bestScore = Max(0, CInt(Val(raw)))
End Sub

Public Sub SaveBest()
    If score > bestScore Then bestScore = score
    If bestScore > 0 Then SaveData "best", Trim(Str(bestScore))
End Sub

Public Sub AddScore(pts As Integer)
    score += pts * mult
    If score > bestScore Then bestScore = score
End Sub

Public Sub BumpCombo(amount As Integer)
    combo += amount
    comboT = 4.5
    mult = Min(8, 1 + combo \ 4)
End Sub

Public Sub SpawnPopup(x As Double, y As Double, txt As String, col As Integer)
    Dim i, j As Integer
    ' Put fresh labels above the flight path and lift overlapping messages.
    x = ClampD(x, 100, SW-100)
    If Abs(x-shipX) < 115 AndAlso Abs(y-shipY) < 78 Then y = shipY-77
    For j = 0 To 3
        For i = 0 To MAX_POPUPS - 1
            If popLife(i) > 0.18 AndAlso Abs(x-popX(i)) < 166 AndAlso Abs(y-popY(i)) < 22 Then y = popY(i)-23
        Next
    Next
    popText(popHead) = txt
    popX(popHead) = x
    popY(popHead) = Max(110,y)
    popLife(popHead) = 0.95
    popCol(popHead) = col
    popHead = (popHead + 1) Mod MAX_POPUPS
End Sub

Public Sub ResetGameState()
    Dim i As Integer
    ResetRNG
    popHead = 0
    t = 0
    phase = 0
    score = 0
    combo = 0
    comboT = 0
    mult = 1
    wave = 1
    kills = 0
    grazes = 0
    gatesHit = 0
    maxShield = 5
    shield = maxShield
    resonance = 35
    speed = 32.0
    phaseFlash = 0
    phaseCD = 0
    hitFlash = 0
    shake = 0
    overdriveT = 0
    lockIdx = -1
    shipX = 640
    shipY = 540
    shipVX = 0
    shipVY = 0
    aimX = 640
    aimY = 280
    shipWorldX = 0
    shipWorldY = 2.43
    fireCD = 0
    invulnT = 1.0
    For i = 0 To MAX_POPUPS - 1
        popLife(i) = 0
    Next
End Sub
