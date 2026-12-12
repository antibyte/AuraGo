' The Lighthouse
' ----------------------------------------------------------------------------
' Shows: a world read from DATA, TYPE records with an array field, Select
' Case on verbs, UCase, LCase, Trim, InStr, Left and Mid, and word wrapping.
'
' A storm is coming in, the lighthouse is dark and its keeper is gone. Find
' a way into the tower and light the lamp before the ship hits the rocks.
' Rooms and items are records filled from the DATA lines at the end. A room
' has six exits (north, south, east, west, up, down); 0 means no way.
' Commands are a verb and a noun: TAKE OIL, OPEN DOOR, GO NORTH or just N.

Const ROOMCOUNT = 6
Const THINGCOUNT = 5
Const CARRIED = 0
Const MAXCARRY = 3
Const WRAPAT = 76
Const ITEMOIL = 1
Const ITEMMATCHES = 3
Const ITEMKEY = 5
Const DOORROOM = 5
Const LAMPROOM = 6

Type Room
    title As String
    text As String
    exits(1 To 6) As Integer
End Type

Type Thing
    tag As String
    label As String
    detail As String
    place As Integer
End Type

Dim rooms(1 To ROOMCOUNT) As Room
Dim things(1 To THINGCOUNT) As Thing
Dim here As Integer = 1
Dim turns As Integer, carrying As Integer
Dim doorOpen As Boolean, finished As Boolean
Dim narrator As Boolean

' Wrap prints text in lines of at most WRAPAT characters, broken at spaces.
Sub Wrap(text As String)
    If narrator Then
        StopSpeech
        Speak text, "en-GB", 0.94, 0.88, 0.9
    End If
    Dim rest As String = text
    Dim cut As Integer
    Do While Len(rest) > WRAPAT
        cut = WRAPAT + 1
        Do While Mid(rest, cut, 1) <> " "
            cut -= 1
        Loop
        Print Left(rest, cut - 1)
        rest = Mid(rest, cut + 1)
    Loop
    Print rest
End Sub

' DirName and DirIndex translate between exit numbers and direction words.
Function DirName(d As Integer) As String
    Return RTrim(Mid("north south east  west  up    down  ", 6 * d - 5, 6))
End Function

Function DirIndex(word As String) As Integer
    Dim d As Integer
    For d = 1 To 6
        If word = UCase(DirName(d)) OrElse word = UCase(Left(DirName(d), 1)) Then Return d
    Next
    Return 0
End Function

' FindThing returns the item whose tag is word, or 0.
Function FindThing(word As String) As Integer
    Dim t As Integer
    For t = 1 To THINGCOUNT
        If things(t).tag = word Then Return t
    Next
    Return 0
End Function

' Has reports whether the player carries item t.
Function Has(t As Integer) As Boolean
    Return t > 0 AndAlso things(t).place = CARRIED
End Function

' Describe shows the room, the items in it and its exits.
Sub Describe()
    Dim t As Integer, d As Integer
    Dim ways As String = ""
    Print
    Color 14
    Print rooms(here).title
    Color 7
    If here = 1 Then SynthNote 1, 46, 1350, 0.21, -0.5
    If here = 4 Then SynthNote 2, 72, 170, 0.28, 0.7
    Wrap rooms(here).text
    If here = DOORROOM AndAlso doorOpen Then Print "The iron door stands open."
    If here = DOORROOM AndAlso (Not doorOpen) Then Print "The iron door is shut and locked."
    Color 11
    For t = 1 To THINGCOUNT
        If things(t).place = here Then Print "You see "; things(t).label; "."
    Next
    For d = 1 To 6
        If rooms(here).exits(d) > 0 Then ways &= " " & DirName(d)
    Next
    Color 8
    Print "Exits:"; ways
    Color 7
End Sub

' Walk follows exit d; the locked iron door blocks the way up.
Sub Walk(d As Integer)
    If rooms(here).exits(d) = 0 Then
        Print "You can't go that way."
    ElseIf here = DOORROOM AndAlso d = 5 AndAlso (Not doorOpen) Then
        Print "The iron door is locked."
    Else
        here = rooms(here).exits(d)
        Describe
    End If
