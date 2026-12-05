' str_mid: Mid with two and three arguments; a start past the end gives ""
Dim s As String = "Hello, World"
Print Mid(s, 8)
Print Mid(s, 1, 5)
Print Mid(s, 5, 1)
Print Mid(s, 12, 5)
Print "[" & Mid(s, 13) & "]"
Print "[" & Mid(s, 3, 0) & "]"
Print Mid$(s, 8, 3)
