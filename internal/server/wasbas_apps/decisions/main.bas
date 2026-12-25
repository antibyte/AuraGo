' Decision Lab / WasBas
Import jobs

' <WasBas-Form 4402b648>
GuiAdd "Form", "Main", "Decision Lab", 0, 0, 544, 334
GuiSet "Main", "Theme", "iOS"
GuiSet "Main", "Icon", "sliders"
GuiAdd "Shape", "Accent", "", 18, 17, 5, 21
GuiSet "Accent", "Round", "1"
GuiSet "Accent", "BackColor", "#297be2"
GuiAdd "Label", "Heading", "DECISION LAB", 32, 12, 368, 30
GuiSet "Heading", "Bold", "1"
GuiSet "Heading", "FontSize", "17"
GuiAdd "Label", "Mode", "", 410, 14, 115, 26
GuiSet "Mode", "Bold", "1"
GuiAdd "Label", "Notice", "Compare a local rule with a model. Live inference may incur charges.", 18, 45, 508, 26
GuiAdd "Label", "Temp", "", 18, 76, 290, 32
GuiSet "Temp", "Bold", "1"
GuiSet "Temp", "FontSize", "17"
GuiAdd "Slider", "Weather", "", 18, 112, 508, 28
GuiSet "Weather", "Min", "0"
GuiSet "Weather", "Max", "35"
GuiSet "Weather", "Step", "1"
GuiSet "Weather", "Value", "24"
GuiAdd "CommandButton", "Local", "Local rule", 18, 148, 140, 34
GuiSet "Local", "Icon", "check"
GuiAdd "CommandButton", "DecideLive", "Ask Decisions", 170, 148, 173, 34
GuiSet "DecideLive", "Icon", "send"
GuiAdd "TextArea", "Result", "", 18, 195, 508, 84
GuiSet "Result", "ReadOnly", "1"
GuiAdd "Label", "Status", "", 18, 293, 508, 29
GuiSet "Status", "Bold", "1"
Main_Load
Do
    Select Case GuiEvent()
        Case "Main_Close"
            Exit Do
        Case "Weather_Change"
            Weather_Change
        Case "Local_Click"
            Local_Click
        Case "DecideLive_Click"
            DecideLive_Click
    End Select
    Sleep 16
Loop
' </WasBas-Form>

Sub Main_Load()
    GuiSet "Mode", "Caption", UCase(HostMode())
    If Not HostCan("decisions") Then GuiSet "DecideLive", "Enabled", "0"
    Local_Click
End Sub

Sub Weather_Change()
    Local_Click
End Sub

Sub Local_Click()
    Dim degrees As String = GuiGet("Weather", "Value")
    GuiSet "Temp", "Caption", degrees & " °C   /   What to wear?"
    Dim coat As String = "Light coat"
    If Val(degrees) < 14 Then coat = "Warm coat"
    GuiSet "Result", "Text", coat & Chr(10) & "Rule: choose a warm coat below 14 °C."
    GuiSet "Status", "Caption", "Local rule  /  No inference"
End Sub

Sub DecideLive_Click()
    If Not HostCan("decisions") Then Exit Sub
    Dim options As String = "[{""id"":""light"",""label"":""Light coat""},{""id"":""warm"",""label"":""Warm coat""}]"
    Dim question As String = "{""id"":""coat"",""type"":""choice"",""instructions"":""Choose a coat for the temperature in Celsius."",""options"":" & options & "}"
    Dim dataText As String = "{""state"":{""temperature"":" & GuiGet("Weather", "Value") & "},""questions"":[" & question & "]}"
    Dim answer As String = FinishJob(Decide(dataText))
    If Not Completed() Then Exit Sub
    Dim chosen As String = JsonGet(answer, "/answers/coat/choice")
    GuiSet "Result", "Text", chosen & Chr(10) & Left(JsonGet(answer, "/answers/coat"), 1500)
    GuiSet "Status", "Caption", "Model decision  /  Raw answer shown below choice"
End Sub
