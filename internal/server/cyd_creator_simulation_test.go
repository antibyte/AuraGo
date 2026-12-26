package server

import (
	"bytes"
	"compress/zlib"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/cydcreator"
)

func TestCYDSimulationCompressedPanel(t *testing.T) {
	var buf bytes.Buffer
	want := bytes.Repeat([]byte{0x1f, 0x7d}, 800*480)
	w := zlib.NewWriter(&buf)
	if _, err := w.Write(want); err != nil {
		t.Fatal(err)
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	packed := buf.Bytes()
	if got, err := unpackCYDFrame(packed, len(want)); err != nil || !bytes.Equal(got, want) {
		t.Fatalf("RGB565 frame: %d bytes, %v", len(got), err)
	}
	for _, bad := range []struct {
		data []byte
		size int
	}{
		{packed, 320 * 240 * 2},
		{packed, len(want) + 1},
		{packed[:len(packed)-1], len(want)},
		{append(packed, 0), len(want)},
		{nil, len(want)},
	} {
		if _, err := unpackCYDFrame(bad.data, bad.size); !errors.Is(err, errSimProtocol) {
			t.Fatalf("accepted invalid frame: %d bytes, %v", len(bad.data), err)
		}
	}
}

func TestCYDSimulationIsolation(t *testing.T) {
	b := &cydDockerBuilder{settings: cydBuilderSettings{MemoryMB: 512, CPUCores: 1}}
	spec := b.simulationSpec("sha256:example", true)
	host := spec["HostConfig"].(map[string]any)
	if spec["User"] != "1000:1000" || spec["WorkingDir"] != "/tmp" || host["NetworkMode"] != "none" || host["ReadonlyRootfs"] != true || host["AutoRemove"] != true || host["Mounts"] != nil || host["PortBindings"] != nil {
		t.Fatalf("spec: %+v", spec)
	}
	for _, dst := range []string{"localhost:80", "127.0.0.1:8080", "0.0.0.0:80", "169.254.169.254:80", "[::1]:8000", "10.0.0.3:2375", "224.0.0.1:9000", "https://example.com", "192.168.1.12:0"} {
		if cydTargetAllowed(dst) {
			t.Fatalf("allowed %s", dst)
		}
	}
	if !cydTargetAllowed("192.0.2.9:8080") {
		t.Fatal("denied a non-local unicast test service")
	}
	denied := cydSimRelay{target: "192.0.2.9:8080", enabled: func() bool { return false }}
	if !errors.Is(denied.handle(t.Context(), cydcreator.SimulatorEvent{Type: "connect"}), errCYDTarget) {
		t.Fatal("missing permission")
	}
}

func TestCYDSimulationRelayRevocation(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	a, b := net.Pipe()
	defer b.Close()
	events := make(chan cydcreator.SimulatorEvent, 3)
	r := cydSimRelay{target: "192.0.2.9:8080", enabled: func() bool { return true }, conn: a, done: make(chan struct{}), send: func(value any) error {
		e := value.(cydcreator.SimulatorEvent)
		e.Pixels = append([]byte(nil), e.Pixels...)
		events <- e
		return nil
	}}
	go r.responses(ctx, a)
	if _, err := b.Write([]byte("hello")); err != nil {
		t.Fatal(err)
	}
	select {
	case e := <-events:
		if string(e.Pixels) != "hello" {
			t.Fatal(e.Type)
		}
	case <-time.After(time.Second):
		t.Fatal("reply lost")
	}
	cancel()
	_ = b.SetReadDeadline(time.Now().Add(time.Second))
	if _, err := b.Read(make([]byte, 1)); !errors.Is(err, io.EOF) {
		t.Fatalf("connection survived revocation: %v", err)
	}
	r.close()
}

// Live smoke uses the same verified image, private exec channel and build
// bytes as production. The image is supplied explicitly to avoid any pull.
func TestCYDSimulationLive(t *testing.T) {
	dir := os.Getenv("CYD_SIM_IT_DIR")
	if dir == "" {
		t.Skip("set CYD_SIM_IT_DIR to the reference builds directory")
	}
	image := os.Getenv("CYD_SIM_IT_IMAGE")
	if image == "" {
		t.Fatal("missing CYD_SIM_IT_IMAGE")
	}
	b := liveCYDBuilder(t, image, 5*time.Minute)
	sim := cydSimulator{builder: b}
	profiles, err := cydcreator.Boards()
	if err != nil {
		t.Fatal(err)
	}
	for _, board := range profiles {
		if only := os.Getenv("CYD_SIM_IT_ONLY"); only != "" && !strings.Contains(","+only+",", ","+board.ID+",") {
			continue
		}
		t.Run(board.ID, func(t *testing.T) {
			data, err := os.ReadFile(filepath.Join(dir, board.ID, "merged.bin"))
			if err != nil {
				t.Fatal(err)
			}
			req := cydcreator.SimulationRequest{Board: board, Image: data}
			ctx, cancel := context.WithTimeout(t.Context(), 3*time.Minute)
			defer cancel()
			start := time.Now()
			boot, complete, identity := false, false, false
			var bootTime time.Duration
			var peak string
			if err = sim.Run(ctx, req, nil, func(e cydcreator.SimulatorEvent) error {
				if e.Type == "serial" && strings.Contains(e.Text, "[I] boot complete,") {
					boot = true
					bootTime = time.Since(start)
				}
				if e.Type == "serial" && strings.Contains(e.Text, ", build selftest-"+board.ID+", board "+board.ID) {
					identity = true
				}
				if e.Type == "complete" {
					complete = true
					peak = e.Text
				}
				return nil
			}); err != nil || !boot || !complete || !identity {
				t.Fatalf("identity=%v boot=%v complete=%v: %v", identity, boot, complete, err)
			}
			t.Logf("build=selftest-%s sha256=%x esp32sim=%s boot=%v %s", board.ID, sha256.Sum256(data), cydcreator.SimRevision, bootTime, peak)
			req.Interactive = true
			testCYDPanel(t, &sim, req)
		})
	}
}

// Verify the reference app's cyan slider and the right edge of its Details
// button. Releasing a tap must replace both with the narrower Back button.
func testCYDPanel(t *testing.T, sim *cydSimulator, req cydcreator.SimulationRequest) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 70*time.Second)
	defer cancel()
	done := errors.New("details displayed")
	in := make(chan cydcreator.SimulatorInput, 2)
	var first, booted, pressed time.Time
	frames := 0
	err := sim.Run(ctx, req, in, func(e cydcreator.SimulatorEvent) error {
		if e.Type == "serial" && strings.Contains(e.Text, "[I] boot complete,") {
			booted = time.Now()
		}
		if e.Type != "frame" {
			return nil
		}
		if e.Width != req.Board.Display.Width || e.Height != req.Board.Display.Height {
			return nil
		}
		frames++
		if first.IsZero() {
			first = time.Now()
		}
		if booted.IsZero() || time.Since(booted) < time.Second {
			return nil
		}
		cyan := func(x, y int) bool {
			pixel := binary.LittleEndian.Uint16(e.Pixels[(y*e.Width+x)*2:])
			return pixel>>11 < 14 && pixel>>5&63 > 33 && pixel&31 > 16
		}
		if pressed.IsZero() {
			if cyan(50, 115) && cyan(299, 182) {
				pressed = time.Now()
				in <- cydcreator.SimulatorInput{X: 155, Y: 182, Down: true}
				time.AfterFunc(500*time.Millisecond, func() { in <- cydcreator.SimulatorInput{X: 155, Y: 182} })
			}
		} else if !cyan(50, 115) && !cyan(299, 182) && cyan(155, 182) && cyan(20, 182) {
			t.Logf("%dx%d frames=%d delivered=%.1f fps touch(155,182) to Details=%v frame=%x", e.Width, e.Height, frames, float64(frames)/time.Since(first).Seconds(), time.Since(pressed), sha256.Sum256(e.Pixels))
			return done
		}
		return nil
	})
	if !errors.Is(err, done) {
		t.Fatalf("panel frames=%d booted=%v pressed=%v: %v", frames, !booted.IsZero(), !pressed.IsZero(), err)
	}
}
