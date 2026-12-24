Dim workStage As Integer, lastAction As Integer, photo As Integer, audio As Integer
Dim description As String, transcriptText As String, noteText As String
' <WasBas-Form 550b72e9>
Event wbEvent2_Click()
Event wbEvent3_Click()
Event wbEvent5_Click()
Event wbEvent6_Click()
Event wbEvent7_Click()
Event wbEvent9_Click()
Event wbEvent10_Click()
Event wbEvent11_Click()
Event wbEvent12_Click()
Event wbEvent16_Timer()
Event wbEvent17_Ready()
Event wbEvent17_Error()
Event wbEvent18_Ready()
Event wbEvent18_Recorded()
Event wbEvent18_Error()
Event wbEvent19_Completed()
Event wbEvent19_Error()
Event wbEvent20_Completed()
Event wbEvent20_Error()
Event wbEvent21_Ready()
Event wbEvent21_Completed()
Event wbEvent21_Error()
GuiAdd "Form", "Form1", "Mediennotiz", 0, 0, 640, 552
GuiSet "Form1", "Icon", "edit"
GuiAdd "PictureBox", "Picture1", "", 16, 16, 208, 144
GuiSet "Picture1", "Picture", "0"
GuiSet "Picture1", "Icon", "image"
GuiAdd "CommandButton", "Command1", "Camera and describe", 240, 16, 176, 32
GuiSet "Command1", "Icon", "camera"
GuiAdd "CommandButton", "Command2", "Describe image file", 424, 16, 192, 32
GuiSet "Command2", "Icon", "image"
GuiAdd "TextBox", "Text1", "assets/photo-1.jpg", 240, 52, 376, 28
GuiSet "Text1", "Password", "0"
GuiSet "Text1", "ReadOnly", "0"
GuiAdd "CommandButton", "Command3", "Record", 240, 88, 176, 32
GuiSet "Command3", "Icon", "play"
GuiAdd "CommandButton", "Command4", "Stop and transcribe", 424, 88, 192, 32
GuiSet "Command4", "Icon", "stop"
GuiAdd "CommandButton", "Command5", "Transcribe audio file", 240, 124, 176, 32
GuiSet "Command5", "Icon", "music"
GuiAdd "TextBox", "Text2", "assets/clip-de.wav", 424, 124, 192, 28
GuiSet "Text2", "Password", "0"
GuiSet "Text2", "ReadOnly", "0"
GuiAdd "CommandButton", "Command6", "Load text model", 240, 164, 176, 32
GuiSet "Command6", "Icon", "open"
GuiAdd "CommandButton", "Command7", "Generate note", 424, 164, 192, 32
GuiSet "Command7", "Icon", "edit"
GuiAdd "CommandButton", "Command8", "Cancel", 240, 204, 176, 32
GuiSet "Command8", "Icon", "close"
GuiAdd "CommandButton", "Command9", "Retry last action", 424, 204, 192, 32
GuiSet "Command9", "Icon", "refresh"
GuiAdd "TextArea", "Memo1", "", 16, 252, 600, 212
GuiSet "Memo1", "ReadOnly", "0"
GuiAdd "Label", "Label1", "Choose an action", 16, 472, 600, 28
GuiAdd "ProgressBar", "Progress1", "", 16, 508, 600, 24
GuiSet "Progress1", "Value", "0"
GuiSet "Progress1", "Max", "100"
GuiAdd "Timer", "Timer1", "", 0, 0, 32, 32
GuiSet "Timer1", "Interval", "100"
' @component {"kind":"Camera","name":"Camera1","props":{"Target":"Picture1"}}
Dim wbCamera1Handle As Integer
Dim wbCamera1Active As Integer
Dim wbCamera1Frame As Integer
' @component {"kind":"Microphone","name":"Mic1","props":{}}
Dim wbMic1Handle As Integer
Dim wbMic1Active As Integer
' @component {"kind":"ImageDescription","name":"Describe1","props":{"Language":""}}
Dim wbDescribe1Active As Integer
Dim wbDescribe1Job As Job(Of Scene)
' @component {"kind":"Transcription","name":"Transcribe1","props":{"Language":""}}
Dim wbTranscribe1Active As Integer
Dim wbTranscribe1Text As String
Dim wbTranscribe1Job As Job(Of Transcript)
' @component {"kind":"TextAI","name":"TextAI1","props":{"Model":"auto","Tokens":"128","Temperature":"0.6"}}
Dim wbTextAI1Active As Integer
Dim wbTextAI1Text As String
Dim wbTextAI1Reason As String
AddHandler wbEvent2_Click, AddressOf wbDispatch2_Click
AddHandler wbEvent3_Click, AddressOf wbDispatch3_Click
AddHandler wbEvent5_Click, AddressOf wbDispatch5_Click
AddHandler wbEvent6_Click, AddressOf wbDispatch6_Click
AddHandler wbEvent7_Click, AddressOf wbDispatch7_Click
AddHandler wbEvent9_Click, AddressOf wbDispatch9_Click
AddHandler wbEvent10_Click, AddressOf wbDispatch10_Click
AddHandler wbEvent11_Click, AddressOf wbDispatch11_Click
AddHandler wbEvent12_Click, AddressOf wbDispatch12_Click
AddHandler wbEvent16_Timer, AddressOf wbDispatch16_Timer
AddHandler wbEvent17_Ready, AddressOf wbDispatch17_Ready
AddHandler wbEvent17_Error, AddressOf wbDispatch17_Error
AddHandler wbEvent18_Ready, AddressOf wbDispatch18_Ready
AddHandler wbEvent18_Recorded, AddressOf wbDispatch18_Recorded
AddHandler wbEvent18_Error, AddressOf wbDispatch18_Error
AddHandler wbEvent19_Completed, AddressOf wbDispatch19_Completed
AddHandler wbEvent19_Error, AddressOf wbDispatch19_Error
AddHandler wbEvent20_Completed, AddressOf wbDispatch20_Completed
AddHandler wbEvent20_Error, AddressOf wbDispatch20_Error
AddHandler wbEvent21_Ready, AddressOf wbDispatch21_Ready
AddHandler wbEvent21_Completed, AddressOf wbDispatch21_Completed
AddHandler wbEvent21_Error, AddressOf wbDispatch21_Error
Do
    Camera1_Poll
    Mic1_Poll
    Describe1_Poll
    Transcribe1_Poll
    TextAI1_Poll
    Select Case GuiEvent()
        Case "Form1_Close"
            Form1_Close
            Camera1_Stop
            Mic1_Stop
            Describe1_Stop
            Transcribe1_Stop
            TextAI1_Stop
            RemoveHandler wbEvent2_Click, AddressOf wbDispatch2_Click
            RemoveHandler wbEvent3_Click, AddressOf wbDispatch3_Click
            RemoveHandler wbEvent5_Click, AddressOf wbDispatch5_Click
            RemoveHandler wbEvent6_Click, AddressOf wbDispatch6_Click
            RemoveHandler wbEvent7_Click, AddressOf wbDispatch7_Click
            RemoveHandler wbEvent9_Click, AddressOf wbDispatch9_Click
            RemoveHandler wbEvent10_Click, AddressOf wbDispatch10_Click
            RemoveHandler wbEvent11_Click, AddressOf wbDispatch11_Click
            RemoveHandler wbEvent12_Click, AddressOf wbDispatch12_Click
            RemoveHandler wbEvent16_Timer, AddressOf wbDispatch16_Timer
            RemoveHandler wbEvent17_Ready, AddressOf wbDispatch17_Ready
            RemoveHandler wbEvent17_Error, AddressOf wbDispatch17_Error
            RemoveHandler wbEvent18_Ready, AddressOf wbDispatch18_Ready
            RemoveHandler wbEvent18_Recorded, AddressOf wbDispatch18_Recorded
            RemoveHandler wbEvent18_Error, AddressOf wbDispatch18_Error
            RemoveHandler wbEvent19_Completed, AddressOf wbDispatch19_Completed
            RemoveHandler wbEvent19_Error, AddressOf wbDispatch19_Error
            RemoveHandler wbEvent20_Completed, AddressOf wbDispatch20_Completed
            RemoveHandler wbEvent20_Error, AddressOf wbDispatch20_Error
            RemoveHandler wbEvent21_Ready, AddressOf wbDispatch21_Ready
            RemoveHandler wbEvent21_Completed, AddressOf wbDispatch21_Completed
            RemoveHandler wbEvent21_Error, AddressOf wbDispatch21_Error
            Exit Do
        Case "Command1_Click"
            RaiseEvent wbEvent2_Click()
        Case "Command2_Click"
            RaiseEvent wbEvent3_Click()
        Case "Command3_Click"
            RaiseEvent wbEvent5_Click()
        Case "Command4_Click"
            RaiseEvent wbEvent6_Click()
        Case "Command5_Click"
            RaiseEvent wbEvent7_Click()
        Case "Command6_Click"
            RaiseEvent wbEvent9_Click()
        Case "Command7_Click"
            RaiseEvent wbEvent10_Click()
        Case "Command8_Click"
            RaiseEvent wbEvent11_Click()
        Case "Command9_Click"
            RaiseEvent wbEvent12_Click()
        Case "Timer1_Timer"
            RaiseEvent wbEvent16_Timer()
        Case "Camera1_Ready"
            RaiseEvent wbEvent17_Ready()
        Case "Camera1_Error"
            RaiseEvent wbEvent17_Error()
        Case "Mic1_Ready"
            RaiseEvent wbEvent18_Ready()
        Case "Mic1_Recorded"
            RaiseEvent wbEvent18_Recorded()
        Case "Mic1_Error"
            RaiseEvent wbEvent18_Error()
        Case "Describe1_Completed"
            RaiseEvent wbEvent19_Completed()
        Case "Describe1_Error"
            RaiseEvent wbEvent19_Error()
        Case "Transcribe1_Completed"
            RaiseEvent wbEvent20_Completed()
        Case "Transcribe1_Error"
            RaiseEvent wbEvent20_Error()
        Case "TextAI1_Ready"
            RaiseEvent wbEvent21_Ready()
        Case "TextAI1_Completed"
            RaiseEvent wbEvent21_Completed()
        Case "TextAI1_Error"
            RaiseEvent wbEvent21_Error()
    End Select
    Sleep 16
