package host

import "math"

// Like the original 3D model, the reference machine records commands and
// validates handles and arguments. Only the real WASM hosts integrate motion.
type physicsModel struct {
	last, lastJoint int32
	bodies          map[int32]*body2D
	joints          map[int32]physicsJoint
}
type body2D struct {
	x, y, angle, vx, vy float64
}
type physicsJoint struct {
	kind string
	a, b int32
}

func (p *physicsModel) unlink(h int32) {
	for id, j := range p.joints {
		if j.a == h || j.b == h {
			delete(p.joints, id)
		}
	}
}

func (g *G3d) removeBody(h int32) {
	if g.bodies[h] != nil {
		g.spatial.unlink(h)
		delete(g.bodies, h)
	}
}

func (p *physicsModel) create(kind string, a G3dArgs) G3dResult {
	f := a.F
	mass := f[len(f)-1]
	if kind == "floor" {
		mass = 0
	}
	if f[2] <= 0 || mass < 0 && mass != -1 || (kind == "box" || kind == "floor") && f[3] <= 0 ||
		kind == "capsule" && f[3] < 0 || kind == "polygon" && (a.I[0] < 3 || a.I[0] > 32) {
		return g3dFail(5)
	}
	return p.insert(f[0], f[1], 0)
}

func (p *physicsModel) insert(x, y, angle float64) G3dResult {
	if len(p.bodies) >= 8192 {
		return g3dFail(7)
	}
	if p.bodies == nil {
		p.bodies = make(map[int32]*body2D)
	}
	p.last++
	p.bodies[p.last] = &body2D{x: x, y: y, angle: angle}
	return G3dResult{I: p.last}
}

func (g *G3d) physicsExtension(c PhysicsCommand, a G3dArgs) G3dResult {
	flat := c.Module == "wb_phys2"
	p := &g.spatial
	if flat {
		p = &g.planar
	}
	valid := func(h int32) bool {
		if flat {
			return p.bodies[h] != nil
		}
		return g.bodies[h] != nil
	}
	f, i := a.F, a.I
	for _, v := range f {
		if math.IsNaN(v) || math.Abs(v) > 1e12 {
			return g3dFail(5)
		}
	}
	var h int32
	if len(i) > 0 {
		h = i[0]
	}
	switch c.Name {
	case "sprite":
		_, _, frames, err := g.md.FrameSize(h)
		if err != 0 || i[1] < 0 || i[1] >= frames || i[2] < 0 || i[2] > 2 || f[3] < 0 && f[3] != -1 {
			return g3dFail(5)
		}
		ax, ay, bx, by, cx, cy, dx, dy := f[4], f[5], f[6], f[7], f[8], f[9], f[10], f[11]
		if (bx-ax)*(cy-ay) == (by-ay)*(cx-ax) && (dx-ax)*(cy-ay) == (dy-ay)*(cx-ax) {
			return g3dFail(5)
		}
		return p.insert(f[0], f[1], f[2])
	case "ball", "box", "floor", "capsule", "polygon":
		return p.create(c.Name, a)
	case "clear":
		p.bodies, p.joints = nil, nil
		return G3dResult{}
	case "step", "gravity", "count", "pick", "hit_x", "hit_y", "hit_z", "normal_x", "normal_y", "normal_z":
		return G3dResult{}
	case "draw", "ray":
		return g3dCheck(h != 0 && !valid(h))
	case "a", "b", "speed":
		return g3dFail(9)
	case "motor", "limits", "free_joint":
		j, ok := p.joints[h]
		if !ok {
			return g3dFail(5)
		}
		if c.Name == "free_joint" {
			delete(p.joints, h)
			return G3dResult{}
		}
		return g3dCheck(j.kind != "hinge" && j.kind != "slider" || c.Name == "motor" && f[1] < 0 || c.Name == "limits" && f[1] < f[0])
	}
	if !valid(h) {
		return g3dFail(5)
	}
	b := p.bodies[h]
	switch c.Name {
	case "hinge", "slider", "ball_joint", "spring", "weld", "rope":
		if h == i[1] || !valid(i[1]) || c.Name == "spring" && (f[0] < 0 || f[1] < 0 || f[2] < 0) || c.Name == "rope" && f[0] <= 0 {
			return g3dFail(5)
		}
		if c.Name == "slider" || c.Name == "hinge" && !flat {
			var norm float64
			for _, v := range f[len(f)/2:] {
				norm += v * v
			}
			if norm < 1e-16 {
				return g3dFail(5)
			}
		}
		if len(p.joints) >= 8192 {
			return g3dFail(7)
		}
		if p.joints == nil {
			p.joints = make(map[int32]physicsJoint)
		}
		p.lastJoint++
		p.joints[p.lastJoint] = physicsJoint{c.Name, h, i[1]}
		return G3dResult{I: p.lastJoint}
	case "touching", "collided":
		return g3dCheck(!(c.Name == "collided" && i[1] == 0) && !valid(i[1]))
	case "groups":
		return g3dCheck(i[1] < 0 || i[1] > 65535 || i[2] < 0 || i[2] > 65535)
	case "material", "damping":
		return g3dCheck(f[0] < 0 || f[1] < 0)
	case "remove":
		p.unlink(h)
		delete(p.bodies, h)
	case "position":
		b.x, b.y = f[0], f[1]
	case "rotate":
		b.angle = f[0]
	case "velocity":
		b.vx, b.vy = f[0], f[1]
	case "x":
		return G3dResult{F: b.x}
	case "y":
		return G3dResult{F: b.y}
	case "vx":
		return G3dResult{F: b.vx}
	case "vy":
		return G3dResult{F: b.vy}
	case "angle":
		return G3dResult{F: b.angle}
	}
	return G3dResult{}
}
