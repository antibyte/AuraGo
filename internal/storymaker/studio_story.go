package storymaker

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"unicode"
)

func init() {
	registerStudioOp(ToolStory, "get", studioGet)
	registerStudioOp(ToolStory, "outline", studioOutline)
	registerStudioOp(ToolStory, "set_meta", studioSetMeta)
}

// Word budgets of an outline.
const (
	outlineWordsPerSecond = 2.3
	outlineWordsPerScene  = 19
	outlineMinScenes      = 2
	outlineMaxScenes      = 24
	outlineOverLimit      = 1.15 // share of the target words above which an outline is too long
	outlineRefusalLimit   = 2    // refusals of a long outline; the next attempt is accepted
)

const (
	outlineExample = `{"template":"concept_explainer","target_seconds":60,"scenes":[{"id":"s1","narration":"Ein Passwort allein schützt dein Konto nicht."},{"id":"s2","narration":"Zwei Faktoren machen den Login sicherer."}]}`
	metaExample    = `{"title":"Sicher im Netz","cast":[{"id":"anna","name":"Anna","character":"char.office-woman-1"}]}`
)

var studioTemplates = []string{"product_explainer", "how_to", "concept_explainer", "dialogue_story", "data_story", "onboarding", "custom"}

func outlineTargetWords(target int) int {
	return int(math.Round(float64(target) * outlineWordsPerSecond))
}

func outlineSuggestedScenes(target int) int {
	n := int(math.Round(float64(target) * outlineWordsPerSecond / outlineWordsPerScene))
	return max(outlineMinScenes, min(n, outlineMaxScenes))
}

func outlineWordBudget(template string, target, scenes int) int {
	if template == "product_explainer" || template == "concept_explainer" || scenes <= 0 {
		return outlineWordsPerScene
	}
	return int(math.Round(float64(target) * outlineWordsPerSecond / float64(scenes)))
}

// hasLetterOrDigit says whether text has a letter or a digit. Placeholder text such as "..." has neither.
func hasLetterOrDigit(text string) bool {
	return strings.IndexFunc(text, func(r rune) bool { return unicode.IsLetter(r) || unicode.IsDigit(r) }) >= 0
}

// studioDataJSON returns the data object of a call as JSON, or the refusal for a missing one.
func studioDataJSON(args map[string]any, example string) ([]byte, *StudioResult) {
	data, isObject := args["data"].(map[string]any)
	if !isObject {
		res := studioRefused("invalid_data", "The data argument must be a JSON object.", "Send data as an object. Example: "+example)
		return nil, &res
	}
	raw, err := json.Marshal(data)
	if err != nil {
		res := studioFailed()
		return nil, &res
	}
	return raw, nil
}

// studioRevMismatch refuses a write whose expected_rev is stale. The answer carries the current
// rev and, when the call names a scene, the current scene.
func studioRevMismatch(args map[string]any, st *Story, etag string) (StudioResult, bool) {
	want := studioArgString(args, "expected_rev")
	rev := studioRev(etag)
	if want == "" || studioRev(want) == rev {
		return StudioResult{}, false
	}
	extra := map[string]any{"rev": rev}
	if sc := studioFindScene(st, studioArgString(args, "scene_id")); sc != nil {
		extra["scene_id"] = sc.ID
		extra["scene"] = sc
	}
	return studioRefusedWith("rev_mismatch", "The story has changed since that rev.", "Use the rev of this answer and repeat the change.", extra), true
}

// studioSaveFailed is the answer to a failed save.
func studioSaveFailed(err error) StudioResult {
	if errors.Is(err, ErrConflict) {
		return studioRefused("rev_mismatch", "The story changed while this call ran.", "Call get, then repeat the change.")
	}
	return studioFailed()
}

// studioIssuesAt keeps the issues whose path starts with one of the prefixes.
func studioIssuesAt(issues []Issue, prefixes ...string) []Issue {
	out := []Issue{}
	for _, is := range issues {
		for _, prefix := range prefixes {
			if strings.HasPrefix(is.Path, prefix) {
				out = append(out, is)
				break
			}
		}
	}
	return out
}

