package storymaker

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"unicode"
)

// CreativePlan holds editable choices. The original request is kept separate.
type CreativePlan struct {
	Direction string            `json:"direction,omitempty"`
	Motifs    string            `json:"motifs,omitempty"`
	Palette   string            `json:"palette,omitempty"`
	Visual    map[string]string `json:"visual,omitempty"`
}

func (p *ProjectStore) editPlan(ctx context.Context, id string, change func(*Project) error) error {
	for attempt := 0; attempt < 3; attempt++ {
		pr, etag, err := p.readProject(ctx, id)
		if err != nil {
			return err
		}
		if err = change(&pr); err != nil {
			return err
		}
		b, err := encodeProject(pr)
		if err != nil {
			return err
		}
		_, err = p.st.WriteFile(ctx, p.file(id, "project.json"), b, etag)
		if !errors.Is(err, ErrConflict) {
			return err
		}
	}
	return ErrConflict
}

func init() {
	registerStudioOp(ToolStory, "get_plan", studioGetPlan)
	registerStudioOp(ToolStory, "patch_plan", studioPatchPlan)
	registerStudioOp(ToolStory, "accept_board", studioAcceptBoard)
}

func studioGetPlan(ctx context.Context, s *Studio, args map[string]any) StudioResult {
	p, tag, err := s.deps.Projects.readProject(ctx, s.job.ProjectID)
	if err != nil {
		return studioFailed()
	}
	story, rev, err := s.loadStory(ctx)
	if err != nil {
		return studioFailed()
	}
	focus := studioArgString(args, "scene_id")
	if focus != "" && studioFindScene(story, focus) == nil {
		return sceneWriteNotFound("get_plan", focus, story)
	}
	rows := []map[string]any{}
	for i, sc := range story.Scenes {
		if focus != "" && sc.ID != focus {
			continue
		}
		r := map[string]any{"id": sc.ID, "intent": p.Intents[sc.ID], "visual": p.Plan.Visual[sc.ID], "filled": studioSceneFilled(&sc), "budget": s.sceneBudget(sc.ID)}
		if u, ok := s.undo[sc.ID]; ok {
			r["last_edit"] = u.operation
		}
		if focus != "" && i > 0 {
			r["incoming"] = settled(story.Scenes[i-1])
		}
		if focus != "" && i+1 < len(story.Scenes) {
			r["next_opening"] = opening(story.Scenes[i+1])
		}
		rows = append(rows, r)
	}
	// Inspect one drawing at a time, keeping revision packets small even
	// when several scenes use a large library.
	data, _ := args["data"].(map[string]any)
	if id := studioArgString(data, "source"); id != "" {
		for _, drawing := range story.Drawings {
			if drawing.ID != id {
				continue
			}
			var users []string
			for i := range story.Scenes {
				if usesDrawing(&story.Scenes[i], id) {
					users = append(users, story.Scenes[i].ID)
				}
			}
			return studioOK(map[string]any{"rev": studioRev(rev), "drawing": drawing, "used_by": users})
		}
		return studioRefused("invalid_data", "Unknown project drawing.", "Read drawing_ids with get_plan.")
	}
	ids := make([]string, 0, len(story.Drawings))
	for _, d := range story.Drawings {
		ids = append(ids, d.ID)
	}
	return studioOK(map[string]any{"plan_rev": studioRev(tag), "rev": studioRev(rev), "request": p.Brief, "audience": p.Audience, "logline": p.Logline, "plan": p.Plan, "scenes": rows, "pending_boards": s.pendingBoards(ctx, p, story), "drawing_ids": ids, "changes": s.edits, "budget": s.remaining(focus)})
}

