' ai_tools: the Tool Sub declaration rules WB2610-WB2619, WB3205
Enum Dir
    North
    South
End Enum
Class Holder
    ' A tool inside a class.
    Public Tool Sub Inside()  ' expect: WB2610 @8:12
    End Sub
End Class
' Opens a door or a box.
Tool Function Bad() As Integer  ' expect: WB2610 @12:1
    Return 1
End Function
' Takes arrays, objects and ByRef values.
Tool Sub Types(a() As Integer, ByRef b As Integer, c As Holder, ParamArray d() As String)  ' expect: WB2611 @16:16, WB2611 @16:38, WB2611 @16:52, WB2611 @16:76
End Sub
' Ranges only work on numbers.
' speed [9 To 1]: reversed range
' name [1 To 2]: a string with a range
' speed2 [0 To 9]: fine
Tool Sub Ranges(speed As Integer, name As String, speed2 As Double)  ' expect: WB2615 @22:17, WB2615 @22:35
End Sub
' Two with one name.
Tool Sub Twice(a As String)
End Sub
' Two with one name.
Tool Sub TWICE(a As Integer)  ' expect: WB2616 @28:10
End Sub
' Words must be literals of 1 to 40 characters.
Tool Sub Words(a As String) When "ok", "", "   ", Chr(65), "this word is much too long to be a trigger word at all"  ' expect: WB2618 @31:40, WB2618 @31:44, WB2618 @31:51, WB2618 @31:60
End Sub
' Too many words.
Tool Sub Many(a As String) When "a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8", "a9", "a10", "a11", "a12", "a13", "a14", "a15", "a16", "a17", "a18", "a19", "a20", "a21", "a22", "a23", "a24", "a25"  ' expect: WB2618 @34:192
End Sub
' Words that are fine, and a Sub without Tool.
Sub Plain(a As String) When "x"  ' expect: WB2619 @37:24
End Sub
Tool Sub NoDoc(a As String)  ' expect: WB3205 @39:10
End Sub
' Good tool with a direction, a range and an optional value.
' dir: the direction
' warp [0 To 9]: the warp factor
Tool Sub Good(dir As Dir, warp As Integer, Optional note As String = "") When "go", "fly"
End Sub
