' data_in_sub: Read and Restore inside a procedure use the one program-wide DATA table
Function NextWord() As String
    Dim w As String
    Read w
    Return w
End Function
Print NextWord(); " "; NextWord()
Restore
Print NextWord()
Data "alpha", "beta"
