package cydcreator

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"
)

type testSimulator func(SimulationRequest, func(SimulatorEvent) error) error

func (f testSimulator) Run(ctx context.Context, r SimulationRequest, in <-chan SimulatorInput, emit func(SimulatorEvent) error) error {
	if !r.Interactive && (in != nil || r.Target != "" || r.Setup) {
		return errors.New("non-isolated automatic test")
	}
	return f(r, emit)
}

const simStartLine = "[     0.004][I] CYD Creator template 1.0, build "
const simReadyLine = "\n[     2.488][I] boot complete, free heap 185868, largest block 110580"
const simPanicLine = "\nGuru Meditation Error: Core 1 panic'ed\nBacktrace: 0x40123456:0x3ffb0123"

func TestSimulationQueueAndRetest(t *testing.T) {
	for _, tc := range []struct {
		name, line, status string
		complete           bool
		passes             int
	}{
		{"clean", simReadyLine, SimPassed, true, 1},
		{"truncated", simReadyLine, SimUnclear, false, 1},
		{"reset", simReadyLine + "\n" + simStartLine, SimUnclear, true, 1},
		{"setup", "\n[I] wifi: portal", SimSetup, true, 1},
		{"crash", simPanicLine, SimCrash, true, 2},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var count atomic.Int32
			env := newTestService(t, testServiceOptions{simulator: testSimulator(func(req SimulationRequest, emit func(SimulatorEvent) error) error {
				if string(req.Image) != "merged-"+req.BuildID {
					return errors.New("image")
				}
				if int(count.Add(1)) > tc.passes {
					return context.DeadlineExceeded
				}
				_ = emit(SimulatorEvent{Type: "serial", Text: simStartLine + req.BuildID + ", board " + req.Board.ID + ", project test" + tc.line})
				if tc.complete {
					return emit(SimulatorEvent{Type: "complete"})
				}
				return nil
			})})
			env.builder.frames = []Frame{{File: "src/app/app_main.cpp", Line: 15}}
			ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
			defer cancel()
			p := env.createProject(t, "Sim")
			b, err := env.svc.StartBuild(ctx, p.ID, BuildOptions{})
			if err != nil {
				t.Fatal(err)
			}
			b, err = env.svc.waitForSimulation(ctx, waitBuild(t, env.svc, b.ID))
			if err != nil || b.Status != BuildSucceeded || b.Simulation == nil || b.Simulation.Status != tc.status || int(count.Load()) != tc.passes {
				t.Fatalf("%v: %+v calls %d", err, b.Simulation, count.Load())
			}
			b, err = env.svc.Retest(ctx, b.ID)
			if err != nil || !b.otaBlocked() {
				t.Fatalf("queued: %v", err)
			}
			b, err = env.svc.waitForSimulation(ctx, b)
			if err != nil || b.Simulation.Status != SimUnclear || b.otaBlocked() != (tc.status == SimCrash) || b.Simulation.Attempt != 2 {
				t.Fatalf("sticky verdict: %v %+v", err, b.Simulation)
			}
		})
	}
}

func TestAgentSimulationRepair(t *testing.T) {
	for _, outcome := range []string{"repair", "review", "changed", "unavailable", "unresolved"} {
		t.Run(outcome, func(t *testing.T) {
			var calls atomic.Int32
			env, runner, p := newJobEnv(t, testServiceOptions{simulator: testSimulator(func(req SimulationRequest, emit func(SimulatorEvent) error) error {
				n := calls.Add(1)
				if outcome == "unavailable" {
					return ErrSimulationUnsupported
				}
				if outcome == "review" || outcome == "changed" || outcome == "unresolved" && n > 2 {
					return context.DeadlineExceeded
				}
				line := simPanicLine
				if n > 2 {
					line = simReadyLine
				}
				_ = emit(SimulatorEvent{Type: "serial", Text: simStartLine + req.BuildID + ", board " + req.Board.ID + ", project test" + line})
				return emit(SimulatorEvent{Type: "complete"})
			})})
			env.builder.frames = []Frame{{File: "src/app/app_main.cpp", Line: 15}}
			scriptSuccess(t, env, runner)
			runner.on(PhaseRepairing, func(ctx context.Context, in JobRun) error {
				if len(in.Diagnostics) != 1 || in.Diagnostics[0].Line != 15 {
					return errors.New("missing app frame")
				}
				_, err := env.svc.WriteJobFile(ctx, in.Job.ID, "src/app/app_main.cpp", "#include \"ui.h\"\nvoid app_setup() {}\nvoid app_loop() {}\n// repaired\n")
				return err
			})
			j, err := env.svc.StartJob(t.Context(), p.ID, StartJobInput{Mode: JobModeChange, Prompt: "Fix the clock"})
			if err != nil {
				t.Fatal(err)
			}
			done := waitJob(t, env, j.ID, JobAwaitingConfirmation, JobSucceeded, JobFailed)
			if outcome == "review" || outcome == "changed" {
				if done.Status != JobAwaitingConfirmation || done.Phase != PhaseBuilding || done.ErrorReason != "" {
					t.Fatalf("review: %+v", done)
				}
				if outcome == "changed" {
					file := filepath.Join(env.svc.stagingPath(j.ID), "src/app/app_main.cpp")
					if err = os.WriteFile(file, []byte("// different application"), 0600); err != nil {
						t.Fatal(err)
					}
				}
				if _, err = env.svc.ConfirmJob(t.Context(), j.ID, ""); err != nil {
					t.Fatal(err)
				}
				done = waitJob(t, env, j.ID, JobSucceeded, JobFailed)
				if outcome == "changed" {
					if done.Status != JobFailed {
						t.Fatal("published changed draft")
					}
					return
				}
			}
			if outcome == "unresolved" {
				if done.Status != JobFailed || done.RepairAttempt != 1 {
					t.Fatalf("failure: %+v", done)
				}
				return
			}
			if done.Status != JobSucceeded || (done.RepairAttempt == 1) != (outcome == "repair") {
				t.Fatalf("unexpected job: %+v", done)
			}
		})
	}
}

