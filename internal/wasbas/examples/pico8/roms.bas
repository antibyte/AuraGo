' roms.bas - the three MIT cartridges travel with exported projects.
Import neonwake
Import moonorchard
Import relayzero
Public Function GameCart(id As Integer) As String
    Select Case id
        Case 1
            Return neonwake()
        Case 2
            Return moonorchard()
        Case 3
            Return relayzero()
    End Select
    Return ""
End Function
