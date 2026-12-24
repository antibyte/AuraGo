' Report Studio / WasBas
Import jobs

' <WasBas-Form 521d5733>
GuiAdd "Form", "Main", "Report Studio", 0, 0, 544, 337
GuiSet "Main", "Theme", "AuraGoLight"
GuiSet "Main", "Icon", "chart"
GuiAdd "Shape", "Accent", "", 18, 17, 5, 21
GuiSet "Accent", "Round", "1"
GuiSet "Accent", "BackColor", "#197660"
GuiAdd "Label", "Heading", "REPORT STUDIO", 32, 12, 368, 30
GuiSet "Heading", "Bold", "1"
GuiSet "Heading", "FontSize", "17"
GuiAdd "Label", "Mode", "", 410, 14, 115, 26
GuiSet "Mode", "Bold", "1"
GuiAdd "Label", "Notice", "Create a file in data/. Save the project first to keep the export.", 18, 45, 508, 26
GuiAdd "Label", "Orders", "Weekly orders", 18, 81, 170, 28
GuiSet "Orders", "Bold", "1"
GuiAdd "Slider", "Quantity", "", 200, 80, 326, 30
GuiSet "Quantity", "Min", "1"
GuiSet "Quantity", "Max", "100"
GuiSet "Quantity", "Step", "1"
GuiSet "Quantity", "Value", "42"
GuiAdd "Label", "Total", "", 18, 126, 508, 39
GuiSet "Total", "Bold", "1"
GuiSet "Total", "FontSize", "22"
GuiAdd "ProgressBar", "Progress", "", 18, 176, 508, 18
GuiSet "Progress", "Max", "100"
GuiSet "Progress", "Value", "0"
GuiAdd "Label", "Detail", "", 18, 203, 508, 25
GuiAdd "CommandButton", "Doc", "Create DOCX", 18, 248, 160, 34
GuiSet "Doc", "Icon", "document"
GuiAdd "CommandButton", "Sheet", "Create XLSX", 192, 248, 160, 34
GuiSet "Sheet", "Icon", "table"
GuiAdd "CommandButton", "Report", "Create PDF", 366, 248, 160, 34
GuiSet "Report", "Icon", "print"
GuiAdd "Label", "Status", "", 18, 296, 508, 29
GuiSet "Status", "Bold", "1"
Main_Load
Do
    Select Case GuiEvent()
        Case "Main_Close"
            Exit Do
        Case "Quantity_Change"
            Quantity_Change
        Case "Doc_Click"
            Doc_Click
        Case "Sheet_Click"
            Sheet_Click
        Case "Report_Click"
            Report_Click
    End Select
    Sleep 16
Loop
' </WasBas-Form>

Sub Main_Load()
    GuiSet "Mode", "Caption", UCase(HostMode())
    If Not HostCan("docx") Then GuiSet "Doc", "Enabled", "0"
    If Not HostCan("xlsx") Then GuiSet "Sheet", "Enabled", "0"
    If Not HostCan("pdf") Then GuiSet "Report", "Enabled", "0"
    Quantity_Change
End Sub

Sub Quantity_Change()
    Dim amount As String = GuiGet("Quantity", "Value")
    GuiSet "Total", "Caption", amount & " orders  /  EUR " & Str(Val(amount) * 12)
    GuiSet "Progress", "Value", amount
    GuiSet "Detail", "Caption", "EUR 12 per order     •     " & amount & "% of weekly target"
    GuiSet "Status", "Caption", "Preview  /  Unavailable integrations are dimmed"
End Sub

Function ExportName(ext As String) As String
    Return "data/orders-" & GuiGet("Quantity", "Value") & "." & ext
End Function

Sub SaveReport(ticket As Integer, ext As String)
    Dim result As String = FinishJob(ticket)
    If Completed() Then GuiSet "Status", "Caption", "Created  /  " & ExportName(ext) & "  /  " & result & " bytes"
End Sub

Sub Doc_Click()
    If Not HostCan("docx") Then Exit Sub
    Dim spec As String = JsonSet("{""title"":""Weekly report""}", "/text", JsonQuote(GuiGet("Total", "Caption")))
    SaveReport DocxCreate(ExportName("docx"), spec), "docx"
End Sub

Sub Sheet_Click()
    If Not HostCan("xlsx") Then Exit Sub
    Dim header As String = "[{""value"":""Orders"",""format"":{""bold"":true}},{""value"":""EUR"",""format"":{""bold"":true}}]"
    Dim amount As String = GuiGet("Quantity", "Value")
    Dim rowText As String = "[{""value"":" & JsonQuote(amount) & "},{""value"":" & JsonQuote(Str(Val(amount) * 12)) & "}]"
    Dim spec As String = "{""sheets"":[{""name"":""Weekly"",""rows"":[" & header & "," & rowText & "]}]}"
    SaveReport XlsxCreate(ExportName("xlsx"), spec), "xlsx"
End Sub

Sub Report_Click()
    If Not HostCan("pdf") Then Exit Sub
    Dim spec As String = JsonSet("{""title"":""Weekly report""}", "/content", JsonQuote(GuiGet("Total", "Caption")))
    SaveReport PdfCreate(ExportName("pdf"), spec), "pdf"
End Sub
