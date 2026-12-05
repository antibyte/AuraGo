' Flight into the Mandelbrot set
' ----------------------------------------------------------------------------
' Shows: Double arithmetic, a function, 2D arrays, a histogram, DATA tables,
' Color/Locate animation and InKey.
'
' The flight starts with the whole set in view and dives towards a spot on its
' border: every frame is 5 percent narrower than the one before. Each
' character cell is one point c of the complex plane; the program iterates
' z = z * z + c until |z| > 2 or the iteration limit is reached. The deeper the
' view, the more steps the border needs, so the limit grows with the zoom.
' A fixed palette would turn muddy at depth, so every frame is coloured by a
' histogram: the escaped cells are sorted by step count and cut into 12 bands
' of equal size, from fast (dim blue) to slow (bright white). Cells that never
' escape belong to the set and stay blank.
' A Double holds about 16 digits, so a dive ends near a width of 2e-11; the
' picture would only turn into blocks beyond that. The view then flies out
' again while its centre glides to the next destination. Press N to fly on
' at once, Q or Esc to quit. A character cell is twice as tall as wide, so a
' row covers twice the distance of a column.

Const COLS = 80
Const ROWS = 24
Const START = 3.2
Const MINW = 2e-11
Const ZOOMIN = 0.95
Const ZOOMOUT = 1.25
Const BANDS = 12
Const ITERCAP = 3400
Const DELAY = 20
Const TARGETS = 4

' Escape returns how many steps z = z * z + c needs to leave the circle of
' radius 2, or maxIter if it never does. zx2 and zy2 keep the squares, so a
' step costs three multiplications.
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

Dim steps(1 To ROWS, 1 To COLS) As Integer
Dim hist(0 To ITERCAP) As Integer
Dim bandEnd(1 To BANDS) As Integer
Dim bandGlyph(1 To BANDS) As String
Dim bandInk(1 To BANDS) As Integer
Dim tName(1 To TARGETS) As String
Dim tRe(1 To TARGETS) As Double
Dim tIm(1 To TARGETS) As Double

' The destinations and the 12 glyph/colour pairs come from the DATA lines.
Dim i As Integer
For i = 1 To TARGETS
    Read tName(i), tRe(i), tIm(i)
Next
For i = 1 To BANDS
    Read bandGlyph(i), bandInk(i)
Next

' Flight state: the destination, the view, and the fly-out that glides on.
Dim t As Integer = 1
Dim cx As Double = tRe(1)
Dim cy As Double = tIm(1)
Dim width As Double = START
Dim flyingOut As Boolean = False
Dim outFrom As Double = START
Dim maxIter As Integer = 0
Dim frames As Integer = 0

' Draw computes one frame: all cells, the histogram, the picture and the
' status line.
Sub Draw()
    Dim dx As Double = width / COLS
    Dim dy As Double = 2 * dx
    Dim d As Double = Log(START / width) / Log(10)
    Dim row As Integer
    Dim col As Integer
    Dim n As Integer
    Dim escaped As Long = 0
    Dim cum As Long = 0
    Dim k As Integer = 1
    Dim ink As Integer = -1
    Dim b As Integer
    maxIter = CInt(Int(96 + 56 * d + 20 * d * d))
    If maxIter > ITERCAP Then maxIter = ITERCAP
    For n = 0 To maxIter
        hist(n) = 0
    Next
    For row = 1 To ROWS
        For col = 1 To COLS
            n = Escape(cx + (col - COLS / 2 - 0.5) * dx, cy + (ROWS / 2 - row + 0.5) * dy, maxIter)
            steps(row, col) = n
            If n < maxIter Then
                hist(n) += 1
                escaped += 1
            End If
        Next
    Next
    ' Band k ends at the first step count where the running total of the
    ' escaped cells reaches k / 12 of all of them.
    For n = 0 To maxIter - 1
        cum += hist(n)
        Do While k <= BANDS AndAlso cum * BANDS >= escaped * k
            bandEnd(k) = n
            k += 1
        Loop
    Next
    Do While k <= BANDS
        bandEnd(k) = maxIter
        k += 1
    Loop
    Locate 1, 1
    For row = 1 To ROWS
        For col = 1 To COLS
            n = steps(row, col)
            If n >= maxIter Then
                Print " ";
            Else
                b = 1
                Do While n > bandEnd(b)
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
    Dim status As String = " " & tName(t) & "   zoom 1:" & CLng(START / width) & "   " & maxIter & " iterations   N next  Q quit"
    Locate ROWS + 1, 1
    Color 15, 1
    Print status; Space(COLS - Len(status));
    Color 7, 0
End Sub

' Advance moves the flight one frame: dive, turn at MINW, glide out, switch.
Sub Advance()
    Dim nx As Integer = t Mod TARGETS + 1
    Dim f As Double
    If Not flyingOut Then
        width *= ZOOMIN
        If width < MINW Then
            flyingOut = True
            outFrom = width
        End If
    Else
        If outFrom < START Then width *= ZOOMOUT
        If width >= START Then
            ' Arrived at the overview: the next destination starts its dive.
            width = START
            t = nx
            cx = tRe(t)
            cy = tIm(t)
            flyingOut = False
        Else
            ' The centre glides linearly in width from here to the next one.
            f = (width - outFrom) / (START - outFrom)
            cx = tRe(t) + (tRe(nx) - tRe(t)) * f
            cy = tIm(t) + (tIm(nx) - tIm(t)) * f
        End If
    End If
End Sub

Dim k As String
Dim quit As Boolean = False
Cls
Do
    Draw
    frames += 1
    Sleep DELAY
    k = InKey
    Select Case k
        Case "q", "Q", Chr(27)
            quit = True
        Case "n", "N"
            If Not flyingOut Then
                flyingOut = True
                outFrom = width
            End If
        Case Else
    End Select
    If Not quit Then Advance
Loop Until quit

Dim bye As String = " Flight ended after " & frames & " frames."
Locate ROWS + 1, 1
Color 7, 0
Print bye; Space(COLS - Len(bye));

Data "Seahorse valley", -0.7436438870371587, 0.1318259042053120
Data "Spiral at c = i", 0, 1
Data "Dendrite", -0.10109636384562, 0.95628651080914
Data "Antenna", -1.543689012692076, 0
Data ".", 1, ":", 9, "-", 3, "=", 11, "+", 2, "*", 10
Data "o", 14, "O", 6, "%", 12, "&", 4, "#", 13, "@", 15
