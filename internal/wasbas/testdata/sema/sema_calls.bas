Sub Two(a As Integer, b As Integer)
End Sub
Sub Opt(Optional a As Integer = 1, b As Integer) ' expect: WB2012 @3:36
End Sub
Sub NoDef(Optional c As Integer) ' expect: WB2013 @5:20
End Sub
Sub Ref(ByRef r As Long)
End Sub
Dim n As Integer
Two 1 ' expect: WB2010 @10:1
Print Len(1, 2, 3) ' expect: WB2010 @11:7
Print Abs("x") ' expect: WB2011 @12:7
Ref n ' expect: WB2015 @13:5
Static s As Integer ' expect: WB2016 @14:1
Input 1 + n ' expect: WB2014 @15:7
