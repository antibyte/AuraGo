' exceptions.bas: Exception and RuntimeError of the prelude (Part 0 section 7.2)
Public Class Exception
    Private __msg As String
    Private __stmt As Integer
    Sub New()
        __msg = "Exception"
    End Sub
    Sub New(message As String)
        __msg = message
    End Sub
    Overridable ReadOnly Property Message As String
        Get
            Return __msg
        End Get
    End Property
End Class

Public Class RuntimeError
    Inherits Exception
    Private __num As Integer
    Sub New(number As Integer)
        MyBase.New(__RuntimeText(number))
        __num = number
    End Sub
    ReadOnly Property Number As Integer
        Get
            Return __num
        End Get
    End Property
    ReadOnly Property Line As Integer
        Get
            Return __ErrLine(Me)
        End Get
    End Property
    ReadOnly Property File As String
        Get
            Return __ErrFile(Me)
        End Get
    End Property
End Class

' __RuntimeText is diag.RuntimeMessage; TestRuntimeMessages keeps the two equal.
Private Function __RuntimeText(number As Integer) As String
    Select Case number
        Case 3
            Return "Return without GoSub"
        Case 4
            Return "Out of DATA"
        Case 5
            Return "Illegal function call"
        Case 6
            Return "Overflow"
        Case 7
            Return "Out of memory"
        Case 9
            Return "Subscript out of range"
        Case 11
            Return "Division by zero"
        Case 13
            Return "Type mismatch"
        Case 20
            Return "Resume without error"
        Case 28
            Return "Out of stack space"
        Case 52
            Return "Bad file name or number"
        Case 53
            Return "File not found"
        Case 54
            Return "Bad file mode"
        Case 55
            Return "File already open"
        Case 61
            Return "Disk full"
        Case 62
            Return "Input past end of file"
        Case 64
            Return "Bad file name"
        Case 67
            Return "Too many files"
        Case 73
            Return "Advanced feature unavailable"
        Case 80
            Return "Thread was cancelled"
        Case 81
            Return "Deadlock"
        Case 91
            Return "Object variable not set"
        Case 92
            Return "AI model not available"
        Case 93
            Return "AI request failed"
        Case 94
            Return "AI job was cancelled"
        Case 95
            Return "Speech model not available"
        Case 96
            Return "Speech voice not available"
        Case 1000
            Return "Unhandled exception"
    End Select
    Return "Runtime error " & Str(number)
End Function

' __ErrNumber and __ErrText give Err.Number and Err.Description for a caught
' exception (P4a-13); lowering calls them by name when a Catch is entered.
Private Function __ErrNumber(e As Exception) As Integer
    Dim r As RuntimeError = TryCast(e, RuntimeError)
    If r Is Nothing Then Return 1000
    Return r.Number
End Function

Private Function __ErrText(e As Exception) As String
    Return e.Message
End Function
