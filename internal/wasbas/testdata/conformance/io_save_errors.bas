' io_save_errors: a key needs 1 to 64 units (error 5), a store past 1 048 576 units raises 61, DeleteData checks its key
' expect-error: 5 @ 16
Sub Keep(k As String, v As String)
    Try
        SaveData k, v
        Print "saved " & Len(k) & " " & Len(LoadData(k))
    Catch e As RuntimeError
        Print "error " & e.Number & " " & e.Message
    End Try
End Sub
Keep("", "x")
Keep(String(64, "k"), "x")
Keep(String(65, "k"), "x")
Keep("big", Space(1048576))
DeleteData String(64, "k")
DeleteData ""
Print "not reached"
