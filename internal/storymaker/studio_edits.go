package storymaker

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"io/fs"
	"maps"
	"slices"
	"strings"
)

// ScenePreview only travels from a successful dry run to the isolated player.
type ScenePreview struct {
	ETag, ID string
	Story    Story
	Bundle   []byte
}

func (s *Studio) codeNext(id string, story *Story) string {
	if studioFindScene(story, id) == nil && s.phase == PhaseRevise {
		return "Use insert_code_scene with a fresh scene_id and data.source."
	}
	return "Call get_code, then put_code, then repeat this scene write."
}

func (s *Studio) insertCode(ctx context.Context, id string, args map[string]any, dry bool) StudioResult {
	op := "insert_code_scene"
	if dry {
		op = "dry_run"
		if s.dryRunsJob >= StudioDryRunsPerJob || s.dryRunsScene[id] >= StudioDryRunsPerScene {
			return sceneWriteRefused(op, id, "dry_runs_exhausted", "No dry runs left.", "Insert directly.", nil)
		}
		s.dryRunsJob++
		s.dryRunsScene[id]++
	}
	bad := func(reason string) StudioResult {
		return sceneWriteRefused(op, id, "invalid_data", reason, "Use a new scene_id, optional after, and data with narration and source.", nil)
	}
	story, tag, ref := s.loadSceneStory(ctx, op, id, args)
	if ref != nil {
		return *ref
	}
	if s.writes[id] >= StudioSceneWriteLimit {
		return bad("No writes left.")
	}
	if !dry {
		s.writes[id]++
	}
	if studioFindScene(&story, id) != nil {
		return bad("That scene already exists.")
	}
	if n := s.deps.Limits.MaxScenes; n > 0 && len(story.Scenes) >= n {
		return bad("Scene limit reached.")
	}
	p := s.deps.Projects
	if _, _, err := p.LoadCodeSource(ctx, s.job.ProjectID, id); !errors.Is(err, fs.ErrNotExist) {
		return bad("The source ID is already in use or unavailable.")
	}
	after := sceneWriteArg(args, "after")
	pos := len(story.Scenes)
	if after != "" {
		pos = sceneWriteIndex(&story, after) + 1
		if pos == 0 {
			return sceneWriteNotFound(op, after, &story)
		}
	}
	data, _ := args["data"].(map[string]any)
	source, _ := data["source"].(string)
	if strings.TrimSpace(source) == "" || len(source) > StudioCodeBytes {
		return bad("Use a complete source of at most 8 KiB.")
	}
	if s.freeMode() && freeAPIAddCall.MatchString(source) {
		return bad("Draw without api.add in free mode.")
	}
	data = maps.Clone(data)
	delete(data, "source")
	data["kind"] = "code"
	fields, ref := s.sceneWriteFields(op, "put_scene", id, data, &story)
	if ref != nil {
		return *ref
	}
	if s.freeMode() {
		fields["environment"] = BoardEnvironmentID
	}
	s.repairSceneFields(fields)
	defer s.takeRepairs()
	// Resolve inherited defaults in the requested position, including the
	// transition from the preceding scene, for both preview and commit.
	story.Scenes = slices.Insert(story.Scenes, pos, Scene{ID: id})
	ev := s.evaluateSceneWrite(story, id, fields)
	if ev.errors > 0 {
		return sceneWriteRefused(op, id, "invalid_data", "The scene has errors.", "Fix the fields and repeat.", map[string]any{"issues": sceneWriteIssues(ev.issues, false)})
	}
	bundle := BundleCodeScene([]byte(source), id, s.deps.Limits.MaxCodeBytes)
	if len(bundle.Errors) > 0 {
		return sceneWriteRefused(op, id, CodeCodeError, "The source did not bundle.", "Fix the source and retry.", map[string]any{"errors": bundle.Errors[:min(4, len(bundle.Errors))]})
	}
	if dry {
		s.draftPreview = &ScenePreview{ETag: tag, ID: id, Story: ev.story, Bundle: bundle.Code}
		return sceneWriteOK(op, id, tag, ev.issues, "Ready for insert_code_scene.")
	}
	p.codeMu.Lock()
	defer p.codeMu.Unlock()
	codeTag, result, err := p.saveCodeLocked(ctx, s.job.ProjectID, id, []byte(source), MustNotExist)
	if err == nil && len(result.Errors) > 0 {
		err = ErrConflict
	}
	if err == nil {
		tag, err = s.saveSceneStory(ctx, &ev.story, tag)
	}
	if err != nil {
		if codeTag != "" {
			err = errors.Join(err, p.discardCodeLocked(context.WithoutCancel(ctx), s.job.ProjectID, id, codeTag))
		}
		return sceneWriteSaveRefused(op, id, err)
	}
	delete(s.drafts, id)
	return sceneWriteOK(op, id, tag, ev.issues, "The scene and its source are saved.")
}

