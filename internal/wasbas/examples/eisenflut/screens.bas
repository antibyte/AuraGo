' EISENFLUT - screens.bas: briefing, workshop, options, results, ending and credits.
Import state
Import maths
Import texts
Import ui
Import save
Import flow
Import terrain
Import sfx
Import tank
Import mission
Dim askReset As Boolean


Public Function Clock(t As Double) As String
    Dim s As Integer = CInt(Int(t))
    Return (s \ 60) & ":" & Right("0" & (s Mod 60), 2)
End Function

' Brief shows the radio text, the target data, the map and the calculation that runs behind it.
Public Sub BriefScreen()
    Dim i As Integer : Dim m As Integer = nextM : briefT += rdt : Cls RGB(5, 9, 14)
    For i = 0 To 32
        SetAlpha 0.07 : Line i * 40, 0, i * 40, SH, CYAN : Line 0, i * 40, SW, i * 40, CYAN
    Next
    SetAlpha 1
    Dim slide As Double = (1 - Smooth(0, 0.4, uiT)) * 60
    UiHead 48 - slide, 30, MName(m), 44, AMBER, 0, 0.3
    UiText 50 - slide, 86, TX("Einsatz ", "Mission ") & m & " · " & MPlace(m), 20, CYAN
    UiPanel 40 - slide, 122, 640, 440, CYAN, 0.86 : UiText 66 - slide, 138, "VERA", 18, AMBER
    For i = 0 To 30
        Dim a As Double = 2 + 9 * Abs(SinR(rt * 8 + i * 1.3) * SinR(rt * 2.3 + i)) * If(briefT * 45 < Len(MBrief(m)), 1.0, 0.2)
        UiGlow 130 - slide + i * 6, 147 - a, 130 - slide + i * 6, 147 + a, AMBER, 0.8
    Next
    UiWrap 66 - slide, 180, MBrief(m), 53, 20, WHITE, CInt(Int(briefT * 45)) : UiPanel 704 + slide, 30, 536, 532, AMBER, 0.86
    UiText 724 + slide, 44, TX("ZIELDATEN", "TARGET DATA"), 18, AMBER : UiText 724 + slide, 70, MTask(m), 20, WHITE
    Dim mx As Double = 778 + slide : Rect mx - 2, 102, 388, 388, CYAN, False : Rect mx, 104, 384, 384, RGB(12, 24, 32)
    If landReady Then
        DrawImage mapImg, mx, 104, 384, 384
    Else
        UiText mx + 192, 286, TX("Vermessung läuft ...", "Surveying ..."), 20, CYAN, 1, 0.6 + 0.4 * SinR(rt * 6)
    End If
    For i = 0 To 7
        Line mx + i * 48, 104, mx + i * 48, 112, CYAN : Line mx, 104 + i * 48, mx + 8, 104 + i * 48, CYAN
    Next
    For i = 0 To flN - 1
        Dim px As Double = mx + (flX(i) + WORLD) * 0.4
        Dim py As Double = 104 + (flZ(i) + WORLD) * 0.4
        If i = flN - 1 Then
            Triangle px, py - 10, px - 8, py + 8, px + 8, py + 8, WHITE : UiText px, py + 12, TX("DU", "YOU"), 14, WHITE, 1
        Else
            Dim c As Integer = If(m = 2 OrElse m = 4, CYAN, RED)
            UiArc px, py, 11 + 2 * SinR(rt * 4 + i), 0, 2 * PI, c, 2 : Rect px - 3, py - 3, 6, 6, c
        End If
    Next
    If m = 6 Then UiArc mx + 192, 104 + (WORLD - 300) * 0.4, 20 + 3 * SinR(rt * 3), 0, 2 * PI, RED, 3
    If m = 2 Then UiGlow mx + 192, 130, mx + 192, 104 + 560 * 0.4 - 16, RED, 0.8, 2
    UiText mx + 192, 500, TX("Norden oben · 960 × 960 m", "North up · 960 × 960 m"), 14, GREY, 1
    Dim stage() As String = {TX("Landschaft entsteht", "Shaping the landscape"), TX("Regen formt die Täler", "Rain carves the valleys"), TX("Licht wird berechnet", "Calculating light"), TX("Modelle werden gebaut", "Building models"), TX("Gelände bereit", "Terrain ready")}
    UiText 40, 578, stage(If(landReady, 4, Min(3, Max(0, terStage)))), 20, If(landReady, CYAN, AMBER)
    Dim cores As String = If(tiny, "--", "" & CpuCount())
    UiText 680, 578, If(tiny, "--", Dots(terDrops)) & TX(" Regentropfen auf ", " raindrops on ") & cores & TX(" Kernen · ", " cores · ") & If(tiny, "--", Format(terMs / 1000, "F1")) & " s", 18, WHITE, 2
    Rect 40, 608, 640, 10, GLASS : Rect 40, 608, 640 * If(landReady, 1.0, Clamp(terP, 0, 1)), 10, If(landReady, CYAN, AMBER)
    For i = 1 To 31
        Rect 40 + i * 20, 608, 2, 10, RGB(5, 9, 14)
    Next
    UiBegin True
    If UiButton(48, 646, 240, 46, TX("Zurück", "Back")) OrElse uiBack Then GoMap
    Dim go As String = If(landReady, TX("EINSATZ STARTEN", "START MISSION"), TX("Bitte warten ...", "Please wait ..."))
    If UiButton(900, 646, 328, 46, go, landReady AndAlso uiT > 0.4) Then BeginBattle
    UiEnd