Loop
Sub Camera1_Start()
    Camera1_Stop
    If CamRequest(640, 480) Then
    wbCamera1Frame = CamFrame()
    wbCamera1Active = 1
    Else
    RaiseEvent wbEvent17_Error()
    End If
End Sub
Sub Camera1_Snapshot()
    If wbCamera1Active = 2 And CamOn() Then wbCamera1Handle = CamSnapshot()
End Sub
Sub Camera1_Poll()
    If wbCamera1Active > 0 Then
    If Not CamOn() Then
    wbCamera1Active = 0
    RaiseEvent wbEvent17_Error()
    ElseIf CamFrame() > wbCamera1Frame Then
    wbCamera1Frame = CamFrame()
    If wbCamera1Active = 1 Then
    wbCamera1Active = 2
    RaiseEvent wbEvent17_Ready()
    End If
    If wbCamera1Active > 0 Then
    GuiSet "Picture1", "Picture", Str(CamImage())
    End If
    End If
    End If
End Sub
Sub Camera1_Stop()
    CamOff
    wbCamera1Active = 0
End Sub
Sub Mic1_Start()
    If MicRequest() Then
    MicStart
    wbMic1Active = 1
    RaiseEvent wbEvent18_Ready()
    Else
    RaiseEvent wbEvent18_Error()
    End If
