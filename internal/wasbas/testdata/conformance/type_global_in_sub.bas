' type_global_in_sub: a global TYPE variable is visible and writable in procedures
Type Settings
    volume As Integer
    title As String
End Type
Dim cfg As Settings
Sub Configure()
    cfg.volume = 7
    cfg.title = "Game"
End Sub
Configure
Print cfg.title; cfg.volume
