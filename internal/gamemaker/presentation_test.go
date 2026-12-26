package gamemaker

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestPresentationCatalog(t *testing.T) {
	s := newTestService(t)
	var total int64
	recordings := map[string]string{}
	for _, id := range []string{EffectsPackID, SoundsPackID} {
		m, err := readPresentationPack(id)
		if err != nil {
			t.Fatal(err)
		}
		want := 52
		if id == SoundsPackID {
			want = 90
		}
		if len(m.Assets) != want {
			t.Fatal(id, len(m.Assets))
		}
		for _, a := range m.Assets {
			if _, err := s.describeAsset(id, a.ID, ""); err != nil {
				t.Fatal(err)
			}
			if id == SoundsPackID {
				if len(a.Files) != 1 || a.Files[0].File != "sounds/"+a.ID+".wav" || a.Duration <= 0 {
					t.Fatal("invalid audio entry", a.ID)
				}
				if prior := recordings[a.Files[0].SHA256]; prior != "" {
					t.Fatalf("%s duplicates %s", a.ID, prior)
				}
				recordings[a.Files[0].SHA256] = a.ID
				var origin struct {
					Layers []struct{ License, Author, Page, SHA256 string }
				}
				if json.Unmarshal(a.Provenance, &origin) != nil || len(origin.Layers) == 0 {
					t.Fatal("missing source layers", a.ID)
				}
				for _, layer := range origin.Layers {
					if layer.License != "CC0-1.0" || layer.Author == "" || layer.Page == "" || len(layer.SHA256) != 64 {
						t.Fatal("incomplete recording credit", a.ID)
					}
				}
			}
			for _, f := range a.Files {
				b, err := bundledPresentationFile(id, f.File)
				if err != nil || int64(len(b)) != f.Bytes || sha256Bytes(b) != f.SHA256 {
					t.Fatal(a.ID, "integrity", err)
				}
				if !bytes.Equal(b[:4], []byte("RIFF")) || string(b[8:12]) != "WAVE" || binary.LittleEndian.Uint32(b[24:]) != 48000 || binary.LittleEndian.Uint16(b[34:]) != 16 {
					t.Fatal(a.ID, "PCM 16/48 kHz required")
				}
				channels := binary.LittleEndian.Uint16(b[22:])
				if a.Loop && channels != 2 || !a.Loop && channels != 1 {
					t.Fatal(a.ID, "channel layout")
				}
				if float64(len(b)-44)/float64(2*int(channels)*48000) != a.Duration {
					t.Fatal(a.ID, "duration does not match PCM")
				}
				if !a.Loop && (binary.LittleEndian.Uint16(b[44:]) != 0 || binary.LittleEndian.Uint16(b[len(b)-2:]) != 0) {
					t.Fatal(a.ID, "one-shot must fade at both edges")
				}
				var peak int
				for i := 44; i+1 < len(b); i += 2 {
					v := int(int16(binary.LittleEndian.Uint16(b[i:])))
					if v < 0 {
						v = -v
					}
					if v > peak {
						peak = v
					}
				}
				if peak < 100 || peak > 23200 {
					t.Fatal(a.ID, "silent or clipping", peak)
				}
			}
		}
		err = fs.WalkDir(assetPackFS, "asset_packs/"+id, func(path string, d fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if !d.IsDir() {
				b, e := assetPackFS.ReadFile(path)
				if e != nil {
					return e
				}
				total += int64(len(b))
			}
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	for _, id := range []string{"aurago-effects-2d-1.js", "aurago-effects-3d-1.js"} {
		b, e := bundledAssetPackFile("runtime", id)
		if e != nil {
			t.Fatal(e)
		}
		total += int64(len(b))
	}
	if total > 64*1024*1024 {
		t.Fatal("runtime exceeds 64 MiB", total)
	}
	t.Logf("additional runtime %.2f MiB", float64(total)/1024/1024)
	for _, query := range []struct{ kind, term string }{{"effect", "rain"}, {"audio", "footstep"}} {
		results, err := s.SearchAssets(query.term, "", "", 6, query.kind)
		if err != nil || len(results) == 0 {
			t.Fatal(query, err)
		}
		for _, a := range results {
			if a.Kind != query.kind {
				t.Fatal("search kind mixed", a)
			}
		}
	}
	for _, path := range []string{"../sources.json", "sounds/../manifest.json", "sounds/unknown.wav", "sources/forest.mp3"} {
		if _, err := bundledPresentationFile(SoundsPackID, path); err == nil {
			t.Fatal("uncatalogued route", path)
		}
	}
	for _, p := range []*Presentation{{Quality: "ultra"}, {Version: "2"}, {Environment: "rain-heavy"}, {Effects: []string{"forest-rain"}}, {Sounds: []SoundBinding{{"write-file", "rifle"}}}, {Sounds: []SoundBinding{{"shot", "missing"}}}} {
		if _, _, err := resolvePresentation(p); err == nil {
			t.Fatal("invalid plan accepted", p)
		}
	}
}

func TestPresentationSoundSelectionExport(t *testing.T) {
	s := newTestService(t)
	project := createTestProject(t, s, "2d")
	ctx := context.Background()
	const base = "assets/builtin/" + SoundsPackID + "/"
	const current = base + soundsPackVersion + "/"
	const previous = base + "1.0.0/sounds/ui-click.wav"
	ids := []string{"ui-click", "ui-confirm", "bow-shot"}
	plan := Presentation{Version: "1.0.0", Sounds: []SoundBinding{{"ui", "ui-confirm"}, {"shot", "bow-shot"}}}
	config, err := presentationConfig(&plan)
	if err != nil || !strings.Contains(config, `"base":"`+current+`"`) {
		t.Fatal("wrong sound path for existing plan schema", err)
	}
	s.SetRunner(testRunner{service: s, mutate: func(ctx context.Context, run JobRun) error {
		stage, err := s.JobDirectory(run.Job.ID)
		if err != nil {
			return err
		}
		old := filepath.Join(stage, filepath.FromSlash(previous))
		if err := os.MkdirAll(filepath.Dir(old), 0750); err != nil {
			return err
		}
		if err := os.WriteFile(old, []byte("pinned sample"), 0640); err != nil {
			return err
		}
		result, err := s.ImportAssetPack(ctx, run.Job.ID, SoundsPackID, ids...)
		if err != nil {
			return err
		}
		if result.Version != soundsPackVersion || len(result.Manifests) != len(ids) {
			return errors.New("wrong audio import version or selection")
		}
		if !strings.Contains(result.Example, `"event":"ui"`) || !strings.Contains(result.Example, `audio.play("ui-click")`) {
			return errors.New("expected a non-spatial UI playback example")
		}
		return nil
	}})
	job, err := s.StartJob(ctx, project.ID, StartJobRequest{})
	if err != nil {
		t.Fatal(err)
	}
	if done := waitJob(t, s, job.ID); done.Status != "ready" {
		t.Fatal(done.Error)
	}
	files := readExportFixture(t, s, project)
	if string(files[previous]) != "pinned sample" || files[current+"LICENSE.txt"] == nil {
		t.Fatal("old project copy or new audio license lost")
	}
	for _, id := range ids {
		name := "sounds/" + id + ".wav"
		want, err := s.AssetPackFile(SoundsPackID, name)
		if err != nil || !bytes.Equal(files[current+name], want) || files[current+"assets/"+id+".json"] == nil {
			t.Fatal("exported audio or metadata missing", id, err)
		}
	}
	if files[current+"sounds/rifle.wav"] != nil {
		t.Fatal("unselected audio exported")
	}
}

func TestPresentationPlanningCorrections(t *testing.T) {
	for _, tc := range []struct {
		name string
		plan Presentation
		want []string
	}{
		{"effect as atmosphere", Presentation{Environment: "underwater"}, []string{"presentation.environment", `"underwater" is an effect`, "presentation.effects", "coast"}},
		{"unknown atmosphere", Presentation{Environment: "ocean-floor"}, []string{`unknown atmosphere "ocean-floor"`, "coast", "omit environment"}},
		{"atmosphere as effect", Presentation{Effects: []string{"coast"}}, []string{`atmosphere "coast"`, "presentation.environment"}},
		{"sound ID as event", Presentation{Sounds: []SoundBinding{{"victory", "victory"}}}, []string{"presentation.sounds[0].event", `"victory" is unsupported`, `event:"win",sound:"victory"`, "shot"}},
		{"duplicate binding", Presentation{Sounds: []SoundBinding{{"shot", "rifle"}, {"shot", "rifle"}}}, []string{"presentation.sounds[1]", "duplicate binding", `event:"shot",sound:"rifle"`, "only once"}},
		{"unknown sound", Presentation{Sounds: []SoundBinding{{"shot", "cannon-does-not-exist"}}}, []string{"presentation.sounds[0].sound", "cannon-does-not-exist", "search_assets"}},
		{"effect ID used for sound", Presentation{Sounds: []SoundBinding{{"hit", "explosion"}}}, []string{"presentation.sounds[0].sound", `unknown audio asset "explosion"`, "explosion-small", "explosion-large"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, _, err := resolvePresentation(&tc.plan)
			if err == nil {
				t.Fatal("invalid presentation accepted")
			}
			for _, fragment := range tc.want {
				if !strings.Contains(err.Error(), fragment) {
					t.Errorf("correction missing %q: %v", fragment, err)
				}
			}
		})
	}
	// The suggested underwater composition resolves without inventing an
	// atmosphere. Distinct sounds on the same supported event remain valid.
	p := &Presentation{Effects: []string{"underwater"}, Quality: "auto", Sounds: []SoundBinding{{"shot", "rifle"}, {"shot", "laser"}, {"win", "victory"}, {"lose", "defeat"}}}
	effects, sounds, err := resolvePresentation(p)
	if err != nil || len(effects) != 1 || effects[0].ID != "underwater" || len(sounds) != 4 {
		t.Fatalf("documented correction did not resolve: effects=%d sounds=%d err=%v", len(effects), len(sounds), err)
	}
}

func TestPresentationPlanVersions(t *testing.T) {
	s := newTestService(t)
	for _, dim := range []string{"2d", "3d"} {
		project := Project{Dimension: dim}
		plan := ExampleGamePlan(project)
		if plan.SchemaVersion != 3 {
			t.Fatal("new plan is not schema 3")
		}
		if err := s.checkPlan(project, plan); err != nil {
			t.Fatal(err)
		}
		plan.SchemaVersion = 1
		if dim == "3d" {
			plan.SchemaVersion = 2
		}
		if err := s.checkPlan(project, plan); err != nil {
			t.Fatal("old schema rejected", err)
		}
		plan.Presentation = &Presentation{Environment: "forest-rain"}
		if err := s.checkPlan(project, plan); err == nil {
			t.Fatal("presentation accepted without schema 3")
		}
		plan.SchemaVersion = 3
		if err := s.checkPlan(project, plan); err != nil {
			t.Fatal(err)
		}
	}
}

func TestPresentationImportTransaction(t *testing.T) {
	for _, failure := range []string{"", "modified", "limit", "ledger", "cancel"} {
		t.Run(failure, func(t *testing.T) {
			s := newTestService(t)
			project := createTestProject(t, s, "2d")
			s.SetRunner(testRunner{service: s, mutate: func(ctx context.Context, run JobRun) error {
				stage, _ := s.JobDirectory(run.Job.ID)
				target := filepath.Join(stage, "assets", "builtin")
				sample := filepath.Join(target, SoundsPackID, soundsPackVersion, "sounds", "rain-heavy.wav")
				if failure == "modified" {
					os.MkdirAll(filepath.Dir(sample), 0750)
					os.WriteFile(sample, []byte("user version"), 0640)
				}
				if failure == "limit" {
					s.opts.MaxAssetBytes = 1
				}
				if failure == "ledger" {
					s.db.Exec(`CREATE TRIGGER fail_presentation BEFORE INSERT ON gm_assets BEGIN SELECT RAISE(ABORT,'fixture'); END`)
				}
				if failure == "cancel" {
					var cancel context.CancelFunc
					ctx, cancel = context.WithCancel(ctx)
					cancel()
				}
				result, err := s.ImportAssetPack(ctx, run.Job.ID, EffectsPackID, []string{"forest-rain"}...)
				if failure != "" {
					if err == nil {
						return errors.New("failure import succeeded")
					}
					files := 0
					filepath.WalkDir(target, func(_ string, d fs.DirEntry, e error) error {
						if e == nil && !d.IsDir() {
							files++
						}
						return nil
					})
					want := 0
					if failure == "modified" {
						want = 1
						b, _ := os.ReadFile(sample)
						if string(b) != "user version" {
							return errors.New("modified sample overwritten")
						}
					}
					if files != want {
						return fmt.Errorf("partial import: %d files", files)
					}
				} else {
					if err != nil {
						return err
					}
					if _, err = os.Stat(sample); err != nil {
						return errors.New("atmosphere dependency missing")
					}
					if len(result.Manifests) < 6 {
						return errors.New("missing dependency metadata")
					}
					if _, err = s.ImportAssetPack(ctx, run.Job.ID, EffectsPackID, "forest-rain"); err != nil {
						return err
					}
					inventory, err := s.importedJobPacks(ctx, run.Job.ID)
					if err != nil || len(inventory) != 2 {
						return fmt.Errorf("bounded inventory: %d, %v", len(inventory), err)
					}
				}
				return errors.New("presentation fixture finished")
			}})
			job, err := s.StartJob(context.Background(), project.ID, StartJobRequest{})
			if err != nil {
				t.Fatal(err)
			}
			done := waitJob(t, s, job.ID)
			if !strings.Contains(done.Error, "presentation fixture finished") {
				t.Fatal(done.Error)
			}
		})
	}
}