End Sub

' TakeThing picks up an item; MAXCARRY items fill both hands.
Sub TakeThing(word As String)
    Dim t As Integer = FindThing(word)
    If word = "" Then
        Print "Take what?"
    ElseIf Has(t) Then
        Print "You already have it."
    ElseIf t = 0 OrElse things(t).place <> here Then
        Print "There is no "; LCase(word); " here."
    ElseIf carrying >= MAXCARRY Then
        Print "Your hands are full. Drop something first."
    Else
        things(t).place = CARRIED
        carrying += 1
        SynthNote 2, 72 + t, 100, 0.38, -0.25
        SynthNote 2, 79 + t, 120, 0.23, 0.25, 82
        Print "Taken: "; things(t).label; "."
    End If
End Sub

Sub DropThing(word As String)
    Dim t As Integer = FindThing(word)
    If Has(t) Then
        things(t).place = here
        carrying -= 1
        SynthNote 2, 52 + t, 165, 0.38
        Print "Dropped: "; things(t).label; "."
    Else
        Print "You don't have that."
    End If
End Sub

Sub Inventory()
    Dim t As Integer
    If carrying = 0 Then Print "You carry nothing."
    For t = 1 To THINGCOUNT
        If Has(t) Then Print "You carry "; things(t).label; "."
    Next
End Sub

' OpenDoor unlocks the iron door when the player has the key.
Sub OpenDoor()
    If here <> DOORROOM Then
        Print "There is nothing here to open."
    ElseIf doorOpen Then
        Print "The door is already open."
    ElseIf Not Has(ITEMKEY) Then
        Print "The door is locked. You need a key."
    Else
        doorOpen = True
        SynthNote 2, 88, 70, 0.45
        SynthNote 3, 37, 540, 0.23, -0.4, 95
        SynthNote 3, 34, 300, 0.2, 0.4, 650
        Print "The brass key turns with a screech, and the iron door swings open."
    End If
End Sub

' Examine (or READ) shows the description of an item that is at hand.
Sub Examine(word As String)
    Dim t As Integer = FindThing(word)
    If word = "DOOR" AndAlso here = DOORROOM Then
        Print "A heavy iron door with a big brass keyhole."
    ElseIf t = 0 Then
        Print "You see nothing special."
    ElseIf Has(t) OrElse things(t).place = here Then
        Wrap things(t).detail
    Else
        Print "There is no "; LCase(word); " here."
    End If
End Sub

' LightLamp is the goal: it needs the matches and the oil in the lamp room.
Sub LightLamp()
    If here <> LAMPROOM Then
        Print "There is nothing here to light."
    ElseIf Not Has(ITEMMATCHES) Then
        Print "You have nothing to light it with."
    ElseIf Not Has(ITEMOIL) Then
        Print "You strike a match, but the lamp is dry. It needs oil."
    Else
        Color 14
        Wrap "You pour the oil into the lamp and strike a match. The wick catches, the great lens begins to turn, and a beam of light sweeps across the water. Far out, the ship sounds its horn and turns away from the rocks."
        Color 10
        Print "*** You saved the ship in " & turns & " turns! ***"
        SynthNote 3, 41, 1420, 0.27, -0.33, 470
        SynthNote 3, 48, 1320, 0.18, 0.28, 555
        SynthNote 2, 77, 310, 0.31, 0, 1980
        Color 7
        finished = True
    End If
End Sub

Sub ShowHelp()
    Print "Walk with N, S, E, W, U, D or GO NORTH. Verbs: LOOK, TAKE, DROP,"
    Print "INVENTORY (I), EXAMINE (X), READ, OPEN, LIGHT, HELP and QUIT."
    Print "Type VOICE to toggle the storyteller. Room text is always visible."
End Sub

Dim i As Integer, dirNo As Integer, way As Integer, gap As Integer
Dim words As String, cmd As String, verb As String, noun As String

' A room is a title, six exits and a description; an item is a tag, a
' label, a description and the room where it starts.
For i = 1 To ROOMCOUNT
    Read words
    rooms(i).title = words
    For dirNo = 1 To 6
        Read way
        rooms(i).exits(dirNo) = way
    Next
    Read words
    rooms(i).text = words
