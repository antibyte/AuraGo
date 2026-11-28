package gamemaker

import (
	"encoding/json"
	"errors"
	"testing"
)

// The overview is the bounded describe_pack answer: catalog identity, complete
// counts and a compact asset index that stays below the default tool output
// limit, so a scoped Studio run without read_tool_output never receives a
// truncated envelope instead of pack data.
func TestAssetPackOverviewCoversEveryPack(t *testing.T) {
	s := newTestService(t)
	packs, err := s.ListAssetPacks()
	if err != nil {
		t.Fatal(err)
	}
	if len(packs) == 0 {
		t.Fatal("catalog is empty")
	}
	for _, summary := range packs {
		t.Run(summary.ID, func(t *testing.T) {
			overview, err := s.AssetPackOverview(summary.ID)
			if err != nil {
				t.Fatal(err)
			}
			if overview.ID != summary.ID || overview.Version != summary.Version || overview.Kind != summary.Kind {
				t.Fatalf("catalog identity lost: %+v", overview.AssetPackSummary)
			}
			if overview.AssetsTotal == 0 || len(overview.Assets) == 0 {
				t.Fatalf("empty asset index for %s", summary.ID)
			}
			if !overview.AssetsTruncated && len(overview.Assets) != overview.AssetsTotal {
				t.Fatalf("%s index lists %d of %d assets", summary.ID, len(overview.Assets), overview.AssetsTotal)
			}
			if overview.AnimationsTotal == 0 && summary.Kind == "model3d" {
				t.Fatalf("%s lost its animation count", summary.ID)
			}
			for _, entry := range overview.Assets {
				if entry.ID == "" || entry.Name == "" {
					t.Fatalf("incomplete index entry %+v", entry)
				}
			}
			data, err := json.Marshal(overview)
			if err != nil {
				t.Fatal(err)
			}
			if len(data) >= 50000 {
				t.Fatalf("%s overview is %d bytes; keep it below the default tool output limit", summary.ID, len(data))
			}
			switch {
			case summary.ManifestSchema == 2:
				if overview.License != "MIT" || overview.SchemaVersion != 2 || overview.Image != "" {
					t.Fatalf("atlas overview contract broken: %+v", overview)
				}
			case summary.Kind == "model3d":
				if overview.License != "MIT" || overview.Image != "" {
					t.Fatalf("model overview contract broken: %+v", overview)
				}
			case summary.Kind == "effect" || summary.Kind == "audio":
				for _, entry := range overview.Assets {
					if entry.Category == "" {
						t.Fatalf("presentation entry without category: %+v", entry)
					}
				}
			default:
				if overview.Columns != 10 || overview.FrameWidth != 64 || overview.FrameHeight != 64 || overview.Rows < 10 || overview.Image != "sheet.png" {
					t.Fatalf("sheet grid lost: %+v", overview)
				}
			}
		})
	}
}

func TestAssetPackOverviewRejectsUnknownPack(t *testing.T) {
	s := newTestService(t)
	if _, err := s.AssetPackOverview("not-a-pack"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown pack must answer ErrNotFound, got %v", err)
	}
}

// The dispatch-facing overview must stay compact even for the largest bundled
// catalog (240 isometric assets): the complete manifest is 2.5 MB and used to
// collapse into the truncated envelope.
func TestAssetPackOverviewBoundsTheLargestCatalog(t *testing.T) {
	s := newTestService(t)
	overview, err := s.AssetPackOverview("aurago-isometric")
	if err != nil {
		t.Fatal(err)
	}
	if overview.AssetsTotal != 240 || len(overview.Assets) != 240 {
		t.Fatalf("isometric inventory: %d indexed of %d", len(overview.Assets), overview.AssetsTotal)
	}
	data, err := json.Marshal(overview)
	if err != nil {
		t.Fatal(err)
	}
	if len(data) >= 50000 {
		t.Fatalf("isometric overview is %d bytes; keep it below the default tool output limit", len(data))
	}
}
