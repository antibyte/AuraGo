' Sprite motion and collisions compile with the program. Only image access
' and the final two textured triangles cross the graphics host boundary.
Public Class SpritePath
    Private px() As Double
    Private py() As Double
    Private arc() As Double
    Private last As Integer

    Sub New(x As Double, y As Double)
        ReDim px(15)
        ReDim py(15)
        ReDim arc(15)
        px(0) = x
        py(0) = y
    End Sub

    ReadOnly Property Length As Double
        Get
            Return arc(last)
        End Get
    End Property

    Sub LineTo(x As Double, y As Double)
        Dim dx As Double = x - px(last)
        Dim dy As Double = y - py(last)
        Dim stepSize As Double = Sqr(dx * dx + dy * dy)
        If stepSize = 0 Then Return
        If last = UBound(px) Then
            Dim grow As Integer = last * 2 + 1
            ReDim Preserve px(grow)
            ReDim Preserve py(grow)
            ReDim Preserve arc(grow)
        End If
        last += 1
        px(last) = x
        py(last) = y
        arc(last) = arc(last - 1) + stepSize
    End Sub

    ' Flatten once at construction. Sample by distance, not by Bezier time.
    Sub CurveTo(bx As Double, by As Double, cx As Double, cy As Double, x As Double, y As Double, Optional segments As Integer = 48)
        If segments < 1 OrElse segments > 4096 Then __Raise(5)
        Dim ax As Double = px(last)
        Dim ay As Double = py(last)
        Dim i As Integer
        For i = 1 To segments
            Dim t As Double = CDbl(i) / segments
            Dim s As Double = 1 - t
            LineTo(s*s*s*ax + 3*s*s*t*bx + 3*s*t*t*cx + t*t*t*x, s*s*s*ay + 3*s*s*t*by + 3*s*t*t*cy + t*t*t*y)
        Next
    End Sub

    Sub Close()
        LineTo(px(0), py(0))
    End Sub

    Private Function Segment(distance As Double) As Integer
        Dim lo As Integer = 1
        Dim hi As Integer = last
        Do While lo < hi
            Dim midIdx As Integer = (lo + hi) \ 2
            If distance < arc(midIdx) Then
                hi = midIdx
            Else
                lo = midIdx + 1
            End If
        Loop
        Return hi
    End Function

    Function XAt(distance As Double) As Double
        If distance <= 0 Then Return px(0)
        If distance >= arc(last) Then Return px(last)
        Dim i As Integer = Segment(distance)
        Return px(i-1) + (px(i)-px(i-1)) * (distance-arc(i-1)) / (arc(i)-arc(i-1))
    End Function

    Function YAt(distance As Double) As Double
        If distance <= 0 Then Return py(0)
        If distance >= arc(last) Then Return py(last)
        Dim i As Integer = Segment(distance)
        Return py(i-1) + (py(i)-py(i-1)) * (distance-arc(i-1)) / (arc(i)-arc(i-1))
    End Function

    Function AngleAt(distance As Double) As Double
        If last = 0 Then Return 0
        Dim i As Integer = Segment(distance)
        Dim dx As Double = px(i) - px(i-1)
        Dim dy As Double = py(i) - py(i-1)
        If dx = 0 Then
            If dy < 0 Then Return -90
            Return 90
        End If
        Dim a As Double = Atn(dy / dx) * 57.29577951308232
        If dx < 0 Then a += 180
        Return a
    End Function
End Class

