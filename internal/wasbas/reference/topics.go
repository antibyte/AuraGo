package reference

// topic is one hand-written reference topic (Part 0 section 4.4). Topics are
// English in every language (P2-22). Body is plain text with "\n" between
// paragraphs; Example is a runnable program in the formatter's style.
type topic struct {
	ID       string   `json:"id"`
	Title    string   `json:"title"`
	Keywords []string `json:"keywords"`
	Body     string   `json:"body"`
	Example  string   `json:"example"`
}

// coreTopics lists the P1 to P3 topics in reference order. topics_lang.go
// appends the P4a language topics to form topics.
var coreTopics = []topic{
	{
		ID:       "program",
		Title:    "Program structure",
		Keywords: []string{"Print", "End", "Option Explicit", ":", "_"},
		Body: "A WasBas program is one .bas file. It runs from the first statement to the last; there is no Main procedure. Sub and Function blocks can stand anywhere in the file and run only when they are called.\n" +
			"Each line holds one statement. A colon (:) puts several statements on one line, and a space plus underscore ( _) at the end of a line continues the statement on the next line.\n" +
			"Option Explicit is on by default, so every variable needs a Dim before it is used; Option Explicit Off allows undeclared Double variables. Names and keywords are not case-sensitive.\n" +
			"Print writes to the console: ; joins items, a comma moves to the next print zone, and a trailing ; keeps the cursor on the line. A number prints with a leading space, or with its minus sign. End stops the program early; End 3 stops it with exit code 3.",
		Example: `' A program runs from the first line to the last.
Dim name As String = "World"
Dim total As Integer
total = 1 + 2 + _
    3
Print "Hello, "; name; "!": Print "Total:"; total
`,
	},
	{
		ID:       "comments",
		Title:    "Comments",
		Keywords: []string{"'", "REM", "/'", "'/"},
		Body: "An apostrophe (') or REM starts a comment that runs to the end of the line. An apostrophe comment can also follow a statement on the same line.\n" +
			"A block comment starts with /' and ends with '/. It can span several lines.\n" +
			"The compiler ignores comments, and the formatter keeps them as written.",
		Example: `' A comment runs to the end of the line.
REM So does a line that starts with REM.
/' A block comment
   can span several lines. '/
Dim n As Integer = 3 ' a comment after a statement
Print "n ="; n
`,
	},
	{
		ID:       "types",
		Title:    "Data types",
		Keywords: []string{"Integer", "Long", "Single", "Double", "Boolean", "String"},
		Body: "Common types for variables and parameters\n" +
			"Integer: 32-bit whole numbers.\n" +
			"Long: 64-bit whole numbers.\n" +
			"Single: 32-bit floating point.\n" +
			"Double: 64-bit floating point.\n" +
			"Boolean: True or False.\n" +
			"String: text made of UTF-16 code units.\n" +
			"Byte, SByte, Short and UShort store smaller integers. UInteger and ULong are unsigned. Decimal keeps base-ten values, Char one Unicode scalar and Date a calendar day.\n" +
			"A whole-number literal is an Integer when it fits, otherwise a Long; a literal with a decimal point is a Double. Arithmetic uses the wider operand type (Integer < Long < Single < Double).\n" +
			"Storing a floating-point value in a whole-number variable rounds half to even, and the compiler warns when that happens implicitly. CInt, CLng, CSng and CDbl convert on purpose; CInt and CLng raise runtime error 6 (Overflow) when the value does not fit.\n" +
			"New variables start as 0, False or the empty string.",
		Example: `Dim count As Integer = 42
Dim big As Long = 3000000000
Dim ratio As Single = 0.5
Dim pi As Double = 3.14159
Dim ready As Boolean = True
Dim label As String = "types"
Print count; big; ratio; pi
Print ready; " "; label
Print CInt(2.5); CInt(3.5); CDbl(count) / 8
`,
	},
	{
		ID:       "dim",
		Title:    "Variables and Dim",
		Keywords: []string{"Dim", "As", "Shared", "Static"},
		Body: "Dim declares a variable: Dim count As Integer. Dim a, b As Integer gives both names the type Integer; Dim c As Double, t As String declares two types at once.\n" +
			"An initializer sets the start value: Dim n As Integer = 5. Without As, the type comes from the initializer, so Dim s = \"text\" is a String.\n" +
			"A Dim at the top level, outside any block, declares a global that every Sub and Function can use; Dim Shared means the same. A Dim inside a procedure or a block (If, For, Do, While, Select) is local to it and is reset each time the Dim runs. A local may hide a global, but not another local.\n" +
			"Static inside a procedure declares a local that keeps its value between calls; its initializer must be a constant.",
		Example: `Dim a, b As Integer
Dim c As Double, t As String
Dim n As Integer = 5
Dim s = "inferred String"
a = 7
b = 2
c = a / b
t = "c ="
Print a; b; n
Print t; c
Print s
If n > 0 Then
    Dim inner As Integer = n * 10
    Print "block local:"; inner
End If
`,
	},
	{
		ID:       "const",
		Title:    "Constants",
		Keywords: []string{"Const", "True", "False", "CRLF", "LF", "TAB", "QUOTE"},
		Body: "Const gives a name to a value that never changes: Const Limit = 100. The type comes from the value, or is given with As: Const Half As Double = 0.5.\n" +
			"The value must be known when compiling: literals, other constants and operators on them, as in Const Twice = Limit * 2. Assigning to a constant is a compile error.\n" +
			"True and False are the Boolean constants. The builtin string constants are CRLF (carriage return plus line feed), LF (line feed), TAB and QUOTE (a double quote).",
		Example: `Const Limit = 100
Const Half As Double = 0.5
Const Twice = Limit * 2
Const Greeting = "hi"
Print Limit; Twice; Half
Print QUOTE & Greeting & QUOTE; " has"; Len(Greeting); " letters"
Print True; " and "; False
`,
	},
	{
		ID:       "arrays",
		Title:    "Arrays",
		Keywords: []string{"ReDim", "Preserve", "Erase", "LBound", "UBound", "CopyArray", "To"},
		Body: "Dim a(5) As Integer declares a fixed array with the indexes 0 to 5. A lower bound can be given: Dim b(1 To 3) As String. Bounds may be computed at run time. Dim m(2, 3) As Double has two dimensions.\n" +
			"Dim d() As String declares a dynamic array. It stays empty (UBound -1) until ReDim d(1 To 10) allocates it. ReDim clears the elements; ReDim Preserve keeps the ones in the common index range. Erase empties a dynamic array and clears a fixed one.\n" +
			"LBound(a) and UBound(a) return the bounds; UBound(m, 2) asks for the second dimension. An index outside the bounds raises runtime error 9 (Subscript out of range).\n" +
			"Sub Fill(a() As Integer) and ByRef share the array. Explicit ByVal makes a private copy. CopyArray(a) creates an independent dynamic array with the same bounds and values.",
		Example: `Dim squares(1 To 5) As Integer
Dim grid(2, 3) As Integer
Dim names() As String
Dim i As Integer
For i = 1 To 5
    squares(i) = i * i
Next
Print squares(1); squares(5); LBound(squares); UBound(squares)
grid(2, 3) = 23
Print grid(2, 3); UBound(grid, 2)
Print UBound(names)
ReDim names(1)
names(0) = "Ada"
names(1) = "Linus"
ReDim Preserve names(2)
names(2) = "Grace"
For i = 0 To UBound(names)
    Print names(i); " ";
Next
Print
`,
	},
	{
		ID:       "type-blocks",
		Title:    "TYPE records",
		Keywords: []string{"Type", "End Type"},
		Body: "Type ... End Type defines a record with named fields. A field can be a basic type, another TYPE, a fixed array or a dynamic array such as values() As Integer. Use ReDim r.values(9) to change a dynamic field.\n" +
			"Dim p As Point creates a record value, and a dot reaches a field: p.x = 3. Arrays of records work too: pts(i).y = 0.\n" +
			"Assigning one record variable to another copies every field, nested records and array fields included, so the two stay independent.\n" +
			"A record passed ByRef lets the procedure change the caller's value; ByVal works on a copy.",
		Example: `Type Point
    x As Integer
    y As Integer
End Type
Type Box
    topLeft As Point
    size As Point
    label As String
End Type
Sub Grow(ByRef b As Box, amount As Integer)
    b.size.x += amount
    b.size.y += amount
End Sub
Dim a As Box
Dim c As Box
a.topLeft.x = 1
a.size.x = 4
a.size.y = 2
a.label = "first"
c = a
c.label = "copy"
Grow c, 10
Print a.label; a.size.x; a.size.y
Print c.label; c.size.x; c.size.y; c.topLeft.x
`,
	},
	{
		ID:       "operators",
		Title:    "Operators",
		Keywords: []string{"Mod", "And", "Or", "Not", "Xor", "Eqv", "Imp", "AndAlso", "OrElse", "&", "^", "\x5c"},
		Body: "Arithmetic: + - * / \x5c Mod ^. The / operator always divides in floating point (Single when both sides are Single, otherwise Double). \x5c is integer division and Mod the remainder; both truncate toward zero. ^ raises to a power.\n" +
			"Comparison: = <> < > <= >= give a Boolean. Strings compare by UTF-16 code unit, so \"B\" < \"a\".\n" +
			"Logic: Not, And, Or, Xor, Eqv and Imp work on Booleans, and bit by bit on whole numbers. AndAlso and OrElse short-circuit: the right side runs only when it matters.\n" +
			"& joins strings; numbers are converted with Str first.\n" +
			"Compound assignment updates a variable in place: += -= *= /= \x5c= ^= &=.\n" +
			"Precedence, tightest first: ^, unary minus, * and /, \x5c, Mod, + and -, &, comparisons, Not, And and AndAlso, Or and OrElse, Xor, Eqv, Imp. Parentheses group explicitly.",
		Example: "Dim a As Integer = 17\n" +
			"Dim b As Integer = 5\n" +
			"Dim s As String = \"Was\"\n" +
			"Print a + b; a - b; a * b; a / b\n" +
			"Print a \x5c b; a Mod b; b ^ 2\n" +
			"Print \"a > b: \"; a > b; \", a = b: \"; a = b\n" +
			"Print \"both: \"; a > 10 AndAlso b < 10\n" +
			"s &= \"Bas\" & \"!\"\n" +
			"a += 1\n" +
			"Print s; a\n",
	},
	{
		ID:       "strings",
		Title:    "Strings",
		Keywords: []string{"Len", "Left", "Right", "Mid", "InStr", "UCase", "LCase", "Trim", "Replace", "Str", "Val", "Chr", "Asc", "Split", "Join", "Format", "$"},
		Body: "A String holds text as UTF-16 code units. A literal is written in double quotes, and two double quotes inside stand for one: \"say \"\"hi\"\"\". The constant QUOTE holds the same character.\n" +
			"& joins strings and converts numbers with Str, which writes no leading space.\n" +
			"Positions count from 1. Len(s) is the length. Left(s, n), Right(s, n) and Mid(s, start[, length]) cut out parts; InStr([start,] s, find) finds text and returns 0 when it is missing. UCase and LCase change the letter case; Trim, LTrim and RTrim remove spaces; Replace(s, find, replacement) replaces every match.\n" +
			"Str(x) turns a number into text, and Val(s) reads the number at the start of s. Chr(code) and Asc(s) convert between a character and its code. String(n, code) and Space(n) repeat characters.\n" +
			"Split(s, separator) returns a String array, preserving empty fields. An empty separator splits into UTF-16 units. Join(parts, separator) combines a String array. Format(value, format) supports invariant D and X for integers, and F, E and G for numbers. For example, Format(12.5, \"F2\") returns \"12.50\".\n",
		Example: `Dim s As String = "Hello, World"
Print Len(s)
Print Left(s, 5); "|"; Mid(s, 8, 3); "|"; Right$(s, 3)
Print UCase(s); " "; LCase(s)
Print InStr(s, "World"); InStr(s, "xyz")
Print Replace(s, "World", "WasBas")
Print "[" & Trim("  padded  ") & "]"
Print "n=" & Str(42); Val("2.5") * 2
Print Chr(65); Asc("B"); " "; String(3, 42); " say ""hi"""
`,
	},
	{
		ID:       "if",
		Title:    "If ... Then ... Else",
		Keywords: []string{"If", "Then", "Else", "ElseIf", "End If"},
		Body: "Block form:\n" +
			"If condition Then\n    statements\nElseIf condition Then\n    statements\nElse\n    statements\nEnd If\n" +
			"ElseIf and Else are optional, and only the first branch whose condition is true runs.\n" +
			"Single-line form: If x > 3 Then Print \"big\" Else Print \"small\". Everything after Then on that line belongs to the If; colons join several statements.\n" +
			"A condition is a Boolean or a number, where 0 is False and anything else is True. AndAlso and OrElse combine conditions and skip the right side when the left side already decides.",
		Example: `Dim n As Integer
For n = 1 To 4
    If n = 1 Then
        Print "one"
    ElseIf n = 2 Then
        Print "two"
    Else
        Print "many:"; n
    End If
    If n Mod 2 = 0 Then Print "  even" Else Print "  odd"
Next
`,
	},
	{
		ID:       "select",
		Title:    "Select Case",
		Keywords: []string{"Select", "Case", "Is", "Case Else", "End Select"},
		Body: "Select Case compares one value with a list of cases and runs the first case that matches:\n" +
			"Select Case score\n    Case 100\n    Case 70 To 99\n    Case Is >= 50, 42\n    Case Else\nEnd Select\n" +
			"A case may list several values separated by commas, a range with To, or a comparison with Is. Case Else runs when no case matched. Numbers and strings both work; strings compare by code unit.\n" +
			"Exit Select leaves the block early.",
		Example: `Dim score As Integer
For score = 40 To 100 Step 30
    Select Case score
        Case 100
            Print score; " perfect"
        Case 70 To 99
            Print score; " good"
        Case Is >= 50
            Print score; " pass"
        Case Else
            Print score; " try again"
    End Select
Next
Dim word As String = "kiwi"
Select Case word
    Case "apple", "pear"
        Print "pome fruit"
    Case Else
        Print "other fruit: "; word
End Select
`,
	},
	{
		ID:       "for",
		Title:    "For ... Next",
		Keywords: []string{"For", "To", "Step", "Next"},
		Body: "For i = first To last [Step s] ... Next repeats with a counter. Step defaults to 1 and may be negative or fractional. The bounds and the step are evaluated once. The counter is tested before every pass, so the body may run zero times; after the loop it holds the first value that failed the test.\n" +
			"Next may repeat the counter name: Next i.\n" +
			"Exit For leaves the loop, and Continue For moves on to the next value. Loops can be nested.",
		Example: `Dim i As Integer
Dim total As Integer
For i = 1 To 5
    total += i
Next i
Print "sum of 1 to 5:"; total
For i = 10 To 0 Step -5
    Print i;
Next
Print
Dim x As Double
For x = 0 To 1 Step 0.25
    Print x;
Next
Print
`,
	},
	{
		ID:       "do",
		Title:    "Do ... Loop",
		Keywords: []string{"Do", "Loop", "While", "Until"},
		Body: "Do ... Loop comes in five forms:\n" +
			"Do While cond ... Loop and Do Until cond ... Loop test before each pass.\n" +
			"Do ... Loop While cond and Do ... Loop Until cond test after each pass, so the body runs at least once.\n" +
			"Do ... Loop without a condition repeats until Exit Do, End or GoTo leaves it.\n" +
			"While repeats as long as the condition is true; Until repeats until it becomes true. Exit Do leaves the loop, and Continue Do starts the next pass.",
		Example: `Dim n As Integer = 1
Do While n < 100
    n *= 3
Loop
Print "first power of 3 above 100:"; n
Dim k As Integer
Do
    k += 1
Loop Until k * k > 50
Print "first k with k * k > 50:"; k
Dim count As Integer
Do
    count += 1
    If count = 3 Then Exit Do
Loop
Print "count ="; count
`,
	},
	{
		ID:       "while",
		Title:    "While ... Wend",
		Keywords: []string{"While", "Wend"},
		Body: "While condition ... Wend repeats the body as long as the condition is true. The test comes before each pass, so the body may not run at all; it works like Do While ... Loop.\n" +
			"Exit While leaves the loop, and Continue While goes back to the test.",
		Example: `Dim n As Integer = 1
Dim steps As Integer
While n < 1000
    n *= 2
    steps += 1
Wend
Print n; " after"; steps; " doublings"
`,
	},
	{
		ID:       "exit-continue",
		Title:    "Exit and Continue",
		Keywords: []string{"Exit", "Continue", "Return"},
		Body: "Exit For, Exit Do and Exit While leave the innermost loop of that kind; Exit Select leaves a Select Case block.\n" +
			"Exit Sub and Exit Function return from the procedure at once. A Function keeps the result assigned so far.\n" +
			"Continue For, Continue Do and Continue While skip the rest of the body and start the next pass of the innermost loop of that kind; For steps its counter first.\n" +
			"Return leaves a Sub, and Return value leaves a Function with that result.\n" +
			"Statements right after an unconditional Exit, Continue or Return can never run, and the compiler warns about them.",
		Example: `Function FirstDivisor(n As Integer) As Integer
    FirstDivisor = n
    Dim d As Integer
    For d = 2 To n - 1
        If n Mod d = 0 Then
            FirstDivisor = d
            Exit Function
        End If
    Next
End Function
Dim i As Integer
For i = 1 To 10
    If i Mod 3 = 0 Then Continue For
    If i > 7 Then Exit For
    Print i;
Next
Print
Print FirstDivisor(91); FirstDivisor(13)
`,
	},
	{
		ID:       "goto",
		Title:    "GoTo and labels",
		Keywords: []string{"GoTo", "label"},
		Body: "A label marks a place in the code. A name label is a name and a colon alone on a line (Again:); a line-number label is a number at the start of a line (100 Print \"x\").\n" +
			"GoTo label continues at that label. Labels belong to one procedure, or to the top-level code, and GoTo cannot jump out of it.\n" +
			"Statements after an unconditional GoTo are unreachable until the next label, and the compiler warns about them. Restore can also name a label (see Data).\n" +
			"Loops and Select Case are usually clearer; GoTo is there for classic BASIC programs.",
		Example: `Dim n As Integer
Again:
n += 1
If n Mod 2 = 0 Then GoTo Even
Print n; " is odd"
GoTo Check
Even:
Print n; " is even"
Check:
If n < 4 Then GoTo Again
20 Print "done"
`,
	},
	{
		ID:       "procedures",
		Title:    "Sub and Function",
		Keywords: []string{"Sub", "Function", "ByVal", "ByRef", "Optional", "Return", "End Sub", "End Function"},
		Body: "Sub Name(parameters) ... End Sub declares a procedure. Call it with its name and the arguments without parentheses: Greet \"Ada\", 2.\n" +
			"Function Name(parameters) As Type ... End Function returns a value. Assign the result to the function name or use Return value, and call it with parentheses: x = Twice(4).\n" +
			"A parameter is written name As Type. Parameters are ByVal by default, so the procedure works on a copy; ByRef copies the final value back into the caller's variable. Array parameters share their storage unless marked ByVal. Optional parameters need a constant default: Optional times As Integer = 1.\n" +
			"Procedures may call themselves. Variables declared inside a procedure are local; top-level Dim variables are global.",
		Example: `Sub Greet(who As String, Optional times As Integer = 1)
    Dim i As Integer
    For i = 1 To times
        Print "Hello, "; who
    Next
End Sub
Function Twice(x As Integer) As Integer
    Twice = x * 2
End Function
Function Fact(n As Integer) As Long
    If n <= 1 Then Return 1
    Return n * Fact(n - 1)
End Function
Sub Bump(ByRef counter As Integer)
    counter += 1
End Sub
Dim c As Integer = 5
Greet "Ada"
Greet "Linus", 2
Print Twice(21); Fact(10)
Bump c
Print c
`,
	},
	{
		ID:       "data",
		Title:    "Data, Read and Restore",
		Keywords: []string{"Data", "Read", "Restore"},
		Body: "Data lists constant numbers and quoted strings. Data lines can stand anywhere; their items form one list in program order.\n" +
			"Read takes the next items into variables: Read name, price. Restore goes back to the first item, and Restore label to the first item after that label.\n" +
			"Numbers are stored as Double and converted when they are read; reading a number into a String gives its text as written. Reading a string into a numeric variable raises runtime error 13 (Type mismatch), and reading past the last item raises error 4 (Out of DATA).",
		Example: `Dim fruit As String
Dim price As Double
Dim total As Double
Dim i As Integer
For i = 1 To 3
    Read fruit, price
    Print fruit; ":"; price
    total += price
Next
Print "total:"; total
Restore
Read fruit
Print "first again: "; fruit
Restore Plums
Read fruit, price
Print "from the label: "; fruit; price
Data "apple", 0.5, "pear", 0.75
Plums:
Data "plum", 1.25
`,
	},
	{
		ID:       "graphics",
		Title:    "Graphics",
		Keywords: []string{"Screen", "Cls", "RGB", "PSet", "Line", "Rect", "Circle", "Ellipse", "Triangle", "DrawText", "LoadImage", "CreateImage", "DrawSprite", "Camera"},
		Body: "Screen w, h opens the graphics screen and clears it; each side is 16 to 2048 pixels, and the size is 640 x 360 until Screen is called. From the first Screen or drawing call the canvas replaces the text console; Print output still reaches the console panel.\n" +
			"Colours are Integers &HRRGGBB, and RGB(r, g, b) builds one. Cls colour clears the graphics screen. PSet, Line, Rect, Circle, Ellipse and Triangle take Double coordinates; False as the last argument draws an outline. LineWidth, SetAlpha and SetBlend change all later drawing, and DrawText x, y, text writes at TextSize pixels.\n" +
			"LoadImage(\"assets/hero.png\") loads an image from the project's assets folder; CreateImage(w, h) makes a transparent one for SetPixel and GetPixel. Both return a handle. DrawImage draws a whole image, and DrawSprite img, x, y, angle, scale, frame draws one frame centred on x, y (SetFrames splits an image into frames).\n" +
			"Camera x, y, zoom, angle shows world point x, y at the screen centre, and CameraOff goes back to plain screen pixels. Everything drawn appears at the next Flip.",
		Example: `' Shapes, a sprite made pixel by pixel, a camera and text.
Screen 320, 180
Cls RGB(16, 24, 48)
Rect 10, 10, 80, 40, RGB(0, 200, 120)
Rect 100, 10, 80, 40, RGB(255, 200, 0), False
Circle 240, 30, 20, RGB(200, 60, 200)
Line 10, 70, 310, 70, RGB(255, 255, 255)
PSet 300, 160, RGB(255, 0, 0)
Dim star As Integer = CreateImage(3, 3)
SetPixel star, 1, 0, RGB(255, 255, 0)
SetPixel star, 0, 1, RGB(255, 255, 0)
SetPixel star, 1, 1, RGB(255, 255, 255)
SetPixel star, 2, 1, RGB(255, 255, 0)
SetPixel star, 1, 2, RGB(255, 255, 0)
Camera 160, 120, 4
DrawSprite star, 160, 120, 45
CameraOff
DrawText 10, 150, "Hello, graphics", RGB(255, 255, 255)
Flip
Print "star:"; ImageWidth(star); " x"; ImageHeight(star); ", centre"; GetPixel(star, 1, 1)
`,
	},
	{
		ID:       "game-loop",
		Title:    "Game loop and input",
		Keywords: []string{"Flip", "DeltaTime", "FixedStep", "SetFPS", "Millisecs", "KeyDown", "KeyHit", "MouseX", "MouseY", "MouseDown", "JoyDown", "TouchCount"},
		Body: "A game runs in a loop: read input, update the world, draw, then Flip. Flip shows the frame and waits for the next display frame; headless runs do not wait. SetFPS n caps the rate (0 = the display rate).\n" +
			"DeltaTime() returns the seconds the last frame took (1/60 before the first Flip). For steady physics, update inside Do While FixedStep(1 / 60) ... Loop: each True uses up one step of saved frame time, so updates keep pace with real time. Millisecs() returns the milliseconds since the start.\n" +
			"KeyDown(KEY_LEFT) is True while a key is held, and KeyHit(KEY_SPACE) is True once per press. The KEY_ constants name the keys: KEY_A, KEY_1, KEY_ENTER, KEY_UP and so on. MouseX(), MouseY(), MouseDown(1) and MouseHit(1) read the pointer in screen pixels, and MouseZ() sums wheel steps. JoyCount, JoyDown and JoyAxis read gamepads; TouchCount, TouchX and TouchY read touches.\n" +
			"A game usually ends with If KeyHit(KEY_ESCAPE) Then End inside its loop.",
		Example: `' A frame loop: input, fixed-step updates, drawing, Flip.
Screen 320, 180
Dim x As Double = 160
Dim updates As Integer
Dim frame As Integer
For frame = 1 To 5
    If KeyDown(KEY_RIGHT) Then x += 2
    If KeyHit(KEY_SPACE) Then Print "jump!"
    If MouseDown(1) Then x = MouseX()
    Do While FixedStep(1 / 60)
        updates += 1
    Loop
    Cls RGB(0, 0, 32)
    Rect x - 8, 150, 16, 16, RGB(0, 255, 0)
    DrawText 4, 4, "Hold Right to move", RGB(255, 255, 255)
    Flip
Next
Print "frames:"; frame - 1; " updates:"; updates; " ms:"; Millisecs()
Print "last frame took"; DeltaTime(); " s"
`,
	},
	{
		ID:       "sound",
		Title:    "Sound",
		Keywords: []string{"Sound", "Beep", "LoadSound", "PlaySound", "LoopSound", "SoundLevel", "MicLevel", "StopSound", "FreeSound", "SynthPatch", "SynthEnvelope", "SynthFilter", "SynthEffect", "SynthNote", "SynthStop", "MidiMessage", "LoadMidi", "LoadMod", "ModRow", "ModOrder", "LoadBfxr", "Bfxr", "SoundPlaying", "SoundPosition", "SoundDuration", "Speak", "Speaking", "StopSpeech", "SpeechVoice"},
		Body: "Click inside the running program to enable audio. Sound freq, ms, wave queues tones (20–20000 Hz, 0 for rest, 1–10000 ms). Waves 0–3 are square, triangle, sine and saw. Beep plays 800 Hz for 250 ms.\n" +
			"LoadSound, LoadMidi, LoadMod and LoadBfxr read assets/. Bfxr creates game effects. PlaySound or LoopSound takes a handle, volume 0–4, pan -1 to 1 and pitch 0.25–4. StopSound stops it. FreeSound releases it.\n" +
			"Check SoundPlaying, SoundPosition and SoundDuration or ModOrder and ModRow. SoundLevel and MicLevel measure output and optional input (bands 1–3, bass to treble). MicLevel is -1 until enabled.\n" +
			"SynthPatch selects an instrument on channels 1–16. SynthNote plays a MIDI pitch for a duration in ms (0 holds until SynthStop). Shape it with SynthEnvelope, SynthFilter and SynthEffect. Effect channel 0 changes the mix. MidiMessage drives the synth.\n" +
			"Speak queues local browser speech. SpeechVoice lists names from 0. Speaking checks for pending lines. StopSpeech cancels them. Provide captions if needed.",
		Example: `' Roll a chord and let the echo fade.
SynthPatch 1, "epiano"
SynthEffect 1, "delay", 0.3, 250
SynthNote 1, 60, 700
SynthNote 1, 64, 600, 0.7, -0.5, 100
SynthNote 1, 67, 500, 0.7, 0.5, 200
Print "C major"
`,
	},
}
