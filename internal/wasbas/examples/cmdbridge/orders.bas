' orders.bas - what an order does. Four Tool Subs (Course, Speed, Shields, Hail) are the tools that the model chooses from; the verb
' table reaches the same four actions without a model. Both end in DoCourse, DoSpeed, DoShields and DoHail, and those check
' everything again before the ship moves: course 0 to 359, warp 0 to 9, shields 0 to 100, a hail only for a ship on the list. A
' refused order says why in the log and does nothing. What a model returns never becomes more than a number in range or a
' name that is looked up in the ship list. The descriptions are the ones measured in the probe (round 1 of the tool tests).
Import Words
Import Nums
Import Bridge
Import Deck
Import Hud
Public Dim actLog As String
Public Dim segShip As String
Public Dim dry As Boolean, lineDe As Boolean
Public Dim refusedN As Integer, curPart As String
Dim wk(23) As String
Dim wn As Integer

Public Function Tx(en As String, de As String) As String
    If lineDe Then Return de
    Return en
End Function

' Num writes a checked order number as plain digits.
Function Num(n As Double) As String
    Return "" & CLng(n)
End Function

Sub Done(action As String, chip As String)
    If actLog <> "" Then actLog = actLog & ","
    actLog = actLog & action
    callBad = False
    If callA = "" Then
        callA = chip
    Else
        callB = callA
        callA = chip
    End If
    If dry Then Tell "dry: would call " & chip, 5
End Sub

Sub Refuse(msg As String)
    refusedN = refusedN + 1
    callBad = True
    callA = "refused": callB = ""
    Tell msg, 3
End Sub

' InPart checks a number the model chose against the order: it must be a number that stands in the part (number words were
' turned into digits before). A model that misreads "045" as 0 or "500" as 5 is not trusted; the verb table reads the part instead.
Function InPart(n As Integer) As Boolean
    Dim i As Integer
    wn = SplitWords(curPart)
    For i = 0 To wn - 1
        If IsDigits(wk(i)) AndAlso Val(wk(i)) = n Then Return True
    Next
    Return False
End Function

' ToolWords is the set of tools (1 course, 2 speed, 4 shields, 8 hail) whose trigger words stand in the part; 0 when it has none.
Function ToolWords() As Integer
    Dim i As Integer, w As String, m As Integer
    wn = SplitWords(curPart)
    For i = 0 To wn - 1
        w = LCase(wk(i))
        If StartsAny(w, "|kurs|course|heading|bearing|richtung|steer|steuer|") Then m = m Or 1
        If StartsAny(w, "|warp|speed|geschwindigkeit|") Then m = m Or 2
        If StartsAny(w, "|schild|shield|deflektor|") Then m = m Or 4
        If StartsAny(w, "|rufe|ruf|hail|kanal|channel|kontakt|contact|funk|") Then m = m Or 8
    Next
    Return m
End Function

Function StartsAny(w As String, list As String) As Boolean
    Dim at As Integer = 2, e As Integer, tok As String
    Do While at <= Len(list)
        e = InStr(at, list, "|")
        If e = 0 Then Exit Do
        tok = Mid(list, at, e - at)
        If Left(w, Len(tok)) = tok Then Return True
        at = e + 1
    Loop
    Return False
End Function

' ToolOk is False when the part names a tool word and the model called another tool: its answer is not trusted then.
Function ToolOk(t As Integer) As Boolean
    Dim m As Integer = ToolWords()
    If m <> 0 AndAlso (m And t) = 0 Then
        Tell Tx("The AI picked another tool than your words name; the verb table reads it instead.", "Die KI wählte ein anderes Werkzeug als deine Worte nennen; die Verbtabelle liest es stattdessen."), 3
        Return False
    End If
    Return True
End Function

Sub Misread(n As Integer)
    Tell Tx("The AI chose " & n & ", which is not in your order; the verb table reads it instead.", "Die KI wählte " & n & ", das steht nicht im Befehl; die Verbtabelle liest ihn stattdessen."), 3
End Sub

' ---- the tools: one terse sentence, an "Also:" list in both languages, a range for every number, and trigger words ------------

' Set the ship course (compass heading in degrees). Also: Kurs, Richtung, heading, bearing, steer, steuern.
' heading [0 To 359]: The heading in degrees, from 0 to 359.
Public Tool Sub Course(heading As Integer) When "kurs", "course", "heading", "bearing", "richtung", "steer", "steuer"
    If Not ToolOk(1) Then Exit Sub
    If InPart(heading) Then DoCourse heading Else Misread heading
End Sub

