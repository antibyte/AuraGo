package interp

import "testing"

func TestPhysicsWorlds(t *testing.T) {
	src := `Dim base As Integer = Floor2D(100, 200, 300)
Dim orb As Integer = Ball2D(40, 50, 20)
Dim link As Integer = Hinge2D(base, orb, 60, 100)
JointMotor2D link, 90
SetVelocity2D orb, 12, 4
PhysicsStep2D
DrawPhysics2D
Print BodyX2D(orb) & " " & VelocityY2D(orb)
Dim platform As Integer = Floor3D(0)
Dim ball As Integer = Ball3D(1, 2, 3, 0.4)
Dim tether As Integer = Rope3D(platform, ball, 4)
BodyCCD3D ball, True
BodySensor3D ball, False
ApplyForce3D ball, 0, 4, 0
PhysicsStep
Print EntityY(ball)
ClearWorld
Try
    FreeJoint3D tether
Catch e As RuntimeError
    Print e.Number
End Try
RemoveBody2D orb
Try
    JointMotor2D link, 10
Catch e As RuntimeError
    Print e.Number
End Try
ClearPhysics2D
Try
    Print CollisionA2D(0)
Catch e As RuntimeError
    Print e.Number
End Try
`
	for i, r := range mediaRuns(t, src, Options{}) {
		if r.Stop != StopDone || r.Stdout != "40 4\n 2\n 5\n 5\n 9\n" || r.Log.Counts["wb_phys2.step"] != 1 || r.Log.Counts["wb_phys.rope"] != 1 {
			t.Errorf("run %d: stop %s stdout %q error %+v internal %q", i, r.Stop, r.Stdout, r.Error, r.Internal)
		}
	}
}