func TestSimulationRejectsChangedArtifacts(t *testing.T) {
	env := newTestService(t)
	ctx := t.Context()
	p := env.createProject(t, "Verify")
	b, err := env.svc.StartBuild(ctx, p.ID, BuildOptions{})
	if err != nil {
		t.Fatal(err)
	}
	b = waitBuild(t, env.svc, b.ID)
	if _, err = env.svc.SimulationRequest(ctx, b.ID, true, true); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{ArtifactMergedBin, ArtifactFirmwareELF} {
		if err = os.WriteFile(filepath.Join(env.svc.artifactsDir, b.ID, name), []byte("replaced"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = env.svc.SimulationRequest(ctx, b.ID, true, true); err == nil {
		t.Fatal("loaded changed image")
	}
	if _, err = env.svc.decodeBacktrace(ctx, b.ID, []string{"0x40012345"}, true); err == nil {
		t.Fatal("accepted changed ELF")
	}
}

func TestSimulationMigrationPreservesV2(t *testing.T) {
	saved := storeMigrations
	t.Cleanup(func() { storeMigrations = saved })
	storeMigrations = saved[:2]
	db, path := openTestStore(t)
	storeMigrations = saved
	if _, err := db.Exec("INSERT INTO cc_builds(id,project_id,origin,status,board,project_version,created_at) VALUES('legacy','p','user','succeeded','cyd',1,'')"); err != nil {
		t.Fatal(err)
	}
	_ = db.Close()
	again, err := openStore(path)
	if err != nil {
		t.Fatal(err)
	}
	defer again.Close()
	var result string
	if err = again.QueryRow("SELECT simulation FROM cc_builds WHERE id='legacy'").Scan(&result); err != nil || result != "null" {
		t.Fatalf("legacy result: %v %q", err, result)
	}
	if _, err = os.Stat(path + ".v2.bak"); err != nil {
		t.Fatal(err)
	}
}

func TestSimulationProtectsOTAGrantsAndUSB(t *testing.T) {
	env, _ := newDeviceEnv(t)
	ctx := t.Context()
	p := env.createDeviceProject(t, "Simulation gates")
	first := succeededBuild(t, env, p.ID)
	minted, token := mintTestDevice(t, env, p.ID, first.ID)
	beat := func() bool {
		t.Helper()
		resp, err := env.svc.DeviceHeartbeat(ctx, deviceReq(token), heartbeatFor(minted.Device, first.ID))
		if err != nil {
			t.Fatal(err)
		}
		return resp.Update != nil
	}
	if beat() {
		t.Fatal("unexpected offer")
	}
	second := succeededBuild(t, env, p.ID)
	mark := func(status string, confirmed bool) {
		t.Helper()
		r := newSimulationResult(second)
		r.Status = status
		r.Confirmed = confirmed
		if _, err := env.svc.db.Exec("UPDATE cc_builds SET simulation=? WHERE id=?", mustJSON(r), second.ID); err != nil {
			t.Fatal(err)
		}
	}
	update := DeviceUpdate{TargetBuildID: &second.ID}
	mark(SimPassed, false)
	if _, err := env.svc.UpdateDevice(ctx, minted.Device.ID, update); err != nil || !beat() {
		t.Fatalf("passing target: %v", err)
	}
	for _, status := range []string{SimRunning, SimCrash, SimUnclear} {
		mark(status, status != SimRunning)
		if _, err := env.svc.UpdateDevice(ctx, minted.Device.ID, update); ErrorCode(err) != CodeBadRequest {
			t.Fatalf("%s allowed as target: %v", status, err)
		}
		if beat() {
			t.Fatalf("%s still offered", status)
		}
		if f, _, err := env.svc.DeviceFirmware(ctx, deviceReq(token), second.ID); err == nil {
			f.Close()
			t.Fatalf("%s still served", status)
		}
		in := MintDeviceInput{BuildID: second.ID, Endpoint: testDeviceEndpoint, ConfirmedCrashBuild: first.ID}
		if _, err := env.svc.MintDevice(ctx, p.ID, in); ErrorCode(err) != CodeBadRequest {
			t.Fatalf("%s USB accepted with wrong confirmation: %v", status, err)
		}
		in.ConfirmedCrashBuild = second.ID
		if _, err := env.svc.MintDevice(ctx, p.ID, in); (err == nil) != (status != SimRunning) {
			t.Fatalf("%s USB: %v", status, err)
		}
	}
	mark(SimUnsupported, false)
	if _, err := env.svc.UpdateDevice(ctx, minted.Device.ID, update); err != nil || !beat() {
		t.Fatalf("unsupported target: %v", err)
	}
}
