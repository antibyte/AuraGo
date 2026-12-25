package storymaker

import (
	"context"
	"encoding/json"
	"sort"
	"strings"
)

const (
	catalogVoiceKind          = "voice"
	catalogMissNextAction     = "Search a concrete English concept or synonym in the appropriate kind. Use an alternative only when its meaning fits; never invent an ID."
	catalogPropMissNextAction = "Search one concrete English synonym with kind prop. If no asset fits, read storymaker_catalog reference topic code, then create the missing motif as SVG paths with g.path and combine it with fitting catalog props. Use get_code, put_code and put_scene kind code as documented. Keep speaking-actor scenes and their lip-sync; use off-screen narration for custom illustration scenes. Alternatives are spelling suggestions, not semantic matches."
	catalogFreeMissNextAction = "No icon matches. Search one concrete English word with kind icon, or draw the motif with g.path."
	catalogKindList           = "character, prop, environment, pose, gesture, expression, transition, text_style, sfx, icon or voice"
)

// catalogModelKinds are the kinds a miss may suggest when the call named no kind.
var catalogModelKinds = nameSet("character", "prop", "environment", "pose", "gesture", "expression", "transition", "text_style", "sfx")

type catalogHit struct {
	ID           string          `json:"id"`
	Kind         string          `json:"kind"`
	Tags         []string        `json:"tags"`
	UsageExample json.RawMessage `json:"usage_example,omitempty"`
	Spots        []string        `json:"spots,omitempty"`
	Variants     []string        `json:"variants,omitempty"`
	Fit          string          `json:"fit,omitempty"`
	Thumbnail    bool            `json:"thumbnail,omitempty"`
	Animated     bool            `json:"animated,omitempty"`
	Loop         bool            `json:"loop,omitempty"`
	DurationMS   float64         `json:"duration_ms,omitempty"`
}

type catalogVoiceHit struct {
	Provider  string   `json:"provider"`
	Voice     string   `json:"voice"`
	Languages []string `json:"languages"`
	Gender    string   `json:"gender,omitempty"`
}

type catalogVoiceRow struct {
	hit  catalogVoiceHit
	rank int
	text string
}

func init() {
	registerStudioOp(ToolCatalog, "search", studioCatalogOp("search"))
	registerStudioOp(ToolCatalog, "describe", studioCatalogOp("describe"))
}

// studioCatalogOp returns the handler of one storymaker_catalog operation. Studio.Call has checked
// the phase and the read-only gate.
func studioCatalogOp(op string) studioOp {
	return func(ctx context.Context, s *Studio, args map[string]any) StudioResult {
		return s.runCatalog(ctx, op, args)
	}
}

// runCatalog answers a search or describe call.
func (s *Studio) runCatalog(ctx context.Context, op string, args map[string]any) StudioResult {
	query := catalogOpArg(args, "query")
	id := catalogOpArg(args, "id")
	rawKind := catalogOpArg(args, "kind")
	if s.freeMode() {
		rawKind = "icon" // a free project has no other catalog assets
	}
	if strings.EqualFold(rawKind, catalogVoiceKind) {
		return s.catalogVoiceSearch(ctx, op, query, id, catalogOpLimit(args))
	}
	kind := NormalizeKind(rawKind)
	if rawKind != "" && kind == "" {
		return catalogOpRefused(op, "This kind does not exist.", "Use kind "+catalogKindList+".")
	}
	if op == "describe" {
		target := id
		if target == "" {
			target = query
		}
		return s.catalogDescribe(target, kind)
	}
	if args["subjects"] != nil && !s.freeMode() {
		return s.catalogSubjects(args, kind)
	}
	if query == "" {
		query = id
	}
	hits := s.deps.Catalog.Search(query, kind, catalogOpLimit(args))
	if len(hits) == 0 {
		return s.catalogMiss(op, query, kind)
	}
	results := make([]catalogHit, 0, len(hits))
	for _, e := range hits {
		hit := s.catalogHitOf(e)
		if images, _ := args["thumbnails"].(bool); images && len(results) < 3 {
			hit.Thumbnail = s.catalogThumb(e)
		}
		results = append(results, hit)
	}
	return catalogOpAnswer(op, "ok", map[string]any{"results": results})
}

// freeMode reports whether the job is a free project.
func (s *Studio) freeMode() bool { return EffectiveMode(s.job.Mode) == ModeFree }

