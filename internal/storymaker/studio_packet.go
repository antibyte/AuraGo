package storymaker

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"math"
	"time"
)

const (
	packetNoVoiceNote = "No voice is ready, so viewers may read instead of listen. Still write the narration, and add one short show beat with text in each scene."

	packetWordsPerSecond = 2.3
	packetWordsPerScene  = 19
	packetMinScenes      = 2
	packetMaxScenes      = 24
	packetAdviceLimit    = 3
	packetNarrationRunes = 120
)

var packetTemplates = studioTemplates

// packetState reads the session fields of the packet. It takes s.mu and releases it before it returns,
// so Packet can call Check and Progress, which lock.
func (s *Studio) packetState() (phase, sceneID string, job StudioJob, deps StudioDeps) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.phase, s.sceneID, s.job, s.deps
}

// Packet carries the persisted brief and creative choices. The server adds
// the current request or revision scope. Compact fill and check omit the full story.
func (s *Studio) Packet(ctx context.Context, compact bool) (map[string]any, error) {
	phase, sceneID, job, deps := s.packetState()
	story, err := packetStory(ctx, deps, job.ProjectID)
	if err != nil {
		return nil, err
	}
	free := EffectiveMode(job.Mode) == ModeFree
	packet := map[string]any{
		"phase":           phase,
		"language":        job.Language,
		"aspect":          story.Format.Aspect,
		"voice_available": job.VoiceAvailable,
		"budget":          packetBudget(ctx, phase),
	}
	if err := s.addProjectContext(ctx, packet, story, sceneID); err != nil {
		return nil, err
	}
	switch phase {
	case PhaseOutline:
		packet["audience"] = job.Audience
		packet["target_seconds"] = job.TargetSeconds
		packet["target_words"] = int(math.Round(float64(job.TargetSeconds) * packetWordsPerSecond))
		packet["suggested_scenes"] = packetSuggestedScenes(job.TargetSeconds)
		packet["templates"] = packetTemplates
		if !free {
			packet["environments"] = deps.Catalog.Names("environment")
			packet["environment_guide"] = packetEnvironmentGuide(deps.Catalog)
		}
	case PhaseCast:
		packet["story"] = packetSummary(story)
		packet["characters"] = deps.Catalog.Names("character")
		packet["environments"] = deps.Catalog.Names("environment")
		packet["environment_guide"] = packetEnvironmentGuide(deps.Catalog)
		packet["style_options"] = map[string]any{
			"rhythms":  []string{"calm", "standard", "lively"},
			"palettes": deps.Catalog.Names("palette"),
			"auto_sfx": true,
		}
		if !compact {
			packet["character_looks"] = packetCharacterLooks(deps.Catalog)
		}
	case PhaseFill:
		fill := packetFill
		if free {
			fill = packetFreeFill
		}
		if err := fill(ctx, packet, story, sceneID, job, deps); err != nil {
			return nil, err
		}
		if !compact {
			packet["story"] = packetSummaryFor(story, job.Mode)
		}
	case PhaseCheck:
		report, err := s.Check(ctx)
		if err != nil {
			return nil, err
		}
		packet["total_seconds"] = report.TotalSeconds
		packet["compile"] = report.Compile
		packet["rounds_left"] = report.RoundsLeft
		packet["timing"] = timingRows(report.Scenes)
		packet["issues"] = append([]Issue{}, CapIssues(report.Issues, MaxModelIssues)...)
		packet["advice"] = append([]Issue{}, CapIssues(report.Advice, packetAdviceLimit)...)
		if !free {
			packet["cast"] = packetCast(story)
			packet["environments"] = packetEnvironments(deps.Catalog)
		}
		if !compact {
			packet["story"] = packetSummaryFor(story, job.Mode)
		}
	case PhaseRevise:
		progress, err := s.Progress(ctx)
		if err != nil {
			return nil, err
		}
		packet["story"] = packetSummaryFor(story, job.Mode)
		packet["unfilled"] = append(append([]string{}, progress.Unfilled...), packet["pending_boards"].([]string)...)
		packet["issues"] = packetIssues(story, deps, "", job.Mode)
		if !free {
			packet["cast"] = packetCast(story)
			packet["environments"] = packetEnvironments(deps.Catalog)
		}
	default:
		return nil, fmt.Errorf("storymaker: a packet needs a known phase, not %q", phase)
	}
	return packet, nil
}

