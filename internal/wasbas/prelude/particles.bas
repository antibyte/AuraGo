' particles.bas: the 2D particle engine of the prelude (particles design, Part 0 contract F).
' Emitters keep their particles in struct-of-arrays storage of fixed capacity. Zones, collision,
' sub-emitters and presets work on the same state. Each particle is drawn with the intrinsic
' __PartDraw, which is one wb_gfx.draw_particle call.
' The file uses exact maths only: + - * /, Sqr, Int, Fix, CInt, CLng, Abs, Min, Max, comparisons
' and Integer or Long Mod and \. It has no host trigonometry, no logarithms or exponentials, no
' power operator and no global random generator. Each emitter owns a minstd stream, and the sine,
' cosine and atan2 are polynomials, so the Go interpreter and Wasm agree bit for bit.
' Every error goes through __PtFail, so it is catchable. The module is CallerLines, so an error
' reports the statement of the user's call. The world __pt stays Nothing until the first use, so a
' program that only names a procedure gets no start-up code.

' ---- 2. Constants ----

Const __PT_MAXE As Integer = 256
Const __PT_MAXZ As Integer = 64
Const __PT_MAXCAP As Integer = 100000
Const __PT_MAXN As Integer = 20000
Const __PT_MAXQ As Integer = 4096
Const __PT_MAXSUB As Integer = 1000
Const __PT_GEN As Integer = 512
Const __PT_ZONE As Integer = 256
Const __PT_FRAME As Integer = 65535
Const __PT_STUCK As Integer = 65536
Const __PT_KILL As Integer = 131072
Const __PT_RAD As Double = 0.017453292519943295
Const __PT_DEG As Double = 57.29577951308232

' ---- 3. Classes ----

Private Class __PtEmitter
    Public id As Integer
    Public cap As Integer
    Public n As Integer
    Public px() As Double
    Public py() As Double
    Public vx() As Double
    Public vy() As Double
    Public age() As Double
    Public inv() As Double
    Public ang() As Double
    Public spin() As Double
    Public szk() As Double
    Public pf() As Integer
    Public seed As Long
    Public x As Double
    Public y As Double
    Public lx As Double
    Public ly As Double
    Public acc As Double
    Public rate As Double
    Public life As Double
    Public lifeSpread As Double
    Public speed As Double
    Public heading As Double
    Public spread As Double
    Public speedSpread As Double
    Public gx As Double
    Public gy As Double
    Public shape As Integer
    Public shapeW As Double
    Public shapeH As Double
    Public spinMin As Double
    Public spinMax As Double
    Public spinOn As Boolean
    Public align As Boolean
    Public drag As Double
    Public zf As Double
    Public image As Integer
    Public frames As Integer
    Public f0 As Integer
    Public f1 As Integer
    Public loops As Integer
    Public c0 As Integer
    Public c1 As Integer
    Public cMid As Integer
    Public s0 As Double
    Public s1 As Double
    Public sizeSpread As Double
    Public a0 As Double
    Public a1 As Double
    Public fadeIn As Double
    Public fadeOut As Double
    Public blend As Integer
    Public lc() As Integer
    Public la() As Double
    Public collide As Integer
    Public bounce As Double
    Public friction As Double
    Public deathT As Integer
    Public deathN As Integer
    Public deathInh As Double
    Public hitT As Integer
    Public hitN As Integer
    Public hitInh As Double

    Sub New(handle As Integer, capacity As Integer, img As Integer, frameCount As Integer)
        id = handle
        cap = capacity
        ReDim px(capacity - 1)
        ReDim py(capacity - 1)
        ReDim vx(capacity - 1)
        ReDim vy(capacity - 1)
        ReDim age(capacity - 1)
        ReDim inv(capacity - 1)
        ReDim ang(capacity - 1)
        ReDim spin(capacity - 1)
        ReDim szk(capacity - 1)
        ReDim pf(capacity - 1)
        ReDim lc(63)
        ReDim la(63)
        seed = (CLng(handle) * 16807) Mod 2147483647
        image = img
        frames = frameCount
        life = 1
        speed = 60
        speedSpread = 0.2
        heading = 270
        c0 = &HFFFFFF
        c1 = &HFFFFFF
        cMid = -1
        s0 = 8
        s1 = 8
        a0 = 1
        a1 = 1
        fadeIn = 0.1
        fadeOut = 0.2
        blend = 1
        zf = 1
        loops = 1
        bounce = 0.4
        friction = 0.2
        __PtLut(Me)
    End Sub
End Class

Private Class __PtWorld
    Public em() As __PtEmitter
    Public egen() As Integer
    Public eord() As Integer
    Public ecount As Integer
    Public capUsed As Integer
    Public zkind() As Integer
    Public zgen() As Integer
    Public zx() As Double
    Public zy() As Double
    Public zw() As Double
    Public zh() As Double
    Public zfx() As Double
    Public zfy() As Double
    Public zcount As Integer
    Public nforce As Integer
    Public nsolid As Integer
    Public qt() As Integer
    Public qn() As Integer
    Public qx() As Double
    Public qy() As Double
    Public qvx() As Double
    Public qvy() As Double
    Public qlen As Integer
    Public ox() As Double
    Public oy() As Double

    Sub New()
        ReDim em(__PT_MAXE - 1)
        ReDim egen(__PT_MAXE - 1)
        ReDim eord(__PT_MAXE - 1)
        ReDim zkind(__PT_MAXZ - 1)
        ReDim zgen(__PT_MAXZ - 1)
        ReDim zx(__PT_MAXZ - 1)
        ReDim zy(__PT_MAXZ - 1)
        ReDim zw(__PT_MAXZ - 1)
        ReDim zh(__PT_MAXZ - 1)
        ReDim zfx(__PT_MAXZ - 1)
        ReDim zfy(__PT_MAXZ - 1)
        ReDim qt(__PT_MAXQ - 1)
        ReDim qn(__PT_MAXQ - 1)
        ReDim qx(__PT_MAXQ - 1)
        ReDim qy(__PT_MAXQ - 1)
        ReDim qvx(__PT_MAXQ - 1)
        ReDim qvy(__PT_MAXQ - 1)
        ReDim ox(__PT_MAXN - 1)
        ReDim oy(__PT_MAXN - 1)
    End Sub
End Class

' ---- 4. Module state, handles and errors ----

Dim __pt As __PtWorld

' __PtW returns the world and creates it on first use.
Private Function __PtW() As __PtWorld
    If __pt Is Nothing Then __pt = New __PtWorld()
    Return __pt
End Function

' __PtHandle encodes a handle: gen * __PT_GEN + band + slot + 1, band 0 for emitters and __PT_ZONE for zones.
Private Function __PtHandle(gen As Integer, band As Integer, slot As Integer) As Integer
    Return gen * __PT_GEN + band + slot + 1
End Function

' __PtFind returns the emitter of a live emitter handle and Nothing for anything else. It never raises.
Private Function __PtFind(h As Integer) As __PtEmitter
    If h <= 0 OrElse __pt Is Nothing Then Return Nothing
    Dim r As Integer = (h - 1) Mod __PT_GEN
    If r >= __PT_MAXE Then Return Nothing
    If __pt.egen(r) <> (h - 1) \ __PT_GEN Then Return Nothing
    Return __pt.em(r)
