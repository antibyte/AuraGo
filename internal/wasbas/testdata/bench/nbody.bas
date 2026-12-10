' nbody: five bodies in an array of TYPE Body, advanced STEPS times; prints Int(energy * 1e9)
Const STEPS = 500000
Const NBODIES = 5
Const PI = 3.141592653589793
Const SOLAR_MASS = 4 * PI * PI
Const DAYS_PER_YEAR = 365.24

Type Body
    x As Double
    y As Double
    z As Double
    vx As Double
    vy As Double
    vz As Double
    mass As Double
End Type

Dim bodies(NBODIES - 1) As Body

Sub SetBody(idx As Integer, x As Double, y As Double, z As Double, vx As Double, vy As Double, vz As Double, mass As Double)
    bodies(idx).x = x
    bodies(idx).y = y
    bodies(idx).z = z
    bodies(idx).vx = vx
    bodies(idx).vy = vy
    bodies(idx).vz = vz
    bodies(idx).mass = mass
End Sub

Sub OffsetMomentum()
    Dim px As Double = 0
    Dim py As Double = 0
    Dim pz As Double = 0
    Dim i As Integer
    For i = 0 To NBODIES - 1
        px = px + bodies(i).vx * bodies(i).mass
        py = py + bodies(i).vy * bodies(i).mass
        pz = pz + bodies(i).vz * bodies(i).mass
    Next
    bodies(0).vx = -px / SOLAR_MASS
    bodies(0).vy = -py / SOLAR_MASS
    bodies(0).vz = -pz / SOLAR_MASS
End Sub

Sub Advance(dt As Double)
    Dim i As Integer
    Dim j As Integer
    Dim dx As Double
    Dim dy As Double
    Dim dz As Double
    Dim d2 As Double
    Dim mag As Double
    For i = 0 To NBODIES - 1
        For j = i + 1 To NBODIES - 1
            dx = bodies(i).x - bodies(j).x
            dy = bodies(i).y - bodies(j).y
            dz = bodies(i).z - bodies(j).z
            d2 = dx * dx + dy * dy + dz * dz
            mag = dt / (d2 * Sqr(d2))
            bodies(i).vx = bodies(i).vx - dx * bodies(j).mass * mag
            bodies(i).vy = bodies(i).vy - dy * bodies(j).mass * mag
            bodies(i).vz = bodies(i).vz - dz * bodies(j).mass * mag
            bodies(j).vx = bodies(j).vx + dx * bodies(i).mass * mag
            bodies(j).vy = bodies(j).vy + dy * bodies(i).mass * mag
            bodies(j).vz = bodies(j).vz + dz * bodies(i).mass * mag
        Next
    Next
    For i = 0 To NBODIES - 1
        bodies(i).x = bodies(i).x + dt * bodies(i).vx
        bodies(i).y = bodies(i).y + dt * bodies(i).vy
        bodies(i).z = bodies(i).z + dt * bodies(i).vz
    Next
End Sub

Function Energy() As Double
    Dim e As Double = 0
    Dim i As Integer
    Dim j As Integer
    Dim dx As Double
    Dim dy As Double
    Dim dz As Double
    For i = 0 To NBODIES - 1
        e = e + 0.5 * bodies(i).mass * (bodies(i).vx * bodies(i).vx + bodies(i).vy * bodies(i).vy + bodies(i).vz * bodies(i).vz)
        For j = i + 1 To NBODIES - 1
            dx = bodies(i).x - bodies(j).x
            dy = bodies(i).y - bodies(j).y
            dz = bodies(i).z - bodies(j).z
            e = e - bodies(i).mass * bodies(j).mass / Sqr(dx * dx + dy * dy + dz * dz)
        Next
    Next
    Return e
End Function

SetBody 0, 0, 0, 0, 0, 0, 0, SOLAR_MASS
SetBody 1, 4.84143144246472090e+00, -1.16032004402742839e+00, -1.03622044471123109e-01, 1.66007664274403694e-03 * DAYS_PER_YEAR, 7.69901118419740425e-03 * DAYS_PER_YEAR, -6.90460016972063023e-05 * DAYS_PER_YEAR, 9.54791938424326609e-04 * SOLAR_MASS
SetBody 2, 8.34336671824457987e+00, 4.12479856412430479e+00, -4.03523417114321381e-01, -2.76742510726862411e-03 * DAYS_PER_YEAR, 4.99852801234917238e-03 * DAYS_PER_YEAR, 2.30417297573763929e-05 * DAYS_PER_YEAR, 2.85885980666130812e-04 * SOLAR_MASS
SetBody 3, 1.28943695621391310e+01, -1.51111514016986312e+01, -2.23307578892655734e-01, 2.96460137564761618e-03 * DAYS_PER_YEAR, 2.37847173959480950e-03 * DAYS_PER_YEAR, -2.96589568540237556e-05 * DAYS_PER_YEAR, 4.36624404335156298e-05 * SOLAR_MASS
SetBody 4, 1.53796971148509165e+01, -2.59193146099879641e+01, 1.79258772950371181e-01, 2.68067772490389322e-03 * DAYS_PER_YEAR, 1.62824170038242295e-03 * DAYS_PER_YEAR, -9.51592254519715870e-05 * DAYS_PER_YEAR, 5.15138902046611451e-05 * SOLAR_MASS
OffsetMomentum
Dim n As Integer
For n = 1 To STEPS
    Advance 0.01
Next
Print CLng(Int(Energy() * 1e9))
