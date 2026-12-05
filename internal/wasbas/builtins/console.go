package builtins

func hostErr(target string, params ...Param) Overload {
	o := ov(BindHost, target, tV, params...)
	o.Stmt = true
	o.ErrCode = true
	return o
}

func consoleBuiltins() []*Builtin {
	sleep := sub("Sleep", "console", "Waits ms milliseconds; without an argument it waits for a key.", nil,
		ov(BindHost, "wb.sleep", tV, optArg("ms", tI, -1)))
	sleep.Suspends = true
	return []*Builtin{
		special("Print", "console", "Writes values to the console; ';' joins, ',' moves to the next zone.", []string{"?"}),
		special("Input", "console", "Reads a line from the console into one or more variables.", nil),
		special("LineInput", "console", "Reads a whole line from the console into a String variable.", []string{"Line Input"}),
		fn("InKey", "console", "Returns the next key from the key queue, or \"\" when there is none.", []string{"InKey$"},
			ov(BindHost, "wb.inkey", tStr)),
		sleep,
		sub("Cls", "console", "Clears the text screen; with a colour it clears the graphics screen.", nil,
			ov(BindHost, "wb.cls", tV), ov(BindHost, "wb_gfx.clear", tV, arg("color", tI))),
		sub("Locate", "console", "Moves the cursor; an omitted row or col keeps its value.", nil,
			hostErr("wb.locate", optArg("row", tI, -1), optArg("col", tI, -1))),
		sub("Color", "console", "Sets the foreground and background colours (0-15).", nil,
			hostErr("wb.color", optArg("fg", tI, -1), optArg("bg", tI, -1))),
		sub("Width", "console", "Sets the screen size (40 or 80 columns; 25, 43 or 50 rows) and clears it.", nil,
			hostErr("wb.width", arg("cols", tI), optArg("rows", tI, -1))),
		fn("Timer", "console", "Returns the seconds since midnight (virtual in headless runs).", nil,
			ov(BindHost, "wb.timer", tD)),
		special("End", "control", "Ends the program, optionally with an exit code.", nil),
		special("Stop", "control", "Pauses in the debugger; does nothing in P1.", nil),
	}
}
