Dim a As Integer
Dim a As Long ' expect: WB2002 @2:5
Print b ' expect: WB2001 @3:7
Const K = 1
K = 2 ' expect: WB2003 @5:1
a 1 ' expect: WB2004 @6:1
Sub S()
End Sub
Print S ' expect: WB2005 @9:7
Dim p As Pointy ' expect: WB2006 @10:10
GoTo Missing ' expect: WB2007 @11:6
Here:
Here: ' expect: WB2008 @13:1
Dim z ' expect: WB2009 @14:5
Dim n% As Integer ' expect: WB4001 @15:5
