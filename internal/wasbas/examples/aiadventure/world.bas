' world.bas - the two scenes (the hall and the tavern), their things in English and German, and the actions.
' A "thing" is an item you can take, a feature you can only look at, or a person. Every thing has a canonical
' English id (lantern, innkeeper, ...) that the transcript prints. The actions (DoGo, DoTake, ...) are the only
' code that changes the game; both parsers call them. In lens mode (lensOnly) they only note what was understood.
Import Scroll
Import Words
Public Const NT = 28
Public Const K_ITEM = 1
Public Const K_FEAT = 2
Public Const K_PERS = 4
Public Const T_COIN = 5
Public Const T_BREAD = 9
Public Const T_RING = 10
Public Dim thId(NT) As String
Public Dim thKind(NT) As Integer
Public Dim thLoc(NT) As Integer
Dim thLoc0(NT) As Integer
Public Dim thAl(NT) As String
Public Dim nmEn(NT) As String
Public Dim nmDe(NT) As String
Public Dim thGer(NT) As String
Dim thDsE(NT) As String
Dim thDsD(NT) As String
Public Dim scene As Integer = 1
Public Dim german As Boolean
Public Dim lensOnly As Boolean
Public Dim aiOff As Boolean
Public Dim actLog As String
Public Dim unres As Boolean
Public Dim fade As Integer
Public Dim dPaid As Boolean, dFed As Boolean, dMap As Boolean, won As Boolean

' Tx picks the English or the German text.
Public Function Tx(en As String, de As String) As String
    If german Then Return de
    Return en
End Function

Public Function Nm(n As Integer) As String
    Return Tx(nmEn(n), nmDe(n))
End Function

' Note records one understood action (go:north, take:lantern, ...) for the transcript.
Public Sub Note(a As String)
    If actLog <> "" Then actLog = actLog & ","
    actLog = actLog & a
End Sub

Public Function Deeds() As Integer
    Dim n As Integer
    If dPaid Then n = n + 1
    If dFed Then n = n + 1
    If dMap Then n = n + 1
    If won Then n = n + 1
    Return n
End Function

' LoadThings reads the Data lines once: id, kind, start place, English names, German names, two descriptions.
Public Sub LoadThings()
    Dim n As Integer, en As String, de As String, ef As String, t As String, s As Integer, e As Integer
    For n = 1 To NT
        Read thId(n), thKind(n), thLoc0(n), en, de, thDsE(n), thDsD(n)
        nmEn(n) = Left(en, InStr(1, en & ",", ",") - 1)
        nmDe(n) = Left(de, InStr(1, de & ",", ",") - 1)
        ef = "|" & Fold(Replace(en, ",", "|")) & "|"
        thAl(n) = ef & Fold(Replace(de, ",", "|")) & "|"
        thGer(n) = "|"
        s = 1
        Do
            e = InStr(s, de & ",", ",")
            If e = 0 Then Exit Do
            t = Fold(Mid(de, s, e - s))
            If InStr(1, ef, "|" & t & "|") = 0 Then thGer(n) = thGer(n) & t & "|"
            s = e + 1
        Loop
    Next
End Sub

Public Sub ResetWorld(sc As Integer)
    Dim n As Integer
    For n = 1 To NT
        thLoc(n) = thLoc0(n)
    Next
    scene = sc: fade = 10
    dPaid = False: dFed = False: dMap = False: won = False
End Sub

' FindThing returns the first thing of the wanted kinds (a bit mask) whose name occurs in the text, or 0.
Public Function FindThing(text As String, kinds As Integer) As Integer
    Dim p As String = Pad(text), n As Integer
    For n = 1 To NT
        If (thKind(n) And kinds) <> 0 Then
            If HasAny(p, thAl(n), 2) Then Return n
        End If
    Next
    Return 0
End Function

' GermanWord is True when the padded text has a German-only name of a thing.
Public Function GermanWord(p As String) As Boolean
    Dim n As Integer
    For n = 1 To NT
        If HasAny(p, thGer(n), 0) Then Return True
    Next
    Return False
End Function

Function Here(kinds As Integer) As String
    Dim n As Integer, r As String
    For n = 1 To NT
        If (thKind(n) And kinds) <> 0 AndAlso thLoc(n) = scene Then
            If r <> "" Then r = r & ", "
            r = r & Nm(n)
        End If
    Next
    Return r
End Function