End Sub
Sub Mic1_RecordStop()
    If wbMic1Active = 1 Then
    wbMic1Handle = MicStop()
    MicOff
    wbMic1Active = 0
    RaiseEvent wbEvent18_Recorded()
    End If
End Sub
Sub Mic1_Poll()
End Sub
Sub Mic1_Stop()
    MicOff
    wbMic1Active = 0
End Sub
Function Describe1_Result() As Scene
    Return wbDescribe1Job.Result
End Function
Sub Describe1_Start(mediaHandle As Integer)
    If wbDescribe1Active = 1 Then Exit Sub
    wbDescribe1Job = StartDescribe(mediaHandle, "objects,text,scene", "")
    wbDescribe1Active = 1
End Sub
Sub Describe1_Cancel()
    If wbDescribe1Active = 1 Then
    wbDescribe1Job.Cancel()
    wbDescribe1Active = 0
    End If
End Sub
Sub Describe1_Poll()
    If wbDescribe1Active = 1 Then
    If wbDescribe1Job.Done Then
    wbDescribe1Active = 0
    If wbDescribe1Job.Success Then
    RaiseEvent wbEvent19_Completed()
    Else
    RaiseEvent wbEvent19_Error()
    End If
    End If
    End If
End Sub
Sub Describe1_Stop()
    If wbDescribe1Active = 1 Then wbDescribe1Job.Cancel()
    wbDescribe1Active = 0
