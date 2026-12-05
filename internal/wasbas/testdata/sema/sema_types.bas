Sub Take(x As Integer)
End Sub
Dim n As Integer
Dim s As String
Dim l As Long
Take "a" ' expect: WB2101 @6:6
Print s - 1 ' expect: WB2102 @7:9
Print -s ' expect: WB2103 @8:7
n = s ' expect: WB2104 @9:5
n = l ' expect: WB2105 @10:5
If s Then Print 1 ' expect: WB2106 @11:4
For s = 1 To 2 ' expect: WB2115 @12:5
Next
