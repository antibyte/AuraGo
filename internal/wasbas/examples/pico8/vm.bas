' vm.bas - resumable PICO stack machine. Guest functions use their own frames.
Import Values
Import Syntax
Import Compiler
Import Hardware
Import Arith
Import Api
Import Collections
Import Tracker

Dim root As Integer, phase As Integer, paramIdx As Integer
Dim initId As Integer, drawId As Integer, updateId As Integer, fastId As Integer

Sub Push(v As Double)
    top += 1
    operand(top) = v
End Sub

Function Lookup(id As Integer) As Double
    Dim t As Integer = ScopeFor(id)
    If t = 0 Then Return globals(id)
    Return GetField(t,id)
End Function

Sub Assign(counts As Integer)
    Dim refs As Integer = counts\256, rhs As Integer = counts And 255
    Dim j As Integer, base As Integer = top-rhs-2*refs, t As Integer
    Dim v As Double, k As Double
    If base<0 Then
        Fault "Missing assignment values"
        Return
    End If
    For j = 1 To refs
        t = TableId(operand(base+j*2-1))
        k = operand(base+j*2)
        v = VNIL
        If j<=rhs Then
            v = operand(top-rhs+j)
        ElseIf rhs>0 And j-rhs<=more Then
            v = extra(j-rhs)
        End If
        If operand(base+j*2-1)=0 And k>=1 And k<=32767 Then
            globals(CInt(k)) = v
        Else
            PutField t,k,v
        End If
    Next
    top = base
End Sub

Sub EnterCall(n As Integer)
    Dim f As Double = operand(top-n), v As Double
    argBase = top-n
    argc = n
    If f >= VHOST Then
        more = 0
        v = NativeCall(words(CInt(f)-VHOST))
        top = argBase
        operand(top) = v
    ElseIf f >= VFN Then
        If frames>=126 Then
            Fault "Call stack full"
            Return
        End If
        frames += 1
        oldBase(frames) = argBase
        oldEnv(frames) = vmEnv
        oldPC(frames) = pc
        paramIdx = 0
        vmEnv = NewObj(parentEnv(CInt(f)-VFN),0)
        pc = entryIP(CInt(f)-VFN)
    Else
        Fault "Cannot call " & AsText(f)
    End If
End Sub

Sub LeaveCall(n As Integer)
    Dim j As Integer, result As Double = VNIL
    If frames = 0 Then
        pc = 0
        Return
    End If
    If n>0 Then result = operand(top-n+1)
    more = Max(0,n-1)
    For j = 1 To more
        extra(j) = operand(top-n+j+1)
    Next
    top = oldBase(frames)
    operand(top) = result
    pc = oldPC(frames)
    vmEnv = oldEnv(frames)
    frames -= 1
End Sub

