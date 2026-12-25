package server

import (
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/cydcreator"
)

// Exercise LVGL, the controller model, the Docker stream and the browser's
// pixel/input contract together. Reuse local test firmware for repeated runs.
func TestCYDSimulationDisplayLive(t *testing.T) {
	if os.Getenv("CYD_SIM_DISPLAY_IT") != "1" {
		t.Skip("set CYD_SIM_DISPLAY_IT=1 to run the display matrix")
	}
	image := os.Getenv("CYD_SIM_IT_IMAGE")
	if image == "" {
		t.Fatal("missing CYD_SIM_IT_IMAGE")
	}
	b := liveCYDBuilder(t, image, 5*time.Minute)
	dir := os.Getenv("CYD_SIM_DISPLAY_DIR")
	boards, err := cydcreator.Boards()
	if err != nil {
		t.Fatal(err)
	}
	for i, board := range boards {
		for rot, orientation := range []string{"landscape", "portrait", "landscape_flipped", "portrait_flipped"} {
			if board.Display.Driver == "NV3041A" && rot%2 != 0 {
				continue
			}
			t.Run(board.ID+"/"+orientation, func(t *testing.T) {
				var fw []byte
				if dir == "" {
					fw = buildCYDDisplayTest(t, b, board, orientation, 4*i+rot)
				} else {
					t.Parallel()
					data, err := os.ReadFile(filepath.Join(dir, fmt.Sprintf("%s-%d.bin", board.ID, rot)))
					if err != nil {
						t.Fatal(err)
					}
					fw = data
				}
				w, h := board.ScreenSize(orientation)
				req := cydcreator.SimulationRequest{Board: board, Image: fw, Interactive: true}
				testCYDDisplayTargets(t, &cydSimulator{builder: b}, req, w, h)
			})
		}
	}
}

func buildCYDDisplayTest(t *testing.T, b *cydDockerBuilder, board cydcreator.Board, orientation string, id int) []byte {
	t.Helper()
	app, err := os.ReadFile("testdata/cyd_display.cpp")
	if err != nil {
		t.Fatal(err)
	}
	p, err := cydcreator.NewProject("Display", board.ID, "clear", "en", "", &cydcreator.SeqIDs{})
	if err != nil {
		t.Fatal(err)
	}
	p.Orientation = orientation
	p.Screens[0].Widgets = nil
	gen, err := cydcreator.Generate(cydcreator.GenerateInput{
		Project: p, ProjectID: "ccp_display", AppFiles: map[string][]byte{"src/app/app_main.cpp": app},
	})
	if err != nil {
		t.Fatalf("generate: %v, %v", err, gen.Issues)
	}
	out, err := b.Build(t.Context(), cydcreator.BuildRequest{
		BuildID: fmt.Sprintf("ccb_display%04d", id), Env: board.PIOEnv(), CacheKey: "ccp_display-" + board.ID,
		Tree: gen.Files, Timeout: 15 * time.Minute,
	}, func(line string) { t.Log(line) })
	fw := out.Files[cydcreator.ArtifactMergedBin]
	if err != nil || out.ExitCode != 0 || len(fw) == 0 {
		t.Fatalf("build: exit %d, %v", out.ExitCode, err)
	}
	return fw
}

func testCYDDisplayTargets(t *testing.T, sim *cydSimulator, req cydcreator.SimulationRequest, w, h int) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 90*time.Second)
	defer cancel()
	points := [5][2]int{{17, 17}, {w - 18, 17}, {17, h - 18}, {w - 18, h - 18}, {w / 2, h / 2}}
	want := [5]uint16{0xf800, 0x07e0, 0x001f, 0xffe0, 0xf81f}
	var got [5]uint16
	done := errors.New("all targets released")
	in := make(chan cydcreator.SimulatorInput, 1)
	boot, started, down := false, false, false
	next := 0
	send := func(press bool) {
		down = press
		in <- cydcreator.SimulatorInput{X: points[next][0], Y: points[next][1], Down: down}
	}
	err := sim.Run(ctx, req, in, func(e cydcreator.SimulatorEvent) error {
		switch e.Type {
		case "frame":
			if e.Width != w || e.Height != h {
				return fmt.Errorf("got %dx%d, want %dx%d", e.Width, e.Height, w, h)
			}
			if !boot || started {
				return nil
			}
			// A partial LVGL flush may still contain rows from the splash.
			for i, pt := range points {
				got[i] = binary.LittleEndian.Uint16(e.Pixels[2*(pt[1]*w+pt[0]):])
			}
			if got == want {
				started = true
				send(true)
			}
		case "serial":
			if strings.Contains(e.Text, "][I] boot complete,") {
				boot = true
			}
			_, event, ok := strings.Cut(e.Text, "][I] target ")
			if !ok {
				return nil
			}
			var action string
			var x, y int
			_, err := fmt.Sscan(event, &action, &x, &y)
			dx, dy := x-points[next][0], y-points[next][1]
			// Resistive calibration and integer scaling can round a sample.
			if !started || err != nil || (down && action != "down") || (!down && action != "up") || dx < -2 || dx > 2 || dy < -2 || dy > 2 {
				return fmt.Errorf("expected down=%v at %v, got %q", down, points[next], event)
			}
			if down {
				send(false)
			} else {
				next++
				if next == len(points) {
					return done
				}
				send(true)
			}
		}
		return nil
	})
	if !errors.Is(err, done) {
		t.Fatalf("%dx%d boot=%v RGB565=%04x released=%d: %v", w, h, boot, got, next, err)
	}
	t.Logf("%dx%d RGB565=%04x verified %d presses and releases", w, h, got, next)
}