// packetFillExample is the worked example of a fill scene. It is built from the scene's own direction (environment,
// framing, actor, spots, pose, gesture, entry), so it can never contradict it and every scene gets a different one. It
// names the direction's actor, or the first cast member, and leaves the actor and the gesture out when there is no cast.
// With a suggested block (see SuggestedBlock) the show beat is that block at the board and the gesture points at it.
func packetFillExample(cast []CastMember, dir SceneDirection, block, language string) map[string]any {
	environment := dir.Environment
	if environment == "" {
		environment = "env.office"
	}
	prop := dir.HeroProp
	if prop == "" {
		prop = "prop.lock"
	}
	propAt, entry := dir.PropAt, dir.Entry
	if propAt == "" {
		propAt = "right"
	}
	if entry == "" {
		entry = "pop"
	}
	example := map[string]any{
		"narration":   exampleText(language, "Eine Firewall prüft jedes Paket am Eingang.", "The Firewall checks every packet at the entrance."),
		"environment": environment,
		"transition":  "wipe",
	}
	if dir.Framing != "" && dir.Framing != "wide" {
		example["camera"] = map[string]any{"framing": dir.Framing}
	}
	beats := []any{map[string]any{"do": "show", "item": prop, "at": propAt, "entry": entry, "cue_phrase": "Firewall"}}
	blockBeat := packetBlockBeat(block, language)
	if blockBeat != nil {
		beats[0] = blockBeat
	}
	if len(cast) > 0 {
		who := cast[0].ID
		if dir.Actor != "" {
			who = dir.Actor
		}
		actorAt, pose, gesture := dir.ActorAt, dir.Pose, dir.Gesture
		if actorAt == "" {
			actorAt = "left"
		}
		if pose == "" {
			pose = "present"
		}
		if gesture == "" {
			gesture = "present"
		}
		example["speaker"] = who
		example["actors"] = []any{map[string]any{"cast": who, "at": actorAt, "pose": pose, "expression": "neutral"}}
		gestureBeat := map[string]any{"do": "gesture", "who": who, "gesture": gesture, "with": "prev"}
		if blockBeat != nil {
			gestureBeat["gesture"], gestureBeat["target"] = "point", "board"
		}
		beats = append(beats, gestureBeat)
	}
	example["beats"] = beats
	return example
}

// exampleText picks the German text of a worked example for a German job and the English one for every other language.
func exampleText(language, de, en string) string {
	if LanguageBase(language) == "de" {
		return de
	}
	return en
}

// packetBlockBeat is the show beat of the worked example for a suggested block, nil for none. Nodes carry a label only: the
// compact story schema has no compare points and no chart title.
func packetBlockBeat(block, language string) map[string]any {
	t := func(de, en string) string { return exampleText(language, de, en) }
	node := func(id, label string) map[string]any { return map[string]any{"id": id, "label": label} }
	diagram := func(layout string, nodes ...map[string]any) map[string]any {
		return map[string]any{"do": "show", "diagram": map[string]any{"layout": layout, "nodes": nodes}, "at": "board", "entry": "draw", "cue_phrase": "Firewall"}
	}
	switch block {
	case "flow":
		return diagram("flow", node("in", t("Paket", "Packet")), node("fw", "Firewall"), node("net", t("Netz", "Network")))
	case "cycle":
		return diagram("cycle", node("scan", t("Prüfen", "Check")), node("learn", t("Lernen", "Learn")), node("block", t("Sperren", "Block")))
	case "stack":
		return diagram("stack", node("app", t("Anwendung", "Application")), node("fw", "Firewall"), node("net", t("Netz", "Network")))
	case "compare":
		return diagram("compare", node("old", t("Ohne", "Without")), node("new", t("Mit Firewall", "With a firewall")))
	case "chart":
		return map[string]any{"do": "show", "chart": "bar", "data": map[string]any{"labels": []string{t("Erlaubt", "Allowed"), t("Blockiert", "Blocked")}, "values": []int{70, 30}, "unit": "%"}, "at": "board", "entry": "fade", "cue_phrase": "Firewall"}
	}
	return nil
}

