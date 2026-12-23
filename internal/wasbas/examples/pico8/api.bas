' api.bas - the cartridge sees only the console functions registered here.
Import Values
Import Hardware
Import Video
Import Arith
Import Tracker
Import Collections

Sub RegisterNames(names As String)
    Dim i As Integer, j As Integer = 1, id As Integer
    For i = 1 To Len(names)+1
        If i>Len(names) Or Mid(names,i,1)=" " Then
            id = Intern(Mid(names,j,i-j))
            globals(id) = VHOST+id
            j = i+1
        End If
    Next
End Sub

Public Sub InstallAPI()
    RegisterNames "cls pset pget sset sget color cursor camera print line rect rectfill circ circfill oval ovalfill"
    RegisterNames "pal palt fillp clip spr sspr map mapdraw mset mget fget fset tline"
    RegisterNames "add del deli all count pairs ipairs unpack type tostr tonum chr ord sub split"
    RegisterNames "abs flr floor ceil min max mid sgn cos sin atan2 sqrt srand rnd band bor bxor bnot shl shr lshr rotl rotr"
    RegisterNames "peek peek2 peek4 poke poke2 poke4 memcpy memset reload btn btnp stat time t flip run stop assert printh"
    RegisterNames "sfx music cartdata dset dget"
    RegisterNames "setmetatable getmetatable rawget rawset rawequal select"
    indexId = Intern("__index")
End Sub

Function Button(s As String) As Double
    Dim j As Integer, mask As Integer, bit As Integer, active As Boolean
    For j = 0 To 15
        active = held(j)>0
        If s = "btnp" Then active = pressed(j)
        If active Then mask = mask Or (1 << j)
    Next
    If argc = 0 Then Return mask
    bit = IntArg(0)+8*IntArg(1)
    If bit < 0 Or bit >= 16 Then Return VFALSE
    Return BoolVal((mask And (1 << bit))<>0)
End Function

Function MemCall(s As String) As Double
    Dim a As Integer = IntArg(0) And 65535, b As Integer = IntArg(1) And 65535
    Dim j As Integer, stride As Integer = 1, count As Integer = IntArg(2) And 65535
    If Right(s,1)="2" Then stride = 2
    If Right(s,1)="4" Then stride = 4
    If Left(s,4)="peek" Then
        more = Min(127,Max(0,b-1))
        For j = 1 To more
            extra(j) = ReadMem(a+j*stride,stride)
        Next
        Return ReadMem(a,stride)
    End If
    If Left(s,4)="poke" Then
        For j = 1 To argc-1
            WriteMem a+(j-1)*stride,stride,Num(j)
        Next
        Return VNIL
    End If
    If s="reload" And argc=0 Then count = 17152
    budget -= count\4
    If s="memcpy" And a>b Then
        For j = count-1 To 0 Step -1
            ram((a+j) And 65535) = ram((b+j) And 65535)
        Next
    Else
        For j = 0 To count-1
            If s="memset" Then
                ram((a+j) And 65535) = b And 255
            ElseIf s="reload" Then
                If b+j < 17152 Then ram((a+j) And 65535) = rom(b+j)
            Else
                ram((a+j) And 65535) = ram((b+j) And 65535)
            End If
        Next
    End If
    Return VNIL
End Function

Function DataCall(s As String) As Double
    Dim i As Integer, a As Integer = &H5E00+(IntArg(0) And 63)*4, st As String, b As Integer
    If s = "cartdata" Then
        st = AsText(Arg(0))
        cartId = "p8."
        For i = 1 To Min(60,Len(st))
            If InStr("abcdefghijklmnopqrstuvwxyz0123456789_-",Mid(st,i,1))>0 Then cartId = cartId & Mid(st,i,1)
        Next
        st = LoadData(cartId)
        If Len(st)<>512 Then Return VFALSE
        For i = 0 To 255
            ram(&H5E00+i) = HexN(Mid(st,i*2+1,2)) And 255
        Next
        Return VTRUE
    End If
    If s="dget" Then Return ReadMem(a,4)
    WriteMem a,4,Num(1)
    If cartId <> "" Then
        For i = 0 To 255
            b = ram(&H5E00+i)
            st = st & Mid("0123456789abcdef",1+(b >> 4),1) & Mid("0123456789abcdef",1+(b And 15),1)
        Next
        SaveData cartId,st
    End If
    Return VNIL
End Function

Public Function NativeCall(s As String) As Double
    Dim j As Integer = IntArg(0)
    Select Case s
        Case "getmetatable","setmetatable","rawget","rawset","rawequal","select"
            Return TableCall(s)
        Case "btn","btnp"
            Return Button(s)
        Case "time","t"
            Return Fixed(frameNo/CDbl(hz))
        Case "flip"
            yielding = True
        Case "run"
            wantsReset = True
            yielding = True
        Case "stop"
            stopped = True
            yielding = True
        Case "assert"
            If Not Truth(Arg(0)) Then Fault "Assertion failed"
            Return Arg(0)
        Case "printh"
            Return VNIL
        Case "sfx"
            PlayFx j,IntArg(1,-1),IntArg(2),IntArg(3)
        Case "music"
            StartSong j,IntArg(2,15)
        Case "stat"
            If j=7 Then Return hz
            If j>=16 And j<=19 Then Return soundId(j-16)
            If j>=20 And j<=23 Then Return noteAt(j-20)
            If j=24 Then Return song
            If j=26 Then Return BoolVal(song>=0)
            If j=30 Then Return VFALSE
            If j=32 Then Return MouseX()\4
            If j=33 Then Return MouseY()\4
            If j=34 And MouseDown(1) Then Return 1
            Return 0
        Case "cartdata","dset","dget"
            Return DataCall(s)
        Case "peek","peek2","peek4","poke","poke2","poke4","memcpy","memset","reload"
            Return MemCall(s)
        Case "add","del","deli","count","all","pairs","ipairs","unpack"
            Return ListCall(s)
        Case "sub","split","ord","chr","type","tonum","tostr"
            Return StringCall(s)
        Case "abs","flr","floor","ceil","mid","min","max","sgn","sin","cos","sqrt","atan2","rnd","srand"
            Return MathCall(s)
        Case "band","bor","bxor","bnot","shl","shr","rotl","rotr","lshr"
            Return MathCall(s)
        Case Else
            Return VideoCall(s)
    End Select
    Return VNIL
End Function
