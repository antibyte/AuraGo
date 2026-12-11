package host

import "math"

// The three.js math of the 3D model (P6 Part 0 §6.1-§6.2), ported from three 0.186.1 (node_modules/three/src/math):
// the same operations in the same order, so the Go machine and the Node model mode give the same digits. Every
// product that feeds an addition, a subtraction or a stored value is wrapped in float64(...): an explicit conversion
// rounds, which forbids a fused multiply-add (Go spec, "Floating-point operators"). Only Go's sin, cos, asin and
// atan2 may differ from V8's in the last bit; TestG3dTransformsMatchThree allows 1e-9. Euler angles use the order
// YXZ only (P6-9).

// Vec3 is three's Vector3.
type Vec3 struct{ X, Y, Z float64 }

// Quat is three's Quaternion.
type Quat struct{ X, Y, Z, W float64 }

// Mat4 is three's Matrix4: the 16 elements in column-major order, as Matrix4.elements holds them.
type Mat4 [16]float64

// g3dPi holds math.Pi in a variable, so d2r and r2d are computed at run time like three's Math.PI / 180 and
// 180 / Math.PI. A constant expression would be rounded once from the exact value and could differ in the last bit.
var g3dPi = math.Pi

// d2r is MathUtils.DEG2RAD.
var d2r = g3dPi / 180

// r2d is MathUtils.RAD2DEG.
var r2d = 180 / g3dPi

// g3dIdentity is Matrix4.identity(), which is also the world matrix of the scene.
var g3dIdentity = Mat4{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1}

// g3dClamp is MathUtils.clamp, Math.max(lo, Math.min(hi, v)); NaN stays NaN.
func g3dClamp(v, lo, hi float64) float64 { return math.Max(lo, math.Min(hi, v)) }

// LengthSq is Vector3.lengthSq (Vector3.js:758).
func (v Vec3) LengthSq() float64 {
	return float64(v.X*v.X) + float64(v.Y*v.Y) + float64(v.Z*v.Z)
}

// Length is Vector3.length (Vector3.js:769).
func (v Vec3) Length() float64 { return math.Sqrt(v.LengthSq()) }

// Normalize is Vector3.normalize (Vector3.js:792): a multiplication by 1 / (length || 1), so a zero or NaN length
// keeps the vector.
func (v Vec3) Normalize() Vec3 {
	l := v.Length()
	if l == 0 || math.IsNaN(l) {
		l = 1
	}
	s := 1 / l
	return Vec3{float64(v.X * s), float64(v.Y * s), float64(v.Z * s)}
}

// Cross is Vector3.crossVectors(v, b) (Vector3.js:870).
func (v Vec3) Cross(b Vec3) Vec3 {
	return Vec3{
		float64(v.Y*b.Z) - float64(v.Z*b.Y),
		float64(v.Z*b.X) - float64(v.X*b.Z),
		float64(v.X*b.Y) - float64(v.Y*b.X),
	}
}

// ApplyQuat is Vector3.applyQuaternion (Vector3.js:471-490) for a unit quaternion.
func (v Vec3) ApplyQuat(q Quat) Vec3 {
	tx := float64(2 * (float64(q.Y*v.Z) - float64(q.Z*v.Y)))
	ty := float64(2 * (float64(q.Z*v.X) - float64(q.X*v.Z)))
	tz := float64(2 * (float64(q.X*v.Y) - float64(q.Y*v.X)))
	return Vec3{
		v.X + float64(q.W*tx) + float64(q.Y*tz) - float64(q.Z*ty),
		v.Y + float64(q.W*ty) + float64(q.Z*tx) - float64(q.X*tz),
		v.Z + float64(q.W*tz) + float64(q.X*ty) - float64(q.Y*tx),
	}
}

// ApplyMat4 is Vector3.applyMatrix4 (Vector3.js:450-463), with the perspective divide.
func (v Vec3) ApplyMat4(m Mat4) Vec3 {
	x, y, z := v.X, v.Y, v.Z
	w := 1 / (float64(m[3]*x) + float64(m[7]*y) + float64(m[11]*z) + m[15])
	return Vec3{
		float64((float64(m[0]*x) + float64(m[4]*y) + float64(m[8]*z) + m[12]) * w),
		float64((float64(m[1]*x) + float64(m[5]*y) + float64(m[9]*z) + m[13]) * w),
		float64((float64(m[2]*x) + float64(m[6]*y) + float64(m[10]*z) + m[14]) * w),
	}
}

