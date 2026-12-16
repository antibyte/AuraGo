' SPDX-License-Identifier: MIT
' Single-step harness. The host supplies the operand states and checks every
' row against a second implementation. No gallery code is replaced or mocked.
Import Board
Import Alu
Import Cpu

CpuTables
PowerOn
Wr 1, 48
ram(65534) = 52
ram(65535) = 18
Dim sample As Integer, op As Integer, n As Integer
Dim initial(4) As Integer
Dim target(11) As Integer
target(0) = &H20
target(1) = &H23
target(2) = &H02
target(3) = &H26
target(4) = &H13
target(5) = &H3320
target(6) = &H3323
target(7) = &H3402
target(8) = &H3326
target(9) = &H3413
target(10) = &H3360
target(11) = &H3336

For sample = 0 To 3
    Select Case sample
        Case 0
            HexBytes initial, 0, "0003062000"
        Case 1
            HexBytes initial, 0, "FFE2F3E780"
        Case 2
            HexBytes initial, 0, "7903062919"
        Case 3
            HexBytes initial, 0, "50E2F36A51"
    End Select
    For op = 0 To 255
        ResetCpu
        pc = &H20FD
        ra = initial(0)
        rx = initial(1)
        ry = initial(2)
        flags = initial(3)
        sp = 249
        For n = 0 To 11
            ram(target(n)) = initial(4)
        Next
        ram(&H3423) = initial(4)
        HexBytes ram, &H1F7, "0080FF715260"
        HexBytes ram, &H20, "3033"
        HexBytes ram, &H23, "6033"
        HexBytes ram, &H02, "6033"
        ram(&H3321) = &H62
        ram(pc) = op
        ram(pc+1) = 32
        ram(pc+2) = 51
        CpuStep
        Print sample;",";op;",";fault;",";ra;",";rx;",";ry;",";flags;",";sp;",";pc;",";ticks;
        For n = 0 To 11
            Print ",";ram(target(n));
        Next
        Print ",";ram(&H3423);",";ram(&H1F7);",";ram(&H1F8);",";ram(&H1F9)
    Next
Next