' Each half has its own affine transform from frame pixels to world space.
' Triangle 0 is A-B-C, triangle 1 is A-C-D. Both windings are supported.
Private Class SpriteFace
    Public W As Integer
    Public H As Integer
    Public Side As Integer
    Public AX As Double
    Public AY As Double
    Public UX As Double
    Public UY As Double
    Public VX As Double
    Public VY As Double
    Public Det As Double
    Private source As Integer
    Private leftPx As Integer
    Private topPx As Integer

    Sub Setup(sheet As Integer, frame As Integer, width As Integer, height As Integer, half As Integer, x0 As Double, y0 As Double, x1 As Double, y1 As Double, x2 As Double, y2 As Double)
        W = width
        H = height
        Side = half
        source = sheet
        Dim cols As Integer = ImageWidth(sheet) \ W
        leftPx = (frame Mod cols) * W
        topPx = (frame \ cols) * H
        AX = x0
        AY = y0
        If half = 0 Then
            UX = (x1-x0) / W
            UY = (y1-y0) / W
            VX = (x2-x1) / H
            VY = (y2-y1) / H
        Else
            UX = (x2-x1) / W
            UY = (y2-y1) / W
            VX = (x1-x0) / H
            VY = (y1-y0) / H
        End If
        Det = UX*VY - UY*VX
    End Sub

    Function Solid(col As Integer, row As Integer) As Boolean
        Return GetPixel(source, leftPx + col, topPx + row) >= 0
    End Function

    Function Contains(x As Double, y As Double, pixels As Boolean) As Boolean
        If Det = 0 Then Return False
        Dim u As Double = ((x-AX)*VY - (y-AY)*VX) / Det
        Dim v As Double = ((y-AY)*UX - (x-AX)*UY) / Det
        If u < 0 OrElse u >= W OrElse v < 0 OrElse v >= H Then Return False
        If Side = 0 AndAlso u*H < v*W Then Return False
        If Side = 1 AndAlso u*H > v*W Then Return False
        Return Not pixels OrElse Solid(CInt(Int(u)), CInt(Int(v)))
    End Function
End Class

' Sutherland-Hodgman clipping. Three vertices plus at most nine clip
' planes fit in the reusable arrays. No sampling grid or canvas readback.
Private Class SpritePoly
    Public X() As Double
    Public Y() As Double
    Public Count As Integer
    Private outX() As Double
    Private outY() As Double

    Sub New()
        ReDim X(15)
        ReDim Y(15)
        ReDim outX(15)
        ReDim outY(15)
    End Sub

    Sub CopyFrom(p As SpritePoly)
        Count = p.Count
        Dim i As Integer
        For i = 0 To Count - 1
            X(i) = p.X(i)
            Y(i) = p.Y(i)
        Next
    End Sub

    Sub Transform(a As SpriteFace, b As SpriteFace)
        Dim i As Integer
        For i = 0 To Count - 1
            Dim dx As Double = a.AX-b.AX + X(i)*a.UX + Y(i)*a.VX
            Dim dy As Double = a.AY-b.AY + X(i)*a.UY + Y(i)*a.VY
            X(i) = (dx*b.VY - dy*b.VX) / b.Det
            Y(i) = (dy*b.UX - dx*b.UY) / b.Det
        Next
    End Sub

    Sub Clip(a As Double, b As Double, c As Double)
        If Count < 3 Then Return
        Dim prev As Integer = Count - 1
        Dim d As Double = a*X(prev) + b*Y(prev) + c
        Dim n As Integer = 0
        Dim i As Integer
        For i = 0 To Count - 1
            Dim e As Double = a*X(i) + b*Y(i) + c
            If (e < 0 AndAlso d > 0) OrElse (e > 0 AndAlso d < 0) Then
                Dim f As Double = d / (d-e)
                outX(n) = X(prev) + (X(i)-X(prev))*f
                outY(n) = Y(prev) + (Y(i)-Y(prev))*f
                n += 1
            End If
            If e >= 0 Then
                outX(n) = X(i)
                outY(n) = Y(i)
                n += 1
            End If
            prev = i
            d = e
        Next
        Count = n
        For i = 0 To n - 1
            X(i) = outX(i)
            Y(i) = outY(i)
        Next
    End Sub

    Function HasArea() As Boolean
        If Count < 3 Then Return False
        Dim i As Integer
        Dim area As Double = 0
        For i = 2 To Count-1
            area += (X(i-1)-X(0))*(Y(i)-Y(0)) - (Y(i-1)-Y(0))*(X(i)-X(0))
        Next
        Return Abs(area) > 0.0000000001
    End Function

    Function FirstRow() As Integer
        Dim low As Double = Y(0)
        Dim i As Integer
        For i = 1 To Count-1
            low = Min(low, Y(i))
        Next
        Return Max(0, CInt(Int(low)))
    End Function
    Function LastRow(h As Integer) As Integer
        Dim high As Double = Y(0)
        Dim i As Integer
        For i = 1 To Count-1
            high = Max(high, Y(i))
        Next
        Return Min(h-1, CInt(-Int(-high))-1)
    End Function
    ' Ignore transform roundoff at shared texel edges, in source pixels.
    Function FirstCol() As Integer
        Dim low As Double = X(0)
        Dim i As Integer
        For i = 1 To Count-1
            low = Min(low, X(i))
        Next
        Return Max(0, CInt(Int(low + 0.0000000001)))
    End Function
    Function LastCol(w As Integer) As Integer
        Dim high As Double = X(0)
        Dim i As Integer
        For i = 1 To Count-1
            high = Max(high, X(i))
        Next
        Return Min(w-1, CInt(-Int(0.0000000001-high))-1)
    End Function
