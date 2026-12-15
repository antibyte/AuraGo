package server

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/localasr"
	"aurago/internal/svggen"
	"aurago/internal/tools"
)

// The opt-in fixture re-execs the server test binary, just as cmd/aurago does.
func init() {
	if len(os.Args) > 1 && os.Args[1] == localasr.WorkerFlag {
		os.Exit(localasr.RunWorker(os.Args[2:], os.Stdin, os.Stdout, os.Stderr))
	}
}

// Exercise real downloads, atomic activation, native workers and cleanup only
// in a fresh temporary data root. No live settings or running services.
func TestLocalASRLiveAdmin(t *testing.T) {
	if os.Getenv("AURAGO_NANO_ADMIN_SMOKE") != "1" {
		t.Skip("requires explicit download and GPU opt-in")
	}
	dir := t.TempDir()
	path := filepath.Join(dir, "config.yaml")
	content := "directories:\n  data_dir: " + filepath.ToSlash(dir) + "\nwhisper:\n  mode: multimodal\n"
	if err := os.WriteFile(path, []byte(content), 0600); err != nil {
		t.Fatal(err)
	}
	cfg, err := config.Load(path)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConfigPath = path
	m := localasr.New(dir)
	defer m.Close()
	localasr.SetDefault(m)
	s := &Server{Cfg: cfg, LocalASR: m, Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	m.Configure(cfg.LocalASR)
	action := func(op string) {
		t.Helper()
		body, _ := json.Marshal(map[string]any{"settings": config.DefaultLocalASR(), "confirm": true})
		r := httptest.NewRequest("POST", "http://localhost/api/local-asr/"+op, bytes.NewReader(body))
		r.Header.Set("Origin", "http://localhost")
		w := httptest.NewRecorder()
		handleLocalASR(s, op)(w, r)
		if w.Code != 202 {
			t.Fatal(op, w.Code, w.Body.String())
		}
		for {
			state := m.Status(s.ConfigSnapshot().LocalASR)
			if state.Operation == "" {
				if state.Error != "" {
					t.Fatalf("%s: %s (%s %d%%)", op, state.Error, state.Download.Asset, int(state.Download.Percent))
				}
				t.Log(op, state.Device, state.LoadMS, state.TestMS)
				return
			}
			time.Sleep(100 * time.Millisecond)
		}
	}
	action("install")
	live := s.ConfigSnapshot()
	if live.Whisper.Mode != config.NanoMode || !live.LocalASR.Enabled || !m.Status(live.LocalASR).Loaded {
		t.Fatal("activation failed")
	}
	action("test")
	state := m.Status(live.LocalASR)
	if state.Device.Backend != "vulkan" {
		t.Fatal("expected a verified Vulkan GPU")
	}
	device := svggen.Device{Name: state.Device.Name, Backend: "vulkan", TotalMiB: 12000, FreeMiB: 4100}
	calls := 0
	release, err := s.admitSVGVRAM(t.Context(), func(ctx context.Context) (svggen.Device, error) {
		calls++
		if m.Status(live.LocalASR).Loaded {
			return device, svggen.ErrVRAMBusy
		}
		device.FreeMiB = 4900
		return device, nil
	}, func(phase string, d svggen.Device) { t.Log(phase) })
	defer release()
	if err != nil || calls != 2 || !m.Status(live.LocalASR).Parked {
		t.Fatal("pressure", err, calls)
	}
	pcm, err := os.ReadFile("../localasr/probe.pcm")
	if err != nil {
		t.Fatal(err)
	}
	// FFmpeg auto-detects this in-memory RIFF fixture, with an extra JUNK chunk.
	wav := append([]byte("RIFF\xff\xff\xff\xffWAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x80\x3e\x00\x00\x00\x7d\x00\x00\x02\x00\x10\x00JUNK\x00\x00\x00\x00data\xff\xff\xff\xff"), pcm...)
	text, cost, err := tools.TranscribeAudio(t.Context(), "probe.wav", wav, live)
	if err != nil || cost != 0 || !strings.Contains(text, "fox") || !strings.Contains(text, "<external_data>") || m.Status(live.LocalASR).Device.Backend != "cpu" {
		t.Fatal("CPU", err, text)
	}
	release()
	until := time.Now().Add(60 * time.Second)
	for {
		state = m.Status(live.LocalASR)
		if state.Loaded && state.Device.Backend == "vulkan" {
			break
		}
		if time.Now().After(until) {
			t.Fatalf("rewarm: %+v", state)
		}
		time.Sleep(100 * time.Millisecond)
	}
	action("disable")
	if s.ConfigSnapshot().LocalASR.Enabled || m.Status(live.LocalASR).Loaded {
		t.Fatal("disable failed")
	}
	action("remove")
	if _, err := os.Stat(filepath.Join(dir, "local_asr")); !os.IsNotExist(err) {
		t.Fatal("uninstall failed")
	}
}
