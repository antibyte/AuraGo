package localasr

import (
	"context"
	"io"
	"os"
	"path/filepath"
	"testing"
	"time"

	"aurago/internal/config"
)

func TestMain(m *testing.M) {
	if len(os.Args) > 1 && os.Args[1] == WorkerFlag {
		os.Exit(RunWorker(os.Args[2:], os.Stdin, os.Stdout, os.Stderr))
	}
	os.Exit(m.Run())
}

func TestInstalledNano(t *testing.T) {
	source := os.Getenv("AURAGO_NANO_TEST_DIR")
	if source == "" {
		t.Skip("set AURAGO_NANO_TEST_DIR to the offline release archives and nano.gguf")
	}
	base := t.TempDir()
	root := filepath.Join(base, "local_asr")
	if err := os.Mkdir(root, 0700); err != nil {
		t.Fatal(err)
	}
	copyPinned := func(name, dest string) {
		f, err := os.Open(filepath.Join(source, name))
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		o, err := os.Create(dest)
		if err != nil {
			t.Fatal(err)
		}
		_, err = io.Copy(o, f)
		o.Close()
		if err != nil {
			t.Fatal(err)
		}
	}
	c := config.DefaultLocalASR()
	copyPinned("nano.gguf", modelPath(root))
	for _, b := range backends(c) {
		name := packages[runtimeKey(b)].Name
		copyPinned(name, filepath.Join(root, name))
	}
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Minute)
	defer cancel()
	if err := install(ctx, root, c, nil); err != nil {
		t.Fatal(err)
	}
	for _, b := range backends(c) {
		ds := []Device{{Backend: b}}
		if b == "vulkan" {
			ds = enumerate(ctx, root, c)
			if len(ds) == 0 {
				t.Error("Vulkan enumeration failed")
			}
		}
		for _, d := range ds {
			t.Run(d.Backend+d.ID, func(t *testing.T) {
				start := time.Now()
				p, err := startProcess(ctx, root, c, d)
				if err != nil {
					t.Fatal(err)
				}
				defer p.stop()
				t.Log(d, "cold including self-test", time.Since(start))
				start = time.Now()
				got, err := p.exchange(ctx, sample, "auto")
				if err != nil || got == "" {
					t.Fatal(err)
				}
				t.Log("warm", time.Since(start), got)
			})
		}
	}

	if _, ok := packages[runtimeKey("vulkan")]; ok {
		t.Run("park_cpu_rewarm", func(t *testing.T) {
			m := New(base)
			defer m.Close()
			c.Enabled = true
			if err := m.Begin("install", c, func() error { m.Configure(c); return nil }); err != nil {
				t.Fatal(err)
			}
			waitFor := func(backend string) {
				t.Helper()
				for {
					s := m.Status(c)
					if s.Operation == "" && s.Error != "" {
						t.Fatal(s.Error)
					}
					if s.Operation == "" && !s.Busy && s.Loaded && s.Device.Backend == backend {
						t.Log("active", s.Device, s.LoadMS, s.TestMS)
						return
					}
					select {
					case <-ctx.Done():
						t.Fatal(ctx.Err())
					case <-time.After(100 * time.Millisecond):
					}
				}
			}
			waitFor("vulkan")
			d := m.Status(c).Device
			release := m.HoldGPUStarts()
			defer release()
			if parked, busy, err := m.ParkIdleGPU(ctx, func(name string) bool { return name == d.Name }); !parked || busy || err != nil {
				t.Fatalf("park %t %t %v", parked, busy, err)
			}
			if !m.Status(c).Parked || m.Status(c).Loaded {
				t.Fatal("GPU session not released")
			}
			got, err := m.Transcribe(ctx, c, "", probeWAV())
			if err != nil || got == "" || m.Status(c).Device.Backend != "cpu" {
				t.Fatalf("temporary CPU %q %v", got, err)
			}
			t.Log("temporary CPU", got)
			release()
			waitFor("vulkan")
		})
	}
}
