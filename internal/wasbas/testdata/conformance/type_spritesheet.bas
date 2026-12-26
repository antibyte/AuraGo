' Row-major cells. Each player keeps its own time and a stable sequence.
Dim sheet As New SpriteSheet(CreateImage(12, 8), 4, 4)
Dim leftGuy As Sprite2D = sheet.CreateSprite(2, 2)
Dim rightGuy As Sprite2D = sheet.CreateSprite(10, 4)
Dim poses(1 To 4) As Integer
poses(1) = 4
poses(2) = 1
poses(3) = 1
poses(4) = 5
sheet.Sequence("Walk", poses, 4, False)
poses(1) = 0
sheet.Play(leftGuy, "walk")
sheet.Define("WALK", 3, 0, 4, True, True)
sheet.Play(rightGuy, "WALK")
Check(sheet.Count = 6 AndAlso leftGuy.Frame = 4 AndAlso rightGuy.Frame = 3)
SetPixel sheet.Handle, 5, 5, 255
Check(leftGuy.Contains(1.5, 1.5))
leftGuy.Update(0.25)
Check(Not leftGuy.Contains(1.5, 1.5) AndAlso leftGuy.Frame = 1)
leftGuy.PauseAnimation()
leftGuy.Update(10)
Check(Not leftGuy.Playing AndAlso leftGuy.Frame = 1)
leftGuy.ResumeAnimation()
leftGuy.Update(0.25)
Check(leftGuy.Frame = 1 AndAlso leftGuy.Playing)
leftGuy.Update(0.5)
Check(leftGuy.Frame = 5 AndAlso Not leftGuy.Playing)
rightGuy.Update(2.5)
Check(rightGuy.Frame = 1 AndAlso rightGuy.Playing)
rightGuy.PlaySequence(poses, 2, False, True)
poses(1) = 4
rightGuy.Update(3)
Check(rightGuy.Frame = 0 AndAlso Not rightGuy.Playing)
rightGuy.Play(1, 3, 2)
rightGuy.Update(0.5)
Check(rightGuy.Frame = 2)
Try
    sheet.Define("bad", 0, 6, 1)
    Print "missing bounds error"
Catch ex As RuntimeError
    Check(ex.Number = 5)
End Try
Try
    sheet.Play(rightGuy, "missing")
    Print "missing clip error"
Catch ex As RuntimeError
    Check(ex.Number = 5)
End Try
Print "sheet checks complete"

Sub Check(ok As Boolean)
    If Not ok Then Print "incorrect frame"
End Sub