' Set the warp speed of the ship. Also: Warp, Geschwindigkeit, speed, fliegen, fly.
' warp [0 To 9]: The warp factor, from 0 to 9.
Public Tool Sub Speed(warp As Integer) When "warp", "speed", "geschwindigkeit"
    If Not ToolOk(2) Then Exit Sub
    If InPart(warp) Then DoSpeed warp Else Misread warp
End Sub

' Set the shield power level. Also: Schilde, Schildstärke, Deflektoren, raise shields.
' percent [0 To 100]: The shield level in percent, from 0 to 100.
Public Tool Sub Shields(percent As Integer) When "schild", "shield", "deflektor"
    If Not ToolOk(4) Then Exit Sub
    If InPart(percent) Then DoShields percent Else Misread percent
End Sub

' Open a communication channel to another ship. Also: rufen, rufe, Kanal öffnen, contact, open a channel.
' ship: The name of the ship, as written.
Public Tool Sub Hail(ship As String) When "rufe", "ruf", "hail", "kanal", "channel", "kontakt", "contact", "funk"
    If ToolOk(8) Then DoHail ship
End Sub

' ---- the checked actions -----------------------------------------------------------------------------------------------------

Public Sub DoCourse(n As Double)
    If n < 0 OrElse n > 359 Then
        Refuse "Course " & Num(n) & " is out of range (0 to 359)."
        Exit Sub
    End If
    Done "course:" & Num(n), "course(heading=" & Num(n) & ")"
    If dry Then Exit Sub
    SetCourse n
    Tell Tx("Helm: coming round to ", "Ruder: wir drehen auf ") & Num(n) & " " & Bearing(n) & ".", 2
End Sub

Public Sub DoSpeed(n As Double)
    If n < 0 OrElse n > 9 Then
        Refuse "Warp " & Num(n) & " is out of range (0 to 9)."
        Exit Sub
    End If
    Done "speed:" & Num(n), "speed(warp=" & Num(n) & ")"
    If dry Then Exit Sub
    SetWarp n
    If n = 0 Then
        Tell Tx("Engines: all stop.", "Maschinen: alle Stopp."), 2
    Else
        Tell Tx("Engines: warp ", "Maschinen: Warp ") & Num(n) & ".", 2
    End If
End Sub

Public Sub DoShields(n As Double)
    If n < 0 OrElse n > 100 Then
        Refuse "Shields " & Num(n) & " are out of range (0 to 100)."
        Exit Sub
    End If
    Done "shields:" & Num(n), "shields(percent=" & Num(n) & ")"
    If dry Then Exit Sub
    SetShields n
    If n = 0 Then
        Tell Tx("Shields: down.", "Schilde: unten."), 2
    Else
        Tell Tx("Shields: ", "Schilde: ") & Num(n) & " %.", 2
    End If
End Sub

' ReplyOf is what the ship says; English or German, like the order.
Function ReplyOf(k As Integer) As String
    Select Case k
        Case 1: Return Tx("Aurora here. The lane is clear on our side, we hold station.", "Hier Aurora. Bei uns ist die Bahn frei, wir halten Position.")
        Case 2: Return Tx("Polaris, survey. We are mapping this sector and all is quiet.", "Hier Polaris, Vermessung. Wir kartieren diesen Sektor, alles ruhig.")
        Case 3: Return Tx("Meridian answering. Escort duty, the convoy is safe behind us.", "Meridian antwortet. Geleitdienst, der Konvoi ist hinter uns sicher.")
        Case 4: Return Tx("Nautilus, deep survey. We found a calm cloud and stay a while.", "Hier Nautilus. Wir haben eine ruhige Wolke gefunden und bleiben etwas.")
        Case 5: Return Tx("Endeavour, heavy freight. Slow but steady, thanks for asking.", "Hier Endeavour, Schwerfracht. Langsam aber stetig, danke der Nachfrage.")
    End Select
    Return Tx("Kestrel scouting ahead. Nothing on the scope, fly safe.", "Kestrel erkundet voraus. Nichts auf dem Schirm, guten Flug.")
End Function

' ShipOfText finds a ship in a free text: the leading verb words are dropped, then the words are tried against the list, the
' last capitalised word first; 0 when nothing on the list is named.
Function ShipOfText(t As String) As Integer
    Dim i As Integer, k As Integer, c As String
    wn = SplitWords(t)
    If wn = 0 Then Return 0
    k = ShipIdx(wk(wn - 1))
    If k > 0 Then Return k
    For i = wn - 1 To 0 Step -1
        c = Left(wk(i), 1)
        If c >= "A" AndAlso c <= "Z" Then
            k = ShipIdx(wk(i))
            If k > 0 Then Return k
            Exit For
        End If
    Next
    Return 0
End Function