End Function

' __PtEm returns the emitter of a live emitter handle and raises error 5 for anything else.
Private Function __PtEm(h As Integer) As __PtEmitter
    Dim m As __PtEmitter = __PtFind(h)
    If m Is Nothing Then __PtFail(5)
    Return m
End Function

' __PtZone returns the slot 0..63 of a live zone handle and raises error 5 for anything else.
Private Function __PtZone(h As Integer) As Integer
    Dim r As Integer = -1
    If h > 0 AndAlso __pt IsNot Nothing Then r = (h - 1) Mod __PT_GEN
    If r >= __PT_ZONE AndAlso r < __PT_ZONE + __PT_MAXZ Then
        If __pt.zkind(r - __PT_ZONE) <> 0 AndAlso __pt.zgen(r - __PT_ZONE) = (h - 1) \ __PT_GEN Then Return r - __PT_ZONE
    End If
    __PtFail(5)
    Return -1
End Function

' __PtFail raises error n. The number is a parameter, so even 7 stays catchable (Part 0 D3).
Private Sub __PtFail(n As Integer)
    __Raise(n)
End Sub

' __PtCheck raises error 5 unless lo <= v <= hi. NaN fails.
Private Sub __PtCheck(v As Double, lo As Double, hi As Double)
    If Not (v >= lo AndAlso v <= hi) Then __PtFail(5)
End Sub

' ---- 5. RNG and maths ----

' __PtRnd advances the emitter's minstd stream and returns a value in (0, 1).
Private Function __PtRnd(m As __PtEmitter) As Double
    m.seed = (m.seed * 48271) Mod 2147483647
    Return m.seed / 2147483647.0
End Function

' __PtRndS returns a value in (-1, 1) from the emitter's stream.
Private Function __PtRndS(m As __PtEmitter) As Double
    Return 2 * __PtRnd(m) - 1
End Function

' __PtSinCos sets s and c to the sine and cosine of deg degrees: quadrant reduction, then Taylor
' polynomials up to the 11th and 12th power on plus or minus 45 degrees.
Private Sub __PtSinCos(deg As Double, ByRef s As Double, ByRef c As Double)
    Dim d As Double = deg - 360 * Int(deg / 360)
    If Not (d >= 0 AndAlso d < 360) Then d = 0
    Dim q As Double = Int(d / 90 + 0.5)
    Dim x As Double = (d - q * 90) * __PT_RAD
    Dim x2 As Double = x * x
    Dim sn As Double = x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72 * (1 - x2 / 110)))))
    Dim cs As Double = 1 - x2 / 2 * (1 - x2 / 12 * (1 - x2 / 30 * (1 - x2 / 56 * (1 - x2 / 90 * (1 - x2 / 132)))))
    Select Case CInt(q)
        Case 1
            s = cs
            c = -sn
        Case 2
            s = -sn
            c = -cs
        Case 3
            s = -cs
            c = sn
        Case Else
            s = sn
            c = cs
    End Select
End Sub

' __PtAtan2 returns the direction of (x, y) in degrees, in (-180, 180], and 0 for (0, 0): octant
' reduction, then a Taylor polynomial up to the 11th power.
Private Function __PtAtan2(y As Double, x As Double) As Double
    Dim ax As Double = Abs(x)
    Dim ay As Double = Abs(y)
    If ax = 0 AndAlso ay = 0 Then Return 0
    Dim steep As Boolean = ay > ax
    Dim t As Double
    If steep Then
        t = ax / ay
    Else
        t = ay / ax
    End If
    Dim b0 As Double = 0
    If t > 0.41421356237309503 Then
        t = (t - 1) / (t + 1)
        b0 = 45
    End If
    Dim t2 As Double = t * t
    Dim a As Double = b0 + __PT_DEG * t * (1 - t2 * (1 / 3.0 - t2 * (0.2 - t2 * (1 / 7.0 - t2 * (1 / 9.0 - t2 / 11)))))
    If steep Then a = 90 - a
    If x < 0 Then a = 180 - a
    If y < 0 Then a = -a
    Return a
End Function

' ---- 6. Public emitter procedures ----

' CreateParticles makes an emitter for up to max particles of image (0 soft dot, -1 streak, else a live image).
Public Function CreateParticles(max As Integer, Optional image As Integer = 0) As Integer
    __PtCheck(max, 1, __PT_MAXN)
    Dim fc As Integer = 1
    If image <> 0 AndAlso image <> -1 Then fc = FrameCount(image)
    Dim w As __PtWorld = __PtW()
    If w.ecount >= __PT_MAXE OrElse w.capUsed + max > __PT_MAXCAP Then __PtFail(7)
    Dim s As Integer = 0
    Do While s < __PT_MAXE
        If w.em(s) Is Nothing AndAlso w.egen(s) < 4194303 Then Exit Do
        s += 1
    Loop
    If s >= __PT_MAXE Then __PtFail(7)
    Dim h As Integer = __PtHandle(w.egen(s), 0, s)
    w.em(s) = New __PtEmitter(h, max, image, fc)
    w.eord(w.ecount) = s
    w.ecount += 1
    w.capUsed += max
    Return h
End Function

' FreeParticles drops an emitter and its particles; the handle becomes invalid.
Public Sub FreeParticles(e As Integer)
    Dim m As __PtEmitter = __PtEm(e)
    Dim w As __PtWorld = __PtW()
    Dim s As Integer = (e - 1) Mod __PT_GEN
    Dim j As Integer = 0
    Dim k As Integer
    w.em(s) = Nothing
    w.egen(s) = w.egen(s) + 1
    w.capUsed -= m.cap
    For k = 0 To w.ecount - 1
        If w.eord(k) <> s Then
            w.eord(j) = w.eord(k)
            j += 1
        End If
    Next
    w.ecount = j
End Sub

' ParticlePreset creates a configured emitter (spec 4.1) at x, y without a trail and returns its handle. scale
' (> 0) multiplies sizes, speeds, gravity and shape extents; every setting can be changed afterwards. An
' unknown name is error 5, and no emitter is created then. Burst-only presets wait for ParticleBurst.
Public Function ParticlePreset(name As String, x As Double, y As Double, Optional scale As Double = 1) As Integer
    Dim id As Integer = __PtPresetId(name)
    Dim h As Integer
    If id = 0 Then __PtFail(5)
    __PtCheck(scale, 0, 1E300)
    If scale = 0 Then __PtFail(5)
    __PtCheck(x, -1E300, 1E300)
    __PtCheck(y, -1E300, 1E300)
    h = __PtPresetMake(id, scale)
    ParticlePosition h, x, y, True
    Return h
End Function

' ParticleRate sets the spawn rate per second and the life in seconds with its relative spread.
Public Sub ParticleRate(e As Integer, perSecond As Double, Optional life As Double = 1, Optional lifeSpread As Double = 0)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(perSecond, 0, 1e300)
    If Not (life > 0 AndAlso life <= 1e300) Then __PtFail(5)
    __PtCheck(lifeSpread, 0, 1)
    m.rate = perSecond
    m.life = life
    m.lifeSpread = lifeSpread
End Sub

