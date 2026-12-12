' Star Garden
' ----------------------------------------------------------------------------
' Shows: classes with inheritance, an interface, a property, Overridable and
' MustOverride methods, an enum, lambdas, List(Of T) and Map(Of K, V), Vec2
' operators, For Each, and a Try/Catch around a user exception.
'
' Seed pods drift into a night garden and sprout where they land. The arrow
' keys push the lantern cart; Space picks a bloom (25 points) or plants a bud
' into a free bed. Comets wilt flowers and cost one of three lanterns when
' they hit the cart. Space starts, Esc quits. Shapes only, no pictures.

Const SW = 640
Const SH = 360
Const BEDS = 16
Const BEDW = 40
Const GROUND = 320

' A flower's life; IDrawable is what the scenery list holds.
Enum Stage
    Bud
    Sprout
    Bloom
    Wilted
End Enum
Interface IDrawable
    Sub Draw()
End Interface

' Plant throws BedTaken when the bed already holds a flower.
Class BedTaken
    Inherits Exception
    Public ReadOnly Bed As Integer
    Sub New(b As Integer)
        MyBase.New("Bed " & (b + 1) & " is taken.")
        Bed = b
    End Sub
End Class
' A Mote moves by its velocity every frame: a pod, a comet or a spark.
MustInherit Class Mote
    Public Pos As Vec2
    Public Vel As Vec2
    Public Alive As Boolean = True
    Overridable Sub Update()
        Pos += Vel
    End Sub
    MustOverride Sub Draw()
End Class
' A Pod sinks slowly and plants a bud where it lands.
Class Pod
    Inherits Mote
    Sub New(x As Double)
        Pos = Vec2(x, -8)
        Vel = Vec2(0, 1.5)
    End Sub
    Overrides Sub Draw()
        Line Pos.X, Pos.Y - 10, Pos.X, Pos.Y - 3, RGB(150, 200, 120)
        Circle Pos.X, Pos.Y, 4, RGB(240, 220, 140)
    End Sub
End Class
' A Comet flies straight from start to aim and trails a tail.
Class Comet
    Inherits Mote
    Sub New(start As Vec2, aim As Vec2)
        Dim d As Vec2 = aim - start
        Pos = start
        Vel = d.Normalized() * 3.2
    End Sub
    Overrides Sub Draw()
        Dim tail As Vec2 = Pos - Vel * 6
        Line tail.X, tail.Y, Pos.X, Pos.Y, RGB(255, 140, 80)
        Circle Pos.X, Pos.Y, 4, RGB(255, 230, 190)
    End Sub
End Class
' A Spark slows down, sinks a little and shrinks away in 30 frames.
Class Spark
    Inherits Mote
    Private life As Integer = 30
    Private tint As Integer
    Sub New(spot As Vec2, v As Vec2, c As Integer)
        Pos = spot
        Vel = v
        tint = c
    End Sub
    Overrides Sub Update()
        MyBase.Update()
        Vel = Vel * 0.92 + Vec2(0, 0.05)
        life -= 1
        If life <= 0 Then Alive = False
    End Sub
    Overrides Sub Draw()
        Circle Pos.X, Pos.Y, life / 12, tint
    End Sub
End Class
' A Flower sprouts at 60 frames, blooms at 150, wilts at 420, is gone at 540.
Class Flower
    Public Phase As Stage = Stage.Bud
    Public ReadOnly Bed As Integer
    Private age As Integer
    Private hue As Integer
    Sub New(b As Integer, c As Integer)
        Bed = b
        hue = c
    End Sub
    Function Grow() As Boolean
        age += 1
        If age = 60 AndAlso Phase = Stage.Bud Then Phase = Stage.Sprout
        If age = 150 AndAlso Phase = Stage.Sprout Then Phase = Stage.Bloom
        If age = 420 Then Phase = Stage.Wilted
        Return age < 540
    End Function
    Sub Draw()
        Dim x As Double = Bed * BEDW + BEDW / 2
        Dim top As Double = GROUND - 6 - Min(age, 150) / 5
        Line x, GROUND, x, top, RGB(70, 150, 80)
        Select Case Phase
            Case Stage.Bloom
                SetAlpha 0.35
                Circle x, top, 13, hue
                SetAlpha 1
                Circle x, top, 6, hue
            Case Stage.Wilted
                Circle x, top + 6, 5, RGB(110, 90, 70)
            Case Else
                Circle x, top, 3 + 2 * CInt(Phase), RGB(110, 200, 110)
        End Select
    End Sub
