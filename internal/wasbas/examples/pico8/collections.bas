' collections.bas - array operations, table iterators and byte strings.
Import Values
Import Hardware
Public Dim extra(128) As Double, more As Integer

Public Function IteratorItem(it As Integer, names As Integer) As Boolean
    If it = 0 Then Return False
    Dim t As Integer = TableId(GetField(it,-1)), idx As Integer = CInt(GetField(it,-2))
    Dim mode As Integer = CInt(GetField(it,-3)), v As Double, keyValue As Double
    If t = 0 Then Return False
    If idx>32767 Or idx< -1 Then Return False
    If mode = 2 Then
        If idx < 0 Then Return False
        If idx = 0 Then idx = fields(t)
        Do While idx>0 AndAlso fval(idx)=VNIL
            idx = fieldNext(idx)
        Loop
        If idx = 0 Then Return False
        keyValue = fkey(idx)
        v = fval(idx)
        idx = fieldNext(idx)
        If idx = 0 Then idx = -1
    Else
        If mode=1 And idx>0 And GetField(t,idx)<>GetField(it,-4) Then idx -= 1
        idx += 1
        v = GetField(t,idx)
        If v = VNIL Then Return False
        keyValue = idx
        If mode = 1 Then
            keyValue = v
            PutField it,-4,v
        End If
    End If
    PutField it,-2,idx
    PutField vmEnv,names\32768,keyValue
    If (names And 32767)<>0 Then PutField vmEnv,names And 32767,v
    Return True
End Function

Public Function TableCall(s As String) As Double
    Dim t As Integer = TableId(Arg(0)), n As Integer, j As Integer
    Select Case s
        Case "rawequal"
            Return BoolVal(Arg(0)=Arg(1))
        Case "select"
            If AsText(Arg(0))="#" Then Return Max(0,argc-1)
            n = IntArg(0)
            If n<0 Then n += argc
            If n<1 Or n>=argc Then Return VNIL
            more = Min(127,argc-n-1)
            For j = 1 To more
                extra(j) = Arg(n+j)
            Next
            Return Arg(n)
    End Select
    If t=0 Then Return VNIL
    Select Case s
        Case "setmetatable"
            metaId(t) = TableId(Arg(1))
        Case "getmetatable"
            If metaId(t)=0 Then Return VNIL
            Return VTAB+metaId(t)
        Case "rawget"
            Return GetField(t,Arg(1))
        Case "rawset"
            PutField t,Arg(1),Arg(2)
    End Select
    Return Arg(0)
End Function

Public Function ListCall(s As String) As Double
    Dim t As Integer = TableId(Arg(0)),i As Integer,j As Integer,k As Integer,amount As Integer
    Dim v As Double = Arg(1),tmp As Double
    If s = "all" Or s="pairs" Or s="ipairs" Then
        k = NewObj(0,0)
        PutField k,-1,Arg(0)
        PutField k,-2,0
        If s = "all" Then i = 1
        If s = "pairs" Then i = 2
        PutField k,-3,i
        Return VTAB+k
    End If
    If t = 0 Then Return VNIL
    amount = CountItems(t)
    budget -= amount
    Select Case s
        Case "add"
            k = Min(amount+1,Max(1,IntArg(2,amount+1)))
            For j = amount To k Step -1
                PutField t,j+1,GetField(t,j)
            Next
            PutField t,k,v
            Return v
        Case "del","deli"
            k = IntArg(1,amount)
            If s="del" Then
                For k = 1 To amount
                    If GetField(t,k) = v Then Exit For
                Next
            End If
            If k<1 Or k>amount Then Return VNIL
            tmp = GetField(t,k)
            For j = k To amount-1
                PutField t,j,GetField(t,j+1)
            Next
            PutField t,amount,VNIL
            Return tmp
        Case "count"
            If v=VNIL Then Return amount
            For j = 1 To amount
                If GetField(t,j)=v Then i += 1
            Next
            Return i
        Case "unpack"
            k = Max(1,IntArg(1,1))
            more = Max(0,Min(127,IntArg(2,amount)-k))
            For j = 1 To more
                extra(j) = GetField(t,k+j)
            Next
            Return GetField(t,k)
    End Select
    Return VNIL
End Function

Public Function StringCall(s As String) As Double
    Dim a As Double = Arg(0), b As Integer = IntArg(1,1), i As Integer, j As Integer
    Dim st As String = AsText(a), part As String, delim As String = ",", k As Integer
    Select Case s
        Case "type"
            If a=VNIL Then Return TextVal("nil")
            If a>=VFN Then Return TextVal("function")
            If a>=VTAB Then Return TextVal("table")
            If a>=VSTR Then Return TextVal("string")
            If a>=VFALSE Then Return TextVal("boolean")
            Return TextVal("number")
        Case "tostr"
            Return TextVal(st)
        Case "tonum"
            If Left(st,2)="0x" Then Return Fixed(HexN(Mid(st,3)))
            If Len(st)=0 OrElse InStr("-+.0123456789",Left(st,1))=0 Then Return VNIL
            Return Fixed(Val(st))
        Case "chr"
            part = ""
            For j = 0 To argc-1
                part = part & Chr(IntArg(j) And 255)
            Next
            Return TextVal(part)
        Case "ord"
            If b<1 Or b>Len(st) Then Return VNIL
            more = Min(127,Min(Len(st)-b,Max(0,IntArg(2,1)-1)))
            For j = 1 To more
                extra(j) = Asc(Mid(st,b+j,1))
            Next
            Return Asc(Mid(st,b,1))
        Case "sub"
            i = IntArg(2,Len(st))
            If i<0 Then i += Len(st)+1
            If b<0 Then b += Len(st)+1
            Return TextVal(Mid(st,Max(1,b),Max(0,i-Max(1,b)+1)))
        Case "split"
            If argc>1 Then delim = AsText(Arg(1))
            k = NewObj(0,0)
            i = 1
            Do While i<=Len(st)+1 And j<1024 And failure=""
                Dim stopAt As Integer = i
                If delim = "" Then
                    stopAt += 1
                Else
                    Do While stopAt<=Len(st) And Mid(st,stopAt,Len(delim))<>delim
                        stopAt += 1
                    Loop
                End If
                part = Mid(st,i,stopAt-i)
                i = stopAt+Len(delim)
                j += 1
                If Arg(2)<>VFALSE And Len(part)>0 And InStr("-+.0123456789",Left(part,1))>0 Then
                    PutField k,j,Fixed(Val(part))
                Else
                    PutField k,j,TextVal(part)
                End If
                If delim="" And i>Len(st) Then Exit Do
            Loop
            Return VTAB+k
    End Select
    Return VNIL
End Function
