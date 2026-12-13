package storymaker

import (
	"context"
	"encoding/json"
	"slices"
	"testing"
)

func TestStudioRelevantProps(t *testing.T) {
	c := loadReal(t)
	for _, tc := range []struct {
		text string
		want []string
	}{
		{"Der Schlüssel öffnet das Schloss.", []string{"prop.key", "prop.lock"}},
		{"Ein Windrad erzeugt Strom.", []string{"prop.wind-turbine"}},
		{"Der und das.", nil},
	} {
		got := packetSuggestedProps(c, tc.text)
		if !slices.Equal(got, tc.want) {
			t.Errorf("%s suggested %v, want %v", tc.text, got, tc.want)
		}
	}
}

func TestStudioSharedDrawing(t *testing.T) {
	ctx := t.Context()
	s := shotRig(t, PhaseFill, nil)
	s.SetPhase(PhaseFill, "s1")
	call := func(op, source, rev string) StudioResult {
		return s.Call(ctx, StudioCall{Tool: ToolStory, Operation: op, Args: map[string]any{"expected_rev": rev, "data": map[string]any{"source": source}}})
	}
	const id = "icon.project-key"
	const asset = `{"id":"icon.project-key","pixels":["0.",".0"],"colors":["#b87333"]}`
	if r := call("put_drawing", asset, ""); r.Status != "ok" {
		t.Fatalf("save: %s", r.JSON)
	}
	if r := call("put_drawing", asset, ""); r.Status == "ok" {
		t.Fatal("fill overwrote shared art")
	}
	before, tag, err := s.loadStory(ctx)
	if err != nil {
		t.Fatal(err)
	}
	before.Scenes[0].Beats = []Beat{{Do: "show", Icon: id, At: SpotAt("board")}}
	tag, err = s.saveStory(ctx, before, tag)
	if err != nil {
		t.Fatal(err)
	}
	before, tag, err = s.loadStory(ctx)
	if err != nil {
		t.Fatal(err)
	}
	s.SetPhase(PhaseRevise, "")
	r := call("get_plan", id, "")
	var result struct {
		Rev  string
		Used []string `json:"used_by"`
	}
	if json.Unmarshal([]byte(r.JSON), &result) != nil || result.Rev != studioRev(tag) || !slices.Equal(result.Used, []string{"s1"}) {
		t.Fatalf("scope %s", r.JSON)
	}
	if r := call("put_drawing", `{"id":"icon.project-key","paths":["M 0 0 L 9 99"]}`, result.Rev); r.Status == "ok" {
		t.Fatal("invalid path accepted")
	}
	if r := call("put_drawing", `{"id":"icon.project-key","paths":["M 0 0 L 9 9"]}`, result.Rev); r.Status != "ok" {
		t.Fatalf("shared edit: %s", r.JSON)
	}
	after, _, _ := s.loadStory(ctx)
	if after == nil {
		t.Fatal("missing story")
	}
	changed, _, _ := ChangedScenes(before, after)
	if !slices.Equal(changed, []string{"s1"}) {
		t.Fatalf("changed: %v", changed)
	}
}

func TestStudioCreativePlanAndSilentFilm(t *testing.T) {
	ctx := context.Background()
	s, ps, id := newFreeStudioRig(t)
	s.job.Silent = true
	s.job.Brief = "Copper key. One room."
	s.SetPhase(PhaseOutline, "")
	result := studioWriteCall(t, s, ToolStory, "outline", `{"data":{"template":"custom","direction":"loop","palette":"rust","motifs":"key","scenes":[{"id":"s1","visual":"lock opens","narration":"The key turns."},{"id":"s2","narration":"The lock opens."}]}}`)
	if result["status"] != "ok" {
		t.Fatal(result)
	}
	stored, _, _ := ps.LoadStory(ctx, id)
	st, _, err := DecodeStory(stored, DefaultLimits())
	if err != nil || len(Blocks(&st)) > 0 {
		t.Errorf("silent outline %v %v", err, Blocks(&st))
	}
	s.SetPhase(PhaseRevise, "")
	plan := studioWriteCall(t, s, ToolStory, "get_plan", "{}")
	if plan["request"] != s.job.Brief {
		t.Fatal(plan)
	}
	raw, _ := json.Marshal(map[string]any{"scene_id": "s1", "expected_rev": plan["plan_rev"], "data": map[string]string{"visual": "key returns"}})
	if got := studioWriteCall(t, s, ToolStory, "patch_plan", string(raw)); got["status"] != "ok" {
		t.Fatal(got)
	}
	if got := studioWriteCall(t, s, ToolStory, "patch_plan", string(raw)); got["code"] != "rev_mismatch" {
		t.Fatal(got)
	}
	p, _ := ps.Get(ctx, id)
	if p.Plan.Visual["s1"] != "key returns" || p.Plan.Motifs != "key" || p.Brief != s.job.Brief {
		t.Fatalf("project %+v", p)
	}
}

