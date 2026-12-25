' EISENFLUT - engine.bas: the engine room (Tab). Live stacked bars of the milliseconds per system, frame time,
' units, triangles and cores; C switches between one core and all, N doubles the swarm.
Import state
Import maths
Import texts
Import ui
Import sfx
Import terrain
Import swarm
Import walkers
Public Dim egOn, egSeen As Boolean
Dim hist(119, 6) As Double
Dim head, cores As Integer : Dim frameMs As Double

' EngineStep records the last frame and handles the keys; call it once per battle frame.
Public Sub EngineStep()
    Dim i As Integer : frameMs = Ease(frameMs, rdt * 1000, 4)
    head = (head + 1) Mod 120
    For i = 0 To 6
        hist(head, i) = sysMs(i)
    Next
    If KeyHit(KEY_TAB) Then
        egOn = Not egOn : egSeen = True : SfxUi X_UIOK
    End If
    If Not egOn Then Exit Sub
    If KeyHit(KEY_C) Then
        cores = If(cores = 1, 0, 1) : UseCores If(cores = 1, 1, CpuCount())
    End If
    If KeyHit(KEY_N) Then SwarmSpawn Min(Max(swN, If(tiny, 8, 500)), swMax - swN), plX, plY + 70, plZ - 120
End Sub

Sub Fact(y As Double, label As String, value As String)
    UiText 870, y, label, 16, GREY : UiText 1240, y, value, 16, WHITE, 2
End Sub

Public Sub EngineDraw()
    If Not egOn Then Exit Sub
    Dim names() As String = {TX("Schwarm", "Swarm"), TX("Beine", "Legs"), TX("Kampf", "Combat"), TX("Gelände", "Terrain"), TX("Modelle bauen", "Mesh building"), TX("Zeichnen", "Drawing"), TX("Anzeigen", "Display")}
    Dim colors() As Integer = {RGB(255, 90, 60), RGB(255, 170, 50), RGB(250, 225, 90), RGB(120, 220, 110), RGB(60, 220, 255), RGB(90, 130, 255), RGB(190, 110, 255)}
    Dim i, k As Integer : UiPanel 848, 16, 416, 688, CYAN, 0.9 : UiHead 1056, 28, TX("MASCHINENRAUM", "ENGINE ROOM"), 22, CYAN
    Dim total As Double
    For i = 0 To 119
        Dim y As Double = 220
        For k = 0 To 6
            Dim h As Double = Min(hist((head + 1 + i) Mod 120, k) * 9, y - 70)
            If h > 0.3 Then Rect 872 + i * 3, y - h, 3, h, colors(k)
            y -= h
        Next
    Next
    UiGlow 870, 220, 1236, 220, CYAN : UiGlow 870, 220 - 8 * 9, 1236, 220 - 8 * 9, WHITE, 0.3, 1
    UiText 1240, 134, "8 ms", 12, GREY, 2
    For k = 0 To 6
        Rect 872, 236 + k * 25, 12, 12, colors(k) : UiText 894, 233 + k * 25, names(k), 16, WHITE
        UiText 1240, 233 + k * 25, If(tiny, "--", Format(sysMs(k), "F2")) & " ms", 16, WHITE, 2 : total += sysMs(k)
    Next
    Fact 424, TX("Programm je Bild", "Program per frame"), If(tiny, "--", Format(total, "F1")) & " ms"
    Fact 448, TX("Bildabstand", "Frame time"), If(tiny, "--", Format(frameMs, "F1") & " ms · " & CInt(1000 / Max(1.0, frameMs)) & " fps")
    Fact 472, TX("Dreiecke neu je Bild", "Triangles rebuilt per frame"), If(tiny, "--", "" & nTri)
    Fact 496, TX("Rechenkerne", "Processor cores"), If(tiny, "--", If(cores = 1, "1 / ", CpuCount() & " / ") & CpuCount())
    Fact 520, TX("Regentropfen im Gelände", "Raindrops in the terrain"), If(tiny, "--", Dots(terDrops))
    Fact 544, TX("Gelände berechnet in", "Terrain computed in"), If(tiny, "--", Format(terMs / 1000, "F1")) & " s"
    Fact 568, TX("Bild- und Tondateien", "Picture and sound files"), "0"
    UiText 870, 604, TX("Schwarm: ", "Swarm: ") & swN & TX(" Drohnen, jede denkt selbst", " drones, each thinks alone"), 16, AMBER
    UiText 870, 628, TX("Läufer: ", "Walkers: ") & wkN & TX(", jedes Bein sucht den Boden", ", every leg finds the ground"), 16, AMBER
    UiText 870, 664, TX("C: ein Kern / alle · N: Schwarm ×2 · Tab", "C: one core / all · N: swarm ×2 · Tab"), 15, CYAN
End Sub