End Class

' Intersect in A's texel space. Map each opaque horizontal run back into
' B's frame. Within a clipped row a convex polygon covers one interval.
Private Class SpriteTest
    Private sharedArea As SpritePoly
    Private strip As SpritePoly
    Private region As SpritePoly
    Private scan As SpritePoly

    Sub New()
        sharedArea = New SpritePoly()
        strip = New SpritePoly()
        region = New SpritePoly()
        scan = New SpritePoly()
    End Sub

    Private Function MaskB(b As SpriteFace) As Boolean
        Dim j As Integer
        For j = region.FirstRow() To region.LastRow(b.H)
            scan.CopyFrom(region)
            scan.Clip(0, 1, -j)
            scan.Clip(0, -1, j+1)
            If scan.HasArea() Then
                Dim col As Integer
                For col = scan.FirstCol() To scan.LastCol(b.W)
                    If b.Solid(col,j) Then Return True
                Next
            End If
        Next
        Return False
    End Function

    Function Pair(a As SpriteFace, b As SpriteFace, pixels As Boolean) As Boolean
        If a.Det = 0 OrElse b.Det = 0 Then Return False
        Dim p As SpritePoly = sharedArea
        p.Count = 3
        p.X(0) = 0
        p.Y(0) = 0
        p.X(1) = b.W * (1-b.Side)
        p.Y(1) = b.H * b.Side
        p.X(2) = b.W
        p.Y(2) = b.H
        p.Transform(b, a)
        If a.Side = 0 Then
            p.Clip(0, 1, 0)
            p.Clip(-1, 0, a.W)
            p.Clip(a.H, -a.W, 0)
        Else
            p.Clip(1, 0, 0)
            p.Clip(0, -1, a.H)
            p.Clip(-a.H, a.W, 0)
        End If
        If Not p.HasArea() Then Return False
        If Not pixels Then Return True
        Dim row As Integer
        For row = p.FirstRow() To p.LastRow(a.H)
            strip.CopyFrom(p)
            strip.Clip(0, 1, -row)
            strip.Clip(0, -1, row+1)
            If strip.HasArea() Then
                Dim col As Integer = strip.FirstCol()
                Dim last As Integer = strip.LastCol(a.W)
                Do While col <= last
                    If a.Solid(col, row) Then
                        Dim beginCol As Integer = col
                        col += 1
                        Do While col <= last AndAlso a.Solid(col, row)
                            col += 1
                        Loop
                        region.CopyFrom(strip)
                        region.Clip(1, 0, -beginCol)
                        region.Clip(-1, 0, col)
                        If region.HasArea() Then
                            region.Transform(a, b)
                            If MaskB(b) Then Return True
                        End If
                    Else
                        col += 1
                    End If
                Loop
            End If
        Next
        Return False
    End Function
End Class

' A definition is immutable after publication. Replacing it leaves active
' players on their original clip. Each sprite owns its playback clock.
Private Class SpriteClip
    Public Key As String
    Public Cells() As Integer
    Public FPS As Double
    Public Looping As Boolean
    Public Bounce As Boolean
End Class

