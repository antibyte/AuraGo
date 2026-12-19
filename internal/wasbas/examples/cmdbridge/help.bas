' help.bas - the help page (F1): the orders, how a line is read, and the honest limits of the voice that the speech probe measured.
Import Deck
Const HW = 100

' Para draws one paragraph, wrapped at HW characters, and returns the y of the next line.
Function Para(y As Integer, s As String, ink As Integer) As Integer
    Dim rest As String = s, cut As Integer
    Do While rest <> ""
        cut = HW + 1
        If Len(rest) <= HW Then
            cut = Len(rest) + 1
        Else
            Do While cut > 1 AndAlso Mid(rest, cut, 1) <> " "
                cut = cut - 1
            Loop
        End If
        Say 40, y, Left(rest, cut - 1), ink, 14
        y = y + 17
        rest = Mid(rest, cut + 1)
    Loop
    Return y
End Function

' Head draws a section title and returns the y below it.
Function Head(y As Integer, s As String) As Integer
    Say 40, y + 5, s, &HFFC24A, 14
    Return y + 24
End Function

' DrawHelp covers the picture with the help page; any key closes it.
Public Sub DrawHelp()
    Dim y As Integer = 46, k As Integer
    Rect 0, 0, 960, 540, &H000000
    Plate 20, 6, 920, 528, &H2C4E78, 0.97
    Say 40, 14, "COMMAND BRIDGE", &HFFFFFF, 22
    y = Para(y, "Steer a starship by typing or speaking. Four orders change the picture within a second:", &HDDE6F8)
    y = Para(y, "  course 270         turn to a heading from 0 to 359 (north 0, east 90, south 180, west 270)", &H9AE8FF)
    y = Para(y, "  warp 5             warp factor 0 to 9: the stars stretch into streaks and the view widens", &H9AE8FF)
    y = Para(y, "  shields 80         shield bubble 0 to 100 percent (amber below 30)", &H9AE8FF)
    y = Para(y, "  hail the nautilus  a ship flies in: Aurora, Polaris, Meridian, Nautilus, Endeavour or Kestrel", &H9AE8FF)
    y = Para(y, "English and German work: kurs 270 und warp 3, schilde 80, rufe die polaris. Join orders with and, und or then. Number words work too: course two seven zero, kurs zweihundertsiebzig.", &HDDE6F8)
    y = Head(y, "HOW A LINE IS READ")
    y = Para(y, "The verb table reads exact orders first. Other sentences go to the AI model (needle3) when it is loaded, and a sentence it cannot use goes back to the verb table. Without the model the bridge says AI model not available: classic orders, and the verb table reads everything. Every value is checked before the ship moves (course 0 to 359, warp 0 to 9, shields 0 to 100, a hail only for a listed ship); a refusal says why in the log.", &HDDE6F8)
    y = Head(y, "VOICE")
    y = Para(y, "The MIC chip (or F2) turns the microphone on. Typed orders are the reliable way. Spoken orders work for plain orders and number words; ship names and German digit by digit numbers are often misheard. In the probe 13 of 16 spoken orders were fully right against 16 of 16 typed, measured with synthetic voices only: real voices, noise and accents were not measured.", &HDDE6F8)
    y = Para(y, "Heard text shows as SAID in the log. Two repairs apply to heard lines only: kurz is kurs and wort is warp before a number. The HINT chip (F3) cycles the language hint (auto, en, de). The CONFIRM chip (F4) is the confirm switch: on, a heard order only fills the input line and Enter runs it.", &HDDE6F8)
    y = Head(y, "KEYS")
    y = Para(y, "Enter runs the line, Up and Down recall, Esc clears. /dry shows what was understood and acts on nothing. The chips MIC, HINT, CONFIRM and ? below the picture are buttons, and F1 to F4 press them; the lines v, g, k and h do the same. The tour runs until you press a key. The AI confidence meter is for display only.", &H9AE8FF)
    k = y
    Say 40, 514, "Press any key to close.", &H9AA9D0, 14
End Sub