' ParticleMotion sets speed, direction (degrees, 270 is up), half-angle spread, gravity and the speed spread.
Public Sub ParticleMotion(e As Integer, speed As Double, direction As Double, spread As Double, gravityX As Double, gravityY As Double, Optional speedSpread As Double = 0.2)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(speed, 0, 1e300)
    __PtCheck(direction, -1e300, 1e300)
    __PtCheck(spread, 0, 180)
    __PtCheck(gravityX, -1e300, 1e300)
    __PtCheck(gravityY, -1e300, 1e300)
    __PtCheck(speedSpread, 0, 1)
    m.speed = speed
    m.heading = direction
    m.spread = spread
    m.gx = gravityX
    m.gy = gravityY
    m.speedSpread = speedSpread
End Sub

' ParticleShape sets the spawn area: point, line, circle (radii width, height), ring or rect.
Public Sub ParticleShape(e As Integer, shape As String, Optional width As Double = 0, Optional height As Double = 0)
    Dim m As __PtEmitter = __PtEm(e)
    Dim code As Integer = 0
    Select Case LCase(shape)
        Case "point"
            code = 0
        Case "line"
            code = 1
        Case "circle"
            code = 2
        Case "ring"
            code = 3
        Case "rect"
            code = 4
        Case Else
            __PtFail(5)
    End Select
    __PtCheck(width, 0, 1e300)
    __PtCheck(height, 0, 1e300)
    m.shape = code
    m.shapeW = width
    m.shapeH = height
    If code >= 2 AndAlso code <= 3 AndAlso height = 0 Then m.shapeH = width
End Sub

' ParticleLook sets the colours and drawn widths over the life and rebuilds the look table.
Public Sub ParticleLook(e As Integer, startColor As Integer, endColor As Integer, startSize As Double, endSize As Double, Optional midColor As Integer = -1, Optional sizeSpread As Double = 0)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(startSize, 0, 1e300)
    __PtCheck(endSize, 0, 1e300)
    __PtCheck(sizeSpread, 0, 1)
    m.c0 = startColor And &HFFFFFF
    m.c1 = endColor And &HFFFFFF
    If midColor < 0 Then
        m.cMid = -1
    Else
        m.cMid = midColor And &HFFFFFF
    End If
    m.s0 = startSize
    m.s1 = endSize
    m.sizeSpread = sizeSpread
    __PtLut(m)
End Sub

' ParticleFade sets the alpha over the life with fade-in and fade-out fractions and rebuilds the look table.
Public Sub ParticleFade(e As Integer, startAlpha As Double, endAlpha As Double, Optional fadeIn As Double = 0.1, Optional fadeOut As Double = 0.2)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(startAlpha, 0, 1)
    __PtCheck(endAlpha, 0, 1)
    __PtCheck(fadeIn, 0, 1)
    __PtCheck(fadeOut, 0, 1)
    If fadeIn + fadeOut > 1 Then __PtFail(5)
    m.a0 = startAlpha
    m.a1 = endAlpha
    m.fadeIn = fadeIn
    m.fadeOut = fadeOut
    __PtLut(m)
End Sub

' ParticleBlend sets the blend of the emitter's draws: 0 normal, 1 add, 2 multiply.
Public Sub ParticleBlend(e As Integer, mode As Integer)
    Dim m As __PtEmitter = __PtEm(e)
    If mode < 0 OrElse mode > 2 Then __PtFail(5)
    m.blend = mode
End Sub

' ParticleSpin gives new particles a random start angle and a turn rate in [minSpin, maxSpin] degrees per
' second; align draws each particle along its velocity instead.
Public Sub ParticleSpin(e As Integer, minSpin As Double, maxSpin As Double, Optional align As Boolean = False)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(minSpin, -1e300, 1e300)
    __PtCheck(maxSpin, minSpin, 1e300)
    m.spinMin = minSpin
    m.spinMax = maxSpin
    m.align = align
    m.spinOn = Not align
End Sub

' ParticleDrag sets the drag (velocity times 1 / (1 + drag * dt) per update) and the zone factor.
Public Sub ParticleDrag(e As Integer, drag As Double, Optional zoneFactor As Double = 1)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(drag, 0, 1e300)
    __PtCheck(zoneFactor, 0, 1e300)
    m.drag = drag
    m.zf = zoneFactor
End Sub

' ParticleFrames steps the image frames first..last over the life, loops times; loops 0 keeps one random frame.
Public Sub ParticleFrames(e As Integer, first As Integer, last As Integer, Optional loops As Integer = 1)
    Dim m As __PtEmitter = __PtEm(e)
    Dim fc As Integer = 1
    If m.image <> 0 AndAlso m.image <> -1 Then fc = FrameCount(m.image)
    If first < 0 OrElse first > last OrElse last >= fc OrElse last > __PT_FRAME OrElse loops < 0 Then __PtFail(5)
    m.frames = fc
    m.f0 = first
    m.f1 = last
    m.loops = loops
End Sub

