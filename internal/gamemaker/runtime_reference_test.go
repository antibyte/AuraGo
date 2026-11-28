package gamemaker

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"testing"
)

// A reference must describe the helper version it is attached to: the
// template's descriptor selects it, and every documented member must exist in
// the template or, for re-exporting templates, in the runtime it names.
func TestRuntimeReferencesMatchInstalledTemplates(t *testing.T) {
	for _, template := range []string{"templates/common.ts", "templates/three-common.ts", "templates/voxel-common.ts"} {
		data, err := gameTemplates.ReadFile(template)
		if err != nil {
			t.Fatal(err)
		}
		source := string(data)
		var descriptor struct {
			Version string `json:"version"`
		}
		lines := strings.Split(source, "\n")
		for _, line := range lines[:min(8, len(lines))] {
			if strings.HasPrefix(line, runtimeContractPrefix) {
				_ = json.Unmarshal([]byte(strings.TrimPrefix(line, runtimeContractPrefix)), &descriptor)
			}
		}
		reference, ok := runtimeReferences[descriptor.Version]
		if !ok {
			t.Fatalf("%s version %q has no API reference", template, descriptor.Version)
		}
		definitions := source
		if reference.Source != "" {
			runtime, err := runtimeFS.ReadFile(reference.Source)
			if err != nil {
				t.Fatal(err)
			}
			definitions = string(runtime)
		}
		for _, member := range reference.Members {
			if !strings.Contains(reference.Text, member) {
				t.Errorf("%s reference omits its declared member %q", descriptor.Version, member)
			}
			if !regexp.MustCompile(`\b` + regexp.QuoteMeta(member) + `\s*(\?\.)?\s*[(:=]`).MatchString(definitions) {
				t.Errorf("%s documents %q, which %s does not define", descriptor.Version, member, template)
			}
		}
	}
}

// 2D games read keys through createInputs; documenting a key it does not
// register (F/Q/E) makes inputKeys.down throw "unknown input".
func TestPhaserReferenceListsExactlyTheRegisteredKeys(t *testing.T) {
	data, err := runtimeFS.ReadFile("runtime/aurago-game-1.js")
	if err != nil {
		t.Fatal(err)
	}
	match := regexp.MustCompile(`addKeys\('([A-Z,]+)'\)`).FindStringSubmatch(string(data))
	if match == nil {
		t.Fatal("createInputs key registration not found")
	}
	want := "Keys: " + strings.ReplaceAll(match[1], ",", " ") + "."
	if !strings.Contains(runtimeReferences["phaser-2"].Text, want) {
		t.Fatalf("phaser reference lacks %q", want)
	}
}

func TestFrameworkReferenceWorksWithoutPlan(t *testing.T) {
	service := newTestService(t)
	project := createTestProject(t, service, "2d")
	var runtime map[string]any
	service.SetRunner(planningRunner(func(ctx context.Context, run JobRun) error {
		runtime = service.FrameworkReference(ctx, run.Job.ID, "phaser")
		return errors.New("context captured")
	}))
	job, err := service.StartJob(context.Background(), project.ID, StartJobRequest{})
	if err != nil {
		t.Fatal(err)
	}
	waitJob(t, service, job.ID)
	reference, _ := runtime["api_reference"].(string)
	if runtime["bundled_helper_version"] != "phaser-2" || !strings.Contains(reference, "class Main extends GameScene") {
		t.Fatalf("runtime context lacks the phaser-2 reference: version=%v", runtime["bundled_helper_version"])
	}
}

// The asset helper references ship with the framework references; every
// documented member must exist in the vendor helper so the text cannot drift.
// The sprite helper is readable source, the 3D bundle is minified, so a member
// must either be a definition or appear in its export list.
func TestAssetHelperReferencesMatchVendorFiles(t *testing.T) {
	for framework, reference := range assetHelperReferences {
		data, err := runtimeFS.ReadFile(reference.Source)
		if err != nil {
			t.Fatalf("%s helper source: %v", framework, err)
		}
		source := string(data)
		for _, member := range reference.Members {
			if !strings.Contains(reference.Text, member) {
				t.Errorf("%s asset helper reference omits its declared member %q", framework, member)
			}
			definition := regexp.MustCompile(`\b`+regexp.QuoteMeta(member)+`\s*(\?\.)?\s*[(:=]`).MatchString(source) ||
				strings.Contains(source, " as "+member+",") || strings.Contains(source, " as "+member+"}")
			if !definition {
				t.Errorf("%s documents %q, which %s does not define", framework, member, reference.Source)
			}
		}
	}
}

// The complete sprite/3D asset helper API and the presentation wiring must
// reach the model through the framework references; the plain overview only
// names where to find them.
func TestFrameworkReferenceShipsAssetHelperAndPresentationAPI(t *testing.T) {
	service := newTestService(t)
	phaser := service.FrameworkReference(context.Background(), "", "phaser")
	helper, _ := phaser["asset_helper_api"].(string)
	if !strings.Contains(helper, "preloadPack") || !strings.Contains(helper, "climb_ladder") || !strings.Contains(helper, "missing_actions") {
		t.Fatalf("phaser reference lacks the sprite asset helper contract: %q", helper)
	}
	presentation, _ := phaser["presentation_api"].(string)
	if !strings.Contains(presentation, "this.feedback(event, object, material)") {
		t.Fatalf("phaser reference lacks the presentation wiring: %q", presentation)
	}
	three := service.FrameworkReference(context.Background(), "", "three")
	model, _ := three["asset_helper_api"].(string)
	if !strings.Contains(model, "loadAsset") || !strings.Contains(model, "attachToSocket") || !strings.Contains(model, "arm_action_prefix") {
		t.Fatalf("three reference lacks the 3D model helper contract: %q", model)
	}
	presentation3D, _ := three["presentation_api"].(string)
	if !strings.Contains(presentation3D, "registerSurface") {
		t.Fatalf("three reference lacks the presentation wiring: %q", presentation3D)
	}
	voxel := service.FrameworkReference(context.Background(), "", "voxel")
	if _, ok := voxel["asset_helper_api"]; ok {
		t.Fatal("voxel has no asset pack helper contract")
	}
	overview := service.FrameworkReference(context.Background(), "", "")
	if note, _ := overview["asset_helper_note"].(string); !strings.Contains(note, "framework references") {
		t.Fatalf("overview lost the asset helper note: %q", note)
	}
}
