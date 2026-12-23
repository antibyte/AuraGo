' panel.bas - keep the local image directory and actions in sync.
Import ImageIO

Public Dim notice As String

Public Sub MediaControls()
    Dim usable As String = "0"
    If mediaCount > 0 Then usable = "1"
    GuiSet "Programs", "Items", mediaRows
    GuiSet "Programs", "Value", "0"
    GuiSet "Programs", "Enabled", usable
    GuiSet "LoadOnly", "Enabled", usable
    GuiSet "Launch", "Enabled", usable
    GuiSet "Eject", "Enabled", usable
    GuiSet "Display", "Focus", "1"
End Sub

Public Sub ShowDirectory(title As String, loaded As Boolean)
    If loaded Then
        GuiSet "FileLabel", "Caption", Left(title,28)
        notice = "1 entry   /   Choose Load or Load + Run"
        If mediaCount > 1 Then notice = Trim(Str(mediaCount)) & " entries   /   Choose a file to load"
    Else
        GuiSet "FileLabel", "Caption", "No image selected"
        notice = mediaError
    End If
    GuiSet "Files1", "Result", ""
    MediaControls
End Sub
