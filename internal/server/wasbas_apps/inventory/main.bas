' Smart Inventory / WasBas
Import jobs
Dim sample(2) As Integer
Dim live As Boolean
Dim units As Integer

' <WasBas-Form 5758af56>
GuiAdd "Form", "Main", "Smart Inventory", 0, 0, 544, 384
GuiSet "Main", "Theme", "AuraGoDark"
GuiSet "Main", "Icon", "table"
GuiAdd "Shape", "Accent", "", 18, 17, 5, 21
GuiSet "Accent", "Round", "1"
GuiSet "Accent", "BackColor", "#c0a3ff"
GuiAdd "Label", "Heading", "SMART INVENTORY", 32, 12, 368, 30
GuiSet "Heading", "Bold", "1"
GuiSet "Heading", "FontSize", "17"
GuiAdd "Label", "Mode", "", 410, 14, 115, 26
GuiSet "Mode", "Bold", "1"
GuiAdd "Label", "Notice", "Open creates a project database. Remove deletes the selected item.", 18, 45, 508, 26
GuiAdd "ComboBox", "Product", "", 18, 81, 172, 34
GuiSet "Product", "Items", "Brush|Canvas|Ink"
GuiSet "Product", "Value", "0"
GuiAdd "CommandButton", "Minus", "− 1", 202, 81, 73, 34
GuiAdd "CommandButton", "Plus", "+ 1", 286, 81, 73, 34
GuiAdd "CommandButton", "Remove", "Remove", 371, 81, 155, 34
GuiSet "Remove", "Icon", "delete"
GuiAdd "Label", "CountLabel", "", 18, 128, 508, 32
GuiSet "CountLabel", "Bold", "1"
GuiSet "CountLabel", "FontSize", "17"
GuiAdd "ProgressBar", "StockBar", "", 18, 170, 508, 18
GuiSet "StockBar", "Max", "100"
GuiSet "StockBar", "Value", "0"
GuiAdd "CommandButton", "OpenDb", "Open SQLite", 18, 205, 149, 34
GuiSet "OpenDb", "Icon", "database"
GuiAdd "CommandButton", "Search", "Find stock ≥ 3", 179, 205, 151, 34
GuiSet "Search", "Icon", "search"
GuiAdd "CommandButton", "Snapshot", "Save items.json", 342, 205, 184, 34
GuiSet "Snapshot", "Icon", "save"
GuiAdd "TextArea", "Rows", "", 18, 253, 508, 74
GuiSet "Rows", "ReadOnly", "1"
GuiAdd "Label", "Status", "", 18, 343, 508, 29
GuiSet "Status", "Bold", "1"
Main_Load
Do
    Select Case GuiEvent()
        Case "Main_Close"
            Main_Close
            Exit Do
        Case "Product_Change"
            Product_Change
        Case "Minus_Click"
            Minus_Click
        Case "Plus_Click"
            Plus_Click
        Case "Remove_Click"
            Remove_Click
        Case "OpenDb_Click"
            OpenDb_Click
        Case "Search_Click"
            Search_Click
        Case "Snapshot_Click"
            Snapshot_Click
    End Select
    Sleep 16
Loop
' </WasBas-Form>

Sub Main_Load()
    GuiSet "Mode", "Caption", UCase(HostMode())
    sample(0) = 4
    sample(1) = 2
    sample(2) = 9
    If Not HostCan("database.open") Or Not HostCan("database.read") Then GuiSet "OpenDb", "Enabled", "0"
    GuiSet "Snapshot", "Enabled", "0"
    Product_Change
End Sub

Function Selection() As String
    Return JsonSet("{}", "/name", JsonQuote(GuiGet("Product", "Text")))
End Function