End Sub
Function Transcribe1_Value() As String
    Return wbTranscribe1Text
End Function
Sub Transcribe1_Start(mediaHandle As Integer)
    If wbTranscribe1Active = 1 Then Exit Sub
    wbTranscribe1Job = StartTranscribe(mediaHandle, "")
    wbTranscribe1Active = 1
End Sub
Sub Transcribe1_Cancel()
    If wbTranscribe1Active = 1 Then
    wbTranscribe1Job.Cancel()
    wbTranscribe1Active = 0
    End If
End Sub
Sub Transcribe1_Poll()
    If wbTranscribe1Active = 1 Then
    If wbTranscribe1Job.Done Then
    wbTranscribe1Active = 0
    If wbTranscribe1Job.Success Then
    wbTranscribe1Text = wbTranscribe1Job.Result.Text
    RaiseEvent wbEvent20_Completed()
    Else
    RaiseEvent wbEvent20_Error()
    End If
    End If
    End If
End Sub
Sub Transcribe1_Stop()
    If wbTranscribe1Active = 1 Then wbTranscribe1Job.Cancel()
    wbTranscribe1Active = 0
End Sub
Sub TextAI1_Load()
    If LlmBusy() Then
    wbTextAI1Reason = "Model session is busy"
    RaiseEvent wbEvent21_Error()
    Exit Sub
    End If
    If LlmReady() Then
    RaiseEvent wbEvent21_Ready()
    Exit Sub
    End If
    If LlmStartLoad("auto") Then
    wbTextAI1Active = 1
    Else
    wbTextAI1Reason = "Model could not be loaded"
    RaiseEvent wbEvent21_Error()
    End If
End Sub
Sub TextAI1_Start(prompt As String)
    If LlmBusy() Then
    wbTextAI1Reason = "Model session is busy"
    RaiseEvent wbEvent21_Error()
    Exit Sub
    End If
    If Not LlmReady() Then
    wbTextAI1Reason = "Load the local model first"
    RaiseEvent wbEvent21_Error()
    Exit Sub
    End If
    If LlmStart(prompt, 128, 0.6) Then
    wbTextAI1Active = 2
    Else
    wbTextAI1Reason = LlmError()
    RaiseEvent wbEvent21_Error()
    End If
End Sub
Sub TextAI1_Cancel()
    If wbTextAI1Active > 0 Then
    LlmCancel
    wbTextAI1Active = 0
    End If
End Sub
Function TextAI1_Value() As String
    Return wbTextAI1Text
End Function
Function TextAI1_ErrorText() As String
    Return wbTextAI1Reason
End Function
Sub TextAI1_Poll()
    If wbTextAI1Active > 0 And Not LlmBusy() Then
    Dim wbPrevious As Integer
    wbPrevious = wbTextAI1Active
    wbTextAI1Active = 0
    If LlmError() <> "" Then
    wbTextAI1Reason = LlmError()
    RaiseEvent wbEvent21_Error()
    ElseIf wbPrevious = 1 Then
    If LlmReady() Then
    RaiseEvent wbEvent21_Ready()
    Else
    wbTextAI1Reason = "Model unavailable"
    RaiseEvent wbEvent21_Error()
    End If
    ElseIf wbPrevious = 2 Then
    wbTextAI1Text = LlmText()
    RaiseEvent wbEvent21_Completed()
    End If
    End If
