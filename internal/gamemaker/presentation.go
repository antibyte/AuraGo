package gamemaker

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"
)

const EffectsPackID = "aurago-effects"
const SoundsPackID = "aurago-sounds"
const PresentationVersion = "1.0.0"
const soundsPackVersion = "1.1.0"

const presentationSoundEvents = "step jump land shot reload hit damage death respawn pickup win lose splash interact engine ui ambient"

// The presentation wiring guides ship with the phaser/three framework
// references; the per-asset snippets come from describe_asset/import_pack.
const presentationKeepConnected = `- Keep src/presentation.json connected and keep the feedback/update/dispose hooks. Never null the config or controller and never remove requested effects or sounds to fix an unrelated gameplay error; imported files alone enable nothing.
- Use exact catalog IDs from search_assets(asset_kind="effect" or "audio") and describe_asset; never invent them. At most one atmosphere: environment holds one catalog environment entry; individual presets go in effects, not environment.
- Controller: event(name, position, normal, material), set(id, parameters), emit(id, {position, normal}), applyObject(object, 'hologram'|'dissolve'|'hit-flash'), setEnvironment(atmosphereID), setPaused(bool), setActive(bool), reset(), dispose(). Use describe_asset defaults; never invent parameters.
- Sound bindings map gameplay events to sound IDs: {event:"shot",sound:"rifle"}; supported events: ` + presentationSoundEvents + `. Event names and sound IDs differ: {event:"win",sound:"victory"}, {event:"lose",sound:"defeat"}. Keep each event/sound pair once.
- Audio unlocks on real interaction: presentation.audio.play(id, {position}), setRoom('outside'|'small-room'|'hall'), setVolume(0..1), setMuted(bool); generated music connects through audio.connectMusic(node). Preview and ZIP use identical local files.`

// PresentationGuide2D wires planned presentation into Phaser games.
const PresentationGuide2D = `## Presentation in source
- The installed common.ts already wires src/presentation.json, weather, one audio mixer and update/disposal. Trigger effects and sounds with this.feedback(event, object, material); do not add another animation or audio loop and do not read vendor code.
` + presentationKeepConnected + `
- Games without the helper (legacy only) wire it themselves: import config from './presentation.json' and {createPresentation, createPhaserAdapter} from '../vendor/aurago-effects-2d-1.js'; createPresentation({config, root, adapter: createPhaserAdapter({scene: this, view: 'top' or 'side'})}); call update(dt) in the inherited GameScene lifecycle; no explicit render.`

// PresentationGuide3D wires planned presentation into Three.js games.
const PresentationGuide3D = `## Presentation in source
- The installed common.ts already wires src/presentation.json, weather, one audio mixer and update/disposal. Trigger effects and sounds with api.event(name, point); do not add another animation or audio loop and do not read vendor code.
` + presentationKeepConnected + `
- Free three code wires it itself: import config from './presentation.json' and {createPresentation, createThreeAdapter} from '../vendor/aurago-effects-3d-1.js'; const presentation = createPresentation({config, root, adapter: createThreeAdapter({scene, camera, renderer, sun, ambient})}).
- Then call presentation.registerSurface(mesh, 'ground' or 'roof') for walkable meshes; in the existing loop call presentation.update(dt) and presentation.render() instead of renderer.render; call presentation.event('hit', point, normal, 'metal'|'stone'|'flesh') only on actual contact; call presentation.dispose() on teardown.`

// Presentation contains semantic choices only. The service resolves local files.
type Presentation struct {
	Environment string         `json:"environment,omitempty"`
	Effects     []string       `json:"effects,omitempty"`
	Sounds      []SoundBinding `json:"sounds,omitempty"`
	Quality     string         `json:"quality,omitempty"`
	Version     string         `json:"version,omitempty"`
}
type SoundBinding struct {
	Event string `json:"event"`
	Sound string `json:"sound"`
}
type PresentationAsset struct {
	ID          string          `json:"id"`
	Name        string          `json:"name"`
	Category    string          `json:"category"`
	Description string          `json:"description"`
	Tags        []string        `json:"tags"`
	Dimensions  []string        `json:"dimensions"`
	Defaults    map[string]any  `json:"defaults,omitempty"`
	Effects     []string        `json:"effects,omitempty"`
	Sounds      []string        `json:"sounds,omitempty"`
	Loop        bool            `json:"loop,omitempty"`
	Duration    float64         `json:"duration,omitempty"`
	Gain        float64         `json:"gain,omitempty"`
	Files       []ModelFile     `json:"files"`
	Provenance  json.RawMessage `json:"provenance,omitempty"`
}
type PresentationManifest struct {
	AssetPackSummary
	SchemaVersion int                 `json:"schema_version"`
	Assets        []PresentationAsset `json:"assets"`
}