// studioNonErrors keeps warnings and minor notes. The result is never nil, so it encodes as [].
func studioNonErrors(issues []Issue) []Issue {
	out := []Issue{}
	for _, is := range issues {
		if is.Severity != SeverityError {
			out = append(out, is)
		}
	}
	return out
}

func studioSceneIDs(st *Story) []string {
	ids := make([]string, len(st.Scenes))
	for i := range st.Scenes {
		ids[i] = st.Scenes[i].ID
	}
	return ids
}

// studioGet answers with one scene, or with a summary of the story.
func studioGet(ctx context.Context, s *Studio, args map[string]any) StudioResult {
	st, etag, err := s.loadStory(ctx)
	if err != nil {
		return studioFailed()
	}
	byScene := map[string][]Issue{}
	for _, is := range Validate(st, s.deps.Catalog, s.deps.Limits) {
		if is.Severity != SeverityMinor && is.SceneID != "" {
			byScene[is.SceneID] = append(byScene[is.SceneID], is)
		}
	}
	rev := studioRev(etag)
	if id := studioArgString(args, "scene_id"); id != "" {
		sc := studioFindScene(st, id)
		if sc == nil {
			return studioRefused("scene_not_found", fmt.Sprintf("The story has no scene %q.", clip(id, 40)),
				"Use one of these scene ids: "+listOf(studioSceneIDs(st))+".")
		}
		issues := append([]Issue{}, CapIssues(byScene[sc.ID], MaxModelIssues)...)
		res := studioOK(map[string]any{"rev": rev, "scene_id": sc.ID, "scene": sc, "issues": issues})
		res.SceneID = sc.ID
		return res
	}
	rows := make([]map[string]any, 0, len(st.Scenes))
	for i := range st.Scenes {
		sc := &st.Scenes[i]
		codes := []string{}
		if !studioSceneFilled(sc) {
			codes = append(codes, CodeSceneUnfilled)
		}
		for _, is := range byScene[sc.ID] {
			if !containsName(codes, is.Code) {
				codes = append(codes, is.Code)
			}
		}
		rows = append(rows, map[string]any{"id": sc.ID, "environment": sc.Environment, "narration": clip(sc.Narration, 80), "beats": len(sc.Beats), "issues": codes})
	}
	meta := map[string]any{"title": st.Title, "aspect": st.Format.Aspect, "palette": st.Style.Palette, "voice": st.Voice}
	return studioOK(map[string]any{"rev": rev, "meta": meta, "cast": st.Cast, "scenes": rows})
}

// outlineInput ignores unknown fields on purpose: a stray title on an outline row loses nothing, and
// a weak model should not spend a round on it. target_seconds is not read, because the length of
// the job binds and the model cannot stretch the film.
type outlineInput struct {
	Template  string          `json:"template"`
	Logline   json.RawMessage `json:"logline"`
	Scenes    []outlineScene  `json:"scenes"`
	Direction string          `json:"direction"`
	Motifs    string          `json:"motifs"`
	Palette   string          `json:"palette"`
}

type outlineScene struct {
	ID        string          `json:"id"`
	Narration string          `json:"narration"`
	Intent    json.RawMessage `json:"intent"`
	Visual    string          `json:"visual"`
}

// Limits of the planning text of an outline, in characters. Longer text is clipped, never refused.
const (
	outlineLoglineRunes = 160
	outlineIntentRunes  = 80
	outlineClipNote     = "Text over its limit was cut at a word. Keep the logline to one short sentence and each intent to a few words."
)

// outlineClip is one planning text that was cut: the field, its limit and the length it had.
type outlineClip struct {
	Field string `json:"field"`
	Limit int    `json:"limit,omitempty"`
	Was   int    `json:"was,omitempty"`
	Note  string `json:"note,omitempty"`
}

// outlineTextField reads an optional planning text. Anything that is not a string (a number, a list, an object) is dropped
// with a note instead of refusing the outline; an absent field or null is simply empty.
func outlineTextField(raw json.RawMessage, field string, clips *[]outlineClip) string {
	if len(raw) == 0 || string(raw) == "null" {
		return ""
	}
	var text string
	if err := json.Unmarshal(raw, &text); err != nil {
		*clips = append(*clips, outlineClip{Field: field, Note: "The field was not text and was dropped."})
		return ""
	}
	return text
}

