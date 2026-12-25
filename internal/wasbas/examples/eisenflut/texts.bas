' EISENFLUT - texts.bas: every visible sentence in German and English. TX picks one by lang (state).
Import state

Public Function TX(de As String, en As String) As String
    Return If(lang = 0, de, en)
End Function

' MName is the title of mission 1-6, MPlace its landscape line.
Public Function MName(m As Integer) As String
    Dim de() As String = {"ERSTKONTAKT", "KARAWANE", "KALTES HERZ", "NORDLICHT", "SCHMIEDE", "KOLOSS"}
    Dim en() As String = {"FIRST CONTACT", "CARAVAN", "COLD HEART", "NORTHERN LIGHTS", "THE FORGE", "COLOSSUS"}
    Return TX(de(m - 1), en(m - 1))
End Function

Public Function MPlace(m As Integer) As String
    Dim de() As String = {"Wüste · Morgen", "Wüste · Abend · Sandsturm", "Eis · klarer Tag", "Eis · Polarnacht", "Vulkan · Abend", "Vulkan · Nacht · Sturm"}
    Dim en() As String = {"Desert · morning", "Desert · dusk · sandstorm", "Ice · clear day", "Ice · polar night", "Volcano · dusk", "Volcano · night · storm"}
    Return TX(de(m - 1), en(m - 1))
End Function

Public Function MTask(m As Integer) As String
    Dim de() As String = {"Zerstöre 3 Relais und den Wächter", "Stoppe die Läufer vor dem Außenposten", "Zerstöre 4 Schildgeneratoren", "Halte den Reaktor 150 Sekunden", "Zerstöre 4 Gießereien", "Bring den Koloss zu Fall"}
    Dim en() As String = {"Destroy 3 relays and the guard", "Stop the walkers before the outpost", "Destroy 4 shield generators", "Hold the reactor for 150 seconds", "Destroy 4 foundries", "Bring down the colossus"}
    Return TX(de(m - 1), en(m - 1))
End Function

Public Function MBrief(m As Integer) As String
    Select Case m
        Case 1: Return TX("Habicht, aufwachen. MUTTER ist aus dem Orbit gefallen, und seitdem baut sie ohne Pause. Die Nordfront besteht noch aus genau zwei Dingen: deinem Panzer und mir. Drei Relais in der Wüste lenken die Schwärme. Schalte sie ab. Danach wird jemand nachsehen kommen, vermutlich groß und schlecht gelaunt. Lern unterwegs deine Waffen kennen, ich erkläre sie dir. Keine Sorge: Ich habe sehr viel Geduld und eine sehr gute Panzerung im Rücken. Deine.", _
            "Habicht, wake up. MUTTER fell out of orbit and has been building without a break ever since. The northern front now consists of exactly two things: your tank and me. Three relays in the desert steer the swarms. Switch them off. After that someone will come to have a look, probably large and in a bad mood. Get to know your weapons on the way, I will explain them. Do not worry: I have plenty of patience and very good armour behind me. Yours.")
        Case 2: Return TX("Schlechte Nachrichten und Sand in gleichen Teilen. Eine Kolonne Läufer marschiert auf den Außenposten Kaya zu. Dort sitzen zweihundert Menschen, die keine Lust haben, Ersatzteile zu werden. Stoppe die Läufer, bevor sie die Mauern erreichen. Zwei dürfen durch, der Posten hält das gerade so aus. Der Sturm nimmt dir die Sicht, ihnen aber auch. Hinter der Kolonne bewegt sich etwas Größeres mit einem Stachel. Ich nenne es vorerst den Skorpion, bis mir etwas Freundlicheres einfällt.", _
            "Bad news and sand in equal parts. A column of walkers is marching on Outpost Kaya. Two hundred people live there who have no wish to become spare parts. Stop the walkers before they reach the walls. Two may get through; the outpost can just about take that. The storm steals your view, but theirs too. Behind the column something bigger is moving, with a sting. I will call it the Scorpion until I think of something friendlier.")
        Case 3: Return TX("Willkommen im Eis. MUTTER hat hier vier Schildgeneratoren vergraben, und unter dem Schild wächst etwas, das ich lieber nicht fertig sehen möchte. Zerstöre alle vier. Die Generatoren sind gut verteidigt, und nach der Hälfte schickt die Fabrik ihre Wächter. Deine Rakete mag Wächter sehr, sie zeigt es ihnen gern. Die Sicht ist klar, der Schnee trügerisch. Fahr zügig, bleib nicht stehen, und falls du frierst: Die Heizung ist leider seit Dienstag defekt.", _
            "Welcome to the ice. MUTTER has buried four shield generators here, and under that shield something is growing that I would rather not see finished. Destroy all four. They are well defended, and halfway through the factory will send its guards. Your missiles are very fond of guards and like to show it. Visibility is clear, the snow is treacherous. Keep moving, never stop, and if you are cold: sadly the heater has been broken since Tuesday.")
        Case 4: Return TX("Polarnacht. Der Reaktor unter dir versorgt drei Städte mit Wärme, und MUTTER hat es gemerkt. Halte ihn hundertfünfzig Sekunden, bis die Schutzkuppel wieder geladen ist. Schwärme kommen aus allen Richtungen, also verlass dich auf den Radar und spar die Nova für den richtigen Moment. Ganz oben über den Wolken brütet etwas, das die Drohnen ordnet: die Schwarmkönigin. Sie wird zusehen wollen. Sorg dafür, dass es das Letzte ist, was sie sieht.", _
            "Polar night. The reactor below you heats three cities, and MUTTER has noticed. Hold it for one hundred and fifty seconds until the dome has recharged. Swarms come from every direction, so trust the radar and save the nova for the right moment. High above the clouds something is brooding that keeps the drones in order: the Swarm Queen. She will want to watch. Make sure it is the last thing she ever sees.")
        Case 5: Return TX("Die Schmiede. Vier Gießereien im Lavafeld spucken pausenlos neue Läufer aus. Solange sie arbeiten, ist jeder Sieg nur eine Pause. Zerstöre alle vier. MUTTER wird den Skorpion zurückschicken, repariert und nachtragend, dazu Wächter. Die Lava ist nicht befahrbar, auch nicht mit guter Laune. Sammle Metall aus den Wracks, du wirst es brauchen. Und falls du dich fragst, ob das eine Falle ist: selbstverständlich ist es eine. Fahr trotzdem.", _
            "The Forge. Four foundries in the lava field spit out new walkers without pause. As long as they work, every victory is only an intermission. Destroy all four. MUTTER will send the Scorpion back, repaired and holding a grudge, with guards alongside. The lava is not drivable, not even in a good mood. Collect metal from the wrecks, you will need it. And if you wonder whether this is a trap: of course it is. Drive anyway.")
        Case Else: Return TX("Dies ist er. Der Koloss ist MUTTERS letzte Antwort: ein Haus auf Beinen, das aus Fabrikteilen besteht und nach Süden läuft. Fällt er, fällt die Flut mit ihm. Er trägt Panzerung, die deine Schüsse nur kitzelt. Ziel auf die leuchtenden Stellen, sie sind seine Schwäche, und du bist gut im Ausnutzen von Schwächen. Ich habe alle Systeme freigegeben. Habicht, es war mir bisher eine Ehre. Lass es bitte kein Abschied werden, ich hasse Abschiede.", _
            "This is it. The colossus is MUTTER's last answer: a house on legs, made of factory parts, walking south. If it falls, the flood falls with it. It wears armour that your shots only tickle. Aim for the glowing places, they are its weakness, and you are good at using weaknesses. I have released every system. Habicht, it has been an honour so far. Please do not let this become a farewell, I hate farewells.")
    End Select
