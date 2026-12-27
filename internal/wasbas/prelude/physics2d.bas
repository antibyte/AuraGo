' One-call loop for a 2D scene. The individual operations remain available for overlays.
Public Sub PhysicsFrame2D(Optional background As Integer = &H101633)
    Cls background
    PhysicsStep2D
    DrawPhysics2D
    Flip
End Sub
