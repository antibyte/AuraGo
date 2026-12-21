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
	case 20:
		return "Resume without error"
	case 28:
		return "Out of stack space"
	case 52:
		return "Bad file name or number"
	case 53:
		return "File not found"
	case 54:
		return "Bad file mode"
	case 55:
		return "File already open"
	case 61:
		return "Disk full"
	case 62:
		return "Input past end of file"
	case 64:
		return "Bad file name"
	case 67:
		return "Too many files"
	case 73:
		return "Advanced feature unavailable"
	case 80:
		return "Thread was cancelled"
	case 81:
		return "Deadlock"
	case 91:
		return "Object variable not set"
	case 92:
		return "AI model not available"
	case 93:
		return "AI request failed"
	case 94:
		return "AI job was cancelled"
	case 95:
		return "Speech model not available"
	case 96:
		return "Speech voice not available"
	case 1000:
		return "Unhandled exception"
	}
	return "Runtime error " + strconv.Itoa(number)
}
