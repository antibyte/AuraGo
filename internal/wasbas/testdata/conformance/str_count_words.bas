' str_count_words: count words with InStr from a moving start position
Dim s As String = "the quick brown fox"
Dim count As Integer = 1
Dim p As Integer = InStr(s, " ")
Do While p > 0
    count += 1
    p = InStr(p + 1, s, " ")
Loop
Print count
