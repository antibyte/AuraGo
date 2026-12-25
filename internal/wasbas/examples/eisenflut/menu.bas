' EISENFLUT - menu.bas: loading, title, campaign map, pause, help, and the dispatch of all screens.
' MenuWorld tells main whether the 3D world lives (1), stands still (2) or is not shown (0).
Import state
Import maths
Import texts
Import ui
Import save
Import field
Import flow
Import screens
Import terrain
Import scene
Import sfx
Import music
Import hud
Import engine
Import mission
Public Dim appQuit As Boolean
Dim relief As Integer

' MenuStart paints the campaign relief and begins the calculation of the title landscape.
Public Sub MenuStart()
    Dim x, y As Integer
    Dim w As Integer = If(tiny, 32, 320)
    Dim h As Integer = If(tiny, 18, 180)
    Dim k As Double = 320.0 / w : relief = CreateImage(w, h)
    For y = 0 To h - 1
        For x = 0 To w - 1
            Dim u As Double = x * k : Dim v As Double = y * k
            Dim a As Double = Ridge(u, v)
            Dim zone As Double = u / 320 + (Noise2(u / 30, v / 30, 5) - 0.5) * 0.28
            Dim base As Integer = If(zone < 0.37, RGB(92, 62, 34), If(zone < 0.67, RGB(46, 70, 92), RGB(78, 30, 24)))
            Dim lit As Double = Clamp(0.55 + (a - Ridge(u - 1.5, v - 1.5)) * 6, 0.12, 1.25)
            Dim c As Integer = MixRGB(0, base, lit)
            If CInt(Int(a * 9)) <> CInt(Int(Ridge(u + 1, v) * 9)) Then c = MixRGB(c, If(zone < 0.37, AMBER, If(zone < 0.67, CYAN, RED)), 0.3)
            If zone >= 0.67 AndAlso a < 0.36 Then c = RGB(150, 52, 14)
            SetPixel relief, x, y, c
        Next
    Next
    TerrainStart MissionSetup(0) : landReady = False : UiGo V_LOAD
End Sub

Function Ridge(u As Double, v As Double) As Double
    Return Noise2(u / 52, v / 52, 1) * 0.68 + Noise2(u / 21, v / 21, 2) * 0.26 + Noise2(u / 7, v / 7, 3) * 0.06
End Function

Public Function MenuWorld() As Integer
    If scr = V_PAUSE OrElse (scr = V_OPTIONS AndAlso optFrom = V_PAUSE) Then Return 2
    If scr = V_LOAD OrElse scr = V_MAP OrElse scr = V_BRIEF OrElse (scr = V_ENDING AndAlso Not landReady) Then Return 0
    Return 1
End Function

' MenuSim runs the scripts that move the world of the current screen, before the tank's step.
Public Sub MenuSim()
    If scr = V_BATTLE OrElse scr = V_RESULT OrElse scr = V_DEFEAT Then
        MissionStep egSeen
    ElseIf scr = V_ENDING Then
        EndingStep
    ElseIf scr = V_TITLE OrElse (scr = V_OPTIONS AndAlso optFrom = V_TITLE) Then
        TitleStep
    End If
End Sub

Sub Loading()
    Cls RGB(4, 7, 11) : UiHead 640, 260, "EISENFLUT", 72, AMBER, 1, 0.4
    UiText 640, 390, TX("Die Welt wird berechnet: ", "Computing the world: ") & CInt(Clamp(terP, 0, 1) * 100) & " %", 20, CYAN, 1
    Rect 340, 430, 600, 8, GLASS : Rect 340, 430, 600 * Clamp(terP, 0, 1), 8, AMBER
    UiText 640, 456, If(tiny, "--", Dots(terDrops)) & TX(" Regentropfen · ", " raindrops · ") & If(tiny, "--", "" & CpuCount()) & TX(" Kerne", " cores"), 16, GREY, 1
    If landReady Then
        landShown = True : SceneStart 0 : TitleStage : Print "TITLE"
    End If
End Sub

