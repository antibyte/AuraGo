' io_save_data: SaveData keeps a text under a case-sensitive key, LoadData reads it ("" when missing), DeleteData removes it
SaveData "best", "42"
SaveData "Best", "case"
Print LoadData("best") & "|" & LoadData("Best") & "|" & LoadData("none") & "|"
SaveData "best", "43"
DeleteData "Best"
DeleteData "never"
Print LoadData("best") & "|" & LoadData("Best") & "|"
Dim score As Integer = CInt(Val(LoadData("best"))) + 1
SaveData "best", "" & score
Print "best=" & LoadData("best")
