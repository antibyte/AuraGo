package reference

// langTopics are the P4a language topics (P4a Part 0 section 11.3), in
// reference order after "sound". The examples avoid builtin names, declare
// every name once and compile at L1 without any diagnostic.
var langTopics = []topic{
	{
		ID:       "classes",
		Title:    "Classes and interfaces",
		Keywords: []string{"Class", "End Class", "New", "Me", "MyBase", "Inherits", "Overridable", "Overrides", "MustInherit", "MustOverride", "NotInheritable", "Shared", "Protected", "Interface", "Implements", "Nothing", "IsNot", "TypeOf", "DirectCast", "TryCast"},
		Body: "Class Name ... End Class declares a reference type with fields, methods, properties and constructors (Sub New). New Name(args) creates an object, and a variable holds a reference to it, so two variables can share one object. A class variable starts as Nothing; calling a member on Nothing raises runtime error 91.\n" +
			"Fields declared with Dim or without a modifier are Private; methods, properties and constructors are Public, and Protected members are visible in subclasses. Shared members exist once per class. Me is the current object.\n" +
			"Inherits Base, first in the body, makes a subclass. Overrides replaces an Overridable method; a MustInherit class can leave MustOverride members to its subclasses, and NotInheritable forbids subclasses. MyBase.M() calls the base version, and MyBase.New(...) must be the first statement of a constructor.\n" +
			"Interface IName lists members without bodies; a class that Implements IName needs them as Public members with the same signatures. a Is b compares references. TypeOf x Is T tests the class, TryCast(x, T) gives Nothing on a mismatch, and DirectCast(x, T) raises error 13.",
		Example: `' Objects are made with New; variables hold references to them.
Interface IGreeter
    Function Greet(who As String) As String
End Interface
Class Animal
    Public Name As String
    Private legs As Integer
    Sub New(n As String, legCount As Integer)
        Name = n
        legs = legCount
    End Sub
    Overridable Function Noise() As String
        Return "..."
    End Function
    Function Describe() As String
        Return Name & " (" & legs & " legs) says " & Noise()
    End Function
End Class
Class Dog
    Inherits Animal
    Implements IGreeter
    Sub New(n As String)
        MyBase.New(n, 4)
    End Sub
    Overrides Function Noise() As String
        Return "woof"
    End Function
    Function Greet(who As String) As String
        Return Name & " wags at " & who
    End Function
End Class
Dim pets(1) As Animal
pets(0) = New Animal("Snail", 0)
pets(1) = New Dog("Rex")
Dim i As Integer
For i = 0 To 1
    Print pets(i).Describe()
Next
Dim g As IGreeter = TryCast(pets(1), IGreeter)
If g IsNot Nothing Then Print g.Greet("Ada")
Dim same As Animal = pets(1)
Print "same object: "; same Is pets(1); ", a Dog: "; TypeOf same Is Dog
`,
	},
	{
		ID:       "properties",
		Title:    "Properties and operators",
		Keywords: []string{"Property", "End Property", "Get", "Set", "ReadOnly", "Default", "Operator", "End Operator", "Vec2", "Vec3"},
		Body: "A property looks like a field but runs code. Property Name As T [= value] alone is an auto-property that stores the value. A full property has a Get block that returns the value and a Set(value As T) block that stores it; ReadOnly drops Set. Read and write it like a field: a.Balance -= 5 runs Get, then Set.\n" +
			"A Default property with parameters lets an object be indexed: shelf(2) means shelf.Item(2).\n" +
			"Operator +(a As T, b As T) As T ... End Operator defines an operator for a class or TYPE; at least one parameter has that type. Binary + - * / Mod ^ & = <> < > <= >= And Or Xor and unary - Not are allowed, and a += b then works too.\n" +
			"A TYPE can also hold methods, Sub New, properties, operators and Const, and T(args) builds a value through its Sub New. A TYPE method changes the variable it is called on. The built-in TYPEs Vec2 and Vec3 work this way: Vec2(3, 4) * 2, a.Length(), a.Dot(b), a.Normalized().",
		Example: `' Properties run code on reads and writes; operators work on your own types.
Class Account
    Private cents As Long
    Public Property Owner As String = "nobody"
    Public Property Balance As Double
        Get
            Return cents / 100
        End Get
        Set(value As Double)
            If value < 0 Then value = 0
            cents = CLng(value * 100)
        End Set
    End Property
    Public ReadOnly Property Report As String
        Get
            Return Owner & " has " & Balance
        End Get
    End Property
End Class
Class Shelf
    Private books(4) As String
    Public Default Property Item(i As Integer) As String
        Get
            Return books(i)
        End Get
        Set(value As String)
            books(i) = value
        End Set
    End Property
End Class
Type Coins
    Count As Integer
    Sub New(n As Integer)
        Count = n
    End Sub
    Operator +(a As Coins, b As Coins) As Coins
        Return Coins(a.Count + b.Count)
    End Operator
End Type
Dim acc As New Account
acc.Owner = "Ada"
acc.Balance = 12.5
Print acc.Report
acc.Balance -= 20
Print acc.Report
Dim s As New Shelf
s(0) = "Dune"
s.Item(1) = "Emma"
Print s(0); " and "; s(1)
Dim purse As Coins = Coins(3) + Coins(4)
purse += Coins(1)
Print "coins:"; purse.Count
Dim v As Vec2 = Vec2(3, 4) * 2
Print "vector"; v.X; v.Y; ", length"; v.Length()
`,
	},
	{
		ID:       "enums",
		Title:    "Enums",
		Keywords: []string{"Enum", "End Enum"},
		Body: "Enum Name ... End Enum lists named Integer constants. The first member is 0 and each next one adds 1, unless it gives its own value: Green = 10. Members are written Name.Member, like Light.Red.\n" +
			"An enum is a type of its own: a variable As Light accepts only Light values, values of one enum compare with = <> < > <= >=, and Select Case works on them.\n" +
			"Conversions are explicit: CInt(lamp) or CType(lamp, Integer) gives the number, and CType(n, Light) turns a number back into a Light without checking it. Print and & show the number.\n" +
			"Enums can be Map keys and Set items. A Public Enum in a module is visible to the modules that import it.",
		Example: `' An enum names related Integer constants and is a type of its own.
Enum Light
    Red
    Yellow
    Green = 10
End Enum
Function NextLight(c As Light) As Light
    Select Case c
        Case Light.Red
            Return Light.Green
        Case Light.Green
            Return Light.Yellow
        Case Else
            Return Light.Red
    End Select
End Function
Dim lamp As Light = Light.Red
Dim i As Integer
For i = 1 To 4
    Print "step"; i; ": light"; lamp; ", go: "; lamp = Light.Green
    lamp = NextLight(lamp)
Next
Dim code As Integer = CInt(Light.Yellow) + 1
Print "Yellow + 1 ="; code; ", back to a Light:"; CType(code, Light)
`,
	},
	{
		ID:       "lambdas",
		Title:    "Lambdas and function values",
		Keywords: []string{"Lambda", "Closure", "AddressOf", "Delegate", "Event", "AddHandler", "RemoveHandler", "RaiseEvent"},
		Body: "A lambda is a function written inside an expression. Function(x) x * 2 returns its expression, Sub(s) Print s runs one statement, and a multi-line Function(a As Integer) As Integer ... End Function or Sub() ... End Sub holds a whole body.\n" +
			"Function types describe them: Function(Integer, Integer) As Integer and Sub(String). A variable, parameter, field or result of such a type holds a lambda, and f(args) calls it; f() calls one without arguments. Such a value starts as Nothing, and calling Nothing raises error 91.\n" +
			"With a target type, parameters need no As; without one, every parameter needs As. Lambda parameters are always ByVal.\n" +
			"A lambda shares captured locals after return. It cannot capture ByRef parameters. Use AddressOf Compare for a named procedure or AddressOf obj.Compare to bind the current receiver. Delegate Function CompareFn(a As Integer, b As Integer) As Boolean names a signature.\n" +
			"Event Changed(n As Integer) declares a notification. AddHandler Changed, AddressOf Show subscribes a matching Sub. RaiseEvent Changed(1) invokes the current subscribers in order. RemoveHandler Changed, AddressOf Show removes one matching registration.",
		Example: `' Lambdas are function values; a lambda can capture the variables around it.
Function Apply(f As Function(Integer) As Integer, v As Integer) As Integer
    Return f(v)
End Function
Function MakeCounter() As Function() As Integer
    Dim n As Integer
    Return Function() As Integer
        n += 1
        Return n
    End Function
End Function
Dim twice As Function(Integer) As Integer = Function(x) x * 2
Dim shout As Sub(String) = Sub(s) Print UCase(s) & "!"
Dim tick As Function() As Integer = MakeCounter()
Print twice(21); Apply(twice, 5); Apply(Function(x) x + 100, 1)
shout("hello")
Print "ticks:"; tick(); tick(); tick()
Dim later As Sub()
Print "later is set: "; later IsNot Nothing
`,
	},
	{
		ID:       "values",
		Title:    "Exact values, optional values and tuples",
		Keywords: []string{"UInteger", "ULong", "Decimal", "Date", "Char", "HasValue", "Value", "Item1", "Tuple", "Nullable"},
		Body: "UInteger and ULong store unsigned 32-bit and 64-bit integers. Append UI or UL to a literal. Decimal uses base ten. Append D to keep a decimal literal exact. Magnitudes must stay below 10^28. Beyond 28 fractional digits the nearest value wins, with ties rounded to even.\n" +
			"A Char contains one Unicode scalar, for example \"A\"c. Use #2024-02-29# for a calendar Date. Dates run from 0001-01-01 to 9999-12-31.\n" +
			"An optional value such as Integer? starts with no value. Test HasValue or Is Nothing before reading Value. Group two or more values as a tuple and read its fields by position, starting with Item1. A tuple assignment copies the fields.",
		Example: `Dim cost As Decimal = 0.1D + 0.2D
Dim stock As Integer? = 7
Dim entry = ("pen", cost)
If stock.HasValue Then Print entry.Item1, entry.Item2, stock.Value
`,
	},
	{
		ID:       "resources",
		Title:    "Using resources and yielding values",
		Keywords: []string{"Using", "Dispose", "Iterator", "IEnumerable", "Yield"},
		Body: "Using r As New Resource() ... End Using acquires a resource for one block. It calls Dispose() on the acquired object when control leaves the block, including Return, Exit and errors. Separate multiple acquisitions with commas. They close in reverse order. Using existing works with a resource you already have.\n" +
			"An Iterator Function returns IEnumerable(Of T). For Each starts the producer, and each Yield passes one value to the loop. Exit For stops production immediately and closes active Using blocks.",
		Example: `Iterator Function Numbers() As IEnumerable(Of Integer)
    Yield 1
    Yield 2
End Function
For Each item As Integer In Numbers()
    Print item
    Exit For
Next
`,
	},
	{
		ID:       "async",
		Title:    "Starting and awaiting tasks",
		Keywords: []string{"Async", "Await", "Task"},
		Body: "An Async Function returns Task(Of T). Use As Task or Async Sub for work without a value. Calling a module procedure or a method queues a new task. Its body can use Me, globals, callbacks and forms. A task runs until it returns, fails or awaits a pending task, thread or AI job. Await evaluates its operand once. A pending wait saves the local variables and lets other tasks run.\n" +
			"Read the value with Await pending or pending.Result. Call pending.Wait() to wait for completion. Done advances the queue, while IsCompleted only reads the status. Cancel() requests cancellation. A suspended task runs its Finally blocks on cancellation. Await propagates exceptions and reports runtime failures and cancellation as ThreadError. Keep CPU-intensive parallel work in an explicit Thread.",
		Example: `Async Function Twice(n As Integer) As Task(Of Integer)
    Return n * 2
End Function
Dim pending As Task(Of Integer) = Twice(21)
Print Await pending
`,
	},
	{
		ID:       "namespaces",
		Title:    "Grouping declarations in namespaces",
		Keywords: []string{"Namespace", "End Namespace", "Import"},
		Body:     "Namespace Model.Geometry and a Namespace Geometry inside Namespace Model describe the same scope in a file. You can reopen a scope to add declarations. Use dots to reach public types, constants and procedures. Inside a namespace, public names from its enclosing scopes are available directly. Import G = Model.Geometry gives the scope a local alias. For a namespace in lib.bas, use Import G = Lib.Model.Geometry.",
		Example: `Import G = Model.Geometry
Namespace Model.Geometry
    Public Const Sides = 3
End Namespace
Print G.Sides
Print Model.Geometry.Sides
`,
	},
	{
		ID:       "generics",
		Title:    "Generics and collections",
		Keywords: []string{"Of", "List", "Map", "Set", "Queue", "Stack"},
		Body: "Class Box(Of T) and Function Pick(Of T)(a As T, b As T) As T are generic: T stands for a type given at the use, as in Dim b As Box(Of String) or Pick(Of Double)(1, 2.5). A call can leave out (Of ...) when every type parameter appears as T or T() in a parameter: Pick(3, 5). Type parameters may have As Class, As Structure or a named type constraint. Generic methods support Overridable, Overrides, MustOverride and interfaces. A call selects the override on the actual receiver.\n" +
			"Built-in collections keep insertion order. List(Of T): Add, Insert, RemoveAt, Remove, RemoveAll(predicate), Contains, IndexOf, Sort(compare), ToArray, Count and list(i). Map(Of K, V): map(key) reads (error 9 when missing) and writes, ContainsKey, GetOrDefault, Remove, Keys() and Values(). Set(Of T): Add (False when present), Contains, Remove, ToList(). Queue(Of T): Enqueue, Dequeue, Peek; Stack(Of T): Push, Pop, Peek; both raise error 5 when empty.\n" +
			"Map keys and Set items are numbers, Booleans, Strings or enums. Every collection has Count and Clear().",
		Example: `' Generic procedures and classes take type parameters with (Of ...).
Function Largest(Of T)(items() As T, better As Function(T, T) As Boolean) As T
    Dim best As T = items(0)
    Dim i As Integer
    For i = 1 To UBound(items)
        If better(items(i), best) Then best = items(i)
    Next
    Return best
End Function
Class Pair(Of A, B)
    Public Head As A
    Public Tail As B
    Sub New(x As A, y As B)
        Head = x
        Tail = y
    End Sub
End Class
Dim nums() As Integer = {4, 9, 2}
Dim words() As String = {"fig", "banana", "kiwi"}
Print Largest(nums, Function(p, q) p > q); " "; Largest(words, Function(p, q) Len(p) > Len(q))
Dim age As Pair(Of String, Integer) = New Pair(Of String, Integer)("Ada", 36)
Print age.Head; age.Tail
Dim stock As New Map(Of String, Integer)
stock("apple") = 3
stock("apple") += 2
Dim jobs As New Queue(Of String)
jobs.Enqueue("wash")
jobs.Enqueue("dry")
Print stock("apple"); stock.GetOrDefault("pear", 0); " "; jobs.Dequeue(); jobs.Count
`,
	},
	{
		ID:       "for-each",
		Title:    "For Each and array literals",
		Keywords: []string{"For Each", "Each", "In"},
		Body: "For Each x As T In collection ... Next runs the body once per element, in order. Without As, an undeclared x becomes a new local of the element type; Next x may repeat the name.\n" +
			"It walks arrays of any rank (row by row), a List, and any class or TYPE with an Integer Count and a Default Item(Integer) property; Count is read once before the first pass. A Map or Set is walked through Keys(), Values() or ToList(), and a String cannot be walked.\n" +
			"An array literal {1, 2, 3} makes a new 0-based array: Dim xs() As Integer = {4, 5}, or For Each w As String In {\"a\", \"b\"}. Its element type comes from the target, else from the items; {} needs a target. Functions may return arrays: Function Pair() As Integer(). A last parameter ParamArray xs() As Integer packs the extra arguments of a call into a new array.",
		Example: `' For Each visits every element of an array, a List or a Keys() list.
Dim primes() As Integer = {2, 3, 5, 7}
Dim total As Integer
For Each p As Integer In primes
    total += p
Next
Print "sum of primes:"; total
Dim crew As New List(Of String)
crew.Add("Ada")
crew.Add("Grace")
For Each who As String In crew
    Print who; " has"; Len(who); " letters"
Next
Dim ages As New Map(Of String, Integer)
ages("Ada") = 36
ages("Alan") = 41
For Each person As String In ages.Keys()
    Print person; ages(person)
Next
For Each colour As String In {"red", "green", "blue"}
    Print colour; " ";
Next
Print
`,
	},
	{
		ID:       "exceptions",
		Title:    "Try, Catch and exceptions",
		Keywords: []string{"Try", "Catch", "When", "Finally", "End Try", "Exit Try", "Throw", "Exception", "RuntimeError", "Err"},
		Body: "Try ... Catch ... Finally ... End Try handles errors. When a statement in the Try block fails or throws, the first Catch clause whose type matches, and whose When condition is True, runs; Catch e alone means Catch e As Exception, and a bare Catch catches everything. Finally runs on every way out of the Try, including Exit Try and Return.\n" +
			"Throw New BadInput(\"no name\") raises an exception: an object of class Exception or a class that Inherits it. Exception has Message; a subclass passes its text with MyBase.New(text). Inside a Catch, Throw alone raises the caught exception again.\n" +
			"Runtime errors inside a program that uses Try or Throw become RuntimeError objects with Number and Message. Err.Number and Err.Description read the number and message of the last caught exception (1000 for other exceptions); they are 0 and \"\" before the first.\n" +
			"An exception nobody catches ends the program: a RuntimeError with its own number, any other exception with error 1000 (Unhandled exception) and its message. End, Stop, the run limits, stack overflow (28) and out of memory (7) cannot be caught.",
		Example: `' Try catches runtime errors and thrown exceptions; Finally always runs.
Class TooBig
    Inherits Exception
    Public Limit As Integer
    Sub New(n As Integer)
        MyBase.New("more than " & n)
        Limit = n
    End Sub
End Class
Dim slots(2) As Integer
Sub Store(i As Integer, v As Integer)
    If v > 99 Then Throw New TooBig(99)
    slots(i) = v
End Sub
Dim places() As Integer = {1, 5, 2}
Dim amounts() As Integer = {10, 20, 500}
Dim k As Integer
For k = 0 To 2
    Try
        Store(places(k), amounts(k))
        Print "stored"; amounts(k)
    Catch e As RuntimeError When e.Number = 9
        Print "error"; e.Number; ": "; e.Message
    Catch big As TooBig
        Print big.Message; ", limit"; big.Limit
    Finally
        Print "  pass"; k; " done"
    End Try
Next
Try
    Throw New Exception("plain trouble")
Catch ex As Exception
    Print "caught: "; ex.Message; ", Err.Number ="; Err.Number
End Try
`,
	},
	{
		ID:       "threads",
		Title:    "Threads, channels and Parallel For",
		Keywords: []string{"Thread", "Parallel For", "Parallel", "Channel", "WaitAll", "WaitAny", "CpuCount", "UseCores", "ThreadError"},
		Body: "Thread Name(args) starts a function on a worker and gives a Thread(Of R) handle at once; a Sub starts the same way as a statement. Result waits for the thread and returns its value; a failure in the thread is raised there as a ThreadError.\n" +
			"Done is True when the thread finished, failed or was cancelled. Wait blocks until then and never raises; Cancel stops the thread (Result then raises error 80). WaitAll and WaitAny take several handles. A Channel(Of T) has Send, Receive and Available; a Receive that can never be served ends the program with error 81.\n" +
			"A thread works on copies of its arguments, the module-level variables it reads and its result, and may not write module-level variables (WB2602). Only the main program may draw, play sound, read input, use files or the network, call Sleep or Timer, or End (WB2603). Print works in a thread. CpuCount() gives the cores, UseCores n caps them.\n" +
			"Parallel For v = a To b ... Next runs iterations on workers. The body may write its own variables, inner loop counters, reductions such as s += e or s = Max(s, e) on a variable it reads nowhere else, and elements a(v, ...) whose first index is v. Any other write, Exit For and Return are errors.",
		Example: `' A thread works on copies and hands its result back with Result.
Function CountPrimes(lo As Long, hi As Long) As Long
    Dim total As Long
    Dim n As Long
    Dim d As Long
    Dim prime As Boolean
    For n = lo To hi
        prime = n > 1
        d = 2
        Do While prime And d * d <= n
            If n Mod d = 0 Then prime = False
            d += 1
        Loop
        If prime Then total += 1
    Next
    Return total
End Function
Dim a = Thread CountPrimes(1, 5000)
Dim b = Thread CountPrimes(5001, 10000)
Print "primes up to 10000:"; a.Result + b.Result
`,
	},
	{
		ID:       "devices",
		Title:    "Microphone, camera, pixels and polygons",
		Keywords: []string{"MicRequest", "MicOn", "MicOff", "MicRecord", "MicStart", "MicStop", "MicUtterance", "MicSamples", "CamRequest", "CamOn", "CamOff", "CamImage", "CamFrame", "CamSnapshot", "CamWidth", "CamHeight", "ImagePixels", "SetImagePixels", "Polygon", "FillPolygon", "SoundSamples"},
		Body: "MicRequest asks for the microphone through the consent bar, and CamRequest does the same for the camera. The player answers Allow or Deny. A device the player turns off, or denies, answers False for the rest of the run without another bar. Without a device the request is False.\n" +
			"MicRecord(seconds) records 0.1 to 30 seconds and returns a clip that PlaySound can play. MicStart and MicStop mark a free recording, MicUtterance returns the next finished phrase without waiting, and MicSamples(count) reads recent samples as Single values at 16 kHz.\n" +
			"CamImage() is the live camera image: one handle for the whole run, black 640 by 480 until the first frame. CamSnapshot copies it into a new image. Sound and pictures stay on this device.\n" +
			"ImagePixels(img) returns every pixel as an Integer array indexed (row, column), with -1 for a transparent pixel. SetImagePixels writes the array back and needs the same size. Polygon and FillPolygon draw points from an array of Vec2, at most 4096. SoundSamples(sound) reads a loaded WAV file.",
		Example: `' Ask for the microphone and the camera. Without them both take the False path.
If MicRequest() Then
    Dim clip As Integer = MicRecord(1)
    Print "clip "; clip
Else
    Print "no microphone"
End If
If CamRequest(320, 240) Then
    Print "camera on"
Else
    Print "no camera"
End If
' Pixels and polygons work on any image, with or without devices
Dim pic As Integer = CreateImage(4, 3)
Dim pix(,) As Integer = ImagePixels(pic)
pix(1, 2) = RGB(0, 255, 0)
SetImagePixels pic, pix
Print "rows:"; UBound(pix, 1) + 1; " columns:"; UBound(pix, 2) + 1
Dim tri(2) As Vec2
tri(0) = Vec2(10, 10)
tri(1) = Vec2(60, 10)
tri(2) = Vec2(35, 50)
Screen 80, 60
Cls RGB(16, 24, 48)
FillPolygon tri, RGB(255, 200, 0)
DrawImage pic, 0, 0, 40, 30
Flip
`,
	},
	{
		ID:       "physics",
		Title:    "2D and 3D physics",
		Keywords: []string{"Physics2D", "Physics3D", "PhysicsFrame2D", "Ball2D", "Box2D", "Floor2D", "PhysicsStep2D", "PhysicsScene3D", "PhysicsFrame3D", "Ball3D", "Box3D", "Cylinder3D", "Floor3D", "AddBody", "PhysicsStep", "Hinge2D", "RayCast3D"},
		Body: "Physics2D sprite or Physics3D model attaches a body to an existing object. Set the size first. Mass defaults to 1. Append 0 for a fixed object or -1 to move it yourself. A shape can follow the mass.\n" +
			"2D uses pixels with Y down. Physics2D fits the visible frame of a Sprite2D. Use sprite.Body for impulses. For an image use id = Physics2D(image, x, y). PhysicsFrame2D clears, steps, draws and flips. For overlays use PhysicsStep2D, DrawPhysics2D and Flip separately. See Moonhop and Pinwheel.\n" +
			"3D uses metres with Y up. PhysicsScene3D opens a lit view. Physics3D accepts a top-level entity handle, Mesh or Entity, including a pivot with mesh children. Keep using the entity handle. PhysicsFrame3D steps, renders and flips. See Starbowl and Breakwater.\n" +
			"Both worlds have joints, motors, sensors, collision groups, continuous collision detection and ray casts. Run in the player for real motion.",
		Example: `Screen 480, 270
Dim base As Integer = Floor2D(240, 250, 480)
Dim tile As Integer = CreateImage(2, 2)
SetPixel tile, 0, 0, &HFFB548
SetPixel tile, 1, 0, &HFFB548
SetPixel tile, 0, 1, &H57E2C2
Dim badge As New Sprite2D(tile, 240, 45)
badge.Zoom(18)
Physics2D badge
BodyMaterial2D badge.Body, 0.3, 0.85
Print base
For frame As Integer = 1 To 180
    PhysicsFrame2D
Next
`,
	},
	{
		ID:       "effects",
		Title:    "2D and 3D effects",
		Keywords: []string{"Effect2D", "Effect3D", "EffectName2D", "EffectName3D"},
		Body: "Effect2D name, x, y before Flip. Effect3D name, x, y, z before RenderWorld. Optional size, age (seconds, -1 loops), tint, density, speed, rotation, opacity, seed. Save named mixes in the editor and insert as BASIC procedures.\n" +
			"EffectName2D / EffectName3D (1–10): fire, sparkles, lightning, explosion, spellcast, smoke, fireworks, portal, shockwave, healing.\n" +
			"2D 11–30: rain, snow, confetti, bubbles, hearts, slash, laser, muzzleflash, comet, fireflies, aurora, plasma, nebula, ripple, sunburst, vortex, hologram, frost, toxic, eclipse.\n" +
			"2D 31–50 distort pixels already drawn. Size sets radius, density sets strength. Tint is ignored. Try Glassworks.\n" +
			"blur, motionblur, zoomblur, spinblur, transform, smudge, swirl, pinch, bulge, wave, ripplewarp, heatwave, frostedglass, pixelate, mirror, kaleidoscope, shear, squeeze, tunnel, slices.\n" +
			"3D 11–30: meteorshower, blizzard, crystalburst, fountain, spiritwisps, tornado, orbitalstrike, thruster, meteor, galaxy, northernlights, reactor, supernova, waterfall, lightpillars, singularity, forcefield, icespikes, lavageyser, wormhole.",
		Example: `Print EffectName2D(5)
Screen 480, 270
For frame As Integer = 0 To 59
    Cls &H080C19
    Effect2D "spellcast", 240, 135, 105, frame / 60.0
    Flip
Next
`,
	},
	{
		ID:       "particles",
		Title:    "2D particles",
		Keywords: []string{"CreateParticles", "FreeParticles", "ParticlePreset", "ParticleRate", "ParticleMotion", "ParticleShape", "ParticleLook", "ParticleFade", "ParticleBlend", "ParticleSpin", "ParticleDrag", "ParticleFrames", "ParticleCollide", "ParticleOnDeath", "ParticleOnHit", "ParticlePosition", "ParticleBurst", "ParticleBurstAt", "UpdateParticles", "DrawParticles", "ParticleCount", "ParticleWind", "ParticleAttractor", "ParticleGround", "ParticleWall", "MoveParticleZone", "ParticleZoneForce", "FreeParticleZone"},
		Body: "CreateParticles(max, image) creates an emitter of up to max particles (1 to 20,000) and returns its handle. image is 0 for a soft dot, -1 for a streak or an image handle. ParticlePreset(name, x, y, scale) gives a ready emitter: fire, smoke, explosion, sparks, embers, rain, snow or magic.\n" +
			"ParticleRate, ParticleMotion (speed, direction with 270 up, spread, gravity), ParticleShape, ParticleLook, ParticleFade, ParticleBlend (0 normal, 1 add, 2 multiply), ParticleSpin, ParticleDrag and ParticleFrames set up an emitter. ParticlePosition moves it. ParticleBurst and ParticleBurstAt release particles at once.\n" +
			"Call UpdateParticles once per frame, then DrawParticles where the layer belongs. Without dt UpdateParticles uses DeltaTime, and dt is capped at 0.1. ParticleCount counts live particles.\n" +
			"ParticleWind, ParticleAttractor, ParticleGround and ParticleWall return zone handles for MoveParticleZone, ParticleZoneForce and FreeParticleZone, and are shared by all emitters. ParticleCollide picks none, bounce, stick or die. ParticleOnDeath and ParticleOnHit make another emitter burst. Errors 5 and 7 report your line, and runs give the same counts everywhere.",
		Example: `' A fountain of sparks: create an emitter, set it up, then update and draw it each frame.
Screen 320, 180
Dim fountain As Integer = CreateParticles(400)
ParticlePosition fountain, 160, 170, True
ParticleRate fountain, 80, 4
ParticleMotion fountain, 180, 270, 20, 0, 240
ParticleLook fountain, RGB(255, 240, 160), RGB(255, 60, 0), 6, 1
Dim floor As Integer = ParticleGround(172)
ParticleCollide fountain, "bounce", 0.5
Dim frame As Integer
For frame = 1 To 30
    UpdateParticles 0.0625
    Cls RGB(8, 10, 24)
    DrawParticles
    Flip
Next
Print "live sparks: " & ParticleCount(fountain)
FreeParticleZone floor
`,
	},
	{
		ID:       "sprite-sheets",
		Title:    "Sprite sheets and named animations",
		Keywords: []string{"SpriteSheet", "Sprite2D", "SpritePath", "SetFrames", "FrameCount", "FrameWidth", "FrameHeight", "DrawSpriteQuad", "PlaySequence", "PauseAnimation", "ResumeAnimation"},
		Body: "SpriteSheet.Load(path, cellWidth, cellHeight) loads a grid. New SpriteSheet(image, cellWidth, cellHeight) uses an existing image. Cells run left to right from zero. Count is the number of complete cells. FreeImage sheet.Handle after the last sprite.\n" +
			"Define(name, first, last, fps) registers a range. Sequence(name, indices, fps) keeps repeated cells. Both take optional looping and pingPong flags. CreateSprite(x, y) makes an independent player. Call sheet.Play(actor, name) once. In your loop call actor.Update(DeltaTime()), actor.Draw() and Flip. PauseAnimation() and ResumeAnimation() affect only the clip.\n" +
			"Insert asset offers individual Game Maker actions under 2D and complete grids under Sprite sheets.",
		Example: `Dim tiles As New SpriteSheet(CreateImage(16, 8), 4, 4)
Dim poses = {0, 1, 2, 1}
tiles.Sequence("walk", poses, 4)
Dim actor As Sprite2D = tiles.CreateSprite(20, 20)
tiles.Play(actor, "walk")
actor.Update(0.75)
Print actor.Frame
`,
	},
	{
		ID:       "model-clips",
		Title:    "3D model animations",
		Keywords: []string{"LoadMesh", "Animate", "AnimationCount", "AnimationName", "PlayAnimation", "AnimationPlaying", "PlayNamed"},
		Body: "Read a model with LoadMesh(path). AnimationName(id, index) gives a clip name for indices from 0 to AnimationCount(id) - 1. PlayAnimation id, name, speed, looping starts or restarts that clip. Names ignore case. Speed defaults to 1. False plays once and holds the last pose. AnimationPlaying(id) reports whether the clip is advancing. Animate id, -1 stops it. Each RenderWorld advances playback.\n" +
			"Insert asset lets you choose a Game Maker clip. CopyEntity creates a separate player for another character. Without a renderer, model files have no clips.",
		Example: `Dim modelID As Integer = CreateCube()
If AnimationCount(modelID) > 0 Then
    PlayAnimation modelID, AnimationName(modelID, 0)
End If
Print AnimationPlaying(modelID)
`,
	},
	{
		ID:       "llm",
		Title:    "Local language models and streaming GGUF inference",
		Keywords: []string{"LlmLoad", "LlmStartLoad", "LlmReady", "LlmBusy", "LlmProgress", "LlmBackend", "LlmStart", "LlmGenerate", "LlmText", "LlmError", "LlmCancel", "LlmUnload"},
		Body: "LlmLoad() asks for a local GGUF file or the checked LiquidAI LFM3 1.7B Q4_K_M download (1.10 GB). Use \"local\" or \"hf\" to offer just one source. A downloaded model is kept in the browser and later loads use it without a question; \"local\" always opens the picker. Inference runs in the browser. LlmBackend() reports WebGPU or WASM. Headless runs return False and LlmError() reports no engine.\n" +
			"LlmGenerate(prompt, maxTokens, temperature, instruction, jsonMode) returns the answer. Only prompt is required. Defaults are 128 tokens, 0.6, an empty system message and False. With True, request a JSON object and validate it before use.\n" +
			"For animations call LlmStartLoad and poll LlmProgress. Once LlmReady is true call LlmStart with the same arguments as LlmGenerate. Read LlmText while LlmBusy, yielding with Flip or Sleep. LlmCancel stops work and LlmUnload releases the model.",
		Example: `If LlmLoad() Then
    Print LlmGenerate("Name an imaginary ocean.", 24)
    LlmUnload
Else
    Print LlmError()
End If
`,
	},
	{
		ID:       "ai",
		Title:    "AI models: readiness, Understand, Extract and Embed",
		Keywords: []string{"AiWait", "AiReady", "AiProgress", "AiContext", "AiConfidence", "AiReason", "Understand", "StartUnderstand", "Extract", "StartExtract", "Embed", "StartEmbed", "Similarity", "Job", "Understanding", "ToolCall", "Tool"},
		Body: "AiWait waits until the AI models that the program needs are loaded. It returns False when a model is not available, and AiReady checks without waiting. A call that needs a model that is not available raises error 92, and AiReason tells why.\n" +
			"Understand lets the model choose Tool Subs for a text and runs the chosen ones, once every check of each call has passed. The model never writes reply text. Extract fills a record from a complete sentence with literal values. Embed and Similarity rank a text against short English theme descriptions. They are weak for German, and for comparing texts with each other. Confidence is for display only.\n" +
			"Tool declares a Sub that the model may choose, and When gives it trigger words. Describe the tool in the comment above it, with the words that users write.",
		Example: `' Without a model the readiness check says no, and an Embed call raises error 92.
If AiWait() Then
    Print "ready"
Else
    Print "no model"
End If
Try
    Dim v() As Single = Embed("bread with rye flour")
    Print "vector " & UBound(v)
Catch e As RuntimeError
    Print "error " & e.Number & " " & AiReason()
End Try
`,
	},
	{
		ID:       "speech",
		Title:    "Speech: Transcribe, Transcript and Word",
		Keywords: []string{"Transcribe", "StartTranscribe", "Transcript", "Word"},
		Body: "Transcribe turns the speech in a sound into a Transcript: the text, the language that the engine heard and one Word for each recognised word. The Word times are in seconds. The model is whistle, and it runs on the device. StartTranscribe does the same in the background and returns a Job(Of Transcript).\n" +
			"The language is \"\" for automatic detection, or one of en, de, fr, es, it, nl or pl. The keywords are a hint of up to 4000 units for rare words. The sound must hold samples: a WAV file or a microphone clip, at most 120 seconds long. Other sounds raise error 5.\n" +
			"Error 92 means that whistle is not available, and AiReason tells why. Error 93 means that the engine failed.",
		Example: `' Without a sound the call stops with error 5 before any model runs
Try
    Dim t As Transcript = Transcribe(0)
    Print "words " & t.Words.Count
Catch e As RuntimeError
    Print "error " & e.Number
End Try
`,
	},
	{
		ID:       "narration",
		Title:    "Narration: Narrate, SpeechSound and the Narrator functions",
		Keywords: []string{"Narrate", "Narrating", "NarrationLevel", "StopNarrating", "SpeechSound", "NarratorWait", "NarratorReady", "NarratorProgress", "NarratorVoices", "NarratorVoice", "NarratorLanguage", "Phonon", "text to speech"},
		Body: "The narrator speaks text with the speech model Phonon, which runs on the device and is installed on the AuraGo server. It knows English, French, German, Spanish and Portuguese. Narrate queues a line and returns at once, Narrating tells whether a line is still waiting or heard, and StopNarrating stops it and clears the queue. NarrationLevel is the loudness that is heard now, from 0 to 1, so a picture can follow the voice. SpeechSound makes a text into a sound for PlaySound.\n" +
			"NarratorWait waits until the model is loaded and returns False when there is none. NarratorReady and NarratorProgress check without waiting. NarratorVoices is the number of voices, NarratorVoice gives a name by its index from 0, and NarratorLanguage gives its language code.\n" +
			"Error 95 means that the speech model is not available, and error 96 means that no voice fits the voice argument. A text has 1 to 2000 characters, and 16 lines may wait. The handbook chapter Sound, section On-device speech (Phonon), explains it all. Speak is the older speech of the browser.",
		Example: `' Without the speech model the text is printed instead
If NarratorWait() Then
    Narrate "Welcome aboard."
Else
    Print "Welcome aboard."
End If
`,
	},
	{
		ID:       "vision",
		Title:    "Pictures: Describe, Scene and SceneObject",
		Keywords: []string{"Describe", "StartDescribe", "Scene", "SceneObject", "SceneText"},
		Body: "Describe lets the model mirage describe a picture as a Scene: its objects with boxes, outlines and scores, the text that it can read, and the background and style of the picture. The parts argument picks objects, text and scene, separated by commas. StartDescribe does the same in the background and returns a Job(Of Scene).\n" +
			"Boxes and outlines are in pixels of the picture as it was given. The model works on a copy whose longer side is at most 512 pixels, and the results are converted back. Transparent pixels count as black. Detections on screenshots and drawings are weak. AiConfidence is the mean score of the objects after a result is read, and it is for display only.\n" +
			"Error 92 means that mirage is not available, and error 93 means that the engine failed. The live camera picture works too.",
		Example: `' Without a model the call raises error 92, and AiReason tells why
Dim pic As Integer = CreateImage(64, 48)
Try
    Dim sc As Scene = Describe(pic)
    Print "objects " & sc.Objects.Count
Catch e As RuntimeError
    Print "error " & e.Number & " " & AiReason()
End Try
`,
	},
}

// topics lists every topic in reference order: the P1 to P3 topics of
// topics.go (coreTopics), the P4a language topics, then the QB topics of
// topics_qb.go.
var topics = append(append(append(coreTopics, langTopics...), qbTopics...), dailyTopic, designerTopic)
