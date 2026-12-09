' cls_typeof: TypeOf Is and IsNot test classes and interfaces; Nothing is of no type
Interface IFly
    Sub Fly()
End Interface
Class Vehicle
End Class
Class Car
    Inherits Vehicle
End Class
Class Plane
    Inherits Vehicle
    Implements IFly
    Sub Fly()
        Print "zoom"
    End Sub
End Class
Class Jet
    Inherits Plane
End Class
Function Kinds(v As Vehicle) As String
    Dim s As String = ""
    If TypeOf v Is Vehicle Then s = s & "V"
    If TypeOf v Is Car Then s = s & "C"
    If TypeOf v Is Plane Then s = s & "P"
    If TypeOf v Is Jet Then s = s & "J"
    If TypeOf v Is IFly Then s = s & "F"
    Return "[" & s & "]"
End Function
Print "vehicle " & Kinds(New Vehicle())
Print "car " & Kinds(New Car())
Print "plane " & Kinds(New Plane())
Print "jet " & Kinds(New Jet())
Print "nothing " & Kinds(Nothing)
Dim f As IFly = New Jet()
Print "fly is jet " & (TypeOf f Is Jet) & ", is car " & (TypeOf f Is Car)
f.Fly()
Dim c As New Car
Print "car isnot plane " & (TypeOf c IsNot Plane) & ", isnot vehicle " & (TypeOf c IsNot Vehicle)
