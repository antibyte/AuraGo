' cls_cast_error: DirectCast to the wrong class raises error 13 at its statement
' expect-error: 13 @ 13
Class Fruit
End Class
Class Apple
    Inherits Fruit
End Class
Class Pear
    Inherits Fruit
End Class
Dim f As Fruit = New Pear()
Print "start"
Dim a As Apple = DirectCast(f, Apple)
Print "not reached"
