package render

import (
	"bytes"
	"context"
	"image/jpeg"
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/storymaker"
)

// The draft travels through the production compiler and screenshot endpoint.
// The byte comparison catches a preview that temporarily became a saved edit.
func TestStudioDraftFramesBrowser(t *testing.T) {
	fx := newRealFixture(t, browserSmoke(t))
	fx.rebuild(t)
	ctx := context.Background()
	before, tag, err := fx.projects.LoadStory(ctx, fx.projectID)
	if err != nil {
		t.Fatal(err)
	}
	draft := []byte(`{"schema":"storymaker/1","format":{"aspect":"9:16","fps":30},"title":"Copper key","cast":[{"id":"sam","character":"char.punk"}],
 "drawings":[{"id":"icon.project-key","paths":["M 8 12 L 22 12 L 22 16 L 18 16 L 18 12","M 8 12 C 8 6 1 6 1 12 C 1 18 8 18 8 12"],"color":"#b87333","motion":[[-4,0],[0,0]]}],
 "scenes":[{"id":"mechanism","narration":"Der {1} Schlüssel dreht sich.","duration":4,"environment":"env.office","speaker":"sam","actors":[{"cast":"sam","at":"left"}],"beats":[{"do":"show","icon":"icon.project-key","style":"line","at":"board","entry":"draw","cue":1}]}]}`)
	s, _, err := storymaker.DecodeStory(draft, storymaker.DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	settings := fx.settings
	settings.Preview = &storymaker.ScenePreview{ETag: tag, ID: "mechanism", Story: s}
	for _, at := range []float64{0, .8, 2, 3.8} {
		settings.Shots = append(settings.Shots, storymaker.ShotRequest{SceneID: "mechanism", AtS: at, HasAt: true})
	}
	got, err := fx.runner.CompileCheck(ctx, fx.projectID, settings)
	if err != nil || !got.Available || storymaker.HasErrors(got.Issues) || len(got.Shots) != 4 {
		t.Fatalf("draft %v %s %+v, shots %d", err, got.Reason, got.Issues, len(got.Shots))
	}
	// In this portrait scene the key is the only copper object on the board.
	for i, shot := range got.Shots {
		if len(shot.Image) == 0 || i > 0 && shot.AtMS <= got.Shots[i-1].AtMS {
			t.Fatalf("frame %d at %d", i, shot.AtMS)
		}
		frame, err := jpeg.Decode(bytes.NewReader(shot.Image))
		if err != nil {
			t.Fatal(err)
		}
		count := 0
		for y := frame.Bounds().Dy() / 6; y < frame.Bounds().Dy()/3; y++ {
			for x := frame.Bounds().Dx() / 3; x < 3*frame.Bounds().Dx()/5; x++ {
				r, g, b, _ := frame.At(x, y).RGBA()
				if r>>8 >= 167 && r>>8 <= 200 && g>>8 >= 95 && g>>8 <= 138 && b>>8 >= 30 && b>>8 <= 72 {
					count++
				}
			}
		}
		if i >= 2 && count < 60 {
			t.Errorf("frame %d is missing the copper strokes (%d matching pixels)", i, count)
		}
	}
	if out := os.Getenv("AURAGO_STILLS_OUT"); out != "" {
		if err := os.WriteFile(filepath.Join(out, "agent-draft.jpg"), got.Shots[2].Image, 0600); err != nil {
			t.Fatal(err)
		}
	}
	after, _, err := fx.projects.LoadStory(ctx, fx.projectID)
	if err != nil || !bytes.Equal(before, after) {
		t.Fatalf("preview changed story: %v", err)
	}
}

func TestSilentRenderSnapshot(t *testing.T) {
	fx := newRunFixture(t)
	ctx := t.Context()
	before := []byte(narratedStoryJSON)
	tag, err := fx.projects.SaveStory(ctx, fx.projectID, before, "")
	if err != nil {
		t.Fatal(err)
	}
	opts := RenderOptions{Silent: true, Stems: true, SRT: true, VTT: true, Quality: "high"}
	plan, err := fx.runner.Prepare(ctx, fx.projectID, tag, fx.settings, opts)
	if err != nil {
		t.Fatal(err)
	}
	if len(plan.Blocks) != 0 || plan.Options != opts {
		t.Fatal("missing snapshot overrides")
	}
	after, newTag, err := fx.projects.LoadStory(ctx, fx.projectID)
	if err != nil || tag != newTag || !bytes.Equal(before, after) {
		t.Fatalf("saved story changed: %v", err)
	}
}