' Describe tells about the room: its text, the items lying around and the people.
Public Sub Describe()
    If scene = 1 Then
        Say Tx("THE HALL. Torchlight crawls over cold stone. A heavy door under the arch leads north to the tavern; to the left, stairs climb into rubble.", "DIE HALLE. Fackelschein kriecht über kalten Stein. Eine schwere Tür unter dem Bogen führt nach Norden zur Schenke; links steigt eine Treppe in den Schutt."), 0
    Else
        Say Tx("THE TAVERN. Smoke, laughter and the smell of ale. The way back leads south to the hall.", "DIE SCHENKE. Rauch, Gelächter und der Geruch von Bier. Der Weg zurück führt nach Süden in die Halle."), 0
    End If
    Dim s As String = Here(K_ITEM)
    If s <> "" Then Say Tx("You see: ", "Du siehst: ") & s & ".", 0
    s = Here(K_PERS)
    If s <> "" Then Say Tx("Here: ", "Hier sind: ") & s & ".", 0
End Sub

Sub Enter(sc As Integer)
    scene = sc: fade = 10
    Describe
End Sub

Function Blocked(dir As String) As String
    If scene = 1 Then
        Select Case dir
            Case "south"
                Return Tx("The hall gate is barred from the outside.", "Das Hallentor ist von außen verriegelt.")
            Case "up"
                Return Tx("The stairs end in rubble after a few steps.", "Die Treppe endet nach wenigen Stufen im Schutt.")
            Case "down"
                Return Tx("The well shaft is far too narrow, and the rope would not reach.", "Der Brunnenschacht ist viel zu eng, und das Seil würde nicht reichen.")
            Case Else
                Return Tx("Solid wall. Nothing but cold stone.", "Massive Wand. Nichts als kalter Stein.")
        End Select
    End If
    Select Case dir
        Case "north"
            Return Tx("The kitchen door is bolted for the night.", "Die Küchentür ist für die Nacht verriegelt.")
        Case "up"
            Return Tx("The stairs to the rooms are locked.", "Die Treppe zu den Zimmern ist abgeschlossen.")
        Case "down"
            Return Tx("The cellar hatch is bolted from below.", "Die Kellerluke ist von unten verriegelt.")
        Case Else
            Return Tx("Barrels, benches and a very warm fireplace block the way.", "Fässer, Bänke und ein sehr warmer Kamin versperren den Weg.")
    End Select
End Function

Public Sub DoGo(dir As String)
    Note "go:" & dir
    If lensOnly Then Exit Sub
    If scene = 1 AndAlso dir = "north" Then
        Enter 2
    ElseIf scene = 2 AndAlso dir = "south" Then
        Enter 1
    Else
        Say Blocked(dir), 0
    End If
End Sub

Public Sub DoTake(n As Integer)
    Note "take:" & thId(n)
    If lensOnly Then Exit Sub
    If thKind(n) <> K_ITEM Then
        Say Tx("You cannot take that: ", "Das kannst du nicht nehmen: ") & Nm(n) & ".", 0
    ElseIf thLoc(n) = -1 Then
        Say Tx("You already carry the " & Nm(n) & ".", "Das trägst du schon bei dir: " & Nm(n) & "."), 0
    ElseIf thLoc(n) <> scene Then
        Say Tx("You see no " & Nm(n) & " here.", "Hier siehst du nichts dergleichen: " & Nm(n) & "."), 0
    Else
        thLoc(n) = -1
        Say Tx("Taken: ", "Genommen: ") & Nm(n) & ".", 0
        If thId(n) = "torch" Then Say Tx("The hall grows darker.", "Die Halle wird dunkler."), 0
    End If
End Sub

Public Sub DoLook(n As Integer)
    If n = 0 Then
        Note "look:room"
        If Not lensOnly Then Describe
        Exit Sub
    End If
    Note "look:" & thId(n)
    If lensOnly Then Exit Sub
    If thLoc(n) <> scene AndAlso thLoc(n) <> -1 Then
        Say Tx("You see no " & Nm(n) & " here.", "Hier siehst du nichts dergleichen: " & Nm(n) & "."), 0
        Exit Sub
    End If
    Say Tx(thDsE(n), thDsD(n)), 0
    If thId(n) = "chest" AndAlso thLoc(T_RING) = 0 Then
        thLoc(T_RING) = 1
        Say Tx("Under the lid, wrapped in a rag, lies a silver ring with a green stone!", "Unter dem Deckel, in einen Lappen gewickelt, liegt ein Silberring mit grünem Stein!"), 0
    End If
End Sub

Sub Reply(person As Integer, en As String, de As String)
    Say Cap(Nm(person)) & ": " & Tx(en, de), 0
End Sub