Sub Title()
    Dim t As Double = stageT - 26 * Int(stageT / 26)
    Dim show As Double = Smooth(13.5, 15.5, t) * Smooth(26, 24.5, t)
    If show > 0 Then UiHead 640, 96, "EISENFLUT", 96, AMBER, 1, 0.34, show
    If show > 0 Then UiText 640, 208, TX("Der letzte Schwebepanzer gegen die eiserne Flut", "The last hover tank against the iron flood"), 20, WHITE, 1, show
    Dim slide As Double = (1 - Smooth(0, 0.5, uiT)) * 80
    UiBegin
    Dim y As Double = 318 : Dim x As Double = 64 - slide
    If UiButton(x, y, 330, 42, TX("Kampagne", "Campaign")) Then GoMap
    If UiButton(x, y + 50, 330, 42, TX("Fortsetzen", "Continue")) Then BeginBrief svOpen
    If UiButton(x, y + 100, 330, 42, TX("Werkstatt", "Workshop")) Then BeginShop V_TITLE
    If UiButton(x, y + 150, 330, 42, TX("Optionen", "Options")) Then
        optFrom = V_TITLE : UiGo V_OPTIONS
    End If
    If UiButton(x, y + 200, 330, 42, TX("Maschinenraum", "Engine room")) Then UiGo V_HELP
    If UiButton(x, y + 250, 330, 42, TX("Mitwirkende", "Credits")) Then UiGo V_CREDITS
    If UiButton(x, y + 300, 330, 42, TX("Sprache: Deutsch", "Language: English")) Then
        lang = 1 - lang : SaveGame
    End If
    UiEnd
    UiText 1256, 690, TX("Maus, Tasten oder Gamepad · Esc beendet", "Mouse, keys or gamepad · Esc quits"), 16, WHITE, 2, 0.7
    If uiBack Then appQuit = True
End Sub

Sub MapScreen()
    Dim i, k As Integer
    Dim nx() As Double = {150, 310, 540, 700, 930, 1100}
    Dim ny() As Double = {430, 250, 330, 160, 360, 220}
    DrawImage relief, 0, 0, SW, SH
    For i = 0 To 31
        SetAlpha 0.09 : Line i * 80, 0, i * 80, SH, WHITE : Line 0, i * 80, SW, i * 80, WHITE
    Next
    SetAlpha 1
    For i = 0 To 4
        For k = 1 To 9
            Dim a As Double = k / 10 : Circle Mix(nx(i), nx(i + 1), a), Mix(ny(i), ny(i + 1), a), 3, If(i + 1 < svOpen, CYAN, GREY)
        Next
    Next
    UiPanel 24, 20, 330, 72, AMBER, 0.85 : UiHead 48, 36, TX("FELDZUG", "CAMPAIGN"), 34, AMBER, 0, 0.3
    UiPanel 900, 20, 356, 72, CYAN, 0.85 : UiText 920, 44, TX("Metall: ", "Metal: ") & Dots(svMetal), 24, CYAN : UiBegin True
    Dim sel As Integer = -1
    For i = 0 To 5
        Dim open As Boolean = i < svOpen
        If UiZone(nx(i) - 34, ny(i) - 34, 68, 68, open) Then BeginBrief i + 1
        If uiHot Then sel = i
        Dim c As Integer = If(Not open, GREY, If(svMedal(i + 1) > 0, CYAN, AMBER))
        SetAlpha 0.85 : Circle nx(i), ny(i), 29, GLASS : SetAlpha 1 : UiArc nx(i), ny(i), 30, 0, 2 * PI, c, 3, If(open, 1.0, 0.35)
        If open AndAlso svMedal(i + 1) = 0 Then UiArc nx(i), ny(i), 38 + 5 * SinR(rt * 5), 0, 2 * PI, AMBER, 2, 0.6
        If uiHot Then UiArc nx(i), ny(i), 46, rt * 2, rt * 2 + 4.6, WHITE, 2
        If svMedal(i + 1) > 0 Then
            Medal nx(i), ny(i), 22, svMedal(i + 1)
        Else
            UiText nx(i), ny(i) - 13, If(open, "" & (i + 1), "×"), 26, c, 1
        End If
        SetAlpha 0.82 : Rect nx(i) - UiW(MName(i + 1), 16) * 0.5 - 8, ny(i) + 47, UiW(MName(i + 1), 16) + 16, 22, GLASS : SetAlpha 1
        UiText nx(i), ny(i) + 50, MName(i + 1), 16, If(open, WHITE, GREY), 1
    Next
    If sel < 0 Then sel = svOpen - 1
    UiPanel 24, 540, 900, 156, CYAN, 0.9 : UiText 48, 556, (sel + 1) & " · " & MName(sel + 1), 28, AMBER
    UiText 48, 596, MPlace(sel + 1), 18, CYAN : UiText 48, 626, MTask(sel + 1), 20, WHITE
    UiText 48, 660, If(sel >= svOpen, TX("Gesperrt: erst den vorherigen Einsatz gewinnen", "Locked: win the previous mission first"), If(svBest(sel + 1) > 0, TX("Beste Punkte: ", "Best score: ") & Dots(svBest(sel + 1)), TX("Noch nicht geflogen", "Not flown yet"))), 16, GREY
    If UiButton(956, 576, 300, 46, TX("Werkstatt", "Workshop")) Then BeginShop V_MAP
    If UiButton(956, 636, 300, 46, TX("Zum Titel", "To the title")) OrElse uiBack Then TitleStage
    UiEnd
    If uiT < 0.05 AndAlso scr = V_MAP Then uiFocus = svOpen - 1
