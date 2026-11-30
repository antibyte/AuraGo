package render

import (
	"context"
	"encoding/json"
	"strings"
	"sync"
	"testing"

	"aurago/internal/storymaker"
)

// filmFeelStory is a v3 film with two actors in env.office and auto_sfx: anna walks to the middle (footsteps on carpet), a
// shown text lands with entry none (the one deliberate jump), and a close cut on anna leaves ben out of the frame.
const filmFeelStory = `{"schema":"storymaker/1","title":"Film feel","format":{"aspect":"16:9","fps":30},
 "style":{"compose":"v3","auto_sfx":true,"captions":false},
 "cast":[{"id":"anna","name":"Anna","character":"char.office-woman-1"},{"id":"ben","name":"Ben","character":"char.it-tech-1"}],
 "scenes":[{"id":"s1","environment":"env.office","speaker":"anna",
  "narration":"Anna walks over to the desk and then the {1}warning shows up on the screen before she looks at us in a close shot.",
  "actors":[{"cast":"anna","at":"left"},{"cast":"ben","at":"right"}],
  "beats":[{"do":"walk","who":"anna","to":"center"},
   {"do":"show","chart":"bar","data":{"labels":["Mo","Di","Mi"],"values":[60,75,90]},"at":"full","entry":"none","cue":1},
   {"do":"camera","op":"close","target":"anna","delay":1.5}]}]}`

// TestFilmFeelRealRun is the one real-browser test of the film feel package: a v3 check run with two actors, a walk with
// footsteps, a close cut and one show with entry none. The jump of the show is a pop and the cut is none; the footsteps are in
// the report's audio events; the actor the close shot leaves out is not flagged as offscreen.
func TestFilmFeelRealRun(t *testing.T) {
	chrome := browserSmoke(t)
	fx := newRealFixture(t, chrome)
	var mu sync.Mutex
	var reports [][]byte
	fx.deps.ReportObserver = func(body []byte) {
		mu.Lock()
		defer mu.Unlock()
		reports = append(reports, append([]byte(nil), body...))
	}
	fx.rebuild(t)
	ctx := context.Background()
	if _, err := fx.projects.SaveStory(ctx, fx.projectID, []byte(filmFeelStory), ""); err != nil {
		t.Fatal(err)
	}
	fx.seedStoredNarration(t)
	got, err := fx.runner.CompileCheck(ctx, fx.projectID, fx.settings)
	if err != nil {
		t.Fatal(err)
	}
	if !got.Available {
		t.Fatalf("the check was not available: %+v", got)
	}
	if storymaker.HasErrors(got.Issues) {
		t.Fatalf("issues = %+v", got.Issues)
	}
	var pops int
	for _, is := range got.Issues {
		switch is.Code {
		case storymaker.CodePop:
			pops++
			if is.AtSeconds == nil {
				t.Fatalf("a pop names its time: %+v", is)
			}
			t.Logf("pop at %.2f s: %s", *is.AtSeconds, is.Message)
			if d := *is.AtSeconds - 1.5; d > -0.3 && d < 0.3 {
				t.Errorf("the pop at %.2f s sits on the cut at 1.5 s: %+v", *is.AtSeconds, is)
			}
		case storymaker.CodeOffscreen:
			if strings.Contains(is.Message, "ben") {
				t.Errorf("ben is left out of the close shot, not offscreen: %+v", is)
			}
		}
	}
	if pops != 1 {
		t.Errorf("want exactly one pop (the show with entry none, not the cut), got %d in %+v", pops, got.Issues)
	}

	job := fx.render(t)
	if job.Status != StatusSucceeded {
		t.Fatalf("job = %+v error %+v", job, job.Error)
	}
	mu.Lock()
	defer mu.Unlock()
	if len(reports) == 0 {
		t.Fatal("the render saw no report")
	}
	var rep struct {
		AudioEvents []reportAudioEvent `json:"audio_events"`
	}
	if err := json.Unmarshal(reports[0], &rep); err != nil {
		t.Fatal(err)
	}
	var steps int
	for _, ev := range rep.AudioEvents {
		if ev.Kind == "sfx" && ev.Ref == "sfx.step-carpet" {
			steps++
		}
	}
	if steps == 0 {
		t.Errorf("no sfx.step-carpet event in %+v", rep.AudioEvents)
	}
}
