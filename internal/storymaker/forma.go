package storymaker

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strings"
	"unicode/utf8"

	"aurago/internal/forma"
)

const (
	formaPrefix    = "prop.forma-"
	maxFormaModels = 24
	maxFormaBytes  = 32 << 20
)

var formaItemPattern = regexp.MustCompile(`^prop\.forma-[0-9a-f]{64}$`)

// IsFormaItem accepts only content identities. A story never supplies a file path.
func IsFormaItem(item string) bool { return formaItemPattern.MatchString(item) }

// FormaModel identifies a project copy. An empty origin denotes an agent-built prop.
type FormaModel struct {
	Item      string        `json:"item"`
	Name      string        `json:"name"`
	ModelID   string        `json:"model_id,omitempty"`
	Revision  int           `json:"revision,omitempty"`
	Bytes     int64         `json:"bytes"`
	Triangles int           `json:"triangles"`
	Bounds    [2][3]float64 `json:"bounds"`
}

func (m FormaModel) File() CatalogFile {
	hash := strings.TrimPrefix(m.Item, formaPrefix)
	return CatalogFile{Path: "forma/" + hash + ".glb", Type: "model/gltf-binary", Bytes: m.Bytes, SHA256: hash}
}

func (m FormaModel) Entry() map[string]any {
	return map[string]any{"id": m.Item, "kind": "prop", "name": m.Name, "forma_model": m.File().Path,
		"size": map[string]float64{"h": 0.32}, "anchor": map[string]float64{"x": 0.5, "y": 1}}
}

func (m FormaModel) verify(data []byte) error {
	if int64(len(data)) != m.Bytes || fmt.Sprintf("%x", sha256.Sum256(data)) != m.File().SHA256 {
		return errors.New("storymaker: Forma prop checksum mismatch")
	}
	return (forma.BuildResult{GLB: data, Inspection: forma.Inspection{OK: true, EngineVersion: forma.Version, Bounds: m.Bounds, Triangles: m.Triangles}}).VerifyGLB()
}

func (p *ProjectStore) readFormaFile(ctx context.Context, id, item, ext string, limit int64) ([]byte, error) {
	if !ValidProjectID(id) || !IsFormaItem(item) {
		return nil, ErrInvalidID
	}
	f, info, err := p.st.Open(ctx, p.file(id, "assets", "forma", strings.TrimPrefix(item, formaPrefix)+ext))
	if err != nil {
		return nil, err
	}
	defer f.Close()
	if info.Size > limit {
		return nil, ErrTooLarge
	}
	b, err := io.ReadAll(io.LimitReader(f, limit+1))
	if int64(len(b)) > limit {
		return nil, ErrTooLarge
	}
	return b, err
}

func (p *ProjectStore) formaMetadata(ctx context.Context, id, item string) (FormaModel, error) {
	data, err := p.readFormaFile(ctx, id, item, ".json", 2048)
	if err != nil {
		return FormaModel{}, err
	}
	var m FormaModel
	if json.Unmarshal(data, &m) != nil || m.Item != item || len(m.Name) > 160 || len(m.ModelID) > 128 ||
		m.Bytes <= 0 || m.Bytes > CatalogTextureLimit || m.Triangles <= 0 || m.Triangles > 60000 {
		return FormaModel{}, errors.New("storymaker: invalid Forma prop metadata")
	}
	return m, nil
}

// FormaModels lists bounded project metadata. Model bytes are verified at each delivery.
func (p *ProjectStore) FormaModels(ctx context.Context, id string) ([]FormaModel, error) {
	if _, err := p.Get(ctx, id); err != nil {
		return nil, err
	}
	names, err := p.st.List(ctx, p.file(id, "assets", "forma"))
	if err != nil {
		return nil, err
	}
	out := []FormaModel{}
	var total int64
	for _, file := range names {
		hash, ok := strings.CutSuffix(file, ".json")
		if !ok || !IsFormaItem(formaPrefix+hash) {
			continue
		}
		m, err := p.formaMetadata(ctx, id, formaPrefix+hash)
		if err != nil {
			return nil, err
		}
		total += m.Bytes
		if len(out) >= maxFormaModels || total > maxFormaBytes {
			return nil, ErrTooLarge
		}
		out = append(out, m)
	}
	return out, nil
}

