package builtins

import "aurago/internal/wasbas/types"

// physOv is the overload of a wb_phys row with a statement id; physRaw is the
// overload of a row without one.
func physOv(name string, result types.Type, params ...Param) Overload {
	return withStmt(ov(BindHost, "wb_phys."+name, result, params...))
}

func physRaw(name string, result types.Type, params ...Param) Overload {
	return ov(BindHost, "wb_phys."+name, result, params...)
}

// physBuiltins are the physics builtins (rows 176-191) and the positional sound
// builtins (rows 192-193) of P6 Part 0 sections 5.2 and 5.3, in row order.
func physBuiltins() []*Builtin {
	e := arg("entity", tI)
	x, y, z := arg("x", tD), arg("y", tD), arg("z", tD)
	index := arg("index", tI)
	return []*Builtin{
		p6(sub("PhysicsGravity", "physics", "Sets the gravity of the physics world (default 0, -9.81, 0).", nil,
			physRaw("gravity", tV, x, y, z)), "Setzt die Schwerkraft der Physikwelt (Standard 0, -9,81, 0)."),
		p6(sub("AddBody", "physics", "Gives a top-level entity a dynamic, static or kinematic body. Use auto, box, sphere, capsule, cylinder, cone, hull or mesh.", nil,
			physOv("add_body", tV, e, arg("kind", tStr), arg("shape", tStr), optArgF("mass", tD, 1))), "Gibt einem Objekt auf oberster Ebene einen Körper der Art dynamic, static oder kinematic mit der Form auto, box, sphere, capsule, cylinder, cone, hull oder mesh."),
		p6(sub("RemoveBody", "physics", "Removes the body of an entity.", nil,
			physOv("remove_body", tV, e)), "Entfernt den Körper einer Entity."),
		p6(sub("BodyMaterial", "physics", "Sets the friction and the bounciness of a body.", nil,
			physOv("body_material", tV, e, arg("friction", tD), arg("bounce", tD))), "Setzt Reibung und Sprungkraft eines Körpers."),
		p6(sub("BodyDamping", "physics", "Sets how fast a body loses its speed and its spin.", nil,
			physOv("body_damping", tV, e, arg("linear", tD), arg("angular", tD))), "Setzt, wie schnell ein Körper Geschwindigkeit und Drehung verliert."),
		p6(sub("ApplyImpulse", "physics", "Pushes a body at its centre with an impulse along the world axes.", nil,
			physOv("apply_impulse", tV, e, x, y, z)), "Stößt einen Körper in seiner Mitte mit einem Impuls entlang der Weltachsen an."),
		p6(sub("SetVelocity", "physics", "Sets the velocity of a body in metres per second.", nil,
			physOv("set_velocity", tV, e, x, y, z)), "Setzt die Geschwindigkeit eines Körpers in Metern pro Sekunde."),
		p6(fn("VelocityX", "physics", "Returns the x velocity of a body.", nil,
			physOv("velocity_x", tD, e)), "Gibt die x-Geschwindigkeit eines Körpers zurück."),
		p6(fn("VelocityY", "physics", "Returns the y velocity of a body.", nil,
			physOv("velocity_y", tD, e)), "Gibt die y-Geschwindigkeit eines Körpers zurück."),
		p6(fn("VelocityZ", "physics", "Returns the z velocity of a body.", nil,
			physOv("velocity_z", tD, e)), "Gibt die z-Geschwindigkeit eines Körpers zurück."),
		p6(fn("BodySleeping", "physics", "Returns True when a body has come to rest.", nil,
			physOv("body_sleeping", tB, e)), "Gibt True zurück, wenn ein Körper zur Ruhe gekommen ist."),
		p6(sub("PhysicsStep", "physics", "Advances the physics world by dt seconds; -1 uses DeltaTime.", nil,
			physRaw("step", tV, optArgF("dt", tD, -1))), "Bewegt die Physikwelt um dt Sekunden weiter; -1 nimmt DeltaTime."),
		p6(fn("CollisionCount", "physics", "Returns the number of collisions that started in the last PhysicsStep.", nil,
			physRaw("collision_count", tI)), "Gibt die Zahl der Kollisionen zurück, die im letzten PhysicsStep begannen."),
		p6(fn("CollisionA", "physics", "Returns the first entity of a collision, counted from 0.", nil,
			physOv("collision_a", tI, index)), "Gibt die erste Entity einer Kollision zurück, gezählt ab 0."),
		p6(fn("CollisionB", "physics", "Returns the second entity of a collision, counted from 0.", nil,
			physOv("collision_b", tI, index)), "Gibt die zweite Entity einer Kollision zurück, gezählt ab 0."),
		p6(fn("CollisionSpeed", "physics", "Returns the speed at which the two entities of a collision met.", nil,
			physOv("collision_speed", tD, index)), "Gibt die Geschwindigkeit zurück, mit der die zwei Entities einer Kollision aufeinandertrafen."),
		// Positional sound (rows 192-193).
		p6(sub("EmitSound", "sound", "Plays a sound from the position of an entity, looped when looped is True.", nil,
			withStmt(ov(BindHost, "wb_snd.emit_sound", tV, arg("snd", tI), e, optArgF("volume", tD, 1), optArgF("pitch", tD, 1), optArg("looped", tB, 0)))), "Spielt einen Klang von der Position einer Entity ab, mit looped True in Schleife."),
		p6(sub("SoundListener", "sound", "Hears positional sounds from an entity; 0 hears them from the rendering camera.", nil,
			withStmt(ov(BindHost, "wb_snd.sound_listener", tV, e))), "Hört Positionsklänge von einer Entity aus; 0 hört sie von der zeichnenden Kamera aus."),
	}
}
