' audio.bas - approximate the three SID voices with WasBas synth channels.
Import Board

Dim sounding(2) As Integer, params(2) As Integer

Public Sub UpdateSound()
    Dim j As Integer, k As Integer, ctrl As Integer, freq As Integer, vol As Integer
    Dim stamp As Integer, wave As String, note As Double
    vol = sid(24) And 15
    For j = 0 To 2
        k = 7 * j
        ctrl = sid(k + 4)
        freq = sid(k) + sid(k + 1) * 256
        stamp = ctrl + 256 * vol
        If (ctrl And 1) = 0 Or ctrl < 16 Or vol = 0 Or freq < 140 Then freq = 0
        If sounding(j) <> freq Or params(j) <> stamp Then
            If sounding(j) > 0 Then SynthStop j + 1
            sounding(j) = freq
            params(j) = stamp
            If freq > 0 Then
                wave = "triangle"
                If (ctrl And 32) <> 0 Then wave = "saw"
                If (ctrl And 64) <> 0 Then wave = "square"
                If (ctrl And 128) <> 0 Then wave = "noise"
                SynthPatch j + 1, wave
                SynthEnvelope j + 1, 3 + 4 * (sid(k+5) \ 16), 25 + 8 * (sid(k+5) And 15), (sid(k+6) \ 16) / 15.0, 30 + 20 * (sid(k+6) And 15)
                note = 69 + 12 * Log(freq * 985248.0 / 16777216.0 / 440.0) / Log(2.0)
                SynthNote j + 1, Max(0.0, Min(127.0, note)), 0, vol / 60.0
            End If
        End If
    Next
End Sub