End Sub

Public Sub ShopScreen()
    Dim i, k As Integer
    Dim costs() As Integer = {60, 160, 380}
    ShopCamera
    Dim slide As Double = (1 - Smooth(0, 0.35, uiT)) * 120
    UiHead 48, 34, TX("WERKSTATT", "WORKSHOP"), 40, AMBER, 0, 0.3
    UiPlate 38, 84, 250, 34, 0.55 : UiText 50, 88, TX("Metall: ", "Metal: ") & Dots(svMetal), 24, CYAN : UiBegin
    For i = 0 To 5
        Dim y As Double = 26 + i * 104 : Dim x As Double = 660 + slide
        Dim maxed As Boolean = up(i) >= 3
        Dim cost As Integer = If(maxed, 0, costs(Min(2, up(i))))
        Dim can As Boolean = Not maxed AndAlso svMetal >= cost
        If UiZone(x, y, 590, 94, can) Then
            svMetal -= cost : up(i) += 1 : SaveGame : TankPlace plX, plZ, plYaw
            plControl = False : SfxUi X_PICKUP
        End If
        UiPanel x, y, 590, 94, If(uiHot, AMBER, CYAN), If(uiHot, 0.92, 0.74), 10
        UiText x + 20, y + 12, UpName(i), 22, If(uiHot, AMBER, WHITE)
        For k = 0 To 2
            Rect x + 300 + k * 30, y + 14, 22, 16, If(k < up(i), AMBER, GREY), k < up(i)
        Next
        UiText x + 20, y + 44, If(up(i) = 0, TX("Serienstand", "Standard issue"), TX("Jetzt: ", "Now: ") & UpEffect(i, up(i))), 16, GREY
        UiText x + 20, y + 66, If(maxed, TX("Voll ausgebaut", "Fully upgraded"), TX("Nächste Stufe: ", "Next level: ") & UpEffect(i, up(i) + 1)), 16, CYAN
        UiText x + 566, y + 14, If(maxed, "MAX", Dots(cost)), 22, If(can, AMBER, If(maxed, CYAN, GREY)), 2
    Next
    If UiButton(48, 650, 240, 46, TX("Zurück", "Back")) OrElse uiBack Then
        If shopFrom = V_TITLE Then
            TitleStage
        Else
            UiGo shopFrom
        End If
    End If
    UiEnd
End Sub

