' main.bas - Text Adventure with AI Parser. Type English or German sentences; a verb table handles the exact
' commands, and the AI model (needle3) reads the free sentences by choosing one of three Tool Subs (parser.bas).
' Per line: split at "and"/"und", then for each part: classic verb table first; otherwise StartUnderstand with the
' tools of the current scene, and a "thinking" animation while the Job runs. A part the model leaves without a
' call goes to the classic parser too. When there is no model (error 92), the banner says so and the classic parser
' reads every sentence, so the game is complete without AI. /lens shows what was understood and does nothing.
' Each part prints one transcript line: > part | verb, ai, fallback or none | actions (with "dry" in front in lens mode).
Import Scroll
Import World
Import Words
Import Parser
Import Hud
Import Lens
Import Art
Import Hall
Import Tavern

Screen 640, 480
SetFPS 30
Dim inp As String, ft As Integer, np As Integer, pi As Integer
Dim job As Job(Of Understanding)
Dim u As Understanding
Dim asked As Boolean, thinking As Boolean, thinkF As Integer, helpOn As Boolean, stopped As Boolean
Dim hist(7) As String, histN As Integer, histPos As Integer

' Compact shortens a tool call's readable arguments for a chip: item="coin", person="innkeeper" -> item=coin,person=innkeeper.
Function Compact(args As String) As String
    Dim s As String = Replace(args, " = ", "=")
    If InStr(1, s, ", ") > 0 Then s = Replace(Replace(s, ", ", ","), Chr(34), "")
    Return s
End Function

' Finish prints the transcript line of a part and tells the lens how it was read.
Sub Finish(p As String, src As Integer, handled As Boolean)
    Dim a As String = actLog, name As String = "verb", firstA As String = a, more As Integer, at As Integer
    If a = "" Then
        a = "none": name = "none"
    ElseIf src = 2 Then
        name = "ai"
    ElseIf src = 3 Then
        name = "fallback"
    End If
    If Not handled AndAlso actLog = "" Then Say Tx("I do not understand.", "Das verstehe ich nicht."), 0
    at = InStr(1, a, ",")
    If at > 0 Then firstA = Left(a, at - 1): more = 1
    If src = 1 Then LensChip firstA, more
    If src = 1 Then LensDone 1, "" Else LensDone src, actLog
    If lensOnly AndAlso actLog <> "" Then Say "lens: " & Replace(actLog, ",", ", "), 2
    If lensOnly Then Print "dry > " & p & " | " & name & " | " & a Else Print "> " & p & " | " & name & " | " & a
End Sub

' StartPart reads one part: the exact verb table first, then the model (or the loose table without one).
Sub StartPart(p As String)
    actLog = "": unres = False
    LensBegin p
    If Classic(p, True) Then Finish p, 1, True: Exit Sub
    If aiOff Then
        Dim h As Boolean = Classic(p, False)
        Finish p, 1, h
        Exit Sub
    End If
    ' The tool set of the scene: three distinct tools are right far more often than many.
    If scene = 1 Then job = StartUnderstand(p, Go, Take, Look) Else job = StartUnderstand(p, Talk, Give, Go)
    thinking = True
    asked = True
    thinkF = 0
    stopped = False
End Sub