Public Class SpriteSheet
    Private img As Integer
    Private clips() As SpriteClip
    Private used As Integer

    Sub New(image As Integer, cellWidth As Integer, cellHeight As Integer)
        SetFrames image, cellWidth, cellHeight
        img = image
        ReDim clips(3)
    End Sub

    Public Shared Function Load(path As String, cellWidth As Integer, cellHeight As Integer) As SpriteSheet
        Dim image As Integer = LoadImage(path)
        If cellWidth < 1 OrElse cellHeight < 1 OrElse cellWidth > ImageWidth(image) OrElse cellHeight > ImageHeight(image) Then
            FreeImage image
            __Raise(5)
        End If
        Return New SpriteSheet(image, cellWidth, cellHeight)
    End Function

    ReadOnly Property Handle As Integer
        Get
            Return img
        End Get
    End Property

    ReadOnly Property Count As Integer
        Get
            Return FrameCount(img)
        End Get
    End Property

    Function CreateSprite(Optional x As Double = 0, Optional y As Double = 0) As Sprite2D
        Return New Sprite2D(img, x, y)
    End Function

    Private Function FindClip(key As String) As Integer
        Dim i As Integer
        For i = 0 To used - 1
            If clips(i).Key = key Then Return i
        Next
        Return used
    End Function

    Sub Define(name As String, first As Integer, finish As Integer, fps As Double, Optional looping As Boolean = True, Optional pingPong As Boolean = False)
        If Min(first, finish) < 0 OrElse Max(first, finish) >= FrameCount(img) Then __Raise(5)
        Dim cells(Abs(finish - first)) As Integer
        Dim i As Integer
        For i = 0 To UBound(cells)
            cells(i) = first + i * Sgn(finish - first)
        Next
        Sequence(name, cells, fps, looping, pingPong)
    End Sub

    Sub Sequence(name As String, cells() As Integer, fps As Double, Optional looping As Boolean = True, Optional pingPong As Boolean = False)
        Dim key As String = LCase(Trim(name))
        Dim n As Integer = UBound(cells) - LBound(cells) + 1
        If key = "" OrElse n < 1 OrElse Not (fps > 0) Then __Raise(5)
        Dim clip As New SpriteClip()
        clip.Key = key
        clip.FPS = fps
        clip.Looping = looping
        clip.Bounce = pingPong
        ReDim clip.Cells(n - 1)
        Dim total As Integer = FrameCount(img)
        Dim i As Integer
        For i = 0 To n - 1
            Dim cell As Integer = cells(LBound(cells) + i)
            If cell < 0 OrElse cell >= total Then __Raise(5)
            clip.Cells(i) = cell
        Next
        Dim slot As Integer = FindClip(key)
        If slot > UBound(clips) Then ReDim Preserve clips(used * 2 - 1)
        clips(slot) = clip
        If slot = used Then used += 1
    End Sub

    Sub Play(target As Sprite2D, name As String)
        Dim slot As Integer = FindClip(LCase(Trim(name)))
        If slot = used OrElse target Is Nothing OrElse target.ImageHandle <> img Then __Raise(5)
        Dim clip As SpriteClip = clips(slot)
        target.PlaySequence(clip.Cells, clip.FPS, clip.Looping, clip.Bounce)
    End Sub
End Class

