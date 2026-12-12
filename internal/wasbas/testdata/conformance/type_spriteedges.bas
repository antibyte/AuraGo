' Rotated, mirrored transparent frames share only a texel edge.
Dim checkIndex As Integer
Dim stencil As Integer = CreateImage(8,4)
SetFrames stencil, 4, 4
SetPixel stencil,1,1,1
SetPixel stencil,6,1,1
Dim leftTile As New Sprite2D(stencil,120.7,81.1)
Dim rightTile As New Sprite2D(stencil,120.7,81.1)
rightTile.Frame = 1
leftTile.Scale(-2,3)
rightTile.Scale(-2,3)
Dim deg As Integer
For deg = 0 To 359 Step 13
    leftTile.Rotate(deg)
    rightTile.Rotate(deg)
    Check(Not leftTile.Hits(rightTile) AndAlso Not rightTile.Hits(leftTile))
Next
leftTile.Warp(1,2,-1)
rightTile.Warp(1,2,-1)
Check(Not leftTile.Hits(rightTile) AndAlso Not rightTile.Hits(leftTile))
rightTile.Frame = 0
Check(leftTile.Hits(rightTile) AndAlso leftTile.Hits(leftTile))
Print "sprite edge checks complete"

Sub Check(ok As Boolean)
    checkIndex += 1
    If Not ok Then Print "FAILED " & checkIndex
End Sub
