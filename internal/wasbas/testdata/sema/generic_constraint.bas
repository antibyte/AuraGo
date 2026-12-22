Function Id(Of T As Class)(x As T) As T
Return x
End Function
Print Id(1)
' expect: WB2222 @4:7
