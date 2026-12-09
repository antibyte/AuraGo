package diag

import "strconv"

// RuntimeMessage returns the English text of a runtime error number; an unknown
// number gives "Runtime error <n>". core.js carries the identical table.
func RuntimeMessage(number int) string {
	switch number {
	case 3:
		return "Return without GoSub"
	case 4:
		return "Out of DATA"
	case 5:
		return "Illegal function call"
	case 6:
		return "Overflow"
	case 7:
		return "Out of memory"
	case 9:
		return "Subscript out of range"
	case 11:
		return "Division by zero"
	case 13:
		return "Type mismatch"
	case 28:
		return "Out of stack space"
	case 52:
		return "Bad file name or number"
	case 53:
		return "File not found"
	case 62:
		return "Input past end of file"
	case 91:
		return "Object variable not set"
	case 1000:
		return "Unhandled exception"
	}
	return "Runtime error " + strconv.Itoa(number)
}