// translate is Object3D.translateOnAxis (Object3D.js:608-619): the axis turned by q, times d, added to v.
func (v Vec3) translate(axis Vec3, q Quat, d float64) Vec3 {
	t := axis.ApplyQuat(q)
	return Vec3{v.X + float64(t.X*d), v.Y + float64(t.Y*d), v.Z + float64(t.Z*d)}
}

// QuatFromEuler is Quaternion.setFromEuler for the order YXZ (Quaternion.js:301-330); x, y, z in radians.
func QuatFromEuler(x, y, z float64) Quat {
	c1, c2, c3 := math.Cos(x/2), math.Cos(y/2), math.Cos(z/2)
	s1, s2, s3 := math.Sin(x/2), math.Sin(y/2), math.Sin(z/2)
	return Quat{
		X: float64(s1*c2*c3) + float64(c1*s2*s3),
		Y: float64(c1*s2*c3) - float64(s1*c2*s3),
		Z: float64(c1*c2*s3) - float64(s1*s2*c3),
		W: float64(c1*c2*c3) + float64(s1*s2*s3),
	}
}

// QuatFromAxisAngle is Quaternion.setFromAxisAngle (Quaternion.js:378-391) for a unit axis.
func QuatFromAxisAngle(axis Vec3, angle float64) Quat {
	half := angle / 2
	s := math.Sin(half)
	return Quat{float64(axis.X * s), float64(axis.Y * s), float64(axis.Z * s), math.Cos(half)}
}

// QuatFromRotationMatrix is Quaternion.setFromRotationMatrix (Quaternion.js:399-453); the upper 3x3 of m is a pure
// rotation.
func QuatFromRotationMatrix(m Mat4) Quat {
	m11, m12, m13 := m[0], m[4], m[8]
	m21, m22, m23 := m[1], m[5], m[9]
	m31, m32, m33 := m[2], m[6], m[10]
	trace := m11 + m22 + m33
	switch {
	case trace > 0:
		s := float64(0.5 / math.Sqrt(trace+1.0))
		return Quat{W: 0.25 / s, X: float64((m32 - m23) * s), Y: float64((m13 - m31) * s), Z: float64((m21 - m12) * s)}
	case m11 > m22 && m11 > m33:
		s := float64(2.0 * math.Sqrt(1.0+m11-m22-m33))
		return Quat{W: (m32 - m23) / s, X: float64(0.25 * s), Y: (m12 + m21) / s, Z: (m13 + m31) / s}
	case m22 > m33:
		s := float64(2.0 * math.Sqrt(1.0+m22-m11-m33))
		return Quat{W: (m13 - m31) / s, X: (m12 + m21) / s, Y: float64(0.25 * s), Z: (m23 + m32) / s}
	default:
		s := float64(2.0 * math.Sqrt(1.0+m33-m11-m22))
		return Quat{W: (m21 - m12) / s, X: (m13 + m31) / s, Y: (m23 + m32) / s, Z: float64(0.25 * s)}
	}
}

// Mul is multiplyQuaternions(a, b) (Quaternion.js:686-700): a times b.
func (a Quat) Mul(b Quat) Quat {
	return Quat{
		X: float64(a.X*b.W) + float64(a.W*b.X) + float64(a.Y*b.Z) - float64(a.Z*b.Y),
		Y: float64(a.Y*b.W) + float64(a.W*b.Y) + float64(a.Z*b.X) - float64(a.X*b.Z),
		Z: float64(a.Z*b.W) + float64(a.W*b.Z) + float64(a.X*b.Y) - float64(a.Y*b.X),
		W: float64(a.W*b.W) - float64(a.X*b.X) - float64(a.Y*b.Y) - float64(a.Z*b.Z),
	}
}

// Conjugate is Quaternion.invert, which is conjugate() (Quaternion.js:558-581); x * -1 equals -x in IEEE 754.
func (q Quat) Conjugate() Quat { return Quat{-q.X, -q.Y, -q.Z, q.W} }

// EulerFromQuat is Euler.setFromQuaternion for the order YXZ (Euler.js:328-334): makeRotationFromQuaternion, then
// the YXZ case of setFromRotationMatrix. The angles are in radians.
func EulerFromQuat(q Quat) (x, y, z float64) {
	return eulerYXZ(Compose(Vec3{}, q, Vec3{1, 1, 1}))
}

