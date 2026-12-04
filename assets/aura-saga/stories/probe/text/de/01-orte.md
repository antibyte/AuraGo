# Die letzte Fähre: Orte, Ausgänge, Dinge, Gegenstände

<!-- Quelltext der Testgeschichte probe. Jeder Block beginnt mit ### und dem Schlüssel ohne saga.probe. -->

## Orte

### place.steg.name
Der Steg

### place.steg.desc
Graue Bretter laufen in den Fluss hinaus. Am Ende liegt die Fähre an zwei Tauen,
ein flaches Boot mit Geländer. Im Norden steht das Fährhaus, im Fenster brennt eine
Lampe. Eine Leiter führt hinunter ans Ufer. Am Geländer steht eine Bank, der Lack
ist abgeblättert. Drüben verschwimmen die Bäume im Dunst.

### place.haus.name
Das Fährhaus

### place.haus.desc
Ein Raum mit niedriger Decke. Auf dem Tisch liegt das Fährbuch aufgeschlagen,
daneben ein Tintenfass. An der Wand steht ein Schrank mit verzogener Tür. Es riecht
nach Teer und kaltem Ofen. Hinten führt eine schmale Tür in eine Kammer, das Schloss
ist neu. Im Süden steht die Haustür offen, dahinter der Steg.

### place.haus.closed
Die Tür des Fährhauses ist verriegelt. Hinter dem Fenster ist es dunkel.

### place.kammer.name
Die Kammer

### place.kammer.desc
Ein Bett ohne Decke, ein Stuhl, ein Fenster zum Fluss, kaum größer als ein Buch.
Auf dem Fensterbrett liegt Staub, nur an einer Stelle nicht. Eine Hintertür öffnet
sich auf eine Treppe, die zum Ufer hinunterführt. Vorne geht es zurück ins Fährhaus.

### place.ufer.name
Das Ufer

### place.ufer.desc
Kies und schwarze Steine, dazwischen Schilf. Das Wasser leckt an den Pfählen des
Stegs. Ein Kind hockt auf einem Stein und malt mit nassem Finger Zeichen auf einen
anderen. Die Leiter führt hinauf zum Steg. Draußen auf dem Wasser schaukelt ein Kahn
an einer langen Leine, zu weit zum Waten.

### place.ufer.variant.flut
Das Wasser ist gestiegen. Der Kies ist verschwunden, das Schilf steht bis zur Hälfte
im Fluss. Die Leiter endet jetzt über deinem Kopf, die unterste Sprosse ist
abgebrochen. Der Kahn ist an seiner Leine herangetrieben, du erreichst ihn mit zwei
Schritten durchs Wasser. Das Kind steht auf dem höchsten Stein und malt nicht mehr.

### place.kahn.name
Der Kahn

### place.kahn.desc
Ein schmales Boot, innen nass. Zwei Ruder liegen quer über den Bänken. In die
mittlere Bank hat jemand ein Zeichen geritzt: [[word:words.wasser]]. Die Strömung
zieht an der Leine. Das andere Ufer ist ein dunkler Strich.

### place.drueben.name
Drüben

### place.drueben.desc
Der Bug schiebt sich auf Sand. Oben am Hang steht das Haus deines Vaters, in einem
Fenster brennt Licht. Hinter dir rauscht der Fluss weiter, als wäre nichts gewesen.

## Ausgänge

### exit.boat.name
Zum Kahn

### exit.boat.alias
kahn|boot|zum kahn|ins boot

## Dinge

### thing.fluss.name
Fluss

### thing.fluss.alias
strom|wasser

### thing.fluss.look.default
Breit und braun. An den Pfählen dreht die Strömung kleine Wirbel. Treibholz zieht
vorbei, schneller, als du gehen könntest.

### thing.bank.name
Bank

### thing.bank.alias
sitzbank|holzbank

### thing.bank.look.default
Eine Bank aus Eichenbohlen. In die Lehne ist ein Name geschnitzt und wieder
ausgekratzt.

### thing.bank.use.default
Du setzt dich. Das Holz hält noch die Wärme des Tages.

### thing.buch.name
Fährbuch

### thing.buch.alias
buch|fahrbuch|faehrbuch

### thing.buch.look.default
Ein dickes Buch mit Leinenrücken. Jede Zeile ein Name, ein Datum, ein Grund. Die
letzte Zeile ist drei Wochen alt.

