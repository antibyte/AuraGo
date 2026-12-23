' studio.bas - sprite, tile map and flag editing directly in the cartridge bank.
Import Hardware
Public Dim mx As Integer, my As Integer, tapped As Boolean, drag As Boolean
Public Dim selectedTile As Integer, brush As Integer = 12, scrollX As Integer, scrollY As Integer
Public Dim dirty As Boolean

Public Function Hit(x As Integer,y As Integer,w As Integer,h As Integer) As Boolean
    Return mx>=x And mx<x+w And my>=y And my<y+h
End Function

Public Sub LabelAt(x As Integer,y As Integer,s As String,Optional col As Integer = &HE8EDFF)
    DrawText x,y,s,col
End Sub

Public Function TileButton(x As Integer,y As Integer,w As Integer,s As String,Optional chosen As Boolean = False) As Boolean
    Dim bg As Integer = &H242C47, fg As Integer = &HD7E1FD
    If Hit(x,y,w,30) Then bg = &H3B486C
    If chosen Then
        bg = &H54E3D0
        fg = &H081625
    End If
    Rect x,y,w,30,bg
    LabelAt x+8,y+7,s,fg
    Return tapped And Hit(x,y,w,30)
End Function

Public Sub ChangeByte(addr As Integer,b As Integer)
    If rom(addr) <> b Then dirty = True
    rom(addr) = b And 255
End Sub

Function ShiftTile(x As Integer,y As Integer,n As Integer) As Integer
    Return 64*(8*(n >> 4)+y)+4*(n And 15)+(x >> 1)
End Function

Sub TileImage(n As Integer,x As Integer,y As Integer,scale As Integer)
    Dim i As Integer, j As Integer, v As Integer, col As Integer
    For j = 0 To 7
        For i = 0 To 7
            v = rom(ShiftTile(i,j,n))
            col = (v >> (4*(i And 1))) And 15
            If scale>2 Or col<>0 Then Rect x+scale*i,y+scale*j,scale,scale,palette(col)
        Next
    Next
End Sub

Public Sub SpritePage()
    Dim i As Integer, x As Integer, y As Integer, addr As Integer, b As Integer, v As Integer
    Cls &H0E1224
    TextSize 15
    LabelAt 16,13,"SPRITE    #" & selectedTile
    LabelAt 232,13,"SHEET    /    16 x 16", &H6EE1CB
    Rect 230,38,260,260,&H374564
    Rect 232,40,256,256,0
    If tapped And Hit(232,40,256,256) Then selectedTile = (mx-232)\16+16*((my-40)\16)
    For i = 0 To 255
        x = 232+16*(i And 15)
        y = 40+16*(i >> 4)
        If i=selectedTile Then Rect x,y,16,16,&H527CAF
        TileImage i,x,y,2
    Next
    If drag And Hit(16,40,192,192) Then
        x = (mx-16)\24
        y = (my-40)\24
        addr = ShiftTile(x,y,selectedTile)
        b = rom(addr)
        If (x And 1)=0 Then v = (b And 240)+brush Else v = (b And 15)+16*brush
        ChangeByte addr,v
    End If
    TileImage selectedTile,16,40,24
    For i = 0 To 8
        Line 16+i*24,40,16+i*24,232,&H222842
        Line 16,40+i*24,208,40+i*24,&H222842
    Next
    If TileButton(16,250,86,"Clear") Then
        For i = 0 To 7
            For x = 0 To 3
                ChangeByte ShiftTile(x*2,i,selectedTile),0
            Next
        Next
    End If
    If TileButton(108,250,98,"Next >") Then selectedTile = (selectedTile+1) And 255
    LabelAt 16,312,"INK   /   " & brush
    For i = 0 To 15
        x = 16+30*i
        If tapped And Hit(x,340,30,39) Then brush = i
        If brush=i Then Rect x,340,30,40,&HE8EDFF
        Rect x+2,342,26,36,palette(i)
    Next
    LabelAt 16,403,"FLAGS"
    For i = 0 To 7
        addr = 12288+selectedTile
        If TileButton(16+60*i,428,55,Str(i),(rom(addr) And (1 << i))<>0) Then ChangeByte addr,rom(addr) Xor (1 << i)
    Next
    LabelAt 16,479,"Drag to paint. Ink 0 is transparent by default.",&H9AAAD1
End Sub

Public Sub MapPage()
    Dim x As Integer, y As Integer, i As Integer, addr As Integer, n As Integer
    Cls &H0E1224
    TextSize 15
    If TileButton(16,12,43,"<") Then scrollX = Max(0,scrollX-10)
    If TileButton(64,12,43,">") Then scrollX = Min(108,scrollX+10)
    If TileButton(112,12,54,"Up") Then scrollY = Max(0,scrollY-7)
    If TileButton(171,12,66,"Down") Then scrollY = Min(50,scrollY+7)
    LabelAt 255,19,"MAP    " & scrollX & ", " & scrollY
    For y = 0 To 13
        For x = 0 To 19
            addr = CellAddr(x+scrollX,y+scrollY)
            If drag And Hit(16+24*x,58+24*y,24,24) Then ChangeByte addr,selectedTile
            Rect 16+24*x,58+24*y,23,23,&H1D2541
            If rom(addr)>0 Then TileImage rom(addr),16+24*x,58+24*y,3
        Next
    Next
    If TileButton(16,409,46,"<") Then selectedTile = Max(0,selectedTile-16)
    If TileButton(450,409,46,">") Then selectedTile = Min(255,selectedTile+16)
    For i = 0 To 15
        x = 64+24*i
        n = (selectedTile And 240)+i
        If tapped And Hit(x,411,24,24) Then selectedTile = n
        If selectedTile=n Then Rect x,408,24,30,&H487BA9
        TileImage n,x,411,3
    Next
    LabelAt 16,453,"TILE   #" & selectedTile & "    /    Drag to place. Tile 0 erases."
    LabelAt 16,479,"Rows 32 to 63 share space with sprites 128 to 255.",&H9AAAD1
End Sub
