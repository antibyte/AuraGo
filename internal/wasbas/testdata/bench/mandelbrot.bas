' mandelbrot: escape counts over a GRID_W x GRID_H grid in a Function with Double locals; prints the total
Const GRID_W = 600
Const GRID_H = 400
Const MAX_ITER = 500

Function Escape(cx As Double, cy As Double, maxIter As Integer) As Integer
    Dim zx As Double = 0
    Dim zy As Double = 0
    Dim zx2 As Double = 0
    Dim zy2 As Double = 0
    Dim n As Integer = 0
    Do While n < maxIter AndAlso zx2 + zy2 <= 4
        zy = 2 * zx * zy + cy
        zx = zx2 - zy2 + cx
        zx2 = zx * zx
        zy2 = zy * zy
        n += 1
    Loop
    Return n
End Function

Dim total As Integer = 0
Dim y As Integer
Dim x As Integer
For y = 0 To GRID_H - 1
    For x = 0 To GRID_W - 1
        total += Escape(-2.0 + x * 3.0 / GRID_W, -1.2 + y * 2.4 / GRID_H, MAX_ITER)
    Next
Next
Print total
