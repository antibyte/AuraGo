' parser.bas - the two ways to read a sentence.
' 1. The classic parser (Classic): a verb table. Strict mode wants the verb first ("take lantern", "nimm die
'    Laterne", "n"). Loose mode finds verbs and names anywhere in the sentence; it is what plays the game when
'    there is no AI model.
' 2. The AI parser: five Tool Subs below. needle3 only chooses one of them and fills in its arguments; the program
'    then checks every noun against the scene in both languages. Each scene offers just three tools (see main.bas).
' All of them end in the same actions of world.bas.
Import World
Import Scroll
Import Words
Const V_GO = "|go|goes|going|walk*|run|head*|climb*|move|travel*|geh*|lauf*|steig*|kletter*|renn*|"
Const V_TAKE = "|take|takes|grab*|get|pick|steal|nimm*|nehm*|heb*|schnapp*|pack*|mitnehm*|einpack*|"
Const V_LOOK = "|look*|examine|inspect*|see|check|schau*|sieh*|untersuch*|betracht*|guck*|ansehen|"
Const V_TALK = "|talk*|speak*|ask*|chat*|greet*|sprich*|sprech*|rede*|frag*|unterhalt*|ansprech*|"
Const V_GIVE = "|give|gives|hand*|offer*|pass|gib*|geb*|schenk*|reich*|uberreich*|"
Const S_GO = "|go|geh|gehe|walk|lauf|laufe|"
Const S_TAKE = "|take|get|grab|nimm|nehme|"
Const S_LOOK = "|look|l|x|examine|schau|schaue|sieh|untersuche|"
Const S_TALK = "|talk|speak|sprich|sprech|sprechen|rede|"
Const S_GIVE = "|give|gib|gebe|"
Const S_INV = "|i|inv|inventory|inventar|"
Const DEMARK = "|der|die|das|den|dem|des|ein|eine|einen|einem|ich|nach|mit|dich|dir|mir|uns|bitte|wie|norden|suden|osten|westen|oben|unten|nimm*|nehm*|geh*|schau*|sieh*|sprich*|sprech*|gib*|geb*|untersuch*|betracht*|frag*|rede|schenk*|lauf*|steig*|kletter*|schnapp*|mitnehm*|uberreich*|hey|ist|zum|zur|"

' IsGerman is True when the line holds a German table word or a German-only name.
Public Function IsGerman(ln As String) As Boolean
    Dim p As String = Pad(ln)
    Return HasAny(p, DEMARK, 0) OrElse GermanWord(p)
End Function

' DirOf finds a direction word and returns north, south, east, west, up or down ("" when there is none).
' The direction table is the program's own, so "Norden", "nach oben" and "n" all work.
Public Function DirOf(p As String, letters As Boolean) As String
    If HasAny(p, "|north|norden|nord|northward|northwards|", 0) Then Return "north"
    If HasAny(p, "|south|suden|sued|sueden|sud|southward|southwards|", 0) Then Return "south"
    If HasAny(p, "|east|osten|ost|eastward|eastwards|", 0) Then Return "east"
    If HasAny(p, "|west|westen|westward|westwards|", 0) Then Return "west"
    If HasAny(p, "|up|upstairs|upward|upwards|oben|hinauf|hoch|rauf|", 0) Then Return "up"
    If HasAny(p, "|down|downstairs|downward|downwards|unten|hinunter|runter|herunter|", 0) Then Return "down"
    If letters Then
        Dim w As String = FirstWord(p)
        If w = "" OrElse Len(w) > 1 Then Return ""
        Select Case w
            Case "n"
                Return "north"
            Case "s"
                Return "south"
            Case "e", "o"
                Return "east"
            Case "w"
                Return "west"
            Case "u"
                Return "up"
            Case "d"
                Return "down"
        End Select
    End If
    Return ""
End Function

' IsAround is True for "around", "umher", "dich um" and the like.
Function IsAround(p As String) As Boolean
    Return HasAny(p, "|around|room|umher|herum|um|here|hier|raum|", 0)
End Function

' --- the actions both parsers use: resolve the words, then call the world --------------------------------

Public Sub ActGo(text As String)
    Dim d As String = DirOf(Pad(text), False)
    If d = "" Then unres = True Else DoGo d
