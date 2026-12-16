' flight.bas - NIGHT FLIGHT. WasBas prepares the data, then the 6510 flies.
Import Board
Import Machine
Import Terminal

Sub FlightCode()
    ' SEI, black border and background, screen $0400, character set $2000.
    HexBytes ram, &HC000, "78A9008D20D08D21D0A9188D18D0"
    ' Sprite 0 reads its 63 bytes at $3000. Start at (142,120).
    HexBytes ram, &HC00E, "A9C08DF807A98E8D00D0A9788D01D0A9018D27D08D15D0"
    ' SID master volume, attack/decay, sustain/release and pulse width.
    HexBytes ram, &HC025, "A90B8D18D4A9128D05D4A9B68D06D4A9088D03D4"
    ' Wait for PAL raster line 245, once per frame.
    HexBytes ram, &HC039, "AD12D0C9F5D0F9"
    ' Wait until the beam moves beyond it.
    HexBytes ram, &HC040, "AD12D0C9F5F0F9"
    ' Joystick 2 is active low. Save it at $FB.
    HexBytes ram, &HC047, "AD00DC85FB"
    ' Up and down clamp the ship between the title and the city.
    HexBytes ram, &HC04C, "2901D00AAD01D0C9549003CE01D0"
    HexBytes ram, &HC05A, "A5FB2902D00AAD01D0C9BCB003EE01D0"
    ' Decrement the 9-bit X coordinate.
    HexBytes ram, &HC06A, "A5FB2904D00BAD00D0D003CE10D0"
    HexBytes ram, &HC078, "CE00D0"
    ' Increment X and carry into bit 0 of $D010.
    HexBytes ram, &HC07B, "A5FB2908D008EE00D0D003EE10D0"
    ' Wrap at either edge of the playfield.
    HexBytes ram, &HC089, "AD10D0F014AD00D0C941901EA9008D10D0A9188D00D04CB3C0"
    HexBytes ram, &HC0A2, "AD00D0C918B00AA9018D10D0A9408D00D0"
    ' Hold fire to play an arpeggio and light up the ship.
    HexBytes ram, &HC0B3, "E6FCA5FB2910D01BA5FC4A4A4A2907AABD00C28D01D4A9418D04D4A9078D27D04CE0C0"
    HexBytes ram, &HC0D6, "A9408D04D4A9018D27D0"
    ' Rotate the title colors, blink the beacons and repeat.
    HexBytes ram, &HC0E0, "A5FC4A4A290FAABD10C28D2BD88D4CD88D12D88D15D8A5FC2910F00DA90A8D37DAA9038D44DA4C39C0"
    HexBytes ram, &HC109, "A90B8D37DA8D44DA4C39C0"
    HexBytes ram, &HC200, "11151A22291A1511"
    HexBytes ram, &HC210, "060E0301070D0503020A08090701030E"
End Sub

Sub Tile(x As Integer, y As Integer, code As Integer, col As Integer)
    Dim idx As Integer = y * 40 + x
    ram(1024 + idx) = code
    inkram(idx) = col
End Sub

' The skyline uses a private VIC character set in RAM. Each strip of the
' setting sun has its own eight scan lines and a separate color.
Sub Scenery()
    Dim i As Integer, j As Integer, x As Integer, y As Integer
    Dim h As Integer, dx As Integer, dy As Integer, bitval As Integer
    Dim col As Integer, b As Integer, idx As Integer, seed As Integer = 117
    Dim sun(7) As Integer
    sun(0) = 1
    sun(1) = 7
    sun(2) = 7
    sun(3) = 8
    sun(4) = 10
    sun(5) = 10
    sun(6) = 2
    sun(7) = 4
    For i = 0 To 2047
        ram(&H2000 + i) = glyph(i)
    Next
    HexBytes ram, &H2200, "00000000000000000000001818000000"
    HexBytes ram, &H2210, "7E424266424266420000007E42426642"
    HexBytes ram, &H2220, "444400111100444400000000FF000000"
    HexBytes ram, &H2230, "0018187E7E1818000000001818000000"
    For i = 0 To 74
        seed = (seed * 73 + 19) Mod 10007
        Tile seed Mod 40, 4 + ((seed \ 40) Mod 11), 65, 12 + i Mod 4
    Next
    For y = 0 To 7
        For x = 0 To 7
            idx = 80 + x + y * 8
            For j = 0 To 7
                dy = y * 8 + j - 32
                b = 0
                bitval = 128
                For i = 0 To 7
                    dx = x * 8 + i - 32
                    If dx * dx + dy * dy < 1000 And j >= y \ 2 Then b += bitval
                    bitval = bitval \ 2
                Next
                ram(8192 + idx * 8 + j) = b
            Next
            Tile 16+x, 6+y, idx, sun(y)
        Next
    Next
    For x = 0 To 39
        seed = (seed * 73 + 19) Mod 10007
        h = 2 + seed Mod 6
        If x >= 15 And x <= 24 Then h = h \ 2
        col = 6
        If x Mod 3 = 0 Then col = 14
        If x Mod 4 = 0 Then col = 4
        Tile x, 19 - h, 67, col
        For y = 20 - h To 18
            Tile x, y, 66, col
        Next
        Tile x, 19, 69, 3
        For y = 20 To 21
            If (x + y) Mod 3 <> 0 Then Tile x,y,68,col
        Next
        Tile x, 2, 69, 6
    Next
    pen = 1
    caret = 47
    PutText "N I G H T   F L I G H T  64"
    pen = 3
    caret = 923
    PutText "ARROWS  MOVE       SPACE  PLAY SID"
    Tile 18, 0, 70, 7
    Tile 21, 0, 70, 7
    HexBytes ram, &H3000, "0000180000380000700000F00003E00787E007FFCF0FFFFF7FFFFCFFFFF07FFFFC0FFFFF07FFCF0787E00003E00000F0000070000038000018000000000000"
End Sub

Public Sub LaunchFlight()
    ClearPage
    Scenery
    FlightCode
    ram(252) = 0
    vic(16) = 0
    StartCode &HC000
End Sub
