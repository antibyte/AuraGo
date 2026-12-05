' main.bas - ZX Spectrum 48K emulator: a Z80, the ULA video and the keyboard, booting the original ROM
' Shows: a complete CPU interpreted in WasmGC (about 7 000 instructions per 1/60 s frame), only changed
' 8x8 cells redrawn. Controls: type on the PC keyboard (SHIFT = CAPS SHIFT, CTRL = SYMBOL SHIFT), F1 types a program (5x speed while typing), F2 resets, F3 toggles turbo x10, 50 Hz paced, beeper sound, Kempston joystick (arrows + TAB).
Import Memory
Import Z80regs
Import Z80
Import Ula
Import Beeper
Import Keys
Import Rom48

Screen 640, 512
CpuTables
UlaInit
KeysInit
LoadRom mem
CpuReset
KeysClear

Dim turbo As Integer
Dim mult As Integer, total As Integer, i As Integer
Dim acc As Integer, tlast As Integer, tnow As Integer, dt As Integer, fq As Integer
Dim status As String

acc = 20
tlast = Millisecs()

Do
    If KeyHit(KEY_ESCAPE) Then End
    If KeyHit(KEY_F2) Then
        CpuReset
        KeysAutoStop
    End If
    If KeyHit(KEY_F1) Then KeysAutoRun
    If KeyHit(KEY_F3) Then turbo = 1 - turbo
    ' Real 50 Hz pacing: one machine frame per 20 ms of elapsed time (at most 100 ms per displayed frame).
    tnow = Millisecs()
    dt = tnow - tlast
    tlast = tnow
    If dt < 0 Then dt = 0
    If dt > 100 Then dt = 100
    acc += dt
    mult = 1
    If KeysBusy() <> 0 Then mult = 5
    If turbo <> 0 Then mult = 10
    total = (acc \ 20) * mult
    acc = acc Mod 20
    For i = 1 To total
        KeysScan
        RunFrame
        UlaTick
        fq = BeeperFreq()
        ' sound only at normal speed and only for the last machine frame of the displayed frame
        If fq > 0 And mult = 1 And i = total Then Sound fq, 20
    Next
    UlaRender
    status = "ZX Spectrum 48K emulated in WasBas   F1 demo program   F2 reset   F3 turbo   CTRL = SYMBOL SHIFT"
    If turbo <> 0 Then status = "TURBO x10   F3 normal speed   F1 demo program   F2 reset"
    Cls
    DrawSprite img, 320, 240, 0, 2
    DrawText 8, 488, status, RGB(190, 200, 225)
    Flip
Loop