' FinishAi reads the answer. Reading Result runs the Tool Subs of the calls the model made and the checks passed.
Sub FinishAi(p As String)
    Dim ok As Boolean, src As Integer = 2, handled As Boolean
    Try
        u = job.Result
        ok = True
    Catch e As RuntimeError
        If e.Number = 92 Then
            If Not aiOff Then Say "AI model not available: classic parser.", 2
            aiOff = True
        Else
            If stopped Then
                Say "The AI parser took too long and was stopped; the classic parser takes over.", 2
            ElseIf AiReason() = "" Then
                Say "The AI parser failed; the classic parser takes over.", 2
            Else
                Say "The AI parser stumbled (" & AiReason() & "); the classic parser takes over.", 2
            End If
        End If
    End Try
    If ok Then
        lRej = u.Rejected: lConf = u.Confidence
        If u.Calls.Count = 0 Then lWhy = u.Reason
        If u.Calls.Count > 0 Then LensChip LCase(u.Calls.Item(0).Name) & "(" & Compact(u.Calls.Item(0).Arguments) & ")", u.Calls.Count - 1
    End If
    handled = actLog <> ""
    If Not handled AndAlso ok AndAlso u.Calls.Count > 0 Then
        ' the model made a call and nothing happened: the scene check did not find the words, or the call was refused
        If unres Then LensDrop "not in this scene" Else LensDrop "refused before it ran"
    End If
    If Not handled Then
        unres = False
        handled = Classic(p, False)
        If ok Then src = 3 Else src = 1
    End If
    Finish p, src, handled
End Sub

' Pump moves a line along: it starts the next part, and finishes the one whose Job is done.
Sub Pump()
    Do
        If thinking Then
            thinkF = thinkF + 1
            If thinkF > 1800 Then stopped = True: job.Cancel
            If thinkF < 2 OrElse Not job.Done Then Exit Sub
            FinishAi parts(pi)
            thinking = False
            pi = pi + 1
        ElseIf pi < np Then
            StartPart parts(pi)
            If Not thinking Then pi = pi + 1
        Else
            Exit Sub
        End If
    Loop
End Sub

Sub Meta(ln As String)
    Dim c As String = LCase(Trim(ln))
    german = False
    If c = "/lens" Then
        lensOnly = Not lensOnly
        If lensOnly Then Say "Lens only: I show what the parser understood, and nothing happens.", 2 Else Say "Lens off: your commands act again.", 2
    ElseIf Left(c, 6) = "/reset" Then
        ResetWorld PlaceOf(InStr(1, c, "tavern") > 0)
        Say "The world starts again.", 2
        Describe
    ElseIf c = "/help" Then
        helpOn = True
    Else
        Say "Try /help, /lens or /reset hall|tavern.", 2
    End If
End Sub

Function PlaceOf(tavern As Boolean) As Integer
    If tavern Then Return 2
    Return 1
End Function

Sub Submit()
    Dim ln As String = Trim(inp)
    inp = ""
    If ln = "" Then Exit Sub
    histN = Min(histN + 1, 8)
    Dim i As Integer
    For i = 7 To 1 Step -1
        hist(i) = hist(i - 1)
    Next
    hist(0) = ln
    histPos = -1
    Say "> " & ln, 1
    LensClear
    If Left(ln, 1) = "/" Then Meta ln: Exit Sub
    german = IsGerman(ln)
    np = SplitLine(ln)
    pi = 0
End Sub

' ReadKeys is a one-line editor on InKey: Enter sends, Backspace and Esc edit, Up and Down recall.
Sub ReadKeys()
    Dim ch As String, c As Integer
    Do
        ch = InKey
        If ch = "" Then Exit Do
        c = Asc(ch)
        If helpOn Then helpOn = False: Exit Do
        SkipTyping
        If c = 13 Then
            Submit
            Exit Do
        ElseIf c = 8 Then
            If Len(inp) > 0 Then inp = Left(inp, Len(inp) - 1)
        ElseIf c = 27 Then
            inp = ""
        ElseIf c = 0 Then
            ch = InKey
            If ch = "H" AndAlso histPos < histN - 1 Then histPos = histPos + 1: inp = hist(histPos)
            If ch = "P" Then
                If histPos > 0 Then histPos = histPos - 1: inp = hist(histPos) Else histPos = -1: inp = ""
            End If
        ElseIf c >= 32 AndAlso Len(inp) < 120 Then
            inp = inp & ch
        End If
    Loop
End Sub