// Only discard files created by this edit. Caller holds codeMu.
func (p *ProjectStore) discardCodeLocked(ctx context.Context, project, id, tag string) error {
	_, now, err := p.LoadCodeSource(ctx, project, id)
	if err != nil {
		return err
	}
	if tag == "" || tag != now {
		return ErrConflict
	}
	for _, ext := range []string{".bundle.js", ".errors.json", ".js"} {
		if err := p.st.Remove(ctx, p.codePath(project, id, ext)); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return err
		}
	}
	return nil
}

type sceneUndo struct {
	operation, after, codeTag string
	before                    *Scene
	index                     int
	source                    []byte
}

func (s *Studio) recordEdit(ctx context.Context, op string, args map[string]any, handler studioOp) StudioResult {
	id := studioArgString(args, "scene_id")
	if !validSlug(id) {
		return handler(ctx, s, args)
	}
	story, tag, err := s.loadStory(ctx)
	if err != nil {
		return studioFailed()
	}
	u := sceneUndo{operation: op, before: studioFindScene(story, id), index: sceneWriteIndex(story, id)}
	if op == "put_code" {
		u.source, _, err = s.deps.Projects.LoadCodeSource(ctx, s.job.ProjectID, id)
		if err != nil && !errors.Is(err, fs.ErrNotExist) {
			return studioFailed()
		}
	} else if studioArgString(args, "expected_rev") == "" {
		args["expected_rev"] = studioRev(tag)
	}
	result := handler(ctx, s, args)
	if result.Status == "ok" {
		var saved struct {
			Rev string `json:"rev"`
		}
		if json.Unmarshal([]byte(result.JSON), &saved) != nil || saved.Rev == "" {
			return result
		}
		u.after = saved.Rev
		if op == "insert_code_scene" || op == "put_code" {
			data, _ := args["data"].(map[string]any)
			source, _ := data["source"].(string)
			u.codeTag = ETag([]byte(source))
		}
		if s.undo == nil {
			s.undo = map[string]sceneUndo{}
		}
		s.undo[id] = u
		s.edits = append(s.edits, op+" "+id)
	}
	return result
}

func studioUndoScene(ctx context.Context, s *Studio, args map[string]any) StudioResult {
	const op = "undo_scene"
	id, ref := s.sceneWriteTarget(op, args)
	if ref != nil {
		return *ref
	}
	u, ok := s.undo[id]
	refuse := func() StudioResult {
		return sceneWriteRefused(op, id, "rev_mismatch", "No matching last edit for this revision.", "Read get_plan and the current scene.", nil)
	}
	if !ok || s.writes[id] >= StudioSceneWriteLimit {
		return refuse()
	}
	story, tag, ref := s.loadSceneStory(ctx, op, id, args)
	if ref != nil {
		return *ref
	}
	p := s.deps.Projects
	p.codeMu.Lock()
	defer p.codeMu.Unlock()
	if u.codeTag != "" {
		_, now, err := p.LoadCodeSource(ctx, s.job.ProjectID, id)
		if err != nil || now != u.codeTag {
			return refuse()
		}
	}
	var err error
	if u.operation == "put_code" {
		if u.source == nil {
			if sc := studioFindScene(&story, id); sc != nil && sc.Kind == "code" {
				return refuse()
			}
			err = p.discardCodeLocked(ctx, s.job.ProjectID, id, u.codeTag)
		} else {
			_, _, err = p.saveCodeLocked(ctx, s.job.ProjectID, id, u.source, u.codeTag)
		}
		if err == nil {
			change := s.codeChanges[id]
			change.after = sha256.Sum256(u.source)
			s.codeChanges[id] = change
		}
	} else {
		if studioRev(tag) != u.after {
			return refuse()
		}
		if i := sceneWriteIndex(&story, id); i >= 0 {
			story.Scenes = slices.Delete(story.Scenes, i, i+1)
		}
		if u.before != nil {
			story.Scenes = slices.Insert(story.Scenes, u.index, *u.before)
		}
		tag, err = s.saveSceneStory(ctx, &story, tag)
		if err == nil && u.operation == "insert_code_scene" {
			err = p.discardCodeLocked(context.WithoutCancel(ctx), s.job.ProjectID, id, u.codeTag)
		}
	}
	if err != nil {
		return sceneWriteSaveRefused(op, id, err)
	}
	delete(s.undo, id)
	delete(s.drafts, id)
	s.edits = append(s.edits, op+" "+id)
	s.writes[id]++
	s.checkClean = false
	s.compileETag = ""
	return sceneWriteOK(op, id, tag, nil, "The previous version was restored.")
}