func presentationPack(id string) bool { return id == EffectsPackID || id == SoundsPackID }

// Audio content can change without changing the plan schema or effect pack.
func presentationPackVersion(id string) string {
	if id == SoundsPackID {
		return soundsPackVersion
	}
	return PresentationVersion
}

func readPresentationPack(id string) (PresentationManifest, error) {
	var m PresentationManifest
	if !presentationPack(id) {
		return m, ErrNotFound
	}
	data, err := assetPackFS.ReadFile("asset_packs/" + id + "/manifest.json")
	if err != nil {
		return m, err
	}
	if err = json.Unmarshal(data, &m); err != nil {
		return m, fmt.Errorf("decode presentation catalog: %w", err)
	}
	if m.ID != id || m.Version != presentationPackVersion(id) {
		return m, fmt.Errorf("invalid presentation catalog version")
	}
	return m, nil
}
func canonicalSoundID(id string) string {
	switch id {
	case "win":
		return "victory"
	case "lose":
		return "defeat"
	default:
		return id
	}
}

func presentationAsset(m PresentationManifest, id string) (PresentationAsset, error) {
	for _, a := range m.Assets {
		if a.ID == id {
			return a, nil
		}
	}
	if m.Kind == "audio" && canonicalSoundID(id) != id {
		return PresentationAsset{}, fmt.Errorf("unknown audio asset %q; use sound:%q (keep event:%q)", id, canonicalSoundID(id), id)
	}
	if m.Kind == "audio" && strings.TrimSpace(id) != "" {
		if matches, err := searchPresentation(id, m.ID, "audio", "", 3); err == nil && len(matches) > 0 {
			ids := make([]string, 0, len(matches))
			for _, match := range matches {
				ids = append(ids, match.AssetID)
			}
			return PresentationAsset{}, fmt.Errorf("unknown audio asset %q; matching catalog sound IDs: %s. Choose one, or search_assets(asset_kind=\"audio\") for another sound", id, strings.Join(ids, ", "))
		}
	}
	return PresentationAsset{}, fmt.Errorf("unknown %s asset %q; use search_assets", m.Kind, id)
}
func bundledPresentationFile(id, filename string) ([]byte, error) {
	m, err := readPresentationPack(id)
	if err != nil {
		return nil, err
	}
	allowed := filename == "manifest.json" || filename == "LICENSE.txt"
	for _, a := range m.Assets {
		for _, f := range a.Files {
			allowed = allowed || f.File == filename
		}
	}
	if !allowed {
		return nil, ErrNotFound
	}
	return assetPackFS.ReadFile("asset_packs/" + id + "/" + filename)
}
func presentationExample(id, asset string) string {
	if id == SoundsPackID {
		if strings.HasPrefix(asset, "ui-") {
			return fmt.Sprintf(`// Optional interface binding {"event":"ui","sound":%q}
// Play this cue on the matching UI action after audio unlock.
presentation.audio.play(%q);`, asset, asset)
		}
		return fmt.Sprintf(`// Bind this sound to a gameplay event: {"event":"hit","sound":%q}; supported events: %s.
// GameScene helper games play bound sounds through this.feedback("hit", object, material);
// custom games call presentation.audio.play(%q,{position:[x,y,z]}).
// Use one presentation controller per game and its existing update/dispose hooks.`, asset, presentationSoundEvents, asset)
	}
	if m, err := readPresentationPack(id); err == nil {
		if a, err := presentationAsset(m, asset); err == nil {
			if a.Category == "environment" {
				return fmt.Sprintf(`// One atmosphere per game (the job's presentation selection or src/presentation.json):
// {environment:%q,quality:"auto"}; the server imports its effects and sounds.
// To switch to this imported atmosphere in an existing controller:
presentation.setEnvironment(%q);`, asset, asset)
			}
			if slices.Contains([]string{"hologram", "dissolve", "hit-flash"}, asset) {
				return fmt.Sprintf(`const release = presentation.applyObject(object, %q); // release() restores the original material.`, asset)
			}
			if a.Category == "impact" || a.Category == "particles" || asset == "water-splash" || asset == "water-ripple" {
				return fmt.Sprintf(`presentation.emit(%q, {position:[x,y,z],normal:[0,1,0]}); // Actual world contact. For continuous fire/smoke/embers/engine-trail use set(id,{position:[x,y,z]}).`, asset)
			}
			defaults, _ := json.Marshal(a.Defaults)
			return fmt.Sprintf(`presentation.set(%q, %s); // Imported preset; update(dt) remains in the existing game loop.`, asset, defaults)
		}
	}
	return "Use describe_asset with an exact catalog ID."
}
func searchPresentation(query, pack, kind, view string, limit int) ([]AssetSearchResult, error) {
	if kind != "effect" && kind != "audio" {
		return nil, fmt.Errorf("asset_kind must be effect or audio")
	}
	if pack == "" {
		if kind == "effect" {
			pack = EffectsPackID
		} else {
			pack = SoundsPackID
		}
	}
	m, err := readPresentationPack(pack)
	if err != nil {
		return nil, err
	}
	if m.Kind != kind {
		return nil, fmt.Errorf("asset_kind does not match pack")
	}
	out := []AssetSearchResult{}
	terms := strings.Fields(strings.ToLower(query))
	if kind == "audio" {
		for i, term := range terms {
			terms[i] = canonicalSoundID(term)
		}
	}
	for _, a := range m.Assets {
		score := 0
		text := strings.ToLower(a.ID + " " + a.Name + " " + a.Description + " " + strings.Join(a.Tags, " "))
		for _, term := range terms {
			if strings.Contains(text, term) {
				score++
			}
		}
		if len(terms) > 0 && score == 0 {
			continue
		}
		out = append(out, AssetSearchResult{Kind: m.Kind, Category: a.Category, Entity: a.ID, AssetID: a.ID, Name: a.Name, Description: a.Description, PackID: m.ID, Version: m.Version, View: view, score: score})
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].score > out[j].score })
	return out[:min(limit, len(out))], nil
}
func resolvePresentation(p *Presentation) ([]PresentationAsset, []PresentationAsset, error) {
	if p == nil {
		return nil, nil, nil
	}
	if p.Version != "" && p.Version != PresentationVersion {
		return nil, nil, fmt.Errorf("presentation.version: unsupported version")
	}
	if p.Quality != "" && !slices.Contains([]string{"auto", "low", "medium", "high"}, p.Quality) {
		return nil, nil, fmt.Errorf("presentation.quality: auto, low, medium or high")
	}
	if len(p.Effects) > 32 || len(p.Sounds) > 40 {
		return nil, nil, fmt.Errorf("presentation: at most 32 effects and 40 sound bindings")
	}
	em, err := readPresentationPack(EffectsPackID)
	if err != nil {
		return nil, nil, err
	}
	sm, err := readPresentationPack(SoundsPackID)
	if err != nil {
		return nil, nil, err
	}
	effects := []PresentationAsset{}
	sounds := []PresentationAsset{}
	seenE := map[string]bool{}
	seenS := map[string]bool{}
	addSound := func(id string) error {
		a, e := presentationAsset(sm, id)
		if e == nil && !seenS[id] {
			seenS[id] = true
			sounds = append(sounds, a)
		}
		return e
	}
	ids := append([]string{}, p.Effects...)
	if p.Environment != "" {
		a, e := presentationAsset(em, p.Environment)
		if e != nil {
			return nil, nil, fmt.Errorf("presentation.environment: unknown atmosphere %q; choose %s or omit environment", p.Environment, presentationAtmospheres(em))
		}
		if a.Category != "environment" {
			return nil, nil, fmt.Errorf("presentation.environment: %q is an effect; put it in presentation.effects instead. Omit environment or choose %s", a.ID, presentationAtmospheres(em))
		}
		effects = append(effects, a)
		seenE[a.ID] = true
		ids = append(a.Effects, ids...)
		for _, id := range a.Sounds {
			if e := addSound(id); e != nil {
				return nil, nil, e
			}
		}
	}
	for _, id := range ids {
		a, e := presentationAsset(em, id)
		if e != nil {
			return nil, nil, e
		}
		if a.Category == "environment" {
			return nil, nil, fmt.Errorf("presentation.effects: put atmosphere %q in presentation.environment instead", a.ID)
		}
		if !seenE[id] {
			seenE[id] = true
			effects = append(effects, a)
		}
	}
	events := map[string]bool{}
	for i, b := range p.Sounds {
		if !slices.Contains(strings.Fields(presentationSoundEvents), b.Event) {
			return nil, nil, fmt.Errorf("presentation.sounds[%d].event: %q is unsupported; choose %s. Event names differ from sound IDs: {event:\"win\",sound:\"victory\"}, {event:\"lose\",sound:\"defeat\"}", i, b.Event, presentationSoundEvents)
		}
		if events[b.Event+":"+b.Sound] {
			return nil, nil, fmt.Errorf("presentation.sounds[%d]: duplicate binding {event:%q,sound:%q}; keep this pair only once", i, b.Event, b.Sound)
		}
		events[b.Event+":"+b.Sound] = true
		if e := addSound(b.Sound); e != nil {
			return nil, nil, fmt.Errorf("presentation.sounds[%d].sound: %w", i, e)
		}
	}
	return effects, sounds, nil
}

