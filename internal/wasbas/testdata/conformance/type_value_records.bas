' Nullable presence and tuple element types survive assignment and calls.
Function Label(pair As (Integer, String)) As String
    Return pair.Item2 & pair.Item1
End Function
Dim n As Integer? = Nothing
Print n Is Nothing
Print n
n = 7
Print n.HasValue; n.Value
Dim pair = (n.Value, "item")
Dim original = pair
pair.Item1 = 8
Print Label(original); Label(pair)
n = Nothing
Print n IsNot Nothing
