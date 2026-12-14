# Kapitel 32: ECalc – Elektronik-Formeln im Virtual Desktop

ECalc ist eine Formelsammlung für Elektronik im Virtual Desktop. Eine Rechenseite zeigt die Schaltung, die Formel und die
Ergebnisse nebeneinander und rechnet schon während du tippst. Du gibst die Werte ein, die du kennst, und ECalc berechnet den
Rest. Bei Widerständen schlägt es außerdem den nächsten Normwert aus einer E-Reihe vor, und der Rechner **Kombination von
Normwerten** findet Normwerte, die in Reihe oder parallel einen Zielwiderstand erreichen.

ECalc enthält 118 Rechner in zwölf Kategorien, 55 Nachschlagetabellen (siehe [Tabellen](#tabellen)), sieben Bauteilcode-Seiten (siehe
[Bauteilcodes](#bauteilcodes)) und 671 Pinbelegungen von Steckverbindern, Stiftleisten, Modulen, ICs, Displays und Transistoren (siehe [Pinbelegungen](#pinbelegungen)).
Der Agent kann mit denselben Formeln rechnen, Tabellen, Codes und Pinbelegungen lesen und für dich einen
Rechner öffnen (siehe [ECalc mit dem Agenten nutzen](#ecalc-mit-dem-agenten-nutzen)). ECalc läuft in deinem Browser. Es braucht keinen Provider und hat keinen
eigenen Schalter unter **Konfiguration**.

## Inhalt
1. [ECalc öffnen](#ecalc-öffnen)
2. [Einen Rechner finden](#einen-rechner-finden)
3. [Die Rechenseite](#die-rechenseite)
4. [Werte eingeben](#werte-eingeben)
5. [Normwerte (E-Reihen)](#normwerte-e-reihen)
6. [Einstellungen](#einstellungen)
7. [Die Rechner](#die-rechner)
8. [Tabellen](#tabellen)
9. [Bauteilcodes](#bauteilcodes)
10. [Pinbelegungen](#pinbelegungen)
11. [Kenndaten und Ersatztypen](#kenndaten-und-ersatztypen)
12. [Quellen und Grenzen](#quellen-und-grenzen)
13. [ECalc mit dem Agenten nutzen](#ecalc-mit-dem-agenten-nutzen)
14. [Datenschutz und Sicherheit](#datenschutz-und-sicherheit)
15. [Wenn etwas schiefgeht](#wenn-etwas-schiefgeht)

---

## ECalc öffnen

Öffne **ECalc** aus dem Startmenü, in der Kategorie **Entwicklung**. Das Fenster öffnet sich mit etwa 1100 × 760 Pixeln und lässt
sich in der Größe ändern. ECalc öffnet wieder den Rechner, den du zuletzt benutzt hast.

Das Fenster hat drei Spalten: links die **Kategorieleiste**, in der Mitte die **Liste** der Rechner und rechts die
**Rechenseite**. In einem schmalen Fenster (unter etwa 720 Pixeln) wird daraus ein einziger Stapel. Wähle eine Kategorie,
dann einen Rechner, und gehe mit **Zurück** eine Ebene nach oben.

## Einen Rechner finden

- **Kategorieleiste:** Zuerst kommen **Favoriten** und **Zuletzt verwendet**, danach die Kategorien mit Inhalten: Grundlagen, Passive
  Bauteile, Filter, Halbleiter, Stromversorgung, OpAmps, Timer, HF, Digital, Leitungen & PCB, Sensoren, Antriebe & Motoren, **Tabellen**, **Bauteilcodes** und **Pinbelegungen**.
  Jede Kategorie zeigt, wie viele Einträge sie enthält. Die Leiste zeigt eine Kategorie nur, wenn sie Inhalte hat.
- **Suche:** Tippe oben ins Suchfeld, um einen Rechner, eine Tabelle, einen Bauteilcode oder eine Pinbelegung über seinen Namen in deiner Sprache, über
  den englischen Namen oder über ein Stichwort wie „Teiler“ zu finden. Jeder Eintrag hat Schlagwörter, die die Suche ebenfalls durchsucht.
- **Favoriten:** Die Favoriten-Schaltfläche auf einer Rechenseite nimmt den Rechner in die **Favoriten** auf. Ein weiterer Klick
  entfernt ihn wieder.
- **Zuletzt verwendet:** ECalc merkt sich die letzten 12 Rechner, die du geöffnet hast.

## Die Rechenseite

Eine Rechenseite besteht aus diesen Teilen:

- **Titelzeile:** der Name des Rechners und die Schaltflächen **Zu Favoriten hinzufügen**, **Ergebnisse kopieren** und **Auf
  Standardwerte zurücksetzen**.
- **Schaltplan:** die Schaltung, mit einem Eingabefeld neben jedem Bauteil, zu dem es gehört. Ein Rechner ohne Schaltplan zeigt
  seine Felder in einer einfachen Liste.
- **Formel:** die gesetzte Formel und darunter eine Live-Zeile mit deinen eingesetzten Werten, zum Beispiel
  *V_out = 12 V · 2,2 kΩ / (4,7 kΩ + 2,2 kΩ) = 3,83 V*.
- **Nächste Normwerte:** die E-Reihen-Vorschläge für die Widerstände (siehe [Normwerte (E-Reihen)](#normwerte-e-reihen)).
- **Kombinationen:** nur beim Rechner **Kombination von Normwerten**. Er zeigt den nächsten Einzelwert zum Ziel sowie bis zu fünf
  Paare in Reihe und bis zu fünf Paare parallel, jeweils mit Wert und Abweichung vom Ziel. Der Block trägt die gewählte Reihe als
  Überschrift, zum Beispiel „Kombinationen aus E24-Werten“.
- **Abgeleitete Werte:** weitere Größen, die sich aus dem Ergebnis ergeben, zum Beispiel der Strom durch einen Spannungsteiler
  und seine Leistung.
- **Diagramm:** eine Kurve unter der Formel: ein Wert über einem anderen, von 0 bis zu einem Endwert. Alle übrigen Werte bleiben
  auf den Werten der Seite. Der RC-Zeitkonstanten-Rechner zeichnet zum Beispiel die Kondensatorspannung über die Zeit von 0 bis 5 τ.
  Das Diagramm bleibt ausgeblendet, solange die Werte, die es braucht, unbekannt sind.
- **Warnungen:** ein Hinweis, wenn die Werte keinen Sinn ergeben, zum Beispiel eine Ausgangsspannung, die nicht unter der
  Eingangsspannung liegt.
- **Erklärung:** ein einklappbarer Text zum Rechner mit der **Quelle**: der Norm, dem Datenblatt oder dem Lehrbuch hinter der
  Formel.

**Ergebnisse kopieren** legt die Werte der Seite in die Zwischenablage. **Auf Standardwerte zurücksetzen** stellt die
Startwerte des Rechners wieder her.

**Abgeblendete Felder:** Manche Rechner bieten eine Option, etwa die Stromart eines Kabels (Gleichstrom, einphasiger oder
dreiphasiger Wechselstrom). Ein Feld, das die gewählte Option nicht verwendet, wird abgeblendet, und sein Hinweis lautet „Bei der
gewählten Option nicht verwendet“. Beim Rechner **Spannungsfall im Kabel** ist bei Gleichstrom zum Beispiel cos φ abgeblendet.
Abgeblendete Felder fehlen in **Ergebnisse kopieren** und in den Vorschlägen der E-Reihe.

## Werte eingeben

Jeder Rechner braucht eine feste Anzahl bekannter Werte. Das Ohmsche Gesetz zum Beispiel braucht zwei der vier Größen Spannung,
Strom, Widerstand und Leistung. Die Felder, die du ausfüllst, sind **Eingaben**. ECalc füllt die übrigen Felder mit
**berechneten** Werten und färbt sie ein.

- **Ändern, was bekannt ist:** Tippe in ein berechnetes Feld. Es wird zur Eingabe, und die Eingabe, die du am längsten nicht
  mehr angefasst hast, wird berechnet. So kannst du von dem Wert ausgehen, den du gerade zur Hand hast.
- **Wert sperren:** Das Schlosssymbol an einem Feld hält es fest. Ein gesperrtes Feld bleibt eine Eingabe, bis du es wieder
  entsperrst, auch wenn du andere Felder änderst.
- **Zahlenformate:** Du kannst `4k7` (4,7 kΩ), `2u2` (2,2 µ), `10 mA`, `1e-6` oder `0,5` tippen. Dezimalkomma und Dezimalpunkt
  funktionieren beide. Eine Einheit hinter der Zahl ist optional.
- **Zahlensysteme:** Die vier Felder des Rechners **Zahlensysteme** (dec, hex, bin, oct) zeigen dieselbe ganze Zahl, jedes in
  seiner Basis. Tippe die Zahl in eines der Felder, mit den Ziffern der Basis dieses Feldes. Das Präfix dieser Basis ist optional:
  `0x` für Hexadezimal (`0xFF`), `0b` für Binär (`0b1111_1111`) und `0o` für Oktal (`0o377`). Dezimal nimmt einfache Ziffern
  (`255`), und `_` oder ein Leerzeichen dürfen die Ziffern trennen. Lange Hex- und Binärergebnisse sind zur besseren Lesbarkeit
  gruppiert: Hex zu vier Stellen (`0xDEAD_BEEF`), Binär zu acht (`0b1_00000000`).
- **Einheiten:** Das Auswahlfeld neben einem Feld wählt die Einheit und bietet nur die Einheiten an, die zum Feld passen.
  **Automatisch** wählt ein passendes Präfix, etwa mA oder kΩ. Ein Querschnitt bietet mm², AWG und kcmil, eine Temperatur °C, °F
  und K, und die Kupferdicke einer Leiterbahn oz (Kupfergewicht). Manche Felder bieten besondere Einheiten, etwa dBm, dBV und dBu
  für Pegel oder mAh, Ah und Wh für Ladung und Energie.
  Beim Wechsel zwischen °C, °F und K behält ECalc den eingegebenen Temperaturwert in voller interner Genauigkeit.
- **Listen:** Der Rechner für Reihen- und Parallelschaltung nimmt eine Liste wie `4k7, 10k, 2k2`. Trenne die Einträge mit
  Kommas, Semikolons oder Leerzeichen. Ein Komma direkt vor einer Ziffer ist ein Dezimalkomma: `4,7k, 10k` sind zwei Einträge
  (4,7 kΩ und 10 kΩ), `1,2,3` dagegen ein Eintrag, der sich nicht lesen lässt. Setze nach einem Komma zwischen Einträgen ein
  Leerzeichen.
- **Anzeige:** Die Ergebnisse zeigen in Deutsch, Tschechisch, Dänisch, Griechisch, Spanisch, Französisch, Italienisch,
  Niederländisch, Norwegisch, Polnisch, Portugiesisch und Schwedisch ein Dezimalkomma, in den anderen Sprachen einen
  Dezimalpunkt. Listen zeigen immer einen Dezimalpunkt, weil das Komma ihre Einträge trennt.

Wenn etwas nicht stimmt, zeigt das Feld eine Meldung statt einer Zahl:

| Meldung | Bedeutung |
|---------|-----------|
| „Gib weitere Werte ein, um das zu berechnen.“ | Die bekannten Werte bestimmen dieses Feld noch nicht. |
| „Mit diesen Werten gibt es kein endliches Ergebnis.“ | Die Rechnung teilt durch null oder verlässt den Zahlenbereich. |
| „Dieser Wert muss größer als null sein.“ | Ein Widerstand zum Beispiel kann nicht null oder negativ sein. |
| „Dieser Wert ist nicht lesbar. Beispiele: 4k7, 10 mA, 1e-6.“ | Der Text ist keine Zahl mit optionalem Präfix und optionaler Einheit. Deine bisherigen Werte bleiben unverändert. |

## Normwerte (E-Reihen)

Widerstände gibt es in Normwerten. Jedes Widerstandsfeld eines Rechners zeigt **Nächster E24-Wert**: den nächstliegenden Normwert
und wie weit er vom berechneten Wert abweicht, in Prozent. 4,7 kΩ zum Beispiel gehört zur E24-Reihe, und ein berechneter Wert von
4,6 kΩ würde 4,7 kΩ mit einer Abweichung von etwa +2,2 % zeigen.

Eine andere Reihe (E6 bis E192) wählst du im Auswahlfeld **E-Reihe**. Voreingestellt ist E24. Reihen mit mehr Werten, etwa E96,
ergeben eine kleinere Abweichung. ECalc merkt sich deine Wahl.

**Kombination von Normwerten.** Der Rechner **Kombination von Normwerten** in den Grundlagen macht aus einem Zielwiderstand
Normwerte. Er nutzt dasselbe Auswahlfeld **E-Reihe**. Er zeigt den nächsten Einzelwert der gewählten Reihe sowie bis zu fünf Paare
in Reihe und bis zu fünf Paare parallel. Jedes Paar zeigt seinen Gesamtwert und seine Abweichung vom Ziel in Prozent. Beispiel: 5 kΩ
aus der E12-Reihe ergeben 4,7 kΩ + 270 Ω (−0,6 %) oder 10 kΩ parallel zu 10 kΩ (genau 5 kΩ).

## Einstellungen

Das Einstellungsmenü hat zwei Optionen:

- **Signifikante Stellen:** wie viele Stellen die Ergebnisse zeigen, von 3 bis 6. Voreingestellt sind 4.
- **Schaltsymbole:** **IEC** zeichnet den Widerstand als Rechteck (Voreinstellung). **ANSI** zeichnet den Zickzack-Widerstand.

ECalc speichert seine Einstellungen, deine Favoriten, die Liste der zuletzt verwendeten Rechner, die gewählten Einheiten und die
letzten Werte jedes Rechners im Browser unter dem Schlüssel `aurago.ecalc.v1`. Sie bleiben in diesem Browser. Auf dem
AuraGo-Server wird nichts gespeichert, und wer die Browserdaten löscht, setzt sie zurück. ECalc funktioniert auch ohne
Browser-Speicher, vergisst dann aber alles, sobald du das Fenster schließt.

## Die Rechner

ECalc enthält 118 Rechner in zwölf Kategorien. Jede Tabelle listet die Rechner einer Kategorie, in der Reihenfolge der
Kategorieleiste. Die Quelle hinter jeder Formel, also die Norm, das Datenblatt oder das Lehrbuch, zeigt die Seite des Rechners
unter **Erklärung**; deshalb steht sie nicht in den Tabellen.

### Grundlagen

| Rechner | Was er macht |
|---------|--------------|
| Ohmsches Gesetz und Leistung | Spannung, Strom, Widerstand und Leistung. Gib zwei beliebige Größen ein und erhalte die beiden anderen. |
| Spannungsteiler | Die Ausgangsspannung eines Teilers aus zwei Widerständen. Er findet auch einen Widerstand oder die Eingangsspannung für eine gewünschte Ausgangsspannung und zeigt Strom und Leistung. |
| Belasteter Spannungsteiler | Derselbe Teiler mit einem Lastwiderstand am Ausgang. Er zeigt zum Vergleich die unbelastete Ausgangsspannung und warnt, wenn die Last das Ziel unmöglich macht. |
| Stromteiler | Wie sich ein Strom auf zwei parallele Widerstände verteilt. |
| Reihen- und Parallelschaltung | Der Gesamtwiderstand einer Liste von Widerständen, in Reihe und parallel. |
| Dezibel-Verhältnis | Rechnet zwischen einem Verhältnis und Dezibel um. Wähle Spannung (20 log) oder Leistung (10 log). |
| Pegel in dB | Spannung, Widerstand und Leistung mit den Pegeln in dBm, dBV und dBu. |
| Wheatstone-Brücke | Die Brückenspannung aus der Versorgung und vier Widerständen, oder der Widerstand, der die Brücke abgleicht. |
| Stern-Dreieck-Umwandlung | Wandelt drei Dreieck-Widerstände in den gleichwertigen Stern um und umgekehrt. |
| Effektiv-, Spitzen- und Mittelwert | Rechnet zwischen Effektivwert, Spitzenwert, Spitze-Spitze-Wert und Mittelwert einer Sinus-, Rechteck- oder Dreieckschwingung um. |
| Ladung und Energie | Rechnet zwischen Ladung (zum Beispiel den mAh eines Akkus), Spannung und Energie (Wh oder J) um. |
| Kombination von Normwerten | Der nächste Normwert zu einem Zielwiderstand sowie Paare in Reihe oder parallel, die am nächsten kommen. |

### Passive Bauteile

| Rechner | Was er macht |
|---------|--------------|
| Kapazitiver Blindwiderstand | Blindwiderstand eines Kondensators. Je zwei der Größen Frequenz, Kapazität und Blindwiderstand ergeben die dritte. |
| Induktiver Blindwiderstand | Blindwiderstand einer Spule. Je zwei der Größen Frequenz, Induktivität und Blindwiderstand ergeben die dritte. |
| Impedanz der Reihenschaltung (RC, RL, RLC) | Resultierender Blindwiderstand, Impedanz und Phasenwinkel eines Widerstands in Reihe mit Spule, Kondensator oder beidem. |
| Impedanz der Parallelschaltung (RC, RL, RLC) | Impedanzbetrag, Phasenwinkel und äquivalenter Parallelblindwiderstand eines Widerstands parallel zu Spule, Kondensator oder beidem. |
| RC-Zeitkonstante | Auf- und Entladen eines Kondensators über einen Widerstand, mit der Zeitkonstante und dem Spannungsverlauf. |
| Reihen- und Parallelschaltung von Kondensatoren | Gesamtkapazität einer Liste von Kondensatoren, in Reihe und parallel. |
| Reihen- und Parallelschaltung von Spulen | Gesamtinduktivität einer Liste von Spulen, in Reihe und parallel, ohne magnetische Kopplung. |
| Kondensatorenergie und -ladung | Energie, Ladung, Spannung und Kapazität eines Kondensators. Je zwei davon ergeben die beiden anderen. |
| Luftspule (Wheeler) | Induktivität einer einlagigen Luftspule aus Durchmesser, Länge und Windungszahl, oder eine dieser Größen für eine gewünschte Induktivität. |
| Ringkerninduktivität (A_L) | Induktivität eines Ringkerns aus seinem A_L-Wert und der Windungszahl, oder eine der drei Größen. |
| Leitungswiderstand | Gleichstromwiderstand eines Kupfer-, Aluminium- oder Silberleiters, mit Temperaturkorrektur. Löst auch nach Länge, Querschnitt oder Temperatur auf. |
| Transformator-Übersetzung | Spannungen, Ströme und Windungen eines idealen Transformators, die dabei übersetzte Impedanz und die Scheinleistung. |

**Grenze.** Der Transformator ist ideal. Wicklungswiderstand, Streuinduktivität, Kernverluste und Magnetisierungsstrom bleiben unberücksichtigt, und ein Transformator überträgt keinen Gleichstrom. Ein realer Transformator hat Verluste, und seine Sekundärspannung sinkt unter Last.

### Filter

| Rechner | Was er macht |
|---------|--------------|
| RC-Tiefpass | Grenzfrequenz und Verhalten eines Tiefpasses erster Ordnung bei einer Testfrequenz. |
| RC-Hochpass | Grenzfrequenz und Verhalten eines Hochpasses erster Ordnung bei einer Testfrequenz. |
| LC-Schwingkreis | Resonanzfrequenz eines LC-Kreises und sein Kennwiderstand. |
| RLC-Kreis: Güte und Bandbreite | Güte und −3-dB-Bandbreite eines Reihen- oder Parallel-RLC-Kreises. |
| Sallen-Key-Tiefpass (Verstärkung 1) | Aktiver Tiefpass zweiter Ordnung mit gleichen Widerständen und den Kondensatorwerten für einen Butterworth-Verlauf. |
| Doppel-T-Sperrfilter | Sperrfrequenz des passiven Doppel-T-Netzwerks. |
| Pi-Dämpfungsglied | Widerstände eines angepassten π-Glieds für eine Systemimpedanz und eine Dämpfung in dB. |
| T-Dämpfungsglied | Widerstände eines angepassten T-Glieds für eine Systemimpedanz und eine Dämpfung in dB. |
| LC-Tiefpass 2. Ordnung (Butterworth) | Induktivität und Kondensator eines LC-Tiefpasses zweiter Ordnung (Butterworth) für eine Grenzfrequenz, mit den Fällen der Quelle und der Last. |
| Sallen-Key-Hochpass (Verstärkung 1) | Eigenfrequenz, Güte, Widerstände und Kapazität eines Sallen-Key-Hochpasses zweiter Ordnung mit Verstärkung 1. Je drei unabhängige Werte ergeben die übrigen. |
| MFB-Bandpass (Mehrfachgegenkopplung) | Mittenfrequenz, Güte, Verstärkung und Bandbreite eines MFB-Bandpasses mit einem Operationsverstärker, dazu seine Bauteile für einen Entwurf. |
| 2-Wege-Frequenzweiche 2. Ordnung | Spule und Kondensator einer zweiwegigen Frequenzweiche zweiter Ordnung für eine Chassis-Impedanz und eine Trennfrequenz, Butterworth oder Linkwitz-Riley. |
| L-Pad-Abschwächer | Reihen- und Parallelwiderstand eines L-Pads mit konstanter Impedanz für eine Chassis-Impedanz und eine Dämpfung in dB. |

**Grenzen.** Der LC-Tiefpass hängt von seiner Abschlussbeschaltung ab: Eine falsche Wahl halbiert oder verdoppelt den Kondensator. Der Sallen-Key-Hochpass nennt R_1 den Rückkopplungswiderstand, auch wenn manche Quellen die Widerstände anders herum nummerieren. Die 2-Wege-Frequenzweiche braucht die Impedanz jedes Chassis bei der Trennfrequenz, nicht die Nennimpedanz 4 Ω oder 8 Ω. Das L-Pad gehört an einen Hochtöner, nie an einen Tieftöner, und immer zwischen Weiche und Chassis.

### Halbleiter

| Rechner | Was er macht |
|---------|--------------|
| LED-Vorwiderstand | Vorwiderstand eines LED-Strangs aus Versorgungsspannung, Flussspannung und Strom. Auch für parallele Stränge. |
| Z-Dioden-Stabilisierung | Vorwiderstand eines Z-Dioden-Parallelreglers für einen Laststrom, mit Z-Dioden-Leistung und Wirkungsgrad. |
| Transistor als Schalter | Basiswiderstand eines NPN-Transistors als gesättigter Schalter, mit dem Basisstrom. |
| Transistor-Arbeitspunkt mit Basisspannungsteiler | Gleichstrom-Arbeitspunkt einer Emitterschaltung mit Vier-Widerstands-Basisspannungsteiler. |
| MOSFET-Verluste | Durchlass- und Schaltverlust eines hart schaltenden MOSFETs und ihre Summe. |
| MOSFET als Logikpegel-Schalter | Spannungsabfall und Durchlassverlust eines MOSFETs, den ein Logikausgang schaltet, mit der Ansteuerreserve über der höchsten Gate-Schwelle. Warnt, wenn die Gate-Ansteuerung nicht über der Schwelle liegt oder unter der Gate-Spannung, bei der der Einschaltwiderstand angegeben ist. |
| Kühlkörper | Wärmekette von der Sperrschicht bis zur Umgebung. Findet den fehlenden von sechs Werten, zum Beispiel den nötigen Kühlkörper. |
| Optokoppler-Widerstände (CTR) | LED-Vorwiderstand und kleinster Pull-up-Widerstand eines Optokopplers mit Fototransistor, aus dem geminderten Stromübertragungsverhältnis. |
| MOSFET-Gate-Ansteuerung | Ansteuerleistung und -strom sowie Schaltzeit oder Gate-Widerstand aus der Gate-Ladung und dem Miller-Plateau. |

**Grenzen.** Bei den Optokoppler-Widerständen das Stromübertragungsverhältnis nach Abschlägen eintragen, nicht den typischen Wert aus dem Datenblatt. Die MOSFET-Gate-Ansteuerung rechnet mit der gesamten Gate-Ladung Q_g, nicht mit der Eingangskapazität C_iss. Ihre Schaltzeit ist eine Abschätzung erster Ordnung; gemessene Flanken können um 16 % bis über 100 % davon abweichen. Der MOSFET als Logikpegel-Schalter rechnet mit den Höchstwerten der Datenblatttabelle: Unter der Gate-Spannung, bei der das Datenblatt den Einschaltwiderstand angibt, garantiert das Datenblatt keinen Widerstand, und der Rechner warnt.

### Stromversorgung

| Rechner | Was er macht |
|---------|--------------|
| LM317 Ausgangsspannung | Ausgangsspannung eines LM317-Reglers aus seinen zwei Widerständen, oder der Widerstand für eine gewünschte Spannung. |
| LM317 Konstantstromquelle | Laststrom einer LM317-Stromquelle, oder der Widerstand für einen gewünschten Strom. |
| Verlustleistung Linearregler | Wärme in einem Linearregler, mit Eingangs- und Ausgangsleistung und Wirkungsgrad. |
| Tiefsetzsteller (Buck) | Idealer Tiefsetzsteller: Tastverhältnis, Rippel- und Spitzenströme, oder Induktivität bzw. Frequenz für einen gewünschten Rippel. |
| Hochsetzsteller (Boost) | Idealer Hochsetzsteller: Tastverhältnis, Eingangsstrom, Rippel und Spitzenströme, oder Induktivität bzw. Frequenz für einen gewünschten Rippel. |
| Glättungskondensator (Gleichrichter) | Kondensator hinter einem Einweg- oder Zweiweg-Gleichrichter für einen gewünschten Rippel. |
| Akku-Laufzeit | Laufzeit eines Akkus aus Kapazität und Laststrom. |
| Akku-Ladezeit | Ladezeit aus Kapazität, Ladestrom und Ladewirkungsgrad. |
| Akkupack (Reihe/parallel) | Spannung, Kapazität und Energie eines Packs aus in Reihe und parallel geschalteten Zellen, zum Beispiel 3S2P. |
| Spannungsfall im Kabel | Spannungsfall eines Kupfer- oder Aluminiumkabels bei Gleich- und Wechselstrom, mit Richtwerten für Netzinstallationen. |
| Leistungsdreieck (P, Q, S, cos φ) | Wirk-, Blind- und Scheinleistung sowie Leistungsfaktor einer einphasigen Last. Je zwei davon ergeben die übrigen. |
| Drehstromleistung | Wirk-, Schein- und Blindleistung einer symmetrischen Drehstromlast aus der Außenleiterspannung, dem Außenleiterstrom und cos φ. |
| Blindleistungskompensation (Kondensator) | Kapazität, die den Leistungsfaktor von einem Wert auf einen höheren hebt, in Stern- oder Dreieckschaltung. |
| Energieverbrauch und Kosten | Energie, die ein Gerät über die Zeit verbraucht, und ihre Kosten bei einem Preis je kWh. |
| LED-Streifen-Versorgung (WS2812) | Strom, Leistung und Spannung am fernen Ende eines adressierbaren LED-Streifens, der an einem Ende eingespeist wird. |
| Überbrückungszeit mit Superkondensator | Überbrückungszeit, Kapazität oder nutzbare Energie eines Superkondensators bei konstantem Strom oder konstanter Leistung. |
| Invertierender Hoch-Tiefsetzsteller | Tastverhältnis, Spulenrippel und Spitzenströme eines idealen invertierenden Hoch-Tiefsetzstellers. |

**Grenzen.** Der Rechner Drehstromleistung erwartet die Außenleiterspannung: Wer 230 V statt 400 V einsetzt, erhält ein um √3 zu kleines Ergebnis. Das Leistungsdreieck rechnet mit Beträgen und sagt nicht, ob die Last induktiv oder kapazitiv ist. Der Kondensator der Blindleistungskompensation gilt bei Netzfrequenz; nur Kondensatoren für Netzspannung und Netzfrequenz verwenden, und die Auslegung einer Netzinstallation gehört in die Hand einer Elektrofachkraft. Die Überbrückungszeit mit Superkondensator lässt den ESR außer Acht, der die reale Zeit verkürzt; die Kapazität sinkt außerdem mit dem Alter und bei niedriger Temperatur. Die LED-Streifen-Versorgung rechnet mit Einspeisung an einem Ende; den Schienenwiderstand am Streifen daher nachmessen. Beim Energieverbrauch und Kosten ist der Preis eine Zahl in der eigenen Währung je kWh, der Vorgabewert 0,30 ist nur ein Platzhalter.

### OpAmps

| Rechner | Was er macht |
|---------|--------------|
| Invertierender Verstärker | Verstärkung und Ausgang einer idealen invertierenden Operationsverstärker-Stufe. |
| Nichtinvertierender Verstärker | Verstärkung und Ausgang einer idealen nichtinvertierenden Stufe. |
| Differenzverstärker | Ausgang eines Differenzverstärkers mit gleichen Widerstandspaaren, aus seinen Eingangsspannungen. |
| Summierverstärker | Ausgang eines invertierenden Summierverstärkers für eine Liste von Eingangsspannungen. |
| Integrierer | Ausgang eines idealen invertierenden Integrierers über die Zeit, mit seiner Zeitkonstante. |
| Schmitt-Trigger | Schwellen, Hysterese und Mitte eines invertierenden Schmitt-Triggers, dazu die Widerstände für gewünschte Schwellen. |
| Instrumentenverstärker | Verstärkung und Ausgang eines Instrumentenverstärkers in der Drei-Operationsverstärker-Schaltung. |
| Differenzierer | Ausgang eines invertierenden Differenzierers für einen Sinuseingang, mit Transit- und Eckfrequenz und dem Serienwiderstand am Eingang gegen Rauschen. |
| Bandbreite aus dem GBW | Bandbreite einer Stufe aus dem Verstärkungs-Bandbreite-Produkt und der Signalverstärkung, invertierend oder nichtinvertierend. |
| Slew-Rate und Leistungsbandbreite | Höchste Sinusfrequenz bei gegebener Amplitude, bevor die Anstiegsrate begrenzt. Je zwei der Größen Slew-Rate, Amplitude und Frequenz ergeben die dritte. |

**Grenzen.** Die Bandbreite aus dem GBW rechnet mit der Rauschverstärkung: Eine invertierende Stufe hat die Rauschverstärkung G + 1, eine invertierende Verstärkung von −1 hat also nur die halbe GBW als Bandbreite. Der Differenzierer braucht seinen Serienwiderstand am Eingang, denn ohne ihn ist die Schaltung instabil, und die höchste Signalfrequenz muss mindestens 3,5-mal unter seiner Eckfrequenz f_1 bleiben.

### Timer

| Rechner | Was er macht |
|---------|--------------|
| NE555 astabil (Oszillator) | Frequenz, Highzeit, Lowzeit und Tastverhältnis des NE555-Oszillators. Bestimmt auch beide Widerstände aus Frequenz, Tastverhältnis und Kondensator. |
| NE555 monostabil (Monoflop) | Impulsbreite des NE555-Monoflops. Löst nach Widerstand, Kondensator oder Breite auf. |
| Quarz-Lastkondensatoren | Die beiden Lastkondensatoren eines Quarzes in einer Pierce-Schaltung, mit dem nächsten Normwert. |
| Frequenz, Periodendauer und Tastverhältnis | Rechnet zwischen Frequenz, Periodendauer, Tastverhältnis, Highzeit und Lowzeit eines Rechtecksignals um. |
| PWM-Mittelwert | Mittel- und Effektivwert eines PWM-Signals aus Tastverhältnis und den beiden Pegeln. |
| Quarzabweichung (ppm ↔ s/Tag) | Rechnet eine Quarztoleranz in ppm in Sekunden je Tag, je 30 und 365 Tage und in einen Frequenzfehler um. |
| AVR-Timer-Vergleichswert (CTC) | Vergleichswert OCR und die tatsächliche Frequenz eines AVR-Timers im CTC-Modus; der Vorteiler wird automatisch gewählt. |

**Grenzen.** Der AVR-Timer setzt voraus, dass der Timertakt der I/O-Takt ist und dass sich OCR während des Laufs nicht ändert. Das Ergebnis der Quarzabweichung ist ein Betrag: Das Vorzeichen des Fehlers bleibt nicht erhalten, und Temperatur, Alterung und Lastkapazität sind nicht berücksichtigt.

### HF

| Rechner | Was er macht |
|---------|--------------|
| Wellenlänge | Rechnet zwischen Frequenz, Verkürzungsfaktor und Wellenlänge um, mit halber und viertel Wellenlänge. |
| Länge des Halbwellendipols | Länge eines Halbwellendipols mit Verkürzungsfaktor, dazu die Viertelwellenlänge. |
| Mikrostrip-Impedanz | Wellenwiderstand einer Mikrostrip-Leitung auf der Leiterplatte aus ihrer Geometrie und ε_r. |
| Stripline-Impedanz (symmetrisch) | Wellenwiderstand einer symmetrischen Stripline, also einer Leiterbahn zwischen zwei Flächen, aus Breite, Flächenabstand, Kupferdicke und ε_r. Vier der fünf Werte ergeben den fünften. |
| Differenzielle Mikrostrip-Impedanz | Differenzielle Impedanz zweier gekoppelter Mikrostrip-Leiterbahnen aus Breite, Abstand zwischen ihnen, Höhe über der Fläche, Kupferdicke und ε_r. Eine empirische Näherung mit etwa ±10 % Abweichung. |
| Wellenwiderstand eines Koaxialkabels | Wellenwiderstand aus den Durchmessern und ε_r, dazu der Verkürzungsfaktor. |
| SWR und Rückflussdämpfung | Rechnet zwischen SWR, Reflexionsfaktor und Rückflussdämpfung um, mit der reflektierten Leistung. |
| HF-Leistung und -Spannung (dBm, dBµV) | Leistung, Spannung und Widerstand einer Sinusschwingung, mit den Pegeln in dBm und dBµV. |
| Freiraumdämpfung | Dämpfung einer Funkstrecke aus Abstand und Frequenz, oder Abstand bzw. Frequenz für eine vorgegebene Dämpfung. |
| Skin-Tiefe (Eindringtiefe) | Skin-Tiefe von Kupfer, Silber, Gold oder Aluminium bei einer Frequenz, mit dem Oberflächenwiderstand. |
| Thermisches Rauschen (Johnson) | Rauschspannung, Rauschstrom, Rauschdichte und verfügbare Rauschleistung eines Widerstands bei Temperatur und Bandbreite. |
| L-Anpassnetzwerk | L- und C-Werte eines Netzwerks aus zwei Blindelementen, das zwei Widerstände bei einer Frequenz anpasst. |
| EIRP und ERP | Effektive isotrope und effektive Strahlungsleistung aus Senderleistung, Leitungsdämpfung und Antennengewinn. |
| Koax-Stichleitung / elektrische Länge | Mechanische Länge einer Koaxleitung für eine elektrische Länge bei einer Frequenz, aus dem Verkürzungsfaktor. |
| Gesamtrauschzahl (Friis) | Gesamtrauschzahl und äquivalente Rauschtemperatur von drei hintereinandergeschalteten Stufen. |

**Grenzen.** Das L-Anpassnetzwerk gilt für rein ohmsche Quelle und Last bei einer Frequenz. Ist R_S größer als R_L, muss das Netzwerk gespiegelt werden: Das Längselement liegt an R_L, das Querelement parallel zu R_S. Seine Bandbreite ist nicht f / Q. EIRP und ERP sind Rechtsgrößen, daher prüfen, auf welche der beiden sich ein Grenzwert bezieht. Der Verkürzungsfaktor eines Schaumkabels steht im Kabeldatenblatt, und die Länge der Koax-Stichleitung stimmt nur bei einer Frequenz. Das thermische Rauschen rechnet mit B als Rauschbandbreite, nicht mit der −3-dB-Frequenz. Die differenzielle Mikrostrip-Impedanz ist eine empirische Näherung mit Fehlern von bis zu etwa ±10 %. Der Stripline-Rechner warnt, wenn die Leiterbahn für den Flächenabstand zu breit ist (w/(b − t) von 0,5 oder mehr) oder das Kupfer dafür zu dick (t/b von 0,25 oder mehr).

### Digital

| Rechner | Was er macht |
|---------|--------------|
| ADC (Spannung → Code) | Ausgangscode eines idealen N-Bit-Wandlers, dezimal, hexadezimal und binär. |
| DAC (Code → Spannung) | Ausgangsspannung eines idealen DAC für einen Code, oder der nächste Code für eine gewünschte Spannung. |
| I²C-Pull-up-Widerstände | Kleinster und größter Pull-up-Widerstand für einen Bus, mit den nächsten Normwerten. |
| Pegelwandler (Spannungsteiler) | Teiler von 5 V auf 3,3 V für eine Übertragungsrichtung, geprüft gegen die High-Schwelle des Empfängers. |
| Logikpegel-Verträglichkeit | Störabstand HIGH und LOW zwischen einer Treiber- und einer Empfängerfamilie, aus ihren Ausgangs- und Eingangspegeln. Wähle die beiden Familien; der Rechner hat keine Eingabefelder. |
| UART-Baudratenfehler | Teiler und Baudratenfehler aus Takt und gewünschter Baudrate, bei 16- oder 8-facher Abtastung. |
| Zahlensysteme (dec, hex, bin, oct) | Eine ganze Zahl, dezimal, hexadezimal, binär und oktal angezeigt. |
| Bits und Wertebereich | Der größte vorzeichenlose Wert einer Bitzahl, ihr Bereich im Zweierkomplement und die Anzahl der verschiedenen Werte, oder die Bits, die für einen größten Wert nötig sind. |
| RC-Entprellung | Verzögerung eines RC-Glieds vor einem Schmitt-Trigger-Eingang, aus Widerstand, Kondensator, Versorgungsspannung und Schwelle. |
| Übertragungsdauer | Zeit für das Senden einer Datenmenge bei einer Leitungsrate, mit dem Rahmen einer UART-Leitung 8N1 oder 8E1/8N2, und die Nettorate. |

**Keine Eingabefelder.** Der Rechner Logikpegel-Verträglichkeit hat keine Eingabefelder. Wähle die Familie des Treibers (Ausgang) und die des Empfängers (Eingang), und er zeigt die Störabstände. Die Werte stammen aus den Datenblättern der gewählten Familien; prüfe das Datenblatt deiner genauen Bauteile.

**Grenzen.** Die RC-Entprellung braucht einen Eingang mit Hysterese, also einen Schmitt-Trigger; ein gewöhnlicher Logikeingang liefert bei einer langsamen RC-Flanke kein definiertes Ergebnis. Die Übertragungsdauer ist eine Untergrenze, denn Protokoll-Overhead, Pausen und Wiederholungen machen eine reale Übertragung langsamer. Binäre und dezimale Präfixe unterscheiden sich: 1 MiB sind 4,86 % mehr als 1 MB.

### Leitungen & PCB

| Rechner | Was er macht |
|---------|--------------|
| Leiterbahnbreite (IPC-2221) | Breite, Strom oder Temperaturanstieg einer Kupfer-Leiterbahn auf Außen- oder Innenlage. |
| Leiterbahnwiderstand | Widerstand, Spannungsfall und Verlustleistung einer Kupfer-Leiterbahn. Löst auch nach Länge, Breite oder Dicke auf. |
| Strombelastbarkeit einer Durchkontaktierung | Kupferquerschnitt, Widerstand und Strom einer durchkontaktierten Via. |
| AWG-Umrechnung (Drahtdurchmesser und Querschnitt) | Rechnet Drahtdurchmesser und Querschnitt zwischen AWG, mm, mil, Zoll, kcmil und mil² um. |
| Kabelquerschnitt bestimmen | Bestimmt aus den Kabel-Belastbarkeitstabellen den kleinsten Normquerschnitt für einen Betriebsstrom, mit Umrechnungsfaktor für die Umgebungstemperatur und Häufungsfaktor der gewählten Verlegeart. Die Ergebniszeile ist in der Tabelle hervorgehoben. |
| Leiterabstand auf der Leiterplatte bestimmen (IPC-2221) | Bestimmt den Mindestabstand der Leiter für eine Spannung aus Tabelle 6-1 von IPC-2221B oder IPC-2221C, einschließlich der Regel je Volt über 500 V. Das Band des Ergebnisses ist in der Tabelle hervorgehoben. |

### Sensoren

| Rechner | Was er macht |
|---------|--------------|
| NTC-Thermistor (B-Gleichung) | Widerstand eines NTC-Thermistors bei einer Temperatur aus seinem B-Wert, oder die Temperatur aus einem gemessenen Widerstand. |
| NTC-Spannungsteiler | Ausgangsspannung eines Teilers mit NTC und festem Widerstand, die Temperatur aus einer gemessenen Spannung und die Leistung im NTC. |
| Pt100/Pt1000-Widerstandsthermometer (IEC 60751) | Widerstand eines Pt100 oder Pt1000 bei einer Temperatur, oder die Temperatur aus einem gemessenen Widerstand. |
| 4–20-mA-Stromschleife | Schleifenstrom und Prozent der Spanne für einen Wert in seinem Messbereich, dazu Spannung und Leistung an der Bürde. |
| Strommessung mit Shunt | Spannung und Leistung eines Shunt-Widerstands bei einem Strom, und die Verstärkung eines Strommessverstärkers für einen gewünschten Ausgang. |

**Grenzen.** Die NTC-Gleichung ist nur bei der Bezugstemperatur und bei der zweiten Temperatur genau, die B festlegt. B ist nicht konstant, und das Modell ist für den Beispielwerkstoff etwa zwischen 0 und 100 °C am besten. Die Temperatur des Pt100/Pt1000 gilt von −200 °C bis +850 °C und nur für Platin nach IEC 60751; unter 0 °C rechnet der Rechner mit der vollen Gleichung einschließlich des Terms vierter Ordnung. Ein Zweileiteranschluss addiert den Leitungswiderstand, bei einem Pt100 etwa 2,6 °C je Ohm. Ein Tabellenwiderstand, auf 0,01 Ω gerundet, liefert die Temperatur nur auf etwa ±0,013 °C genau. Die 4–20-mA-Stromschleife meldet einen Strom außerhalb von 4 bis 20 mA als Unter- oder Überschreitung des Messbereichs oder als Fehler. Ein Shunt im Milliohm-Bereich braucht Vierleiteranschluss (Kelvin), und sein Ausgang muss beim Maximalstrom im Bereich des Verstärkers bleiben.

### Antriebe & Motoren

| Rechner | Was er macht |
|---------|--------------|
| Schrittmotor: Schritte pro mm | Schritte je Millimeter Verfahrweg aus den Schritten je Umdrehung, dem Mikroschrittfaktor und dem Weg je Umdrehung eines Riemens oder einer Spindel. |
| Motor: Drehmoment, Drehzahl, Leistung | Mechanische Leistung aus Drehmoment und Drehzahl, oder das Drehmoment bzw. die Drehzahl aus den beiden anderen. |

**Grenzen.** Der Schrittmotor braucht bei einer Gewindespindel die Steigung (Teilung mal Gangzahl), nicht die Teilung: Bei einer viergängigen T8-Spindel wäre das Ergebnis mit 2 mm statt 8 mm viermal zu hoch. Eine Getriebestufe, Riemendehnung, Spiel und Gewindefehler sind nicht berücksichtigt; eine Getriebestufe rechnet man mit dem Übersetzungsverhältnis dazu. Beim Rechner Motor müssen Drehmoment und Drehzahl an derselben Stelle der Welle gelten; hinter einem Getriebe die Abtriebswerte und den Wirkungsgrad des Getriebes einsetzen. Die Nennleistung auf dem Typenschild ist die Wellenleistung, nicht die elektrische Aufnahme.

## Tabellen

Die Kategorie **Tabellen** enthält 55 Nachschlagetabellen. 45 sind aus Normen und veröffentlichten Quellen übertragen. 4 erzeugt ECalc aus Formeln: die AWG-Leitergrößen, die Leiterbahnbreite nach IPC-2221 und die beiden E-Reihen-Tabellen. Die übrigen 6 sind Ersatztypen-Vergleiche von Bauteilen, eigene Auswertungen der Datenblätter (siehe [Kenndaten und Ersatztypen](#kenndaten-und-ersatztypen)). Öffne eine Tabelle aus der Kategorie. Die Liste ist in die Gruppen **Leiter und Kabel**, **Bauteile**, **Werkstoffe** und **Allgemein** gegliedert.

Auf der Tabellenseite:

- **Filter:** Tippe ins Filterfeld oder drücke `/`, um dorthin zu springen. Der Filter behält die Zeilen, in denen eine sichtbare Zelle den Text enthält.
- **Sortieren:** Klicke auf eine Spaltenüberschrift, um die Zeilen aufsteigend oder absteigend zu sortieren oder zurück in die Reihenfolge der Tabelle. Leere Zellen stehen immer am Ende.
- **Einheiten:** Jede Spalte hat ihr eigenes Einheiten-Auswahlfeld mit den Einheiten, die zu ihr passen (ein Querschnitt lässt sich als mm², kcmil oder AWG zeigen). ECalc merkt sich deine Wahl für diese Spalte dieser Tabelle.
- **Stellen:** Die Zahlen einer aus einer Norm übernommenen Tabelle erscheinen mit allen Stellen, mit denen sie angegeben sind (434,79 MHz, 2,4835 GHz), unabhängig von der Einstellung der signifikanten Stellen; die Einstellung gilt für die berechneten Tabellen (AWG, IPC-2221-Breiten, E24 und E192) und für einen Wert, den du in eine andere Einheit umrechnest.
- **Leere Spalten:** Eine Spalte ohne einen einzigen Wert ist ausgeblendet. Die Zeile unter der Tabelle nennt, wie viele Spalten ausgeblendet sind: „Ausgeblendete Spalten ohne geprüfte Daten: N“.
- **Tabelle kopieren:** Kopiert die sichtbaren Zeilen in den angezeigten Einheiten als tabulatorgetrennten Text, den du in eine Tabellenkalkulation einfügen kannst.
- **Banner und Hinweise:** Eine Tabelle mit Richtwerten zeigt ein Banner: Die Werte sind Richtwerte aus der genannten Quelle, maßgeblich ist die Norm selbst. Eine Tabelle mit Netzinstallationsdaten zeigt einen Netzhinweis: Die geltenden nationalen Vorschriften entscheiden, und die Installation gehört in die Hand einer Elektrofachkraft. Jede Tabelle nennt ihre Quelle und zeigt ihre Anmerkungen.
- **Symbole:** Eine Spalte mit Schaltzeichen zeichnet jedes Zeichen zweimal, im IEC- und im ANSI-Stil, nebeneinander. Die Tabelle zeigt immer beide, unabhängig von der Einstellung **Schaltsymbole**; diese Einstellung ändert nur die Zeichnungen der Rechner.
- **Finder:** Zwei Rechner wählen eine Zeile einer Tabelle aus: der **Kabelquerschnitt bestimmen** und der **Leiterabstand auf der Leiterplatte bestimmen (IPC-2221)**. Ihre Karte steht auf der Tabellenseite, zeigt die noch freien Eingaben und blendet die feste Auswahl des Finders aus. Die Zeile zum Ergebnis ist hervorgehoben und ins Blickfeld gescrollt; die Hervorhebung wandert, wenn du die Eingaben änderst. Liegen die Eingaben außerhalb der geprüften Daten, zeigt der Finder die Warnung „Not covered by the verified data“ und hebt keine Zeile hervor. Warnungen und Fehlermeldungen kommen aus dem Rechenkern und bleiben in jeder Sprache englisch.

### Leiter und Kabel

| Tabelle | Was sie zeigt |
|---------|---------------|
| Strombelastbarkeit von Kabeln, Kupfer, PVC (70 °C) | Strombelastbarkeit von Kupferkabeln mit PVC-Isolierung für die Verlegearten A1 bis F. |
| Strombelastbarkeit von Kabeln, Kupfer, VPE/EPR (90 °C) | Strombelastbarkeit von Kupferkabeln mit VPE- oder EPR-Isolierung (90 °C). |
| Strombelastbarkeit von Kabeln, Aluminium, PVC (70 °C) | Strombelastbarkeit von Aluminiumkabeln von 16 bis 240 mm² mit PVC-Isolierung; nur die bestätigten Zellen sind gefüllt. |
| Strombelastbarkeit von Kabeln, Aluminium, VPE/EPR (90 °C) | Strombelastbarkeit von Aluminiumkabeln von 16 bis 240 mm² mit VPE- oder EPR-Isolierung; nur die bestätigten Zellen sind gefüllt. |
| Umrechnungsfaktoren Umgebungstemperatur (Kabel in Luft) | Umrechnungsfaktoren für Umgebungstemperaturen von 10 bis 85 °C. |
| Häufungsfaktoren für Kabel | Reduktionsfaktoren für 1 bis 20 Stromkreise in einer Gruppe, nach Anordnung. |
| Umrechnungsfaktoren für vieladrige Leitungen | Faktoren für Kabel und Leitungen bis 10 mm² mit mehr als drei belasteten Adern. |
| Strombelastbarkeit flexibler Leitungen (DIN VDE 0298-4) | Strombelastbarkeit flexibler Kupferleitungen von 0,5 bis 400 mm² nach Leitungstyp. |
| NEC-Strombelastbarkeit nach AWG (Tabelle 310.16) | Zulässige Strombelastbarkeit von Kupfer- und Aluminiumleitern von 18 AWG bis 500 kcmil bei 60, 75 und 90 °C. |
| Normquerschnitte von Leitern (IEC 60228) | Die Normquerschnitte von 0,5 bis 2500 mm² mit dem höchstzulässigen Gleichstromwiderstand je km. |
| Leiterabstände auf Leiterplatten nach Spannung (IPC-2221B) | Mindestabstand zwischen Leitern auf einer Leiterplatte je Spannungsband. Funktionsabstand, keine Schutztrennung. |
| Leiterabstände auf Leiterplatten nach Spannung (IPC-2221C) | Die überarbeitete Tabelle IPC-2221C (Dezember 2023). Funktionsabstand, keine Schutztrennung. |
| Kupferauflage und Dicke bei Leiterplatten | Kupferauflage in oz/ft² von 1/4 bis 4 oz, mit dem Flächengewicht und der Dicke nach vier Konventionen. |
| AWG-Leitergrößen | Erzeugt: die AWG-Größen von 4/0 bis 40 nach der AWG-Formel der ASTM B258. |
| Leiterbahnbreite (IPC-2221) | Erzeugt: Leiterbahnbreiten für ein Raster aus Strömen, Außen- und Innenlagen, Kupferdicken und Temperaturanstiegen. |

### Bauteile

| Tabelle | Was sie zeigt |
|---------|---------------|
| SMD-Chip-Bauformen (Widerstände, Kondensatoren) | EIA- und metrische Baugrößencodes von 01005 bis 2512 mit Körpergröße sowie typischer Leistung und Spannung von Chipwiderständen. |
| Keramikkondensator-Dielektrika (C0G, X7R …) | Temperaturbereich und Kapazitätsverhalten von C0G, X8R, X7R, X7S, X7T, X6S, X5R und Y5V. |
| Sicherungs-Kennlinien (FF, F, M, T, TT) | Die Kennbuchstaben von Feinsicherungen mit ihrer Trägheitsfolge und, für F und T, der Schmelzzeit beim 10-fachen Nennstrom. |
| Schmelzzeiten von Sicherungen (IEC 60127-2, 5×20 mm) | Minimale und maximale Schmelzzeit von 5×20-mm-Sicherungen beim 1,5- bis 10-fachen Nennstrom. |
| Bauformen von Feinsicherungen (5×20, 6,3×32, TR5) | Körperdurchmesser, Länge und Anschlussraster der drei gängigen Bauformen. |
| Batteriechemien (Spannungen und Energiedichte) | Nenn- und Entladeschlussspannung je Zelle sowie die spezifische Energie gängiger Chemien. |
| Batteriegrößen (AA, 18650, CR2032 …) | IEC- und ANSI-Bezeichnungen, Abmessungen und Nennspannung gängiger Zellen. |
| Hohlstecker (DC-Koaxialstecker) | Außen- und Innendurchmesser, Mittelstift, Spannungsklasse und Bemessungsstrom gängiger Gleichstromstecker. |
| Kfz-Flachsicherungen: Nennströme und Farben | Nennstrom und Gehäusefarbe von Kfz-Flachsicherungen: 13 Nennströme von 1 bis 40 A im Farbcode der Formate Micro2, Micro3, Mini mit niedriger Bauhöhe, Mini und Standard (ATO, ATC, ATOF), dazu 10 Nennströme von 20 bis 100 A im MAXI-Format, dessen Farben abweichen. |
| Logikpegel umsetzen: Verfahren und Bausteine | Zehn Wege, Logiksignale zweier Spannungen zu verbinden, etwa 3,3 V und 5 V: Widerstandsteiler, Vorwiderstand, diskreter MOSFET, Pass-Gate- und Auto-Richtungs-Übersetzer, richtungsgesteuerte Puffer mit zwei Versorgungsspannungen und Puffer mit einer Versorgung, mit der jeweils unterstützten Richtung, der Eignung für Open-Drain- und Push-Pull-Signale und der vom Hersteller angegebenen höchsten Datenrate. |
| Normwerte E3 bis E24 | Erzeugt: die Werte nach IEC 60063 mit der Reihe, zu der jeder Wert gehört. |
| Normwerte E48 bis E192 | Erzeugt: dasselbe für E48 bis E192. |

### Werkstoffe

| Tabelle | Was sie zeigt |
|---------|---------------|
| Spezifischer Widerstand von Leiter- und Widerstandswerkstoffen | Spezifischer Widerstand bei 20 °C und Temperaturkoeffizient von 22 Werkstoffen, mit der Streuung zwischen den Quellen. |
| Permittivitätszahl und Verlustfaktor von Dielektrika | εr und tan δ von 14 Stoffen (Leiterplatten-Basismaterialien, Kabelisolierstoffe, Luft, Glas und Aluminiumoxid), jeweils mit Messfrequenz. |
| Thermoelement-Typen (IEC 60584) | Die acht genormten Typen B, E, J, K, N, R, S und T mit Werkstoffen, Toleranzklassen, Spannungen und Leitungsfarben. |
| Lotlegierungen | Sieben gebräuchliche Weichlote mit ISO-9453-Nummern, Solidus und Liquidus sowie typischer Verwendung. |

### Allgemein

| Tabelle | Was sie zeigt |
|---------|---------------|
| SI-Vorsätze | Die 24 Vorsätze von Quetta bis Quekto mit Zeichen und Faktor. |
| SI-Einheiten | Die sieben Basiseinheiten, die benannten Einheiten und die gängigen abgeleiteten Einheiten mit ihrer Darstellung in Basiseinheiten. |
| Physikalische Konstanten | 30 Konstanten für die Elektronik mit dem CODATA-2022-Wert, der Unsicherheit und der Einheit. |
| Griechisches Alphabet | Die 24 Buchstaben mit Varianten, Namen und typischer Verwendung als Formelzeichen. |
| IP-Schutzarten (IEC 60529) | Die Kennziffern des IP-Codes für feste Körper und Wasser, mit ihrer Bedeutung. |
| Schutzklassen (IEC 61140) | Schutzklassen 0, I, II und III gegen elektrischen Schlag, mit Schutzprinzip und Kennzeichnung. |
| Netzspannung, Frequenz und Steckertypen nach Land | Nennspannung, Frequenz und Steckertypen von 48 Ländern. Richtwerte. |
| ISM- und SRD-Bänder | Die ITU-ISM-Bänder und die EU-SRD-Bänder mit Grenzen, Leistung und Tastgrad. |
| LoRaWAN-Kanalpläne (EU868, US915, AS923) | Standardkanäle sowie RX2- und Beacon-Einstellungen der regionalen Pläne. |
| WLAN-Kanäle 2,4 und 5 GHz | Mittenfrequenzen, Kanalgrenzen und Verfügbarkeit in Deutschland/EU und den USA. |
| Amateurfunkbänder in Deutschland (AFuV) | Die 45 Frequenzbereiche der AFuV-Anlage 1 mit Status und Höchstleistung je Klasse. |
| Logikpegel | Eingangs- und Ausgangsspannungen, Ströme und Schaltschwellen von TTL- und CMOS-Familien. |
| Signalpegel von RS-232, RS-485 und LVDS | Treiber- und Empfängerspannungen, Schwellen, Lasten und Abschlüsse. |
| ASCII-Tabelle | Die Codes 0 bis 127 dezimal und hexadezimal, mit Zeichen oder Steuerzeichenname. |
| Aderfarben (IEC/DE und US-NEC) | Leiterfarben für L1, L2, L3, N und PE in Deutschland und der EU sowie für die geerdeten und ungeerdeten Leiter in den USA. |
| Twisted-Pair-Kabelkategorien (Cat 5 … Cat 8) | Die Kategorien mit ihrer Klasse nach ISO/IEC 11801, der Frequenz, bis zu der sie spezifiziert sind, der Kanallänge und den BASE-T-Ethernet-Varianten, die über jede laufen. |
| USB-Versionen und Geschwindigkeiten | Die USB-Datenmodi von Low-Speed (1,5 Mbit/s) bis USB4 Version 2.0 (80 und 120 Gbit/s), mit ihren Namen, Signalisierungsraten, Lanes, Leitungscode, Steckverbindern und dem Jahr der ersten Spezifikation. |
| Schaltzeichen (IEC und ANSI) | Die 25 Schaltzeichen der ECalc-eigenen Bibliothek, nebeneinander im IEC- und im ANSI-Stil, mit der IEC-617-Nummer, soweit gelesen, und den Unterschieden zwischen den beiden Normen. |

## Bauteilcodes

Die Kategorie **Bauteilcodes** liest Kennzeichnungen von Bauteilen und schreibt sie aus einem Wert. Es gibt eine Seite je Codeart:

- **Widerstands-Farbcode** und **Spulen-Farbcode**: die Farbringe. Klicke auf einen Ring, um seine Farbe im Menü zu wählen, oder bediene die Seite mit der Tastatur: Tab führt zu einem Ring, Eingabe, Leertaste oder Pfeil nach unten öffnet sein Menü, mit den Pfeiltasten wählst du die Farben, Eingabe übernimmt eine Farbe und Escape schließt das Menü. Die Seite zeigt den Wert, die Toleranz und bei Widerständen mit sechs Ringen den Temperaturkoeffizienten sowie den nächsten Normwert der gewählten Reihe. Spulen haben vier oder fünf Ringe.
- **SMD-Widerstandscodes**: der Dreistellen-Code (472 ist 4,7 kΩ), der Vierstellen-Code, der EIA-96-Code (01C) und die R-Schreibweise (4R7 ist 4,7 Ω). Ein Wert, den du eingibst, zeigt seine Dreistellen-, Vierstellen- und EIA-96-Kennzeichnung.
- **SMD-Induktivitätscodes**: die dreistellige Wertkennzeichnung von Chip-Induktivitäten. Drei Ziffern sind Mikrohenry (101 ist 100 µH), R ist das Komma in Mikrohenry (4R7 ist 4,7 µH, R47 ist 0,47 µH) und N ist das Komma in Nanohenry (4N7 ist 4,7 nH, 47N ist 47 nH); N steht nie an erster Stelle. Ein vierter Buchstabe ist die Toleranz. ECalc liest die Toleranzbuchstaben C, G, H, J, K und M: C ist ±0,2 nH, die übrigen sind Prozentwerte (G ±2 %, H ±3 %, J ±5 %, K ±10 %, M ±20 %). Die Buchstaben B, D, F, N, P, S, W und Y meldet die Seite als nicht gegengeprüft, weil die Hersteller sich darin widersprechen oder nur ein Hersteller sie angibt. Jeder andere Buchstabe ist ein ungültiger Code. Viele Chip-Induktivitäten tragen gar keinen aufgedruckten Wert.
- **Kondensatorcodes**: der Pikofarad-Code (104 ist 100 nF, 4p7 ist 4,7 pF), der Toleranzbuchstabe und der Spannungscode. Eine Kennzeichnung kann bis zu drei Teile haben, zum Beispiel `104K 1H`: 100 nF, ±10 % und 50 V. Für `3F` zeigt ECalc beide Herstellerwerte an. TDK verwendet 3 kV, Murata 3,15 kV. Beide Werte lassen sich als `3F` codieren.
- **Temperaturcodes für Keramikkondensatoren**: Klasse 1 (temperaturkompensierend, zum Beispiel C0G oder NP0) mit Temperaturkoeffizient in ppm/K und Toleranz, Klasse 2 (hohe Permittivität, zum Beispiel X7R oder U2J) mit Temperaturbereich und zulässiger Kapazitätsänderung. Ein Code der Klasse 2 hat keinen eigenen Wert, deshalb zeigt die Seite dafür keine Zahl.
- **Datumscodes auf Bauteilen**: das Herstellungsdatum, das Hersteller auf ein Bauteil drucken. Vier Ziffern sind JJWW: die letzten zwei Ziffern des Jahres und die ISO-8601-Kalenderwoche, Montag bis Sonntag (`2448` ist KW 48/2024; eine KW 53 gibt es nur in manchen Jahren). Zwei Zeichen sind der Jahr/Monat-Code nach IEC 60062: ein Jahresbuchstabe aus dem 20-Jahres-Zyklus und ein Monatszeichen (1 bis 9, O für Oktober, N für November, D für Dezember). Der Buchstabencode wiederholt sich alle 20 Jahre, `J5` ist also Mai 2017, aber auch Mai 1997, 1977 und 2037; die Seite nennt die möglichen Jahre von 1970 bis 2049. Ein Datum, etwa 2026-11-27, ergibt beide Codes. Hersteller zählen die Wochen leicht unterschiedlich, deshalb kann eine gelesene Woche um eins abweichen.

Widerstandsfarben folgen IEC 60062:2016. Wo Hersteller noch eine ältere Toleranzangabe drucken, zeigt die Seite sie als Warnung. Spannungscodes sind eine Herstellerkonvention; die Seite sagt das, und das Datenblatt entscheidet. Warnungen und Fehlermeldungen kommen aus dem Rechenkern und bleiben in jeder Sprache englisch.

## Pinbelegungen

Die Kategorie **Pinbelegungen** enthält 671 Pinbelegungen von Steckverbindern, Stiftleisten, Modulen, IC-Gehäusen, Displays, Transistoren, Dioden und anderen Bauteilen mit Anschlüssen. Öffne eine Pinbelegung aus der Kategorie. Die Liste ist in die zehn Gruppen **Daten und Video**, **Audio**, **PC-Netzteil und Lüfter**, **Boards**, **Module und Sensoren**, **Displays und Anzeigen**, **Debug und Schnittstellen**, **ICs**, **Transistoren und Dioden** und **Fahrzeug und Netz** gegliedert. Die Gruppen **Displays und Anzeigen** sowie **Transistoren und Dioden** erklärt der Abschnitt [Kenndaten und Ersatztypen](#kenndaten-und-ersatztypen); die übrigen stehen am Ende dieses Abschnitts.

Eine Pinbelegungsseite zeigt:

- **Die Zeichnung:** ECalc zeichnet das Bauteil aus seiner Form und seiner Pinliste. Es ist eine Zeichnung, kein Foto.
- **Die Titelzeile:** den Namen, die Favoriten-Schaltfläche und **Pinbelegung kopieren**.
- **Variante:** eine Auswahl bei den Pinbelegungen, die Varianten haben.
- **Ansicht:** bei den Pinbelegungen mit zwei Ansichten die Wahl zwischen Stecker und Buchse. Die Bezeichnung daneben lautet **Blick auf die Steckseite**.
- **Pin-Typen:** eine Legende der Pin-Typen, die die Pinbelegung nutzt.
- **Detailfeld:** Funktion, Typ, Ader und Hinweise des gewählten Pins.
- **Pin-Tabelle:** die Spalten **Pin**, **Name**, **Funktion**, **Typ**, **Ader** und **Hinweise**. Die Spalte Ader erscheint nur, wenn ein Pin der Variante eine Aderfarbe hat.
- **Hinweise und Quelle:** unten auf der Seite die Hinweise der Pinbelegung und die Quelle, aus der sie stammt.

**Zwei Ansichten.** 114 der 671 Pinbelegungen haben die Auswahl **Ansicht**. Ihre beiden Ansichten tragen die Namen der Pinbelegung, zum Beispiel *Stecker (Kabelende)* und *Buchse (am Host oder Hub)*. Die Zeichnung zeigt die Kontakte so, wie man sie sieht, wenn man auf die Steckseite schaut, also die Seite, an der das Gegenstück ansteckt. Stecker und Buchse liegen sich beim Stecken gegenüber. Von ihren Steckseiten gesehen sind sie deshalb spiegelbildlich: links und rechts vertauschen sich. ECalc zeichnet die gezeichnete Ansicht der Pinbelegung unverändert und die andere als Spiegelbild. Zahlen und Namen bleiben lesbar, aber die Kontakte wechseln die Seite der Zeichnung. ICs haben eine feste Ansicht. Bei der 40-poligen Stiftleiste des Raspberry Pi und beim DE-9 des Waveshare-Adapters kannst Du die Ansicht wechseln.

**SOT-Gehäuse.** Die SOT-Beispiele sind von oben gezeichnet, mit der Beschriftung nach oben, wie die Datenblätter sie zeigen. Bei SOT-23 liegt Pin 1 unten links, Pin 2 unten rechts und Pin 3 allein oben. Bei SOT-223 laufen die Pins 1 bis 3 unten von links nach rechts, und die Fahne ist Pin 4 oben. Wie die TO-92-Seite listen die SOT-Seiten nur Beispiele. Sie haben eine feste Ansicht ohne Auswahl.

**Pin-Farben.** Jeder Kontakt ist in der Farbe seines Pin-Typs gefüllt. Die Legende nennt die Typen der Pinbelegung:

| Typ | Farbe | Bedeutung |
|-----|-------|-----------|
| Versorgung | rot | Eine Versorgungsspannung, zum Beispiel VBUS oder +5 V |
| Masse | dunkles Blaugrau | Die Rück- oder Erdleitung, GND |
| Signal | Bernstein | Eine Steuer-, Status- oder analoge Leitung, zum Beispiel ein Audiokanal, ein Reset oder das Drehzahlsignal eines Lüfters |
| Daten | blau | Eine Leitung einer Datenverbindung, zum Beispiel die USB-Leitungen D+ und D- |
| Allzweck-I/O | grün | Ein Pin, den der Nutzer programmiert, zum Beispiel ein GPIO-Pin eines Boards |
| Nicht belegt | grau | Ein Pin, der nicht angeschlossen oder reserviert ist, oder eine Codierposition ohne Stift |

**Aderfarben.** Eine Aderfarbe steht nur dort, wo ein Standard oder eine Anleitung sie nennt, zum Beispiel bei USB Type-A, RJ45, ATX, FTDI, Qwiic, Grove und dem Servokabel. Manche Kabel weichen von diesen Farben ab. Die Hinweise zur ATX-Belegung sagen, dass man nach der Position geht, nicht nach der Farbe.

**Varianten.** 66 Pinbelegungen haben Varianten. RJ45 (8P8C) hat T568A und T568B, die sich nur in den Aderfarben des grünen und des orangen Paars unterscheiden. Die 3,5-mm-Headset-Klinke (TRRS) hat CTIA (AHJ) und OMTP. DisplayPort hat die Quellseite (Ausgang) und die Senkenseite (Monitoreingang), die die Pins 1 bis 12 anders nummerieren. Die 6,35-mm-Klinke hat die Varianten symmetrisch mono, unsymmetrisch Stereo und Insert. Die D-Sub-25-Buchse hat die Varianten paralleler Port (IEEE 1284, PC-Seite) und RS-232. RJ11 / RJ12 hat RJ11 (6P4C, Positionen 2 bis 5) und RJ12 (6P6C), und die microSD-Karte hat den SD-Modus und den SPI-Modus. TO-92: Beispiele hat dreizehn Bauteilbeispiele: BC337, BC547, BC557, PN2222A, 2N3904, 2N3906, 2N7000, BS170, LM35, 78L05, TL431, DS18B20 und TMP36. SOT-23: Beispiele hat vier (BC847, MMBT3904, 2N7002 und BSS84), SOT-223: Beispiele hat zwei (LM1117 und BCP56). Zwei dieser Beispiele sind Fallen. Der BS170 ist umgekehrt belegt wie der 2N7000: Drain links, Source rechts. Der DS18B20 hat Masse links und die Versorgung rechts, umgekehrt zum LM35. Die zwölf Varianten der neuen Pinbelegungen sind: der LOLIN C3 mini in V2.1.0 (mit RGB-LED) und V1.0.0 (mit blauer LED), bei dem die Belegung von GPIO0 bis GPIO3 an J2 abweicht; der ST-Link-V2-Nachbau mit dem Aufdruck RST / SWDIO oder RST / SWCLK in der ersten Reihe; das 0,96-Zoll-OLED-Modul mit I2C, mit VCC und GND in beiden Reihenfolgen; das Nokia-5110-LCD in der Reihenfolge RST-first und VCC-first; die 7-Segment-Anzeigen mit einer und mit vier Stellen sowie die LED-Matrix 8×8 1088AS und 1088BS, jeweils mit gemeinsamer Kathode oder gemeinsamer Anode (bei der Matrix mit Zeilenkathoden oder Zeilenanoden); die Schrittmotortreiber A4988, DRV8825 und TMC2208; der TB6612FNG in der SparkFun- und in der Pololu-Anordnung; das DHT11-Modul mit dem Aufdruck + OUT - oder das KY-015; der MQ-2 als blaue Platine oder als Joy-IT SEN-MQ2; und die Module ESP32-WROOM-32E und ESP32-WROOM-32D, deren Pads 17 bis 22 sich unterscheiden.

**Pin-kompatible Bauteile.** Manche Bauteile haben dieselbe Belegung wie ein aufgeführter Eintrag. Sie stehen in den Hinweisen dieses Eintrags, nicht als eigener Eintrag, und die Suche findet sie über ihren Namen: der TLC555 am NE555 (in den 8-poligen Gehäusen), der TL072 und der NE5532 am LM358 (in den 8-poligen Gehäusen), der MAX3232 am MAX232 und der AMS1117 mit denselben Anschlüssen 1 bis 3 wie der LM1117 in SOT-223. Der TMP36 hat eine eigene Variante auf der Seite TO-92: Beispiele. Lies die Hinweise, bevor du ein Bauteil ersetzt: Das Datenblatt des AMS1117 sagt nicht, womit seine Fahne im SOT-223 verbunden ist; prüfe die Fahne am Bauteil.

**Zeigen, anklicken, filtern.** Wenn du auf einen Kontakt in der Zeichnung oder auf eine Zeile der Tabelle zeigst, werden beide hervorgehoben, und ein Kontakt zeigt dabei seine Details im Detailfeld. Ein Klick wählt den Pin: seine Details bleiben im Detailfeld stehen, und seine Zeile wird ins Blickfeld gerollt. Ein zweiter Klick hebt die Auswahl auf. Die Zeichnung reagiert nur auf den Zeiger; mit der Tastatur nutzt du die Pin-Schaltfläche am Anfang jeder Zeile. Das Filterfeld über der Tabelle sucht in Pin-Nummer, Name, Funktion, Typname, Aderfarbe und Hinweisen. Nicht passende Pins werden in der Zeichnung abgeblendet, und ihre Zeilen werden ausgeblendet. `/` springt ins Filterfeld, Escape leert es.

**Pinbelegung kopieren** kopiert die Zeilen, die nach dem Filter zu sehen sind, für die gewählte Variante. Der Text ist tabulatorgetrennt und beginnt mit einer Kopfzeile, sodass du ihn in eine Tabellenkalkulation einfügen kannst. ECalc merkt sich Variante und Ansicht jeder Pinbelegung im Browser, zusammen mit den übrigen Einstellungen.

**Prüfe die Ansicht, bevor du etwas verdrahtest.** Ein Anschluss, von der anderen Seite gesehen, ist spiegelverkehrt. Ein gespiegelter Anschluss ist der typische Fehler: links und rechts vertauschen sich, und Pin 1 liegt am anderen Ende seiner Reihe. Prüfe, welche Ansicht du siehst und ob sie die Steckseite des Teils zeigt, an dem du verdrahtest. Nachbauten können von der Zeichnung abweichen; der Eintrag NodeMCU sagt das und bittet, vor dem Verdrahten mit dem Aufdruck der Platine zu vergleichen. Die TO-92- und SOT-Seiten listen nur Beispiele. Die Pinfolge hängt vom Bauteil und vom Hersteller ab, prüfe also das Datenblatt deines genauen Bauteils.

**Näherungen.** Die Winkel der 13-poligen Anhängersteckdose liegen innerhalb von etwa 7 Grad der Zeichnung des Herstellers; die Kontaktnummern sind exakt. Die Winkel des Typ-2-Steckers sind aus einer kleinen Zeichnung gerundet (etwa 5 Grad). Die vier Sideband-Kontakte S1 bis S4 von 12VHPWR und 12V-2x6 sind in der Größe der Leistungskontakte gezeichnet; die echten sind kleiner.

**Nicht aufgenommen.** Diese Teile fehlen, weil ihre Belegung nicht aus einer verlässlichen Quelle geprüft werden konnte: der CEE-Stecker 2P+E und 3P+N+E (Lage von Außen- und Neutralleiter), der JST-XH-Balancerstecker, der speakON-Stecker NL4, die große SD-Karte, der Treiber ULN2803 ohne A (der ULN2803A ist enthalten), die USB-zu-TTL-Adapterplatinen mit CP2102 und mit CH340 (keine zwei lesbaren Quellen für eine Belegung), die kleinen CAN-Transceiver-Platinen, die Relaisplatine mit einem Kanal (die Quellen widersprechen sich bei Öffner und Schließer und bei der aktiven Pegellage), die Reglermodule mit AMS1117 und XL4015, das Sunton ESP32-2432S024 (die Richtung seiner Steckverbinder ist nirgends lesbar), der Digispark (die Seite des Herstellers war nicht erreichbar), der TL071 (das Datenblatt von Texas Instruments widerspricht sich, ob die Pins 1 und 5 Offset-Null oder nicht angeschlossen sind, und kein zweites Herstellerdatenblatt konnte geöffnet werden), der XR2206 (kein Herstellerdokument war erreichbar) sowie die Arduino Due und die Arduino Zero (für sie wurde keine Pinbelegung geschrieben). Der ATmega32A ist im Eintrag ATmega32 nicht genannt, weil sein Datenblatt nicht geöffnet werden konnte; der Eintrag stützt sich auf die Datenblätter des ATmega32 und des ATmega16. Der Steckverbinder P1 des Guition JC2432W328 ist nicht gezeichnet.

### Daten und Video

- USB 2.0 Type-A
- USB 3.x Type-A
- USB 2.0 Type-B
- USB Mini-B
- USB Micro-B
- USB Type-C
- HDMI Type A
- DisplayPort
- VGA (DE-15)
- RJ45 (8P8C)
- RS-232 (DE-9)
- DVI-I (Dual Link)
- SCART (21-polig)
- PS/2 (Mini-DIN 6)
- S-Video (Mini-DIN 4)
- D-Sub 25-polig
- RJ11 / RJ12 (6P4C, 6P6C)
- CAN (D-Sub 9)
- microSD-Karte

### Audio

- 3,5-mm-Klinke, Stereo (TRS)
- 3,5-mm-Headset-Klinke (TRRS)
- XLR, 3-polig (symmetrisch)
- MIDI (DIN-5, 180°)
- 6,35-mm-Klinke (1/4 Zoll), TRS
- Cinch-Stecker (RCA)
- XLR, 5-polig (DMX512)
- Eurorack-Stromversorgung, 16-polig (Doepfer A-100)

### PC-Netzteil und Lüfter

- ATX-Hauptstrom, 24-polig
- EPS12V-CPU-Strom, 8-polig
- PCIe-Strom, 6-polig (2x3)
- PCIe-Strom, 8-polig (2x4)
- SATA-Daten, 7-polig
- SATA-Strom, 15-polig
- Laufwerksstrom, 4-polig (Molex)
- Lüfter, 3-polig
- Lüfter, 4-polig PWM
- ATX12V-CPU-Strom, 4-polig
- PCIe-Strom, 12VHPWR / 12V-2x6, 16-polig (12+4)
- Frontpanel-Anschluss, 2x5
- Interner USB-2.0-Anschluss, 2x5
- Interner USB-3.x-Anschluss, 19-polig
- HD-Audio-Frontpanel-Anschluss, 2x5
- RGB-LED-Anschluss, 4-polig, 12 V
- Adressierbarer RGB-Anschluss, 3-polig, 5 V

### Boards

- Arduino Uno R3
- Arduino Nano
- ESP32-DevKitC V4
- NodeMCU DevKit 1.0 (ESP8266)
- Raspberry Pi 40-Pin-Stiftleiste
- Raspberry Pi Pico / Pico W
- Arduino Mega 2560 Rev3
- Arduino Leonardo
- Arduino Micro
- Arduino Pro Mini
- BBC micro:bit V2
- SparkFun Pro Micro
- Arduino Nano Every
- Arduino Nano 33 IoT
- Arduino Nano ESP32
- Arduino UNO R4 Minima / WiFi
- Arduino Nano 33 BLE / BLE Sense
- Arduino Nano RP2040 Connect
- Arduino MKR WiFi 1010
- ESP32-2432S028R (Cheap Yellow Display)
- ESP32-3248S035 (R/C)
- ESP32-2432S032 (R/C/N)
- Guition JC2432W328
- ESP32-2424S012 (N/C)
- ESP32-1732S019 (N/C)
- Sunton ESP32-8048S043
- Sunton ESP32-8048S070
- Sunton ESP32-8048S050
- Sunton ESP32-4827S043
- Guition JC4827W543
- DOIT ESP32 DEVKIT V1 (30-polig)
- ESP32-C3 SuperMini
- LOLIN S2 mini
- LILYGO TTGO T-Display (ESP32)
- LILYGO T-Display-S3
- Waveshare ESP32-S3-Zero
- LOLIN C3 mini
- LOLIN S3 mini
- ESP32-C6-DevKitC-1
- Heltec WiFi LoRa 32 V3
- WT32-ETH01
- M5Stack ATOM Lite
- WEMOS D1 mini
- ESP32-C3-DevKitM-1
- ESP32-S3-DevKitC-1
- ESP32-CAM
- Blue Pill (STM32F103C8)
- Waveshare RP2040-Zero
- Seeed Studio XIAO ESP32C3
- Seeed Studio XIAO ESP32S3 / Sense
- Seeed Studio XIAO RP2040
- Seeed Studio XIAO SAMD21 (Seeeduino XIAO)
- WeAct Black Pill (STM32F411 / STM32F401)
- Teensy 4.0
- Teensy 4.1
- nice!nano v2 (nRF52840)
- Adafruit HUZZAH32 ESP32 Feather
- Adafruit Feather RP2040
- Guition JC3248W535
- Guition JC8048W550
- Wireless-Tag WT32-SC01 Plus

### Module und Sensoren

- ESP-01 (ESP8266)
- Modul nRF24L01 (2×4)
- HC-SR04
- DHT22 / AM2302
- SSD1306 OLED 0.96" I2C (4-polig)
- HD44780 LCD 16×2 / 20×4 (16-polig)
- I2C-Adapter für LCD (PCF8574)
- ILI9341 SPI TFT 2.4" / 2.8" / 3.2" (14-polig)
- ST7735 SPI TFT 1.8" (8-polig)
- ST7789 IPS TFT 1.3" 240×240 (7-polig)
- WS2812B (5050)
- MAX7219-LED-Matrixmodul 8×8
- TM1637-Modul, 4-stellige 7-Segment-Anzeige (4-polig)
- SSD1306 OLED 0.96" SPI (7-polig)
- Nokia 5110 LCD (PCD8544) (8-polig)
- GC9A01 rundes IPS-TFT 1.28" (8-polig)
- Folientastatur 4×4 (8-polig)
- Waveshare e-Paper-Modul (SPI) (8-polig)
- 7-Segment-Anzeige 0.56", 1-stellig (10-polig)
- 7-Segment-Anzeige 0.56", 4-stellig (12-polig)
- LED-Matrix 8×8 1088AS / 1088BS (16-polig)
- L298N-Motortreibermodul
- Schrittmotortreiber-Modul, StepStick-Format (2×8)
- ULN2003-Schrittmotortreiberplatine (28BYJ-48)
- PCA9685 16-Kanal-PWM-/Servotreiber
- TB6612FNG-Motortreibermodul
- Relaismodul, 2 Kanäle, 5 V (Optokoppler)
- BTS7960-Motortreibermodul (IBT-2)
- DRV8833-Motortreibermodul (Pololu)
- L9110S-Motortreibermodul
- IRF520-MOSFET-Treibermodul
- MAX485-Modul (RS-485)
- MCP2515-CAN-Modul (TJA1050)
- microSD-Kartenmodul (SPI, 6-polig)
- Pegelwandler, 4 Kanäle (BSS138)
- WIZ850io (W5500)
- ENC28J60-Ethernet-Modul (2×5)
- TP4056-Lademodul (mit Schutzschaltung)
- MAX98357A-I2S-Verstärkermodul (Adafruit)
- DFPlayer Mini
- INMP441-I2S-Mikrofonmodul
- LM2596-Step-down-Modul
- MT3608-Step-up-Modul
- PCM5102A-I2S-DAC-Modul (GY-PCM5102)
- PAM8403-Verstärkermodul (2 × 3 W)
- PAM8403-Verstärkermodul mit Lautstärkeregler
- GY-521 (MPU-6050)
- GY-BME280 (4-polig, I2C)
- GY-BMP280 (6-polig)
- DHT11-Modul (3-polig)
- HC-SR501 (PIR)
- KY-040 (Drehgeber)
- ZS-042 (DS3231, RTC)
- ADS1115-Modul (10-polig)
- INA219-Modul (6-polig + Klemme)
- HX711-Modul (Wägezellenverstärker)
- VL53L0X-Modul (6-polig)
- MAX6675-Modul (Thermoelement K)
- KY-023 (Joystick)
- MQ-2-Gassensor-Modul (4-polig)
- Kapazitiver Bodenfeuchtesensor v1.2
- GY-302 (BH1750)
- Tiny RTC (DS1307)
- ACS712-Modul (3-polig + Klemme)
- GY-291 (ADXL345)
- ESP32-WROOM-32E / 32D
- ESP-12F / ESP-12E (ESP8266)
- HC-05 (ZS-040)
- RFID-RC522
- GY-NEO6MV2 (NEO-6M)
- Ra-02 (SX1278)
- SIM800L (rotes Modul)
- RFM95W / RFM96W (LoRa)
- Ebyte E32 (E32-433T20D)
- CC1101-Modul (2×4)
- PN532 NFC Module V3
- HC-06 (4-polig)

**Serielle Adapter**

Vergleiche bei Modulen die genaue Platine und die beschriftete Stiftleiste. Die Richtung von TX und RX gilt aus Sicht des angegebenen Geräts. Prüfe getrennt, welche Versorgung das Modul ausgibt und welche Logikpegel es verwendet.

- Waveshare CP2102 USB UART Board (Type A, H3)
- Waveshare FT232 USB UART Board (Type A, PORT3)
- Waveshare CH343 USB UART Board (Type A)
- SparkFun Serial Basic (CH340, J2)
- Adafruit FTDI Friend (FT232RL)
- Adafruit CP2102N / CP2104 Friend (UART)
- Adafruit CP2105 Friend (Dual UART)
- Waveshare USB TO TTL (FT232, 2×4)
- Waveshare RS232 Board (H3)
- SparkFun RS232 Shifter (JP2)
- Waveshare USB TO RS232/485/TTL (DE-9)

### Debug und Schnittstellen

- ARM JTAG (20-polig)
- Cortex Debug / SWD (10-polig)
- AVR ISP (6-polig)
- FTDI TTL-232R (6-polig)
- Qwiic / STEMMA QT
- Grove (4-polig)
- Modellbau-Servo (3-polig)
- OBD-II (SAE J1962)
- ST-Link-V2-Nachbau (10-polig)
- USBasp (10-polig, ISP)
- SparkFun FTDI Basic (6-polig)
- mikroBUS
- Pmod (2×6)

### ICs

- NE555 (DIP-8)
- LM317 (TO-220)
- L78xx (TO-220)
- LM358 (DIP-8)
- LM324 (DIP-14)
- SN74HC595 (DIP-16)
- ULN2003A (DIP-16)
- ATmega328P (DIP-28)
- TO-92: Beispiele
- PC817 (DIP-4)
- IRF540N / IRLZ44N (TO-220)
- TIP120 (TO-220)
- BT136 (TO-220)
- LM1117 (TO-220)
- SOT-23: Beispiele
- SOT-223: Beispiele
- LM393 (DIP-8)
- LM339 (DIP-14)
- LM386 (DIP-8)
- MAX232 (DIP-16)
- L293D (DIP-16)
- ATtiny85 (DIP-8)
- MCP3008 (DIP-16)
- MCP23017 (DIP-28)
- NE556 (DIP-14)
- LM741 (DIP-8)
- ULN2803A (DIP-18)
- SN75176B (DIP-8)
- 24LC32A / 24LC64 / 24LC256 (DIP-8)
- ATtiny13A (DIP-8)
- PCF8574 / PCF8574A (DIP-16)
- DS1307 (DIP-8)
- DS3231 (SO-16)
- MCP2515 (DIP-18)
- MCP2551 (DIP-8)
- W25Q32JV / W25Q64JV / W25Q128JV (SOIC-8)
- CH340G (SOP-16)
- FT232RL (SSOP-28)
- MAX7219 / MAX7221 (DIP-24)
- MCP3208 (DIP-16)
- TB6612FNG (SSOP-24)
- ATtiny24A / ATtiny44A / ATtiny84A (DIP-14)
- ATtiny2313A / ATtiny4313 (DIP-20)
- PIC16F627A / PIC16F628A / PIC16F648A (DIP-18)
- PIC12F629 / PIC12F675 (DIP-8)
- ATmega32 / ATmega16 (DIP-40)
- PIC16F874A / PIC16F877A (DIP-40)
- SN65HVD230 / SN65HVD231 (SOIC-8)
- MCP4131 / MCP4151 (DIP-8)
- PCF8591 (DIP-16)
- TM1637 (SOP-20)
- SN74HC00 (DIP-14)
- SN74HC04 (DIP-14)
- SN74HC14 (DIP-14)
- SN74HC138 (DIP-16)
- SN74HC165 (DIP-16)
- SN74HC245 (DIP-20)
- CD4017B (DIP-16)
- CD4051B (DIP-16)
- SN74HC02 (DIP-14)
- SN74HC08 (DIP-14)
- SN74HC32 (DIP-14)
- SN74HC86 (DIP-14)
- SN74HC74 (DIP-14)
- SN74HC139 (DIP-16)
- SN74HC161 / SN74HC163 (DIP-16)
- CD4011B (DIP-14)
- CD4013B (DIP-14)
- CD4511B (DIP-16)
- SN74HC164 (DIP-14)
- SN74HC573A (DIP-20)
- SN74HC244 (DIP-20)
- CD4066B / SN74HC4066 (DIP-14)
- CD74HC4067 (DIP-24)
- SN74HC125 (DIP-14)
- CD4060B (DIP-16)
- CD4040B (DIP-16)
- CD4093B (DIP-14)
- CD4081B (DIP-14)
- CD4071B (DIP-14)
- CD4069UB (DIP-14)
- SN74HC393 (DIP-14)
- SN74HC157 (DIP-16)
- SN74HC273 (DIP-20)
- SN74HC374 (DIP-20)
- SN74HC574 (DIP-20)
- SN74HC541 (DIP-20)
- CD4094B (DIP-16)
- CD4052B (DIP-16)
- CD4053B (DIP-16)
- CD4049UB / CD4050B (DIP-16)
- SN74HC193 (DIP-16)
- SN74HC151 (DIP-16)
- SN74HC153 (DIP-16)
- SN74HC148 (DIP-16)
- 74HC283 (DIP-16)
- SN74HC175 (DIP-16)
- 74HC123 (DIP-16)
- CD4026B (DIP-16)
- CD4046B (DIP-16)
- CD4047B (DIP-14)
- L79xx / LM79xx (TO-220)
- LM337 (TO-220)
- LM2596 (TO-220-5)
- TL072 / TL082 (DIP-8)
- NE5532 (DIP-8)
- LM311 (DIP-8)
- MC34063A (DIP-8)
- TL494 (DIP-16)
- UC3842 / UC3843 / UC3844 / UC3845 (DIP-8)
- IR2110 (DIP-14)
- IR2104 (DIP-8)
- 6N137 (DIP-8)
- 4N25 / 4N35 (DIP-6)
- MOC3021 / MOC3041 (DIP-6)
- TDA2030 / TDA2030A / LM1875 (Pentawatt)
- ICL7660 / ICL7660A (DIP-8)
- LM3914 (DIP-18)
- INA126 (DIP-8)
- INA128 (DIP-8)
- INA217 (DIP-8)
- LF353 (DIP-8)
- LF356 (DIP-8)
- LM13700 (DIP-16)
- LM318 (DIP-8)
- LM380 (DIP-14)
- OPA134 (DIP-8)
- OPA2134 (DIP-8)
- TL062 (DIP-8)
- TL064 (DIP-14)
- TLC272 (DIP-8)
- TLC274 (DIP-14)
- ADC0804 (DIP-20)
- ADC0832 (DIP-8)
- LM1881 (DIP-8)
- LM331 (DIP-8)
- LM567C (DIP-8)
- L293 (DIP-16)
- LM2941 (TO-220)
- LM350 (TO-220)
- LM723 (DIP-14)
- SG3524 (DIP-16)
- UCC27322 (SOIC-8)
- SN65HVD251 (SOIC-8)
- SN65HVD3082E (DIP-8)
- SN75179B (DIP-8)
- SN75188 (DIP-14)
- SN75189 (DIP-14)
- CD4007UB (DIP-14)
- CD40106B (DIP-14)
- CD4012B (DIP-14)
- CD4023B (DIP-14)
- CD4068B (DIP-14)
- CD4072B (DIP-14)
- CD4073B (DIP-14)
- CD4075B (DIP-14)
- CD4077B (DIP-14)
- CD4082B (DIP-14)
- SN74HC10 (DIP-14)
- SN74HC11 (DIP-14)
- SN74HC132 (DIP-14)
- SN74HC20 (DIP-14)
- SN74HC21 (DIP-14)
- SN74HC27 (DIP-14)
- CD4015B (DIP-16)
- CD4024B (DIP-14)
- CD4028B (DIP-16)
- CD4029B (DIP-16)
- CD4043B (DIP-16)
- CD4510B (DIP-16)
- CD4518B (DIP-16)
- CD4520B (DIP-16)
- CD4541B (DIP-14)
- SN74HC112 (DIP-16)
- SN74HC126 (DIP-14)
- SN74HC166 (DIP-16)
- SN74HC191 (DIP-16)
- SN74HC240 (DIP-20)
- SN74HC373 (DIP-20)
- SN74LS47 (DIP-16)
- SN74LS90 (DIP-14)
- SN74LS93 (DIP-14)

**Mikrocontroller und Gehäuse**

Suche nach *PIC*, *AVR*, *8051* oder *WCH*. Prüfe den vollständigen Typ und das Gehäuse. Beim CH32V003 liegt SWIO je nach Bauform an einem anderen Pin. Die QFP- und QFN-Zeichnungen zeigen den Chip von oben. Pin 1 liegt links oben neben dem Punkt. Die Nummerierung läuft gegen den Uhrzeigersinn. Angaben zum Mittelpad stehen in den Hinweisen. Die Pinliste nennt ausgewählte Alternativfunktionen. Ihre Verfügbarkeit hängt von der Konfiguration ab.

- PIC10F200 / PIC10F202 (SOT-23-6)
- PIC12F508 / PIC12F509 (DIP-8)
- PIC16F84A (DIP-18)
- PIC16F88 (DIP-18)
- PIC16F690 (DIP-20)
- PIC16F876A / PIC16F873A (DIP-28)
- PIC16F886 / PIC16F883 / PIC16F882 (DIP-28)
- PIC16F887 / PIC16F884 (DIP-40)
- PIC18F452 / PIC18F442 (DIP-40)
- PIC18F2550 / PIC18F2455 (DIP-28)
- PIC18F4550 / PIC18F4455 (DIP-40)
- PIC12F1822 (DIP-8)
- PIC16F1825 / PIC16F1824 / PIC16F1823 (DIP-14)
- PIC32MX250F128B (SPDIP-28)
- ATmega8 (DIP-28)
- ATmega1284P / ATmega644PA (DIP-40)
- ATmega328PB (TQFP-32)
- ATmega32U4 / ATmega16U4 (TQFP-44)
- ATmega128 (TQFP-64)
- ATmega2560 / ATmega1280 / ATmega640 (TQFP-100)
- ATmega4809 (DIP-40)
- ATtiny202 / ATtiny402 (SOIC-8)
- ATtiny204 / ATtiny404 (SOIC-14)
- ATtiny406 (SOIC-20)
- ATtiny1614 (SOIC-14)
- ATtiny1616 (SOIC-20)
- Intel 8051AH / 8031AH (DIP-40)
- Intel 8052AH / 8032AH (DIP-40)
- Intel 80C51BH / 80C31BH (DIP-40)
- AT89C51 (DIP-40)
- AT89C52 (DIP-40)
- AT89S51 (DIP-40)
- AT89S52 (DIP-40)
- STC89C52RC HD (DIP-40)
- AT89C2051 (DIP-20)
- N76E003AT20 (TSSOP-20)
- EFM8BB10F8G (SOIC-16)
- STC8G1K08 (SOP-8)
- STC8G1K08A (SOP-8)
- CH552G (SOP-16)
- CH552T (TSSOP-20)
- CH32V003F4P6 (TSSOP-20)
- CH32V003F4U6 (QFN-20)
- CH32V003A4M6 (SOP-16)
- CH32V003J4M6 (SOP-8)
- CH32V006F8P6 (TSSOP-20)
- CH32V203C8T6 (LQFP-48)
- CH32V203F8P6 (TSSOP-20)

**USB-UART-Brücken und RS-232-Pegelwandler**

USB-UART-Brücken arbeiten an der seriellen Seite mit Logikpegeln. Für eine RS-232-Leitung benötigen sie einen geeigneten Pegelwandler. Dessen Treiber führen von der Logik zum Kabel, die Empfänger in Gegenrichtung.

- CH340C (SOP-16)
- CH340B (SOP-16)
- CH340N (SOP-8)
- CH340E (MSOP-10)
- CH340K (ESSOP-10)
- CH343G (SOP-16)
- CH343K (ESSOP-10)
- CH343P (QFN-16)
- CH9102F (QFN-24)
- CH341A (SOP-28)
- CH341T (SSOP-20)
- CP2102 (QFN-28)
- CP2104 (QFN-24)
- CP2102N (QFN-28)
- CP2102N (QFN-24)
- CP2102N (QFN-20)
- FT230XS (SSOP-16)
- FT231XS (SSOP-20)
- PL2303HXD (SSOP-28)
- MCP2221A (DIP-14)
- MAX202 (SOIC-16)
- MAX3232E (SOIC-16)
- TRSF3232E (TSSOP-16)
- MAX3221 (TSSOP-16)
- TRSF3221E (TSSOP-16)
- MAX3238 (TSSOP-28)
- MC1488 / SN75188 (DIP-14)
- MC1489 / SN75189 (DIP-14)

**Retro-ICs**

Suche nach *retro* für Prozessoren, Schnittstellen und Spezialbausteine klassischer Heimcomputer. Beim MC6809 und MC6809E unterscheiden sich unter anderem die Taktanschlüsse. Beim Commodore SID 6581 sind die beiden Versorgungsspannungen direkt an den Pins angegeben.

- MOS 6502 (DIP-40)
- MOS 6510 (DIP-40)
- MOS 6526 CIA (DIP-40)
- MOS 6532 RIOT (DIP-40)
- MOS 6551 ACIA (DIP-28)
- MOS 6567 VIC-II (DIP-40)
- MOS 6581 SID (DIP-28)
- Motorola MC6809 (DIP-40)
- Motorola MC6809E (DIP-40)
- Motorola MC6821 PIA (DIP-40)
- Rockwell R6522 VIA (DIP-40)
- WDC W65C02S (DIP-40)
- WDC W65C816S (DIP-40)
- Zilog Z80 CPU / Z8400 (DIP-40)
- Zilog Z80 CTC / Z8430 (DIP-28)
- Zilog Z80 PIO / Z8420 (DIP-40)
- Zilog Z80 SIO/2 / Z8442 (DIP-40)

### Fahrzeug und Netz

**Sicherheit.** Diese Steckverbinder führen Fahrzeug- und Netzstromkreise. Arbeiten daran nur durch Qualifizierte, und vor dem Verdrahten den tatsächlichen Steckverbinder prüfen. CP und PP eines Typ-2-Steckers nie überbrücken, um ein Fahrzeug vorzutäuschen, und nie außerhalb einer Ladestation Spannung anlegen.

**ISO 10487.** Die Norm macht A7 zur Hauptversorgung und A4 zu einem geschalteten Plus von höchstens 0,3 A. Das weicht von der verbreiteten Regel A4 Dauerplus und A7 Zündung ab; deshalb vor dem Anschluss eines Radios beide Kontakte im Auto messen.

- Anhängersteckdose, 7-polig (ISO 1724, 12N)
- Anhängersteckdose, 13-polig (ISO 11446)
- Ladestecker Typ 2 (IEC 62196-2)
- Autoradio-Stecker ISO 10487, Teil A (Versorgung)
- Autoradio-Stecker ISO 10487, Teil B (Lautsprecher)

## Kenndaten und Ersatztypen

**Kenndaten.** Viele Bauteile mit Datenblatt, also Transistoren, Dioden, Regler, ICs, Displays und Module, zeigen auf ihrer Pinbelegungsseite zwischen Zeichnung und Hinweisen einen Block **Kenndaten**. Er hat Tabellen für **Allgemein** (Typ, Gegenstück und ähnliche Angaben), **Grenzwerte** und **Kennwerte**. Die **Grenzwerte** sind Belastungsgrenzen: Das Bauteil darf sie auch kurzzeitig nicht überschreiten. Es sind keine Betriebswerte, mit denen man auslegen soll. Bei den **Kennwerten** stehen Minimum, Typ und Maximum, jeweils mit den Bedingungen, unter denen sie gelten, zum Beispiel *IC = 2 mA, VCE = 5 V*. Eine Spalte **Bedingung** erscheint nur, wenn ein Wert eine hat. Bei Varianten zeigt der Block die Werte der gewählten Variante.

**Quelle.** Die Werte stammen aus dem Datenblatt des Herstellers, das unter **Quelle** unten auf der Seite genannt ist. Ein Wert, der dort nicht steht, fehlt im Block. Ein Wert, der aus anderen Angaben des Datenblatts abgeleitet ist und nicht gedruckt steht, ist in der Bedingung als abgeleitet gekennzeichnet. Prüfe wichtige Werte am Datenblatt deines Bauteils.

**Zwei neue Gruppen.** Die Gruppe **Displays und Anzeigen** enthält Zeichen- und Grafik-LCDs, OLED-, TFT- und E-Paper-Anzeigen, LED-Matrizen, Siebensegment-Anzeigen und Nextion-Panels. Die Gruppe **Transistoren und Dioden** enthält Klein- und Leistungstransistoren, MOSFETs, Thyristoren und Triacs, Dioden, Brückengleichrichter und LEDs sowie die Beispiele TO-92, SOT-23 und SOT-223.

Bei den Leistungshalbleitern zeigt die Pinbelegung auch, ob die Kühlfahne eines TRIACs isoliert ist. Beim BTA08-600B ist sie isoliert, beim BTB08-600B mit A2 verbunden. Die Kenndaten nennen die Temperatur, für die der angegebene Effektivstrom gilt.

**Ersatztypen.** Die Tabellen **Ersatztypen** in der Kategorie **Tabellen** vergleichen Bauteile einer Klasse, etwa Kleinsignal-Transistoren, Leistungstransistoren, MOSFETs, Dioden, Spannungsregler oder Operationsverstärker. Jede Zeile ist ein Bauteil des Katalogs, jede Variante eine eigene Zeile. Die Spalte **Pins, von links nach rechts** nennt die Anschlüsse in der Zeichnung der Pinbelegungsseite, zum Beispiel C-B-E. Die Spalte **Ersatztypen** nennt die Bauteile, die es ersetzen können, mit einem dieser Begriffe:

- **pinkompatibel:** gleiches Gehäuse, gleiche Pinfolge, und die Grenzwerte sind mindestens so hoch. Ein direkter Tausch ist möglich, sofern Verstärkung und Geschwindigkeit passen.
- **andere Pinfolge:** gleiches Gehäuse, aber die Anschlüsse liegen anders. Beide Folgen stehen dabei, zum Beispiel „2N3904 – andere Pinfolge (E-B-C statt C-B-E)“. Beim Tausch die Anschlüsse drehen oder die Platine prüfen.
- **anderes Gehäuse:** ein Bauteil in einem anderen Gehäuse, das nur auf eine andere Platine passt.
- **geringerer Grenzwert:** gleiches Gehäuse und gleiche Pinfolge, aber mindestens ein Grenzwert ist niedriger.

**Pinfolge vor dem Tausch prüfen.** Gleiches Gehäuse heißt nicht gleiche Anschlüsse. Wird ein BC547 (C-B-E) durch einen 2N3904 (E-B-C) ersetzt, ohne die Anschlüsse zu drehen, sind Kollektor und Emitter vertauscht. Vergleiche deshalb vor jedem Tausch die Pinfolge beider Bauteile in der jeweiligen Pinbelegung und achte auf die gezeichnete Ansicht.

**Eigener Vergleich.** Die Tabellen sind der Vergleich der Autoren auf Grundlage von Datenblattwerten, keine Aussage eines Herstellers. Verstärkungsgruppen, Schaltgeschwindigkeit, Kapazitäten, sicherer Arbeitsbereich und Wärmeverhalten können sich unterscheiden, auch wenn die Grenzwerte passen. Die Hinweise jeder Zeile nennen die Fallen. Maßgeblich ist das Datenblatt deines Bauteils.

## Quellen und Grenzen

Übertragene Normtabellen sind Richtwerte, die gegen zwei voneinander unabhängige Quellen geprüft wurden. Zellen, die sich nicht gegenprüfen ließen, bleiben leer, und eine Spalte ohne geprüften Wert wird ausgeblendet. Jede Tabelle nennt ihre Quelle; prüfe einen wichtigen Entwurf anhand der Norm oder des Datenblatts. Pinbelegungen nennen ihre Quellen auf dieselbe Weise, unten auf jeder Seite. Prüfe den Pin, den du verdrahtest, am Datenblatt deines Bauteils.

## ECalc mit dem Agenten nutzen

Der AuraGo-Agent kann die Formeln, Nachschlagetabellen, Bauteilcodes und Pinbelegungen von ECalc über das Tool `ecalc` nutzen. Das Tool rechnet auf deinem AuraGo-Server mit demselben
Katalog und denselben Formeln wie die App. Es liest weder aus dem Netzwerk noch aus Dateien, und es hat keinen eigenen Schalter unter
**Konfiguration**.

Der Agent hat acht Operationen:

- **search** findet Rechner, Tabellen und Bauteilcodes zu einem Thema, einem Bauteil oder einer Formel, auf Deutsch oder Englisch. Ohne Suchbegriff listet es
  die Kategorien.
- **describe** zeigt die Variablen eines Rechners mit Einheiten und Vorgaben, seine Auswahlen, die Eingabesätze, die funktionieren,
  die berechneten Größen und die Prüfungen. Bei einer Tabelle zeigt es die Spalten und den Schlüssel, bei einem Bauteilcode die Formen, die er liest und schreibt; bei einer Pinbelegung Anschluss, Ansicht, Pinzahl und Varianten, aber nicht die Pins.
- **calculate** löst einen Rechner aus den Werten, die du angibst. Jeder vollständige Eingabesatz genügt, daher kann es jede fehlende
  Größe berechnen. Es nennt jeden Wert in SI-Einheiten und als formatierten Text, dazu die Warnungen des Rechners. Es meldet auch,
  wenn ein Wert, den du angegeben hast, um mehr als 1 % vom Ergebnis abweicht. Bei einem berechneten Widerstand nennt es den nächsten
  Normwert der gewählten Reihe, und der Kombinationsrechner liefert seine Paare.
- **table** liest die Zeilen einer Nachschlagetabelle. Es filtert sie, blättert durch sie (`offset`, `limit`) und beantwortet eine
  Suche: `exact` (die Zeile, deren Spalte dem Wert entspricht), `ge` (die Zeile mit dem kleinsten Wert, der mindestens dem gesuchten entspricht)
  oder `interp` (ein Wert zwischen den Nachbarzeilen). Die Zeilen stehen in den Einheiten der Spalten, dazu die SI-Werte zum
  Weiterrechnen.
- **pinout** liest die Pins eines Steckverbinders, einer Stiftleiste oder eines IC-Gehäuses in Pin-Reihenfolge. Jeder Pin hat Nummer, Name, Funktion, Typ und, wo ein Standard sie nennt, seine Aderfarbe. Gib `pin` für einen Pin an, mit Nummer (`7`) oder Name (`GND`; mehrere Pins können einen Namen teilen), `variant` für eine Variante wie `t568b` oder `filter` für ein Wort. Die Antwort nennt außerdem, was die Zeichnung zeigt (`view`); lies das, bevor du dem Nutzer sagst, wo ein Pin sitzt.
- **decode** liest einen Bauteilcode, zum Beispiel die Farbringe eines Widerstands, und nennt Wert und Felder. **encode** schreibt
  einen Code aus einem Wert: Es wählt den nächsten Normwert der Reihe, die die Toleranz verlangt, und nennt die passende
  Kennzeichnung oder die Ringe.
- **open** öffnet ECalc auf dem Desktop bei einem Rechner, mit den Werten, als hättest du sie eingetippt. Die Antwort rechnet nichts aus;
  die Zahlen liefert **calculate**. Namen und Werte werden einzeln geprüft, die Werte aber nicht gegeneinander. Ein widersprüchlicher
  Satz von Werten öffnet sich daher so, wie er eingetragen ist. Bei einer Pinbelegung öffnet **open** die Seite der Pinbelegung.

Für **open** muss der Virtual Desktop eingeschaltet und **Agentensteuerung erlauben** unter **Konfiguration → Apps & Arbeitsbereiche → Virtueller Desktop** aktiv sein. Fehlt eines davon, bekommt der Agent die Antwort „policy denied“ und nennt dir stattdessen die Zahlen aus
**calculate**. Andere Agenten, die über A2A (Agent-zu-Agent-Anfragen) mit AuraGo sprechen, dürfen suchen, beschreiben, rechnen, `table`, `pinout`, `decode` und `encode` nutzen, alles nur lesend, aber ECalc nicht öffnen.

Beispiele, die du eintippen kannst:

- „Welchen Vorwiderstand brauche ich für eine rote LED bei 20 mA an 5 V?“ Der Agent rechnet den Vorwiderstand mit dem Rechner
  **LED-Vorwiderstand** und nennt dir den nächsten Normwert.
- „Öffne ECalc mit dem NE555 astabil für 1 kHz.“ Der Agent öffnet den Rechner **NE555 astabil (Oszillator)** im Virtual Desktop, mit
  eingetragener Frequenz, sofern Virtual Desktop und Agentensteuerung eingeschaltet sind.
- „Welche AWG-Größe hat einen Durchmesser von etwa 2 mm?“ Der Agent liest die Tabelle **AWG-Leitergrößen** mit einer Suche und nennt die passende Größe.
- „Welcher Widerstand ist braun schwarz rot gold?“ Der Agent liest die Farbringe mit `decode` und nennt Wert und Toleranz.
- „Welcher Pin eines USB-A-Steckers ist Masse?“ Der Agent liest die Pins von **USB 2.0 Type-A** mit `pinout` und nennt Pin 4, GND.

## Datenschutz und Sicherheit

- **Auf deinem Gerät.** Die Berechnungen in der App laufen in deinem Browser. ECalc lädt seinen Katalog von deinem AuraGo-Server und
  schickt keinen deiner Werte irgendwohin. Es lädt keine externen Schriften, Bibliotheken oder Dienste.
- **Agent-Tool.** Das Tool `ecalc` rechnet auf dem AuraGo-Server mit dem Katalog, der in AuraGo eingebaut ist. Es liest weder aus dem
  Netzwerk noch aus Dateien. **open** funktioniert nur, solange der Virtual Desktop eingeschaltet ist und die Agentensteuerung erlaubt
  ist.
- **Schreibgeschützt.** ECalc liest nur. Ein schreibgeschützter Virtual Desktop ändert nichts an seiner Funktion.
- **Prüfe, worauf es ankommt.** Jeder Rechner nennt seine Quelle unter **Erklärung**. Die Ergebnisse sind nur so gut wie die
  Formel und deine Eingaben. Prüfe einen wichtigen Entwurf anhand der Datenblätter deiner Bauteile. Prüfe bei einer Pinbelegung den Pin am Datenblatt deines Bauteils, bevor du verdrahtest oder lötest. Netzspannung ist
  gefährlich, und ECalc ersetzt keine Arbeit durch eine Elektrofachkraft.
- **Netzinstallationen.** Der Rechner **Spannungsfall im Kabel** liefert Richtwerte für Netzinstallationen. Seine Seite hält fest, dass
  die Auslegung einer Netzinstallation der Installationsnorm (zum Beispiel DIN VDE 0100-520 oder IEC 60364-5-52) und den örtlichen
  Vorschriften folgen muss und von einer Elektrofachkraft ausgeführt und geprüft werden muss.

## Wenn etwas schiefgeht

| Problem | Was hilft |
|---------|-----------|
| „Der ECalc-Katalog konnte nicht geladen werden.“ | Klicke auf **Erneut versuchen**. Falls es weiter scheitert, prüfe, ob AuraGo läuft und du noch angemeldet bist, und lade den Virtual Desktop neu. |
| Ein Feld zeigt eine Meldung statt eines Werts | Siehe die Tabelle unter [Werte eingeben](#werte-eingeben). |
| Ein Zahlensystem-Feld zeigt einen Fehler | Die Ziffern müssen zur Basis passen: 0 und 1 für Binär, 0 bis 7 für Oktal, 0 bis 9 und A bis F für Hex. Der Wert muss zwischen 0 und 2^53 − 1 (9 007 199 254 740 991) bleiben. Das Präfix der Basis des Feldes (`0x`, `0b` oder `0o`) ist optional. |
| Ein Feld ist abgeblendet | Die gewählte Option nutzt es nicht. Beim Spannungsfall im Kabel ist bei Gleichstrom cos φ abgeblendet. Wähle eine Option, die das Feld nutzt, wenn du es brauchst. |
| Der Agent kann ECalc nicht öffnen („policy denied“) | Schalte den Virtual Desktop ein und aktiviere **Agentensteuerung erlauben** unter **Konfiguration → Apps & Arbeitsbereiche → Virtueller Desktop**. Bis dahin kann der Agent dir die Zahlen aus **calculate** trotzdem nennen. |
| Favoriten oder letzte Werte sind weg | Sie liegen im Browser. Ein anderer Browser, ein privates Fenster oder gelöschte Browserdaten beginnen mit leeren. |
| Der E-Reihen-Wert weicht stark vom berechneten ab | Wähle eine Reihe mit mehr Werten, etwa E96 oder E192. |
| Eine Tabellenspalte ist ausgeblendet | Die Spalte hat keine geprüften Daten: Ihre Zellen ließen sich nicht gegenprüfen, deshalb bleiben sie leer und die Spalte ist ausgeblendet. Die Zeile unter der Tabelle zählt die ausgeblendeten Spalten. |
| Ein Finder zeigt eine Warnung („Not covered by the verified data“) | Die Eingaben liegen außerhalb der geprüften Daten, oder für diese Kombination hat keine zweite Quelle einen Wert bestätigt. Wähle eine andere Kombination; der Finder hebt keine Zeile hervor. |
| Ein Code wird als „not cross-checked“ oder „ambiguous“ abgelehnt | Das Symbol steht nicht in den geprüften Daten („not cross-checked“), oder Hersteller lesen es widersprüchlich („ambiguous“). Lies die Kennzeichnung am Bauteil ab und prüfe das Datenblatt. Im Agenten-Tool lautet der Code `unsupported`. |
| Die Pin-Tabelle zeigt „Kein Pin passt zum Filter.“ | Der Filtertext steht in der Pin-Nummer, im Namen, in der Funktion, im Typ, in der Aderfarbe oder in den Hinweisen keines Pins dieser Variante. Leere das Feld oder drücke Escape darin. |
| Die Spalte **Ader** fehlt | Kein Pin der Variante hat eine Aderfarbe, weil die Quelle keine nennt. Die Spalte erscheint nur, wenn ein Pin eine hat. |

---

**Siehe auch:** [Kapitel 4: Web-Oberfläche](./04-webui.md) · [Kapitel 8: Integrationen](./08-integrations.md) · [Kapitel 14: Sicherheit](./14-security.md) · [Kapitel 16: Troubleshooting](./16-troubleshooting.md) · [Kapitel 22: Interne Tools](./22-internal-tools.md)

---

**Vorheriges Kapitel:** [Kapitel 31: Pixel](./31-pixel.md)
**Nächstes Kapitel:** [Kapitel 33: Aura Drift](./33-aura-drift.md)
