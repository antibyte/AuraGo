package gamemaker

import (
	"encoding/json"
	"fmt"
	"strings"
	"sync"
)

// Catalog entries deliberately omit geometry, animations, atlas frames, file
// lists and effect definitions. Only the selected preview needs those details.
type StudioAsset struct {
	ID          string   `json:"id"`
	Name        string   `json:"name"`
	Description string   `json:"description"`
	Category    string   `json:"category"`
	Tags        []string `json:"tags"`
	Preview     string   `json:"preview,omitempty"`
	Loop        bool     `json:"loop,omitempty"`
}

type StudioPack struct {
	AssetPackSummary
	Assets []StudioAsset `json:"assets,omitempty"`
}

type studioCatalog struct {
	body     string
	previews map[[2]string]string
}

// Resources are immutable for this binary. Reuse the validated preview paths
// so scrolling does not parse a multi-megabyte manifest for each thumbnail.
var studioIndex = sync.OnceValues(func() (studioCatalog, error) {
	index := studioCatalog{previews: make(map[[2]string]string)}
	summaries, err := listCatalogSummaries()
	if err != nil {
		return studioCatalog{}, err
	}
	result := make([]StudioPack, 0, len(summaries))
	for _, summary := range summaries {
		pack := StudioPack{AssetPackSummary: summary}
		if summary.Kind != "sprite2d" || summary.ManifestSchema == 2 {
			data, err := bundledAssetPackFile(summary.ID, "manifest.json")
			if err != nil {
				return studioCatalog{}, fmt.Errorf("read game catalog: %w", err)
			}
			var manifest struct {
				Assets []struct {
					StudioAsset
					PreviewFile *ModelFile `json:"preview_file"`
				} `json:"assets"`
			}
			if err = json.Unmarshal(data, &manifest); err != nil {
				return studioCatalog{}, fmt.Errorf("read game catalog entries: %w", err)
			}
			for _, a := range manifest.Assets {
				if a.PreviewFile != nil && a.Preview == a.PreviewFile.File && strings.HasPrefix(a.Preview, "previews/") {
					clean, err := safeRelativePath(a.Preview, false)
					if err != nil || clean != a.Preview || (summary.Kind != "model3d" && summary.Kind != "sprite2d") {
						return studioCatalog{}, ErrInvalidPath
					}
					index.previews[[2]string{summary.ID, a.Preview}] = "asset_packs/" + summary.ID + "/" + a.Preview
				}
				pack.Assets = append(pack.Assets, a.StudioAsset)
			}
		}
		result = append(result, pack)
	}
	data, err := json.Marshal(map[string]any{"packs": result})
	index.body = string(data)
	return index, err
})

func (s *Service) StudioAssetIndex() (string, error) {
	s.policyMu.RLock()
	defer s.policyMu.RUnlock()
	if !s.policy.Enabled {
		return "", ErrDisabled
	}
	index, err := studioIndex()
	return index.body, err
}
