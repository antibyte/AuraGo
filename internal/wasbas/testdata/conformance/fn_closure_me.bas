' fn_closure_me: a lambda in an instance member captures Me and reads and writes its fields and methods
Class Account
    Public Owner As String
    Private balance As Integer
    Sub New(who As String)
        Owner = who
    End Sub
    Function Depositor() As Sub(Integer)
        Return Sub(v) balance += v
    End Function
    Function Reporter() As Function() As String
        Return Function() Owner & " has " & Me.Total()
    End Function
    Function Total() As Integer
        Return balance
    End Function
    Function Scaled(factor As Integer) As Function(Integer) As Integer
        Return Function(v) v * factor + balance
    End Function
    Function Chain() As Function() As Function() As Integer
        Return Function() As Function() As Integer
            Return Function() balance * 100
        End Function
    End Function
End Class
Dim acc As New Account("ann")
Dim pay As Sub(Integer) = acc.Depositor()
Dim report As Function() As String = acc.Reporter()
pay(5)
pay(7)
Print report()
acc.Owner = "bob"
Print report()
Dim sc As Function(Integer) As Integer = acc.Scaled(3)
Print "scaled " & sc(2)
Dim outer As Function() As Function() As Integer = acc.Chain()
Dim inner As Function() As Integer = outer()
pay(1)
Print "chain " & inner()
Dim other As New Account("cy")
Dim pay2 As Sub(Integer) = other.Depositor()
pay2(4)
Print other.Total() & " " & acc.Total()