LoadThings
BakeParchment
ResetWorld 1
Say "THE WIZARD'S RING. Type what you want to do, in English or German. /help explains the rest.", 0
Describe
Do
    ft = ft + 1
    If Not thinking AndAlso pi >= np Then ReadKeys
    Pump
    If Typing() Then Reveal 4
    If fade > 0 Then fade = fade - 1
    If scene = 1 Then DrawHall ft Else DrawTavern ft
    Motes ft
    Vignette
    If fade > 0 Then
        SetAlpha fade / 10
        Rect 0, 0, 640, 288, &H000000
        SetAlpha 1
    End If
    DrawChips ft, AiReady() AndAlso Not aiOff, AiProgress(), asked
    DrawBase
    DrawLog ft, thinking
    DrawInput inp, ft, Not thinking AndAlso pi >= np
    DrawLens ft, thinking
    If helpOn Then DrawHelp
    Flip
Loop

' The things, read by LoadThings (world.bas): id, kind (1 item, 2 feature, 4 person), start place (1 hall, 2 tavern, 0 hidden), English names,
' German names (the first of each list is shown), and two descriptions.
Data "lantern", 1, 1, "rusty lantern,lantern,lamp", "Laterne,rostige Laterne,Lampe", "A rusty iron lantern. The glass is cracked, but the wick is dry and ready.", "Eine rostige Eisenlaterne. Das Glas ist gesprungen, aber der Docht ist trocken und bereit."
Data "key", 1, 1, "key,iron key,old key", "Schlüssel,Schluessel,Eisenschlüssel", "A heavy iron key with a worn bit. It smells of cold cellars.", "Ein schwerer Eisenschlüssel mit abgenutztem Bart. Er riecht nach kalten Kellern."
Data "rope", 1, 1, "rope,coil of rope", "Seil,Strick", "A coil of tarred rope, still strong.", "Eine Rolle geteertes Seil, noch immer fest."
Data "sword", 1, 1, "sword,blade", "Schwert,Klinge", "A plain soldier's sword. The edge has seen better days.", "Ein schlichtes Soldatenschwert. Die Schneide hat bessere Tage gesehen."
Data "coin", 1, 1, "coin,gold coin", "Münze,Muenze,Goldmünze,Geldstück", "A gold coin, bright as a small sun.", "Eine Goldmünze, hell wie eine kleine Sonne."
Data "mushroom", 1, 1, "mushroom,toadstool", "Pilz,Fliegenpilz", "A pale mushroom that glows faintly blue in its dark corner.", "Ein blasser Pilz, der in seinem dunklen Winkel schwach blau leuchtet."
Data "torch", 1, 1, "torch", "Fackel", "A pitch torch in an iron bracket. The flame dances and warms your face.", "Eine Pechfackel in einer Eisenhalterung. Die Flamme tanzt und wärmt dein Gesicht."
Data "map", 1, 1, "map,old map,chart", "Karte,Landkarte", "A map of the valley. Someone circled the village inn in red.", "Eine Karte des Tals. Jemand hat die Dorfschenke rot eingekreist."
Data "bread", 1, 0, "bread,loaf", "Brot,Laib", "A warm loaf of dark bread.", "Ein warmer Laib dunkles Brot."
Data "ring", 1, 0, "ring,silver ring", "Ring,Silberring", "A silver ring with a small green stone. It hums softly.", "Ein Silberring mit einem kleinen grünen Stein. Er summt leise."
Data "book", 1, 2, "book,old book,tome", "Buch,Wälzer,Waelzer", "A thick book in cracked leather. The title is a riddle.", "Ein dickes Buch in rissigem Leder. Der Titel ist ein Rätsel."
Data "painting", 2, 1, "painting,picture,portrait", "Gemälde,Gemaelde,Bild", "An oil painting of a lighthouse in a storm. The old keeper's eyes seem to follow you.", "Ein Ölgemälde: ein Leuchtturm im Sturm. Die Augen des alten Wärters scheinen dir zu folgen."
Data "chest", 2, 1, "chest,old chest,box,trunk", "Truhe,Kiste", "A black oak chest bound with iron. The lid is not locked.", "Eine schwarze Eichentruhe mit Eisenbändern. Der Deckel ist nicht verschlossen."
Data "statue", 2, 1, "statue,strange statue", "Statue,Figur", "A weathered stone figure with a raised hand. Its eyes are two dull jewels.", "Eine verwitterte Steinfigur mit erhobener Hand. Ihre Augen sind zwei matte Juwelen."
Data "well", 2, 1, "well,fountain", "Brunnen", "A round stone well in the middle of the hall. Far below, water glints.", "Ein runder Steinbrunnen mitten in der Halle. Tief unten glitzert Wasser."
Data "table", 2, 1, "table,wooden table", "Tisch", "A scarred oak table, stained with candle wax.", "Ein zerkratzter Eichentisch, voller Kerzenwachs."
Data "door", 2, 1, "door,arch,archway,gate", "Tür,Tuer,Pforte", "A heavy oak door under the arch. It leads north, to the tavern.", "Eine schwere Eichentür unter dem Bogen. Sie führt nach Norden, zur Schenke."
Data "stairs", 2, 1, "stairs,staircase,steps,ladder", "Treppe,Stufen,Leiter", "Worn stairs climb into the dark and end in rubble.", "Ausgetretene Stufen steigen ins Dunkel und enden im Schutt."
Data "fireplace", 2, 2, "fireplace,fire,hearth", "Kamin,Feuer", "A broad hearth. The fire crackles and throws gold light across the room.", "Ein breiter Kamin. Das Feuer knistert und wirft goldenes Licht durch den Raum."
Data "bar", 2, 2, "bar,counter", "Theke,Tresen", "A long oak bar, polished by a thousand elbows.", "Eine lange Eichentheke, von tausend Ellbogen blank gerieben."
Data "barrels", 2, 2, "barrel,barrels,cask", "Fass,Fässer,Faesser,Tonne", "Barrels of ale are stacked against the wall. One of them is quietly dripping.", "Bierfässer stapeln sich an der Wand. Eines tropft leise vor sich hin."
Data "innkeeper", 4, 2, "innkeeper,landlord,landlady,host", "Wirt,Wirtin,Gastwirt", "A broad innkeeper with flour on his apron and a polished tankard in his hand.", "Ein breiter Wirt mit Mehl auf der Schürze und einem blanken Krug in der Hand."
Data "woman", 4, 2, "old woman,woman,crone", "alte Frau,Frau,Alte", "An old woman knitting by the fire, her eyes sharper than her needles.", "Eine alte Frau strickt am Feuer, ihre Augen schärfer als die Nadeln."
Data "wizard", 4, 2, "wizard,mage,sorcerer", "Zauberer,Magier", "A wizard in a patched blue hat, staring into his empty cup.", "Ein Zauberer mit geflicktem blauem Hut starrt in seinen leeren Becher."
Data "merchant", 4, 2, "merchant,trader", "Händler,Haendler,Kaufmann", "A merchant with a pack as big as himself and a very hopeful smile.", "Ein Händler mit einem Bündel so groß wie er selbst und einem sehr hoffnungsvollen Lächeln."
Data "guard", 4, 2, "guard,sentry", "Wächter,Waechter,Wache", "A guard leaning on his spear by the door, pretending not to doze.", "Ein Wächter lehnt an der Tür auf seinen Speer und tut so, als döse er nicht."
Data "child", 4, 2, "child,kid,boy", "Kind,Junge", "A child under the bench, drawing in the dust with one finger.", "Ein Kind unter der Bank malt mit dem Finger in den Staub."
Data "baker", 4, 2, "baker", "Bäcker,Baecker", "A baker in a tall white cap, dusted with flour from head to toe.", "Ein Bäcker in hoher weißer Mütze, von Kopf bis Fuß mit Mehl bestäubt."