// A plan edit has its own optimistic revision. Never rewrite a user's brief
// or a different scene in response to a direction change.
func studioPatchPlan(ctx context.Context, s *Studio, args map[string]any) StudioResult {
	p, tag, err := s.deps.Projects.readProject(ctx, s.job.ProjectID)
	if err != nil {
		return studioFailed()
	}
	if studioRev(studioArgString(args, "expected_rev")) != studioRev(tag) {
		return studioRefused("rev_mismatch", "The plan revision is missing or stale.", "Read get_plan and use plan_rev.")
	}
	data, _ := args["data"].(map[string]any)
	id := studioArgString(args, "scene_id")
	if id != "" {
		story, _, err := s.loadStory(ctx)
		if err != nil {
			return studioFailed()
		}
		if studioFindScene(story, id) == nil {
			return sceneWriteNotFound("patch_plan", id, story)
		}
	}
	changed := false
	for k, v := range data {
		if v == nil {
			continue
		}
		t, ok := v.(string)
		if !ok {
			return studioRefused("invalid_data", "A planning note must be text.", "Use direction, motifs, palette or visual.")
		}
		t = strings.TrimSpace(t)
		switch k {
		case "direction":
			p.Plan.Direction = clip(t, 400)
		case "motifs":
			p.Plan.Motifs = clip(t, 240)
		case "palette":
			p.Plan.Palette = clip(t, 120)
		case "visual":
			if id == "" {
				return studioRefused("invalid_data", "A visual plan needs a scene_id.", "Name a scene from get_plan.")
			}
			if p.Plan.Visual == nil {
				p.Plan.Visual = map[string]string{}
			}
			p.Plan.Visual[id] = clip(t, 240)
		default:
			return studioRefused("invalid_data", "Unknown planning field.", "Use direction, motifs, palette or visual.")
		}
		changed = true
	}
	if !changed {
		return studioRefused("invalid_data", "No changes.", "Include a planning field in data.")
	}
	b, err := encodeProject(p)
	if err != nil {
		return studioFailed()
	}
	next, err := s.deps.Projects.st.WriteFile(ctx, s.deps.Projects.file(p.ID, "project.json"), b, tag)
	if err != nil {
		return studioSaveFailed(err)
	}
	return studioOK(map[string]any{"plan_rev": studioRev(next), "plan": p.Plan})
}

// Ignore text, voice, timing and transitions. They cannot complete a placeholder.
func (s *Studio) boardStamp(ctx context.Context, sc Scene) string {
	visual, _ := json.Marshal(Scene{Kind: sc.Kind, Environment: sc.Environment, Actors: sc.Actors, Props: sc.Props, Beats: sc.Beats})
	if sc.Kind == "code" {
		_, rev, err := s.deps.Projects.LoadCodeSource(ctx, s.job.ProjectID, sc.ID)
		if err != nil {
			return ""
		}
		visual = append(visual, rev...)
	}
	return ETag(visual)
}

func (s *Studio) markBoards(ctx context.Context, story *Story, ids []string) error {
	return s.deps.Projects.editPlan(ctx, s.job.ProjectID, func(p *Project) error {
		if p.Boards == nil {
			p.Boards = map[string]string{}
		}
		for _, id := range ids {
			p.Boards[id] = s.boardStamp(ctx, *studioFindScene(story, id))
		}
		return nil
	})
}

func (s *Studio) pendingBoards(ctx context.Context, p Project, story *Story) []string {
	ids := []string{}
	for _, sc := range story.Scenes {
		if stamp, ok := p.Boards[sc.ID]; ok {
			if current := s.boardStamp(ctx, sc); current == stamp || current == "" {
				ids = append(ids, sc.ID)
			}
		}
	}
	return ids
}

func (s *Studio) OutstandingBoards(ctx context.Context) ([]string, error) {
	p, err := s.deps.Projects.Get(ctx, s.job.ProjectID)
	if err != nil {
		return nil, err
	}
	story, _, err := s.loadStory(ctx)
	if err != nil {
		return nil, err
	}
	return s.pendingBoards(ctx, p, story), nil
}

func studioAcceptBoard(ctx context.Context, s *Studio, args map[string]any) StudioResult {
	id, ref := s.sceneWriteTarget("accept_board", args)
	if ref != nil {
		return *ref
	}
	story, _, ref := s.loadSceneStory(ctx, "accept_board", id, args)
	if ref != nil {
		return *ref
	}
	err := s.deps.Projects.editPlan(ctx, s.job.ProjectID, func(p *Project) error {
		if !slices.Contains(s.pendingBoards(ctx, *p, &story), id) {
			return ErrConflict
		}
		delete(p.Boards, id)
		return nil
	})
	if err != nil {
		return studioSaveFailed(err)
	}
	return studioOK(map[string]any{"accepted": id})
}

func (s *Studio) sceneBudget(id string) map[string]int {
	return map[string]int{"writes_left": max(0, StudioSceneWriteLimit-s.writes[id]), "corrections_left": max(0, StudioSceneChargedLimit-s.charged[id]), "dry_runs_left": min(StudioDryRunsPerJob-s.dryRunsJob, StudioDryRunsPerScene-s.dryRunsScene[id])}
}

func (s *Studio) remaining(id string) map[string]any {
	b := map[string]any{"dry_runs_job_left": StudioDryRunsPerJob - s.dryRunsJob, "check_rounds_left": StudioCheckRounds - s.checkRounds}
	if s.deps.Screenshot != nil {
		b["screenshots_left"] = StudioScreenshotsPerJob - s.screenshots
	}
	if id != "" {
		for k, v := range s.sceneBudget(id) {
			b[k] = v
		}
	}
	return b
}