End Function

' Vera gives her radio line number id (1-6 open a mission).
Public Function Vera(id As Integer) As String
    Select Case id
        Case 1: Return TX("Funktest bestanden. Das Leuchten vor dir sind Relais. Fahr hin und sei unhöflich.", "Radio check passed. The glow ahead is a relay. Drive over and be impolite.")
        Case 2: Return TX("Die Kolonne ist unterwegs. Kaya zählt auf dich. Ich zähle mit.", "The column is on its way. Kaya is counting on you. I am counting with it.")
        Case 3: Return TX("Vier Generatoren, vier Ziele. Das kann sogar ich mir merken.", "Four generators, four targets. Even I can remember that.")
        Case 4: Return TX("Reaktor online. Ab jetzt läuft die Uhr. Halt ihn warm.", "Reactor online. The clock is running. Keep it warm.")
        Case 5: Return TX("Vier Schlote, viel Rauch. Bitte nicht inhalieren.", "Four chimneys, lots of smoke. Please do not inhale.")
        Case 6: Return TX("Er läuft nach Süden. Wir laufen ihm entgegen. Mutig oder dumm: beides zählt.", "It walks south. We walk to meet it. Brave or stupid: both count.")
        Case 7: Return TX("Relais aus. Ein Drittel des Schwarms vergisst gerade, warum es hier ist.", "Relay down. A third of the swarm just forgot why it is here.")
        Case 8: Return TX("Halbe Hülle. Die andere Hälfte macht sich Sorgen.", "Hull at half. The other half is worried.")
        Case 9: Return TX("Hülle kritisch. Such Wracks: Sie haben Ersatzteile übrig.", "Hull critical. Find wrecks: they have spare parts to give away.")
        Case 10: Return TX("Großes Signal. Sehr groß. Ich wünschte, ich hätte unrecht.", "Big signal. Very big. I wish I were wrong.")
        Case 11: Return TX("Der Skorpion. Der Schwanz sticht, die Gelenke sind weich.", "The Scorpion. The tail stings, the joints are soft.")
        Case 12: Return TX("Die Königin ist da. Sie hält Hof. Stör die Zeremonie.", "The Queen is here. She is holding court. Interrupt the ceremony.")
        Case 13: Return TX("Der Koloss. Bitte nicht beeindrucken lassen. Ich übernehme das.", "The colossus. Please do not be impressed. I will take care of that.")
        Case 14: Return TX("Panzerplatte ab! Er wird wütend. Gute Nachricht: Er wird auch langsamer.", "Armour plate gone! It is getting angry. Good news: it is also getting slower.")
        Case 15: Return TX("Sein Kern liegt offen. Alles, was du hast, Habicht. Jetzt.", "Its core is exposed. Everything you have, Habicht. Now.")
        Case 16: Return TX("Auftrag erfüllt. Ich notiere: beeindruckend. Nicht weitersagen.", "Mission accomplished. Noted: impressive. Do not tell anyone.")
        Case 17: Return TX("Ich habe die Daten gesichert. Du bekommst einen neuen Versuch.", "I saved the data. You get another try.")
        Case 18: Return TX("Ein Läufer ist durch. Kaya meldet Schaden.", "A walker got through. Kaya reports damage.")
        Case 19: Return TX("Generator zerstört. Der Schild flackert.", "Generator destroyed. The shield is flickering.")
        Case 20: Return TX("Wächter im Anmarsch. Sie sind nicht zum Plaudern hier.", "Guards approaching. They are not here to chat.")
        Case 21: Return TX("Halbzeit. Der Reaktor hält, und ich auch.", "Halfway. The reactor holds, and so do I.")
        Case 22: Return TX("Gießerei kalt. Weniger Läufer, mehr Ruhe.", "Foundry cold. Fewer walkers, more quiet.")
        Case 23: Return TX("Neue Läufer. Sie haben Beine, du hast Raketen.", "New walkers. They have legs, you have missiles.")
        Case 24: Return TX("Alle Relais aus. Etwas ist darüber sehr verärgert.", "All relays down. Something is very upset about that.")
        Case 25: Return TX("Nova geladen. Drück F, wenn es voll wird.", "Nova charged. Press F when it gets crowded.")
        Case 26: Return TX("Reaktor gesichert. Jetzt nur noch die Königin.", "Reactor secured. Now only the Queen remains.")
        Case Else: Return TX("Läufer am Boden. Weiter.", "Walker down. Carry on.")
    End Select
