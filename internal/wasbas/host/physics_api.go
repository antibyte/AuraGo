package host

// PhysicsCommand describes a BASIC command and its matching host import.
// Keep the original wb_phys rows 176–191 intact. Append new rows after this table.
type PhysicsCommand struct {
	Basic, Module, Name, File string
	English, German           string
	Result                    ValType
	Boolean                   bool
	Args                      []PhysicsArg
}

type PhysicsArg struct {
	Name     string
	Type     ValType
	Optional bool
	Boolean  bool
	Default  float64
}

const FirstPhysicsExtension = IdxFxStamp + 1

var PhysicsCommands = physicsCommands()

func physicsImports() []Import {
	rows := make([]Import, 0, len(PhysicsCommands))
	for _, c := range PhysicsCommands {
		r := Import{Module: c.Module, Name: c.Name, JSFile: c.File, Doc: c.English, Stmt: true, Phase: 7}
		for _, arg := range c.Args {
			r.Params = append(r.Params, arg.Type)
		}
		r.Params = append(r.Params, VI32)
		if c.Result != 0 {
			r.Results = []ValType{c.Result}
		}
		rows = append(rows, r)
	}
	return rows
}

func physicsCommands() []PhysicsCommand {
	var list []PhysicsCommand
	const boolean ValType = 255
	i := func(name string) PhysicsArg { return PhysicsArg{Name: name, Type: VI32} }
	d := func(name string) PhysicsArg { return PhysicsArg{Name: name, Type: VF64} }
	opt := func(p PhysicsArg, v float64) PhysicsArg { p.Optional, p.Default = true, v; return p }
	flag := func(name string) PhysicsArg {
		return PhysicsArg{Name: name, Type: VI32, Optional: true, Boolean: true, Default: -1}
	}
	module, suffix, file := "wb_phys2", "2D", "physics2d.js"
	add := func(basic, name string, result ValType, en, de string, args ...PhysicsArg) {
		c := PhysicsCommand{Basic: basic + suffix, Module: module, Name: name, File: file, English: en, German: de, Result: result, Args: args}
		if result == boolean {
			c.Result, c.Boolean = VI32, true
		}
		list = append(list, c)
	}
	b, a, j := i("body"), i("other"), i("joint")
	x, y, z := d("x"), d("y"), d("z")
	w, h, r := d("width"), d("height"), d("radius")
	m, col := opt(d("mass"), 1), opt(i("tint"), 0x45d9cd)
	add("Ball", "ball", VI32, "Creates a circle at its centre in pixels. Mass 0 fixes it, -1 makes it kinematic.", "Erzeugt einen Kreis am Mittelpunkt in Pixeln. Masse 0 fixiert ihn, -1 macht ihn kinematisch.", x, y, r, m, col)
	add("Box", "box", VI32, "Creates a centred rectangle with full dimensions in pixels.", "Erzeugt ein zentriertes Rechteck mit voller Breite und Höhe in Pixeln.", x, y, w, h, m, col)
	add("Floor", "floor", VI32, "Creates a fixed platform centred at x, y.", "Erzeugt eine feste Plattform mit Mittelpunkt x, y.", x, y, w, opt(h, 20), col)
	add("Capsule", "capsule", VI32, "Creates a vertical capsule with a radius and straight middle length.", "Erzeugt eine senkrechte Kapsel mit Radius und Länge des geraden Mittelstücks.", x, y, r, d("length"), m, col)
	add("PolygonBody", "polygon", VI32, "Creates a regular convex polygon with 3 to 32 corners.", "Erzeugt ein regelmäßiges konvexes Vieleck mit 3 bis 32 Ecken.", x, y, r, i("sides"), m, col)
	add("PhysicsGravity", "gravity", 0, "Sets gravity in pixels per second squared. Positive Y points down.", "Setzt die Schwerkraft in Pixeln pro Quadratsekunde. Positives Y zeigt nach unten.", x, y)
	add("PhysicsStep", "step", 0, "Advances the 2D world by seconds. Defaults to DeltaTime.", "Simuliert die 2D-Welt für die angegebene Zeit in Sekunden. Standard ist DeltaTime.", opt(d("dt"), -1))
	add("DrawPhysics", "draw", 0, "Draws all bodies in creation order, or just one by handle.", "Zeichnet alle Körper in Erstellungsreihenfolge oder einen einzelnen per Handle.", opt(b, 0))
	add("ClearPhysics", "clear", 0, "Clears the 2D world and restores default gravity.", "Leert die 2D-Welt und stellt die normale Schwerkraft wieder her.")
	add("RemoveBody", "remove", 0, "Removes a body and its joints.", "Entfernt einen Körper und seine Gelenke.", b)
	add("BodyColor", "color", 0, "Changes the colour used by DrawPhysics2D.", "Ändert die Farbe für DrawPhysics2D.", b, i("tint"))
	add("PositionBody", "position", 0, "Moves the centre. Kinematic bodies follow at the next step.", "Verschiebt den Mittelpunkt. Kinematische Körper folgen beim nächsten Schritt.", b, x, y)
	add("RotateBody", "rotate", 0, "Sets the clockwise angle in degrees.", "Setzt den Winkel in Grad im Uhrzeigersinn.", b, d("degrees"))
	add("BodyX", "x", VF64, "Returns the horizontal centre in pixels.", "Gibt die horizontale Mitte in Pixeln zurück.", b)
	add("BodyY", "y", VF64, "Returns the vertical centre in pixels.", "Gibt die vertikale Mitte in Pixeln zurück.", b)
	add("BodyAngle", "angle", VF64, "Returns the clockwise angle in degrees.", "Gibt den Winkel in Grad im Uhrzeigersinn zurück.", b)
	add("BodyMaterial", "material", 0, "Sets friction and restitution.", "Setzt Reibung und Rückprall.", b, d("friction"), d("bounce"))
	add("BodyDamping", "damping", 0, "Sets linear and angular damping.", "Setzt Bewegungs- und Drehdämpfung.", b, d("linear"), d("angular"))
	add("SetVelocity", "velocity", 0, "Sets velocity in pixels per second.", "Setzt die Geschwindigkeit in Pixeln pro Sekunde.", b, x, y)
	add("VelocityX", "vx", VF64, "Returns horizontal speed in pixels per second.", "Gibt die horizontale Geschwindigkeit in Pixeln pro Sekunde zurück.", b)
	add("VelocityY", "vy", VF64, "Returns vertical speed in pixels per second.", "Gibt die vertikale Geschwindigkeit in Pixeln pro Sekunde zurück.", b)
	add("ApplyImpulse", "impulse", 0, "Applies an instant push at the centre.", "Gibt einen einmaligen Stoß am Mittelpunkt.", b, x, y)
	add("BodySleeping", "sleeping", boolean, "Tests whether a body is at rest.", "Prüft, ob ein Körper ruht.", b)
	add("CollisionCount", "count", VI32, "Counts new contacts in the last step.", "Zählt neue Kontakte im letzten Schritt.")
	add("CollisionA", "a", VI32, "Returns the first body of a new contact, indexed from zero.", "Gibt den ersten Körper eines neuen Kontakts zurück, ab Index null.", i("index"))
	add("CollisionB", "b", VI32, "Returns the second body of a new contact, indexed from zero.", "Gibt den zweiten Körper eines neuen Kontakts zurück, ab Index null.", i("index"))
	add("CollisionSpeed", "speed", VF64, "Returns relative speed just before contact.", "Gibt die Relativgeschwindigkeit direkt vor dem Kontakt zurück.", i("index"))
	add("PickBody", "pick", VI32, "Finds a body at a point after stepping, or zero.", "Findet nach dem Simulationsschritt einen Körper an einem Punkt oder liefert null.", x, y)

	for _, space := range []bool{false, true} {
		axes, spin := []PhysicsArg{x, y}, []PhysicsArg{d("speed")}
		point, end := []PhysicsArg{d("px"), d("py")}, []PhysicsArg{d("toX"), d("toY")}
		axis := []PhysicsArg{d("axisX"), d("axisY")}
		if space {
			module, suffix, file = "wb_phys", "3D", "physics.js"
			axes, spin = []PhysicsArg{x, y, z}, []PhysicsArg{x, y, z}
			point, end = append(point, d("pz")), append(end, d("toZ"))
			axis = append(axis, d("axisZ"))
		}
		add("ApplyForce", "force", 0, "Adds a persistent force. ClearForces removes it.", "Addiert eine dauerhafte Kraft bis zum Zurücksetzen mit ClearForces.", append([]PhysicsArg{b}, axes...)...)
		add("ClearForces", "clear_forces", 0, "Clears all applied forces and torques.", "Setzt alle angelegten Kräfte und Drehmomente zurück.", b)
		add("ApplyImpulseAt", "impulse_at", 0, "Applies an impulse at a world point, also producing spin.", "Gibt einen Stoß an einem Weltpunkt und erzeugt dabei auch Drehung.", append(append([]PhysicsArg{b}, axes...), point...)...)
		add("ApplyTorque", "torque", 0, "Adds a persistent torque.", "Addiert ein dauerhaftes Drehmoment.", append([]PhysicsArg{b}, spin...)...)
		add("SetSpin", "spin", 0, "Sets angular speed in degrees per second.", "Setzt die Winkelgeschwindigkeit in Grad pro Sekunde.", append([]PhysicsArg{b}, spin...)...)
		add("BodyGravity", "gravity_scale", 0, "Scales gravity on just this body.", "Skaliert die Schwerkraft nur für diesen Körper.", b, d("factor"))
		add("BodySensor", "sensor", 0, "Detects overlaps without pushing other bodies away.", "Erkennt Überschneidungen, ohne andere Körper wegzudrücken.", b, flag("enabled"))
		add("BodyCCD", "ccd", 0, "Enables continuous collision detection for fast bodies.", "Schaltet die kontinuierliche Kollisionserkennung für schnelle Körper ein.", b, flag("enabled"))
		add("LockRotation", "lock", 0, "Prevents a body from turning.", "Verhindert, dass sich ein Körper dreht.", b, flag("locked"))
		add("BodyGroups", "groups", 0, "Sets membership and filter bit masks in the range 0 to 65535.", "Setzt Gruppen und Filter als Bitmasken von 0 bis 65535.", b, i("groups"), i("mask"))
		add("WakeBody", "wake", 0, "Wakes a sleeping body.", "Weckt einen ruhenden Körper.", b)
		add("Touching", "touching", boolean, "Tests an ongoing contact or sensor overlap.", "Prüft einen anhaltenden Kontakt oder eine Sensorüberschneidung.", b, a)
		add("Collided", "collided", boolean, "Tests for a new contact with a specific body or any body.", "Prüft auf einen neuen Kontakt mit einem bestimmten oder beliebigen Körper.", b, opt(a, 0))
		add("RayCast", "ray", VI32, "Casts between two points after stepping. Returns the nearest handle or zero.", "Prüft nach dem Schritt die Strecke zwischen zwei Punkten. Liefert das nächste Handle oder null.", append(append(axes, end...), opt(i("ignore"), 0))...)
		for _, axis := range axes {
			letter := map[string]string{"x": "X", "y": "Y", "z": "Z"}[axis.Name]
			add("RayHit"+letter, "hit_"+axis.Name, VF64, "Returns the last ray hit coordinate on "+letter+".", "Gibt die "+letter+"-Koordinate des letzten Strahltreffers zurück.")
			add("RayNormal"+letter, "normal_"+axis.Name, VF64, "Returns the last surface normal component on "+letter+".", "Gibt die "+letter+"-Komponente der letzten Oberflächennormalen zurück.")
		}
		anchor := append([]PhysicsArg{b, a}, point...)
		if space {
			add("BallJoint", "ball_joint", VI32, "Connects two bodies at a world point with free rotation.", "Verbindet zwei Körper frei drehbar an einem Weltpunkt.", anchor...)
			add("Hinge", "hinge", VI32, "Creates a hinge at a world point around a world axis.", "Erzeugt ein Scharnier an einem Weltpunkt um eine Weltachse.", append(anchor, axis...)...)
		} else {
			add("Hinge", "hinge", VI32, "Creates a hinge at a world point.", "Erzeugt ein Scharnier an einem Weltpunkt.", anchor...)
		}
		add("Slider", "slider", VI32, "Creates a sliding joint along an axis between aligned bodies.", "Erzeugt ein Schiebegelenk entlang einer Achse zwischen gleich ausgerichteten Körpern.", append(anchor, axis...)...)
		add("Weld", "weld", VI32, "Fixes two bodies together in their current pose.", "Verbindet zwei Körper starr in ihrer aktuellen Lage.", b, a)
		add("Spring", "spring", VI32, "Connects the centres with a damped spring.", "Verbindet die Mittelpunkte durch eine gedämpfte Feder.", b, a, d("length"), opt(d("stiffness"), 60), opt(d("damping"), 5))
		add("Rope", "rope", VI32, "Limits the distance between two centres.", "Begrenzt den Abstand zwischen zwei Mittelpunkten.", b, a, d("length"))
		add("JointMotor", "motor", 0, "Drives a hinge in degrees/s or a slider in world units/s.", "Treibt ein Scharnier in Grad/s oder einen Schieber in Welteinheiten/s an.", j, d("speed"), opt(d("strength"), 10))
		add("JointLimits", "limits", 0, "Limits hinge angles in degrees or slider travel in world units.", "Begrenzt Scharnierwinkel in Grad oder Schiebewege in Welteinheiten.", j, d("low"), d("high"))
		add("FreeJoint", "free_joint", 0, "Disconnects the bodies without removing them.", "Trennt die Körper, ohne sie zu entfernen.", j)
	}
	// Only the sprite prelude supplies the four local corners in DrawSpriteQuad order.
	module, suffix, file = "wb_phys2", "2D", "physics2d.js"
	add("__SpriteBody", "sprite", VI32, "Fits a body to a sprite frame.", "Passt einen Körper an ein Sprite-Bild an.",
		i("image"), i("frame"), i("shape"), x, y, d("angle"), d("mass"),
		d("ax"), d("ay"), d("bx"), d("by"), d("cx"), d("cy"), d("dx"), d("dy"))
	return list
}
