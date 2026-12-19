' main.bas - Subtitle Studio. Seven short readings in seven languages with karaoke subtitles: the word that is sounding
' glows. The prepared subtitles are Data rows at the end of this file (the model's word times, matched to the printed
' text, pause smear repaired). With the AI model, T and A transcribe a clip (StartTranscribe, one job at a time) and the
' Compare panel shows how close the heard words are; R records your own voice and transcribes it afterwards.
' The demo starts a tour by itself: it plays a clip and moves on to the next one until the first key press. The
' playhead is SoundPosition while the clip sounds and the demo's own clock otherwise (headless runs). Without a model
' or a microphone the prepared subtitles, the timeline and the tour all work and a chip says what is missing.
' Output: CLIP <lang> words=<n> prepared, TRANSCRIBE <lang> ms=<ms> detected=<code> words=<n> match=<pct>, and the
' M key: M <lang> detected=<code> words=<n> wer=<pct> ms=<ms> text=<text> per clip, then MEASURE wer_median detect.
' Media: seven LibriVox public-domain readings, see documentation/wasbas.md for the credits:
'   assets/clip-en.wav - "The Secret Garden", Ch. 1, read by Kara Shallenberg, LibriVox, public domain, https://librivox.org/the-secret-garden-by-frances-hodgson-burnett/
'   assets/clip-de.wav - "Die Leiden des jungen Werther", read by Rainer, LibriVox, public domain, https://librivox.org/die-leiden-des-jungen-werthers-by-johann-wolfgang-von-goethe/
'   assets/clip-fr.wav - "Le petit chaperon rouge", read by Ezwa, LibriVox, public domain, https://librivox.org/contes-du-temps-passe-avec-des-moralites-by-charles-perrault/
'   assets/clip-es.wav - "20000 Leguas de Viaje Submarino", read by Victor Villarraza, LibriVox, public domain, https://librivox.org/20000-leguas-de-viaje-submarino-by-jules-verne/ (sentence not checked against a print)
'   assets/clip-it.wav - "Le avventure di Pinocchio", read by Simona, LibriVox, public domain, https://librivox.org/le-avventure-di-pinocchio-by-c-collodi/
'   assets/clip-nl.wav - "Het leelijke jonge eendje", read by Anna Simon, LibriVox, public domain, https://librivox.org/andersens-sproken-en-vertellingen-door-hans-christian-andersen/
'   assets/clip-pl.wav - "Lalka", Rozdzial 1, read by Piotr Nater, LibriVox, public domain, https://librivox.org/lalka-vol-1-by-boleslaw-prus/
Import Clips
Import Studio

Screen 960, 540
SetFPS 60
Start
Do
    Tick
    DrawAll
    Flip
Loop

Data 7
Data "en", "English", "The Secret Garden - F. H. Burnett", 5560, 16
Data "She", 320, 480
Data "was", 480, 640
Data "with", 640, 800
Data "a", 800, 960
Data "fair", 960, 1200
Data "young", 1200, 1440
Data "man", 1440, 1680
Data "and", 2160, 2400
Data "they", 2400, 2560
Data "stood", 2560, 2880
Data "talking", 2880, 3120
Data "together", 3120, 3600
Data "in", 3600, 3920
Data "low", 3920, 4240
Data "strange", 4320, 4800
Data "voices.", 4800, 5280
Data "de", "Deutsch", "Werther - J. W. von Goethe", 6040, 16
Data "Wie", 320, 480
Data "froh", 480, 800
Data "bin", 800, 960
Data "ich,", 960, 1080
Data "daß", 1360, 1520
Data "ich", 1520, 1600
Data "weg", 1600, 1920
Data "bin!", 1920, 2160
Data "Bester", 2990, 3600
Data "Freund,", 3600, 3790
Data "was", 4270, 4480
Data "ist", 4480, 4640
Data "das", 4640, 4800
Data "Herz", 4800, 5120
Data "des", 5120, 5280
Data "Menschen!", 5280, 5760
Data "fr", "Français", "Le petit chaperon rouge - C. Perrault", 5010, 16
Data "Il", 320, 480
Data "était", 480, 720
Data "une", 720, 960
Data "fois", 960, 1120
Data "une", 1120, 1280
Data "petite", 1280, 1600
Data "fille", 1600, 1760
Data "de", 1760, 1840
Data "village,", 1840, 2320
Data "la", 2960, 3120
Data "plus", 3120, 3360
Data "jolie", 3360, 4000
Data "qu'on", 4000, 4160
Data "eût", 4160, 4240
Data "su", 4240, 4320
Data "voir.", 4320, 4720
Data "es", "Español", "Veinte mil leguas - J. Verne", 5990, 15
Data "En", 320, 560
Data "cuanto", 560, 960
Data "a", 960, 1040
Data "relegarlo", 1040, 1680
Data "a", 1680, 1840
Data "la", 1840, 2000
Data "esfera", 2000, 2400
Data "de", 2400, 2560
Data "las", 2560, 2640
Data "fábulas,", 2640, 3120
Data "preciso", 3680, 4240
Data "era", 4240, 4560
Data "renunciar", 4560, 5440
Data "a", 5440, 5600
Data "ello.", 5600, 5760
Data "it", "Italiano", "Pinocchio - C. Collodi", 6580, 11
Data "No,", 400, 480
Data "ragazzi,", 480, 1020
Data "avete", 1760, 2000
Data "sbagliato.", 2000, 2700
Data "C'era", 3750, 4080
Data "una", 4080, 4320
Data "volta", 4320, 4750
Data "un", 5340, 5600
Data "pezzo", 5600, 6080
Data "di", 6080, 6240
Data "legno.", 6240, 6560
Data "nl", "Nederlands", "Het leelijke jonge eendje - H. C. Andersen", 6070, 22
Data "Ik", 320, 480
Data "ben", 480, 560
Data "ook", 710, 960
Data "eens", 960, 1280
Data "zoo", 1280, 1440
Data "beetgenomen", 1440, 2080
Data "en", 2080, 2640
Data "had", 2640, 2800
Data "toen", 2800, 2960
Data "heel", 2960, 3280
Data "wat", 3280, 3440
Data "werk", 3440, 3680
Data "met", 3680, 3840
Data "mijn", 3840, 3920
Data "jongen,", 3920, 4190
Data "want", 4560, 4640
Data "zij", 4640, 4720
Data "waren", 4720, 4960
Data "bang", 4960, 5200
Data "voor", 5200, 5440
Data "het", 5440, 5520
Data "water!", 5520, 5680
Data "pl", "Polski", "Lalka - B. Prus", 4850, 14
Data "W", 320, 400
Data "dzień", 400, 720
Data "służył", 720, 1120
Data "gościom", 1120, 1440
Data "przy", 1440, 1680
Data "bufecie", 1680, 2080
Data "i", 2080, 2240
Data "prowadził", 2240, 2640
Data "rachunki,", 2640, 3110
Data "a", 3440, 3600
Data "w", 3600, 3680
Data "nocy", 3680, 4000
Data "uczył", 4000, 4320
Data "się...", 4320, 4560