End Sub

Public Sub ActTake(text As String)
    Dim n As Integer = FindThing(text, 7)
    If n = 0 Then unres = True Else DoTake n
End Sub

Public Sub ActLook(text As String)
    Dim n As Integer = FindThing(text, 7)
    If n > 0 Then
        DoLook n
    ElseIf Trim(text) = "" OrElse IsAround(Pad(text)) Then
        DoLook 0
    Else
        unres = True
    End If
End Sub

Public Sub ActTalk(text As String)
    Dim n As Integer = FindThing(text, K_PERS)
    If n = 0 Then unres = True Else DoTalk n
End Sub

' ActGive looks for the item and the person in both texts, in case the model swapped them.
Public Sub ActGive(itemText As String, personText As String)
    Dim both As String = itemText & " " & personText
    Dim it As Integer = FindThing(both, K_ITEM), pr As Integer = FindThing(both, K_PERS)
    If it = 0 OrElse pr = 0 Then unres = True Else DoGive it, pr
End Sub

' --- the AI parser: Tool Subs ----------------------------------------------------------------------------
' The comment lines above a Tool Sub are its description for the model: one terse sentence plus an "Also:" list
' of the words players use, in English and German. The When words are verbs that only this tool owns; a sentence
' that contains one makes the model choose this tool. Every tool has a required parameter, and the Sub checks
' the words it gets against the scene (they may be German, or a verb the model copied by mistake).

' Move in a direction. Also: walk, run, head, climb, geh, gehe, lauf, steige, klettere, gehen wir.
' direction: One of: north (Norden), south (Süden), east (Osten), west (Westen), up (oben, hinauf, nach oben), down (unten, hinunter, nach unten).
Public Tool Sub Go(direction As String) When "go", "walk", "run", "head", "climb", "geh", "lauf", "steig", "kletter"
    ActGo direction
End Sub

' Pick up an item. Also: grab, get, pick up, nimm, nehmen, hebe auf, schnapp dir, einpacken, mitnehmen.
' item: The item, as written in the text.
Public Tool Sub Take(item As String) When "take", "grab", "pick up", "nimm", "nehm", "heb", "schnapp", "pack", "mitnehm"
    ActTake item
End Sub

' Look around the room or examine a thing in the game. Also: look at, inspect, examine, schau, sieh dich um, untersuche, betrachte.
' target: The thing to examine, as written.
Public Tool Sub Look(target As String) When "look", "examine", "inspect", "schau", "sieh", "untersuch", "betracht"
    ActLook target
End Sub

' Talk to a person. Also: speak with, ask, chat, sprich, rede, frage, unterhalte dich, ansprechen.
' person: The person or role (Wirt, Händler, Zauberer, innkeeper, guard), never the verb.
Public Tool Sub Talk(person As String) When "talk", "speak", "ask", "sprich", "sprech", "rede", "frag", "unterhalt", "ansprech"
    ActTalk person
End Sub

' Give an item to a person. Also: hand, offer, gib, gebe, geben, überreiche, schenke, reiche.
' item: The object that is handed over (Münze, Schlüssel, coin, key).
' person: The person who receives it (Wirt, Wächter, innkeeper, guard).
Public Tool Sub Give(item As String, person As String) When "give", "hand", "offer", "gib", "geb", "überreich", "schenk", "reich"
    ActGive item, person
End Sub

' --- the classic parser ----------------------------------------------------------------------------------

' WordN is the n-th word (1 based) of a padded text.
Function WordN(p As String, n As Integer) As String
    Dim s As Integer = 2, e As Integer, k As Integer
    Do
        e = InStr(s, p, " ")
        If e = 0 Then Return ""
        k = k + 1
        If k = n Then Return Mid(p, s, e - s)
        s = e + 1
    Loop
End Function

