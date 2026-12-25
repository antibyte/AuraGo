' EISENFLUT - radio.bas: VERA's queue of radio lines, one every four and a half seconds, spoken if wanted.
Import state
Import texts
Import sfx
Public Dim raText As String
Public Dim raT As Double = 99 ' seconds since the current line began
Dim raQ(5), raN As Integer

Public Sub RadioReset()
    raN = 0 : raT = 99
End Sub

' Say queues one radio line of VERA.
Public Sub Say(id As Integer)
    If raN > 5 Then Exit Sub
    raQ(raN) = id : raN += 1
End Sub

Public Sub RadioStep()
    Dim i As Integer : raT += rdt
    If raN = 0 OrElse raT < 4.5 Then Exit Sub
    raText = Vera(raQ(0))
    For i = 1 To raN - 1
        raQ(i - 1) = raQ(i)
    Next
    raN -= 1 : raT = 0 : SfxUi X_RADIO
    If voiceOn Then Speak raText, If(lang = 0, "de-DE", "en-US")
End Sub
