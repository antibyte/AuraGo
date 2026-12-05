' ctl_select_string: Select Case on strings with values, an ordinal To range and Is
Dim words(4) As String
words(0) = "apple" : words(1) = "kiwi" : words(2) = "zebra" : words(3) = "" : words(4) = "Mango"
Dim i As Integer
For i = 0 To 4
    Select Case words(i)
        Case ""
            Print "empty"
        Case "apple", "pear"
            Print "pome"
        Case "a" To "m"
            Print "a-m: "; words(i)
        Case Is >= "n"
            Print "n+: "; words(i)
        Case Else
            Print "else: "; words(i)
    End Select
Next