Public Sub OptionsScreen()
    Dim d As Integer
    Dim hardName() As String = {TX("Leicht", "Easy"), TX("Normal", "Normal"), TX("Schwer", "Hard")}
    Dim qName() As String = {TX("Niedrig", "Low"), TX("Mittel", "Medium"), TX("Hoch", "High"), "Ultra"}
    SetAlpha 0.45 : Rect 0, 0, SW, SH, 0 : SetAlpha 1 : UiHead 640, 34, TX("OPTIONEN", "OPTIONS"), 38, AMBER
    If askReset Then
        UiPanel 340, 250, 600, 220, RED, 0.95
        UiText 640, 280, TX("Fortschritt wirklich löschen?", "Really erase all progress?"), 24, WHITE, 1
        UiText 640, 318, TX("Medaillen, Metall und Ausbau sind dann weg.", "Medals, metal and upgrades will be gone."), 16, GREY, 1
        UiBegin True
        If UiButton(380, 390, 240, 46, TX("Behalten", "Keep")) OrElse uiBack Then askReset = False
        If UiButton(660, 390, 240, 46, TX("Löschen", "Erase")) Then
            SaveReset
            askReset = False
        End If
        UiEnd
        Exit Sub
    End If
    UiBegin
    Dim x As Double = 300 : d = UiChoice(x, 100, 680, TX("Sprache", "Language"), TX("Deutsch", "English"))
    If d <> 0 Then lang = 1 - lang
    hard = (hard + UiChoice(x, 148, 680, TX("Schwierigkeit", "Difficulty"), hardName(hard)) + 3) Mod 3
    d = UiChoice(x, 196, 680, TX("Grafikqualität", "Graphics quality"), qName(quality))
    If d <> 0 Then
        quality = (quality + d + 4) Mod 4 : SceneQuality
    End If
    vMusic = Clamp(vMusic + 0.1 * UiChoice(x, 244, 680, TX("Musik", "Music"), CInt(vMusic * 100) & " %"), 0, 1)
    d = UiChoice(x, 292, 680, TX("Effekte", "Effects"), CInt(vSfx * 100) & " %")
    If d <> 0 Then
        vSfx = Clamp(vSfx + 0.1 * d, 0, 1) : SfxUi X_PICKUP
    End If
    d = UiChoice(x, 340, 680, TX("Funkstimme", "Radio voice"), If(voiceOn, TX("An", "On"), TX("Aus", "Off")))
    If d <> 0 Then
        voiceOn = Not voiceOn
        If Not voiceOn Then StopSpeech
    End If
    aimSpeed = Clamp(aimSpeed + 0.1 * UiChoice(x, 388, 680, TX("Zieltempo", "Aim speed"), CInt(aimSpeed * 100) & " %"), 0.5, 2)
    If UiChoice(x, 436, 680, TX("Zielen umkehren", "Invert aim"), If(flipY, TX("An", "On"), TX("Aus", "Off"))) <> 0 Then flipY = Not flipY
    If UiButton(420, 500, 440, 44, TX("Fortschritt löschen", "Erase progress")) Then
        askReset = True : UiGo V_OPTIONS
    End If
    If UiButton(420, 560, 440, 44, TX("Zurück", "Back")) OrElse uiBack Then
        SaveGame
        If optFrom = V_TITLE Then
            UiGo V_TITLE
        Else
            UiGo optFrom
        End If
    End If
    UiEnd
    UiText 640, 640, TX("Pfeile oder Steuerkreuz wählen · Links/Rechts ändert · Enter bestätigt", "Arrows or d-pad select · left/right changes · Enter confirms"), 16, GREY, 1
End Sub

' Medal draws a hexagonal medal of rank 1 bronze, 2 silver, 3 gold.
Public Sub Medal(x As Double, y As Double, r As Double, rank As Integer)
    Dim cols() As Integer = {GREY, RGB(214, 136, 82), RGB(200, 214, 230), RGB(255, 205, 70)}
    Dim i As Integer
    For i = 0 To 5
        Dim a As Double = i * PI / 3 : Dim b As Double = a + PI / 3
        If rank > 0 Then Triangle x, y, x + SinR(a) * r, y - CosR(a) * r, x + SinR(b) * r, y - CosR(b) * r, MixRGB(cols(rank), 0, 0.25 + 0.3 * (i Mod 2))
        UiGlow x + SinR(a) * r, y - CosR(a) * r, x + SinR(b) * r, y - CosR(b) * r, cols(rank)
    Next
    For i = 1 To rank
        Circle x + (i - (rank + 1) * 0.5) * r * 0.42, y, r * 0.14, WHITE
    Next
End Sub

Sub Stat(y As Double, label As String, value As String, delay As Double)
    Dim a As Double = Smooth(delay, delay + 0.3, uiT)
    UiText 390 - (1 - a) * 30, y, label, 20, GREY, 0, a : UiText 890, y, value, 20, WHITE, 2, a : SetAlpha 0.18 * a
    Line 390, y + 26, 890, y + 26, CYAN : SetAlpha 1
End Sub

