' Only programs that call Physics2D keep sprite references. A step takes explicit
' sprite edits first, then copies the resulting pose back without stopping clips.
Private Class __Binding2D
    Public Item As Sprite2D
    Public X As Double
    Public Y As Double
    Public Angle As Double

    Sub New(target As Sprite2D)
        Item = target
        X = target.X
        Y = target.Y
        Angle = target.Angle
    End Sub

    Sub SendPose()
        If Item.X <> X OrElse Item.Y <> Y Then PositionBody2D Item.Body, Item.X, Item.Y
        If Item.Angle <> Angle Then RotateBody2D Item.Body, Item.Angle
    End Sub

    Sub ReadPose()
        X = BodyX2D(Item.Body)
        Y = BodyY2D(Item.Body)
        Angle = BodyAngle2D(Item.Body)
        Item.X = X
        Item.Y = Y
        Item.Angle = Angle
    End Sub
End Class

Dim __bound As New List(Of __Binding2D)()

Public Function Physics2D(target As Sprite2D, Optional mass As Double = 1, Optional shape As String = "auto") As Integer
    If target Is Nothing OrElse target.Body <> 0 Then __Raise(5)
    Dim kind As Integer
    Select Case LCase(shape)
        Case "auto", "hull"
            kind = 0
        Case "box"
            kind = 1
        Case "circle", "ball"
            kind = 2
        Case Else
            __Raise(5)
    End Select
    target.__FitBody(mass, kind)
    __bound.Add(New __Binding2D(target))
    Return target.Body
End Function

Public Function Physics2D(image As Integer, x As Double, y As Double, Optional mass As Double = 1, Optional shape As String = "auto") As Integer
    Return Physics2D(New Sprite2D(image, x, y), mass, shape)
End Function

Public Sub PhysicsStep2D(Optional dt As Double = -1)
    For i As Integer = 0 To __bound.Count - 1
        __bound(i).SendPose()
    Next
    __PhysicsStep2D dt
    For i As Integer = 0 To __bound.Count - 1
        __bound(i).ReadPose()
    Next
End Sub

Public Sub DrawPhysics2D(Optional body As Integer = 0)
    __DrawPhysics2D body
    For i As Integer = 0 To __bound.Count - 1
        Dim sprite As Sprite2D = __bound(i).Item
        If body = 0 OrElse body = sprite.Body Then sprite.Draw()
    Next
End Sub

Public Sub RemoveBody2D(body As Integer)
    __RemoveBody2D body
    For i As Integer = 0 To __bound.Count - 1
        If __bound(i).Item.Body = body Then
            __bound(i).Item.__BodyID = 0
            __bound.RemoveAt(i)
            Exit For
        End If
    Next
End Sub

Public Sub ClearPhysics2D()
    __ClearPhysics2D
    For i As Integer = 0 To __bound.Count - 1
        __bound(i).Item.__BodyID = 0
    Next
    __bound.Clear()
End Sub
