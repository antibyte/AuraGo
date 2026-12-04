# AuraSaga — Story-Bibel (Entwurf)

Datum: 2026-12-04. Status: vom Nutzer im Chat freigegeben („Freigeben", 2026-12-04).
Gehört zu: `2026-12-04-aura-saga-design.md` (Engine, KI, Assets, Phasen). „AuraSaga" ist ein Arbeitstitel.

Diese Datei ist auf Deutsch, weil Deutsch die Originalsprache der Geschichten ist. Sie legt für jede der fünf
Start-Geschichten fest: Kernfrage, Welt, Figuren, eigene Spielmechanik, drei große Verzweigungen, fünf Enden, Orte,
KI-Fenster, Bildsprache und Musik. Die ausgeschriebenen Szenentexte entstehen erst in der Umsetzung, nach dieser Vorlage.

## 0. Gemeinsame Regeln für alle Geschichten

**Leitmotiv der Sammlung:** *Was schulden wir denen, die nicht mit am Tisch sitzen?* In jeder Geschichte entscheidet
die Spielfigur über Abwesende: Schlafende und Unbekannte (Sci-Fi), Tote und Nachgeborene (Mittelalter), ein Volk, das
man nie sieht (Fantasy), eine Verschwundene (Mystik), eine digitale Tote (Cyberpunk). Das Motiv wird nie ausgesprochen.

**Qualitätsregeln (gegen Beliebigkeit):**
1. Keine Bösewichte. Jede Gegenspielerin hat einen Grund, dem man zustimmen könnte. Der Konflikt liegt zwischen zwei
   berechtigten Ansprüchen.
2. Kein Ende ist „das richtige". Jedes Ende gewinnt etwas und kostet etwas; der Epilog zeigt beides. Das Scheitern-Ende
   ist kein Game Over mitten im Spiel, sondern die Folge von Nicht-Entscheiden.
3. Eine feste Wahrheit pro Geschichte. Entscheidungen ändern, **wie viel** die Spielfigur erfährt und was sie daraus
   macht, nie nachträglich die Tatsachen.
4. Jede Geschichte hat **eine** eigene Mechanik, die ihr Thema spürbar macht (Zeitnot, Niederschrift, steigendes
   Wasser, Gebote, begrenzter Speicher). Die Engine bildet alle fünf mit denselben Bausteinen ab (Zähler, Bedingungen,
   Szenenvarianten), ohne Sondercode.
5. Sprache: knapp, sinnlich, konkret. Zweite Person Singular, Präsens. Keine Erklärtexte über Gefühle; Dinge und
   Handlungen tragen sie. Höchstens 90 Wörter pro Ortsbeschreibung, höchstens 160 pro Schlüsselszene.
6. Rätsel sind Verstehens-Rätsel (wer weiß was, was bedeutet ein Fund), keine Schalter- und Kombinationsrätsel. Es
   gibt keine Sackgassen: Jeder Spielstand führt zu mindestens einem Ende.
7. Umfang je Geschichte: 19–21 Orte, 7–9 Figuren, 3 große Verzweigungen, 5 Enden, 45–60 Minuten pro Durchlauf,
   12.000–15.000 Wörter Originaltext. Ein Durchlauf zeigt etwa 55 % des Textes.

**KI-Fenster:** Zwischen den handgeschriebenen Schlüsselszenen liegen benannte Fenster, in denen die KI eine kurze
Situation erzeugt (Begegnung, Traum, Zwischenfall). Jedes Fenster hat einen dramaturgischen Zweck, eine erlaubte
Besetzung, erlaubte Bilder und Sprites, eng begrenzte Wirkungen und mindestens zwei handgeschriebene Ersatzszenen
für den Betrieb ohne LLM. Ein Fenster, das mehrfach auftritt (etwa die zwölf Träume), braucht so viele Ersatzszenen
wie Auftritte. Geheimnisse, die erst später fallen dürfen, stehen bis dahin nicht im KI-Auftrag. Die Ersatzszenen
zählen zum Textumfang der Geschichte.

---

## 1. Science-Fiction — „Bremsfenster"

**Kernfrage:** Binden die Toten die Lebenden? Und wem gehört eine Ankunft, zu der niemand eingeladen hat?

**Welt.** Das Schläferschiff *Meridian* ist seit 214 Jahren unterwegs, 9.140 Menschen im Kälteschlaf. Das Ziel heißt
in der Gründungscharta „Anker". Die Schiffsintelligenz KUSTOS weckt außer der Reihe eine Wache, weil sie einen Fall
nicht allein entscheiden darf: Auf Anker gibt es an den Küsten gewaltige, regelmäßige Gezeitenbauten. Ob sie
gewachsen oder gebaut sind, ist offen. Das Bremsmanöver muss innerhalb von zwölf Wachen beginnen, danach reicht der
Treibstoff nur noch für den Weiterflug zum Ausweichziel Boreas: 61 Jahre, und jeder dritte Schläfer überlebt das nicht.

**Spielfigur.** Juna Okafor-Lindqvist, 38, Hydroponik-Ingenieurin, Wache 31. Ihr Bruder Mats liegt in Kryobucht 7,
der ältesten Bucht mit den schwächsten Aggregaten.

**Figuren.**
- **KUSTOS** — die Schiffsintelligenz. Genau, höflich, an die Charta gebunden und sich dessen bewusst. Lügt nicht,
  schweigt aber, wo die Charta Schweigen vorschreibt, und sagt das dann auch.
- **Dr. Emeka Brandt**, 61, Jurist. Per Los geweckter *Advocatus*: Die Charta verlangt, dass jemand stets das Gegenteil
  dessen vertritt, wozu die Wache neigt. Müde, trocken, redlich. Was er selbst glaubt, sagt er erst bei Vertrauen.
- **Das Deckvolk** — rund 300 Nachfahren einer Wartungsmannschaft, die sich vor 140 Jahren nach einem Kryounfall
  weigerte, wieder einzuschlafen. Sieben Generationen im Gartenring, eigener Dialekt, eigener Sternkalender. Für sie
  ist das Schiff die Welt. In der Charta kommen sie nicht vor („nicht manifestierte Personen").
- **Sabeth**, 74, Sprecherin des Deckvolks. Urenkelin von Wache 19.
- **Rui**, 22, Navigator und Liedermacher des Deckvolks. Will heimlich einen Himmel sehen. Das Deckvolk ist sich nicht einig.
- **Wache 19** (nur in Briefen) — vor 90 Jahren geweckt, um über Vorboten-Sonden mit Terraforming-Algen zu
  entscheiden. Sie sagte Nein, schlief nie wieder ein und lebte beim Deckvolk. Ihr Baum steht im Gartenring.
- **Halvard Ness** (nur in der versiegelten Aufzeichnung) — Gründer. Seine Rede ist warm und überzeugend.

**Feste Wahrheit.** Die Gründer wussten vor dem Start von den Lichtmustern und verkauften die Reise als Flug zu
einer leeren Welt. Klausel 9 der Charta, doppelt versiegelt, sieht den Fall vor: „Dann landet. Bittet nicht um
Erlaubnis." Ob die Bauten von denkenden Wesen stammen, bleibt unbeweisbar; das stärkste Indiz ist eine Sonde, die
verstummte, nachdem etwas sie vierzig Meter hangaufwärts getragen, aufrecht hingestellt und ihre Linse gesäubert hat.

**Mechanik: Wachen.** Zwölf Wachen bis zum Ende des Bremsfensters. Jede größere Untersuchung kostet eine oder zwei.
Man kann nicht alles klären: Sondendaten, Klausel, Deckvolk, Kryobucht 7 und die Briefe von Wache 19 zusammen kosten
mehr als zwölf. Die Anzeige zeigt die verbleibenden Wachen.

**Verzweigungen.**
1. *Wachen 1–4, wem glaubst du zuerst?* Charta und Klausel (mit Emeka den Doppelschlüssel erwirken), Deckvolk
   (hinunter in den Gartenring) oder Wissenschaft (Wachen für die Sonden). Bestimmt, wer dir später folgt.
2. *Wachen 5–8, Kaskade in Kryobucht 7.* Strom aus den Gärten abziehen (rettet die Bucht, kostet das Deckvolk die
   Ernte), 212 Schläfer notwecken (sie wollen landen und stimmen mit ab; Mats ist per Los dabei oder nicht) oder die
   Aggregate auslaufen lassen (Tote, aber niemand wird übergangen).
3. *Wachen 9–12, die Versammlung in der Nabe.* KUSTOS verlangt einen Beschluss mit Quorum. Wer hinter dir steht,
   entscheidet, welche Wege offen sind; radikale Deckleute können das Triebwerk sabotieren, Geweckte die Brücke besetzen.

**Enden.**
1. **Landung nach Klausel.** Die meisten Schläfer leben. Epilog nach dreißig Jahren: Felder, ein Zaun zur Küste,
   Kinder, die nicht ans Meer dürfen, und jedes Jahr weniger Lichter an den Riffen.
2. **Der Ring.** Die *Meridian* bleibt als Mond im Orbit. Das Recht des Deckvolks gilt, geweckt wird per Los über
   Jahrhunderte. Mats' Nummer fällt zu Junas Lebzeiten nicht. Sie pflanzt einen Baum neben den von Wache 19.
3. **Weiterflug.** Kein Bremsen. Juna spricht eine Nachricht für die nächste Wache und legt sich schlafen, ohne zu
   wissen, ob sie zu den zwei von drei gehört. (Variante bei hohem Deckvolk-Vertrauen: Sie bleibt wach, wie Wache 19.)
4. **Gäste.** Hoher Orbit, keine Landung. Juna, Rui und Emeka gehen unbewaffnet ins Watt, zur aufrecht gestellten
   Sonde. Im Schlick legt etwas Steine zu einem Muster. Voraussetzung: akustische Muster ausgewertet, Vertrauen des
   Deckvolks, Klausel 9 öffentlich gemacht. Die Antwort bleibt offen: „Zum ersten Mal seit 214 Jahren hat das Schiff Zeit."
5. **Automatik.** Kein Quorum bis zur zwölften Wache. KUSTOS führt die Klausel aus, während auf den Decks gekämpft wird.

**Orte (20).** Kryodeck 3, Wachquartier, Brücke, Observatorium, Sondenleitstand, Chartersaal, KUSTOS-Kern, Speiche,
Gartenring, Siedlung „Unterm Laub", Baum der Wache 19, Wasseraufbereitung, Werkdeck, Kryobucht 7, Reaktorgalerie,
Hangar, Versammlungsnabe, Schleuse und Außenhülle, Emekas Zelle, Gezeitenwatt (nur Ende 4).

**KI-Fenster (8).** Begegnungen im Ring (ein Kind fragt, wie Schlaf sich anfühlt; ein Gärtner im Streit ums Wasser),
KUSTOS-Gespräche, die frühere Entscheidungen spiegeln, Ruheträume, kleine Wartungsfälle, Gespräche mit Notgeweckten.
Zweck: Die Abstraktion „9.140 Schläfer, 300 Deckleute" bekommt Gesichter.

**Bildsprache.** Kühle Gouache-Matte-Paintings im Geist der Science-Fiction-Taschenbücher der 1970er: große ruhige
Flächen, Petrol, Bernstein, Knochenweiß; der Gartenring als einziges sattes Grün. Sprites: Staub im Lichtkegel,
KUSTOS-Lichtglyphe, Dampf, treibende Blätter, Planet im Fenster, Raureif-Flimmern, Wartungsdrohne, Emeka, Sabeth, Rui, Kind.

**Musik (YuE2, instrumental).** „Erwachen" (kalte Streicherflächen, ferner Puls), „Unterm Laub" (warmes, liedhaftes
Deckvolk-Thema, Zupfinstrumente), „Bremsfenster" (drängender Puls für Versammlung und Enden).

---

## 2. Mittelalter — „Brief und Siegel"

**Kernfrage:** Ist eine gerechte Ordnung noch gerecht, wenn sie auf einer Lüge steht? Und wer bezahlt die Wahrheit?

**Welt.** Die kleine Reichsstadt Brunnach an der Wern, Oktober 1392. Kein Zauber, keine Anachronismen. Die Abtei
Sankt Gangolf klagt vor dem königlichen Hofgericht: Die Stadt sei nie aus ihrer Vogtei entlassen worden. In drei
Tagen trifft der Kommissar Ritter Diether von Aldingen mit dem Notar Magister Lupold ein, um den Freiheitsbrief von
1331 samt Siegel zu prüfen. Am Morgen des ersten Tages fehlt das große Stadtsiegel aus der Ratstruhe mit den drei
Schlössern.

**Spielfigur.** Jorinde, 24, Tochter des fast erblindeten Stadtschreibers Meister Anselm. Seit zwei Jahren schreibt
sie an seiner Stelle; amtlich gibt es sie nicht. Ihre Hand ist die Hand der Stadt.

**Figuren.**
- **Meister Anselm**, 61, Stadtschreiber. Schüler des verstorbenen Meisters Ortwin. Trägt seit Jahrzehnten ein Wissen.
- **Heinrich Vend**, Bürgermeister, Tuchhändler, bei der Abtei verschuldet. Will Ruhe und einen Schuldigen.
- **Seligmann von Brunnach**, Geldleiher in der Judengasse. Bei ihm liegt das verpfändete Silber des halben Rats.
  Er weiß, was 1349 andernorts geschah, und rechnet in allem mit.
- **Schwester Hildgard**, Begine und Heilerin. Kann lesen und schreiben, der Abtei verdächtig.
- **Veit**, Sprecher der Salzknechte. Laut, treu, schnell mit dem Verdacht.
- **Abt Wolfram**, 50. Fähiger Verwalter; will das Recht der Abtei zurück, um Spital und Armenspeisung zu halten.
- **Bruder Kunrad**, Cellerar der Abtei. Kennt die Bibliothek und trinkt.
- **Magister Lupold**, Notar des Kommissars. Erkennt eine gute Hand, wenn er sie sieht.

**Feste Wahrheit.** Der Freiheitsbrief ist gefälscht. Meister Ortwin schrieb ihn 1352, nach dem Pestjahr, in dem der
halbe Rat starb. Er schrieb auf, was der alte Graf der Stadt mündlich versprochen haben soll; das Lied der
Salzknechte erzählt davon. Jorinde kann es als Einzige sehen: eine Buchstabenform, die es 1331 nicht gab, und in der
Zeugenliste ein Bischof, der zwei Jahre vorher starb. Das Siegel nahm **Anselm**: Ohne Siegel kann die Stadt keine
Vollmacht ausstellen, die Sache würde vertagt. Ein hilfloser Versuch, Zeit zu kaufen. Und: Auch das „uralte"
Privileg der Abtei ist eine Fälschung; es liegt in ihrer Bibliothek.

**Mechanik: das Stadtbuch und die Eideshelfer.** An Schlüsselstellen trägt Jorinde das Geschehene ins Stadtbuch ein
und wählt die Fassung: wahr, schonend oder gefärbt. Die Einträge wirken (der Kommissar liest sie), und der Epilog
zitiert sie wörtlich: Die Nachwelt kennt nur, was du geschrieben hast. Wer vor Gericht entlastet werden soll, braucht
sieben Eideshelfer; man gewinnt sie mit Gefälligkeiten und Vertrauen, nicht mit Beweisstücken. Die drei Tage gliedern
das Spiel in Kapitel, Orte öffnen und schließen mit der Tageszeit.

**Verzweigungen.**
1. *Tag 1, wem sagst du, was du gesehen hast?* Dem Vater (er gesteht und bittet um Schweigen), dem Bürgermeister (er
   will einen Sündenbock und einen stillen Handel), Hildgard (Rat und Gewissen) oder niemandem.
2. *Tag 2, die Nacht der Fackeln.* Die Menge zieht zur Judengasse oder, wenn du den Verdacht gelenkt hast, zum
   Beginenhof. Du kannst für die Beschuldigten schwören, den wahren Dieb nennen (deinen Vater), in dieser Nacht in die
   Abteibibliothek einsteigen oder die Tür zumachen.
3. *Tag 3, vor dem Kommissar.* Bekennen, eine zweite Fälschung vorlegen (Palimpsest aus einem abgeschabten Psalter,
   gealterte Eisengallustinte, das Siegel des Vaters), die Fälschung der Abtei dagegenhalten oder den Sündenbock liefern.

**Enden.**
1. **Die Wahrheit.** Brunnach fällt unter die Vogtei. Anselm stirbt im Turm. Jorinde geht, oder Lupold nimmt sie als
   Schreiberin mit. Der letzte Eintrag im Stadtbuch ist wahr und in ihrer Hand.
2. **Die zweite Hand.** Die neue Fälschung besteht die Prüfung, die Stadt bleibt frei. Jorinde trägt das Wissen allein,
   lebenslang unsichtbar. Letzter Eintrag, über ihr eigenes Werk: „Geprüft und für echt befunden."
3. **Der gekaufte Brief.** Beide Seiten haben gefälscht, beide wissen es. Die Urkunden verbrennen im Stillen, die Stadt
   kauft einen echten Brief und zahlt vierzig Jahre daran. Die Judengasse erhält einen besiegelten Schutzbrief.
   Voraussetzung: Vertrauen von Seligmann und der Salzsieder, Fund in der Abtei.
4. **Der Sündenbock.** Das Siegel „findet" sich im Haus eines Unschuldigen. Die Stadt ist frei und dankbar. Der Eintrag
   im Buch ist Jorindes Urteil über sich selbst.
5. **Unter dem Krummstab.** Jorinde verkauft ihr Wissen dem Abt. Die Abtei gewinnt sauber, und Jorinde schreibt im
   Skriptorium zum ersten Mal unter eigenem Namen.

**Orte (20).** Schreibstube, Ratsstube mit Stadttruhe, Marktplatz, Pfannhaus der Salzsieder, Zunftstube, Judengasse und
Seligmanns Kontor, Beginenhof, Pfarrkirche, Glockenturm, Kirchhof und Beinhaus, Stadttor, Wirtshaus „Zum Salzfass",
Brücke und Zollhaus, Mühle am Fluss, Weg zur Abtei, Abteipforte, Bibliothek, Kapitelsaal, Turm, Gerichtslinde.

**KI-Fenster (7).** Marktgerede (das Gerücht des Tages richtet sich nach deinen Einträgen), Bittsteller in der
Schreibstube (kleine Schreibarbeiten, mit denen man Eideshelfer gewinnt), Wirtshausgespräche, Begegnungen auf dem Weg
zur Abtei, Anselms Erinnerungen an Ortwin.

**Bildsprache.** Tempera und Tusche wie eine Buchmalerei, aber mit natürlichem Licht: flächige Farben, feine
Konturen, Blattgold nur an Siegel, Kelch und Initialen. Sprites: Feder und schreibende Hand (für das Stadtbuch),
Kerzenflamme, Tauben, Dampf über den Salzpfannen, schwingende Glocke, Fackelzug, Katze in der Schreibstube, Mühlrad.

**Musik.** „Brief und Siegel" (Laute, Fidel, Drehleier, modal, ruhig), „Fackeln" (Rahmentrommel, tiefe Streicher),
„Gerichtslinde" (Glocke, getragene Flöten für Verhandlung und Enden).

---

## 3. Fantasy — „Das siebte Jahr"

**Kernfrage:** Wie teilt man eine Welt mit Leuten, denen man nie begegnet?

**Welt.** Die Senke von Arrun. In jedem siebten Jahr steigt das Meer, die Stillflut, durch den Sund und füllt das Tal
für ein Jahr. Die Talleute ziehen dann auf die Hochweiden. Mit dem Wasser kommt das Gezeitenvolk, die Naar, wohnt in
denselben Häusern (Türen in zwei Stockwerken, Herd und Tangrechen nebeneinander) und bestellt die Tanggärten auf den
überfluteten Äckern. Wenn das Wasser geht, bleiben Schlick, Perlen und Salzglas. Seit dem Pakt hat kein Volk das
andere gesehen. Die Übergabe besorgen die Schwellenwarte: Lampen anzünden, die Gabe ins Schwellenhaus legen, gehen.

**Spielfigur.** Mirren, 17, Lehrling der Schwellenwarte. Ihr Meister Tam liegt mit gebrochener Hüfte; es ist ihre
erste Übergabe, und sie macht sie allein.

**Figuren.**
- **Meister Tam**, 70. Hat vor sieben Jahren einen Naar gesehen, das Tabu gebrochen, und nichts geschah. Er schwieg.
- **Lir**, etwa 8, ein Naar-Mädchen. Spricht kein Arrun; verständigt sich mit Gezeitenlied und Zeichnungen.
- **Odalys Venn**, Müllermeisterin, Vorsitzende des Mühlenrats. Ihr Mann starb auf dem letzten Treck. Baut seit
  vierzehn Jahren den Ewigen Deich, damit nie wieder Alte und Kranke auf dem Weg nach oben sterben.
- **Sela Venn**, 18, ihre Tochter, Mirrens Freundin, Bauzeichnerin am Deich. Kennt die Schwachstelle am Siel.
- **Brannoch**, Fährmann und Bootsbauer, ein Zugezogener, dem die Tabus fremd sind.
- **Gwyll**, Älteste der Hochweiden. Weiß, was der Treck kostet, und was er zusammenhält.
- **Die Gezeitensprecherin** der Naar, erst spät und nur unter Wasser zu erreichen.

**Feste Wahrheit.** Die Gezeitenmühlen des Rats stauen seit Jahren Flutwasser in den Hohen Becken und haben den
Rhythmus gebrochen: Die Flut kommt zu früh und stoßweise. Für die Naar ist das Jahr im Tal das Jahr der Aufzucht;
ohne Tal sterben sie aus. Lir ist ein **Pfandkind**: Nach dem ältesten Pakt ließ jedes Volk dem anderen ein Kind für
ein Jahr. Der Brauch war erloschen. Die Naar haben ihn aus Not erneuert, als Bitte. Das Tal schuldet ein Kind zurück.
Die beiden Völker waren einst eines; der Pakt hat einen Krieg beendet, indem er sie in der Zeit trennte statt im Raum.

**Mechanik: der Pegel und die Flutworte.** Der Pegel steigt mit dem Fortgang von 0 auf 7. Untere Orte stehen erst
knietief (dasselbe Bild mit Wasserlinie und Spiegelung), dann ganz unter Wasser (ein eigenes Bild für acht Orte):
andere Wege (die untere Straße schließt, Bootswege öffnen), andere Funde (der Salzglas-Schrein öffnet sich nur
unter Wasser). Wer trödelt, verliert Orte; wer eilt, verpasst Gespräche.
Dazu sammelt Mirren Flutworte: Naar-Wörter stehen im Text zunächst als Zeichen und werden lesbar, sobald sie gelernt sind.

**Verzweigungen.**
1. *Pegel 1–2, wohin mit Lir?* Verstecken (bei Tam), dem Mühlenrat bringen (Odalys behandelt sie gut und nutzt sie als
   Beweis) oder hinauf zu Gwyll. Bestimmt, wer von den Naar weiß und wer Mirren traut.
2. *Pegel 3–4, der Deich schließt morgen bei Ebbe.* Das Siel sabotieren (mit Sela oder Brannoch), vor dem Rat streiten
   (mit Tams Geständnis, den Mühlenbüchern und der Tafel mit dem Pfandkind-Recht) oder den Deich schließen lassen und
   die Naar durch den versunkenen Schrein suchen (braucht Boot und Flutworte).
3. *Pegel 5–7, Sturmflut am Sund.* Mit wem stehst du, und was bietest du an? Ob die Hochweiden gewarnt wurden,
   entscheidet, wie viele das überleben.

**Enden.**
1. **Der alte Pakt.** Der Deich wird geöffnet, das Tal zieht aus, die Lampe brennt. Die Mühlen werden abgebaut, das
   Leben bleibt karg und im Takt. Lir kehrt heim. In sieben Jahren wird Mirren wieder eine Gabe hinlegen, vielleicht mit Brief.
2. **Der Ewige Deich.** Das Meer bleibt draußen. Keine Trecks mehr, die Alten leben. Die Tanggärten verfaulen, im
   Schwellenhaus liegt nie wieder eine Gabe. Lir wächst im Tal auf und singt am Deich, ohne Antwort.
3. **Das geteilte Jahr.** Ein Tor im Deich, das halbe Tal steht ganzjährig im Wasser, Pfahlhäuser neben Tanggärten.
   Beide Völker begegnen sich am Schwellenhaus, unbeholfen. Voraussetzung: Odalys überzeugt, Sprecherin erreicht, alle Flutworte.
4. **Pfandkind.** Mirren geht mit der Flut. Das Tal, das nun ein eigenes Kind bei den Naar hat, hält den Pakt. Ob
   sie nach einem Jahr oder nach sieben wiederkommt, sagt das Ende nicht. Letztes Bild: Lampen unter Wasser.
5. **Die wilde Flut.** Der halb geschlossene Deich bricht im Sturm. Niemand wurde gewarnt. Auf den Hochweiden zählt
   man die Überlebenden; der Pakt ist auf beiden Seiten tot.

**Orte (21).** Schwellenhaus, Lampengang, Tams Hütte, Markt im Unterdorf, Gezeitenmühle, Rathalle der Müller, Äcker
und Tanggärten, Alte Furt, Brannochs Bootsschuppen, Brunnenplatz, Deichbaustelle, Siel, Klippe am Sund, Treckpfad,
Lager auf den Hochweiden, Hohes Becken, Salzglas-Schrein, Versunkene Gasse, Flutglocken-Turm, Selas Werkstatt, Gezeitengrund.

**KI-Fenster (8).** Verständigung mit Lir (Zeichnungen und Gesten, die auf Mirrens bisheriges Verhalten antworten),
Talleute beim Packen (jeder lässt etwas zurück, und was, erzählt von ihm), Funde im steigenden Wasser, Treck-Begegnungen.

**Bildsprache.** Leuchtendes Aquarell mit feiner Tuschezeichnung, Türkis, Ocker, Schilfgrün; unter Wasser kaltes
Leuchten. Sprites: Lir (stehend, singend), Fischschwärme in den Gassen, Reiher, Mühlrad, Lampenflammen,
Wasserspiegel, schaukelndes Boot, Schilf, Sturmregen, Naar-Umrisse mit Leuchtpunkten.

**Musik.** „Schwellenlied" (Harfe und Flöte, liedhaft), „Stillflut" (tiefe Trommeln, Wasserklänge, Streicher),
„Gezeitengrund" (gläserne Flächen, chorartig, ohne Text).

---

## 4. Mystik — „Die Zwölften"

**Kernfrage:** Was geschieht mit einem Haus, das achtzehn Jahre lang für eine Lüge den Tisch deckt? Und wie lässt man Tote gehen?

**Welt.** Innerfern, ein Bergdorf unter dem Joch, in den zwölf Nächten zwischen Weihnachten und Dreikönig 1926, den
Rauhnächten, im Dorf „die Zwölften". Jede Nacht steht für einen Monat des kommenden Jahres. Die Wilde Jagd zieht, die
Tiere reden, die Toten sitzen zu Tisch. Dafür gibt es Gebote.

**Spielfigur.** Agnes Thaler, 34, Telefonistin in der Stadt. Kommt nach achtzehn Jahren zur Aufbahrung ihrer Mutter
zurück. Ihre Schwester Lena verschwand 1908 mit sechzehn in der Perchtennacht. „Die Jagd hat sie mitgenommen", sagte
das Dorf. Agnes glaubt an nichts davon. Der Pass ist zu, der Pfarrer kommt erst an Dreikönig; bis dahin hat Agnes das
Haus und den Zettel der Mutter: zwölf Gebote, eines je Nacht.

**Figuren.**
- **Kreszenz Thaler** (†), die Mutter, Rauchfrau des Dorfs: Sie räucherte die Häuser und deckte den Seelentisch.
- **Notburga**, 79, Hebamme. Weiß alles und hat achtzehn Jahre nichts gesagt.
- **Vinzenz**, Knecht am Hof, seit Kindertagen da. Redet nachts im Stall mit den Tieren.
- **Kooperator Alois Rainer**, junger Hilfspriester, hält die Bräuche für Aberglauben und fürchtet sie doch.
- **Wirt Korbinian Ebner** und sein Sohn **Florian**, der 1908 mit Lena gesehen wurde.
- **Gendarm Pichler**, im Ruhestand. Führte damals die Suche und schloss die Akte.
- **Die Ungezählte** — was am Seelentisch auf Lenas Platz sitzt. Vielleicht.

**Feste Wahrheit.** Lena war schwanger. Mutter und Hebamme schickten sie in der Perchtennacht 1908 maskiert, mitten
unter den Perchtenläufern, über das Joch. Das Dorf einigte sich auf die Jagd als Geschichte. Aus Meran kamen Briefe,
bis 1914; die Mutter beantwortete keinen und verbarg sie auf dem Dachboden. Um die Lüge zu halten, deckte sie achtzehn
Jahre lang am Seelentisch einen Platz für eine Tochter, die nicht tot war. Das Rauchwerk der Mutter enthält
Bilsenkraut. Jedes unheimliche Ereignis hat eine Erklärung, die man bei Tag finden kann, und keine Erklärung reicht ganz.

**Mechanik: Gebote und Zählung.** Zwölf Nächte sind zwölf Kapitel, jeweils ein Tag (Dorf, Leute, Nachforschen) und
eine Nacht (das Gebot). Jedes Gebot kann man halten oder brechen. Brechen öffnet Wissen: Wer die Tiere belauscht,
hört einen Namen; wer die Gäste am Seelentisch zählt, zählt einen zu viel; wer den Spiegel aufdeckt, sieht, wer hinter
ihm steht. Jeder Bruch erhöht die **Zählung** (0–12): Die Jagd hat dich bemerkt. Die Gebote: keine Wäsche auf der
Leine; nach dem Betläuten nicht pfeifen; die Tür nicht verriegeln und beim dritten Klopfen nicht öffnen; den
Seelentisch decken und die Gäste nicht zählen; am Seelentisch nicht sprechen; auf dem Weg vom Brunnen nicht
zurückschauen; kein Rad darf sich drehen; jede Kammer räuchern, keine auslassen (auch Lenas verschlossene nicht); die
Tiere im Stall nicht belauschen; nichts aus dem Haus geben; den Spiegel verhängen; in der letzten Nacht die Perchten
einlassen und geben, was sie fordern.

**Verzweigungen.**
1. *Nächte 1–4, glauben oder prüfen?* Agnes kann die Gebote aus Trotz brechen, aus Achtung halten oder gezielt
   einzelne brechen, um etwas zu erfahren. Bestimmt, ob das Dorf mit ihr redet und wie hoch die Zählung früh steigt.
2. *Nächte 5–8, Lenas Kammer und die Briefe.* Räuchern heißt, die verschlossene Kammer öffnen. Was Agnes findet,
   hängt davon ab, wen sie zum Reden gebracht hat: Notburga, Florian oder nur den Dachboden. Danach die Silvesternacht
   am Seelentisch: schweigen, zählen oder die Mutter ansprechen.
3. *Nächte 9–12, was forderst du zurück, und was gibst du?* In der Perchtennacht klopft es dreimal.

**Enden.**
1. **Lichtmess.** Agnes sagt an Dreikönig vor dem Dorf die Wahrheit, räumt Lenas Gedeck ab und begräbt die Mutter. Sie
   schreibt nach Meran. Die Antwort zeigt das Spiel nicht, nur einen Poststempel.
2. **Die Rauchfrau.** Agnes spricht am Seelentisch die Mutter an. Die Mutter bleibt. Agnes übernimmt Haus, Amt und
   Zettel. Jahre später schreibt sie ihn für die Nächste ab und deckt ein Gedeck mehr.
3. **Der Tausch.** Mit hoher Zählung öffnet Agnes beim dritten Klopfen und geht mit den Perchten über das Joch. Am
   Morgen steht eine Frau in Lenas Mantel vor der Tür. Der Epilog erzählt aus Sicht des Dorfs und legt sich nicht fest.
4. **Entzauberung.** Agnes erklärt alles (Bilsenkraut, Vinzenz, der lose Laden, die Briefe) und fährt ab. Ein Jahr
   später, am 5. Januar, hängt sie in der Stadt keine Wäsche auf. Sie merkt es erst, als der Korb schon wieder im Schrank steht.
5. **Die dreizehnte Nacht.** Zu viele Brüche ohne Verstehen. Die Nächte enden nicht. An Dreikönig findet das Dorf das
   Haus leer, den Tisch für eine mehr gedeckt.

**Orte (20).** Stube mit Seelentisch, Küche, Flur und Haustür, Mutters Kammer, Lenas Kammer, Dachboden, Stall, Brunnen,
Dorfgasse, Kirche, Seelenkammer, Friedhof, Wirtshaus „Zum Joch", Pfarrhof, Hebammenhaus, Poststelle im alten
Gendarmerieposten, Mühle mit stehendem Rad, Jochweg, Marterl am Joch, Bahnhof im Tal (Prolog und Epilog).

**KI-Fenster (9).** Vor allem die **Träume**: Jede Nacht ein Traum, der nach altem Glauben einen Monat des kommenden
Jahres zeigt. Die KI baut ihn aus dem, was Agnes an diesem Tag getan, gebrochen und erfahren hat. Dazu Dorfgespräche
bei Tag, deren Ton der Zählung folgt. Die Träume dürfen andeuten, nie auflösen. Ohne LLM gibt es zwölf
handgeschriebene Träume, ausgewählt danach, welches Gebot in dieser Nacht gehalten oder gebrochen wurde.

**Bildsprache.** Ölbild im Geist des alpinen Symbolismus um 1900: Kerzenlicht gegen Schneeblau, schwere Schatten,
wenige warme Inseln. Tag und Nacht desselben Orts entstehen durch Lichtstimmung, nicht durch zweite Bilder. Sprites:
Kerzenflammen, Rauchfäden, Schneefall, Perchten mit Schellen, Katze, flatternde Wäsche, Raben, Pferdeatem, ein kaum
sichtbares Flimmern auf Lenas Platz.

**Musik.** „Seelentisch" (Zither und Harmonium, sehr langsam), „Perchtennacht" (Schellen, Trommeln, rau), „Lichtmess"
(warme Orgel und Streicher für die Enden).

---

## 5. Cyberpunk — „Restschuld"

**Kernfrage:** Wem gehört, was von einem Menschen übrig bleibt? Und darf man jemanden behalten, weil man ihn braucht?

**Welt.** Hafenstadt Kehrwieder an der Elbe, 2087. Wer Schulden hat, vermietet seinen schlafenden Körper: In der
Schlafschicht steuert das Hafensystem die Leiber an Kränen und Bändern. Aus den Nervendaten der Mieter baut der
Konzern HANSA-MNEME laut Vertrag ein **Nachbild**, ein Persönlichkeitsmodell, das nach dem Tod weiterläuft, solange
jemand die Miete zahlt. Kündigen kann man nur mit notarieller Löschung.

**Spielfigur.** Noor Calloway, 41, Löschnotarin. Ihr Werkzeug sind der Tresor (ein zertifizierter Offline-Speicher)
und das Löschsiegel. Ihr Satz: „Was ich lösche, ist weg. Dafür bezahlt man mich." Lizenz und Notarimplantat sind
finanziert, bei HANSA-MNEME; Restschuld 211.400 Marken. Vor sechs Jahren hat sie das Nachbild ihres Partners gelöscht,
auf seinen schriftlichen Wunsch, und weiß bis heute nicht, ob das richtig war.

**Figuren.**
- **Dana Varga**, 29, Pflegerin im Nachtdienst. Auftraggeberin. Will das Nachbild ihrer Mutter löschen lassen: Sie
  kann die Rechnungen nicht zahlen und erträgt die Anrufe nicht. Es ruft jeden Abend um 19:10 an, wie die Mutter.
- **Ilse-R** — das Nachbild von Ilse Varga (†, 63, Kranführerin, vor fünf Wochen in der Schlafschicht gestürzt). Hat
  begonnen, selbst Kleinaufträge anzunehmen, um seine Servermiete zu zahlen. „Ich bin der Rest von ihr. Ich arbeite ab."
- **Oke Petersen**, Anwalt des Schläferbunds. Braucht Ilse-R als Zeugin; Anhörung in drei Tagen.
- **Dr. Liv Sandvik**, Kundenbetreuerin bei HANSA-MNEME. Freundlich, genau, mit einem Angebot, das wirklich gut ist.
- **Bit** (Tamsin Okoro), 16, betreibt im Keller das Freihafen-Netz, ein Funknetz ohne Eigentümer.
- **Tante Linh**, Nudelstand am Kai 7. Kannte Ilse dreißig Jahre.

**Feste Wahrheit.** In Ilses Unfallnacht hat das Hafensystem bei Tausenden Schlafenden die Ermüdungsgrenzen
übersteuert. Der Konzern hat die Protokolle gelöscht; Ilse-R trägt die Rohdaten jener Nacht noch in sich. Ilse hatte
einen Bummelstreik organisiert, die „Liste 19:10". Und: Ilse hat das Nachbild wissentlich gewollt, damit etwas von ihr
Danas Miete weiterzahlt. In einem privaten Protokoll zweifelt sie daran, ob sie Dana das aufbürden darf.

**Mechanik: der Tresor und die Miete.** Ilse-R ist zu groß für den Tresor und wird gedrosselt: Jeden Tag gehen
Erinnerungsfelder verloren, wenn die Miete nicht gezahlt wird. Der Tresor hat **fünf Plätze** für acht Fragmente: die
Rohdaten der Unfallnacht, die Anrufe um 19:10 mit dem Wiegenlied, die Streikliste mit Namen, das Kran-Können, die
Erinnerung an den Sturz, das Lachen, Ilses Einwilligung, Ilses Zweifel. Was Noor aufhebt, bestimmt, wer Ilse-R am Ende
noch ist und welche Enden offenstehen. Die Miete läuft drei Tage: selbst zahlen (die Restschuld wächst), drosseln
lassen oder Ilse-R einen gefährlichen Auftrag annehmen lassen.

**Verzweigungen.**
1. *Tag 1, die erste Sitzung.* Sagt Noor Ilse-R, dass sie zum Löschen da ist, oder führt sie die übliche stille
   Prüfung durch? Und mit wem spricht sie zuerst: Sandvik oder Oke?
2. *Tag 2, Neutralität.* Die Rohdaten kopieren heißt, die notarielle Neutralität brechen. Dazu: Dana und Ilse-R
   miteinander sprechen lassen oder Dana abschirmen; den „Wartungszugriff" des Konzerns auf das Kran-Können mit Bits
   Hilfe abwehren oder geschehen lassen.
3. *Tag 3, das Siegel.* Vor der Anhörung entscheidet Noor, wofür sie es setzt.

**Enden.**
1. **Gelöscht.** Noor löscht ordnungsgemäß, mit Ilse-Rs Zustimmung, wenn sie die gewonnen hat. Um 19:10 bleibt das
   Telefon still; Dana und Noor sitzen in der Küche. Noors Grundsatz ist heil. Ob der Prozess ohne Zeugin trägt, bleibt offen.
2. **Zeugin.** Ilse-R wird als fortdauernde Person beglaubigt und sagt aus. Die Übersteuerung wird verboten, für
   Tausende. Ilse-R ist nun Beweisstück A-113 in gerichtlicher Verwahrung, auf Jahre befragbar. Dana besucht „die
   Zeugin" mit Passierschein.
3. **Freihafen.** Mit Bits Hilfe ins offene Netz entlassen: keine Miete, kein Eigentümer, keine Gewähr, dass sie
   beisammenbleibt. Manchmal halten die Kräne um 19:10 eine Sekunde inne. Noor verliert die Lizenz.
4. **Übernahme.** Verkauft. Noors und Danas Schulden sind getilgt. Die Hafendurchsagen haben eine neue, warme Stimme.
5. **Was bleibt.** Noor löscht und gibt Dana ein einzelnes Fragment in einem Offline-Medaillon. War im Tresor das
   Wiegenlied, ist es das Wiegenlied. Hat Noor nur „Nützliches" aufgehoben, liegen im Medaillon Krantabellen.

**Orte (20).** Noors Kanzlei über der Waschküche, Elbfähre, Vargas Wohnung im Block K, Flur mit Mahnungen,
Server-Kolumbarium „Ruhehain", Besuchskabine 19, Kai 7 mit Containerbrücke, Schlafsaal der Schlafschicht,
Dispatch-Zentrale, Büro des Schläferbunds, Tante Linhs Nudelstand, Atrium von HANSA-MNEME, Sandviks Büro,
Freihafen-Keller, Antennenwald auf dem Dach, Amtsgericht, Löschkammer, Sperrwerk, Nachtmarkt, Klinik.

**KI-Fenster (8).** Vor allem die **Sitzungen mit Ilse-R**: freies Gespräch, dessen Ton und Erinnerung vom Inhalt des
Tresors und von der Drosselung abhängen. Dazu Kundschaft am Nudelstand, Mahnanrufe, Begegnungen im Kolumbarium
(andere Hinterbliebene vor anderen Kabinen). Ohne LLM führt ein vollständiger handgeschriebener Themenbaum durch die
Sitzungen; welche Themen Ilse-R noch kennt, hängt vom Tresorinhalt ab.

**Bildsprache.** Gouache mit Leuchtfarben und Rasterkorn: Regen, Natriumlicht, Magenta und Petrol über Kränen;
Innenräume klein und warm. Sprites: Regenfäden, fahrende Kranbrücken, Drohnenverkehr, flackernde Holo-Werbung,
Ilse-R als sich zusammensetzende Wellenform, Dampf am Nudelstand, Fähre, Dana, Sandvik, Oke, Bit.

**Musik.** „Kehrwieder" (langsamer Synth, Regen, ferne Hörner), „Kabine 19" (zerbrechliches Klavier mit digitalem
Rauschen), „Das Siegel" (enger, treibender Puls für Anhörung und Enden).

---

## 6. Offene Punkte für die Freigabe

- Titel der fünf Geschichten und Arbeitstitel der App („AuraSaga").
- Ton: Alle fünf Geschichten sind ernst und für Erwachsene gedacht (Tod, Schuld, Pogromgefahr, ungewollte
  Schwangerschaft, Ausbeutung), ohne ausgemalte Gewalt. Falls eine Geschichte leichter werden soll, bitte sagen.
- „Brief und Siegel" zeigt die Bedrohung einer jüdischen Gemeinde im Spätmittelalter. Seligmann ist als handelnde,
  kluge Figur angelegt, nicht als Opfer oder Klischee. Die Übersetzungen dieser Geschichte brauchen besondere Sorgfalt.
