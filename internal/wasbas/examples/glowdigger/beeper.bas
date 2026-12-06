' beeper.bas - the 1-bit speaker (port FE bit 4): toggles are recorded per machine frame and turned into one tone
Const BPMIN = 4
Const BPCLOCK = 1750000

Dim bplev As Integer
Dim bpn As Integer
Dim bpfirst As Integer
Dim bplast As Integer

' BeeperOut sees every write to port FE: v is the byte, t the T-state in the frame; a change of bit 4 is a toggle.
Public Sub BeeperOut(v As Integer, t As Integer)
    Dim lv As Integer = (v \ 16) And 1
    If lv = bplev Then Return
    bplev = lv
    If bpn = 0 Then bpfirst = t
    bplast = t
    bpn += 1
End Sub

' BeeperFreq ends the machine frame: returns the estimated tone frequency in Hz (clamped 40..8000),
' or 0 when the frame was silent (fewer than 4 toggles); the recorder restarts.
Public Function BeeperFreq() As Integer
    Dim n As Integer = bpn
    Dim span As Integer = bplast - bpfirst
    Dim f As Double
    bpn = 0
    If n < BPMIN Or span <= 0 Then Return 0
    f = (n - 1) * BPCLOCK / span
    If f < 40 Then f = 40
    If f > 8000 Then f = 8000
    Return CInt(f)
End Function