func TestStudioGraphicCastAndDraftStrip(t *testing.T) {
	ctx := context.Background()
	var calls int
	studio := shotRig(t, PhaseCast, func(_ context.Context, _ string, shots []ShotRequest, sheet bool) (CompileSummary, error) {
		calls++
		if sheet || len(shots) != 4 || shots[2].AtS != 1.75 || shots[0].Preview == nil || shots[0].Preview.Story.Scenes[0].Beats[0].Text != "Signal" {
			t.Fatalf("bad preview %+v", shots)
		}
		return CompileSummary{Available: true, Shots: []SceneShot{{SceneID: "s1", Image: []byte{1}}}}, nil
	})
	if got := studioWriteCall(t, studio, ToolStory, "set_meta", `{"data":{"cast":[],"title":"Signal"}}`); got["status"] != "ok" || !studio.PhaseDone() {
		t.Fatal(got)
	}
	studio.SetPhase(PhaseFill, "s1")
	_, before, _ := studio.loadStory(ctx)
	dry := studioWriteCall(t, studio, ToolStory, "dry_run", `{"scene_id":"s1","data":{"environment":"env.board","beats":[{"do":"show","text":"Signal","style":"headline","at":"full","entry":"fade"}]}}`)
	if dry["status"] != "ok" || studio.draftPreview == nil {
		t.Fatal(dry)
	}
	if got := viewCall(t, studio, map[string]any{"draft": true, "times_s": []float64{0, .5, 1.75, 2}}); got["status"] != "ok" {
		t.Fatal(got)
	}
	if got := viewCall(t, studio, map[string]any{"draft": true, "times_s": []float64{0, .5, 1.75, 2, 3}}); got["status"] == "ok" {
		t.Fatal(got)
	}
	_, after, _ := studio.loadStory(ctx)
	if calls != 1 || before != after || studio.PhaseDone() {
		t.Fatal("preview changed saved film or escaped bounds")
	}
}

func TestStudioInsertAndUndoRevisionGuards(t *testing.T) {
	ctx := context.Background()
	s, ps, id := newFreeStudioRig(t)
	s.SetPhase(PhaseRevise, "")
	args := map[string]any{"scene_id": "cutaway", "after": "s1", "data": map[string]any{"source": "export default function scene(api){api.add('char.punk')}", "narration": "Mechanism."}}
	call := func(op string) StudioResult {
		return s.Call(ctx, StudioCall{Tool: ToolStory, Operation: op, Args: args})
	}
	if res := call("insert_code_scene"); res.Status == "ok" {
		t.Fatal("catalog API accepted")
	}
	args["data"].(map[string]any)["source"] = "export default function scene(api){api.duration(3)}"
	args["expected_rev"] = "stale"
	if res := call("insert_code_scene"); res.Status == "ok" {
		t.Fatal("stale revision accepted")
	}
	if _, _, err := ps.LoadCodeSource(ctx, id, "cutaway"); err == nil {
		t.Fatal("refusal wrote a source")
	}
	delete(args, "expected_rev")
	if res := call("insert_code_scene"); res.Status != "ok" {
		t.Fatal(string(res.JSON))
	}
	st, rev, _ := s.loadStory(ctx)
	if len(st.Scenes) != 3 || st.Scenes[1].ID != "cutaway" {
		t.Fatal(st.Scenes)
	}
	st.Title = "Manual"
	if _, err := s.saveStory(ctx, st, rev); err != nil {
		t.Fatal(err)
	}
	if res := call("undo_scene"); res.Status == "ok" {
		t.Fatal("undo over concurrent save")
	}
	if got, _, _ := s.loadStory(ctx); got.Title != "Manual" || len(got.Scenes) != 3 {
		t.Fatal("lost edits")
	}
}

func TestStudioCatalogVisualSearch(t *testing.T) {
	studio := shotRig(t, PhaseCheck, func(context.Context, string, []ShotRequest, bool) (CompileSummary, error) {
		t.Fatal("unexpected preview")
		return CompileSummary{}, nil
	})
	studio.deps.Catalog = loadReal(t)
	studio.deps.Thumbnail = func(e Entry) (StudioImage, bool) { return StudioImage{Label: e.ID, Data: []byte{1}}, true }
	search := func(wantImages bool) int {
		result := studio.Call(t.Context(), StudioCall{Tool: ToolCatalog, Operation: "search", Args: map[string]any{"kind": "prop", "subjects": []string{"Schlüssel", "Schloss", "unfindablemotif"}, "thumbnails": wantImages}})
		var response struct {
			Subjects []struct{ Results []catalogHit }
		}
		if result.Status != "ok" || json.Unmarshal([]byte(result.JSON), &response) != nil || len(response.Subjects) != 3 {
			t.Fatalf("subjects: %s", result.JSON)
		}
		for i, id := range []string{"prop.key", "prop.lock"} {
			hits := response.Subjects[i].Results
			if len(hits) == 0 || hits[0].ID != id || hits[0].Fit != "exact" {
				t.Fatalf("bad matches for %s: %s", id, result.JSON)
			}
		}
		if len(response.Subjects[2].Results) != 0 {
			t.Fatal("unrelated match")
		}
		return len(studio.TakeImages())
	}
	if search(false) != 0 || search(true) != 2 {
		t.Fatal("unexpected thumbnail count")
	}
	studio.deps.Screenshot = nil
	if search(true) != 0 {
		t.Fatal("text route received images")
	}
}

func TestStudioSnapshotAndCueClocks(t *testing.T) {
	st := Story{Scenes: []Scene{{ID: "first", Narration: "One", Duration: SecondsDuration(6)}, {ID: "second", Kind: "code", Narration: "Two"}}}
	times, _ := checkTiming(&st, CompileSummary{Available: true, Scenes: []CompileScene{{ID: "second", StartMS: 5700, EndMS: 8400, CuesMS: []CompileCue{{Marker: 1, AtMS: 450}}}}})
	row := times[1]
	if !row.Compiled || row.StartSeconds != 5.7 || !slices.Equal(row.LocalCues, []float64{.45}) || !slices.Equal(row.CueTimes, []float64{6.15}) {
		t.Errorf("clocks %+v", row)
	}
	if SilenceSnapshot(&st) != 2 || len(Blocks(&st)) > 0 || st.Scenes[0].Duration.Seconds != 6 || SilenceSnapshot(&st) != 0 {
		t.Fatal("silent snapshot changed timing or retained speech")
	}
}
