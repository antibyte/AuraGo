package host

import "strings"

// The wb_phys model and the positional wb_snd rows of the Go machine (P6 Part 0 §5.2-§5.3, §6.3, contract B.9). Like
// physics.js and audio.js in model mode (host.g3dModel) it checks every row as they do and records the bodies with
// their velocities, but it never simulates: PhysicsGravity, PhysicsStep and ApplyImpulse have no effect, BodySleeping
// is False, CollisionCount is 0, and CollisionA, CollisionB and CollisionSpeed raise 9. EmitSound and SoundListener
// only check their arguments.

// g3dBodyKinds are the AddBody kinds (physics.js KINDS).
var g3dBodyKinds = map[string]bool{"dynamic": true, "static": true, "kinematic": true}

// g3dShapes are the AddBody shapes (physics.js SHAPES).
var g3dShapes = map[string]bool{"auto": true, "box": true, "sphere": true, "capsule": true, "cylinder": true, "cone": true, "hull": true, "mesh": true}

// g3dShaped are the entity kinds with geometry for a collider (physics.js SHAPED).
var g3dShaped = map[string]bool{"mesh": true, "built": true, "model": true}

func hasBodyGeometry(e *g3dEntity) bool {
	if e.kind == "pivot" {
		for _, child := range e.children {
			if hasBodyGeometry(child) {
				return true
			}
		}
	}
	return g3dShaped[e.kind]
}

// g3dBody is the body record of one entity. The model keeps only the velocity of the last SetVelocity.
type g3dBody struct {
	vel Vec3
}

// physRow runs the physics rows (176-191) and the positional sound rows (192-193). A body belongs to a live entity:
// forget drops it together with its entity, as physics.js entityFreed does.
func (g *G3d) physRow(idx int, a G3dArgs) G3dResult {
	switch idx {
	case IdxPhysGravity, IdxPhysStep, IdxPhysCollisionCount:
		return G3dResult{}
	case IdxPhysAddBody:
		return g.addBody(a.I[0], strings.ToLower(a.S[0]), strings.ToLower(a.S[1]), a.F[0])
	case IdxPhysCollisionA, IdxPhysCollisionB, IdxPhysCollisionSpeed:
		return g3dFail(9)
	case IdxSndEmitSound:
		return g3dCheck(!g.md.sounds[a.I[0]] || g.ents[a.I[1]] == nil)
	case IdxSndSoundListener:
		return g3dCheck(a.I[0] != 0 && g.ents[a.I[0]] == nil)
	}
	b := g.bodies[a.I[0]]
	if b == nil {
		return g3dFail(5)
	}
	switch idx {
	case IdxPhysRemoveBody:
		g.removeBody(a.I[0])
	case IdxPhysBodyMaterial, IdxPhysBodyDamping:
		return g3dCheck(!(a.F[0] >= 0 && a.F[1] >= 0))
	case IdxPhysSetVelocity:
		b.vel = Vec3{a.F[0], a.F[1], a.F[2]}
	case IdxPhysVelocityX:
		return G3dResult{F: b.vel.X}
	case IdxPhysVelocityY:
		return G3dResult{F: b.vel.Y}
	case IdxPhysVelocityZ:
		return G3dResult{F: b.vel.Z}
	}
	return G3dResult{}
}

// addBody is AddBody (physics.js add_body). Error 5: a dead handle, an unknown kind or shape, a second body, an
// entity below a parent, a dynamic mesh shape, a mass that is not above 0, or an entity without geometry.
func (g *G3d) addBody(h int32, kind, shape string, mass float64) G3dResult {
	e := g.ents[h]
	if e == nil || !g3dBodyKinds[kind] || !g3dShapes[shape] || g.bodies[h] != nil || e.parent != nil {
		return g3dFail(5)
	}
	if (kind == "dynamic" && shape == "mesh") || !(mass > 0) || !hasBodyGeometry(e) {
		return g3dFail(5)
	}
	g.bodies[h] = &g3dBody{}
	return G3dResult{}
}