func presentationAtmospheres(m PresentationManifest) string {
	ids := []string{}
	for _, a := range m.Assets {
		if a.Category == "environment" {
			ids = append(ids, a.ID)
		}
	}
	return strings.Join(ids, ", ")
}
func presentationConfig(p *Presentation) (string, error) {
	effects, sounds, err := resolvePresentation(p)
	if err != nil {
		return "", err
	}
	if p == nil {
		return "null", nil
	}
	config := map[string]any{"environment": p.Environment, "effects": effects, "sounds": sounds, "bindings": p.Sounds, "quality": p.Quality, "version": PresentationVersion, "base": "assets/builtin/" + SoundsPackID + "/" + soundsPackVersion + "/"}
	b, err := json.Marshal(config)
	return string(b), err
}

// Check the compiled dependency graph, not comments mentioning unused assets.
// Runtime/visual checks still own effect timing and actual event delivery.
func checkPresentationBuild(dir, dimension, metafile string) error {
	data, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(gamePlanPath)))
	if os.IsNotExist(err) {
		return nil // Legacy projects and exported games need no presentation plan.
	}
	var plan GamePlan
	if err != nil {
		return fmt.Errorf("read presentation plan: %w", err)
	}
	if err := json.Unmarshal(data, &plan); err != nil {
		return fmt.Errorf("decode presentation plan: %w", err)
	}
	if plan.Presentation == nil {
		return nil
	}
	effects, sounds, err := resolvePresentation(plan.Presentation)
	if err != nil {
		return err
	}
	if len(effects)+len(sounds) == 0 {
		return nil
	}
	var config struct {
		Environment     string
		Effects, Sounds []PresentationAsset
		Bindings        []SoundBinding
	}
	data, err = os.ReadFile(filepath.Join(dir, "src", "presentation.json"))
	if err != nil || json.Unmarshal(data, &config) != nil || config.Environment != plan.Presentation.Environment {
		return fmt.Errorf("Restore src/presentation.json with the accepted presentation plan; do not disable the requested atmosphere, effects or sounds")
	}
	for _, group := range []struct{ want, got []PresentationAsset }{{effects, config.Effects}, {sounds, config.Sounds}} {
		for _, asset := range group.want {
			if !slices.ContainsFunc(group.got, func(a PresentationAsset) bool { return a.ID == asset.ID }) {
				return fmt.Errorf("Restore planned presentation asset %q in src/presentation.json; do not remove requested effects or sounds to fix gameplay", asset.ID)
			}
		}
	}
	for _, binding := range plan.Presentation.Sounds {
		if !slices.Contains(config.Bindings, binding) {
			return fmt.Errorf("Restore planned sound binding %s -> %s", binding.Event, binding.Sound)
		}
	}
	var meta struct {
		Inputs  map[string]json.RawMessage
		Outputs map[string]struct{ Imports []struct{ Path string } }
	}
	if err := json.Unmarshal([]byte(metafile), &meta); err != nil {
		return fmt.Errorf("decode presentation build graph: %w", err)
	}
	helper := "../vendor/aurago-effects-" + dimension + "-1.js"
	if plan.Template == "voxel" {
		helper = "../vendor/aurago-voxel-1.js"
	}
	for _, output := range meta.Outputs {
		for _, dependency := range output.Imports {
			if dependency.Path == helper && meta.Inputs["src/presentation.json"] != nil {
				return nil
			}
		}
	}
	return fmt.Errorf("Planned presentation is disconnected: import src/presentation.json and %s, retain createPresentation, feedback and update/dispose hooks in common.ts; imported files alone do not enable effects or sounds", helper)
}