Next
For i = 1 To THINGCOUNT
    Read words
    things(i).tag = words
    Read words
    things(i).label = words
    Read words
    things(i).detail = words
    Read way
    things(i).place = way
Next

Cls
Color 14
Print "THE LIGHTHOUSE"
Color 8
Print "A storm is coming in. Type HELP for commands or VOICE for narration."
Color 7
SynthPatch 1, "noise"
SynthFilter 1, "lowpass", 920, 0.65
SynthEnvelope 1, 630, 400, 0.65, 1100
SynthPatch 2, "mallet"
SynthEffect 2, "reverb", 0.45
SynthPatch 3, "brass"
SynthFilter 3, "lowpass", 810, 0.72
SynthEnvelope 3, 135, 250, 0.7, 480
SynthEffect 3, "reverb", 0.6
Describe
Do While Not finished
    Line Input "> "; cmd
    cmd = UCase(Trim(cmd))
    If cmd <> "" Then
        turns += 1
        gap = InStr(cmd, " ")
        If gap > 0 Then
            verb = Left(cmd, gap - 1)
            noun = Trim(Mid(cmd, gap + 1))
        Else
            verb = cmd
            noun = ""
        End If
        If verb = "GO" Then
            verb = noun
            noun = ""
        End If
        If DirIndex(verb) > 0 Then
            Walk DirIndex(verb)
        Else
            Select Case verb
                Case "VOICE"
                    turns -= 1
                    narrator = Not narrator
                    StopSpeech
                    If narrator Then
                        Print "Narration on when a local voice is available."
                        Describe
                    Else
                        Print "Narration off."
                    End If
                Case "LOOK", "L"
                    Describe
                Case "TAKE", "GET"
                    TakeThing noun
                Case "DROP"
                    DropThing noun
                Case "INVENTORY", "INV", "I"
                    Inventory
                Case "EXAMINE", "X", "READ"
                    Examine noun
                Case "OPEN", "UNLOCK"
                    OpenDoor
                Case "LIGHT"
                    LightLamp
                Case "HELP"
                    ShowHelp
                Case "QUIT"
                    StopSpeech
                    Print "You turn your back on the storm and go home."
                    finished = True
                Case Else
                    Print "I don't know how to "; LCase(verb); "."
            End Select
        End If
    End If
Loop

Data "Stormy Beach", 2, 0, 0, 0, 0, 0, "Waves crash onto a strip of sand below the cliffs, and a narrow path climbs north. High above, the lighthouse is dark. Out at sea the lights of a ship drift closer to the rocks."
Data "Cliff Path", 0, 1, 5, 3, 0, 0, "The wind tears at your coat on the path along the cliff. The beach lies to the south, a cottage crouches to the west, and the lighthouse rises to the east."
Data "Keeper's Cottage", 0, 0, 2, 0, 0, 4, "A small room with a cold stove and an unmade bed. The keeper is nowhere to be seen. A trapdoor leads down into a cellar; the door to the path is east."
Data "Cellar", 0, 0, 0, 0, 3, 0, "A damp cellar full of ropes, nets and empty crates. A ladder leads up to the cottage."
Data "Foot of the Lighthouse", 0, 0, 0, 2, 6, 0, "The white tower rises into the rain. An iron door leads to the stairs up, and the cliff path runs back to the west."
Data "Lamp Room", 0, 0, 0, 0, 0, 5, "The great lamp sits inside its glass lens at the top of the tower. Through the windows you see the ship drifting toward the rocks. The stairs lead down."
Data "OIL", "a can of lamp oil", "A heavy can, washed up by the storm. It is full of lamp oil.", 1
Data "SHELL", "a spiral shell", "A pink spiral shell. Hold it to your ear and you hear the sea.", 1
Data "MATCHES", "a box of matches", "A tin box of matches. They are still dry.", 3
Data "LOGBOOK", "the keeper's logbook", "The last entry reads: Storm coming. Lost the oil can on the beach. Left the tower key in the cellar. Must fetch both!", 3
Data "KEY", "a brass key", "A heavy brass key. Its tag says: TOWER.", 4