' ResultScreen serves victory and defeat.
Public Sub ResultScreen()
    Dim won As Boolean = msState = 2
    Dim c As Integer = If(won, AMBER, RED)
    UiPanel 340, 40, 600, 640, c, 0.86, 22
    UiHead 640, 64, If(won, TX("SIEG", "VICTORY"), TX("HABICHT VERLOREN", "HABICHT LOST")), If(won, 58, 34), c, 1, 0.3
    UiText 640, 134, MName(mission) & " · " & If(won, TX("Auftrag erfüllt", "mission accomplished"), TX("die Daten sind gesichert", "your data is safe")), 18, CYAN, 1
    Stat 170, TX("Zeit", "Time"), Clock(msTime), 0.2 : Stat 204, TX("Drohnen zerstört", "Drones destroyed"), Dots(kDrone), 0.35
    Stat 238, TX("Läufer zerstört", "Walkers destroyed"), "" & kWalker, 0.5
    Stat 272, TX("Trefferquote", "Accuracy"), If(nShot > 0, Min(100, nHit * 100 \ nShot), 0) & " %", 0.65
    Stat 306, TX("Hülle", "Hull"), CInt(Max(0.0, plHull) * 100 / Max(1.0, plHullMax)) & " %", 0.8
    UiText 640, 350, TX("PUNKTE", "SCORE"), 16, GREY, 1 : UiHead 640, 372, Dots(CInt(score * Smooth(0.8, 2.4, uiT))), 40, WHITE
    If won Then
        Dim k As Double = Smooth(2.2, 2.6, uiT)
        If k > 0 Then
            Medal 440, 462, 40 * (2 - k), msMedal
            Dim names() As String = {"", TX("Bronze", "Bronze"), TX("Silber", "Silver"), "Gold"}
            UiText 510, 436, names(msMedal) & TX("-Medaille", " medal"), 24, WHITE
            UiText 510, 472, TX("Metall +", "Metal +") & Dots(scrap) & "  Bonus +" & msBonus, 18, AMBER
        End If
    Else
        UiWrap 640, 428, Vera(17), 46, 18, WHITE, 999, True
        UiText 640, 488, TX("Geborgenes Metall +", "Salvaged metal +") & (scrap \ 2), 18, AMBER, 1
    End If
    UiBegin
    Dim first As String = If(Not won, TX("Noch einmal", "Try again"), If(mission = 6, TX("Zum Sonnenaufgang", "To the sunrise"), TX("Weiter", "Continue")))
    If UiButton(440, 518, 400, 44, first) Then
        If Not won Then
            MissionBegin
            UiGo V_BATTLE
        ElseIf mission = 6 Then
            BeginEnding
        Else
            GoMap
        End If
    End If
    If UiButton(440, 570, 400, 44, TX("Werkstatt", "Workshop")) Then BeginShop V_MAP
    If UiButton(440, 622, 400, 44, TX("Zur Karte", "To the map")) Then GoMap
    UiEnd
End Sub

Public Sub EndingScreen()
    If Not landShown Then
        Cls 0 : UiText 640, 350, TX("Die Sonne geht auf ...", "The sun is rising ..."), 22, AMBER, 1
        Exit Sub
    End If
    Dim k As Integer = CInt(Int((stageT - 2) / 6))
    Rect 0, 0, SW, 70, 0 : Rect 0, SH - 100, SW, 100, 0
    If stageT > 2 AndAlso k <= 4 Then
        Dim t As Double = stageT - 2 - k * 6 : UiText 640, 640, "V E R A", 16, AMBER, 1, Smooth(0, 0.5, t) * Smooth(6, 5.4, t)
        UiText 640, 666, EndLine(k), 22, WHITE, 1, Smooth(0, 0.5, t) * Smooth(6, 5.4, t)
    End If
    UiText 1256, 24, TX("Enter: weiter", "Enter: continue"), 14, GREY, 2
    If stageT > 33 OrElse (stageT > 1.5 AndAlso (uiOk OrElse uiBack)) Then
        UiGo V_CREDITS
    End If
End Sub

Public Sub CreditsScreen()
    SetAlpha 0.55 : Rect 0, 0, SW, SH, 0 : SetAlpha 1 : Dim medals, total, i As Integer
    For i = 1 To 6
        medals += svMedal(i) : total += svBest(i)
    Next
    Dim l() As String = {"EISENFLUT", TX("Ein WasBas-Programm. Modelle, Texturen, Musik und Klänge entstehen im Code.", "A WasBas program. Models, textures, music and sounds are made in code."), "", TX("DEIN FELDZUG", "YOUR CAMPAIGN"), TX("Drohnen zerstört: ", "Drones destroyed: ") & Dots(svStat(0)), TX("Läufer zerstört: ", "Walkers destroyed: ") & Dots(svStat(1)), TX("Zeit im Einsatz: ", "Time in action: ") & Clock(svStat(2)), TX("Trefferquote: ", "Accuracy: ") & If(svStat(3) > 0, Min(100, svStat(4) * 100 \ svStat(3)), 0) & " %", TX("Medaillenpunkte: ", "Medal points: ") & medals & " / 18", TX("Beste Punkte zusammen: ", "Total best score: ") & Dots(total), "", "HABICHT · VERA · MUTTER", "", TX("Danke fürs Spielen.", "Thank you for playing.")}
    Dim scroll As Double = Min(uiT * 45, 420.0)
    For i = 0 To UBound(l)
        Dim y As Double = 470 - scroll + i * 40 + If(i > 0, 40, 0)
        If y < -40 OrElse y > 640 Then Continue For
        If i = 0 Then
            UiHead 640, y, l(i), 64, AMBER
        Else
            UiText 640, y, l(i), If(i = 1, 18, 22), If(i = 3 OrElse i = 11, CYAN, WHITE), 1
        End If
    Next
    UiBegin
    If UiButton(520, 650, 240, 46, TX("Zum Titel", "To the title")) OrElse uiBack Then TitleStage
    UiEnd
End Sub