// eulerYXZ is the YXZ case of Euler.setFromRotationMatrix (Euler.js:216-232).
func eulerYXZ(m Mat4) (x, y, z float64) {
	m11, m13 := m[0], m[8]
	m21, m22, m23 := m[1], m[5], m[9]
	m31, m33 := m[2], m[10]
	x = math.Asin(-g3dClamp(m23, -1, 1))
	if math.Abs(m23) < 0.9999999 {
		return x, math.Atan2(m13, m33), math.Atan2(m21, m22)
	}
	return x, math.Atan2(-m31, m11), 0
}

// Compose is Matrix4.compose (Matrix4.js:1022-1056): position p, rotation q, scale s.
func Compose(p Vec3, q Quat, s Vec3) Mat4 {
	x, y, z, w := q.X, q.Y, q.Z, q.W
	x2, y2, z2 := x+x, y+y, z+z
	xx, xy, xz := float64(x*x2), float64(x*y2), float64(x*z2)
	yy, yz, zz := float64(y*y2), float64(y*z2), float64(z*z2)
	wx, wy, wz := float64(w*x2), float64(w*y2), float64(w*z2)
	return Mat4{
		float64((1 - (yy + zz)) * s.X), float64((xy + wz) * s.X), float64((xz - wy) * s.X), 0,
		float64((xy - wz) * s.Y), float64((1 - (xx + zz)) * s.Y), float64((yz + wx) * s.Y), 0,
		float64((xz + wy) * s.Z), float64((yz - wx) * s.Z), float64((1 - (xx + yy)) * s.Z), 0,
		p.X, p.Y, p.Z, 1,
	}
}

// DeterminantAffine is Matrix4.determinantAffine (Matrix4.js:661-673).
func (m Mat4) DeterminantAffine() float64 {
	n11, n12, n13 := m[0], m[4], m[8]
	n21, n22, n23 := m[1], m[5], m[9]
	n31, n32, n33 := m[2], m[6], m[10]
	return float64(n11*(float64(n22*n33)-float64(n23*n32))) -
		float64(n12*(float64(n21*n33)-float64(n23*n31))) +
		float64(n13*(float64(n21*n32)-float64(n22*n31)))
}

// Decompose is Matrix4.decompose (Matrix4.js:1071-1124): position, rotation and scale; a negative determinant
// negates the x scale, a zero one gives the identity rotation and scale 1.
func (m Mat4) Decompose() (Vec3, Quat, Vec3) {
	pos := Vec3{m[12], m[13], m[14]}
	det := m.DeterminantAffine()
	if det == 0 {
		return pos, Quat{W: 1}, Vec3{1, 1, 1}
	}
	sx := Vec3{m[0], m[1], m[2]}.Length()
	sy := Vec3{m[4], m[5], m[6]}.Length()
	sz := Vec3{m[8], m[9], m[10]}.Length()
	if det < 0 {
		sx = -sx
	}
	r := m
	ix, iy, iz := 1/sx, 1/sy, 1/sz
	r[0], r[1], r[2] = float64(r[0]*ix), float64(r[1]*ix), float64(r[2]*ix)
	r[4], r[5], r[6] = float64(r[4]*iy), float64(r[5]*iy), float64(r[6]*iy)
	r[8], r[9], r[10] = float64(r[8]*iz), float64(r[9]*iz), float64(r[10]*iz)
	return pos, QuatFromRotationMatrix(r), Vec3{sx, sy, sz}
}

// ExtractRotation is Matrix4.extractRotation (Matrix4.js:289-326): the columns divided by their lengths; a singular
// matrix gives the identity.
func (m Mat4) ExtractRotation() Mat4 {
	if m.DeterminantAffine() == 0 {
		return g3dIdentity
	}
	sx := 1 / Vec3{m[0], m[1], m[2]}.Length()
	sy := 1 / Vec3{m[4], m[5], m[6]}.Length()
	sz := 1 / Vec3{m[8], m[9], m[10]}.Length()
	return Mat4{
		float64(m[0] * sx), float64(m[1] * sx), float64(m[2] * sx), 0,
		float64(m[4] * sy), float64(m[5] * sy), float64(m[6] * sy), 0,
		float64(m[8] * sz), float64(m[9] * sz), float64(m[10] * sz), 0,
		0, 0, 0, 1,
	}
}