Public Sub DoTalk(n As Integer)
    Note "talk:" & thId(n)
    If lensOnly Then Exit Sub
    If thKind(n) <> K_PERS Then
        Say Tx("The " & Nm(n) & " does not answer.", "Keine Antwort von: " & Nm(n) & "."), 0
    ElseIf thLoc(n) <> scene Then
        Say Tx("Nobody like that is here: " & Nm(n) & ".", "So jemand ist nicht hier: " & Nm(n) & "."), 0
    Else
        Select Case thId(n)
            Case "innkeeper"
                Reply n, """Welcome, traveller! A coin buys bread, and bread buys goodwill.""", """Willkommen, Reisender! Eine Münze kauft Brot, und Brot kauft Wohlwollen."""
            Case "woman"
                Reply n, """The wizard lost his ring, poor soul. He mutters about it all night.""", """Der Zauberer hat seinen Ring verloren, der Ärmste. Die ganze Nacht murmelt er davon."""
            Case "wizard"
                Reply n, """My ring! Silver, one green stone. I lost it somewhere in the old hall.""", """Mein Ring! Silber, ein grüner Stein. Irgendwo in der alten Halle habe ich ihn verloren."""
            Case "merchant"
                Reply n, """Maps, maps! I would pay well for an old map of the valley.""", """Karten, Karten! Für eine alte Karte des Tals zahle ich gut."""
            Case "guard"
                Reply n, """Move along, stranger. No trouble here, and no, I am not on duty.""", """Weitergehen, Fremder. Hier gibt es keinen Ärger, und nein, ich habe keinen Dienst."""
            Case "child"
                If dFed Then
                    Reply n, """That bread was good! The ring is in the chest, I peeked.""", """Das Brot war lecker! Der Ring liegt in der Truhe, ich habe geguckt."""
                Else
                    Reply n, """I am hungry... Mama says the chest in the hall is not for children.""", """Ich habe Hunger... Mama sagt, die Truhe in der Halle ist nichts für Kinder."""
                End If
            Case Else
                Reply n, """Flour, flour, always flour. The bread is warm, if the innkeeper has any.""", """Mehl, immer nur Mehl. Das Brot ist warm, wenn der Wirt welches hat."""
        End Select
    End If
End Sub

Public Sub DoGive(it As Integer, pr As Integer)
    Note "give:" & thId(it) & ">" & thId(pr)
    If lensOnly Then Exit Sub
    If thKind(pr) <> K_PERS OrElse thLoc(pr) <> scene Then
        Say Tx("Nobody like that is here: " & Nm(pr) & ".", "So jemand ist nicht hier: " & Nm(pr) & "."), 0
    ElseIf thLoc(it) <> -1 Then
        Say Tx("You do not carry the " & Nm(it) & ".", "Das trägst du nicht bei dir: " & Nm(it) & "."), 0
    ElseIf thId(it) = "coin" AndAlso thId(pr) = "innkeeper" AndAlso Not dPaid Then
        thLoc(it) = 9: thLoc(T_BREAD) = -1: dPaid = True
        Say Tx("The innkeeper bites the coin, grins, and slides a loaf of bread across the bar.", "Der Wirt beißt auf die Münze, grinst und schiebt einen Laib Brot über die Theke."), 0
    ElseIf thId(it) = "bread" AndAlso thId(pr) = "child" Then
        thLoc(it) = 9: dFed = True
        Say Tx("The child tears off a piece. ""Mama says the old chest in the hall is not for kids. I looked anyway!""", "Das Kind reißt ein Stück ab. »Mama sagt, die alte Truhe in der Halle ist nichts für Kinder. Ich habe trotzdem geguckt!«"), 0
    ElseIf thId(it) = "map" AndAlso thId(pr) = "merchant" AndAlso Not dMap Then
        thLoc(it) = 9: thLoc(T_COIN) = -1: dMap = True
        Say Tx("The merchant's eyes grow wide. ""The valley map! Here, for your trouble."" He presses a gold coin into your hand.", "Dem Händler gehen die Augen über. »Die Talkarte! Hier, für die Mühe.« Er drückt dir eine Goldmünze in die Hand."), 0
    ElseIf thId(it) = "ring" AndAlso thId(pr) = "wizard" Then
        thLoc(it) = 9: won = True
        Say Tx("The wizard turns the ring in the firelight, and the green stone wakes. ""You found it! The old lighthouse will burn again."" Warm gold light fills the tavern. THE END - " & Deeds() & " of 4 deeds.", "Der Zauberer dreht den Ring im Feuerschein, und der grüne Stein erwacht. »Du hast ihn gefunden! Der alte Leuchtturm wird wieder brennen.« Warmes Goldlicht füllt die Schenke. ENDE - " & Deeds() & " von 4 Taten."), 0
    Else
        Say Cap(Nm(pr)) & Tx(" shakes the head: no use for ", " schüttelt den Kopf: keine Verwendung für ") & Nm(it) & ".", 0
    End If
End Sub

Public Sub DoInv()
    Note "inventory"
    If lensOnly Then Exit Sub
    Dim n As Integer, r As String
    For n = 1 To NT
        If thLoc(n) = -1 Then
            If r <> "" Then r = r & ", "
            r = r & Nm(n)
        End If
    Next
    If r = "" Then
        Say Tx("Your hands are empty.", "Deine Hände sind leer."), 0
    Else
        Say Tx("You carry: ", "Du trägst: ") & r & ".", 0
    End If
End Sub