End Sub

Sub Pause()
    SetAlpha 0.55 : Rect 0, 0, SW, SH, 0 : SetAlpha 1 : UiPanel 440, 150, 400, 400, AMBER, 0.9, 20
    UiHead 640, 180, "PAUSE", 40, AMBER : UiText 640, 238, MTask(mission), If(Len(MTask(mission)) > 34, 14, 16), CYAN, 1 : UiBegin
    If UiButton(480, 276, 320, 46, TX("Weiter", "Resume")) OrElse uiBack Then UiGo V_BATTLE
    If UiButton(480, 336, 320, 46, TX("Neu starten", "Restart")) Then
        MissionBegin
        UiGo V_BATTLE
    End If
    If UiButton(480, 396, 320, 46, TX("Optionen", "Options")) Then
        optFrom = V_PAUSE : UiGo V_OPTIONS
    End If
    If UiButton(480, 456, 320, 46, TX("Einsatz verlassen", "Leave mission")) Then GoMap
    UiEnd
End Sub

Sub Help()
    Dim i As Integer
    Dim l() As String = {TX("Drück im Einsatz Tab. Dann siehst du, was dein Rechner gerade tut:", "Press Tab during a mission to see what your computer is doing:"), TX("· Millisekunden je System, live als Balken", "· milliseconds per system, live as bars"), TX("· jede Drohne und jedes Bein wird einzeln berechnet", "· every drone and every leg is computed on its own"), TX("· C schaltet zwischen einem Kern und allen Kernen", "· C switches between one core and all cores"), TX("· N verdoppelt den Schwarm. Trau dich.", "· N doubles the swarm. Go on."), TX("Alles ist in WasBas geschrieben: BASIC, das zu WebAssembly wird.", "It is all written in WasBas: BASIC that becomes WebAssembly.")}
    UiPanel 230, 140, 820, 420, CYAN, 0.9, 20 : UiHead 640, 172, TX("MASCHINENRAUM", "ENGINE ROOM"), 34, CYAN
    For i = 0 To 5
        UiText 270, 246 + i * 38, l(i), 18, If(i = 5, AMBER, WHITE)
    Next
    UiBegin
    If UiButton(500, 494, 280, 44, TX("Zurück", "Back")) OrElse uiBack Then UiGo V_TITLE
    UiEnd
End Sub

' MenuStep draws the current screen over the rendered world and handles its input.
Public Sub MenuStep()
    UiPoll
    Select Case scr
        Case V_LOAD: Loading
        Case V_TITLE: Title
        Case V_MAP: MapScreen
        Case V_BRIEF: BriefScreen
        Case V_SHOP: ShopScreen
        Case V_OPTIONS: OptionsScreen
        Case V_BATTLE
            HudStep
            EngineStep
            EngineDraw
            If msState = 1 AndAlso uiBack Then
                UiGo V_PAUSE : SfxUi X_UI
            End If
            If msState = 2 AndAlso msEnd > 3.6 Then Book
            If msState = 3 AndAlso msEnd > 2.8 Then Book
        Case V_PAUSE: Pause
        Case V_RESULT, V_DEFEAT: ResultScreen
        Case V_ENDING: EndingScreen
        Case V_CREDITS: CreditsScreen
        Case Else: Help
    End Select
End Sub