// SaveFormaModel writes the geometry first and publishes its metadata last.
// The same geometry can be reused without consuming another project slot.
func (p *ProjectStore) SaveFormaModel(ctx context.Context, id, name, origin string, revision int, b forma.BuildResult) (FormaModel, error) {
	if len(b.GLB) > CatalogTextureLimit || b.Triangles > 60000 {
		return FormaModel{}, ErrTooLarge
	}
	if err := b.VerifyGLB(); err != nil {
		return FormaModel{}, err
	}
	name = strings.TrimSpace(name)
	if name == "" {
		name = "Forma"
	}
	if len(name) > 160 || !utf8.ValidString(name) || len(origin) > 128 {
		return FormaModel{}, ErrTooLarge
	}
	hash := fmt.Sprintf("%x", sha256.Sum256(b.GLB))
	m := FormaModel{Item: formaPrefix + hash, Name: name, ModelID: origin, Revision: revision, Bytes: int64(len(b.GLB)), Triangles: b.Triangles, Bounds: b.Bounds}
	p.formaMu.Lock()
	defer p.formaMu.Unlock()
	pr, err := p.Get(ctx, id)
	if err != nil {
		return FormaModel{}, err
	}
	if EffectiveMode(pr.Mode) == ModeFree {
		return FormaModel{}, ErrInvalidID
	}
	models, err := p.FormaModels(ctx, id)
	if err != nil {
		return FormaModel{}, err
	}
	total := m.Bytes
	for _, saved := range models {
		if saved.Item == m.Item {
			_, _, err = p.LoadFormaModel(ctx, id, m.Item)
			return saved, err
		}
		total += saved.Bytes
	}
	if len(models) >= maxFormaModels || total > maxFormaBytes {
		return FormaModel{}, ErrTooLarge
	}
	dir := p.file(id, "assets", "forma")
	if err = p.st.MkdirAll(ctx, dir); err != nil {
		return FormaModel{}, err
	}
	data, err := json.Marshal(m)
	if err != nil {
		return FormaModel{}, err
	}
	if _, err = p.st.WriteFile(ctx, dir+"/"+hash+".glb", b.GLB, MustNotExist); err != nil {
		if !errors.Is(err, ErrConflict) {
			return FormaModel{}, err
		}
		// A prior interrupted write can leave a complete unlisted blob.
		old, readErr := p.readFormaFile(ctx, id, m.Item, ".glb", m.Bytes)
		if readErr != nil || m.verify(old) != nil {
			return FormaModel{}, ErrConflict
		}
	}
	_, err = p.st.WriteFile(ctx, dir+"/"+hash+".json", data, MustNotExist)
	return m, err
}

func (p *ProjectStore) LoadFormaModel(ctx context.Context, id, item string) (FormaModel, []byte, error) {
	m, err := p.formaMetadata(ctx, id, item)
	if err != nil {
		return FormaModel{}, nil, err
	}
	data, err := p.readFormaFile(ctx, id, item, ".glb", m.Bytes)
	if err == nil {
		err = m.verify(data)
	}
	if err != nil {
		return FormaModel{}, nil, err
	}
	return m, data, nil
}

// FormaItems enumerates only props actually used by the story, including animated entrances.
func FormaItems(story *Story) []string {
	var items []string
	seen := make(map[string]bool)
	add := func(item string) {
		if IsFormaItem(item) && !seen[item] {
			items = append(items, item)
			seen[item] = true
		}
	}
	for _, scene := range story.Scenes {
		for _, prop := range scene.Props {
			add(prop.Item)
		}
		for _, beat := range scene.Beats {
			if beat.Do == "show" {
				add(beat.Item)
			}
		}
	}
	return items
}

// SnapshotForma pins every referenced prop before an export or compile check enters the queue.
func (p *ProjectStore) SnapshotForma(ctx context.Context, id string, story *Story) ([]FormaModel, map[string][]byte, error) {
	items := FormaItems(story)
	if len(items) == 0 {
		return nil, nil, nil
	}
	if len(items) > maxFormaModels {
		return nil, nil, ErrTooLarge
	}
	var models []FormaModel
	data := make(map[string][]byte)
	var total int
	for _, item := range items {
		m, glb, err := p.LoadFormaModel(ctx, id, item)
		if err != nil {
			return nil, nil, fmt.Errorf("unavailable Forma prop %s: %w", item, err)
		}
		total += len(glb)
		if total > maxFormaBytes {
			return nil, nil, ErrTooLarge
		}
		models = append(models, m)
		data[m.File().Path] = glb
	}
	return models, data, nil
}
