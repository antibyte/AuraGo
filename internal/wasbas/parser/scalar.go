package parser

func scalarSuffix(suffix byte) string {
	switch suffix {
	case 'U':
		return "UInteger"
	case 'L':
		return "ULong"
	case 'D':
		return "Decimal"
	case 'C':
		return "Char"
	case 'T':
		return "Date"
	}
	return ""
}