// clipAtWord trims the blanks of text and cuts it to at most n characters, at the last blank when it cuts inside a word.
// A text of a single word longer than n is cut at n.
func clipAtWord(text string, n int) string {
	text = strings.TrimSpace(text)
	runes := []rune(text)
	if len(runes) <= n {
		return text
	}
	if unicode.IsSpace(runes[n]) {
		return strings.TrimSpace(string(runes[:n]))
	}
	for i := n - 1; i > 0; i-- {
		if unicode.IsSpace(runes[i]) {
			return strings.TrimSpace(string(runes[:i]))
		}
	}
	return string(runes[:n])
}

// outlinePlanText cuts one optional planning text to its limit and notes the cut.
func outlinePlanText(text, field string, limit int, clips *[]outlineClip) string {
	text = strings.TrimSpace(text)
	if n := len([]rune(text)); n > limit {
		*clips = append(*clips, outlineClip{Field: field, Limit: limit, Was: n})
		return clipAtWord(text, limit)
	}
	return text
}

type outlineRow struct {
	ID         string `json:"id"`
	Words      int    `json:"words"`
	WordBudget int    `json:"word_budget"`
}

// studioOutline replaces the scenes of a story that has no filled scene yet.
func studioOutline(ctx context.Context, s *Studio, args map[string]any) StudioResult {
	s.pendingRepairs = nil
	raw, refused := studioDataJSON(args, outlineExample)
	if refused != nil {
		return *refused
	}
	var in outlineInput
	if err := json.Unmarshal(raw, &in); err != nil {
		return studioRefused("invalid_data", "The outline data could not be read: "+clip(err.Error(), 200), "Send data in this form: "+outlineExample)
	}
	template := strings.TrimSpace(in.Template)
	if !containsName(studioTemplates, template) {
		return studioRefused("invalid_data", fmt.Sprintf("The template %q is not known.", clip(template, 40)), "Use one of: "+listOf(studioTemplates)+".")
	}
	if n := len(in.Scenes); n < outlineMinScenes || n > outlineMaxScenes {
		return studioRefused("invalid_data", fmt.Sprintf("The outline has %d scenes; it needs %d to %d.", n, outlineMinScenes, outlineMaxScenes),
			"Send data in this form: "+outlineExample)
	}
	var clips []outlineClip
	logline := outlinePlanText(outlineTextField(in.Logline, "logline", &clips), "logline", outlineLoglineRunes, &clips)
	intents := map[string]string{}
	scenes := make([]Scene, 0, len(in.Scenes))
	seen := map[string]bool{}
	for _, row := range in.Scenes {
		id := strings.TrimSpace(row.ID)
		switch {
		case !validSlug(id):
			return studioRefused("invalid_data", fmt.Sprintf("The scene id %q is not a slug.", clip(id, 40)), "Use short ids such as s1 and s2.")
		case seen[id]:
			return studioRefused("invalid_data", fmt.Sprintf("The scene id %q is used twice.", id), "Give each scene its own id.")
		case !hasLetterOrDigit(StripMarkers(row.Narration)):
			return studioRefused("invalid_data", fmt.Sprintf("The scene %q has no narration in letters or digits.", id), "Write the narration of every scene in real words, not dots or placeholders.")
		}
		seen[id] = true
		if intent := outlinePlanText(outlineTextField(row.Intent, id+".intent", &clips), id+".intent", outlineIntentRunes, &clips); intent != "" {
			intents[id] = intent
		}
		sc := Scene{ID: id, Narration: s.repairText(strings.TrimSpace(row.Narration))}
		sc.Silent = s.job.Silent
		if s.job.Silent {
			sc.Duration = SecondsDuration(max(1, float64(s.job.TargetSeconds)/float64(len(in.Scenes))))
		}
		if s.job.Mode == ModeFree {
			// A free film starts on the drawn board; ApplyDefaults passes it on to scenes that name no environment.
			sc.Environment = BoardEnvironmentID
		}
		scenes = append(scenes, sc)
	}

	st, etag, err := s.loadStory(ctx)
	if err != nil {
		return studioFailed()
	}
	if res, mismatch := studioRevMismatch(args, st, etag); mismatch {
		return res
	}
	for i := range st.Scenes {
		if studioSceneFilled(&st.Scenes[i]) {
			return studioRefused("outline_locked", "The story already has filled scenes, so the outline cannot change.",
				"Use put_scene or patch_scene for one scene.")
		}
	}

	target := s.job.TargetSeconds
	budget := outlineWordBudget(template, target, len(scenes))
	rows := make([]outlineRow, len(scenes))
	total := 0
	for i := range scenes {
		words := WordCount(StripMarkers(scenes[i].Narration))
		rows[i] = outlineRow{ID: scenes[i].ID, Words: words, WordBudget: budget}
		total += words
	}
	targetWords := outlineTargetWords(target)
	answer := map[string]any{"scenes": rows, "total_words": total, "target_words": targetWords, "suggested_scenes": outlineSuggestedScenes(target)}
	over := float64(total) > float64(targetWords)*outlineOverLimit
	if over && s.outlineRefusals < outlineRefusalLimit {
		s.outlineRefusals++
		return studioRefusedWith(CodeOverBudget,
			fmt.Sprintf("The narration has %d words; the target is %d. The text is too long.", total, targetWords),
			"Shorten each scene to its word_budget and call outline again.", answer)
	}

	st.Scenes = scenes
	if s.job.MusicTrack != "" {
		st.Music = &Music{Mode: "file", Track: s.job.MusicTrack}
	}
	ApplyDefaults(st)
	found := studioIssuesAt(Validate(st, s.deps.Catalog, s.deps.Limits), "/scenes")
	if HasErrors(found) {
		return studioRefusedWith("invalid_data", "The outline has problems.", "Fix the listed issues and call outline again.",
			map[string]any{"issues": CapIssues(found, MaxModelIssues)})
	}
	newTag, err := s.saveStory(ctx, st, etag)
	if err != nil {
		return studioSaveFailed(err)
	}
	s.outlineSaved = true
	s.template = template
	// Keep all outline notes in one optimistic project update.
	if err := s.deps.Projects.editPlan(ctx, s.job.ProjectID, func(p *Project) error {
		p.TargetSeconds, p.Audience, p.Template = target, s.job.Audience, template
		p.Logline, p.Intents = logline, intents
		p.Brief, p.Silent = clip(s.job.Brief, 2000), s.job.Silent
		p.Plan = CreativePlan{Direction: clip(in.Direction, 400), Motifs: clip(in.Motifs, 240), Palette: clip(in.Palette, 120), Visual: map[string]string{}}
		for _, row := range in.Scenes {
			if row.Visual != "" {
				p.Plan.Visual[strings.TrimSpace(row.ID)] = clip(row.Visual, 240)
			}
		}
		return nil
	}); err != nil {
		answer["plan_warning"] = "The story was saved, but project notes could not be saved."
	}

	warnings := studioNonErrors(found)
	if over {
		warnings = append(warnings, Issue{
			Severity: SeverityWarning, Path: "/scenes", Code: CodeOverTarget,
			Message: fmt.Sprintf("The narration has %d words; the target is %d.", total, targetWords),
			Fix:     "Send shorter narration with put_scene when you fill a scene.",
		})
	}
	if len(warnings) > 0 {
		answer["issues"] = CapIssues(warnings, MaxModelIssues)
	}
	answer["rev"] = studioRev(newTag)
	fixes := s.takeRepairs()
	s.countRepairs(fixes)
	noteRepairs(answer, fixes)
	if len(clips) > 0 {
		answer["clipped"] = clips
		answer["clipped_note"] = outlineClipNote
	}
	answer["next_action"] = "The outline is saved. This phase is done: stop."
	return studioOK(answer)
}

