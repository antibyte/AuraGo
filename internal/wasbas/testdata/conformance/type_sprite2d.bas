' Shared geometry, live masks, sheet layout and independent timelines.
Dim checkIndex As Integer
Dim atlas As Integer = CreateImage(9,4)
SetFrames atlas, 4, 4
Check(FrameWidth(atlas) = 4 AndAlso FrameHeight(atlas) = 4 AndAlso FrameCount(atlas) = 2)
Dim a As New Sprite2D(atlas)
Dim b As New Sprite2D(atlas)
a.Pivot(0,0)
b.Pivot(0,0)
SetPixel atlas, 1, 1, 0
SetPixel atlas, 7, 3, 10
Check(a.Contains(1.25,1.25) AndAlso Not a.Contains(3.1,3.1))
b.Frame = 1
Check(a.Overlaps(b) AndAlso Not a.Hits(b))
b.Position(-2,-2)
Check(a.Hits(b) AndAlso b.Hits(a))
b.Position(-1,-2)
Check(Not a.Hits(b))
b.X -= 0.0001
Check(a.Hits(b) AndAlso b.Hits(a))
SetPixel atlas, 1, 1, -1
Check(Not b.Hits(a))
SetPixel atlas, 1, 1, 255
a.Scale(-2,3)
a.Angle = 90
Check(a.Contains(-4.5,-3))
a.Angle = 0
a.Zoom(1)
a.Warp(1,4,0)
Check(a.Contains(5,0.5,False) AndAlso Not a.Contains(5,3.5,False))
Check(a.Contains(2.4,1.2) AndAlso Not a.Contains(3,3))
Check(a.CornerX(1)=8)
a.Draw()
a.ResetWarp()
a.Shear(1,0)
Check(a.Contains(3,1.5))
a.Zoom(0)
Check(Not a.Hits(b) AndAlso Not a.Contains(0,0))
a.Zoom(1)
a.ResetWarp()
a.Play(0,1,4,True,True)
a.Update(0.25)
Check(a.Frame=1)
a.Update(0.25)
Check(a.Frame=0)
a.Play(1,0,4,False)
a.Update(1)
Check(Not a.Playing AndAlso a.Frame=0)
Dim path As New SpritePath(0,0)
path.LineTo(0,0)
path.LineTo(10,0)
path.CurveTo(10,3,10,7,10,10)
a.Follow(path,4,False)
a.Update(3)
Check(Abs(a.X-10)<0.0001 AndAlso Abs(a.Y-2)<0.0001 AndAlso Abs(a.Angle-90)<0.0001)
a.Update(4)
Check(Not a.Following AndAlso Abs(a.Y-10)<0.0001)
a.Follow(path,-1,True,False)
a.Update(1)
Check(Abs(a.Y-9)<0.0001)
a.Position(0,0)
a.TweenTo(10,20,1,0)
a.TweenLook(2,3,180,1,1)
a.Update(0.5)
Check(a.X=5 AndAlso a.Y=10 AndAlso a.ScaleY=2 AndAlso Abs(a.Angle-135)<0.0001)
a.Update(0.5)
Check(a.X=10 AndAlso a.ScaleX=2 AndAlso a.Angle=180)
a.Rotate(0)
a.Bump(0.4,1)
a.Update(0.15)
Check(a.CornerX(1)>18 AndAlso a.CornerY(2)<32)
a.Update(1)
Check(a.CornerX(1)=18 AndAlso a.CornerY(2)=32)
Print "sprite checks complete"

Sub Check(ok As Boolean)
    checkIndex += 1
    If Not ok Then Print "FAILED " & checkIndex
End Sub