Sub StepVM()
    Dim op As Integer = code(pc), a As Double = imm(pc), k As Integer = CInt(a)
    Dim v As Double, u As Double, t As Integer, j As Integer
    sourceLine = srcLn(pc)
    pc += 1
    If op<>SETLIST And op<>RETFN And op<>INVOKE Then more = 0
    If (top<3 And (op=TABLEPUT Or op=FORTEST Or op=FORINC)) Or (top<2 And (op=INDEXED Or op=BINARYOP Or op=DUPREAD)) Then
        Fault "Missing operands"
        Return
    End If
    If (op=INVOKE And top<=k) Or (op=RETFN And top<k) Then
        Fault "Invalid call frame"
        Return
    End If
    Select Case op
        Case LITPUSH
            Push a
        Case READVAR
            Push Lookup(k)
        Case REFVAR,REFLOCAL
            t = vmEnv
            If op = REFVAR Then t = ScopeFor(k)
            If t=0 Then Push 0 Else Push VTAB+t
            Push k
        Case INDEXED
            t = TableId(operand(top-1))
            If t=0 Then Fault "Expected table"
            operand(top-1) = Member(t,operand(top))
            top -= 1
        Case METHOD
            v = operand(top)
            operand(top) = Member(TableId(v),a)
            Push v
        Case SETLIST
            Assign k
        Case DUPREAD
            If operand(top-1)=0 Then
                If operand(top)<1 Or operand(top)>32767 Then
                    Fault "Invalid variable reference"
                    Return
                End If
                Push globals(CInt(operand(top)))
            Else
                Push Member(TableId(operand(top-1)),operand(top))
            End If
        Case TABLEOPEN
            Push VTAB+NewObj(0,0)
        Case TABLEPUT
            PutField TableId(operand(top-2)),operand(top-1),operand(top)
            top -= 2
        Case INVOKE
            If k>0 And more<>0 Then
                If top+more>4090 Or k+more>128 Then
                    Fault "Too many arguments"
                    Return
                End If
                For j = 1 To more
                    Push extra(j)
                Next
                If more<0 Then top -= 1
                k += more
            End If
            more = 0
            EnterCall k
        Case VARBIND
            PutField vmEnv,-1,Max(0,argc-paramIdx)
            For j = paramIdx To argc-1
                PutField vmEnv,-2-j+paramIdx,Arg(j)
            Next
        Case VARLIST
            If GetField(vmEnv,-1)=VNIL Then
                Fault "Unexpected varargs"
                Return
            End If
            more = CInt(GetField(vmEnv,-1))-1
            Push GetField(vmEnv,-2)
            For j = 1 To more
                extra(j) = GetField(vmEnv,-2-j)
            Next
        Case CLOSURE
            Push VFN+NewObj(vmEnv,k)
        Case PARAMETER
            PutField vmEnv,k,Arg(paramIdx)
            paramIdx += 1
        Case ENTERFN
            top = argBase-1
        Case RETFN
            If k>0 And more<>0 Then
                If top+more>4090 Or k+more>128 Then
                    Fault "Too many return values"
                    Return
                End If
                For j = 1 To more
                    Push extra(j)
                Next
                k += more
            End If
            LeaveCall k
        Case JUMP
            pc = k
        Case JFALSE
            If Not Truth(operand(top)) Then pc = k
            top -= 1
        Case SHORTAND,SHORTOR
            If Truth(operand(top)) = (op=SHORTOR) Then pc = k Else top -= 1
        Case DISCARD
            top -= k
        Case FORTEST
            If operand(top-2)>=VNIL Or operand(top-1)>=VNIL Or operand(top)>=VNIL Then
                Fault "Invalid for range"
                Return
            End If
            v = operand(top-2)
            u = operand(top-1)
            PutField vmEnv,k,v
            If operand(top)>=0 Then Push BoolVal(v<=u) Else Push BoolVal(v>=u)
        Case FORINC
            operand(top-2) += operand(top)
        Case EACHITEM
            Push BoolVal(IteratorItem(TableId(operand(top)),k))
        Case BINARYOP
            operand(top-1) = InfixOp(words(k),operand(top-1),operand(top))
            top -= 1
        Case UNARYOP
            operand(top) = PrefixOp(words(k),operand(top))
        Case ENDCHUNK
            pc = 0
        Case Else
            Fault "Invalid instruction"
    End Select
End Sub

Public Sub BootLua(s As String)
    Silence
    ResetHardware
    CompileLua "function foreach(a,f) for x in all(a) do f(x) end end " & s
    If failure<>"" Then Return
    InstallAPI
    root = NewObj(0,0)
    vmEnv = root
    initId = Intern("_init")
    drawId = Intern("_draw")
    updateId = Intern("_update")
    fastId = Intern("_update60")
    more = 0
    pc = 1
    phase = 0
End Sub

' phase 0 executes the cartridge top level. flip() leaves pc and locals live.
Public Sub RunTick()
    Dim fn As Double
    If failure<>"" Or stopped Then Return
    budget = 120000
    yielding = False
    Collect
    Do While Not yielding And failure=""
        Do While pc>0 And Not yielding And failure=""
            budget -= 1
            If budget<=0 Or top<0 Or top>4090 Or pc>codeSize Then
                Fault "Frame budget or stack exceeded"
                Exit Do
            End If
            StepVM
        Loop
        If yielding Or failure<>"" Then Exit Do
        top = 0
        vmEnv = root
        If phase=3 Then
            phase = 1
            Exit Do
        End If
        Select Case phase
            Case 0
                If Lookup(fastId)<>VNIL Then hz = 60
                fn = Lookup(initId)
            Case 1
                fn = Lookup(updateId)
                If Lookup(fastId)<>VNIL Then fn = Lookup(fastId)
            Case 2
                fn = Lookup(drawId)
        End Select
        phase += 1
        If fn<>VNIL Then
            Push fn
            EnterCall 0
        End If
    Loop
    If failure<>"" Then
        Silence
        Return
    End If
    AdvanceSound
    frameNo += 1
End Sub