// packetFill adds the fields of one scene's fill loop.
func packetFill(ctx context.Context, packet map[string]any, story *Story, sceneID string, job StudioJob, deps StudioDeps) error {
	index := -1
	for i := range story.Scenes {
		if story.Scenes[i].ID == sceneID {
			index = i
			break
		}
	}
	if index < 0 {
		return fmt.Errorf("storymaker: the scene %q is not in the story", clip(sceneID, 40))
	}
	project, err := deps.Projects.Get(ctx, job.ProjectID)
	if err != nil {
		return err
	}
	sc := &story.Scenes[index]
	packet["scene"] = map[string]any{
		"id":          sc.ID,
		"index":       index + 1,
		"total":       len(story.Scenes),
		"narration":   sc.Narration,
		"words":       WordCount(StripMarkers(sc.Narration)),
		"word_budget": packetWordBudget(project.Template, job.TargetSeconds, len(story.Scenes)),
	}
	packetPlan(packet, project, sc.ID)
	if index > 0 {
		packet["previous_environment"] = story.Scenes[index-1].Environment
		packet["previous_scene"] = packetPreviousScene(&story.Scenes[index-1])
		if entries := packetUsedEntries(story.Scenes[:index]); len(entries) > 0 {
			packet["used_entries"] = entries
		}
	}
	if index+1 < len(story.Scenes) {
		next := &story.Scenes[index+1]
		packet["next_scene"] = map[string]any{
			"id":        next.ID,
			"narration": clip(StripMarkers(next.Narration), packetNarrationRunes),
		}
	}
	props := packetSuggestedProps(deps.Catalog, project.Plan.Visual[sc.ID])
	if len(props) == 0 {
		props = packetSuggestedProps(deps.Catalog, sc.Narration)
	}
	if len(props) > 0 {
		packet["suggested_props"] = props
	}
	packet["cast"] = packetCast(story)
	packet["environments"] = packetEnvironments(deps.Catalog)
	packet["open_issues"] = packetIssues(story, deps, sc.ID, job.Mode)
	direction := DirectionPlan(story, project.Template, deps.Catalog)[index]
	if len(props) > 0 && sc.Kind != "code" {
		direction.HeroProp = props[0]
	}
	if framing := intentFraming(project.Intents[sc.ID]); framing != "" {
		direction.Framing = framing // the outline's camera word beats the role; DirectionPlan and the craft lint keep the role plan
	}
	dirPacket := direction.packet()
	if block := SuggestedBlock(sc.Narration, job.Language); block != "" {
		dirPacket["suggested_block"] = block
	}
	packet["direction"] = dirPacket
	packet["example"] = packetFillExample(story.Cast, direction, SuggestedBlock(sc.Narration, job.Language), job.Language)
	if !job.VoiceAvailable && !job.Silent {
		packet["note"] = packetNoVoiceNote
	}
	return nil
}

// packetPlan adds the plan of the outline: the logline at the top level and the intent of this scene. Both are left out when the
// outline gave none, so a project without a plan gets the packet it always had.
func packetPlan(packet map[string]any, project Project, sceneID string) {
	if project.Logline != "" {
		packet["logline"] = project.Logline
	}
	if intent := project.Intents[sceneID]; intent != "" {
		if scene, ok := packet["scene"].(map[string]any); ok {
			scene["intent"] = intent
		}
	}
}

const packetFreeNoVoiceNote = "No voice is ready, so viewers may read instead of listen. Still write the narration, and draw one short text line in each scene."

// packetFreeFill adds the fields of one scene's fill loop in a free project: the narration and its neighbours. There is no
// environment, cast, prop or direction, because the scene's code draws everything.
func packetFreeFill(ctx context.Context, packet map[string]any, story *Story, sceneID string, job StudioJob, deps StudioDeps) error {
	index := -1
	for i := range story.Scenes {
		if story.Scenes[i].ID == sceneID {
			index = i
			break
		}
	}
	if index < 0 {
		return fmt.Errorf("storymaker: the scene %q is not in the story", clip(sceneID, 40))
	}
	project, err := deps.Projects.Get(ctx, job.ProjectID)
	if err != nil {
		return err
	}
	sc := &story.Scenes[index]
	packet["scene"] = map[string]any{
		"id":          sc.ID,
		"index":       index + 1,
		"total":       len(story.Scenes),
		"narration":   sc.Narration,
		"words":       WordCount(StripMarkers(sc.Narration)),
		"word_budget": packetWordBudget(project.Template, job.TargetSeconds, len(story.Scenes)),
	}
	packetPlan(packet, project, sc.ID)
	if index > 0 {
		prev := &story.Scenes[index-1]
		packet["previous_scene"] = map[string]any{
			"id":        prev.ID,
			"narration": clip(StripMarkers(prev.Narration), packetNarrationRunes),
			"drawn":     prev.Kind == "code",
		}
	}
	if index+1 < len(story.Scenes) {
		next := &story.Scenes[index+1]
		packet["next_scene"] = map[string]any{
			"id":        next.ID,
			"narration": clip(StripMarkers(next.Narration), packetNarrationRunes),
		}
	}
	packet["max_code_bytes"] = StudioCodeBytes
	if block := SuggestedBlock(sc.Narration, job.Language); block != "" {
		packet["suggested_block"] = block
	}
	packet["open_issues"] = packetIssues(story, deps, sc.ID, job.Mode)
	codeRev := MustNotExist
	if _, etag, err := deps.Projects.LoadCodeSource(ctx, job.ProjectID, sceneID); err == nil {
		codeRev = studioRev(etag)
	} else if !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	box := SafeBoxFor(story.Format.Aspect)
	var tokens map[string]string
	paletteName := story.Style.Palette
	if paletteName == "" {
		paletteName = DefaultPalette // ApplyDefaults has not run on a story that never named one
	}
	if deps.Catalog != nil {
		// Catalog.Palettes is not filled by LoadCatalog; the palette entry keeps its manifest row.
		if e, ok := deps.Catalog.Lookup("palette." + paletteName); ok {
			var p Palette
			if json.Unmarshal(e.raw, &p) == nil {
				tokens = p.Tokens
			}
		}
	}
	packet["code_rev"] = codeRev
	packet["safe_box"] = box
	packet["api_card"] = FreeAPICard(tokens, box)
	packet["next"] = `put_code with expected_rev = code_rev and data.source (get_code only to read a saved source or after rev_mismatch), then put_scene with data {"kind":"code"}`
	if !job.VoiceAvailable && !job.Silent {
		packet["note"] = packetFreeNoVoiceNote
	}
	return nil
}

