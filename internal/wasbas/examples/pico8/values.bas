' values.bas - tagged PICO values, interned keys and bounded table storage.
' Only nil and false are falsy. Numbers occupy the signed 16.16 interval.
Public Const VNIL = 65536
Public Const VFALSE = 65537
Public Const VTRUE = 65538
Public Const VSTR = 100000
Public Const VTAB = 200000
Public Const VFN = 300000
Public Const VHOST = 400000
Public Dim failure As String, sourceLine As Integer
Public Dim words(32767) As String, globals(32767) As Double
Dim stringUnits As Integer
Dim buckets(4095) As Integer, chain(32767) As Integer, symbols As Integer
Public Dim metaId(4095) As Integer, indexId As Integer
Public Dim parentEnv(4095) As Integer, entryIP(4095) As Integer
Public Dim fields(4095) As Integer, fieldNext(32767) As Integer
Public Dim fkey(32767) As Double, fval(32767) As Double
Dim firstFree As Integer, freeSlot As Integer, live(4095) As Boolean
Dim objectCount As Integer, slotCount As Integer
Public Dim operand(4095) As Double, top As Integer, argBase As Integer, argc As Integer
Public Dim pc As Integer, vmEnv As Integer, frames As Integer, yielding As Boolean
Public Dim oldEnv(127) As Integer, oldPC(127) As Integer, oldBase(127) As Integer
Public Dim code(49000) As Integer, imm(49000) As Double, srcLn(49000) As Integer
Public Dim codeSize As Integer, budget As Integer

Public Sub Fault(s As String)
    If failure <> "" Then Return
    failure = s
    If sourceLine > 0 Then failure = "Line " & Trim(Str(sourceLine)) & " / " & s
End Sub

Public Function Truth(v As Double) As Boolean
    Return v <> VNIL And v <> VFALSE
End Function

Public Function BoolVal(test As Boolean) As Double
    If test Then Return VTRUE
    Return VFALSE
End Function

Public Function Fixed(v As Double) As Double
    If v > 1E15 Or v < -1E15 Or v <> v Then Return -32768
    v -= Int((v + 32768.0) / 65536.0) * 65536.0
    Return Int(v*65536.0) / 65536.0
End Function

Public Function Intern(s As String) As Integer
    Dim h As Integer, j As Integer
    For j = 1 To Len(s)
        h = (h * 33 + Asc(Mid(s,j,1))) And 4095
    Next
    j = buckets(h)
    Do While j > 0
        If words(j) = s Then Return j
        j = chain(j)
    Loop
    stringUnits += Len(s)
    If symbols >= 32767 Or stringUnits>1048576 Then
        Fault "String pool full"
        Return 0
    End If
    symbols += 1
    words(symbols) = s
    globals(symbols) = VNIL
    chain(symbols) = buckets(h)
    buckets(h) = symbols
    Return symbols
End Function

Public Function TextVal(s As String) As Double
    If Len(s) > 32768 Then
        Fault "String too long"
        Return VNIL
    End If
    Return VSTR+Intern(s)
End Function

Public Function AsText(v As Double) As String
    If v = VNIL Then Return "nil"
    If v = VTRUE Then Return "true"
    If v = VFALSE Then Return "false"
    If v >= VFN Then Return "function"
    If v >= VTAB Then Return "table"
    If v >= VSTR Then Return words(CInt(v)-VSTR)
    If v = Int(v) Then Return Trim(Str(CInt(v)))
    Return Trim(Str(Int(v*10000.0+0.5)/10000.0))
End Function

Public Function Arg(j As Integer) As Double
    If j >= argc Then Return VNIL
    Return operand(argBase+1+j)
End Function

Public Function Num(j As Integer, Optional fallback As Double = 0) As Double
    Dim v As Double = Arg(j)
    If v >= VNIL Then Return fallback
    Return v
End Function

Public Function IntArg(j As Integer, Optional fallback As Integer = 0) As Integer
    Return CInt(Int(Num(j,fallback)))
End Function

Public Function NewObj(outer As Integer, ip As Integer) As Integer
    Dim t As Integer = firstFree
    If t = 0 Then
        Fault "Object pool full"
        Return 0
    End If
    firstFree = parentEnv(t)
    metaId(t) = 0
    parentEnv(t) = outer
    entryIP(t) = ip
    fields(t) = 0
    objectCount += 1
    Return t