// set_meta can adjust the volume of the selected track. Sources stay user-controlled.
type metaInput struct {
	Title *string       `json:"title"`
	Style *metaStyle    `json:"style"`
	Voice *Voice        `json:"voice"`
	Cast  *[]CastMember `json:"cast"`
}

type metaStyle struct {
	Palette     *string  `json:"palette"`
	Captions    *bool    `json:"captions"`
	Rhythm      *string  `json:"rhythm"`
	AutoSFX     *bool    `json:"auto_sfx"`
	MusicVolume *float64 `json:"music_volume"`
}

// studioSetMeta changes the fields the data names. cast is replaced whole.
func studioSetMeta(ctx context.Context, s *Studio, args map[string]any) StudioResult {
	raw, refused := studioDataJSON(args, metaExample)
	if refused != nil {
		return *refused
	}
	var in metaInput
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil {
		return studioRefused("invalid_data", "set_meta takes only title, style, voice and cast: "+clip(err.Error(), 200),
			"Send only these fields. Only the selected music volume is editable. Example: "+metaExample)
	}
	if in.Title == nil && in.Style == nil && in.Voice == nil && in.Cast == nil {
		return studioRefused("invalid_data", "set_meta needs at least one of title, style, voice and cast.", "Example: "+metaExample)
	}
	if s.job.Mode == ModeFree && (in.Cast != nil || in.Voice != nil) {
		return studioRefused("free_mode_code_only", "A freely drawn film has no cast, and the server owns its voice.",
			`Send only title or style. Example: {"title":"Sicher im Netz"}`)
	}
	if in.Title != nil && !hasLetterOrDigit(*in.Title) {
		return studioRefused("invalid_data", "The title has no letters or digits.", "Write a short title in real words, not dots or placeholders.")
	}
	if s.phase == PhaseCast && in.Cast == nil {
		return studioRefused("invalid_data", "Include cast, using [] for a film without people.", "Example: "+metaExample)
	}

	st, etag, err := s.loadStory(ctx)
	if err != nil {
		return studioFailed()
	}
	if res, mismatch := studioRevMismatch(args, st, etag); mismatch {
		return res
	}
	if in.Title != nil {
		st.Title = strings.TrimSpace(*in.Title)
	}
	if in.Style != nil {
		if vol := in.Style.MusicVolume; vol != nil {
			if st.Music == nil || st.Music.Mode == "none" || *vol < 0 || *vol > 1 {
				return studioRefused("invalid_data", "A volume needs an attached music track and a value between 0 and 1.", "Keep the existing source.")
			}
			st.Music.Volume = vol
		}
		if in.Style.Rhythm != nil {
			st.Style.Rhythm = strings.TrimSpace(*in.Style.Rhythm)
		}
		if in.Style.AutoSFX != nil {
			st.Style.AutoSFX = *in.Style.AutoSFX
		}
		if in.Style.Palette != nil {
			st.Style.Palette = strings.TrimSpace(*in.Style.Palette)
		}
		if in.Style.Captions != nil {
			st.Style.Captions = *in.Style.Captions
		}
	}
	if in.Voice != nil {
		st.Voice = in.Voice
	}
	if in.Cast != nil {
		st.Cast = *in.Cast
	}
	ApplyDefaults(st)
	issues := Validate(st, s.deps.Catalog, s.deps.Limits)
	found := studioIssuesAt(issues, "/title", "/style", "/voice", "/cast")
	blocking := append([]Issue{}, found...)
	for _, is := range issues {
		if is.Code == CodeUnknownCast && is.Severity == SeverityError && strings.HasPrefix(is.Path, "/scenes") {
			blocking = append(blocking, is) // a scene still names a cast member this call removes
		}
	}
	if HasErrors(blocking) {
		return studioRefusedWith("invalid_data", "The meta data has problems.", "Fix the listed issues and call set_meta again.",
			map[string]any{"issues": CapIssues(blocking, MaxModelIssues)})
	}
	newTag, err := s.saveStory(ctx, st, etag)
	if err != nil {
		return studioSaveFailed(err)
	}
	answer := map[string]any{"rev": studioRev(newTag), "issues": CapIssues(studioNonErrors(found), MaxModelIssues)}
	if in.Cast != nil {
		s.castSaved = true
		if s.phase == PhaseCast {
			answer["next_action"] = "The cast is saved. This phase is done: stop."
		}
	}
	return studioOK(answer)
}
