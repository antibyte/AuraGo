' controls.bas - the keyboard and the mouse of the show: keys, clicks on the interface and on the parrot.
Import util
Import parrot
Import voice
Import ui
Import show

' Keys handles the keyboard and returns False to end the show.
Public Function Keys() As Boolean
    Dim i As Integer
    If KeyHit(KEY_ESCAPE) Then Return False
    For i = 0 To 4
        If KeyHit(KEY_1 + i) Then Restart i
    Next
    If KeyHit(KEY_SPACE) Then Restart lang
    If KeyHit(KEY_V) Then VoiceStep
    Return True
End Function

' VoiceStep gives the captain the next voice (V) or voice j (a click on a pill, j >= 0) and tells the tale again with it
' behind the card; without the speech model there is nothing to choose.
Sub VoiceStep(Optional j As Integer = -1)
    If mode <> 1 OrElse nVoice < 2 OrElse state < 3 OrElse state > 5 Then Exit Sub
    If j < 0 Then j = (curVoice + 1) Mod nVoice
    If j = curVoice Then Exit Sub
    ChooseVoice j
    Restart lang
End Sub

' Clicks handles a mouse click on the interface and returns True when it was the interface's.
Public Function Clicks(mx As Integer, my As Integer) As Boolean
    Dim h As Integer = UiHit(mx, my)
    If h >= 1 AndAlso h <= 5 Then
        Restart h - 1
        Return True
    End If
    If h >= 11 Then
        VoiceStep Max(0, Min(curVoice - 1, nVoice - 4)) + h - 11
        Return True
    End If
    Return False
End Function

' ParrotClick: a click on the parrot makes her say a word of the tale.
Public Sub ParrotClick()
    If state < 3 OrElse flying Then Exit Sub
    ParrotHop
    ParrotSay lang, NextRandom(4), 1.4
End Sub
