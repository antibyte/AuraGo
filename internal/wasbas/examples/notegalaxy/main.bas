' main.bas - Note Galaxy. Every note becomes a vector of 3072 numbers (StartEmbed), the numbers are reduced and
' compared with six anchor texts (galaxy.bas), and the notes fly to their place around six suns (scene.bas).
' The 54 embeddings (6 anchors + 48 notes) are Jobs that run in the background: the suns are on screen at once and
' the program polls Job.Done every frame and reads every job that has finished. Each note shows up as a lit star on an
' outer ring the moment its vector arrives; after the fit the stars fly to their places. When the model is missing, the
' first Result raises error 92, the banner says so, and the notes are placed by keyword match instead: the picture and
' the keys stay the same.
' Output: BUILD <ms> when the map is placed, SEARCH <query> | <up to three hit numbers> | theme <t> for each search, and the M key.
Import Notes
Import Galaxy
Import Map
Import Words
Import Scene
Import Camera
Import Hud
Import Marks
Import Help
Import Flow
Import Keys

Screen SW, SH
SetFPS 30
Dim got As Integer, total As Integer, t0 As Integer, timed As Boolean, banner As String, asked As Boolean
Dim jobs(NTH + MAXN) As Job(Of Single())
Dim shift As Double, buildDelay As Integer, themeArg As Integer

' StartClock starts the BUILD clock once: at the first finished embedding, or at the failure.
Sub StartClock()
    If timed Then Exit Sub
    t0 = Millisecs()
    timed = True
End Sub

' StartAll starts the 54 embedding jobs: the six anchor texts first, then the notes. They run in start order.
Sub StartAll()
    Dim r As Integer
    For r = 0 To NTH - 1
        jobs(r) = StartEmbed(anchorText(r))
    Next
    For r = 0 To nNotes - 1
        jobs(NTH + r) = StartEmbed(noteText(r))
    Next
    total = NTH + nNotes
    asked = True
End Sub

' Fail switches to the keyword placement: it is the answer to error 92 (no model) and to any failed job.
Sub Fail(number As Integer)
    Dim r As Integer
    StartClock
    aiOff = True
    If number = 92 Then banner = "AI model not available: notes placed by keyword match" Else banner = "AI request failed (" & AiReason() & "): notes placed by keyword match"
    For r = got To total - 1
        jobs(r).Cancel
    Next
    stage = 1
End Sub

' Collect reads the finished jobs in order. A job that is still running ends the loop until the next frame.
Sub Collect()
    Dim v() As Single, ok As Boolean
    Do While got < total
        If Not jobs(got).Done Then Exit Do
        ok = False
        Try
            v = jobs(got).Result
            ok = StoreVec(got, v)
        Catch e As RuntimeError
            Fail e.Number
            Exit Sub
        End Try
        If Not ok Then Fail 93: Exit Sub
        StartClock
        If got >= NTH Then SpawnStar got - NTH: ShowRail
        got = got + 1
    Loop
    If got >= total Then stage = 1
End Sub

' Build fits the map to the 48 notes and sends every star to its place (or, without the model, places by keyword).
Sub Build()
    Dim i As Integer
    HideRail
    If aiOff Then
        For i = 0 To nNotes - 1
            PlaceKeyword i
        Next
        For i = 0 To nNotes - 1
            PlaceStar i, ft, i * 2
        Next
    Else
        Fit nNotes
        PlaceAll nNotes
        ' with the model all stars fly to their places within about 1.5 seconds: a short stagger, then 28 frames each
        flyNow = 28
        For i = 0 To nNotes - 1
            PlaceStar i, ft, (i * 2) \ 5
        Next
        flyNow = 48
    End If
    nReady = nNotes
    refitAt = nNotes + nNotes \ 2
    Print "BUILD " & (Millisecs() - t0)
    stage = 2
End Sub

LoadNotes
BuildWorld
StartAll
Do
    ft = ft + 1
    ReadKeys
    Mouse
    If stage = 0 Then Collect
    If stage = 1 AndAlso buildDelay >= 1 Then Build
    If stage = 1 Then buildDelay = buildDelay + 1
    If stage = 2 Then PumpPending
    If stage = 2 AndAlso hitsOn = False AndAlso sel < 0 Then shift = shift * 0.9 Else shift = shift + (3.4 - shift) * 0.1
    MoveCamera shift
    StarFrame ft, nNotes, sel, got / Max(1, total)
    Marks ft, sel, hitsOn, detTheme
    Draw3D ft
    If hitsOn Then themeArg = detTheme Else themeArg = -1
    DrawGlows ft, themeArg
    If stage = 2 AndAlso hitsOn Then DrawHitMarks ft
    If stage = 0 Then DrawArrivals ft, got - NTH
    If stage = 2 Then DrawArrivals ft, nNotes
    DrawSuns nNotes, ft, themeArg, sel, hitsOn
    DrawTitle nNotes, nReady
    DrawModel AiReady() AndAlso Not aiOff, AiProgress(), asked, banner
    If stage = 0 AndAlso got < NTH Then DrawProgress got, total, "Reading the six anchor texts ..."
    If stage = 0 AndAlso got >= NTH Then DrawProgress got, total, "Embedding notes " & (got - NTH) & "/" & nNotes
    If stage = 1 Then DrawProgress nNotes, nNotes, "Placing the notes on the map ..."
    If stage = 2 Then
        If hitsOn Then DrawHits query, detTheme, ft, sel
        If sel >= 0 Then DrawCard sel, ft
    End If
    If ft < noticeT Then DrawNotice notice
    If typing = 1 Then DrawInput "SEARCH", buf, ft
    If typing = 2 Then DrawInput "NEW NOTE", buf, ft
    If typing = 0 AndAlso stage = 2 Then DrawHint
    If helpOn Then DrawHelp Not aiOff
    Flip
