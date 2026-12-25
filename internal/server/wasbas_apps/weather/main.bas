' Weather Dashboard / WasBas
Import jobs
Dim station As Integer

' <WasBas-Form 318ae2c8>
GuiAdd "Form", "Main", "Weather Dashboard", 0, 0, 544, 353
GuiSet "Main", "Theme", "Glass"
GuiSet "Main", "Icon", "cloud"
GuiAdd "Shape", "Accent", "", 18, 17, 5, 21
GuiSet "Accent", "Round", "1"
GuiSet "Accent", "BackColor", "#79cfff"
GuiAdd "Label", "Heading", "WEATHER DASHBOARD", 32, 12, 368, 30
GuiSet "Heading", "Bold", "1"
GuiSet "Heading", "FontSize", "17"
GuiAdd "Label", "Mode", "", 410, 14, 115, 26
GuiSet "Mode", "Bold", "1"
GuiAdd "Label", "Notice", "Live fetch calls the server’s weather service. API charges may apply.", 18, 45, 508, 26
GuiAdd "Label", "City", "", 18, 82, 328, 44
GuiSet "City", "FontSize", "22"
GuiSet "City", "Bold", "1"
GuiSet "City", "Icon", "pin"
GuiAdd "Label", "Degrees", "", 372, 82, 154, 44
GuiSet "Degrees", "FontSize", "22"
GuiSet "Degrees", "Bold", "1"
GuiAdd "ProgressBar", "Scale", "", 18, 144, 508, 18
GuiSet "Scale", "Max", "100"
GuiSet "Scale", "Value", "0"
GuiAdd "Label", "Minimum", "-20 °C", 18, 165, 90, 25
GuiAdd "Label", "Maximum", "50 °C", 475, 165, 51, 25
GuiAdd "TextArea", "Raw", "", 18, 199, 508, 53
GuiSet "Raw", "ReadOnly", "1"
GuiAdd "CommandButton", "NextCity", "Next sample", 18, 264, 156, 34
GuiSet "NextCity", "Icon", "forward"
GuiAdd "CommandButton", "Live", "Live fetch", 186, 264, 135, 34
GuiSet "Live", "Icon", "download"
GuiAdd "Label", "Status", "", 18, 312, 508, 29
GuiSet "Status", "Bold", "1"
Main_Load
Do
    Select Case GuiEvent()
        Case "Main_Close"
            Exit Do
        Case "NextCity_Click"
            NextCity_Click
        Case "Live_Click"
            Live_Click
    End Select
    Sleep 16
Loop
' </WasBas-Form>

Sub Main_Load()
    GuiSet "Mode", "Caption", UCase(HostMode())
    If Not HostCan("network.https") Then GuiSet "Live", "Enabled", "0"
    NextCity_Click
End Sub

Sub NextCity_Click()
    Select Case station
        Case 0
            DisplayWeather "{""city"":""Berlin"",""temperature"":21}", "Sample"
        Case 1
            DisplayWeather "{""city"":""Reykjavik"",""temperature"":-3}", "Sample"
        Case 2
            DisplayWeather "{""city"":""Lisbon"",""temperature"":28}", "Sample"
    End Select
    station = (station + 1) Mod 3
End Sub

Sub Live_Click()
    If Not HostCan("network.https") Then Exit Sub
    Dim result As String = FinishJob(ServiceRequest("weather"))
    If Completed() Then DisplayWeather result, "Live HTTPS"
End Sub

Sub DisplayWeather(raw As String, origin As String)
    If JsonType(raw, "/city") <> "string" Or JsonType(raw, "/temperature") <> "number" Then
        GuiSet "Status", "Caption", "Expected a city and numeric temperature. Last reading kept."
        Exit Sub
    End If
    Dim degrees As Double = Val(JsonGet(raw, "/temperature"))
    If degrees < -20 Or degrees > 50 Then
        GuiSet "Status", "Caption", "Temperature outside the scale. Last reading kept."
        Exit Sub
    End If
    GuiSet "City", "Caption", Left(JsonGet(raw, "/city"), 22)
    GuiSet "Degrees", "Caption", Str(degrees) & " °C"
    GuiSet "Scale", "Value", Str(Int((degrees + 20) * 100 / 70))
    GuiSet "Raw", "Text", Left(raw, 2000)
    GuiSet "Status", "Caption", origin & "  /  Celsius"
End Sub
