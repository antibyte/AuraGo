' Mandelbrot in colour
' ----------------------------------------------------------------------------
' Shows: Double arithmetic, nested loops, a function, DATA tables, Color,
' Locate and Timer.
'
' Every character cell is one point c of the complex plane. The program
' iterates z = z * z + c until |z| > 2 or MAXITER steps have passed. The step
' count picks a glyph and one of the 16 console colours, so bands of equal
' escape speed become coloured contour lines around the set. Points that
' never escape belong to the Mandelbrot set and stay black.
' A character cell is about twice as tall as it is wide, so a row covers
' twice the distance of a column and the set keeps its shape.

Const COLS = 80
Const ROWS = 24
Const MAXITER = 160
Const BANDS = 12
Const XMIN = -2.4
Const XMAX = 1.0
Const DX = (XMAX - XMIN) / COLS
Const DY = 2 * DX
Const YTOP = DY * ROWS / 2

' Escape returns how many steps z = z * z + c needs to leave the circle of
' radius 2, or MAXITER if it never does. zx2 and zy2 keep the squares, so a
' step costs three multiplications.
Function Escape(cx As Double, cy As Double) As Integer
    Dim zx As Double = 0
    Dim zy As Double = 0
    Dim zx2 As Double = 0
    Dim zy2 As Double = 0
    Dim n As Integer = 0
    Do While n < MAXITER AndAlso zx2 + zy2 <= 4
        zy = 2 * zx * zy + cy
        zx = zx2 - zy2 + cx
        zx2 = zx * zx
        zy2 = zy * zy
        n += 1
    Loop
    Return n
End Function

' Fixed2 writes a number of zero or more with two decimals: 0.5 -> "0.50".
Function Fixed2(x As Double) As String
    Dim hundredths As Long = CLng(Int(x * 100 + 0.5))
    Return Str(hundredths \ 100) & "." & Right("0" & Str(hundredths Mod 100), 2)
End Function

' The colour bands come from the DATA lines at the end: the highest step
' count of a band, its glyph and its colour. Fast escapes are dim blues; the
' slow ones close to the border of the set are bright.
Dim bandMax(1 To BANDS) As Integer
Dim bandGlyph(1 To BANDS) As String
Dim bandInk(1 To BANDS) As Integer
Dim b As Integer
For b = 1 To BANDS
    Read bandMax(b), bandGlyph(b), bandInk(b)
Next

Dim started As Double = Timer
Dim row As Integer
Dim col As Integer
Dim steps As Integer
Dim re As Double
Dim im As Double
Dim ink As Integer = -1

Cls
For row = 1 To ROWS
    ' Rows are centred on the real axis, so the picture is symmetric.
    im = YTOP - (row - 0.5) * DY
    For col = 1 To COLS
        re = XMIN + (col - 0.5) * DX
        steps = Escape(re, im)
        If steps >= MAXITER Then
            Print " ";
        Else
            b = 1
            Do While steps > bandMax(b)
                b += 1
            Loop
            ' Change the colour only when it differs from the cell before.
            If bandInk(b) <> ink Then
                ink = bandInk(b)
                Color ink
            End If
            Print bandGlyph(b);
        End If
    Next
    ' The row is full and the cursor waits behind column 80; end the line.
    Print
Next

' Timer counts seconds since midnight; add a day if midnight passed.
Dim seconds As Double = Timer - started
If seconds < 0 Then seconds += 86400
Dim title As String = " Mandelbrot set   re " & XMIN & " .. " & XMAX & "   " & MAXITER & " iterations"
Dim timing As String = Fixed2(seconds) & " s"
Locate 25, 1
Color 15, 1
Print title; Space(COLS - Len(title) - Len(timing)); timing;
Color 7, 0
Sleep

Data 1, ".", 1, 2, ":", 9, 3, "-", 3, 4, "=", 11
Data 5, "+", 2, 7, "*", 10, 9, "o", 14, 12, "O", 6
Data 17, "%", 12, 27, "&", 4, 50, "#", 13, 159, "@", 15
