package host

import (
	"math"
	"path"
	"slices"
	"strconv"
	"strings"
)

// The wb_g3d model of the Go machine (P6 Part 0 §6.2-§6.3, contract B.9). It checks every row exactly as gfx3d.js
// does in model mode (host.g3dModel) and keeps the transforms with the three port of g3dmath.go, so handles, errors
// and transform values match the Node model mode (TestG3dTransformsMatchThree). It keeps no geometry, materials,
// picks, particles or animations: CameraPick, the picked and projected values and AnimationCount are 0.

// Limits of the 3D world (§5.1), as in gfx3d.js and gfx3d-scene.js.
const (
	g3dMaxEntities = 50000
	g3dMaxTextures = 1024
	g3dMaxVerts    = 1000000
	g3dMaxTris     = 2000000
	g3dMaxPoints   = 200000
)

// g3dLightKinds are the CreateLight kinds.
var g3dLightKinds = map[string]bool{"ambient": true, "hemisphere": true, "directional": true, "point": true, "spot": true}

// g3dSlots are the EntityTexture slots.
var g3dSlots = map[string]bool{"color": true, "emissive": true, "normal": true, "roughness": true, "bump": true}

// g3dMeshExts are the LoadMesh file extensions.
var g3dMeshExts = map[string]bool{"glb": true, "gltf": true, "obj": true, "stl": true}

// g3dCopyKind maps the kinds CopyEntity accepts to the kind of the copy.
var g3dCopyKind = map[string]string{"pivot": "pivot", "mesh": "mesh", "built": "mesh", "model": "model", "child": "model"}

// G3dArgs holds the BASIC arguments of one call by type, in order, without the statement id (contract B.9).
type G3dArgs struct {
	I []int32
	F []float64
	S []string
}

// G3dResult is the outcome of one call: the i32 or f64 result, and Err, the error number (0 = none).
type G3dResult struct {
	I   int32
	F   float64
	Err int32
}

// g3dEntity is one entity (§6.2). kind is pivot, mesh, built, model, child, camera, light, emitter or points, and
// light is the kind of a light. parent nil is the scene. rot holds the Euler angles in radians, order YXZ, which
// three re-derives after every quaternion change. verts and tris count a CreateMesh mesh, points a point cloud.
type g3dEntity struct {
	h        int32
	kind     string
	light    string
	parent   *g3dEntity
	children []*g3dEntity
	pos      Vec3
	quat     Quat
	rot      Vec3
	scale    Vec3
	visible  bool
	verts    int
	tris     int
	points   int
}

// G3d is the 3D model of one run (Media.G3d). The handle counters start at 1 and never reuse a number; cameras
// lists the live cameras, oldest first; memo maps "entity:lower-case name" to a FindChild placeholder; bodies holds
// the physics bodies by entity handle (g3dphys.go).
type G3d struct {
	md       *Media
	ents     map[int32]*g3dEntity
	last     int32
	textures map[int32]bool
	lastTex  int32
	cameras  []int32
	memo     map[string]int32
	bodies   map[int32]*g3dBody
	planar   physicsModel
	spatial  physicsModel
}

// Named animation imports follow the scalar operations. Keep the numeric clip ABI intact.
const (
	IdxG3dAnimationName = 366 + iota
	IdxG3dPlayAnimation
	IdxG3dAnimationPlaying
)

