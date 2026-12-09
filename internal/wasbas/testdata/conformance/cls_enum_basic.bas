' cls_enum_basic: enum members count up from 0 or a given value, print as numbers and compare within the enum
Enum Level
    Low
    Medium = 5
    High
    Top = 20
End Enum
Class Gauge
    Public Title As String
    Public Lvl As Level
    Function Describe() As String
        If Lvl = Level.Low Then Return Title & " is low"
        If Lvl < Level.High Then Return Title & " is below high"
        Return Title & " is " & Lvl
    End Function
End Class
Print Level.Low; Level.Medium; Level.High; Level.Top
Print "high=" & Level.High
Dim lv As Level = Level.Medium
Print "lv=" & lv & " eq " & (lv = Level.Medium) & " ne " & (lv <> Level.High) & " lt " & (lv < Level.High) & " ge " & (lv >= Level.Top)
Dim g As New Gauge
g.Title = "g"
Print g.Describe() & " / default " & g.Lvl
g.Lvl = Level.Medium
Print g.Describe()
g.Lvl = Level.Top
Print g.Describe()
Dim ls(2) As Level
ls(1) = Level.High
Print "array " & ls(0) & " " & ls(1) & " " & ls(2)
lv = ls(1)
Print "copied " & lv & " " & (lv = Level.High)
