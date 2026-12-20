' PULSE 128 / measure complete frames, including drawing and the Flip wait.
Import engine

Const TARGET_FPS = 60
Public Dim strands As Integer = 64
Public Dim automatic As Boolean
Public Dim fps, rate, tenths As Integer
Dim samples, elapsed, spent, busy, misses, previousFPS As Integer

' Zero selects automatic load. The two fixed loads keep the original benchmark.
Public Sub SelectLoad(fixedBanks As Integer)
    automatic = (fixedBanks = 0)
    If automatic Then
        banks = 32
        strands = 128
    Else
        banks = fixedBanks
        strands = 64
    End If
    samples = 0
    elapsed = 0
    spent = 0
    busy = 0
    misses = 0
    previousFPS = 0
    fps = 0
End Sub

Public Sub MeasureFrame(ms As Integer, drawMs As Integer)
    samples += 1
    elapsed += ms
    spent += kernelMs
    busy += drawMs
    If elapsed < 300 OrElse samples < 3 Then Return

    fps = CInt(samples * 1000.0 / elapsed)
    rate = CInt(samples * banks * 1048.576 / elapsed)
    tenths = CInt(spent * 10.0 / samples)
    Dim spare As Boolean = busy / samples < 0.8 * (1000.0 / TARGET_FPS)
    samples = 0
    elapsed = 0
    spent = 0
    busy = 0

    ' Wait for two slow windows so a single long frame cannot lower quality.
    If Not automatic OrElse fps >= TARGET_FPS Then
        misses = 0
        Return
    End If
    misses += 1
    If misses < 2 Then Return
    misses = 0

    ' Spend less on supersampling before thinning the visible sculpture.
    If banks > 1 Then
        If fps < 45 Then
            banks = CInt(Max(1, banks \ 4))
        Else
            banks = banks \ 2
        End If
    ElseIf strands > 8 Then
        ' If thinning made no difference and drawing takes under 80% of the
        ' frame budget, the display may be limiting Flip. Keep the detail.
        If previousFPS > 0 AndAlso spare AndAlso Abs(fps - previousFPS) <= 1 Then Return
        previousFPS = fps
        Dim desired As Double = Min(strands - 4, strands * fps / TARGET_FPS)
        strands = CInt(Max(8, Max(strands / 2, desired)))
    End If
End Sub