// subjects keeps separate objects from competing for the same result slots.
func (s *Studio) catalogSubjects(args map[string]any, kind string) StudioResult {
	raw, _ := json.Marshal(args["subjects"])
	var terms []string
	if json.Unmarshal(raw, &terms) != nil || len(terms) == 0 || len(terms) > 4 {
		return catalogOpRefused("search", "Use one to four subjects.", "Each subject is a short phrase.")
	}
	groups := []map[string]any{}
	images, _ := args["thumbnails"].(bool)
	for _, term := range terms {
		term = strings.TrimSpace(term)
		if term == "" || runeLen(term) > 60 {
			return catalogOpRefused("search", "Invalid subject.", "Use a phrase of 1 to 60 characters.")
		}
		hits := []catalogHit{}
		for _, e := range s.deps.Catalog.Search(term, kind, 12) {
			fit := "exact"
			for _, w := range strings.Fields(strings.ToLower(term)) {
				if termScore(e, w) < 4 && !containsName(strings.Split(strings.ToLower(e.ID), "-"), w) && !strings.HasSuffix(e.ID, "."+w) {
					fit = ""
					break
				}
			}
			if fit == "" {
				continue
			}
			hit := s.catalogHitOf(e)
			hit.Fit = fit
			if len(hits) == 0 && images {
				hit.Thumbnail = s.catalogThumb(e)
			}
			hits = append(hits, hit)
			if len(hits) >= 3 {
				break
			}
		}
		groups = append(groups, map[string]any{"subject": term, "results": hits})
	}
	return catalogOpAnswer("search", "ok", map[string]any{"subjects": groups})
}

func (s *Studio) catalogThumb(e Entry) bool {
	if s.deps.Thumbnail == nil || s.deps.Screenshot == nil || s.thumbnails >= 12 || e.Thumb == "" {
		return false
	}
	if image, ok := s.deps.Thumbnail(e); ok {
		s.pendingImages = append(s.pendingImages, image)
		s.thumbnails++
		return true
	}
	return false
}

func (s *Studio) catalogDescribe(target, kind string) StudioResult {
	const op = "describe"
	if ic, ok := s.deps.Catalog.Icon(target); ok && (kind == "" || kind == "icon") {
		return catalogOpAnswer(op, "ok", map[string]any{"entry": s.catalogHitOf(iconEntry(ic))})
	}
	if ic, ok := s.deps.Catalog.Icon("icon." + target); ok && kind == "icon" {
		return catalogOpAnswer(op, "ok", map[string]any{"entry": s.catalogHitOf(iconEntry(ic))})
	}
	entry, found := s.deps.Catalog.Lookup(target)
	if !found && kind != "" {
		entry, found = s.deps.Catalog.Lookup(kindPrefixes[kind] + target)
	}
	if !found {
		return s.catalogMiss(op, target, kind)
	}
	return catalogOpAnswer(op, "ok", map[string]any{"entry": s.catalogHitOf(entry)})
}

func (s *Studio) catalogHitOf(e Entry) catalogHit {
	hit := catalogHit{ID: e.ID, Kind: e.Kind, Tags: e.Tags, UsageExample: e.UsageExample, Animated: e.Animated, Loop: e.Loop}
	if len(e.Takes) == 1 {
		hit.DurationMS = e.Takes[0].DurMS
	}
	if e.Kind == "icon" {
		hit.UsageExample = iconUsageExample(e.ID)
		if s.freeMode() {
			hit.UsageExample = iconFreeUsageExample(e.ID)
		}
	}
	if hit.Tags == nil {
		hit.Tags = []string{}
	}
	if e.Kind == "environment" {
		hit.Spots = s.deps.Catalog.SpotNames(e.ID)
		hit.Variants = s.deps.Catalog.Variants(e.ID)
	}
	return hit
}

func (s *Studio) catalogMiss(op, query, kind string) StudioResult {
	nextAction := catalogMissNextAction
	if kind == "prop" || (kind == "" && strings.HasPrefix(query, "prop.")) {
		nextAction = catalogPropMissNextAction
		switch s.phase {
		case PhaseCast:
			nextAction = "Search one concrete English synonym or leave the motif for fill, where the author can draw SVG paths with g.path or reuse a project drawing."
		case PhaseCheck:
			nextAction = "Search one concrete synonym or patch the scene using existing assets. For a code scene, read reference topic code and use get_code and put_code."
		case PhaseFill, PhaseRevise:
			nextAction += " A reusable put_drawing icon can also share the stage with an actor."
		}
	}
	if s.freeMode() {
		nextAction = catalogFreeMissNextAction
	}
	var pool []string
	if s.deps.Catalog != nil {
		for _, e := range s.deps.Catalog.Entries() {
			if e.Kind == kind || (kind == "" && catalogModelKinds[e.Kind]) {
				pool = append(pool, e.ID)
			}
		}
		if kind == "icon" {
			pool = s.deps.Catalog.IconIDs()
		}
	}
	return catalogOpAnswer(op, "ok", map[string]any{
		"results": []catalogHit{}, "alternatives": closestNames(query, pool, 5), "next_action": nextAction,
	})
}