Sub Product_Change()
    If live Then
        Dim rowsText As String = FinishJob(DbSelect("stock", "items", Selection()))
        If Not Completed() Then Exit Sub
        units = 0
        If JsonCount(rowsText, "") > 0 Then units = CInt(Val(JsonGet(rowsText, "/0/units")))
        GuiSet "Rows", "Text", Left(rowsText, 2000)
        GuiSet "Status", "Caption", "SQLite  /  Save items.json replaces data/items.json"
    Else
        units = sample(CInt(Val(GuiGet("Product", "Value"))))
        GuiSet "Rows", "Text", "Brush: " & Str(sample(0)) & "    Canvas: " & Str(sample(1)) & "    Ink: " & Str(sample(2))
        GuiSet "Status", "Caption", "Local stock  /  In memory only"
    End If
    GuiSet "CountLabel", "Caption", GuiGet("Product", "Text") & "    /    " & Str(units) & " units"
    GuiSet "StockBar", "Value", Str(units)
End Sub

Sub OpenDb_Click()
    Dim response As String = FinishJob(DbOpen("stock"))
    If Not Completed() Then Exit Sub
    If HostCan("database.create") Then
        Dim schema As String = "{""name"":""TEXT PRIMARY KEY"",""units"":""INTEGER""}"
        response = FinishJob(DbCreateTable("stock", "items", schema))
        If Not Completed() Then Exit Sub
    End If
    live = True
    GuiSet "OpenDb", "Enabled", "0"
    If Not HostCan("database.delete") Then GuiSet "Remove", "Enabled", "0"
    If Not HostCan("database.named_queries") Then GuiSet "Search", "Enabled", "0"
    If HostCan("files.write") Then GuiSet "Snapshot", "Enabled", "1"
    Product_Change
End Sub

Sub ChangeStock(delta As Integer)
    If live Then
        Dim selectionText As String = Selection()
        Dim result As String = FinishJob(DbSelect("stock", "items", selectionText))
        If Not Completed() Then Exit Sub
        Dim exists As Boolean = JsonCount(result, "") > 0
        units = 0
        If exists Then units = CInt(Val(JsonGet(result, "/0/units")))
        If units + delta < 0 Or units + delta > 100 Then Exit Sub
        Dim newValue As String = Trim(Str(units + delta))
        If exists Then
            result = FinishJob(DbUpdate("stock", "items", JsonSet("{}", "/units", newValue), selectionText))
        Else
            result = FinishJob(DbInsert("stock", "items", JsonSet(selectionText, "/units", newValue)))
        End If
        If Not Completed() Then Exit Sub
    Else
        If units + delta < 0 Or units + delta > 100 Then Exit Sub
        sample(CInt(Val(GuiGet("Product", "Value")))) = units + delta
    End If
    Product_Change
End Sub

Sub Plus_Click()
    ChangeStock 1
End Sub

Sub Minus_Click()
    ChangeStock -1
End Sub

Sub Remove_Click()
    If live Then
        Dim result As String = FinishJob(DbDelete("stock", "items", Selection()))
        If Not Completed() Then Exit Sub
        If result = "0" Then
            GuiSet "Status", "Caption", "No row to remove"
            Exit Sub
        End If
    Else
        sample(CInt(Val(GuiGet("Product", "Value")))) = 0
    End If
    Product_Change
End Sub

Sub Search_Click()
    If live Then
        Dim result As String = FinishJob(DbQuery("stock", "in_stock", "{""minimum"":3}"))
        If Completed() Then GuiSet "Rows", "Text", Left(result, 4000)
    Else
        Dim matches As String = "Stock >= 3: "
        If sample(0) >= 3 Then matches = matches & "Brush  "
        If sample(1) >= 3 Then matches = matches & "Canvas  "
        If sample(2) >= 3 Then matches = matches & "Ink"
        GuiSet "Rows", "Text", matches
    End If
End Sub

Sub Snapshot_Click()
    If Not live Or Not HostCan("files.write") Then Exit Sub
    Dim snapshotText As String = FinishJob(DbSelect("stock", "items"))
    If Not Completed() Then Exit Sub
    Dim result As String = FinishJob(FileWrite("data/items.json", snapshotText))
    If Completed() Then GuiSet "Status", "Caption", "Saved  /  data/items.json  /  " & result & " bytes"
End Sub

Sub Main_Close()
    If live Then
        If FinishJob(DbClose("stock")) <> "true" Then Exit Sub
    End If
End Sub
