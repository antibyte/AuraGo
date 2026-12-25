' EISENFLUT - save.bas: campaign progress, medals, best scores, metal, upgrades, options and statistics as one
' versioned text "key=value;..." in SaveData. Unknown keys are ignored and every value is clamped.
Import state
Import maths
Public Dim svOpen As Integer = 1 ' highest unlocked mission
Public Dim svMetal As Integer
Public Dim svDebug As Boolean ' set only by hand in a test store: F8 then damages every enemy target
Public Dim svMedal(6), svBest(6) As Integer
Public Dim svStat(4) As Integer ' drones, walkers, seconds, shots, hits

' Num reads entry i of a comma list, clamped; a missing or broken entry gives the fallback.
Function Num(parts() As String, i As Integer, lo As Double, hi As Double, fallback As Double) As Double
    If i > UBound(parts) OrElse parts(i) = "" Then Return fallback
    Return Clamp(Val(parts(i)), lo, hi)
End Function

Public Sub SaveLoad()
    Dim entries() As String = Split(LoadData("eisenflut"), ";")
    Dim i, k As Integer
    For i = 0 To UBound(entries)
        Dim eq As Integer = InStr(entries(i), "=")
        If eq < 2 Then Continue For
        Dim v() As String = Split(Mid(entries(i), eq + 1), ",")
        Select Case Left(entries(i), eq - 1)
            Case "open": svOpen = CInt(Num(v, 0, 1, 6, 1))
            Case "metal": svMetal = CInt(Num(v, 0, 0, 1000000, 0))
            Case "debug": svDebug = Num(v, 0, 0, 1, 0) = 1
            Case "medal"
                For k = 1 To 6
                    svMedal(k) = CInt(Num(v, k - 1, 0, 3, 0))
                Next
            Case "best"
                For k = 1 To 6
                    svBest(k) = CInt(Num(v, k - 1, 0, 100000000, 0))
                Next
            Case "up"
                For k = 0 To 5
                    up(k) = CInt(Num(v, k, 0, 3, 0))
                Next
            Case "stat"
                For k = 0 To 4
                    svStat(k) = CInt(Num(v, k, 0, 1000000000, 0))
                Next
            Case "opt"
                lang = CInt(Num(v, 0, 0, 1, 0)) : hard = CInt(Num(v, 1, 0, 2, 1)) : quality = CInt(Num(v, 2, 0, 3, 2))
                vMusic = Num(v, 3, 0, 1, 0.7) : vSfx = Num(v, 4, 0, 1, 0.8) : voiceOn = Num(v, 5, 0, 1, 1) = 1
                aimSpeed = Num(v, 6, 0.5, 2, 1) : flipY = Num(v, 7, 0, 1, 0) = 1
        End Select
    Next
End Sub

Public Sub SaveGame()
    Dim medal, best, ups, stat As String : Dim k As Integer
    For k = 0 To 5
        medal &= svMedal(k + 1) & "," : best &= svBest(k + 1) & "," : ups &= up(k) & ","
    Next
    For k = 0 To 4
        stat &= svStat(k) & ","
    Next
    SaveData "eisenflut", "v=1;open=" & svOpen & ";metal=" & svMetal & ";debug=" & If(svDebug, 1, 0) & ";medal=" & medal & ";best=" & best & _
        ";up=" & ups & ";stat=" & stat & ";opt=" & lang & "," & hard & "," & quality & "," & Format(vMusic, "F1") & "," & Format(vSfx, "F1") & "," & _
        If(voiceOn, 1, 0) & "," & Format(aimSpeed, "F1") & "," & If(flipY, 1, 0)
End Sub

' SaveReset forgets the campaign; the options stay.
Public Sub SaveReset()
    Dim k As Integer : svOpen = 1 : svMetal = 0
    For k = 0 To 5
        svMedal(k + 1) = 0 : svBest(k + 1) = 0 : up(k) = 0
    Next
    For k = 0 To 4
        svStat(k) = 0
    Next
    SaveGame
End Sub