' ParticleCollide sets how e's particles meet grounds and walls: "none", "bounce" (normal speed times
' -bounce, tangential speed times 1 - friction, resting at or below 30 px/s), "stick" (stops for good) or
' "die". bounce and friction are 0-1. Particles that stuck earlier stay stuck when the mode changes.
Public Sub ParticleCollide(e As Integer, mode As String, Optional bounce As Double = 0.4, Optional friction As Double = 0.2)
    Dim m As __PtEmitter = __PtEm(e)
    Dim c As Integer
    Select Case LCase(mode)
        Case "none"
            c = 0
        Case "bounce"
            c = 1
        Case "stick"
            c = 2
        Case "die"
            c = 3
        Case Else
            __PtFail(5)
    End Select
    __PtCheck(bounce, 0, 1)
    __PtCheck(friction, 0, 1)
    m.collide = c
    m.bounce = bounce
    m.friction = friction
End Sub

' ParticleOnDeath links the deaths of age of e's particles to target: each one bursts count (0-1000)
' particles of target where it died, passing on inherit (0-1) of its velocity. target may be e itself.
' count 0 removes the link (target is then not checked). A freed target makes the link inert.
Public Sub ParticleOnDeath(e As Integer, target As Integer, count As Integer, Optional inherit As Double = 0)
    Dim m As __PtEmitter = __PtEm(e)
    If __PtLinkOk(target, count, inherit) Then
        m.deathT = target
        m.deathN = count
        m.deathInh = inherit
    Else
        m.deathT = 0
        m.deathN = 0
        m.deathInh = 0
    End If
End Sub

' ParticleOnHit links the collisions of e's particles to target: a die contact, or a bounce or stick contact
' above 30 px/s, bursts count (0-1000) particles of target at the contact point, passing on inherit (0-1) of
' the bounced velocity. target may be e itself; count 0 removes the link (target is then not checked).
Public Sub ParticleOnHit(e As Integer, target As Integer, count As Integer, Optional inherit As Double = 0)
    Dim m As __PtEmitter = __PtEm(e)
    If __PtLinkOk(target, count, inherit) Then
        m.hitT = target
        m.hitN = count
        m.hitInh = inherit
    Else
        m.hitT = 0
        m.hitN = 0
        m.hitInh = 0
    End If
End Sub

' ParticlePosition moves the emitter; rate spawns follow the path unless jump is set.
Public Sub ParticlePosition(e As Integer, x As Double, y As Double, Optional jump As Boolean = False)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(x, -1e300, 1e300)
    __PtCheck(y, -1e300, 1e300)
    m.x = x
    m.y = y
    If jump Then
        m.lx = x
        m.ly = y
    End If
End Sub

' ParticleBurst spawns count particles at the emitter; those beyond the free room are dropped.
Public Sub ParticleBurst(e As Integer, count As Integer)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(count, 0, __PT_MAXN)
    __PtBurst(m, m.x, m.y, count, 0, 0)
End Sub

' ParticleBurstAt spawns count particles around x, y without moving the emitter.
Public Sub ParticleBurstAt(e As Integer, x As Double, y As Double, count As Integer)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(x, -1e300, 1e300)
    __PtCheck(y, -1e300, 1e300)
    __PtCheck(count, 0, __PT_MAXN)
    __PtBurst(m, x, y, count, 0, 0)
End Sub

' UpdateParticles advances every emitter by dt seconds (-1 uses DeltaTime; capped at 0.1), then runs the
' queued sub-emitter bursts.
Public Sub UpdateParticles(Optional dt As Double = -1)
    Dim d As Double = dt
    If d = -1 Then
        d = DeltaTime()
    ElseIf Not (d >= 0) Then
        __PtFail(5)
    End If
    If d > 0.1 Then d = 0.1
    If __pt Is Nothing Then Return
    Dim w As __PtWorld = __pt
    Dim k As Integer
    For k = 0 To w.ecount - 1
        __PtStep(w, w.em(w.eord(k)), d)
    Next
    If w.qlen > 0 Then __PtRunEvents(w)
End Sub

' DrawParticles draws emitter e, or all emitters in creation order for e = 0.
Public Sub DrawParticles(Optional e As Integer = 0)
    If e <> 0 Then
        __PtDraw(__PtEm(e))
        Return
    End If
    If __pt Is Nothing Then Return
    Dim k As Integer
    For k = 0 To __pt.ecount - 1
        __PtDraw(__pt.em(__pt.eord(k)))
    Next
End Sub

' ParticleCount returns the live particles of emitter e, or of all emitters for e = 0.
Public Function ParticleCount(Optional e As Integer = 0) As Integer
    If e <> 0 Then Return __PtEm(e).n
    If __pt Is Nothing Then Return 0
    Dim total As Integer = 0
    Dim k As Integer
    For k = 0 To __pt.ecount - 1
        total += __pt.em(__pt.eord(k)).n
    Next
    Return total
End Function

' ---- 7. Spawning ----

' __PtSpawn appends one particle when there is room: it is placed by the shape around x, y, moves by speed,
' direction and spread plus ivx, ivy, and is advanced by pre seconds. Each statement draws at most one random
' number, so the order of the draws is fixed: shape, direction, speed, life, spin (two), frame, size.
Private Sub __PtSpawn(m As __PtEmitter, x As Double, y As Double, ivx As Double, ivy As Double, pre As Double)
    Dim i As Integer = m.n
    If i >= m.cap Then Return
    Dim ox As Double = 0
    Dim oy As Double = 0
    Dim u As Double
    Dim sn As Double
    Dim cs As Double
    Select Case m.shape
        Case 1
            u = __PtRnd(m) - 0.5
            ox = u * m.shapeW
            oy = u * m.shapeH
        Case 2
            u = Sqr(__PtRnd(m))
            __PtSinCos(360 * __PtRnd(m), sn, cs)
            ox = u * cs * m.shapeW
            oy = u * sn * m.shapeH
        Case 3
            __PtSinCos(360 * __PtRnd(m), sn, cs)
            ox = cs * m.shapeW
            oy = sn * m.shapeH
        Case 4
            ox = (__PtRnd(m) - 0.5) * m.shapeW
            oy = (__PtRnd(m) - 0.5) * m.shapeH
    End Select
    __PtSinCos(m.heading + m.spread * __PtRndS(m), sn, cs)
    u = m.speed * (1 + m.speedSpread * __PtRndS(m))
    Dim vx As Double = cs * u + ivx
    Dim vy As Double = sn * u + ivy
    Dim lf As Double = m.life * (1 + m.lifeSpread * __PtRndS(m))
    If lf < 0.001 Then lf = 0.001
    Dim a As Double = 0
    Dim sw As Double = 0
    If m.spinOn Then
        a = 360 * __PtRnd(m)
        sw = m.spinMin + (m.spinMax - m.spinMin) * __PtRnd(m)
    End If
    Dim fr As Integer = m.f0
    If m.loops = 0 AndAlso m.f1 > m.f0 Then
        fr = m.f0 + CInt(Int(__PtRnd(m) * (m.f1 - m.f0 + 1)))
        If fr > m.f1 Then fr = m.f1
    End If
    m.px(i) = x + ox + vx * pre
    m.py(i) = y + oy + vy * pre
    m.vx(i) = vx
    m.vy(i) = vy
    m.age(i) = pre
    m.inv(i) = 1 / lf
    m.ang(i) = a + sw * pre
    m.spin(i) = sw
    m.szk(i) = 1 + m.sizeSpread * __PtRndS(m)
    m.pf(i) = fr
    m.n = i + 1
End Sub

' __PtBurst spawns count particles around x, y with the inherited velocity ivx, ivy. Particles beyond the free
' room are dropped.
Private Sub __PtBurst(m As __PtEmitter, x As Double, y As Double, count As Integer, ivx As Double, ivy As Double)
    Dim todo As Integer = Min(count, m.cap - m.n)
    Dim k As Integer
    For k = 1 To todo
        __PtSpawn(m, x, y, ivx, ivy, 0)
    Next
End Sub

' __PtEmitRate spawns rate * dt particles along the path from (lx, ly) to (x, y); the fraction carries over in
' acc. Each particle starts at its point of the path and is advanced by the rest of the frame.
' f is capped at 1: rounding can put the last birth of a frame a hair after its end, which would give a negative
' age and the look table index -1.
Private Sub __PtEmitRate(m As __PtEmitter, dt As Double)
    Dim carry As Double = m.acc
    Dim total As Double = m.rate * dt
    Dim whole As Double
    Dim cnt As Integer
    Dim f As Double
    Dim k As Integer
    If total > 0 Then
        whole = Int(carry + total)
        m.acc = carry + total - whole
        cnt = m.cap - m.n
        If whole < cnt Then cnt = CInt(whole)
        For k = 1 To cnt
            f = (k - carry) / total
            If f > 1 Then f = 1
            __PtSpawn(m, m.lx + (m.x - m.lx) * f, m.ly + (m.y - m.ly) * f, 0, 0, (1 - f) * dt)
        Next
    End If
    m.lx = m.x
    m.ly = m.y
End Sub

' ---- 8. Update step ----

' __PtStep advances one emitter by dt in the order of Part 0 section 8.6: rate spawns, zone forces, integration,
' collision, then the kill pass (swap-remove for blend 1, stable compaction for blends 0 and 2).
Private Sub __PtStep(w As __PtWorld, m As __PtEmitter, dt As Double)
    Dim nOld As Integer = m.n
    __PtEmitRate(m, dt)
    If m.zf > 0 AndAlso w.nforce > 0 Then __PtZones(w, m, dt, nOld)
    Dim px() As Double = m.px
    Dim py() As Double = m.py
    Dim vx() As Double = m.vx
    Dim vy() As Double = m.vy
    Dim age() As Double = m.age
    Dim inv() As Double = m.inv
    Dim ang() As Double = m.ang
    Dim spin() As Double = m.spin
    Dim szk() As Double = m.szk
    Dim pf() As Integer = m.pf
    Dim ox() As Double = w.ox
    Dim oy() As Double = w.oy
    Dim solid As Boolean = m.collide <> 0 AndAlso w.nsolid > 0
    Dim turn As Boolean = m.spinOn
    Dim gdx As Double = m.gx * dt
    Dim gdy As Double = m.gy * dt
    Dim damp As Double = 1 / (1 + m.drag * dt)
    Dim i As Integer
    For i = 0 To nOld - 1
        If (pf(i) And __PT_STUCK) = 0 Then
            If solid Then
                ox(i) = px(i)
                oy(i) = py(i)
            End If
            vx(i) = (vx(i) + gdx) * damp
            vy(i) = (vy(i) + gdy) * damp
            px(i) += vx(i) * dt
            py(i) += vy(i) * dt
            If turn Then ang(i) += spin(i) * dt
        End If
        age(i) += dt
    Next
    If solid Then __PtCollide(w, m, dt, nOld)
    Dim n As Integer = m.n
    Dim dies As Boolean = m.deathN > 0
    Dim j As Integer = 0
    If m.blend = 1 Then
        i = 0
        Do While i < n
            If (pf(i) And __PT_KILL) <> 0 OrElse age(i) * inv(i) >= 1 Then
                If dies AndAlso (pf(i) And __PT_KILL) = 0 Then __PtDied(w, m, i)
                n -= 1
                px(i) = px(n)
                py(i) = py(n)
                vx(i) = vx(n)
                vy(i) = vy(n)
                age(i) = age(n)
                inv(i) = inv(n)
                ang(i) = ang(n)
                spin(i) = spin(n)
                szk(i) = szk(n)
                pf(i) = pf(n)
            Else
                i += 1
            End If
        Loop
    Else
        For i = 0 To n - 1
            If (pf(i) And __PT_KILL) = 0 AndAlso age(i) * inv(i) < 1 Then
                If j < i Then
                    px(j) = px(i)
                    py(j) = py(i)
                    vx(j) = vx(i)
                    vy(j) = vy(i)
                    age(j) = age(i)
                    inv(j) = inv(i)
                    ang(j) = ang(i)
                    spin(j) = spin(i)
                    szk(j) = szk(i)
                    pf(j) = pf(i)
                End If
                j += 1
            ElseIf dies AndAlso (pf(i) And __PT_KILL) = 0 Then
                __PtDied(w, m, i)
            End If
        Next
        n = j
    End If
    m.n = n
End Sub

' ---- 9. Look table and drawing ----

' __PtLut fills the 64-entry look table. Entry k holds the colour and alpha at t = k / 63 of the life: the colour
' goes from c0 over cMid (when set) to c1 with each channel rounded, the alpha from a0 to a1 times the fade ramps.
Private Sub __PtLut(m As __PtEmitter)
    Dim k As Integer
    Dim t As Double
    Dim u As Double
    Dim ca As Integer
    Dim cb As Integer
    Dim r As Double
    Dim g As Double
    Dim b As Double
    Dim al As Double
    For k = 0 To 63
        t = k / 63.0
        ca = m.c0
        cb = m.c1
        u = t
        If m.cMid >= 0 Then
            If t < 0.5 Then
                cb = m.cMid
                u = 2 * t
            Else
                ca = m.cMid
                u = 2 * t - 1
            End If
        End If
        r = ((ca \ 65536) And 255) + (((cb \ 65536) And 255) - ((ca \ 65536) And 255)) * u
        g = ((ca \ 256) And 255) + (((cb \ 256) And 255) - ((ca \ 256) And 255)) * u
        b = (ca And 255) + ((cb And 255) - (ca And 255)) * u
        m.lc(k) = CInt(Int(r + 0.5)) * 65536 + CInt(Int(g + 0.5)) * 256 + CInt(Int(b + 0.5))
        al = m.a0 + (m.a1 - m.a0) * t
        If t < m.fadeIn Then al = al * t / m.fadeIn
        If t > 1 - m.fadeOut Then al = al * (1 - t) / m.fadeOut
        m.la(k) = al
    Next
End Sub

' __PtDraw draws the live particles of m in storage order with the look table entry at t * 64, the width
' (s0 + (s1 - s0) * t) * szk, the angle (or the velocity direction with align) and the frame.
Private Sub __PtDraw(m As __PtEmitter)
    Dim px() As Double = m.px
    Dim py() As Double = m.py
    Dim vx() As Double = m.vx
    Dim vy() As Double = m.vy
    Dim age() As Double = m.age
    Dim inv() As Double = m.inv
    Dim ang() As Double = m.ang
    Dim szk() As Double = m.szk
    Dim pf() As Integer = m.pf
    Dim lc() As Integer = m.lc
    Dim la() As Double = m.la
    Dim img As Integer = m.image
    Dim bl As Integer = m.blend
    Dim lp As Integer = m.loops
    Dim f0 As Integer = m.f0
    Dim nf As Integer = m.f1 - m.f0 + 1
    Dim s0 As Double = m.s0
    Dim ds As Double = m.s1 - m.s0
    Dim aligned As Boolean = m.align
    Dim i As Integer
    Dim k As Integer
    Dim fr As Integer
    Dim t As Double
    Dim a As Double
    Dim wd As Double
    Dim an As Double
    Dim u As Double
    For i = 0 To m.n - 1
        t = age(i) * inv(i)
        If t > 1 Then t = 1
        k = CInt(Int(t * 64))
        If k > 63 Then k = 63
        a = la(k)
        wd = (s0 + ds * t) * szk(i)
        If a > 0 AndAlso wd > 0 Then
            If aligned Then
                an = __PtAtan2(vy(i), vx(i))
            Else
                an = ang(i)
            End If
            If lp = 0 Then
                fr = pf(i) And __PT_FRAME
            ElseIf nf = 1 Then
                fr = f0
            Else
                u = t * lp
                fr = CInt(Int((u - Int(u)) * nf))
                If fr >= nf Then fr = nf - 1
                fr += f0
            End If
            __PartDraw(img, px(i), py(i), an, wd, fr, lc(k), a, bl)
        End If
    Next
End Sub

' ---- 10. Hooks filled by P3 ----

' __PtZones adds every wind and attractor acceleration, times the zone factor of m and dt, to the velocity of
' the particles [0, count) of m that are not stuck, at their positions from the start of the update (Part 0
' contract F, section 8.7). Zones act in slot order; the loop ends after the last of the w.nforce force zones.
Private Sub __PtZones(w As __PtWorld, m As __PtEmitter, dt As Double, count As Integer)
    Dim k As Integer
    Dim seen As Integer
    Dim f As Double = m.zf * dt
    For k = 0 To __PT_MAXZ - 1
        If w.zkind(k) = 1 Then
            __PtWindApply(m, count, w.zfx(k) * f, w.zfy(k) * f, w.zx(k), w.zy(k), w.zw(k), w.zh(k))
            seen += 1
        ElseIf w.zkind(k) = 2 Then
            __PtPullApply(m, count, w.zx(k), w.zy(k), w.zw(k), w.zfx(k) * f)
            seen += 1
        End If
        If seen >= w.nforce Then Exit For
    Next
End Sub

' __PtCollide tests the particles [0, count) of m, which this update integrated, against every ground and
' wall in slot order (Part 0 contract F, section 8.7). Their start positions are in w.ox and w.oy. Stuck and
' killed particles are skipped; particles born in this update (index >= count) collide from the next update
' on (D14). The loop ends after the last of the w.nsolid solid zones.
Private Sub __PtCollide(w As __PtWorld, m As __PtEmitter, dt As Double, count As Integer)
    Dim k As Integer
    Dim seen As Integer
    For k = 0 To __PT_MAXZ - 1
        If w.zkind(k) = 3 Then
            __PtGroundHits(w, m, count, w.zy(k))
            seen += 1
        ElseIf w.zkind(k) = 4 Then
            __PtWallHits(w, m, count, w.zx(k), w.zy(k), w.zx(k) + w.zw(k), w.zy(k) + w.zh(k))
            seen += 1
        End If
        If seen >= w.nsolid Then Exit For
    Next
End Sub

' __PtDied queues the OnDeath burst of particle i of m, which dies of age, at its position with its velocity
' times the inherit fraction (Part 0 contract F, section 8.7).
Private Sub __PtDied(w As __PtWorld, m As __PtEmitter, i As Integer)
    __PtQueue(w, m.deathT, m.deathN, m.px(i), m.py(i), m.vx(i) * m.deathInh, m.vy(i) * m.deathInh)
End Sub

' __PtQueue appends one sub-emitter event: target handle, count, position and inherited velocity. Beyond
' 4,096 events in one update it drops the event silently (Part 0 contract F, section 8.7).
Private Sub __PtQueue(w As __PtWorld, target As Integer, count As Integer, x As Double, y As Double, ivx As Double, ivy As Double)
    Dim k As Integer = w.qlen
    If k >= __PT_MAXQ Then Exit Sub
    w.qt(k) = target
    w.qn(k) = count
    w.qx(k) = x
    w.qy(k) = y
    w.qvx(k) = ivx
    w.qvy(k) = ivy
    w.qlen = k + 1
End Sub

' __PtRunEvents runs the queued bursts in queue order once every emitter has stepped, then empties the queue.
' An event whose target is no longer a live emitter is skipped, so a freed target makes the link inert. The
' new particles first move in the next update, so chains never cascade within one call (Part 0 contract F,
' section 8.7).
Private Sub __PtRunEvents(w As __PtWorld)
    Dim k As Integer
    Dim t As __PtEmitter
    For k = 0 To w.qlen - 1
        t = __PtFind(w.qt(k))
        If Not (t Is Nothing) Then __PtBurst(t, w.qx(k), w.qy(k), w.qn(k), w.qvx(k), w.qvy(k))
    Next
    w.qlen = 0
End Sub

' ---- 11. Public zone procedures ----

' ParticleWind adds a wind zone: an acceleration of forceX, forceY in px/s per second inside the rectangle
' with its top left at x, y. A width or height of 0 means everywhere. A 65th zone is error 7.
Public Function ParticleWind(forceX As Double, forceY As Double, Optional x As Double = 0, Optional y As Double = 0, Optional width As Double = 0, Optional height As Double = 0) As Integer
    Dim w As __PtWorld = __PtW()
    Dim s As Integer
    __PtCheck(forceX, -1E300, 1E300)
    __PtCheck(forceY, -1E300, 1E300)
    __PtCheck(x, -1E300, 1E300)
    __PtCheck(y, -1E300, 1E300)
    __PtCheck(width, 0, 1E300)
    __PtCheck(height, 0, 1E300)
    s = __PtNewZone(1)
    w.zx(s) = x
    w.zy(s) = y
    w.zw(s) = width
    w.zh(s) = height
    w.zfx(s) = forceX
    w.zfy(s) = forceY
    Return __PtHandle(w.zgen(s), __PT_ZONE, s)
End Function

' ParticleAttractor adds an attractor at x, y: it pulls with strength * (1 - d / radius) px/s per second
' towards the centre, falling to 0 at the radius (> 0). A negative strength repels.
Public Function ParticleAttractor(x As Double, y As Double, radius As Double, strength As Double) As Integer
    Dim w As __PtWorld = __PtW()
    Dim s As Integer
    __PtCheck(x, -1E300, 1E300)
    __PtCheck(y, -1E300, 1E300)
    __PtCheck(radius, 0, 1E300)
    __PtCheck(strength, -1E300, 1E300)
    If radius = 0 Then __PtFail(5)
    s = __PtNewZone(2)
    w.zx(s) = x
    w.zy(s) = y
    w.zw(s) = radius
    w.zfx(s) = strength
    Return __PtHandle(w.zgen(s), __PT_ZONE, s)
End Function

' ParticleGround adds a horizontal line at y. Particles of colliding emitters that cross it downwards collide.
Public Function ParticleGround(y As Double) As Integer
    Dim w As __PtWorld = __PtW()
    Dim s As Integer
    __PtCheck(y, -1E300, 1E300)
    s = __PtNewZone(3)
    w.zy(s) = y
    Return __PtHandle(w.zgen(s), __PT_ZONE, s)
End Function

' ParticleWall adds a solid rectangle with its top left at x, y; width and height are > 0.
Public Function ParticleWall(x As Double, y As Double, width As Double, height As Double) As Integer
    Dim w As __PtWorld = __PtW()
    Dim s As Integer
    __PtCheck(x, -1E300, 1E300)
    __PtCheck(y, -1E300, 1E300)
    __PtCheck(width, 0, 1E300)
    __PtCheck(height, 0, 1E300)
    If width = 0 OrElse height = 0 Then __PtFail(5)
    s = __PtNewZone(4)
    w.zx(s) = x
    w.zy(s) = y
    w.zw(s) = width
    w.zh(s) = height
    Return __PtHandle(w.zgen(s), __PT_ZONE, s)
End Function

' MoveParticleZone moves the top left of a wind zone or wall, the centre of an attractor, or the line of a
' ground (x is then ignored).
Public Sub MoveParticleZone(z As Integer, x As Double, y As Double)
    Dim w As __PtWorld = __PtW()
    Dim s As Integer = __PtZone(z)
    __PtCheck(x, -1E300, 1E300)
    __PtCheck(y, -1E300, 1E300)
    If w.zkind(s) <> 3 Then w.zx(s) = x
    w.zy(s) = y
End Sub

' ParticleZoneForce sets the acceleration of a wind zone (forceX, forceY) or the strength of an attractor
' (forceX). A ground or a wall is error 5.
Public Sub ParticleZoneForce(z As Integer, forceX As Double, Optional forceY As Double = 0)
    Dim w As __PtWorld = __PtW()
    Dim s As Integer = __PtZone(z)
    __PtCheck(forceX, -1E300, 1E300)
    __PtCheck(forceY, -1E300, 1E300)
    If w.zkind(s) = 1 Then
        w.zfx(s) = forceX
        w.zfy(s) = forceY
    ElseIf w.zkind(s) = 2 Then
        w.zfx(s) = forceX
    Else
        __PtFail(5)
    End If
End Sub

' FreeParticleZone removes a zone. Its handle becomes invalid; the slot is used again with the next generation.
Public Sub FreeParticleZone(z As Integer)
    Dim w As __PtWorld = __PtW()
    Dim s As Integer = __PtZone(z)
    If w.zkind(s) <= 2 Then
        w.nforce -= 1
    Else
        w.nsolid -= 1
    End If
    w.zkind(s) = 0
    w.zgen(s) = w.zgen(s) + 1
    w.zcount -= 1
End Sub

' __PtNewZone takes the lowest free zone slot for kind (1 wind, 2 attractor, 3 ground, 4 wall), clears its
' geometry and force, counts it in zcount and in nforce or nsolid, and returns the slot. A slot whose
' generation has passed 4,194,303 is never taken again (Part 0 section 8.4). A 65th live zone, or no slot
' left, is error 7.
Private Function __PtNewZone(kind As Integer) As Integer
    Dim w As __PtWorld = __PtW()
    Dim s As Integer
    If w.zcount < __PT_MAXZ Then
        For s = 0 To __PT_MAXZ - 1
            If w.zkind(s) = 0 AndAlso w.zgen(s) <= 4194303 Then
                w.zkind(s) = kind
                w.zx(s) = 0
                w.zy(s) = 0
                w.zw(s) = 0
                w.zh(s) = 0
                w.zfx(s) = 0
                w.zfy(s) = 0
                w.zcount += 1
                If kind <= 2 Then
                    w.nforce += 1
                Else
                    w.nsolid += 1
                End If
                Return s
            End If
        Next
    End If
    __PtFail(7)
    Return 0
End Function

' __PtWindApply adds ax, ay to the velocity of the particles [0, count) of m that are not stuck and lie in
' the rectangle with its top left at x, y and the size wd x ht; a width or height of 0 means everywhere.
Private Sub __PtWindApply(m As __PtEmitter, count As Integer, ax As Double, ay As Double, x As Double, y As Double, wd As Double, ht As Double)
    Dim i As Integer
    Dim x2 As Double = x + wd
    Dim y2 As Double = y + ht
    Dim everywhere As Boolean = (wd = 0) OrElse (ht = 0)
    For i = 0 To count - 1
        If (m.pf(i) And __PT_STUCK) = 0 Then
            If everywhere OrElse (m.px(i) >= x AndAlso m.px(i) <= x2 AndAlso m.py(i) >= y AndAlso m.py(i) <= y2) Then
                m.vx(i) = m.vx(i) + ax
                m.vy(i) = m.vy(i) + ay
            End If
        End If
    Next
End Sub

' __PtPullApply pulls the particles [0, count) of m that are not stuck towards cx, cy: the speed change is
' s * (1 - d / r) along the unit vector to the centre, where s is strength * zone factor * dt. Nothing
' happens at the centre itself and at or beyond the radius r.
Private Sub __PtPullApply(m As __PtEmitter, count As Integer, cx As Double, cy As Double, r As Double, s As Double)
    Dim i As Integer
    Dim dx As Double
    Dim dy As Double
    Dim d2 As Double
    Dim a As Double
    Dim r2 As Double = r * r
    Dim sr As Double = s / r
    For i = 0 To count - 1
        If (m.pf(i) And __PT_STUCK) = 0 Then
            dx = cx - m.px(i)
            dy = cy - m.py(i)
            d2 = dx * dx + dy * dy
            If d2 < r2 AndAlso d2 > 0 Then
                a = s / Sqr(d2) - sr
                m.vx(i) = m.vx(i) + dx * a
                m.vy(i) = m.vy(i) + dy * a
            End If
        End If
    Next
End Sub

' ---- 12. Collision helpers ----

' __PtGroundHits tests the particles [0, count) of m against the ground line y = g. A particle collides when
' it crossed the line downwards in this step (start y < g <= end y) or started exactly on the line and moved
' down (start y = g < end y). A start on the line that moves up or along it is no contact. The particle is put
' 0.01 px above the line.
Private Sub __PtGroundHits(w As __PtWorld, m As __PtEmitter, count As Integer, g As Double)
    Dim i As Integer
    For i = 0 To count - 1
        If m.py(i) >= g AndAlso (w.oy(i) < g OrElse (w.oy(i) = g AndAlso m.py(i) > g)) Then
            If (m.pf(i) And (__PT_STUCK Or __PT_KILL)) = 0 Then
                m.py(i) = g - 0.01
                __PtContact(w, m, i, False)
            End If
        End If
    Next
End Sub

' __PtWallHits tests the particles [0, count) of m against the wall x1..x2, y1..y2. A particle that ends the
' step inside entered through the side whose slab its start position lies outside of. A start exactly on a
' face counts as outside that face only when the particle moves into the wall through it (sliding along a
' face or leaving it is no contact). When the start lies outside on both axes, the side crossed last decides
' (gap x * |dy| >= gap y * |dx| means the x side). The particle is put 0.01 px outside that same side. A
' particle that started inside is left alone, and a wall thinner than one step of motion can be tunnelled
' (spec 4.3).
Private Sub __PtWallHits(w As __PtWorld, m As __PtEmitter, count As Integer, x1 As Double, y1 As Double, x2 As Double, y2 As Double)
    Dim i As Integer
    Dim ox As Double
    Dim oy As Double
    Dim ex As Double
    Dim ey As Double
    Dim sx As Integer
    Dim sy As Integer
    For i = 0 To count - 1
        If m.px(i) >= x1 AndAlso m.px(i) <= x2 AndAlso m.py(i) >= y1 AndAlso m.py(i) <= y2 Then
            If (m.pf(i) And (__PT_STUCK Or __PT_KILL)) = 0 Then
                ox = w.ox(i)
                oy = w.oy(i)
                ex = -1
                ey = -1
                sx = 0
                sy = 0
                If ox < x1 OrElse (ox = x1 AndAlso m.px(i) > x1) Then
                    ex = x1 - ox
                    sx = 1
                ElseIf ox > x2 OrElse (ox = x2 AndAlso m.px(i) < x2) Then
                    ex = ox - x2
                    sx = 2
                End If
                If oy < y1 OrElse (oy = y1 AndAlso m.py(i) > y1) Then
                    ey = y1 - oy
                    sy = 1
                ElseIf oy > y2 OrElse (oy = y2 AndAlso m.py(i) < y2) Then
                    ey = oy - y2
                    sy = 2
                End If
                If ex >= 0 AndAlso (ey < 0 OrElse ex * Abs(m.py(i) - oy) >= ey * Abs(m.px(i) - ox)) Then
                    If sx = 1 Then
                        m.px(i) = x1 - 0.01
                    Else
                        m.px(i) = x2 + 0.01
                    End If
                    __PtContact(w, m, i, True)
                ElseIf ey >= 0 Then
                    If sy = 1 Then
                        m.py(i) = y1 - 0.01
                    Else
                        m.py(i) = y2 + 0.01
                    End If
                    __PtContact(w, m, i, False)
                End If
            End If
        End If
    Next
End Sub

' __PtContact answers a contact of particle i of m with a surface; the caller has already put the particle
' on the surface. vertical is True for the left and right sides of a wall (normal along x) and False for
' grounds and the top and bottom of walls (normal along y). The bounced velocity has the normal part times
' -bounce (0 at or below 30 px/s normal speed: the particle rests) and the tangential part times
' 1 - friction. bounce gives the particle that velocity, stick stops it for good and die kills it. A die
' contact, or any contact above 30 px/s, queues the OnHit burst with the bounced velocity times inherit.
Private Sub __PtContact(w As __PtWorld, m As __PtEmitter, i As Integer, vertical As Boolean)
    Dim vn As Double
    Dim vt As Double
    Dim hit As Boolean
    If vertical Then
        vn = m.vx(i)
        vt = m.vy(i)
    Else
        vn = m.vy(i)
        vt = m.vx(i)
    End If
    hit = Abs(vn) > 30
    If hit Then
        vn = -vn * m.bounce
    Else
        vn = 0
    End If
    vt = vt * (1 - m.friction)
    If m.collide = 1 Then
        If vertical Then
            m.vx(i) = vn
            m.vy(i) = vt
        Else
            m.vx(i) = vt
            m.vy(i) = vn
        End If
    ElseIf m.collide = 2 Then
        m.vx(i) = 0
        m.vy(i) = 0
        m.pf(i) = m.pf(i) Or __PT_STUCK
    Else
        m.pf(i) = m.pf(i) Or __PT_KILL
        hit = True
    End If
    If hit AndAlso m.hitN > 0 Then
        If vertical Then
            __PtQueue(w, m.hitT, m.hitN, m.px(i), m.py(i), vn * m.hitInh, vt * m.hitInh)
        Else
            __PtQueue(w, m.hitT, m.hitN, m.px(i), m.py(i), vt * m.hitInh, vn * m.hitInh)
        End If
    End If
End Sub

' ---- 13. Sub-emitter queue ----

' __PtLinkOk checks the arguments of a sub-emitter link: count 0-1000 and inherit 0-1 (5). It returns False
' for count 0, which removes the link; otherwise target must be a live emitter (5) and it returns True.
Private Function __PtLinkOk(target As Integer, count As Integer, inherit As Double) As Boolean
    If count < 0 Or count > __PT_MAXSUB Then __PtFail(5)
    __PtCheck(inherit, 0, 1)
    If count = 0 Then Return False
    Return Not (__PtEm(target) Is Nothing)
End Function

' ---- 14. Presets ----

' __PtPresetId is the number 1-8 of a preset name in any case (spec 4.1), or 0 for an unknown name.
Private Function __PtPresetId(name As String) As Integer
    Select Case LCase(name)
        Case "fire"
            Return 1
        Case "smoke"
            Return 2
        Case "explosion"
            Return 3
        Case "sparks"
            Return 4
        Case "embers"
            Return 5
        Case "rain"
            Return 6
        Case "snow"
            Return 7
        Case "magic"
            Return 8
    End Select
    Return 0
End Function

' __PtPresetMake creates the emitter of preset id with the settings of spec 4.1. "life L +- f" is
' ParticleRate's lifeSpread f; speed and size spreads are fractions. k multiplies sizes, speeds, gravity and
' shape extents. Rain and snow emit along a line 1.3 screen widths wide (ScreenWidth at creation time).
' Settings equal to the fresh defaults (Part 0 section 8.8) are not repeated.
Private Function __PtPresetMake(id As Integer, k As Double) As Integer
    Dim h As Integer
    Select Case id
        Case 1
            ' fire
            h = CreateParticles(600)
            ParticleRate h, 140, 0.9, 0.3
            ParticleMotion h, 70 * k, 270, 14, 0, -60 * k, 0.35
            ParticleDrag h, 0.6
            ParticleShape h, "line", 30 * k
            ParticleLook h, &HFFF0A0, &H5A0A00, 22 * k, 6 * k, &HFF7A1A, 0.3
            ParticleFade h, 0.9, 0, 0.05, 0.3
            ParticleSpin h, -90, 90
        Case 2
            ' smoke
            h = CreateParticles(300)
            ParticleRate h, 22, 3.2, 0.25
            ParticleMotion h, 40 * k, 270, 12, 0, -12 * k, 0.3
            ParticleDrag h, 0.4
            ParticleShape h, "circle", 8 * k, 8 * k
            ParticleLook h, &H5A5A5A, &H2A2A2E, 14 * k, 70 * k, -1, 0.25
            ParticleFade h, 0.55, 0, 0.15, 0.5
            ParticleBlend h, 0
            ParticleSpin h, -30, 30
        Case 3
            ' explosion (burst only)
            h = CreateParticles(400)
            ParticleRate h, 0, 0.7, 0.4
            ParticleMotion h, 260 * k, 270, 180, 0, 120 * k, 0.6
            ParticleDrag h, 2.2
            ParticleLook h, &HFFFFE0, &H401000, 18 * k, 4 * k, &HFF9020, 0.4
            ParticleFade h, 1, 0, 0, 0.4
        Case 4
            ' sparks (burst only)
            h = CreateParticles(500, -1)
            ParticleRate h, 0, 0.8, 0.4
            ParticleMotion h, 220 * k, 270, 70, 0, 420 * k, 0.5
            ParticleDrag h, 0.8
            ParticleLook h, &HFFFFC0, &HFF6000, 4 * k, 1.5 * k
            ParticleSpin h, 0, 0, True
            ParticleCollide h, "bounce", 0.35, 0.3
        Case 5
            ' embers
            h = CreateParticles(300)
            ParticleRate h, 30, 2.5, 0.4
            ParticleMotion h, 50 * k, 270, 30, 0, -25 * k, 0.5
            ParticleDrag h, 0.3, 1.5
            ParticleShape h, "circle", 12 * k, 12 * k
            ParticleLook h, &HFFC060, &HB02000, 4 * k, 2 * k
        Case 6
            ' rain
            h = CreateParticles(1500, -1)
            ParticleRate h, 600, 1.4, 0.1
            ParticleMotion h, 520 * k, 100, 2, 0, 200 * k, 0.1
            ParticleDrag h, 0, 0.4
            ParticleShape h, "line", 1.3 * ScreenWidth() * k
            ParticleLook h, &HB0C8FF, &H8098D0, 18 * k, 18 * k
            ParticleFade h, 0.55, 0.4
            ParticleBlend h, 0
            ParticleSpin h, 0, 0, True
            ParticleCollide h, "die"
        Case 7
            ' snow
            h = CreateParticles(1200)
            ParticleRate h, 90, 9, 0.2
            ParticleMotion h, 35 * k, 90, 25, 0, 6 * k, 0.4
            ParticleDrag h, 0.5, 1.6
            ParticleShape h, "line", 1.3 * ScreenWidth() * k
            ParticleLook h, &HFFFFFF, &HE8F0FF, 5 * k, 4 * k, -1, 0.5
            ParticleFade h, 0.9, 0.9
            ParticleBlend h, 0
            ParticleSpin h, -60, 60
            ParticleCollide h, "stick"
        Case 8
            ' magic
            h = CreateParticles(400)
            ParticleRate h, 60, 1.6, 0.3
            ParticleMotion h, 30 * k, 270, 180, 0, -20 * k, 0.5
            ParticleDrag h, 1.2
            ParticleShape h, "ring", 18 * k, 18 * k
            ParticleLook h, &HE0B0FF, &H2040A0, 7 * k, k, &H60A0FF
            ParticleSpin h, -180, 180
    End Select
    Return h
End Function