Loop

' The notes: the theme the author meant (0 cooking, 1 space, 2 sport, 3 music, 4 programming, 5 travel; only the M key
' reads it), then the text. They avoid the anchors' keywords on purpose.
Data 0, "Simmer the tomato sauce slowly with garlic and fresh basil"
Data 1, "Saturn's rings are made of ice and rock, and they are thin"
Data 2, "Scored twice in the second half and we won three to one"
Data 3, "Learn the guitar solo from the second verse"
Data 4, "Refactor the login function and add unit tests"
Data 5, "Pack the passport, sunscreen and a light jacket for Lisbon"
Data 0, "Knead the dough for ten minutes, then let it rise overnight"
Data 1, "The Milky Way holds hundreds of billions of suns"
Data 2, "Ran ten kilometres this morning in under fifty minutes"
Data 3, "The choir rehearses Tuesday evening in the church hall"
Data 4, "The API returns a null pointer when the list is empty"
Data 5, "Book the train to Vienna and a room near the old town"
Data 0, "Whisk the eggs with sugar until the mixture turns pale and fluffy"
Data 1, "A black hole bends light so strongly that nothing escapes"
Data 2, "Lift weights on Monday, swim on Wednesday, rest on Friday"
Data 3, "Tune the piano before the recital on Saturday"
Data 4, "Merge the feature branch after the review is approved"
Data 5, "The ferry to the island leaves at seven in the morning"
Data 0, "Sharpen the chef's knife before dicing the onions"
Data 1, "Mars has the tallest volcano in the solar system"
Data 2, "The marathon starts at nine and my legs still feel heavy"
Data 3, "That jazz album has a wonderful saxophone melody"
Data 4, "Compile with optimisations, then profile the slow loop"
Data 5, "Rent a car in Tuscany and drive along the coast"
Data 0, "Roast the potatoes with rosemary and a pinch of sea salt"
Data 1, "The Moon landing happened in 1969 with three astronauts aboard"
Data 2, "Our team lost the tennis final in a tie-break"
Data 3, "Practise scales on the violin for twenty minutes daily"
Data 4, "Upgrade the database schema and write a migration script"
Data 5, "A visa for Japan must be requested six weeks before departure"
Data 0, "Marinate the chicken in lemon, yoghurt and smoked paprika"
Data 1, "A comet's tail always points away from the Sun"
Data 2, "Stretch your calves and hamstrings after every long ride"
Data 3, "The drummer kept losing the beat in the chorus"
Data 4, "Fix the memory leak in the parser before Friday's release"
Data 5, "The beach in Crete had warm water and almost no tourists"
Data 0, "Dinner for six: lasagne, green salad and a chocolate pudding"
Data 1, "Jupiter's great red spot is a storm bigger than Earth"
Data 2, "Basketball practice moved to Thursday evening in the gym"
Data 3, "Buy tickets for the symphony at the opera house"
Data 4, "Learn Rust ownership rules and lifetimes this week"
Data 5, "We hiked in the Alps with a map, boots and too many snacks"
Data 0, "Grandma's soup needs more pepper and a spoonful of cream"
Data 1, "The orbit of the space station takes ninety minutes"
Data 2, "She won gold in the hundred metre sprint"
Data 3, "Write lyrics for the ballad and record a rough demo"
Data 4, "Deploy the container to the server and check the logs"
Data 5, "Check in at the airport two hours before boarding"
' The six suns: name, anchor text (the pattern the probe measured best: "Notes about X: a short list of plain keywords."), and the
' word starts that the keyword fallback looks for. A keyword ending in a space must be a whole word.
Data "COOKING", "Notes about cooking: recipes, food, kitchen, baking, ingredients.", "recipe,cook,bak,kitchen,food,ingredient,dough,simmer,roast,whisk,knead,marinat,sauce,soup,dinner,lunch,breakfast,oven,flour,sugar,salt,pepper,garlic,onion,chef,knife,spoon,dish,salad,pudding,dessert,boil,fry"
Data "SPACE", "Notes about space: astronomy, planets, stars, rockets, telescopes.", "space,astro,planet,star ,stars,rocket,telescope,galax,moon,mars,jupiter,saturn,orbit,comet,eclipse,black hole,solar,cosmo,asteroid,nebula,universe,satellite,lunar,meteor,venus,milky"
Data "SPORT", "Notes about sport: football, running, training, matches, fitness.", "sport,football,soccer,run ,running,ran ,marathon,train,workout,gym,match,team,goal,score,swim,tennis,basketball,sprint,race,fitness,coach,league,cycling,ride,stretch,lift,player,medal"
Data "MUSIC", "Notes about music: songs, instruments, concerts, bands, singing.", "music,song,sing,guitar,piano,violin,drum,band,concert,choir,melody,chorus,album,lyric,jazz,orchestra,symphony,opera,saxophone,scale,tune,rehears,beat,instrument,recital"
Data "PROGRAMMING", "Notes about programming: code, software, bugs, computers.", "code,coding,software,bug,computer,program,function,api,compile,debug,server,database,script,deploy,merge,branch,refactor,rust,python,java,algorithm,login,migration,schema,container,logs,release,leak,pointer"
Data "TRAVEL", "Notes about travel: holidays, flights, hotels, trips.", "travel,trip,flight,hotel,holiday,vacation,passport,visa,airport,train ,ferry,beach,luggage,suitcase,pack,book ,tourist,hike,hiking,island,tour,rent a car,boarding,depart,journey,abroad,backpack,sunscreen"
