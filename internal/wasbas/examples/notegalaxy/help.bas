' help.bas - the how-it-works page: what happens to a note, the keys, and what to expect and what not to. The text
' differs with and without the model.
Import Camera
Import Hud
' DrawHelp covers the picture with the how-it-works page; it also says what to expect and what not to.
Public Sub DrawHelp(real As Boolean)
    Dim i As Integer, y As Integer = 74, t() As String
    SetAlpha 0.82
    Rect 0, 0, SW, SH, &H000000
    SetAlpha 1
    Plate 70, 30, 660, 540, &H7A8AD0
    Say 96, 46, "NOTE GALAXY", &HFFFFFF, 20
    If real Then
        t = {"Every note is turned into 3072 numbers by an AI model (needle3). The program", "centres them, keeps their 16 strongest directions and compares each note with", "six anchor texts, one per sun. The closer a note is to an anchor, the closer it", "sits to that sun. Search embeds your words the same way and flies to the top 3.", "", "ARROWS / TAB select a note       click a star, drag to turn, wheel to zoom", "/ search the notes               N add a note of your own", "M measure (prints to the output)   Space stops the slow turn   H closes this page", "", "WHAT TO EXPECT", "English works best. In a quick test about 7 of 10 English notes landed at the", "sun they were written for. German is much less reliable.", "The groups are tendencies around the suns, not clean clusters.", "A note about anything else lands at the nearest sun.", "The map shifts when it is refitted after you add many notes; the suns stay.", "Search is the stronger half. Each new note takes a moment to embed.", "", "WITHOUT THE MODEL", "Notes are placed by keyword match and search counts shared words. The", "picture is the same, but it only knows the words in its own lists."}
    Else
        t = {"There is no AI model in this run, so the notes are placed by keyword match.", "Each sun has a list of words; the program counts how many of them a note", "contains and puts the note near the sun with the most. A note with none of", "them stays near the centre. Search counts the words it shares with a note.", "", "ARROWS / TAB select a note       click a star, drag to turn, wheel to zoom", "/ search the notes               N add a note of your own", "M measure (prints to the output)   Space stops the slow turn   H closes this page", "", "WHAT TO EXPECT", "It only knows the words in its own lists. English words work best;", "a note in another language or about another subject has no match.", "The groups are tendencies around the suns, not clean clusters.", "The picture and the keys are the same as with the model.", "Each new note is placed at once, there is nothing to embed.", "A search names a theme only if it uses a word from a sun's list.", "", "WITH THE MODEL", "With the model, needle3 reads the meaning of each note, not just its", "words, and search finds notes that share no word with the query."}
    End If
    For i = 0 To 19
        If t(i) = "WHAT TO EXPECT" OrElse t(i) = "WITHOUT THE MODEL" OrElse t(i) = "WITH THE MODEL" Then
            Say 96, y, t(i), &HFFD070, 13
        ElseIf i >= 5 AndAlso i <= 7 Then
            Say 96, y, t(i), &H9AE8FF, 13
        Else
            Say 96, y, t(i), INK, 13
        End If
        y = y + 21
    Next
    Say 96, 540, "Press any key to close.", DIMINK, 12
End Sub
