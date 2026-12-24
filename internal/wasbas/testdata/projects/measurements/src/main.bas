' <WasBas-Form 3664db06>
Event wbEvent3_Click()
Event wbEvent4_Click()
Event wbEvent6_Loaded()
Event wbEvent6_Error()
Event wbEvent7_Loaded()
GuiAdd "Form", "Form1", "Messwerte", 0, 0, 640, 400
GuiSet "Form1", "Icon", "chart"
GuiAdd "Chart", "Chart1", "", 16, 16, 360, 208
GuiSet "Chart1", "Series", "20|45|30|65"
GuiSet "Chart1", "ChartType", "Line"
GuiAdd "DataGrid", "Grid1", "", 392, 16, 232, 208
GuiSet "Grid1", "Items", "Sample,Value|1,20|2,45|3,30|4,65"
GuiSet "Grid1", "Value", "0"
GuiAdd "CommandButton", "Command1", "Reload", 16, 248, 152, 32
GuiSet "Command1", "Icon", "refresh"
GuiAdd "CommandButton", "Command2", "Line / Bar", 184, 248, 192, 32
GuiSet "Command2", "Icon", "chart"
GuiAdd "Label", "Label1", "Ready", 16, 300, 600, 32
' @component {"kind":"DataSource","name":"Data1","props":{"Source":"[20,45,30,65]","Mode":"JSON","Target":"Chart1","GridTarget":"Grid1","Database":"","Table":""}}
Dim wbData1Handle As Integer
Dim wbData1Active As Integer
Dim wbData1Text As String
' @component {"kind":"Settings","name":"Settings1","props":{"Key":"settings","Default":"Line"}}
Dim wbSettings1Text As String
AddHandler wbEvent3_Click, AddressOf wbDispatch3_Click
AddHandler wbEvent4_Click, AddressOf wbDispatch4_Click
AddHandler wbEvent6_Loaded, AddressOf wbDispatch6_Loaded
AddHandler wbEvent6_Error, AddressOf wbDispatch6_Error
AddHandler wbEvent7_Loaded, AddressOf wbDispatch7_Loaded
Form1_Load
Do
    Data1_Poll
    Settings1_Poll
    Select Case GuiEvent()
        Case "Form1_Close"
            Data1_Stop
            Settings1_Stop
            RemoveHandler wbEvent3_Click, AddressOf wbDispatch3_Click
            RemoveHandler wbEvent4_Click, AddressOf wbDispatch4_Click
            RemoveHandler wbEvent6_Loaded, AddressOf wbDispatch6_Loaded
            RemoveHandler wbEvent6_Error, AddressOf wbDispatch6_Error
            RemoveHandler wbEvent7_Loaded, AddressOf wbDispatch7_Loaded
            Exit Do
        Case "Command1_Click"
            RaiseEvent wbEvent3_Click()
        Case "Command2_Click"
            RaiseEvent wbEvent4_Click()
        Case "Data1_Loaded"
            RaiseEvent wbEvent6_Loaded()
        Case "Data1_Error"
            RaiseEvent wbEvent6_Error()
        Case "Settings1_Loaded"
            RaiseEvent wbEvent7_Loaded()
    End Select
    Sleep 16
Loop
Sub Data1_Reload()
    Data1_Apply "[20,45,30,65]"