// packetSummaryFor is packetSummary for the mode of the project. A free project has no environment to name: the default that
// ApplyDefaults writes into each scene is not drawn.
func packetSummaryFor(story *Story, mode string) map[string]any {
	out := packetSummary(story)
	if EffectiveMode(mode) == ModeFree {
		for _, row := range out["scenes"].([]map[string]any) {
			delete(row, "environment")
		}
	}
	return out
}

func packetCharacterLooks(cat *Catalog) []map[string]any {
	if cat == nil {
		return nil
	}
	ids := cat.Names("character")
	out := make([]map[string]any, 0, len(ids))
	for _, id := range ids {
		e, ok := cat.Lookup(id)
		if !ok {
			continue
		}
		row := map[string]any{"id": e.ID, "name": e.Name}
		for _, k := range []string{"body", "hair", "outfit", "glasses"} {
			if v := e.Params[k]; v != "" && v != "none" {
				row[k] = v
			}
		}
		out = append(out, row)
	}
	return out
}

func packetPreviousScene(sc *Scene) map[string]any {
	if sc == nil {
		return nil
	}
	actors := make([]map[string]any, 0, len(sc.Actors))
	for _, a := range sc.Actors {
		row := map[string]any{"cast": a.Cast}
		if a.At != nil {
			row["at"] = a.At.String()
		}
		if a.Pose != "" {
			row["pose"] = a.Pose
		}
		if a.Expression != "" {
			row["expression"] = a.Expression
		}
		actors = append(actors, row)
	}
	var shown []string
	for _, p := range sc.Props {
		if p.Item != "" {
			shown = append(shown, p.Item)
		}
	}
	for _, b := range sc.Beats {
		if b.Do == "show" {
			if b.Item != "" {
				shown = append(shown, b.Item)
			} else if b.Text != "" {
				shown = append(shown, "text:"+clip(b.Text, 24))
			}
		}
	}
	out := map[string]any{
		"id":          sc.ID,
		"environment": sc.Environment,
		"narration":   clip(StripMarkers(sc.Narration), packetNarrationRunes),
		"transition":  sc.Transition,
		"actors":      actors,
	}
	if sc.Speaker != "" {
		out["speaker"] = sc.Speaker
	}
	if len(shown) > 0 {
		out["shown_items"] = shown
	}
	return out
}

func packetUsedEntries(scenes []Scene) []string {
	var out []string
	for i := range scenes {
		for _, b := range scenes[i].Beats {
			if b.Do == "show" && b.Entry != "" && b.Entry != "none" {
				out = append(out, b.Entry)
			}
		}
	}
	if len(out) > 6 {
		out = out[len(out)-6:]
	}
	return out
}

func packetSuggestedProps(cat *Catalog, narration string) []string {
	if cat == nil {
		return nil
	}
	return relevantProps(cat, StripMarkers(narration))
}

