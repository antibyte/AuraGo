' cls_shared: Shared fields, constants and methods exist once per class, reached by class or object
Class Ticket
    Public Shared Issued As Integer = 100
    Public Shared Prefix As String = "T-"
    Public Const Limit As Integer = 103
    Public Number As Integer
    Sub New()
        Issued += 1
        Number = Issued
    End Sub
    Public Shared Function Remaining() As Integer
        Return Limit - Issued
    End Function
    Function Code() As String
        Return Prefix & Number
    End Function
End Class
Print "start " & Ticket.Issued & " left " & Ticket.Remaining()
Dim a As New Ticket
Dim b As New Ticket
Print a.Code() & " " & b.Code()
Ticket.Prefix = "X-"
Print a.Code() & " left " & Ticket.Remaining & " limit " & Ticket.Limit
Print "via object " & b.Issued
