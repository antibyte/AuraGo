' EISENFLUT - field.bas: where the buildings of each mission stand (before the land is calculated) and the
' clearing of everything that lives on the field.
Import state
Import maths
Import shots
Import fx
Import swarm
Import structs
Import walkers
Public Dim fdN As Integer
Public Dim fdK(7) As Integer
Public Dim fdX(7), fdZ(7) As Double

' FieldClear removes shots, effects, drones, walkers, buildings and every target slot.
Public Sub FieldClear()
    Dim i As Integer : ShotsReset : FxReset : SwarmReset
    WalkersReset
    StructsReset
    For i = 0 To TGMAX
        tgKind(i) = 0
    Next
    bossOn = False : reqN = 0
End Sub

' MissionSetup sets biome and flat fdN of mission 1-6 (0: title land) and returns the landscape seed.
Public Function MissionSetup(m As Integer) As Integer
    Dim plan() As String = {"", "1,-150,-40|1,170,-130|1,10,-290", "5,0,140", "2,-180,-90|2,190,-60|2,-70,-290|2,150,-280", "4,0,40", "3,-200,-80|3,200,-110|3,-90,-310|3,120,-320", ""}
    Dim i As Integer
    Dim list() As String = Split(plan(m), "|")
    mission = m : biome = If(m >= 5, B_LAVA, If(m >= 3, B_ICE, B_DESERT)) : fdN = 0
    For i = 0 To UBound(list)
        Dim f() As String = Split(list(i), ",")
        If UBound(f) < 2 Then Continue For
        fdK(fdN) = CInt(Val(f(0))) : fdX(fdN) = Val(f(1)) : fdZ(fdN) = Val(f(2)) : flX(fdN) = fdX(fdN)
        flZ(fdN) = fdZ(fdN) : flR(fdN) = 18 : fdN += 1
    Next
    flX(fdN) = 0 : flZ(fdN) = If(m = 6, 300, 190) : flR(fdN) = 24 : flN = fdN + 1
    Return 1147 + m * 373
End Function
