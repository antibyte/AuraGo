' exc_propagate_calls: an error deep in a call chain skips the rest of every caller up to the handler
Class Account
    Public Balance As Integer
    Sub Withdraw(amount As Integer)
        If amount > Balance Then Throw New Exception("short by " & (amount - Balance))
        Balance -= amount
    End Sub
End Class
Function Spend(acc As Account, amount As Integer) As Integer
    acc.Withdraw(amount)
    Print "spent " & amount
    Return acc.Balance
End Function
Function Budget(acc As Account, items() As Integer) As Integer
    Dim i As Integer
    Dim last As Integer
    For i = 0 To UBound(items)
        last = Spend(acc, items(i))
    Next
    Return last
End Function
Dim wallet As New Account
wallet.Balance = 10
Dim plan(2) As Integer
plan(0) = 3
plan(1) = 9
plan(2) = 1
Dim rest As Integer = -1
Try
    rest = Budget(wallet, plan)
    Print "never"
Catch e As Exception
    Print "stopped: " & e.Message & ", balance " & wallet.Balance & ", rest " & rest
End Try
Print "err " & Err.Number & " " & Err.Description
Dim none As Account
Try
    rest = Spend(none, 1)
Catch e As RuntimeError
    Print "error " & e.Number & " rest " & rest
End Try