// Mul is multiplyMatrices(a, b) (Matrix4.js:562-600): a times b, each element summed in three's order.
func (a Mat4) Mul(b Mat4) Mat4 {
	var t Mat4
	for r := 0; r < 4; r++ {
		for c := 0; c < 4; c++ {
			t[4*c+r] = float64(a[r]*b[4*c]) + float64(a[4+r]*b[4*c+1]) + float64(a[8+r]*b[4*c+2]) + float64(a[12+r]*b[4*c+3])
		}
	}
	return t
}

// Invert is Matrix4.invert (Matrix4.js:735-786), the gl-matrix cofactor form; a zero determinant gives the zero
// matrix.
func (m Mat4) Invert() Mat4 {
	n11, n21, n31, n41 := m[0], m[1], m[2], m[3]
	n12, n22, n32, n42 := m[4], m[5], m[6], m[7]
	n13, n23, n33, n43 := m[8], m[9], m[10], m[11]
	n14, n24, n34, n44 := m[12], m[13], m[14], m[15]
	t1 := float64(n11*n22) - float64(n21*n12)
	t2 := float64(n11*n32) - float64(n31*n12)
	t3 := float64(n11*n42) - float64(n41*n12)
	t4 := float64(n21*n32) - float64(n31*n22)
	t5 := float64(n21*n42) - float64(n41*n22)
	t6 := float64(n31*n42) - float64(n41*n32)
	t7 := float64(n13*n24) - float64(n23*n14)
	t8 := float64(n13*n34) - float64(n33*n14)
	t9 := float64(n13*n44) - float64(n43*n14)
	t10 := float64(n23*n34) - float64(n33*n24)
	t11 := float64(n23*n44) - float64(n43*n24)
	t12 := float64(n33*n44) - float64(n43*n34)
	det := float64(t1*t12) - float64(t2*t11) + float64(t3*t10) + float64(t4*t9) - float64(t5*t8) + float64(t6*t7)
	if det == 0 {
		return Mat4{}
	}
	d := 1 / det
	return Mat4{
		float64((float64(n22*t12) - float64(n32*t11) + float64(n42*t10)) * d),
		float64((float64(n31*t11) - float64(n21*t12) - float64(n41*t10)) * d),
		float64((float64(n24*t6) - float64(n34*t5) + float64(n44*t4)) * d),
		float64((float64(n33*t5) - float64(n23*t6) - float64(n43*t4)) * d),
		float64((float64(n32*t9) - float64(n12*t12) - float64(n42*t8)) * d),
		float64((float64(n11*t12) - float64(n31*t9) + float64(n41*t8)) * d),
		float64((float64(n34*t3) - float64(n14*t6) - float64(n44*t2)) * d),
		float64((float64(n13*t6) - float64(n33*t3) + float64(n43*t2)) * d),
		float64((float64(n12*t11) - float64(n22*t9) + float64(n42*t7)) * d),
		float64((float64(n21*t9) - float64(n11*t11) - float64(n41*t7)) * d),
		float64((float64(n14*t5) - float64(n24*t3) + float64(n44*t1)) * d),
		float64((float64(n23*t3) - float64(n13*t5) - float64(n43*t1)) * d),
		float64((float64(n22*t8) - float64(n12*t10) - float64(n32*t7)) * d),
		float64((float64(n11*t10) - float64(n21*t8) + float64(n31*t7)) * d),
		float64((float64(n24*t2) - float64(n14*t4) - float64(n34*t1)) * d),
		float64((float64(n13*t4) - float64(n23*t2) + float64(n33*t1)) * d),
	}
}

// LookAt is Matrix4.lookAt (Matrix4.js:483-528): the rotation whose -Z looks from eye toward target, with the
// nudges for eye == target and for up parallel to the view. Only the upper 3x3 is three's; the rest is the identity.
func LookAt(eye, target, up Vec3) Mat4 {
	z := Vec3{eye.X - target.X, eye.Y - target.Y, eye.Z - target.Z}
	if z.LengthSq() == 0 {
		z.Z = 1
	}
	z = z.Normalize()
	x := up.Cross(z)
	if x.LengthSq() == 0 {
		if math.Abs(up.Z) == 1 {
			z.X += 0.0001
		} else {
			z.Z += 0.0001
		}
		z = z.Normalize()
		x = up.Cross(z)
	}
	x = x.Normalize()
	y := z.Cross(x)
	return Mat4{x.X, x.Y, x.Z, 0, y.X, y.Y, y.Z, 0, z.X, z.Y, z.Z, 0, 0, 0, 0, 1}
}
