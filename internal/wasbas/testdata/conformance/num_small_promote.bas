' num_small_promote: mixed small kinds promote to the narrowest common kind; \, Mod, comparisons and For use it
Dim b As Byte = 250
Dim s As SByte = -5
Dim h As Short = 1000
Dim u As UShort = 60000
Print b + s
Print h \ CShort(7); h Mod CShort(7)
Print u \ CUShort(7); u Mod CUShort(7)
Print b > s
Print u > h
Dim t As Integer = 0
Dim i As Byte
For i = 250 To 254
    t += i
Next
Print t; i
