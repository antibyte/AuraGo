' str_trim: Trim, LTrim and RTrim remove spaces (U+0020) only
Dim s As String = "  a b  "
Print "[" & Trim(s) & "]"
Print "[" & LTrim(s) & "]"
Print "[" & RTrim(s) & "]"
Print Len(Trim(TAB & "x "))
Print "[" & Trim("   ") & "]"
Print "[" & Trim$(" q ") & LTrim$(" r") & RTrim$("s ") & "]"