End Class
' The Cart carries the lantern; its X property keeps it on the screen.
Class Cart
    Implements IDrawable
    Private px As Double = SW / 2
    Property X As Double
        Get
            Return px
        End Get
        Set(value As Double)
            px = Max(20, Min(SW - 20, value))
        End Set
    End Property
    Sub Draw()
        Rect px - 18, GROUND - 16, 36, 11, RGB(150, 100, 60)
        Circle px - 11, GROUND - 4, 4, RGB(60, 50, 40)
        Circle px + 11, GROUND - 4, 4, RGB(60, 50, 40)
        SetAlpha 0.3
        Circle px + 12, GROUND - 26, 11, RGB(255, 210, 120)
        SetAlpha 1
        Circle px + 12, GROUND - 26, 4, RGB(255, 230, 150)
    End Sub
End Class
' The Moon is a pale disc with a disc of night sky over one side.
Class Moon
    Implements IDrawable
    Sub Draw()
        Circle 560, 64, 26, RGB(235, 235, 210)
        Circle 572, 56, 24, RGB(10, 14, 40)
    End Sub
End Class

Dim rng, score, lanterns, mode, tick As Integer ' mode: 0 title, 1 playing, 2 game over
Dim player As New Cart()
Dim things As New List(Of Mote)
Dim garden As New Map(Of Integer, Flower)
Dim decor As New List(Of IDrawable)
Dim hues() As Integer = {RGB(255, 120, 170), RGB(170, 140, 255), RGB(255, 190, 90), RGB(120, 220, 255)}
' NextRandom returns 0 to span - 1 from a 32-bit LCG; Integer math wraps around.
Function NextRandom(span As Integer) As Integer
    rng = rng * 1103515245 + 12345
    Return ((rng \ 65536) And 32767) Mod span
End Function
' BedX is the middle of bed b; BedOf is the bed under screen position x.
Function BedX(b As Integer) As Double
    Return b * BEDW + BEDW / 2
End Function
Function BedOf(x As Double) As Integer
    Return Min(BEDS - 1, Max(0, CInt(Int(x)) \ BEDW))
End Function
' Burst throws n sparks of colour c out of spot; the lambda jig scatters them.
Sub Burst(spot As Vec2, c As Integer, n As Integer)
    Dim jig As Function(Integer) As Double = Function(span) (NextRandom(2 * span + 1) - span) / 10
    Dim k As Integer
    For k = 1 To n
        things.Add(New Spark(spot, Vec2(jig(20), jig(20) - 2), c))
    Next
End Sub
' Plant puts a bud into bed b; a bed in use makes it throw BedTaken.
Sub Plant(b As Integer)
    If garden.ContainsKey(b) Then Throw New BedTaken(b)
    garden(b) = New Flower(b, hues(NextRandom(4)))
End Sub
' TryPlant holds the one Try: a taken bed only costs a knock and some dust.
Sub TryPlant(b As Integer)
    Try
        Plant b
        SynthNote 1, 67 + b Mod 8, 130, 0.46
    Catch taken As BedTaken
        SynthNote 2, 45, 80, 0.45
        Burst Vec2(BedX(taken.Bed), GROUND - 10), RGB(140, 140, 150), 6
    End Try
