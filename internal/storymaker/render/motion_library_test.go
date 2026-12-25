package render

import (
	"bytes"
	"context"
	"math"
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/storymaker"
)

func TestMotionLibrarySoundFilesAndWindows(t *testing.T) {
	ui := os.DirFS(uiDirForTests)
	cat, err := storymaker.LoadCatalog(ui, "img/storymaker/catalog.json")
	if err != nil {
		t.Fatal(err)
	}
	effects, loops := 0, 0
	for _, entry := range cat.Entries() {
		if entry.Kind != "sfx" || len(entry.Takes) != 1 {
			continue
		}
		take := entry.Takes[0]
		data, err := os.ReadFile(filepath.Join(uiDirForTests, "img/storymaker", take.File))
		if err != nil {
			t.Fatal(err)
		}
		pcm, err := parseSFXWAV(data)
		if err != nil || math.Abs(float64(len(pcm))/96-take.DurMS) > 0.51 {
			t.Fatalf("%s: %v, %d samples for %.2f ms", entry.ID, err, len(pcm), take.DurMS)
		}
		peak := 0
		for _, v := range pcm {
			peak = max(peak, int(v), -int(v))
		}
		if peak == 0 || peak >= 32767 {
			t.Errorf("%s: peak %d", entry.ID, peak)
		}
		if entry.Loop {
			loops++
		} else {
			effects++
		}
	}
	if effects != 80 || loops != 20 {
		t.Fatalf("got %d effects and %d loops", effects, loops)
	}
	for _, tc := range []struct {
		ref        string
		start, end int64
		valid      bool
	}{
		{"sfx.rain-light", 1000, 3000, true}, {"sfx.rain-light", 1200, 1600, true},
		{"sfx.rain-light", 999, 2500, false}, {"sfx.rain-light", 1000, 3001, false},
		{"sfx.rain-light", 1000, 0, false}, {"sfx.rain-light", 1000, 1000, false},
		{"sfx.thunder", 1000, 2000, false}, {"sfx.thunder", 1000, 0, true},
	} {
		rep := compileReport{FPS: 30, Scenes: []reportScene{{ID: "sky", StartFrame: 30, EndFrame: 90}},
			AudioEvents: []reportAudioEvent{{Kind: "sfx", SceneID: "sky", Ref: tc.ref, StartMS: tc.start, EndMS: tc.end}}}
		if msg := checkLoopWindows(rep, cat); (msg == "") != tc.valid {
			t.Errorf("%+v: %s", tc, msg)
		}
	}
}

func TestMotionLibraryLoopAcrossBlocks(t *testing.T) {
	m := newClipMixer([]MixClip{{Loop: true, PCM: []int16{100, 200, 300, 400, 500, 600}, Start: 1, Len: 8}})
	block := make([]float64, 10)
	for n := int64(0); n < 10; n += 5 {
		if err := m.fill(n, 5, block); err != nil {
			t.Fatal(err)
		}
		for i, sample := range block {
			frame := n + int64(i/2)
			want := int64(0)
			if frame >= 1 && frame < 9 {
				want = 100 * (1 + 2*((frame-1)%3) + int64(i%2))
			}
			if sample*mixFullScale != float64(want) {
				t.Fatalf("frame %d channel %d: %f want %d", frame, i%2, sample*mixFullScale, want)
			}
		}
	}
}

func TestMotionLibraryExportBrowser(t *testing.T) {
	fx := newRealFixture(t, browserSmoke(t))
	fx.settings.TimeoutSeconds = 360
	fx.settings.Transport = TransportPNG
	fx.rebuild(t)
	// The five-second take must wrap once, then stop before the silent scene.
	const film = `{
        "schema":"storymaker/1","format":{"aspect":"16:9","fps":30},"title":"Orbit",
        "style":{"captions":false},"cast":[],
        "scenes":[
          {"id":"launch","environment":"env.board","variant":"night","duration":6,"silent":true,
           "props":[{"id":"ship","item":"prop.rocket","at":{"x":35,"y":81},"scale":1.8}],
           "beats":[
             {"do":"sfx","sound":"sfx.space-hum"},
             {"do":"show","item":"prop.planet","id":"planet","at":{"x":68,"y":55},"scale":1.7,"entry":"pop"},
             {"do":"sfx","sound":"sfx.electric-spark","with":"prev"},
             {"do":"move","target":"ship","to":{"x":35,"y":52},"duration":4.3}
           ]},
          {"id":"end","environment":"env.board","duration":1,"silent":true,"transition":"cut",
           "props":[{"id":"world","item":"prop.planet","at":"center","scale":1.5}]}
        ]
    }`
	if _, err := fx.projects.SaveStory(context.Background(), fx.projectID, []byte(film), ""); err != nil {
		t.Fatal(err)
	}
	job := fx.renderWith(t, RenderOptions{Stems: true, Quality: "standard"})
	if job.Status != StatusSucceeded || job.Output == nil || job.Output.Stems == nil {
		t.Fatalf("export: %+v", job)
	}
	wav, ok := fx.pub.get(job.Output.Stems.SFX)
	const stride = 48000 * 4
	if !ok || len(wav) < wavHeaderBytes+7*stride {
		t.Fatalf("incomplete SFX stem: %d bytes", len(wav))
	}
	pcm := wav[wavHeaderBytes:]
	tail := pcm[5*stride+stride/4 : 6*stride-stride/4]
	if bytes.Equal(tail, make([]byte, len(tail))) {
		t.Fatal("missing ambience after first pass")
	}
	rest := pcm[6*stride+stride/8:]
	if !bytes.Equal(rest, make([]byte, len(rest))) {
		t.Fatal("ambience still playing in the next scene")
	}
	if dir := os.Getenv("AURAGO_STORYMAKER_REVIEW_DIR"); dir != "" {
		mp4, ok := fx.pub.get(job.Output.Path)
		if !ok {
			t.Fatal("missing video")
		}
		if err := os.MkdirAll(dir, 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "motion-library.mp4"), mp4, 0644); err != nil {
			t.Fatal(err)
		}
	}
}
