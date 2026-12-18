' Pixel access: ImagePixels, SetImagePixels, the live camera image and DrawImage with a size.
Dim img As Integer = CreateImage(3, 2)
Dim px(,) As Integer = ImagePixels(img)
Print UBound(px, 1) & " " & UBound(px, 2) & " " & LBound(px, 1) & " " & LBound(px, 2)
Print px(0, 0) & " " & px(1, 2)
SetPixel img, 1, 0, &HFF8000
SetPixel img, 2, 1, 5
px = ImagePixels(img)
Print px(0, 1) & " " & px(1, 2) & " " & px(1, 0)
Dim w(1, 2) As Integer
w(0, 0) = -5
w(0, 1) = &H1FF00FF
w(0, 2) = 0
w(1, 0) = &H123456
w(1, 1) = -1
w(1, 2) = &HFFFFFF
SetImagePixels img, w
Print GetPixel(img, 0, 0) & " " & GetPixel(img, 1, 0) & " " & GetPixel(img, 2, 0)
Print GetPixel(img, 0, 1) & " " & GetPixel(img, 1, 1) & " " & GetPixel(img, 2, 1)
Dim bad(2, 2) As Integer
Try
    SetImagePixels img, bad
    Print "no error"
Catch e As RuntimeError
    Print "bounds " & e.Number
End Try
Dim lb(1 To 2, 0 To 2) As Integer
Try
    SetImagePixels img, lb
    Print "no error"
Catch e As RuntimeError
    Print "lower bound " & e.Number
End Try
Try
    px = ImagePixels(9999)
    Print "no error"
Catch e As RuntimeError
    Print "bad handle " & e.Number
End Try
Dim cam As Integer = CamImage()
Print ImageWidth(cam) & " " & ImageHeight(cam) & " " & (CamImage() = cam) & " " & CamWidth() & " " & CamHeight()
px = ImagePixels(cam)
Print UBound(px, 1) & " " & UBound(px, 2) & " " & px(0, 0) & " " & px(479, 639)
Print GetPixel(cam, 10, 10) & " " & CamFrame() & " " & CamOn()
Try
    FreeImage cam
    Print "no error"
Catch e As RuntimeError
    Print "free live " & e.Number
End Try
Dim snap As Integer = CamSnapshot()
Print (snap <> cam) & " " & ImageWidth(snap) & " " & GetPixel(snap, 0, 0)
Screen 64, 48
DrawImage img, 0, 0, 30, 20
DrawImage img, 5, 5, 0, 10
DrawImage cam, 0, 0, 64, 48
Try
    DrawImage 9999, 0, 0, 10, 10
    Print "no error"
Catch e As RuntimeError
    Print "draw bad handle " & e.Number
End Try
Print "done"
