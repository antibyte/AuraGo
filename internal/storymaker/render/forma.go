package render

import (
	"encoding/json"
	"errors"

	"aurago/internal/storymaker"
)

// addFormaAssets augments only this job's verified catalog snapshot.
// Neither the shared catalog nor a queued job depends on the live library.
func (p *Plan) addFormaAssets(snap *Snapshot) error {
	if len(p.FormaModels) == 0 {
		return nil
	}
	var raw map[string]json.RawMessage
	var entries []json.RawMessage
	var files []storymaker.CatalogFile
	if json.Unmarshal(snap.CatalogFiles["catalog.json"], &raw) != nil ||
		json.Unmarshal(raw["entries"], &entries) != nil || json.Unmarshal(raw["files"], &files) != nil {
		return errors.New("invalid Storymaker catalog for Forma props")
	}
	for _, m := range p.FormaModels {
		file := m.File()
		data := p.FormaFiles[file.Path]
		if int64(len(data)) != file.Bytes || snap.CatalogFiles[file.Path] != nil {
			return errors.New("missing or duplicate Forma prop")
		}
		entry, err := json.Marshal(m.Entry())
		if err != nil {
			return err
		}
		entries = append(entries, entry)
		files = append(files, file)
		snap.CatalogFiles[file.Path] = data
	}
	var total int64
	for _, f := range files {
		total += f.Bytes
	}
	if total > storymaker.CatalogDeliveryLimit || len(files) > 2000 {
		return storymaker.ErrTooLarge
	}
	raw["entries"], _ = json.Marshal(entries)
	raw["files"], _ = json.Marshal(files)
	catalog, err := json.Marshal(raw)
	if err != nil {
		return err
	}
	snap.CatalogFiles["catalog.json"] = catalog
	return nil
}