End Sub
Sub TextAI1_Stop()
    LlmCancel
    LlmUnload
    wbTextAI1Active = 0
End Sub
Sub wbDispatch2_Click()
    Command1_Click
End Sub
Sub wbDispatch3_Click()
    Command2_Click
End Sub
Sub wbDispatch5_Click()
    Command3_Click
End Sub
Sub wbDispatch6_Click()
    Command4_Click
End Sub
Sub wbDispatch7_Click()
    Command5_Click
End Sub
Sub wbDispatch9_Click()
    Command6_Click
End Sub
Sub wbDispatch10_Click()
    Command7_Click
End Sub
Sub wbDispatch11_Click()
    Command8_Click
End Sub
Sub wbDispatch12_Click()
    Command9_Click
End Sub
Sub wbDispatch16_Timer()
    Timer1_Timer
End Sub
Sub wbDispatch17_Ready()
    Camera1_Ready
End Sub
Sub wbDispatch17_Error()
    Camera1_Error
End Sub
Sub wbDispatch18_Ready()
    Mic1_Ready
End Sub
Sub wbDispatch18_Recorded()
    Mic1_Recorded
End Sub
Sub wbDispatch18_Error()
    Mic1_Error
End Sub
Sub wbDispatch19_Completed()
    Describe1_Completed
End Sub
Sub wbDispatch19_Error()
    Describe1_Error
End Sub
Sub wbDispatch20_Completed()
    Transcribe1_Completed
End Sub
Sub wbDispatch20_Error()
    Transcribe1_Error
End Sub
Sub wbDispatch21_Ready()
    TextAI1_Ready
End Sub
Sub wbDispatch21_Completed()
    TextAI1_Completed
End Sub
Sub wbDispatch21_Error()
    TextAI1_Error
End Sub
' </WasBas-Form>
Sub Command1_Click()
    If workStage <> 0 Then
        SetStatus "Busy. Cancel the current operation first."
        Exit Sub
    End If
    lastAction = 1
    workStage = 1
    SetStatus "Waiting for camera frame"
    Camera1_Start
End Sub

Sub Camera1_Ready()
    If workStage <> 1 Then Exit Sub
    Camera1_Snapshot
    photo = wbCamera1Handle
    Camera1_Stop
    If photo = 0 Then
        FailWork "Camera snapshot unavailable"
        Exit Sub
    End If
    workStage = 2
    SetStatus "Describing image"
    Describe1_Start photo
End Sub

Sub Command2_Click()
    If workStage <> 0 Then
        SetStatus "Busy. Cancel the current operation first."
        Exit Sub
    End If
    lastAction = 2
    SetStatus "Loading image file"
    photo = LoadImage(GuiGet("Text1", "Caption"))
    If photo = 0 Then
        FailWork "Image file unavailable"
        Exit Sub
    End If
    GuiSet "Picture1", "Picture", Str(photo)
    workStage = 2
    SetStatus "Describing image"
    Describe1_Start photo
End Sub

Sub Command3_Click()
    If workStage <> 0 Then
        SetStatus "Busy. Cancel the current operation first."
        Exit Sub
    End If
    lastAction = 3
    workStage = 3
    SetStatus "Requesting microphone"
    Mic1_Start
End Sub

Sub Mic1_Ready()
    If workStage = 3 Then SetStatus "Recording. Press Stop to transcribe."
End Sub

Sub Command4_Click()
    If workStage = 3 Then Mic1_RecordStop
End Sub

Sub Mic1_Recorded()
    If workStage <> 3 Then Exit Sub
    audio = wbMic1Handle
    If audio = 0 Then
        FailWork "Recording unavailable"
        Exit Sub
    End If
    workStage = 4
    SetStatus "Transcribing audio"
    Transcribe1_Start audio
End Sub

Sub Command5_Click()
    If workStage <> 0 Then
        SetStatus "Busy. Cancel the current operation first."
        Exit Sub
    End If
    lastAction = 5
    SetStatus "Loading audio file"
    audio = LoadSound(GuiGet("Text2", "Caption"))
    If audio = 0 Then
        FailWork "Audio file unavailable"
        Exit Sub
    End If
    workStage = 4
    SetStatus "Transcribing audio"
    Transcribe1_Start audio
