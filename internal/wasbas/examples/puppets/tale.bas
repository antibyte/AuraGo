' tale.bas - the tale in five languages, the four parrot words per language, and the word and syllable arithmetic that
' times the subtitles and the silent mouth: a line is cut into words, each word into vowel groups (syllables), and Plan
' lays the words on the clock of the language's voice (seconds per counted syllable, fitted to the real voice) with
' pauses at the commas and stops. RATES: de 0.097, en 0.102, fr 0.063, es 0.080, pt 0.088 (the French count includes
' its silent e, hence the small rate).
Public Const NLANG = 5
Public Const NLINE = 6
Public Const LEAD = 0.4
Public Const PAUSE = 0.343
Public Dim nW As Integer
Public Dim wLen(47), wSyl(47) As Integer
Public Dim wT0(47), wT1(47), bT(15), planDur As Double
Public Dim nB, bW(15) As Integer
Dim codes() As String = {"de", "en", "fr", "es", "pt"}
Dim RATES() As Double = {0.097, 0.102, 0.063, 0.08, 0.088}
Dim names() As String = {"Deutsch", "English", "Français", "Español", "Português"}
Dim chips() As String = {"DE", "EN", "FR", "ES", "PT"}
Dim lines(29) As String
Dim words(19) As String

' InitTale fills the tale and the parrot words (lines 1 to 6 per language, in the order de en fr es pt).
Public Sub InitTale()
    lines(0) = "Ahoi! Ich bin Kapitän Salzpfeife, und das ist mein Papagei Pfeffer."
    lines(1) = "In einer stürmischen Nacht segelten wir über den Rand aller Karten hinaus."
    lines(2) = "Die Wellen wurden höher als der Mast, und die Laterne erlosch."
    lines(3) = "Da entdeckte Pfeffer ein Licht: eine winzige Insel, geformt wie eine Teekanne."
    lines(4) = "Wir warfen den Anker und fanden den Schatz: eine Truhe voll heißem Kakao."
    lines(5) = "Und deshalb segeln wir bis heute niemals ohne Marshmallows."
    lines(6) = "Ahoy! I am Captain Brinewhistle, and this is my parrot, Pepper."
    lines(7) = "One stormy night we sailed past the edge of every map."
    lines(8) = "The waves grew taller than the mast, and the lantern went out."
    lines(9) = "Then Pepper spotted a light: a tiny island, shaped like a teapot."
    lines(10) = "We dropped anchor, and found the treasure: a chest full of hot cocoa."
    lines(11) = "And that is why, to this day, we never sail without marshmallows."
    lines(12) = "Ohé ! Je suis le capitaine Siffle-Sel, et voici mon perroquet, Poivre."
    lines(13) = "Par une nuit de tempête, nous avons navigué au-delà du bord de toutes les cartes."
    lines(14) = "Les vagues sont devenues plus hautes que le mât, et la lanterne s'est éteinte."
    lines(15) = "Alors Poivre a aperçu une lumière : une île minuscule, en forme de théière."
    lines(16) = "Nous avons jeté l'ancre et trouvé le trésor : un coffre rempli de chocolat chaud."
    lines(17) = "Et voilà pourquoi, encore aujourd'hui, nous ne partons jamais sans guimauves."
    lines(18) = "¡Ahoy! Soy el capitán Silbasal, y este es mi loro, Pimienta."
    lines(19) = "Una noche de tormenta navegamos más allá del borde de todos los mapas."
    lines(20) = "Las olas crecieron más altas que el mástil, y el farol se apagó."
    lines(21) = "Entonces Pimienta vio una luz: una isla diminuta, con forma de tetera."
    lines(22) = "Echamos el ancla y encontramos el tesoro: un cofre lleno de chocolate caliente."
    lines(23) = "Y por eso, hasta el día de hoy, nunca zarpamos sin malvaviscos."
    lines(24) = "Olá, marujos! Eu sou o capitão Assobio-de-Sal, e este é o meu papagaio, Pimenta."
    lines(25) = "Numa noite de tempestade, navegámos para além da borda de todos os mapas."
    lines(26) = "As ondas ficaram mais altas do que o mastro, e a lanterna apagou-se."
    lines(27) = "Então o Pimenta avistou uma luz: uma ilha minúscula, em forma de bule."
    lines(28) = "Lançámos a âncora e encontrámos o tesouro: uma arca cheia de chocolate quente."
    lines(29) = "E é por isso que, até hoje, nunca navegamos sem marshmallows."
    words(0) = "Ahoi!": words(1) = "Sturm!": words(2) = "Teekanne!": words(3) = "Marshmallows!"
    words(4) = "Ahoy!": words(5) = "Storm!": words(6) = "Teapot!": words(7) = "Marshmallows!"
    words(8) = "Ohé !": words(9) = "Tempête !": words(10) = "Théière !": words(11) = "Guimauves !"
    words(12) = "¡Ahoy!": words(13) = "¡Tormenta!": words(14) = "¡Tetera!": words(15) = "¡Malvaviscos!"
    words(16) = "Olá!": words(17) = "Tempestade!": words(18) = "Bule!": words(19) = "Marshmallows!"
