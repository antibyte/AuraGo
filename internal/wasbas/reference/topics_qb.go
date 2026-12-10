package reference

// qbTopics are the QB topics of P4b and P4c (Part 0 section 11), in reference order
// after "exceptions". Each example starts with '$DIALECT: QB, compiles at L1
// without any diagnostic and runs to the end. The formatter returns QB files
// unchanged, so TestTopicExamplesRun's format check holds by construction.
var qbTopics = []topic{
	{
		ID:       "qb",
		Title:    "QB mode",
		Keywords: []string{"'$DIALECT: QB", "DEFINT", "GOSUB", "SWAP", "SHARED", "DEF FN", "DATA", "PRINT USING", "WRITE"},
		Body: "'$DIALECT: QB on line 1 (or \"dialect\": \"qb\" in wasbas.json) puts a file in QB mode, the QBasic dialect. Suffixes give types: % INTEGER (16 bits), & LONG (32 bits), ! SINGLE, # DOUBLE, $ STRING. Other names take the type of their DEFINT ... DEFSTR letter range, else SINGLE. DIM is optional; an array used without DIM ends at index 10.\n" +
			"GOSUB label ... RETURN runs a subroutine, ON n GOTO or GOSUB picks a label by number, and line numbers are labels. A SUB sees module variables only through DIM SHARED, COMMON or its own SHARED statement. Parameters are ByRef. DEF FNsq(x) = x * x is a one-line function.\n" +
			"DATA items may be unquoted text. SWAP a, b exchanges two values, MID$(s$, 2) = \"xy\" overwrites characters, WRITE prints values separated by commas, and PRINT USING formats with fields such as ##.## and &.\n" +
			"PRINT puts a space (or the minus sign) before a number and a space after it. SINGLE shows 7 digits and DOUBLE 16, with no 0 before the point: STR$(.5) is \" .5\". QB programs run checked, so an overflow raises error 6. QBasic words for hardware, DOS, events and printers give WB4101 to WB4108.",
		Example: `'$DIALECT: QB
' QB mode: suffixes, DEFINT, GOSUB, raw DATA and PRINT USING
DEFINT I-N
total! = 0
FOR i = 1 TO 3
    READ item$, price!
    GOSUB AddItem
NEXT i
PRINT USING "Total: ##.##"; total!
END

AddItem:
PRINT USING "& ##.##"; item$; price!
total! = total! + price!
RETURN

DATA apple, 1.25, pear, .5, plum, 2
`,
	},
	{
		ID:       "on-error",
		Title:    "On Error and Resume",
		Keywords: []string{"On Error", "On Error GoTo", "Resume", "Resume Next", "Err", "Erl", "Error"},
		Body: "In QB mode, ON ERROR GOTO label sends a runtime error to the handler at label. There ERR is the error number and ERL the last line number at or before the failing statement, or 0. RESUME runs the failing statement again, RESUME NEXT goes on after it and RESUME label continues at label.\n" +
			"ON ERROR GOTO 0 turns the handler off; inside a handler it passes the error on to the caller's handler or stops the program. ON ERROR RESUME NEXT skips every failing statement. ERROR n raises error n (1 to 255, else error 5). RESUME without an active error raises error 20.\n" +
			"ON ERROR inside a SUB or FUNCTION arms a handler of that procedure. An error in a procedure without a handler goes to the handler of its caller, where the CALL counts as the failing statement. Out of memory (7), stack overflow (28) and the run limits stay fatal.\n" +
			"Files in the default dialect use Try ... Catch instead (topic exceptions). There a RuntimeError also has Line and File: the line and file of the statement that raised it.",
		Example: `'$DIALECT: QB
' ON ERROR GOTO sends a runtime error to a handler; RESUME NEXT goes on after the failing statement
ON ERROR GOTO Handler
DIM v%(2)
FOR i% = 1 TO 3
    v%(i%) = i% * 10
NEXT i%
PRINT "filled"
10 ERROR 42
PRINT "done"
END

Handler:
PRINT "error"; ERR; "near line"; ERL
RESUME NEXT
`,
	},
	{
		ID:       "qb-graphics",
		Title:    "QB graphics",
		Keywords: []string{"SCREEN", "PSET", "PRESET", "LINE", "CIRCLE", "PAINT", "DRAW", "PALETTE", "POINT", "WAIT"},
		Body: "SCREEN m opens a QB graphics screen: 1 (320x200, 4 colours), 2 (640x200, 2), 7 (320x200, 16), 9 (640x350, 16), 12 (640x480, 16) or 13 (320x200, 256). Each SCREEN starts fresh, and SCREEN 0 shows the text console again.\n" +
			"PSET (x, y), c and PRESET set a point, LINE (x1, y1)-(x2, y2), c[, B|BF][, style] draws a line or box, CIRCLE (x, y), r[, c[, start, end[, aspect]]] a circle or arc (radians), PAINT (x, y), c[, border] fills a 4-connected area, and DRAW \"U10 R10 D10 L10\" moves a pen. STEP (dx, dy) counts from the last point. Coordinates round like CINT; a colour outside the mode raises error 5.\n" +
			"POINT(x, y) reads a palette index, or -1 off the screen. PALETTE attr, 65536 * b + 256 * g + r sets a colour from parts 0 to 63, PALETTE alone restores the default, and pixels already drawn change colour too.\n" +
			"PRINT, CLS, COLOR and LOCATE draw text on the graphics screen; INPUT shows the text console while it waits. WAIT &H3DA, 8 shows the frame and waits for the next one, like Flip. VIEW, WINDOW, PCOPY and graphics GET/PUT give WB4105.",
		Example: `'$DIALECT: QB
' Draw in SCREEN 13, read pixels back with POINT, then report on the console
SCREEN 13
LINE (10, 10)-(100, 60), 4, B
CIRCLE (160, 100), 40, 14
PAINT (160, 100), 1, 14
PSET (5, 5), 2
a% = POINT(10, 10): b% = POINT(160, 100): c% = POINT(5, 5): d% = POINT(400, 0)
SCREEN 0
PRINT "box"; a%; "disc"; b%; "point"; c%; "outside"; d%
`,
	},
	{
		ID:       "qb-sound",
		Title:    "QB sound and music",
		Keywords: []string{"SOUND", "PLAY", "MML", "MB", "MF"},
		Body: "SOUND freq, ticks plays a tone. A tick is 1/18.2 s, so SOUND 440, 18.2 lasts one second. freq is 37 to 20000 Hz (higher is silence) and ticks 0 to 65535, else error 5.\n" +
			"PLAY \"...\" plays QBasic music strings: notes A to G with # or + (sharp) and - (flat) and an optional length (C8), Pn a pause, N0 to N84 a note number, O0 to O6 or < and > the octave, L1 to L64 the default length, T32 to T255 the tempo in quarter notes per minute, and a dot for 1.5 times the length. MN, ML and MS sound 7/8, all or 3/4 of a note. Defaults: T120 L4 O4 MN MF. O3 C is middle C and N46 is 440 Hz. Spaces are skipped and lower case works.\n" +
			"In MF mode PLAY waits until its own notes end; after MB it returns at once and the notes play in the background, so a game keeps drawing. The settings last for the whole run, and SOUND follows MB and MF too. X, = and unknown letters raise error 5, and so does a note longer than one hour. ON PLAY and PLAY ON give WB4104, PLAY(n) WB4001. The default dialect has Sound freq, ms, wave instead (topic sound).",
		Example: `'$DIALECT: QB
' PLAY waits for its notes in MF mode; after MB it returns at once
t0 = TIMER
PLAY "T120 L4 O3 C D E"
PRINT "three quarter notes take"; CLNG((TIMER - t0) * 1000); "ms"
t0 = TIMER
SOUND 440, 18.2
PRINT "SOUND 440, 18.2 takes"; CLNG((TIMER - t0) * 1000); "ms"
t0 = TIMER
PLAY "MB L8 C E G > C"
PRINT "in the background it takes"; CLNG((TIMER - t0) * 1000); "ms"
`,
	},
	{
		ID:       "qb-files",
		Title:    "QB files and saved data",
		Keywords: []string{"OPEN", "CLOSE", "PRINT #", "WRITE #", "INPUT #", "LINE INPUT #", "EOF", "LOF", "FREEFILE", "KILL", "SaveData", "LoadData", "DeleteData"},
		Body: "OPEN f$ FOR INPUT, OUTPUT or APPEND AS #n opens a text file under a number from 1 to 255; FREEFILE gives a free one. CLOSE #n closes one file and CLOSE alone all. PRINT #n, WRITE #n, INPUT #n and LINE INPUT #n write and read like their console forms; the comma after #n is required. EOF(n) is -1 at the end of an INPUT file, LOF(n) is the length in characters, and KILL f$ deletes a file.\n" +
			"Files live in the program's store, not on a disk: a name has 1 to 64 letters, digits, _, - and . (not first), no folders, and any case. A project has one store of up to 1,048,576 characters. The IDE saves it with the project; headless runs start with an empty store. Writes count when the file is closed or the program ends.\n" +
			"SaveData key$, value$, LoadData(key$) and DeleteData key$ keep single values in the same store, in both dialects; LoadData gives \"\" for a missing key. Errors: 52 bad number, 53 not found, 54 wrong mode, 55 already open, 61 store full, 62 past the end, 64 bad name, 67 no free number. RANDOM, BINARY, GET #, PUT # and FIELD give WB4102.",
		Example: `'$DIALECT: QB
' Write a file, append to it, then read it back line by line
OPEN "notes.txt" FOR OUTPUT AS #1
PRINT #1, "first"
WRITE #1, "second", 2
CLOSE #1
OPEN "notes.txt" FOR APPEND AS #1
PRINT #1, "third"
CLOSE #1
OPEN "notes.txt" FOR INPUT AS #1
PRINT "length" + STR$(LOF(1))
DO WHILE NOT EOF(1)
    LINE INPUT #1, l$
    PRINT l$
LOOP
CLOSE #1
KILL "notes.txt"
`,
	},
}