Public Class Sprite2D
    Public X As Double
    Public Y As Double
    Public Angle As Double
    Public ScaleX As Double
    Public ScaleY As Double
    Public ShearX As Double
    Public ShearY As Double
    Public PivotX As Double
    Public PivotY As Double
    Public Frame As Integer
    Public __BodyID As Integer

    ReadOnly Property Body As Integer
        Get
            Return __BodyID
        End Get
    End Property

    Private faceA As SpriteFace
    Private faceB As SpriteFace
    Private test As SpriteTest
    Private img As Integer
    Private ox() As Double
    Private oy() As Double
    Private wx() As Double
    Private wy() As Double
    Private fw As Integer
    Private fh As Integer
    Private route As SpritePath
    Private travel As Double
    Private speed As Double
    Private wrapPath As Boolean
    Private facePath As Boolean
    Private startFrame As Integer
    Private endFrame As Integer
    Private rate As Double
    Private elapsed As Double
    Private repeatClip As Boolean
    Private reverseClip As Boolean
    Private ordered As Boolean
    Private order() As Integer
    Private paused As Boolean
    Private moveTime As Double
    Private moveSpan As Double
    Private moveEase As Integer
    Private fromX As Double
    Private fromY As Double
    Private toX As Double
    Private toY As Double
    Private lookTime As Double
    Private lookSpan As Double
    Private lookEase As Integer
    Private fromSX As Double
    Private fromSY As Double
    Private fromAngle As Double
    Private toSX As Double
    Private toSY As Double
    Private toAngle As Double
    Private bumpTime As Double
    Private bumpSpan As Double
    Private strength As Double
    Private squash As Double

    Sub New(image As Integer, Optional posX As Double = 0, Optional posY As Double = 0)
        img = image
        fw = FrameWidth(img)
        fh = FrameHeight(img)
        ReDim ox(3)
        ReDim oy(3)
        ReDim wx(3)
        ReDim wy(3)
        X = posX
        Y = posY
        ScaleX = 1
        ScaleY = 1
        PivotX = 0.5
        PivotY = 0.5
    End Sub

    Sub Position(posX As Double, posY As Double)
        X = posX
        Y = posY
        route = Nothing
        moveSpan = 0
    End Sub

    Sub Zoom(factor As Double)
        ScaleX = factor
        ScaleY = factor
        lookSpan = 0
    End Sub

    Sub Scale(sx As Double, sy As Double)
        ScaleX = sx
        ScaleY = sy
        lookSpan = 0
    End Sub

    Sub Rotate(degrees As Double)
        Angle = degrees
        lookSpan = 0
    End Sub

    Sub Turn(degrees As Double)
        Rotate(Angle + degrees)
    End Sub

    Sub Pivot(u As Double, v As Double)
        PivotX = u
        PivotY = v
    End Sub

    Sub Shear(horizontal As Double, vertical As Double)
        ShearX = horizontal
        ShearY = vertical
    End Sub

    ' Clockwise from top left. Offsets are measured in source pixels.
    Sub Warp(index As Integer, dx As Double, dy As Double)
        If index < 0 OrElse index > 3 Then __Raise(9)
        ox(index) = dx
        oy(index) = dy
    End Sub

    Sub ResetWarp()
        Dim i As Integer
        For i = 0 To 3
            Warp(i, 0, 0)
        Next
        Shear(0, 0)
    End Sub

    ReadOnly Property Playing As Boolean
        Get
            Return rate > 0 AndAlso Not paused
        End Get
    End Property

    Sub Play(first As Integer, finish As Integer, fps As Double, Optional looping As Boolean = True, Optional pingPong As Boolean = False)
        If first < 0 OrElse finish < 0 OrElse Max(first,finish) >= FrameCount(img) OrElse fps <= 0 Then __Raise(5)
        ordered = False
        paused = False
        startFrame = first
        endFrame = finish
        repeatClip = looping
        reverseClip = pingPong
        rate = fps
        elapsed = 0
        Frame = first
    End Sub

    ReadOnly Property ImageHandle As Integer
        Get
            Return img
        End Get
    End Property

    Sub PlaySequence(cells() As Integer, fps As Double, Optional looping As Boolean = True, Optional pingPong As Boolean = False)
        Dim n As Integer = UBound(cells) - LBound(cells) + 1
        If n < 1 OrElse Not (fps > 0) Then __Raise(5)
        Dim total As Integer = FrameCount(img)
        Dim i As Integer
        For i = LBound(cells) To UBound(cells)
            If cells(i) < 0 OrElse cells(i) >= total Then __Raise(5)
        Next
        order = CopyArray(cells)
        startFrame = 0
        endFrame = n - 1
        repeatClip = looping
        reverseClip = pingPong
        rate = fps
        elapsed = 0
        ordered = True
        paused = False
        Frame = order(LBound(order))
    End Sub

    Sub PauseAnimation()
        paused = True
    End Sub

    Sub ResumeAnimation()
        paused = False
    End Sub

    Sub StopAnimation()
        rate = 0
    End Sub

    Private Sub AdvanceClip(dt As Double)
        Dim steps As Integer = Abs(endFrame - startFrame)
        Dim period As Integer = steps + 1
        If reverseClip AndAlso steps > 0 Then period = steps * 2
        elapsed += dt * rate
        If elapsed >= period Then
            If Not repeatClip Then
                rate = 0
                Frame = endFrame
                If reverseClip Then Frame = startFrame
                If ordered Then Frame = order(LBound(order) + Frame)
                Return
            End If
            elapsed -= Int(elapsed / period) * period
        End If
        Dim i As Integer = CInt(Int(elapsed))
        If i > steps Then i = period - i
        If endFrame < startFrame Then i = -i
        Frame = startFrame + i
        If ordered Then Frame = order(LBound(order) + Frame)
    End Sub

    ReadOnly Property Following As Boolean
        Get
            Return route IsNot Nothing
        End Get
    End Property

    Sub Follow(path As SpritePath, pixelsPerSecond As Double, Optional looping As Boolean = True, Optional align As Boolean = True, Optional distance As Double = 0)
        If path Is Nothing OrElse path.Length <= 0 Then __Raise(5)
        route = path
        moveSpan = 0
        speed = pixelsPerSecond
        facePath = align
        wrapPath = looping
        travel = distance
        AdvancePath(0)
    End Sub

    Sub StopPath()
        route = Nothing
    End Sub

    Private Sub AdvancePath(dt As Double)
        Dim total As Double = route.Length
        travel += dt * speed
        If wrapPath Then travel -= Int(travel / total) * total
        X = route.XAt(travel)
        Y = route.YAt(travel)
        If facePath Then
            Angle = route.AngleAt(travel)
            If speed < 0 Then Angle += 180
        End If
        If Not wrapPath AndAlso ((speed >= 0 AndAlso travel >= total) OrElse (speed < 0 AndAlso travel <= 0)) Then route = Nothing
    End Sub

    ' 0 linear, 1 smoothstep, 2 cubic out, 3 back out, 4 damped spring.
    Public Shared Function Ease(t As Double, Optional curve As Integer = 1) As Double
        If curve < 0 OrElse curve > 4 Then __Raise(5)
        If t <= 0 Then Return 0
        If t >= 1 Then Return 1
        Dim s As Double = 1 - t
        Select Case curve
            Case 0
                Return t
            Case 1
                Return t*t*(3-2*t)
            Case 2
                Return 1-s*s*s
            Case 3
                Return 1+s*s*(1.70158-2.70158*s)
        End Select
        Return 1 - s*s*s * Cos(15.707963267948966*t)
    End Function

    Sub TweenTo(posX As Double, posY As Double, seconds As Double, Optional curve As Integer = 1)
        If seconds <= 0 OrElse curve < 0 OrElse curve > 4 Then __Raise(5)
        route = Nothing
        moveSpan = seconds
        moveTime = 0
        moveEase = curve
        fromX = X
        fromY = Y
        toX = posX
        toY = posY
    End Sub

    Sub TweenLook(sx As Double, sy As Double, degrees As Double, seconds As Double, Optional curve As Integer = 1)
        If seconds <= 0 OrElse curve < 0 OrElse curve > 4 Then __Raise(5)
        lookSpan = seconds
        lookTime = 0
        lookEase = curve
        fromSX = ScaleX
        fromSY = ScaleY
        fromAngle = Angle
        toSX = sx
        toSY = sy
        toAngle = degrees
    End Sub

    Sub Bump(Optional amount As Double = 0.32, Optional seconds As Double = 0.34)
        If seconds <= 0 Then __Raise(5)
        strength = amount
        bumpSpan = seconds
        bumpTime = 0
        squash = 0
    End Sub

    Sub Update(dt As Double)
        If dt < 0 Then __Raise(5)
        If rate > 0 AndAlso Not paused Then AdvanceClip(dt)
        If route IsNot Nothing Then AdvancePath(dt)
        Dim t As Double
        If moveSpan > 0 Then
            moveTime += dt
            t = Sprite2D.Ease(moveTime / moveSpan, moveEase)
            X = fromX + (toX - fromX)*t
            Y = fromY + (toY - fromY)*t
            If moveTime >= moveSpan Then moveSpan = 0
        End If
        If lookSpan > 0 Then
            lookTime += dt
            t = Sprite2D.Ease(lookTime / lookSpan, lookEase)
            ScaleX = fromSX + (toSX - fromSX)*t
            ScaleY = fromSY + (toSY - fromSY)*t
            Angle = fromAngle + (toAngle - fromAngle)*t
            If lookTime >= lookSpan Then lookSpan = 0
        End If
        If bumpSpan > 0 Then
            bumpTime += dt
            t = Min(1.0, bumpTime / bumpSpan)
            squash = strength * Sin(9.42477796076938*t) * (1-t)*(1-t)
            If bumpTime >= bumpSpan Then bumpSpan = 0
        End If
    End Sub

    Private Sub Prepare(Optional localSpace As Boolean = False)
        fw = FrameWidth(img)
        fh = FrameHeight(img)
        If Frame < 0 OrElse Frame >= FrameCount(img) Then __Raise(5)
        Dim r As Double = Angle * 0.017453292519943295
        Dim cs As Double = Cos(r)
        Dim sn As Double = Sin(r)
        Dim i As Integer
        For i = 0 To 3
            Dim u As Double = ox(i) - fw*PivotX
            Dim v As Double = oy(i) - fh*PivotY
            If i = 1 OrElse i = 2 Then u += fw
            If i >= 2 Then v += fh
            Dim tx As Double = (u + v*ShearX) * ScaleX * (1+squash)
            Dim ty As Double = (v + u*ShearY) * ScaleY * (1-squash)
            If localSpace Then
                wx(i) = tx
                wy(i) = ty
            Else
                wx(i) = X + tx*cs - ty*sn
                wy(i) = Y + tx*sn + ty*cs
            End If
        Next
    End Sub

    Sub __FitBody(mass As Double, shape As Integer)
        Prepare(True)
        __BodyID = __SpriteBody2D(img, Frame, shape, X, Y, Angle, mass, wx(0), wy(0), wx(1), wy(1), wx(2), wy(2), wx(3), wy(3))
    End Sub

    Function CornerX(index As Integer) As Double
        Prepare()
        Return wx(index)
    End Function
    Function CornerY(index As Integer) As Double
        Prepare()
        Return wy(index)
    End Function

    Private Sub Faces()
        If faceA Is Nothing Then
            faceA = New SpriteFace()
            faceB = New SpriteFace()
        End If
        faceA.Setup(img, Frame, fw, fh, 0, wx(0), wy(0), wx(1), wy(1), wx(2), wy(2))
        faceB.Setup(img, Frame, fw, fh, 1, wx(0), wy(0), wx(3), wy(3), wx(2), wy(2))
    End Sub

    Function Contains(px As Double, py As Double, Optional pixels As Boolean = True) As Boolean
        Prepare()
        Faces()
        Return faceA.Contains(px, py, pixels) OrElse faceB.Contains(px, py, pixels)
    End Function

    Private Function MinX() As Double
        Return Min(Min(wx(0),wx(1)), Min(wx(2),wx(3)))
    End Function
    Private Function MaxX() As Double
        Return Max(Max(wx(0),wx(1)), Max(wx(2),wx(3)))
    End Function
    Private Function MinY() As Double
        Return Min(Min(wy(0),wy(1)), Min(wy(2),wy(3)))
    End Function
    Private Function MaxY() As Double
        Return Max(Max(wy(0),wy(1)), Max(wy(2),wy(3)))
    End Function

    Function Hits(other As Sprite2D, Optional pixels As Boolean = True) As Boolean
        Prepare()
        other.Prepare()
        If MaxX() <= other.MinX() OrElse other.MaxX() <= MinX() Then Return False
        If MaxY() <= other.MinY() OrElse other.MaxY() <= MinY() Then Return False
        Faces()
        other.Faces()
        If test Is Nothing Then test = New SpriteTest()
        If test.Pair(faceA, other.faceA, pixels) Then Return True
        If test.Pair(faceB, other.faceB, pixels) Then Return True
        If test.Pair(faceA, other.faceB, pixels) Then Return True
        Return test.Pair(faceB, other.faceA, pixels)
    End Function

    Function Overlaps(other As Sprite2D) As Boolean
        Return Hits(other, False)
    End Function

    Sub Draw()
        Prepare()
        DrawSpriteQuad img, wx(0), wy(0), wx(1), wy(1), wx(2), wy(2), wx(3), wy(3), Frame
    End Sub
End Class