End Sub

Sub Describe1_Completed()
    If workStage <> 2 Then Exit Sub
    Dim result As Scene
    result = Describe1_Result()
    description = result.Style + " " + result.Background
    If result.Objects.Count > 0 Then description = description + " " + result.Objects(0).Name
    ReleaseMedia
    workStage = 0
    ShowDraft
    SetStatus "Image described"
End Sub

Sub Transcribe1_Completed()
    If workStage <> 4 Then Exit Sub
    transcriptText = Transcribe1_Value()
    ReleaseMedia
    workStage = 0
    ShowDraft
    SetStatus "Audio transcribed"
End Sub

Sub Command6_Click()
    If workStage <> 0 Then
        SetStatus "Busy. Cancel the current operation first."
        Exit Sub
    End If
    lastAction = 6
    workStage = 5
    SetStatus "Loading text model"
    TextAI1_Load
End Sub

Sub TextAI1_Ready()
    If workStage <> 5 Then Exit Sub
    workStage = 0
    SetStatus "Text model ready"
End Sub

Sub Command7_Click()
    If workStage <> 0 Then
        SetStatus "Busy. Cancel the current operation first."
        Exit Sub
    End If
    If description = "" Or transcriptText = "" Then
        SetStatus "Describe an image and transcribe audio first."
        Exit Sub
    End If
    lastAction = 7
    workStage = 6
    SetStatus "Generating note"
    TextAI1_Start "Write a concise German note combining the image description and audio transcript. Image: " + description + " Transcript: " + transcriptText
End Sub

Sub TextAI1_Completed()
    If workStage <> 6 Then Exit Sub
    noteText = TextAI1_Value()
    workStage = 0
    ShowDraft
    SetStatus "Note ready"
End Sub

Sub Command8_Click()
    CancelWork
    SetStatus "Cancelled. Retry is available."
End Sub

Sub Command9_Click()
    If workStage <> 0 Then
        SetStatus "Busy. Cancel the current operation first."
        Exit Sub
    End If
    Select Case lastAction
        Case 1: Command1_Click
        Case 2: Command2_Click
        Case 3: Command3_Click
        Case 5: Command5_Click
        Case 6: Command6_Click
        Case 7: Command7_Click
    End Select
End Sub

Sub Timer1_Timer()
    Dim progress As Double
    progress = 0
    If workStage = 2 Or workStage = 4 Then progress = AiProgress()
    If workStage = 5 Then progress = LlmProgress()
    GuiSet "Progress1", "Value", Trim(Str(CInt(progress * 100)))
End Sub

Sub Form1_Close()
    CancelWork
    TextAI1_Stop
End Sub

Sub Camera1_Error()
    FailWork "Camera unavailable or permission denied"
End Sub

Sub Mic1_Error()
    FailWork "Microphone unavailable or permission denied"
End Sub

Sub Describe1_Error()
    FailWork "Image description unavailable"
End Sub

Sub Transcribe1_Error()
    FailWork "Transcription unavailable"
End Sub

Sub TextAI1_Error()
    FailWork TextAI1_ErrorText()
End Sub

Sub SetStatus(message As String)
    GuiSet "Label1", "Caption", message
End Sub

Sub ShowDraft()
    GuiSet "Memo1", "Caption", "Image: " + description + Chr(10) + "Transcript: " + transcriptText + Chr(10) + "Note: " + noteText
End Sub

Sub ReleaseMedia()
    If photo <> 0 Then FreeImage photo
    If audio <> 0 Then FreeSound audio
    photo = 0
    audio = 0
End Sub

Sub FailWork(message As String)
    workStage = 0
    ReleaseMedia
    SetStatus message
End Sub

Sub CancelWork()
    Select Case workStage
        Case 1: Camera1_Stop
        Case 2: Describe1_Cancel
        Case 3: Mic1_Stop
        Case 4: Transcribe1_Cancel
        Case 5, 6: TextAI1_Cancel
    End Select
    workStage = 0
    ReleaseMedia
End Sub