End Function

Public Function HintText(i As Integer) As String
    Select Case i
        Case 1: Return TX("Fahr mit W A S D. Shift gibt Schub, Leertaste springt.", "Drive with W A S D. Shift boosts, Space hops.")
        Case 2: Return TX("Halte die linke Maustaste: Bordgeschütz.", "Hold the left mouse button: main gun.")
        Case 3: Return TX("Rechte Maustaste oder E: Schienenkanone.", "Right mouse button or E: rail cannon.")
        Case 4: Return TX("Halte Q oder die mittlere Taste, markiere Ziele, lass los.", "Hold Q or the middle button, lock targets, release.")
        Case 5: Return TX("Drück F: Die Nova fegt jede Drohne in deiner Nähe weg.", "Press F: the nova sweeps away every drone near you.")
        Case Else: Return TX("Drück Tab: der Maschinenraum zeigt, was gerade rechnet.", "Press Tab: the engine room shows what is computing.")
    End Select
End Function

Public Function UpName(i As Integer) As String
    Dim de() As String = {"Rumpfpanzerung", "Schildgenerator", "Bordgeschütz", "Schienenkanone", "Raketenwerfer", "Antrieb"}
    Dim en() As String = {"Hull armour", "Shield generator", "Main gun", "Rail cannon", "Missile rack", "Engine"}
    Return TX(de(i), en(i))
End Function

' UpEffect describes what level lv (1-3) gives in total.
Public Function UpEffect(i As Integer, lv As Integer) As String
    Select Case i
        Case 0: Return TX("Hülle +", "Hull +") & lv * 25 & TX(" Punkte", " points")
        Case 1: Return TX("Schild +", "Shield +") & lv * 20 & TX(" Punkte", " points")
        Case 2: Return TX("Schaden +", "Damage +") & lv * 25 & TX(" %, Hitze -", " %, heat -") & lv * 15 & " %"
        Case 3: Return TX("Schaden +", "Damage +") & lv * 25 & TX(" %, Nachladen -", " %, reload -") & lv * 11 & " %"
        Case 4: Return TX("Ziele ", "Targets ") & (10 + lv * 2) & TX(", Schaden +", ", damage +") & lv * 20 & TX(" %, Nachladen -", " %, reload -") & lv * 12 & " %"
        Case Else: Return TX("Tempo +", "Speed +") & lv * 8 & " %"
    End Select
End Function

' EndLine is VERA over the sunrise, line 0-4.
Public Function EndLine(i As Integer) As String
    Dim de() As String = {"Habicht ... es ist still.", "Ohne MUTTER fallen die letzten Drohnen wie Funken aus dem Himmel.", "Die Sonne geht auf. Ich hatte vergessen, wie das aussieht.", "Du hast die Eisenflut aufgehalten. Du, dein Panzer und ein bisschen ich.", "Fahr nach Hause. Ich behalte den Horizont im Auge."}
    Dim en() As String = {"Habicht ... it is quiet.", "Without MUTTER the last drones fall from the sky like sparks.", "The sun is rising. I had forgotten what that looks like.", "You stopped the Iron Flood. You, your tank and a little of me.", "Drive home. I will keep an eye on the horizon."}
    Return TX(de(i), en(i))
End Function