' VerbOf names the verb of a padded part: 1 go, 2 take, 3 look, 4 talk, 5 give, 6 inventory, 0 none.
Function VerbOf(p As String, strict As Boolean) As Integer
    Dim w As String = FirstWord(p)
    If strict Then
        If InList(S_INV, w) Then
            If WordN(p, 2) = "" Then Return 6
            Return 0
        End If
        If DirOf(p, True) <> "" AndAlso WordN(p, 2) = "" Then Return 1
        If InList(S_GO, w) Then Return 1
        If InList(S_TAKE, w) Then Return 2
        If InList(S_LOOK, w) Then Return 3
        If InList(S_TALK, w) Then Return 4
        If InList(S_GIVE, w) Then Return 5
        Return 0
    End If
    If HasAny(p, V_GIVE, 0) Then Return 5
    If HasAny(p, V_TAKE, 0) Then Return 2
    If HasAny(p, V_TALK, 0) Then Return 4
    If HasAny(p, V_LOOK, 0) Then Return 3
    If HasAny(p, V_GO, 0) Then Return 1
    If HasAny(p, "|inventory|inventar|", 0) Then Return 6
    Return 0
End Function

' Classic reads one part with the verb table and returns True when it did something or answered. Strict mode
' accepts only a verb in first place (the exact commands); loose mode also guesses from names and directions.
Public Function Classic(text As String, strict As Boolean) As Boolean
    Dim p As String = Pad(text)
    Dim v As Integer = VerbOf(p, strict)
    Dim d As String, n As Integer, it As Integer, pr As Integer
    If strict AndAlso v = 0 Then Return False
    Select Case v
        Case 6
            DoInv
            Return True
        Case 1
            d = DirOf(p, strict)
            If d <> "" Then DoGo d: Return True
            If strict Then Say Tx("Go where?", "Wohin?"), 0: Return True
        Case 2
            n = FindThing(p, 7)
            If n > 0 Then DoTake n: Return True
            If strict Then Say Tx("Take what?", "Was denn?"), 0: Return True
        Case 3
            n = FindThing(p, 7)
            If n > 0 Then DoLook n: Return True
            If IsAround(p) OrElse WordN(p, 2) = "" Then DoLook 0: Return True
            If strict Then Say Tx("You see nothing like that.", "So etwas siehst du nicht."), 0: Return True
        Case 4
            n = FindThing(p, K_PERS)
            If n > 0 Then DoTalk n: Return True
            If strict Then Say Tx("Talk to whom?", "Mit wem?"), 0: Return True
        Case 5
            it = FindThing(p, K_ITEM)
            pr = FindThing(p, K_PERS)
            If it > 0 AndAlso pr > 0 Then DoGive it, pr: Return True
            If strict Then Say Tx("Give what to whom?", "Was gibst du wem?"), 0: Return True
    End Select
    If strict Then Return False
    n = FindThing(p, K_PERS)
    If n > 0 Then DoTalk n: Return True
    d = DirOf(p, False)
    If d <> "" Then DoGo d: Return True
    n = FindThing(p, 7)
    If n > 0 Then DoLook n: Return True
    Return False
End Function

' WordClass tells the parser lens how the table sees one word: 1 verb, 2 name of a thing, 3 direction, 0 other.
Public Function WordClass(w As String) As Integer
    Dim p As String = Pad(w)
    If FindThing(w, 7) > 0 Then Return 2
    If DirOf(p, False) <> "" Then Return 3
    If HasAny(p, V_GO & V_TAKE & V_LOOK & V_TALK & V_GIVE, 0) Then Return 1
    Return 0
End Function

' SplitLine cuts a line at "and", "und", "then" and "dann" into parts(0 .. n-1) and returns n.
Public Dim parts(7) As String
Public Function SplitLine(ln As String) As Integer
    Dim seps() As String = {" and ", " und ", " then ", " dann "}
    Dim rest As String = Trim(ln), lc As String, k As Integer, at As Integer, best As Integer, sl As Integer, n As Integer
    Do
        best = 0
        lc = " " & LCase(rest) & " "
        For k = 0 To 3
            at = InStr(1, lc, seps(k))
            If at > 0 AndAlso (best = 0 OrElse at < best) Then best = at: sl = Len(seps(k))
        Next
        If best = 0 OrElse n >= 7 Then Exit Do
        parts(n) = Trim(Left(rest, Max(best - 2, 0)))
        rest = Trim(Mid(rest, best + sl - 1))
        If parts(n) <> "" Then n = n + 1
    Loop
    parts(n) = rest
    Return n + 1
End Function