End Sub
Sub Data1_Apply(wbData As String)
    Dim wbRows As String
    Dim wbGrid As String
    Dim wbI As Integer
    Dim wbJ As Integer
    Dim wbPath As String
    Dim wbKey As String
    Dim wbValue As String
    Dim wbNumber As String
    If Not JsonValid(wbData) Or JsonType(wbData, "") <> "array" Then
    RaiseEvent wbEvent6_Error()
    Exit Sub
    End If
    wbRows = ""
    wbGrid = "Sample,Value"
    For wbI = 0 To JsonCount(wbData, "") - 1
    wbPath = "/" + Trim(Str(wbI))
    If wbI > 0 Then wbRows = wbRows + "|"
    If JsonType(wbData, wbPath) = "object" Then
    wbNumber = ""
    For wbJ = 0 To JsonCount(wbData, wbPath) - 1
    wbKey = JsonKey(wbData, wbPath, wbJ)
    wbValue = JsonGet(wbData, wbPath + "/" + wbKey)
    If wbNumber = "" And JsonType(wbData, wbPath + "/" + wbKey) = "number" Then wbNumber = wbValue
    Next wbJ
    wbRows = wbRows + wbNumber
    wbGrid = wbGrid + "|" + Trim(Str(wbI + 1)) + "," + wbNumber
    Else
    wbValue = JsonGet(wbData, wbPath)
    wbRows = wbRows + wbValue
    wbGrid = wbGrid + "|" + Trim(Str(wbI + 1)) + "," + Replace(Replace(wbValue, "|", " "), ",", " ")
    End If
    Next wbI
    GuiSet "Chart1", "Series", wbRows
    GuiSet "Grid1", "Items", wbGrid
    wbData1Text = wbData
    RaiseEvent wbEvent6_Loaded()
End Sub
Function Data1_Value() As String
    Return wbData1Text
End Function
Sub Data1_Poll()
    If wbData1Active = 1 Then
    If HostState(wbData1Handle) = "done" Then
    wbData1Text = HostResult(wbData1Handle)
    HostClose wbData1Handle
    wbData1Active = 0
    Data1_Apply wbData1Text
    ElseIf HostState(wbData1Handle) = "error" Then
    HostClose wbData1Handle
    wbData1Active = 0
    RaiseEvent wbEvent6_Error()
    End If
    End If
End Sub
Sub Data1_Stop()
End Sub
Sub Settings1_Load()
    Dim wbValue As String
    wbValue = LoadData("settings")
    If wbValue = "" Then wbValue = "Line"
    wbSettings1Text = wbValue
    RaiseEvent wbEvent7_Loaded()
End Sub
Sub Settings1_Save(value As String)
    SaveData "settings", value
End Sub
Function Settings1_Value() As String
    Return wbSettings1Text
End Function
Sub Settings1_Poll()
End Sub
Sub Settings1_Stop()
End Sub
Sub wbDispatch3_Click()
    Command1_Click
End Sub
Sub wbDispatch4_Click()
    Command2_Click
End Sub
Sub wbDispatch6_Loaded()
    Data1_Loaded
End Sub
Sub wbDispatch6_Error()
    Data1_Error
End Sub
Sub wbDispatch7_Loaded()
    Settings1_Loaded
End Sub
' </WasBas-Form>
Sub Form1_Load()
    Settings1_Load
    Data1_Reload
End Sub

Sub Command1_Click()
    Data1_Reload
End Sub

Sub Command2_Click()
    Dim mode As String
    mode = Settings1_Value()
    If mode = "Line" Then
        mode = "Bar"
    Else
        mode = "Line"
    End If
    GuiSet "Chart1", "ChartType", mode
    Settings1_Save mode
End Sub

Sub Settings1_Loaded()
    GuiSet "Chart1", "ChartType", Settings1_Value()
End Sub

Sub Data1_Loaded()
    Dim latest As Double
    Dim formatted As String
    Dim interpolated As String
    latest = Val(JsonGet(Data1_Value(), "/" + Trim(Str(JsonCount(Data1_Value(), "") - 1))))
    formatted = Format(latest, "F2")
    interpolated = $"{latest:F2}"
    If formatted <> interpolated Then GuiSet "Label1", "Caption", "Formatting mismatch" : Exit Sub
    GuiSet "Label1", "Caption", "Latest: " + interpolated
End Sub

Sub Data1_Error()
    GuiSet "Label1", "Caption", "Invalid data"
End Sub
