' Field Notes / WasBas
Import jobs
Const folderPath = "data/fieldnotes"
Const logPath = "data/fieldnotes/log.txt"
Const tagPath = "data/fieldnotes/tag.bin"
Const payload = "AFdCQVv/"
Dim created As Boolean

' <WasBas-Form 408b9964>
GuiAdd "Form", "Main", "Field Notes", 0, 0, 544, 394
GuiSet "Main", "Theme", "AuraGoLight"
GuiSet "Main", "Icon", "edit"
GuiAdd "Shape", "Accent", "", 18, 17, 5, 21
GuiSet "Accent", "Round", "1"
GuiSet "Accent", "BackColor", "#197660"
GuiAdd "Label", "Heading", "FIELD NOTES", 32, 12, 368, 30
GuiSet "Heading", "Bold", "1"
GuiSet "Heading", "FontSize", "17"
GuiAdd "Label", "Mode", "", 410, 14, 115, 26
GuiSet "Mode", "Bold", "1"
GuiAdd "Label", "Notice", "Write only to data/fieldnotes. Delete removes this run’s demo file.", 18, 45, 508, 26
GuiAdd "TextBox", "Note", "11:20   Kingfisher at the footbridge", 18, 81, 508, 34
GuiSet "Note", "ToolTip", "Observation"
GuiAdd "CommandButton", "AppendNote", "Add note", 18, 128, 117, 34
GuiSet "AppendNote", "Icon", "add"
GuiAdd "CommandButton", "ReadLog", "Read log", 147, 128, 113, 34
GuiSet "ReadLog", "Icon", "document"
GuiAdd "CommandButton", "MakeTag", "Write .bin", 272, 128, 118, 34
GuiSet "MakeTag", "Icon", "save"
GuiAdd "CommandButton", "EraseTag", "Delete .bin", 402, 128, 124, 34
GuiSet "EraseTag", "Icon", "delete"
GuiAdd "TextArea", "Entries", "", 18, 176, 508, 132
GuiSet "Entries", "ReadOnly", "1"
GuiAdd "Label", "Folder", "", 18, 314, 508, 30
GuiSet "Folder", "Icon", "folder"
GuiAdd "Label", "Status", "", 18, 353, 508, 29
GuiSet "Status", "Bold", "1"
Main_Load
Do
    Select Case GuiEvent()
        Case "Main_Close"
            Exit Do
        Case "AppendNote_Click"
            AppendNote_Click
        Case "ReadLog_Click"
            ReadLog_Click
        Case "MakeTag_Click"
            MakeTag_Click
        Case "EraseTag_Click"
            EraseTag_Click
    End Select
    Sleep 16
Loop
' </WasBas-Form>

Sub Main_Load()
    GuiSet "Mode", "Caption", UCase(HostMode())
    GuiSet "EraseTag", "Enabled", "0"
    GuiSet "Entries", "Text", "08:40   Heron on the north bank"
    GuiSet "Folder", "Caption", "Sample  /  No files opened"
    GuiSet "Status", "Caption", "Add an observation or round-trip a binary tag."
    If Not HostCan("files.read") Or Not HostCan("files.write") Then
        GuiSet "MakeTag", "Enabled", "0"
        GuiSet "Status", "Caption", "Local notebook  /  In memory only"
    End If
End Sub

Sub ReadLog_Click()
    If Not HostCan("files.read") Then Exit Sub
    Dim found As String = FinishJob(FileExists(logPath))
    If Not Completed() Then Exit Sub
    If found = "true" Then
        Dim notes As String = FinishJob(FileRead(logPath))
        If Not Completed() Then Exit Sub
        GuiSet "Entries", "Text", Right(notes, 8000)
    Else
        GuiSet "Entries", "Text", "The project has no observations yet."
    End If
    ListFolder
End Sub

Sub ListFolder()
    Dim names As String = FinishJob(FileList(folderPath))
    If Not Completed() Then Exit Sub
    GuiSet "Folder", "Caption", "fieldnotes/   " & Left(names, 64)
    GuiSet "Status", "Caption", "Project files  /  " & Str(JsonCount(names, "")) & " entries"
End Sub

Sub AppendNote_Click()
    Dim noteText As String = Left(Trim(GuiGet("Note", "Text")), 200)
    If noteText = "" Then Exit Sub
    If Not HostCan("files.read") Or Not HostCan("files.write") Then
        GuiSet "Entries", "Text", Right(GuiGet("Entries", "Text") & Chr(10) & noteText, 8000)
        GuiSet "Status", "Caption", "Local note  /  In memory only"
        Exit Sub
    End If
    Dim response As String = FinishJob(FolderCreate(folderPath))
    If Not Completed() Then Exit Sub
    Dim found As String = FinishJob(FileExists(logPath))
    If Not Completed() Then Exit Sub
    If found = "true" Then
        response = FinishJob(FileAppend(logPath, Chr(10) & noteText))
    Else
        response = FinishJob(FileWrite(logPath, noteText))
    End If
    If Completed() Then ReadLog_Click
End Sub

Sub MakeTag_Click()
    ' Six bytes including zero and FF, represented as Base64.
    Dim found As String = FinishJob(FileExists(tagPath))
    If Not Completed() Then Exit Sub
    If found = "true" Then
        GuiSet "Status", "Caption", "tag.bin already exists. Its contents are unchanged."
        Exit Sub
    End If
    Dim response As String = FinishJob(FileWriteBytes(tagPath, payload))
    If Not Completed() Then Exit Sub
    response = FinishJob(FileReadBytes(tagPath))
    If Not Completed() Then Exit Sub
    If response <> payload Then
        GuiSet "Status", "Caption", "Byte verification failed"
        Exit Sub
    End If
    created = True
    If HostCan("files.delete") Then GuiSet "EraseTag", "Enabled", "1"
    ListFolder
    If Completed() Then GuiSet "Status", "Caption", "Verified 6 bytes  /  Base64 " & response
End Sub

Sub EraseTag_Click()
    If Not created Or Not HostCan("files.delete") Then Exit Sub
    Dim response As String = FinishJob(FileReadBytes(tagPath))
    If Not Completed() Then Exit Sub
    If response <> payload Then
        GuiSet "Status", "Caption", "The tag has changed. Deletion cancelled."
        Exit Sub
    End If
    response = FinishJob(FileDelete(tagPath))
    If Not Completed() Then Exit Sub
    created = False
    GuiSet "EraseTag", "Enabled", "0"
    ListFolder
End Sub
