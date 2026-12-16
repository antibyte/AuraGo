' payload.bas - optional user data. Leave the defaults for the built-in monitor.
Import Board

' Replace the three blocks with your own KERNAL, BASIC and character ROM bytes.
' Supply exactly 8192, 8192 and 4096 bytes respectively, then set externalRom = 1.
' Split long hex strings into consecutive address ranges as in charset.bas.
Public Sub LoadFirmware()
    externalRom = 0
    ' Replacement reset routine at $E000. SEI, CLD, LDX #$FF, TXS, set video
    ' colors, then hand the editor control at $E020.
    HexBytes firmware, &HE000, "78D8A2FF9AA90E8D20D0A9068D21D04C20E0"
    HexBytes firmware, &HFFFA, "30E000E030E0"
    firmware(&HE030) = &H40
    ' HexBytes firmware, &HE000, "..."   KERNAL
    ' HexBytes firmware, &HA000, "..."   BASIC
    ' HexBytes glyph, 0, "..."           character set
End Sub

' To run a custom PRG, strip the first two bytes (load address, low byte
' first), install its payload below and type SYS followed by its entry address.
' This sample at $C800 increments the border and returns. Try SYS 51200.
Public Sub LoadProgram()
    HexBytes ram, &HC800, "EE20D060"
End Sub
