package reference

// qbTopics are the P4b QB topics (P4b Part 0 section 11), in reference order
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
}
