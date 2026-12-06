' main.bas - GLOWDIGGER: an original Z80 platform game running on the emulated ZX Spectrum 48K
' Shows: a Z80 CPU interpreted in WasmGC running a hand-written game (no ROM): sprites, tiles, beeper music.
' Controls: O / P or 5 / 8 or arrows = left / right, SPACE or Z X C V or Up = jump, H pause, M music, F2 restart.
Import Memory
Import Z80regs
Import Z80
Import Ula
Import Beeper
Import Keys
Import Gamebin

Screen 640, 512
CpuTables
UlaInit
KeysInit

Dim total As Integer, i As Integer
Dim acc As Integer, tlast As Integer, tnow As Integer, dt As Integer, fq As Integer

ColdStart
acc = 20
tlast = Millisecs()

Do
    If KeyHit(KEY_ESCAPE) Then End
    If KeyHit(KEY_F2) Then ColdStart
    ' Real 50 Hz pacing: one machine frame per 20 ms of elapsed time (at most 100 ms per displayed frame).
    tnow = Millisecs()
    dt = tnow - tlast
    tlast = tnow
    If dt < 0 Then dt = 0
    If dt > 100 Then dt = 100
    acc += dt
    total = acc \ 20
    acc = acc Mod 20
    For i = 1 To total
        KeysScan
        RunFrame
        UlaTick
        fq = BeeperFreq()
        If fq > 0 And i = total Then Sound fq, 20
    Next
    UlaRender
    Cls
    DrawSprite img, 320, 240, 0, 2
    DrawText 8, 488, "GLOWDIGGER   F2 restart", RGB(190, 200, 225)
    Flip
Loop

' ColdStart wipes RAM, loads the game binary and starts the CPU at its entry point.
Sub ColdStart()
    Dim a As Integer
    For a = 16384 To 65535
        mem(a) = 0
    Next
    LoadGame mem
    CpuReset
    pc = GAME_START
    KeysClear
    UlaForce
End Sub