func (s *Studio) addProjectContext(ctx context.Context, out map[string]any, story *Story, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, err := s.deps.Projects.Get(ctx, s.job.ProjectID)
	if err != nil {
		return err
	}
	out["audience"], out["target_seconds"] = s.job.Audience, s.job.TargetSeconds
	if p.Brief != "" {
		out["request"] = p.Brief
	}
	if p.Silent || s.job.Silent {
		out["silent"] = true
	}
	if p.Logline != "" {
		out["logline"] = p.Logline
	}
	out["pending_boards"] = s.pendingBoards(ctx, p, story)
	out["audio"] = s.audioNotes(ctx, story)
	plan := p.Plan
	if len(s.edits) > 0 {
		out["changes"] = slices.Clone(s.edits)
	}
	if i := sceneWriteIndex(story, id); i >= 0 {
		plan.Visual = map[string]string{}
		for j := max(0, i-1); j <= min(len(story.Scenes)-1, i+1); j++ {
			key := story.Scenes[j].ID
			if x := p.Plan.Visual[key]; x != "" {
				plan.Visual[key] = x
			}
		}
		if i > 0 {
			out["previous_end"] = settled(story.Scenes[i-1])
		}
		if i+1 < len(story.Scenes) {
			out["next_opening"] = opening(story.Scenes[i+1])
		}
	}
	if len(story.Drawings) > 0 {
		ids := []string{}
		for _, d := range story.Drawings {
			ids = append(ids, d.ID)
		}
		out["drawing_ids"] = ids
	}
	if s.phase == PhaseRevise && !s.freeMode() {
		out["beat_kinds"] = BeatKinds
		out["poses"] = PoseNames
	}
	out["plan"] = plan
	for k, v := range s.remaining(id) {
		out["budget"].(map[string]any)[k] = v
	}
	return nil
}

func opening(sc Scene) map[string]any {
	return map[string]any{"id": sc.ID, "environment": sc.Environment, "camera": sc.Camera, "actors": sc.Actors, "props": sc.Props, "kind": sc.Kind}
}

// A continuity hint from declared end positions, never a measurement of code.
func settled(sc Scene) map[string]any {
	actors := slices.Clone(sc.Actors)
	props := slices.Clone(sc.Props)
	out := opening(sc)
	for _, b := range sc.Beats {
		switch b.Do {
		case "camera":
			out["last_camera"] = b
		case "show":
			if b.Item != "" {
				props = append(props, Prop{ID: b.ID, Item: b.Item, At: b.At})
			}
		case "hide":
			props = slices.DeleteFunc(props, func(p Prop) bool { return b.Target != "" && p.ID == b.Target })
		case "exit":
			actors = slices.DeleteFunc(actors, func(a Actor) bool { return a.Cast == b.Who })
		case "move", "walk", "enter", "pose", "emote":
			for i, a := range actors {
				if a.Cast == b.Who {
					if b.To != nil {
						actors[i].At = b.To
					}
					if b.Pose != "" {
						actors[i].Pose = b.Pose
					}
					if b.Expression != "" {
						actors[i].Expression = b.Expression
					}
				}
			}
			for i, p := range props {
				if b.Target != "" && p.ID == b.Target && b.To != nil {
					props[i].At = b.To
				}
			}
		}
	}
	out["actors"], out["props"] = actors, props
	return out
}

func timingRows(scenes []CheckScene) []checkSceneAnswer {
	rows := make([]checkSceneAnswer, 0, len(scenes))
	for _, sc := range scenes {
		rows = append(rows, checkSceneAnswer(sc))
	}
	return rows
}

func relevantProps(cat *Catalog, text string) []string {
	tokens := strings.FieldsFunc(strings.ToLower(text), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	var out []string
	for _, word := range tokens {
		if len([]rune(word)) < 3 || strings.Contains(" strom der die das des den dem ein eine einer einen einem und mit aus für von zum zur ist sind wird wie auf bei sich oder the and for with you your les une des aux los las por para con que ", " "+word+" ") {
			continue
		}
		for _, e := range cat.Search(word, "prop", 12) {
			if termScore(e, word) < 4 && strings.TrimPrefix(e.ID, "prop.") != word {
				continue
			}
			if !slices.Contains(out, e.ID) {
				out = append(out, e.ID)
			}
			if len(out) == 6 {
				return out
			}
		}
	}
	return out
}