// catalogVoiceSearch lists ready voices: the active provider first, inside that voices of the job
// language first. Query terms filter on provider, voice, name, gender and language.
func (s *Studio) catalogVoiceSearch(ctx context.Context, op, query, id string, limit int) StudioResult {
	var providers []VoiceProvider
	if s.deps.Voices != nil {
		providers = s.deps.Voices(ctx)
	}
	base := LanguageBase(s.job.Language)
	var rows []catalogVoiceRow
	add := func(p *VoiceProvider, voice, name, gender string, languages []string) {
		rank := 2
		if p.Active {
			rank = 0
		}
		if !catalogSpeaks(languages, base) {
			rank++
		}
		id := NormalizeProvider(p.ID)
		text := strings.ToLower(strings.Join(append([]string{id, voice, name, gender}, languages...), " "))
		rows = append(rows, catalogVoiceRow{
			hit:  catalogVoiceHit{Provider: id, Voice: voice, Languages: append([]string{}, languages...), Gender: gender},
			rank: rank, text: text,
		})
	}
	for i := range providers {
		p := &providers[i]
		if !p.Ready || (!p.FreeText && len(p.Voices) == 0) {
			continue
		}
		if len(p.Voices) == 0 {
			add(p, p.DefaultVoice, "", "", p.Languages)
			continue
		}
		for _, o := range p.Voices {
			if o.Installed != nil && !*o.Installed {
				continue
			}
			languages := p.Languages
			if o.Language != "" {
				languages = []string{o.Language}
			}
			add(p, o.ID, o.Name, o.Gender, languages)
		}
	}
	sort.SliceStable(rows, func(i, j int) bool { return rows[i].rank < rows[j].rank })
	if id != "" {
		// A voice id (alone or as provider/voice) names one voice: answer with that entry.
		var voiceIDs []string
		for _, row := range rows {
			if strings.EqualFold(row.hit.Voice, id) || strings.EqualFold(row.hit.Provider+"/"+row.hit.Voice, id) {
				return catalogOpAnswer(op, "ok", map[string]any{"entry": row.hit})
			}
			voiceIDs = append(voiceIDs, row.hit.Voice)
		}
		return catalogOpAnswer(op, "ok", map[string]any{
			"results": []catalogVoiceHit{}, "alternatives": closestNames(id, voiceIDs, 5),
			"next_action": "No voice has this id. Search with kind voice, or leave the voice as it is.",
		})
	}
	terms := strings.Fields(strings.ToLower(query))
	results := []catalogVoiceHit{}
	for _, row := range rows {
		if len(results) == limit {
			break
		}
		matches := true
		for _, term := range terms {
			matches = matches && strings.Contains(row.text, term)
		}
		if matches {
			results = append(results, row.hit)
		}
	}
	body := map[string]any{"results": results}
	if len(results) == 0 {
		body["next_action"] = "No voice fits. Leave the voice as it is."
	}
	return catalogOpAnswer(op, "ok", body)
}

func catalogSpeaks(languages []string, base string) bool {
	if base == "" {
		return true
	}
	for _, language := range languages {
		if language == "*" || LanguageBase(language) == base {
			return true
		}
	}
	return false
}

func catalogOpArg(args map[string]any, key string) string {
	value, _ := args[key].(string)
	return strings.TrimSpace(value)
}

func catalogOpLimit(args map[string]any) int {
	limit := 0
	switch v := args["limit"].(type) {
	case float64:
		limit = int(v)
	case int:
		limit = v
	}
	if limit <= 0 {
		return defaultSearchLimit
	}
	return min(limit, maxSearchLimit)
}

func catalogOpAnswer(op, status string, body map[string]any) StudioResult {
	body["status"] = status
	data, err := json.Marshal(body)
	if err != nil {
		status = "refused"
		data = []byte(`{"status":"refused","code":"invalid_data","message":"The answer could not be encoded."}`)
	}
	return StudioResult{JSON: data, Status: status, Operation: op}
}

func catalogOpRefused(op, message, next string) StudioResult {
	return catalogOpAnswer(op, "refused", map[string]any{"code": "invalid_data", "message": message, "next_action": next})
}