End Sub
' Land: a pod plants a bud; a comet hits the cart or wilts a flower.
Sub Land(m As Mote)
    Dim b As Integer = BedOf(m.Pos.X)
    Dim hit As Flower = garden.GetOrDefault(b, Nothing)
    m.Alive = False
    If TypeOf m Is Pod Then
        TryPlant b
    ElseIf Abs(m.Pos.X - player.X) < 22 Then
        lanterns -= 1
        SynthNote 2, 35, 270, 0.7
        Burst m.Pos, RGB(255, 170, 90), 10
        If lanterns = 0 Then mode = 2
    Else
        SynthNote 2, 41, 120, 0.48
        Burst m.Pos, RGB(255, 110, 60), 8
        If hit IsNot Nothing Then hit.Phase = Stage.Wilted
    End If
End Sub
' Tend picks the bloom under the cart, or else tries to plant there.
Sub Tend()
    Dim b As Integer = BedOf(player.X)
    Dim fl As Flower = garden.GetOrDefault(b, Nothing)
    If fl Is Nothing OrElse fl.Phase <> Stage.Bloom Then
        TryPlant b
    ElseIf garden.Remove(b) Then
        score += 25
        Burst Vec2(BedX(b), GROUND - 30), RGB(255, 230, 140), 12
        SynthNote 1, 86, 280, 0.5
    End If
End Sub
' UpdateWorld plays one frame; the lambda given to RemoveAll drops spent motes.
Sub UpdateWorld()
    Dim gone As Integer, freed As Boolean
    If KeyDown(KEY_LEFT) Then player.X = player.X - 4
    If KeyDown(KEY_RIGHT) Then player.X = player.X + 4
    If KeyHit(KEY_SPACE) Then Tend
    tick += 1
    If tick Mod 70 = 20 Then things.Add(New Pod(BedX(NextRandom(BEDS)) + NextRandom(9) - 4))
    If tick Mod 170 = 150 Then things.Add(New Comet(Vec2(NextRandom(SW), -10), Vec2(BedX(NextRandom(BEDS)), GROUND)))
    For Each m As Mote In things
        m.Update()
        If m.Pos.Y >= GROUND - 8 AndAlso TypeOf m IsNot Spark Then Land m
    Next
    gone = things.RemoveAll(Function(mt) Not mt.Alive)
    For Each fl As Flower In garden.Values()
        If Not fl.Grow() Then freed = garden.Remove(fl.Bed)
    Next
End Sub
' StartGame seeds the random generator from the clock and clears the garden.
Sub StartGame()
    rng = Millisecs()
    things.Clear()
    garden.Clear()
    score = 0
    lanterns = 3
    tick = 0
    mode = 1
    SynthNote 1, 72, 230, 0.5
    SynthNote 1, 79, 250, 0.4, 0.3, 110
End Sub
' DrawScene paints stars, ground, flowers, the IDrawable scenery, motes, texts.
Sub DrawScene()
    Dim s As Integer
    Cls RGB(10, 14, 40)
    For s = 1 To 60
        PSet s * 397 Mod SW, s * 211 Mod 280, RGB(200, 210, 255)
    Next
    Rect 0, GROUND, SW, SH - GROUND, RGB(36, 28, 24)
    For Each fl As Flower In garden.Values()
        fl.Draw()
    Next
    For Each dr As IDrawable In decor
        dr.Draw()
    Next
    For Each m As Mote In things
        m.Draw()
    Next
    DrawText 12, 8, "SCORE " & score, RGB(255, 220, 120)
    DrawText SW - 124, 8, "LANTERNS " & lanterns, RGB(255, 190, 120)
    If mode = 0 Then DrawText 96, 160, "STAR GARDEN: arrow keys push the cart, Space tends a bed", RGB(255, 240, 200)
    If mode = 2 Then DrawText 176, 160, "GAME OVER: Space plants a new garden", RGB(255, 150, 130)
End Sub

' Hang up the moon and the cart, then run one frame per Flip until Esc.
decor.Add(New Moon())
decor.Add(player)
Screen SW, SH
SynthPatch 1, "glass"
SynthEffect 1, "reverb", 0.42
SynthPatch 2, "tom"
Do
    If KeyHit(KEY_ESCAPE) Then End
    If mode = 1 Then
        UpdateWorld
    ElseIf KeyHit(KEY_SPACE) Then
        StartGame
    End If
    DrawScene
    Flip
Loop