' DoHail checks the ship name against the list. segShip is the ship that Words found in the same part within two edits (the repair
' for a model that fills the name with a number); a name that is on no list is refused.
Public Sub DoHail(nm As String)
    Dim k As Integer
    k = 0
    If Trim(nm) <> "" Then k = ShipOfText(Trim(nm))
    If k = 0 AndAlso segShip <> "" Then k = ShipIdx(segShip)
    If k = 0 Then
        Refuse "No ship of that name: " & Left(Trim(nm), 22)
        Exit Sub
    End If
    Done "hail:" & LCase(ShipName(k)), "hail(ship=" & ShipName(k) & ")"
    If dry Then Exit Sub
    StartHail k
    commDe = lineDe
    commText = ReplyOf(k)
    Tell Tx("Comms: opening a channel to the ", "Funk: Kanal zur ") & ShipName(k) & Tx(".", " wird geöffnet."), 2
    Tell ShipName(k) & ": " & commText, 2
End Sub

' ---- the verb table ------------------------------------------------------------------------------------------------------------

Function SplitWords(t As String) As Integer
    Dim rest As String = Trim(t), e As Integer, n As Integer
    Do While rest <> "" AndAlso n < 24
        e = InStr(1, rest, " ")
        If e = 0 Then
            wk(n) = rest: n = n + 1
            rest = ""
        Else
            wk(n) = Left(rest, e - 1): n = n + 1
            rest = LTrim(Mid(rest, e + 1))
        End If
    Loop
    Return n
End Function

' VerbOf names the order of a word: 1 course, 2 warp, 3 shields, 4 hail, 0 none. Loose also takes the words of the Also lists.
Function VerbOf(w As String, loose As Boolean) As Integer
    Dim p As String = "|" & w & "|"
    If InStr(1, "|course|kurs|heading|", p) > 0 Then Return 1
    If InStr(1, "|warp|speed|", p) > 0 Then Return 2
    If InStr(1, "|shields|shield|schilde|schild|", p) > 0 Then Return 3
    If InStr(1, "|hail|rufe|ruf|call|", p) > 0 Then Return 4
    If loose Then
        If InStr(1, "|bearing|richtung|steer|steuer|steuern|", p) > 0 Then Return 1
        If InStr(1, "|geschwindigkeit|", p) > 0 Then Return 2
        If InStr(1, "|deflektor|deflektoren|schildstärke|", p) > 0 Then Return 3
        If InStr(1, "|kanal|channel|kontakt|contact|funk|rufen|", p) > 0 Then Return 4
    End If
    Return 0
End Function

' Classic reads one part with the verb table. Strict wants the verb first and nothing but filler words and one number after it
' (course 270, warp 5, schilde 80 prozent, hail the nautilus); loose finds a verb word and a number anywhere ("bring uns auf
' warp 7"). It returns True when the part was an order, also when the order was refused or lacked its number.
Public Function Classic(part As String, ship As String, strict As Boolean) As Boolean
    Dim v As Integer, i As Integer, n As Double, got As Boolean, other As Boolean, w As String
    Dim filler As String = "|to|at|on|auf|factor|level|set|setze|percent|prozent|degrees|degree|grad|up|hoch|bitte|please|now|jetzt|the|der|die|das|den|"
    wn = SplitWords(part)
    If wn = 0 Then Return False
    segShip = ship
    If strict Then
        v = VerbOf(LCase(wk(0)), False)
        If v = 0 Then Return False
        For i = 1 To wn - 1
            w = LCase(wk(i))
            If IsDigits(w) Then
                If got Then other = True
                got = True
                n = Val(w)
            ElseIf InStr(1, filler, "|" & w & "|") = 0 Then
                other = True
            End If
        Next
        If v = 4 Then other = False
        If other Then Return False
    Else
        For i = 0 To wn - 1
            If v = 0 Then v = VerbOf(LCase(wk(i)), True)
            If IsDigits(wk(i)) AndAlso Not got Then
                got = True
                n = Val(wk(i))
            End If
        Next
        If v = 0 Then Return False
    End If
    Select Case v
        Case 1
            If got Then DoCourse n Else Refuse Tx("Course needs a heading from 0 to 359.", "Der Kurs braucht eine Zahl von 0 bis 359.")
        Case 2
            If got Then DoSpeed n Else Refuse Tx("Warp needs a factor from 0 to 9.", "Warp braucht eine Zahl von 0 bis 9.")
        Case 3
            If got Then DoShields n Else Refuse Tx("Shields need a level from 0 to 100.", "Die Schilde brauchen eine Zahl von 0 bis 100.")
        Case 4
            If ship <> "" Then DoHail ship Else DoHail wk(wn - 1)
    End Select
    Return True
End Function
