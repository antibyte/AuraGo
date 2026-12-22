package builtins

func arrayBuiltins() []*Builtin {
	anyArray := Param{Name: "a", AnyArray: true}
	dimension := optArg("dimension", tI, 1)
	return []*Builtin{
		fn("CopyArray", "array", "Copies an array with its bounds and elements into independent, resizable storage.", nil,
			ov(BindIntrinsic, "copyarray", nil, anyArray)),
		fn("LBound", "array", "Returns the lower bound of dimension (default 1) of array a.", nil,
			withStmt(ov(BindIntrinsic, "lbound", tI, anyArray, dimension))),
		fn("UBound", "array", "Returns the upper bound of dimension (default 1) of array a.", nil,
			withStmt(ov(BindIntrinsic, "ubound", tI, anyArray, dimension))),
		special("ReDim", "array", "Re-allocates a dynamic array; Preserve keeps the overlapping elements.", nil),
		special("Erase", "array", "Resets arrays: dynamic arrays become empty, fixed arrays are cleared.", nil),
		special("Data", "data", "Lists constant numbers and strings for Read.", nil),
		special("Read", "data", "Reads the next Data items into variables.", nil),
		special("Restore", "data", "Moves the Data pointer to the start or to a label.", nil),
		constant("CRLF", "\r\n", "Carriage return plus line feed."),
		constant("LF", "\n", "Line feed."),
		constant("TAB", "\t", "Horizontal tab."),
		constant("QUOTE", "\"", "A double quote character."),
	}
}