func packetStory(ctx context.Context, deps StudioDeps, projectID string) (*Story, error) {
	data, _, err := deps.Projects.LoadStory(ctx, projectID)
	if err != nil {
		return nil, err
	}
	story, _, err := DecodeStory(data, deps.Limits)
	if err != nil {
		return nil, err
	}
	ApplyDefaults(&story)
	ApplyPhononVoices(&story, deps.Catalog)
	return &story, nil
}

// packetBudget gives the limits of decision 14. The time left comes from the job's deadline. corrections_left is the
// limit of a fresh scene, and each put_scene and patch_scene answer carries the exact count.
func packetBudget(ctx context.Context, phase string) map[string]any {
	budget := map[string]any{}
	switch phase {
	case PhaseOutline:
		budget["tool_calls"] = 6
	case PhaseCast:
		budget["tool_calls"] = 12
	case PhaseFill:
		budget["tool_calls"] = 10
		budget["corrections_left"] = StudioSceneChargedLimit
	case PhaseCheck:
		budget["tool_calls"] = 20
		budget["corrections_left"] = StudioSceneChargedLimit
	case PhaseRevise:
		budget["tool_calls"] = 30
		budget["corrections_left"] = StudioSceneChargedLimit
	}
	if deadline, ok := ctx.Deadline(); ok {
		budget["seconds_left"] = max(0, int(time.Until(deadline).Seconds()))
	}
	return budget
}

func packetSuggestedScenes(targetSeconds int) int {
	scenes := int(math.Round(float64(targetSeconds) * packetWordsPerSecond / packetWordsPerScene))
	return max(packetMinScenes, min(packetMaxScenes, scenes))
}

// packetWordBudget is 19 for product and concept explainers, else the target words split over the scenes.
func packetWordBudget(template string, targetSeconds, scenes int) int {
	if template == "product_explainer" || template == "concept_explainer" || targetSeconds <= 0 || scenes <= 0 {
		return packetWordsPerScene
	}
	return int(math.Round(float64(targetSeconds) * packetWordsPerSecond / float64(scenes)))
}

func packetCast(story *Story) []map[string]any {
	out := make([]map[string]any, 0, len(story.Cast))
	for _, member := range story.Cast {
		out = append(out, map[string]any{"id": member.ID, "name": member.Name, "character": member.Character})
	}
	return out
}

func packetEnvironments(cat *Catalog) []map[string]any {
	ids := cat.Names("environment")
	out := make([]map[string]any, 0, len(ids))
	for _, id := range ids {
		row := map[string]any{"id": id, "spots": cat.SpotNames(id)}
		if about := environmentAbout(id); about != "" {
			row["about"] = about
		}
		out = append(out, row)
	}
	return out
}

// packetEnvironmentGuide lists what each environment is for, without the spots. The outline and cast packets carry it
// next to the plain list of names.
func packetEnvironmentGuide(cat *Catalog) []map[string]any {
	ids := cat.Names("environment")
	out := make([]map[string]any, 0, len(ids))
	for _, id := range ids {
		if about := environmentAbout(id); about != "" {
			out = append(out, map[string]any{"id": id, "about": about})
		}
	}
	return out
}

func packetSummary(story *Story) map[string]any {
	scenes := make([]map[string]any, 0, len(story.Scenes))
	total := 0
	for i := range story.Scenes {
		sc := &story.Scenes[i]
		plain := StripMarkers(sc.Narration)
		words := WordCount(plain)
		total += words
		scenes = append(scenes, map[string]any{
			"id":          sc.ID,
			"environment": sc.Environment,
			"narration":   clip(plain, packetNarrationRunes),
			"words":       words,
			"filled":      sc.Kind == "code" || len(sc.Actors) > 0 || len(sc.Props) > 0 || len(sc.Beats) > 0,
		})
	}
	return map[string]any{"title": story.Title, "scenes": scenes, "total_words": total}
}

// packetIssues lists the validation errors and the over_budget lint, for one scene or, with sceneID "", for the story.
// It starts no browser. scene_unfilled stays out: a fill packet is that scene's task, and a revise packet has unfilled.
func packetIssues(story *Story, deps StudioDeps, sceneID, mode string) []Issue {
	all := append(Validate(story, deps.Catalog, deps.Limits), LintForJobMode(story, mode)...)
	out := []Issue{}
	for _, is := range all {
		if is.Code == CodeSceneUnfilled || (is.Severity != SeverityError && is.Code != CodeOverBudget) {
			continue
		}
		if sceneID == "" || is.SceneID == sceneID {
			out = append(out, is)
		}
	}
	return CapIssues(out, MaxModelIssues)
}