### thing.buch.use.default
Du nimmst die Feder. Die Tinte im Fass ist dick geworden.

### thing.buch.use.voll
Deine Zeile ist getrocknet. Die Feder liegt quer über der Seite.

### thing.schrank.name
Schrank

### thing.schrank.alias
wandschrank|kasten

### thing.schrank.look.default
Kiefernholz, die Tür hängt schief in den Angeln. Wenn du auftrittst, klappert
dahinter etwas.

### thing.schrank.use.default
Du ziehst die Tür auf und räumst aus: Taue, eine Dose Teer, Fischhaken, ein Hemd.
Ganz hinten, in einem Stiefel, liegt ein Schlüssel. Als du dich aufrichtest, ist das
Licht im Fenster ein Stück weitergerückt.

### thing.schrank.use.leer
Taue, Teer, Haken. Mehr ist nicht im Schrank.

### thing.lampe.name
Sturmlampe

### thing.lampe.alias
lampe|laterne

### thing.lampe.look.default
Eine Sturmlampe aus Messing am Haken über dem Tisch. Das Glas ist verrußt, im Tank
schwappt Petroleum.

### thing.lampe.take.default
Du hebst die Lampe vom Haken. Sie ist schwerer, als sie aussieht.

### thing.brief.name
Brief

### thing.brief.alias
umschlag|kuvert

### thing.brief.look.default
Ein Umschlag auf dem Fensterbrett, ungeöffnet. Die Anschrift ist dein Name, in der
Schrift deines Vaters.

### thing.brief.take.default
Du nimmst den Brief. Auf der Rückseite steht ein Datum, elf Jahre alt. Das Siegel
ist ganz.

### thing.muschel.name
Muschel

### thing.muschel.alias
flussmuschel|schale

### thing.muschel.look.default
Zwischen den Steinen liegt eine Flussmuschel, groß wie eine Hand, innen hell wie
Perlmutt.

### thing.muschel.take.default
Du hebst die Muschel auf. Wasser rinnt aus ihr über dein Handgelenk.

### thing.ruder.name
Ruder

### thing.ruder.alias
riemen|ruderblatt

### thing.ruder.look.default
Zwei Ruder, die Griffe dunkel von Händen. In einen Griff ist ein zweites Zeichen
geschnitten: [[word:words.licht]].

### thing.ruder.use.default
Du löst die Leine und legst dich in die Riemen. Die Strömung nimmt den Kahn sofort,
du hältst schräg dagegen. Zweimal schlägt Wasser über den Bord. Deine Hände brennen,
dann spürst du sie nicht mehr. Als der Bug auf Grund läuft, ist es dunkel.

### thing.ruder.use.kette
Auf dem Ruderblatt steht in weißer Farbe: Wer fährt, steht im Buch. Dein Name steht
nicht darin.

## Verben ohne Ziel

<!-- Die Fälle von pfeifen und warten stehen in things.json unter dem Eintrag mit der Verb-Id. -->

### thing.pfeifen.pfeifen.nacht
Du pfeifst. Der Ton läuft über das Wasser und kommt nicht zurück. Dann antwortet von
drüben ein Pfiff, derselbe Ton, nur tiefer.

### thing.pfeifen.pfeifen.wieder
Du pfeifst noch einmal. Diesmal antwortet nichts. Das Schilf steht still.

### thing.pfeifen.pfeifen.default
Du pfeifst zwei Töne. Sie gehen im Rauschen des Flusses unter.

### thing.warten.warten.nacht
Du wartest im Dunkeln. Irgendwo unter dir gluckst das Wasser, lauter als vorhin.

### thing.warten.warten.default
Du wartest. Irgendwo schlägt eine Uhr, die du nicht siehst. Das Licht wird dünner.

## Gegenstände

### item.schluessel.name
Schlüssel

### item.schluessel.alias
schlüssel|schluessel|kammerschlüssel

### item.schluessel.look
Ein Bartschlüssel, frisch gefeilt, an einer Schnur.

### item.brief.look
Der Brief deines Vaters, ungeöffnet. Das Siegel drückt sich durch den Stoff der
Tasche.

### item.lampe.look
Die Sturmlampe. Bei jedem Schritt schwappt das Petroleum.

### item.muschel.look
Die Muschel, innen glatt und kühl. Sie riecht nach Fluss.