End Sub

Public Function LangCode(l As Integer) As String
    Return codes(l)
End Function

Public Function LangName(l As Integer) As String
    Return names(l)
End Function

Public Function LangChip(l As Integer) As String
    Return chips(l)
End Function

' LineText is line i (1 to 6) of the tale in language l.
Public Function LineText(l As Integer, i As Integer) As String
    Return lines(l * 6 + i - 1)
End Function

' ParrotWord is the word k (0 to 3) the parrot repeats after lines 1, 3, 4 and 6.
Public Function ParrotWord(l As Integer, k As Integer) As String
    Return words(l * 4 + k)
End Function

' IsVowel is True for the vowels of the five languages, accented ones included.
Function IsVowel(c As String) As Boolean
    Return InStr("aeiouyAEIOUYáàâäãéèêëíìîïóòôöõúùûüœÁÀÂÄÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜ", c) > 0
End Function

' Syllables counts the groups of vowels in a word.
Public Function Syllables(w As String) As Integer
    Dim i, n As Integer
    Dim prev As Boolean
    For i = 1 To Len(w)
        If IsVowel(Mid(w, i, 1)) Then
            If Not prev Then n += 1
            prev = True
        Else
            prev = False
        End If
    Next
    Return n
End Function

' Plan cuts the line s of language l into words and lays them on the clock of that language's voice: the voice starts
' 0.4 s into the line, a word lasts its syllables times the rate of the language (measured with the real voice, see
' RATES) plus a gap, and every comma, colon or stop inside the line adds a pause of 0.34 s. wLen is the length of the
' text up to the end of each word, wSyl its syllables, wT0 and wT1 its start and end; planDur is the whole line,
' bT and bW tell for each of the nB inner pauses when it starts and how many words come before it.
Public Sub Plan(s As String, l As Integer)
    Dim i, a As Integer
    Dim t, d As Double
    Dim c, last As String
    nW = 0
    nB = 0
    t = LEAD
    a = 1
    For i = 1 To Len(s) + 1
        If i > Len(s) Then c = " " Else c = Mid(s, i, 1)
        If c = " " Then
            If i > a AndAlso nW < 47 Then
                wLen(nW) = i - 1
                wSyl(nW) = Syllables(Mid(s, a, i - a))
                d = wSyl(nW) * RATES(l) + 0.04
                wT0(nW) = t
                wT1(nW) = t + d
                t = t + d + 0.031
                nW += 1
                last = Mid(s, i - 1, 1)
                If i <= Len(s) AndAlso nB < 15 AndAlso (last = "," OrElse last = ":" OrElse last = ";" OrElse last = "." OrElse last = "!" OrElse last = "?") Then
                    bT(nB) = wT1(nW - 1)
                    bW(nB) = nW
                    nB += 1
                    t += PAUSE
                End If
            End If
            a = i + 1
        End If
    Next
    planDur = t + 0.7
End Sub

' TotalSyllables is the sum over the six lines of language l, and TotalWords the words, for the golden's TALE line.
Public Function TotalSyllables(l As Integer) As Integer
    Dim i, n As Integer
    For i = 1 To NLINE
        Plan LineText(l, i), l
        Dim k As Integer
        For k = 0 To nW - 1
            n += wSyl(k)
        Next
    Next
    Return n
End Function

Public Function TotalWords(l As Integer) As Integer
    Dim i, n As Integer
    For i = 1 To NLINE
        Plan LineText(l, i), l
        n += nW
    Next
    Return n
End Function
