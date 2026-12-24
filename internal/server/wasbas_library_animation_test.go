package server

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image/png"
	"slices"
	"strings"
	"testing"
)

func TestWasBasLibraryAnimations(t *testing.T) {
	s := wasbasGeneratorServer(t, nil)
	l := wasbasWithLibrary(t, s)
	idx, err := l.catalog()
	if err != nil {
		t.Fatal(err)
	}
	first := func(kind, q string) *wasbasAsset {
		t.Helper()
		list, n := idx.find(wasbasAssetQuery{kind, q}, 0, 1)
		if n == 0 {
			t.Fatal("missing", q)
		}
		return list[0]
	}

	sheet := first("sheet", "ranger_idle")
	ranger := first("2d", "ranger_idle")
	if ranger.Frames != 4 || ranger.FPS != 4 || !ranger.Loop || ranger.Origin == nil || ranger.Origin.Y != 0.9375 ||
		ranger.rects[1].Index != 1 || ranger.rects[3].Index != 1 || !strings.HasSuffix(ranger.Path, "-clip.png") {
		t.Fatal("ranger must use clip order, anchor and a fresh path")
	}
	if sheet.Columns != 10 || sheet.Frames != 120 || len(sheet.Clips) == 0 ||
		!slices.Equal(sheet.Clips[0].Frames, []int{0, 1, 2, 1}) {
		t.Fatal("missing original sheet or timing")
	}
	if hit := first("2d", "animals-boar-hit-up-right"); hit.Loop || hit.FPS != 13 {
		t.Fatal("one-shot metadata")
	}
	var sheets, models, shared int
	for _, a := range idx.items {
		switch a.Kind {
		case "sheet":
			sheets++
			data, _, err := a.read(s.GameMaker, false)
			if err != nil {
				t.Fatal(a.Name, err)
			}
			conf, err := png.DecodeConfig(bytes.NewReader(data))
			if err != nil || conf.Width/a.Width != a.Columns || conf.Height/a.Height*a.Columns != a.Frames {
				t.Fatal(a.Name, "bad grid")
			}
			for _, c := range a.Clips {
				if c.FPS <= 0 || len(c.Frames) == 0 || slices.Min(c.Frames) < 0 || slices.Max(c.Frames) >= a.Frames {
					t.Fatal(c.Name, "bad frames")
				}
			}
		case "3d":
			if len(a.Clips) == 0 {
				continue
			}
			models++
			data, _, err := a.read(s.GameMaker, false)
			if err != nil {
				t.Fatal(a.Name, err)
			}
			dst, _, payload, err := wasbasGLBParts(data)
			if err != nil || len(dst.Animations) != len(a.Clips) {
				t.Fatal(a.Name, "incomplete model", err)
			}
			for _, clip := range a.Clips {
				if !slices.ContainsFunc(dst.Animations, func(c wasbasGLBAnimation) bool { return c.Name == clip.Name }) {
					t.Fatal(a.Name, "missing", clip.Name)
				}
			}
			if a.animationLibrary == "" {
				continue
			}
			shared++
			srcData, err := s.GameMaker.AssetPackFile(a.packID, a.animationLibrary)
			if err != nil {
				t.Fatal(err)
			}
			src, _, _, err := wasbasGLBParts(srcData)
			if err != nil {
				t.Fatal(err)
			}
			for i, anim := range dst.Animations {
				for j, ch := range anim.Channels {
					if dst.Nodes[ch.Target.Node].Name != src.Nodes[src.Animations[i].Channels[j].Target.Node].Name {
						t.Fatal(a.Name, "wrong bone")
					}
				}
				for _, sampler := range anim.Samplers {
					for _, id := range []int{sampler.Input, sampler.Output} {
						var acc struct{ BufferView int }
						var view struct{ ByteLength, ByteOffset int }
						if json.Unmarshal(dst.Accessors[id], &acc) != nil || json.Unmarshal(dst.Views[acc.BufferView], &view) != nil ||
							view.ByteLength <= 0 || view.ByteOffset+view.ByteLength > len(payload) {
							t.Fatal(a.Name, "invalid sample range")
						}
					}
				}
			}
		}
	}
	t.Logf("%d sheets, %d animated models, %d shared rigs", sheets, models, shared)
	if sheets != 22 || models != 123 || shared != 24 {
		t.Fatal("unexpected catalog coverage")
	}
	tool := wasbasAssetTool{library: l}
	text, err := tool.search(`{"wasbas_search_assets":[{"kind":"sheet","query":"ranger_idle"},{"kind":"3d","query":"diver brass swim"}]}`)
	diver := first("3d", "diver brass swim")
	if err != nil || !strings.Contains(text, "ranger_idle") || !strings.Contains(text, "swim") {
		t.Fatal("no clip metadata", err)
	}
	files, err := tool.collect(fmt.Sprintf("Dim grid As Integer = LoadImage(%q)\nDim diver As Integer = LoadMesh(%q)", sheet.Path, diver.Path))
	if err != nil || len(files) != 4 || len(files[sheet.Path]) == 0 || len(files[diver.Path]) == 0 {
		t.Fatal("incomplete agent files", err)
	}
	if _, err = wasbasAnimatedGLB(files[diver.Path], []byte("glTF"), diver.Clips); err == nil {
		t.Fatal("accepted invalid library")
	}
	for _, bad := range [][]byte{nil, files[diver.Path][:24], bytes.Repeat([]byte{255}, 60)} {
		if _, _, _, err := wasbasGLBParts(bad); err == nil {
			t.Fatal("accepted broken GLB")
		}
	}
}