End Function

Public Function FindSlot(t As Integer, k As Double) As Integer
    Dim j As Integer = fields(t)
    Do While j <> 0
        If fkey(j) = k Then Return j
        j = fieldNext(j)
    Loop
    Return 0
End Function

Public Function GetField(t As Integer, k As Double) As Double
    If t <= 0 Then Return VNIL
    Return fval(FindSlot(t,k))
End Function

Public Function Member(t As Integer,k As Double) As Double
    Dim v As Double, depth As Integer
    Do While t>0
        v = GetField(t,k)
        If v<>VNIL Or metaId(t)=0 Then Return v
        t = TableId(GetField(metaId(t),VSTR+indexId))
        depth += 1
        If depth>64 Then
            Fault "Circular __index"
            Return VNIL
        End If
    Loop
    Return VNIL
End Function

Public Sub PutField(t As Integer, k As Double, v As Double)
    If t <= 0 Or k = VNIL Then
        Fault "Invalid table key"
        Return
    End If
    Dim j As Integer = FindSlot(t,k)
    If j = 0 Then
        j = freeSlot
        If j = 0 Then
            Fault "Table storage full"
            Return
        End If
        freeSlot = fieldNext(j)
        slotCount += 1
        fieldNext(j) = fields(t)
        fields(t) = j
        fkey(j) = k
    End If
    fval(j) = v
End Sub

Public Function TableId(v As Double) As Integer
    If v >= VTAB And v < VFN Then Return CInt(v)-VTAB
    Return 0
End Function

Public Function CountItems(t As Integer) As Integer
    Dim j As Integer
    Do While GetField(t,j+1) <> VNIL
        j += 1
    Loop
    Return j
End Function

Public Function ScopeFor(k As Integer) As Integer
    Dim t As Integer = vmEnv
    Do While t <> 0
        If FindSlot(t,k) > 0 Then Return t
        t = parentEnv(t)
    Loop
    Return 0
End Function

' Iterate the reachability graph without recursive descent into cartridge data.
Dim grey(4095) As Integer, pending As Integer
Sub Mark(t As Integer)
    If t <= 0 OrElse live(t) Then Return
    live(t) = True
    pending += 1
    grey(pending) = t
End Sub

Sub Trace(v As Double)
    If v >= VTAB And v < VHOST Then Mark CInt(v) Mod 100000
End Sub

Public Sub Collect(Optional force As Boolean = False)
    If Not force And objectCount < 2500 And slotCount < 23000 Then Return
    Dim i As Integer, t As Integer, j As Integer
    For i = 1 To symbols
        Trace globals(i)
    Next
    For i = 1 To top
        Trace operand(i)
    Next
    For i = 1 To frames
        Mark oldEnv(i)
    Next
    Mark vmEnv
    Do While pending > 0
        t = grey(pending)
        pending -= 1
        Mark parentEnv(t)
        Mark metaId(t)
        j = fields(t)
        Do While j > 0
            Trace fkey(j)
            Trace fval(j)
            j = fieldNext(j)
        Loop
    Loop
    firstFree = 0
    objectCount = 0
    For t = 4095 To 1 Step -1
        If live(t) Then
            live(t) = False
            objectCount += 1
        Else
            j = fields(t)
            Do While j <> 0
                i = fieldNext(j)
                fieldNext(j) = freeSlot
                freeSlot = j
                slotCount -= 1
                j = i
            Loop
            fields(t) = 0
            parentEnv(t) = firstFree
            firstFree = t
        End If
    Next
End Sub

Public Sub ResetValues()
    Dim j As Integer
    For j = 0 To 4095
        buckets(j) = 0
        fields(j) = 0
        live(j) = False
        parentEnv(j) = (j+1) And 4095
    Next
    For j = 1 To 32767
        fieldNext(j) = (j+1) And 32767
    Next
    For j = 1 To symbols
        words(j) = ""
    Next
    fval(0) = VNIL
    firstFree = 1
    freeSlot = 1
    stringUnits = 0
    symbols = 0
    objectCount = 0
    slotCount = 0
    failure = ""
    sourceLine = 0
    codeSize = 0
    frames = 0
    top = 0
    pc = 0
    vmEnv = 0
End Sub