// Import both packs in one existing file/ledger transaction, including atmosphere dependencies.
func (s *Service) importPresentation(ctx context.Context, jobID, id string, ids []string) (ImportedAssetPack, error) {
	if len(ids) < 1 || len(ids) > 64 {
		return ImportedAssetPack{}, fmt.Errorf("presentation import requires 1–64 exact asset_ids")
	}
	m, err := readPresentationPack(id)
	if err != nil {
		return ImportedAssetPack{}, err
	}
	effects, sounds := []PresentationAsset{}, []PresentationAsset{}
	for _, aid := range ids {
		a, err := presentationAsset(m, aid)
		if err != nil {
			return ImportedAssetPack{}, err
		}
		if id == SoundsPackID {
			sounds = append(sounds, a)
			continue
		}
		p := &Presentation{Effects: []string{aid}}
		if a.Category == "environment" {
			p.Effects = nil
			p.Environment = aid
		}
		e, v, err := resolvePresentation(p)
		if err != nil {
			return ImportedAssetPack{}, err
		}
		effects = append(effects, e...)
		sounds = append(sounds, v...)
	}
	return s.publishPresentation(ctx, jobID, id, effects, sounds)
}
func (s *Service) publishPresentation(ctx context.Context, jobID, id string, effects, sounds []PresentationAsset) (ImportedAssetPack, error) {
	result := ImportedAssetPack{ID: id, Kind: "effect", Version: presentationPackVersion(id), Manifests: map[string]string{}}
	if id == SoundsPackID {
		result.Kind = "audio"
	}
	stage, err := s.JobDirectory(jobID)
	if err != nil {
		return result, err
	}
	s.buildMu.Lock()
	defer s.buildMu.Unlock()
	wanted := map[string][]byte{}
	for _, group := range []struct {
		id     string
		assets []PresentationAsset
	}{{EffectsPackID, effects}, {SoundsPackID, sounds}} {
		if len(group.assets) == 0 {
			continue
		}
		m, err := readPresentationPack(group.id)
		if err != nil {
			return result, err
		}
		base := group.id + "/" + m.Version + "/"
		wanted[base+"LICENSE.txt"], err = bundledPresentationFile(group.id, "LICENSE.txt")
		if err != nil {
			return result, err
		}
		for _, a := range group.assets {
			name := base + "assets/" + a.ID + ".json"
			if _, ok := wanted[name]; ok {
				continue
			}
			for _, f := range a.Files {
				data, err := bundledPresentationFile(group.id, f.File)
				if err != nil {
					return result, err
				}
				if int64(len(data)) != f.Bytes || sha256Bytes(data) != f.SHA256 {
					return result, fmt.Errorf("presentation integrity mismatch: %s", f.File)
				}
				if int64(len(data)) > s.opts.MaxAssetBytes {
					return result, fmt.Errorf("presentation asset exceeds configured limit")
				}
				wanted[base+f.File] = data
			}
			one := m
			one.Assets = []PresentationAsset{a}
			data, err := json.Marshal(one)
			if err != nil {
				return result, err
			}
			if int64(len(data)) > s.opts.MaxFileBytes {
				return result, fmt.Errorf("presentation metadata exceeds configured limit")
			}
			wanted[name] = data
			key := a.ID
			if group.id != id {
				key = group.id + ":" + a.ID
			}
			result.AssetIDs = append(result.AssetIDs, key)
			result.Manifests[key] = "assets/builtin/" + name
		}
	}
	if len(result.AssetIDs) == 0 {
		return result, nil
	}
	result.Metadata = result.Manifests[result.AssetIDs[0]]
	result.Example = presentationExample(id, result.AssetIDs[0])
	return s.publishAssetSelection(ctx, jobID, stage, "assets/builtin", wanted, result)
}
func (s *Service) importPlannedPresentation(ctx context.Context, jobID string, p *Presentation) ([]ImportedAssetPack, error) {
	effects, sounds, err := resolvePresentation(p)
	if err != nil {
		return nil, err
	}
	if len(effects)+len(sounds) == 0 {
		return nil, nil
	}
	id := EffectsPackID
	if len(effects) == 0 {
		id = SoundsPackID
	}
	result, err := s.publishPresentation(ctx, jobID, id, effects, sounds)
	if err != nil {
		return nil, err
	}
	return []ImportedAssetPack{result}, nil
}