var animationImports = []Import{
	{Module: "wb_g3d", Name: "animation_name", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VStr}, Stmt: true, JSFile: "gfx3d.js", Phase: 7, Doc: "AnimationName(entity, clip), empty if absent"},
	{Module: "wb_g3d", Name: "play_animation", Params: []ValType{VI32, VStr, VF64, VI32, VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 7, Doc: "PlayAnimation entity, name, speed, looping. Missing clips are ignored."},
	{Module: "wb_g3d", Name: "animation_playing", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx3d.js", Phase: 7, Doc: "AnimationPlaying(entity), false when paused or finished"},
}

// Call runs registry row idx, a 3D row (wb_g3d, wb_phys or a positional wb_snd row), with the arguments a
// (§5.1-§5.3, §6.3); any other row gives the zero result.
func (g *G3d) Call(idx int, a G3dArgs) G3dResult {
	switch {
	case idx >= FirstPhysicsExtension && idx < FirstPhysicsExtension+len(PhysicsCommands):
		return g.physicsExtension(PhysicsCommands[idx-FirstPhysicsExtension], a)
	case idx < IdxG3dRenderWorld:
		return G3dResult{}
	case idx <= IdxG3dProjectedY:
		return g.worldRow(idx, a)
	case idx <= IdxG3dFreeEntity:
		return g.makeRow(idx, a)
	case idx <= IdxG3dEntityDistance:
		return g.transformRow(idx, a)
	case idx <= IdxG3dFreeTexture:
		return g.lookRow(idx, a)
	case idx <= IdxG3dAnimationCount:
		return g.fxRow(idx, a)
	case idx <= IdxSndSoundListener:
		return g.physRow(idx, a)
	case idx >= IdxG3dAnimationName && idx <= IdxG3dAnimationPlaying:
		return g.fxRow(idx, a)
	}
	return G3dResult{}
}

// g3dFail is the result of error n.
func g3dFail(n int32) G3dResult { return G3dResult{Err: n} }

// g3dCheck is error 5 when bad, else the zero result.
func g3dCheck(bad bool) G3dResult {
	if bad {
		return g3dFail(5)
	}
	return G3dResult{}
}

// g3dFOV reports a field of view in 1..179 degrees.
func g3dFOV(f float64) bool { return f >= 1 && f <= 179 }

// g3dSegments reports a segment count in 3..128.
func g3dSegments(n int32) bool { return n >= 3 && n <= 128 }

// newG3dEntity is a new Object3D: at the origin, unturned, scale 1, visible.
func newG3dEntity(kind string) *g3dEntity {
	return &g3dEntity{kind: kind, quat: Quat{W: 1}, scale: Vec3{1, 1, 1}, visible: true}
}

// get returns the live entity h, or nil (error 5) when there is none or kind is not empty and differs.
func (g *G3d) get(h int32, kind string) *g3dEntity {
	e := g.ents[h]
	if e == nil || (kind != "" && e.kind != kind) {
		return nil
	}
	return e
}

// room reports whether another entity fits under the limit of 50,000 live entities (else error 7).
func (g *G3d) room() bool { return len(g.ents) < g3dMaxEntities }

// top registers a new top-level entity of kind and returns its handle, or error 7.
func (g *G3d) top(kind string) G3dResult {
	if !g.room() {
		return g3dFail(7)
	}
	return G3dResult{I: g.register(newG3dEntity(kind), nil)}
}

// register is gfx3d-scene.js g.register: parent (nil = the scene) receives e as its last child, then
// rotation.reorder('YXZ') (Euler.js:359-365) re-derives the angles from their quaternion and sets the quaternion
// from the new angles (the Euler change callback); e gets the next handle. A new Object3D has the order XYZ with
// zero angles, whose quaternion equals the YXZ one, so the YXZ formulas serve every entity.
func (g *G3d) register(e, parent *g3dEntity) int32 {
	if parent != nil {
		e.parent = parent
		parent.children = append(parent.children, e)
	}
	x, y, z := EulerFromQuat(QuatFromEuler(e.rot.X, e.rot.Y, e.rot.Z))
	e.rot = Vec3{x, y, z}
	e.quat = QuatFromEuler(x, y, z)
	g.last++
	e.h = g.last
	g.ents[e.h] = e
	if e.kind == "camera" {
		g.cameras = append(g.cameras, e.h)
	}
	return e.h
}

// forget drops handle h from the entity and camera tables and drops its body (gfx3d-scene.js forget, physics.js
// entityFreed).
func (g *G3d) forget(h int32) {
	delete(g.ents, h)
	g.removeBody(h)
	g.cameras = slices.DeleteFunc(g.cameras, func(c int32) bool { return c == h })
}

// free is FreeEntity (gfx3d-scene.js g.free): e leaves its parent, and every handle of its subtree is forgotten in
// three's traverse order.
func (g *G3d) free(e *g3dEntity) {
	var hs []int32
	var walk func(n *g3dEntity)
	walk = func(n *g3dEntity) {
		hs = append(hs, n.h)
		for _, c := range n.children {
			walk(c)
		}
	}
	walk(e)
	e.detach()
	for _, h := range hs {
		g.forget(h)
	}
}

// clearWorld is ClearWorld: every entity and texture is freed, in handle order; the handle counters stay.
func (g *G3d) clearWorld() {
	hs := make([]int32, 0, len(g.ents))
	for h := range g.ents {
		hs = append(hs, h)
	}
	slices.Sort(hs)
	for _, h := range hs {
		g.forget(h)
	}
	clear(g.memo)
	clear(g.textures)
}

// setQuat sets the quaternion and re-derives the angles, as three's quaternion change callback does
// (Object3D.js onQuaternionChange).
func (e *g3dEntity) setQuat(q Quat) {
	e.quat = q
	x, y, z := EulerFromQuat(q)
	e.rot = Vec3{x, y, z}
}

// world is matrixWorld after updateWorldMatrix(true, false) (Object3D.js:1225-1257): the parent's world matrix
// times the local matrix compose(position, quaternion, scale).
func (e *g3dEntity) world() Mat4 { return e.parentWorld().Mul(Compose(e.pos, e.quat, e.scale)) }

// parentWorld is the world matrix of e's parent; the scene's is the identity.
func (e *g3dEntity) parentWorld() Mat4 {
	if e.parent == nil {
		return g3dIdentity
	}
	return e.parent.world()
}

// under reports whether e is a or lies below a (the EntityParent cycle check, gfx3d-scene.js g.contains).
func (e *g3dEntity) under(a *g3dEntity) bool {
	for o := e; o != nil; o = o.parent {
		if o == a {
			return true
		}
	}
	return false
}

// detach removes e from its parent's children; e then hangs below the scene.
func (e *g3dEntity) detach() {
	if p := e.parent; p != nil {
		p.children = slices.DeleteFunc(p.children, func(c *g3dEntity) bool { return c == e })
		e.parent = nil
	}
}

// lookAt is gfx3d-scene.js g.lookAt, Object3D.lookAt with its camera and light branch for every kind
// (Object3D.js:694-734): -Z turns toward the world point t, then the parent's world rotation is divided out. The
// scene is a parent too; its world rotation is the identity.
func (e *g3dEntity) lookAt(t Vec3) {
	w := e.world()
	q := QuatFromRotationMatrix(LookAt(Vec3{w[12], w[13], w[14]}, t, Vec3{Y: 1}))
	p := QuatFromRotationMatrix(e.parentWorld().ExtractRotation())
	e.setQuat(p.Conjugate().Mul(q))
}

// worldRow runs the world, camera, pick and projection rows (93-115).
func (g *G3d) worldRow(idx int, a G3dArgs) G3dResult {
	bad := false
	switch idx {
	case IdxG3dRenderWorld:
		return g.render(a.I[0])
	case IdxG3dFog:
		near, far := a.F[0], a.F[1]
		bad = !(near >= 0) || math.IsNaN(far) || (far > 0 && far <= near)
	case IdxG3dFogDensity, IdxG3dEnvironment:
		bad = !(a.F[0] >= 0)
	case IdxG3dSun:
		bad = !(a.F[2] >= 1 && a.F[2] <= 20)
	case IdxG3dExposure:
		bad = !(a.F[0] > 0)
	case IdxG3dBloom:
		bad = !(a.F[0] >= 0 && a.F[1] >= 0 && a.F[1] <= 1 && a.F[2] >= 0)
	case IdxG3dClearWorld:
		g.clearWorld()
	case IdxG3dCreateCamera:
		if !g3dFOV(a.F[0]) {
			return g3dFail(5)
		}
		return g.top("camera")
	case IdxG3dCameraFOV:
		bad = g.get(a.I[0], "camera") == nil || !g3dFOV(a.F[0])
	case IdxG3dCameraRange:
		bad = g.get(a.I[0], "camera") == nil || !(a.F[0] > 0 && a.F[1] > a.F[0])
	case IdxG3dCameraOrtho:
		bad = g.get(a.I[0], "camera") == nil || !(a.F[0] >= 0)
	case IdxG3dCameraPick, IdxG3dCameraProject:
		bad = g.get(a.I[0], "camera") == nil
	}
	return g3dCheck(bad)
}

// render is RenderWorld: camera 0 is the newest live camera. Like gfx3d.js it opens the graphics screen.
func (g *G3d) render(h int32) G3dResult {
	if h == 0 {
		if len(g.cameras) == 0 {
			return g3dFail(5)
		}
		h = g.cameras[len(g.cameras)-1]
	}
	if g.get(h, "camera") == nil {
		return g3dFail(5)
	}
	g.md.open = true
	return G3dResult{}
}

// makeRow runs the rows that make, load, copy and free entities (116-130).
func (g *G3d) makeRow(idx int, a G3dArgs) G3dResult {
	switch idx {
	case IdxG3dCreatePivot:
		return g.top("pivot")
	case IdxG3dCreateCube:
		return g.top("mesh")
	case IdxG3dCreateSphere, IdxG3dCreateCylinder, IdxG3dCreateCone:
		if !g3dSegments(a.I[0]) {
			return g3dFail(5)
		}
		return g.top("mesh")
	case IdxG3dCreatePlane:
		if !(a.I[0] >= 1 && a.I[0] <= 256) {
			return g3dFail(5)
		}
		return g.top("mesh")
	case IdxG3dCreateTorus:
		if !(a.F[0] > 0 && a.F[0] < 1) || !g3dSegments(a.I[0]) {
			return g3dFail(5)
		}
		return g.top("mesh")
	case IdxG3dCreateMesh:
		return g.top("built")
	case IdxG3dLoadMesh:
		p := a.S[0]
		if !ValidAssetPath(p) || !g3dMeshExts[strings.ToLower(strings.TrimPrefix(path.Ext(p), "."))] {
			return g3dFail(52)
		}
		if _, ok := g.md.asset(p); !ok {
			return g3dFail(53)
		}
		return g.top("model")
	case IdxG3dFindChild:
		return g.findChild(a.I[0], a.S[0])
	case IdxG3dCopyEntity:
		return g.copyEntity(a.I[0])
	case IdxG3dFreeEntity:
		e := g.get(a.I[0], "")
		if e == nil {
			return g3dFail(5)
		}
		g.free(e)
		return G3dResult{}
	}
	return g.buildRow(idx, a)
}

// buildRow runs AddVertex, AddTriangle and VertexColor on a CreateMesh mesh; the model only counts.
func (g *G3d) buildRow(idx int, a G3dArgs) G3dResult {
	e := g.get(a.I[0], "built")
	if e == nil {
		return g3dFail(5)
	}
	n := int32(e.verts)
	switch idx {
	case IdxG3dAddVertex:
		if e.verts >= g3dMaxVerts {
			return g3dFail(7)
		}
		e.verts++
		return G3dResult{I: n}
	case IdxG3dAddTriangle:
		for _, v := range a.I[1:4] {
			if v < 0 || v >= n {
				return g3dFail(9)
			}
		}
		if e.tris >= g3dMaxTris {
			return g3dFail(7)
		}
		e.tris++
	case IdxG3dVertexColor:
		if a.I[1] < 0 || a.I[1] >= n {
			return g3dFail(9)
		}
	}
	return G3dResult{}
}

// findChild is FindChild in model mode: one placeholder child per entity and lower-case name, memoised while it
// lives, so it never returns 0. Like gfx3d.js, a new placeholder needs room under the entity limit (error 7).
func (g *G3d) findChild(h int32, name string) G3dResult {
	e := g.get(h, "")
	if e == nil {
		return g3dFail(5)
	}
	key := strconv.Itoa(int(h)) + ":" + strings.ToLower(name)
	if c, ok := g.memo[key]; ok && g.ents[c] != nil {
		return G3dResult{I: c}
	}
	if !g.room() {
		return g3dFail(7)
	}
	c := g.register(newG3dEntity("child"), e)
	g.memo[key] = c
	return G3dResult{I: c}
}

// copyEntity is CopyEntity: Object3D.clone of a pivot, mesh, model or child as a new top-level entity with the same
// local transform. Object3D.copy copies the quaternion, whose change callback re-derives the angles. A copy of a
// CreateMesh mesh is a plain mesh, and a copy of a child is a model.
func (g *G3d) copyEntity(h int32) G3dResult {
	e := g.get(h, "")
	if e == nil || g3dCopyKind[e.kind] == "" {
		return g3dFail(5)
	}
	if !g.room() {
		return g3dFail(7)
	}
	c := newG3dEntity(g3dCopyKind[e.kind])
	c.pos, c.scale, c.visible = e.pos, e.scale, e.visible
	c.setQuat(e.quat)
	return G3dResult{I: g.register(c, nil)}
}

// transformRow runs the transform rows of Part 0 §6.1 and the show, hide and read rows (131-148).
func (g *G3d) transformRow(idx int, a G3dArgs) G3dResult {
	e := g.get(a.I[0], "")
	if e == nil {
		return g3dFail(5)
	}
	switch idx {
	case IdxG3dPositionEntity:
		p := Vec3{a.F[0], a.F[1], a.F[2]}
		if a.I[1] != 0 && e.parent != nil {
			p = p.ApplyMat4(e.parent.world().Invert())
		}
		e.pos = p
	case IdxG3dMoveEntity:
		e.pos = e.pos.translate(Vec3{X: 1}, e.quat, a.F[0])
		e.pos = e.pos.translate(Vec3{Y: 1}, e.quat, a.F[1])
		e.pos = e.pos.translate(Vec3{Z: 1}, e.quat, a.F[2])
	case IdxG3dTranslateEntity:
		e.pos = Vec3{e.pos.X + a.F[0], e.pos.Y + a.F[1], e.pos.Z + a.F[2]}
	case IdxG3dRotateEntity:
		e.rot = Vec3{float64(a.F[0] * d2r), float64(a.F[1] * d2r), float64(a.F[2] * d2r)}
		e.quat = QuatFromEuler(e.rot.X, e.rot.Y, e.rot.Z)
	case IdxG3dTurnEntity:
		e.setQuat(e.quat.Mul(QuatFromEuler(float64(a.F[0]*d2r), float64(a.F[1]*d2r), float64(a.F[2]*d2r))))
	case IdxG3dScaleEntity:
		e.scale = Vec3{a.F[0], a.F[1], a.F[2]}
	case IdxG3dPointEntity:
		t := g.get(a.I[1], "")
		if t == nil {
			return g3dFail(5)
		}
		w := t.world()
		e.lookAt(Vec3{w[12], w[13], w[14]})
	case IdxG3dLookAt:
		e.lookAt(Vec3{a.F[0], a.F[1], a.F[2]})
	case IdxG3dEntityParent:
		return g.setParent(e, a.I[1], a.I[2] != 0)
	case IdxG3dShowEntity, IdxG3dHideEntity:
		e.visible = idx == IdxG3dShowEntity
	case IdxG3dEntityX, IdxG3dEntityY, IdxG3dEntityZ:
		axis := idx - IdxG3dEntityX
		if a.I[1] != 0 {
			return G3dResult{F: e.world()[12+axis]}
		}
		return G3dResult{F: [3]float64{e.pos.X, e.pos.Y, e.pos.Z}[axis]}
	case IdxG3dEntityPitch:
		return G3dResult{F: float64(e.rot.X * r2d)}
	case IdxG3dEntityYaw:
		return G3dResult{F: float64(e.rot.Y * r2d)}
	case IdxG3dEntityRoll:
		return G3dResult{F: float64(e.rot.Z * r2d)}
	case IdxG3dEntityDistance:
		b := g.get(a.I[1], "")
		if b == nil {
			return g3dFail(5)
		}
		wa, wb := e.world(), b.world()
		dx, dy, dz := wa[12]-wb[12], wa[13]-wb[13], wa[14]-wb[14]
		return G3dResult{F: math.Sqrt(float64(dx*dx) + float64(dy*dy) + float64(dz*dz))}
	}
	return G3dResult{}
}

// setParent is EntityParent (§6.1): parent 0 is the scene, and a parent inside e's subtree is error 5. keepWorld is
// Object3D.attach (Object3D.js:874-908): the local matrix becomes inverse(new parent world) times old parent world
// times local, decomposed. Otherwise Object3D.add keeps the local transform. Either way e becomes the last child.
func (g *G3d) setParent(e *g3dEntity, ph int32, keep bool) G3dResult {
	var p *g3dEntity
	if ph != 0 {
		if p = g.get(ph, ""); p == nil || p.under(e) {
			return g3dFail(5)
		}
	}
	if keep {
		to := g3dIdentity
		if p != nil {
			to = p.world()
		}
		m := to.Invert().Mul(e.parentWorld())
		pos, q, s := m.Mul(Compose(e.pos, e.quat, e.scale)).Decompose()
		e.pos, e.scale = pos, s
		e.setQuat(q)
	}
	e.detach()
	if p != nil {
		e.parent = p
		p.children = append(p.children, e)
	}
	return G3dResult{}
}

// lookRow runs the material rows of an entity and the texture rows (149-161). The model keeps no materials.
func (g *G3d) lookRow(idx int, a G3dArgs) G3dResult {
	switch idx {
	case IdxG3dLoadTexture:
		if !ValidAssetPath(a.S[0]) {
			return g3dFail(52)
		}
		if _, ok := g.md.asset(a.S[0]); !ok {
			return g3dFail(53)
		}
		return g.addTexture()
	case IdxG3dCreateTexture:
		if g.md.liveImage(a.I[0]) == nil {
			return g3dFail(5)
		}
		return g.addTexture()
	case IdxG3dTextureRepeat:
		return g3dCheck(!g.textures[a.I[0]] || !(a.F[0] > 0 && a.F[1] > 0))
	case IdxG3dFreeTexture:
		if !g.textures[a.I[0]] {
			return g3dFail(5)
		}
		delete(g.textures, a.I[0])
		return G3dResult{}
	}
	if g.get(a.I[0], "") == nil {
		return g3dFail(5)
	}
	switch idx {
	case IdxG3dEntityPBR:
		return g3dCheck(!(a.F[0] >= 0 && a.F[0] <= 1 && a.F[1] >= 0 && a.F[1] <= 1))
	case IdxG3dEntityEmissive:
		return g3dCheck(!(a.F[0] >= 0))
	case IdxG3dEntityAlpha:
		return g3dCheck(!(a.F[0] >= 0 && a.F[0] <= 1))
	case IdxG3dEntityTexture:
		return g3dCheck(!g3dSlots[strings.ToLower(a.S[0])] || !g.textureOrNone(a.I[1]))
	}
	return G3dResult{}
}

// addTexture issues the next texture handle unless 1,024 textures are live (7).
func (g *G3d) addTexture() G3dResult {
	if len(g.textures) >= g3dMaxTextures {
		return g3dFail(7)
	}
	g.lastTex++
	g.textures[g.lastTex] = true
	return G3dResult{I: g.lastTex}
}

// textureOrNone reports whether t is 0 or a live texture.
func (g *G3d) textureOrNone(t int32) bool { return t == 0 || g.textures[t] }

// fxRow runs the light, emitter, point and animation rows.
func (g *G3d) fxRow(idx int, a G3dArgs) G3dResult {
	switch idx {
	case IdxG3dCreateLight:
		k := strings.ToLower(a.S[0])
		if !g3dLightKinds[k] || (!(a.F[0] >= 0) && a.F[0] != -1) {
			return g3dFail(5)
		}
		if !g.room() {
			return g3dFail(7)
		}
		e := newG3dEntity("light")
		e.light = k
		if k == "hemisphere" {
			e.pos.Y = 1
		}
		return G3dResult{I: g.register(e, nil)}
	case IdxG3dCreateEmitter:
		if !(a.I[0] >= 1 && a.I[0] <= 20000) || !g.textureOrNone(a.I[1]) {
			return g3dFail(5)
		}
		return g.top("emitter")
	case IdxG3dCreatePoints:
		if !(a.F[0] > 0) {
			return g3dFail(5)
		}
		return g.top("points")
	}
	kind := ""
	switch {
	case idx <= IdxG3dLightShadow:
		kind = "light"
	case idx <= IdxG3dEmitBurst:
		kind = "emitter"
	case idx == IdxG3dAddPoint:
		kind = "points"
	}
	e := g.get(a.I[0], kind)
	if e == nil {
		return g3dFail(5)
	}
	switch idx {
	case IdxG3dLightColor:
		return g3dCheck(!(a.F[0] >= 0))
	case IdxG3dLightRange:
		return g3dCheck((e.light != "point" && e.light != "spot") || !(a.F[0] >= 0))
	case IdxG3dLightCone:
		return g3dCheck(e.light != "spot" || !(a.F[0] > 0 && a.F[0] <= 90) || !(a.F[1] >= 0 && a.F[1] <= 1))
	case IdxG3dLightShadow:
		size := a.I[2]
		pow2 := size >= 256 && size <= 4096 && size&(size-1) == 0
		return g3dCheck(e.light == "ambient" || e.light == "hemisphere" || !pow2)
	case IdxG3dEmitterRate:
		return g3dCheck(!(a.F[0] >= 0 && a.F[1] > 0))
	case IdxG3dEmitterMotion:
		return g3dCheck(!(a.F[1] >= 0 && a.F[1] <= 180))
	case IdxG3dEmitterLook:
		return g3dCheck(!(a.F[0] >= 0 && a.F[1] >= 0))
	case IdxG3dEmitBurst:
		return g3dCheck(a.I[1] < 0)
	case IdxG3dAddPoint:
		if e.points >= g3dMaxPoints {
			return g3dFail(7)
		}
		e.points++
	case IdxG3dAnimate:
		return g3dCheck(a.I[1] < -1 || math.IsNaN(a.F[0]) || math.IsInf(a.F[0], 0))
	case IdxG3dPlayAnimation:
		return g3dCheck(math.IsNaN(a.F[0]) || math.IsInf(a.F[0], 0))
	}
	return G3dResult{}
}
