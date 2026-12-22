' P4a syntax errors: WB1031, WB1032 and the Part 0 section 4.1 words
Type Pt
    X As Double
    Inherits Base ' expect: WB1031 @4:5
    Implements IShape ' expect: WB1031 @5:5
    Print 1 ' expect: WB1031 @6:5
End Type
Sub Nudge(dx As Integer, dy As Integer)
End Sub
Nudge(dx:=1, 2) ' expect: WB1032 @10:14
Nudge dx:=1, 2 ' expect: WB1032 @11:14
Dim n As Integer
SyncLock n ' expect: WB4001 @13:1
Structure S ' expect: WB4001 @14:1
Module M ' expect: WB4001 @15:1
WithEvents w As Integer ' expect: WB4001 @16:1
Friend Sub S1() ' expect: WB4001 @17:1
End Sub
Shadows Sub S2() ' expect: WB4001 @19:1
End Sub
Overloads Sub S3() ' expect: WB4001 @21:1
End Sub
NotOverridable Sub S4() ' expect: WB4001 @23:1
End Sub
WriteOnly Dim k As Integer ' expect: WB4001 @25:1
Sub OnTick() Handles Clock.Tick ' expect: WB4001 @26:14
End Sub
