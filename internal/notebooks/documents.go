package notebooks

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"

	"aurago/internal/kaggle"
)

const MaxNotebookBytes = 16 << 20

var ErrConflict = errors.New("notebook revision changed; reload or save a copy")

type Document struct {
	Content  json.RawMessage `json:"content"`
	Revision string          `json:"revision"`
	CellIDs  []string        `json:"cell_ids,omitempty"`
}
type Documents struct {
	storage *kaggle.Service
	mu      sync.Mutex
}

func NewDocuments(storage *kaggle.Service) *Documents { return &Documents{storage: storage} }
func revision(b []byte) string                        { h := sha256.Sum256(b); return hex.EncodeToString(h[:]) }

// notebookCells reads only fields the editor interprets. Preserve all other
// fields in the original document, including future cell types and MIME data.
type notebookCell struct {
	ID        string          `json:"id"`
	Kind      string          `json:"cell_type"`
	Source    json.RawMessage `json:"source"`
	Outputs   json.RawMessage `json:"outputs"`
	generated bool
}

var validCellID = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)

func notebookCells(b []byte) ([]notebookCell, error) {
	if len(b) > MaxNotebookBytes {
		return nil, errors.New("notebook exceeds 16 MiB")
	}
	// JSON object keys in nbformat and JavaScript are case-sensitive. Decode
	// by exact name so unknown fields such as "Source" cannot replace "source".
	var root map[string]json.RawMessage
	var format int
	var rawCells []map[string]json.RawMessage
	var metadata map[string]json.RawMessage
	if json.Unmarshal(b, &root) != nil || json.Unmarshal(root["nbformat"], &format) != nil || format != 4 ||
		json.Unmarshal(root["cells"], &rawCells) != nil || rawCells == nil || len(rawCells) > 10000 ||
		(root["metadata"] != nil && json.Unmarshal(root["metadata"], &metadata) != nil) {
		return nil, errors.New("expected an nbformat 4 notebook with at most 10000 cells")
	}
	cells := make([]notebookCell, len(rawCells))
	ids := make(map[string]bool, len(cells))
	for i, raw := range rawCells {
		c := &cells[i]
		c.Source, c.Outputs = raw["source"], raw["outputs"]
		if json.Unmarshal(raw["cell_type"], &c.Kind) != nil || (raw["id"] != nil && json.Unmarshal(raw["id"], &c.ID) != nil) {
			return nil, fmt.Errorf("invalid notebook cell %d", i+1)
		}
		if c.Kind == "" {
			return nil, fmt.Errorf("invalid notebook cell %d", i+1)
		}
		if c.ID != "" {
			if !validCellID.MatchString(c.ID) || ids[c.ID] {
				return nil, errors.New("invalid or duplicate notebook cell ID")
			}
			ids[c.ID] = true
		}
		if c.Kind == "code" || c.Kind == "markdown" || c.Kind == "raw" || c.Source != nil {
			if _, err := cellText(c.Source); err != nil {
				return nil, fmt.Errorf("cell %d: %w", i+1, err)
			}
		}
		if c.Outputs != nil {
			var outputs []map[string]json.RawMessage
			if json.Unmarshal(c.Outputs, &outputs) != nil || outputs == nil {
				return nil, fmt.Errorf("invalid outputs in cell %d", i+1)
			}
			for _, out := range outputs {
				var kind string
				if json.Unmarshal(out["output_type"], &kind) != nil || kind == "" {
					return nil, fmt.Errorf("invalid output in cell %d", i+1)
				}
				if kind == "error" && out["traceback"] != nil {
					var trace []string
					if json.Unmarshal(out["traceback"], &trace) != nil {
						return nil, fmt.Errorf("invalid traceback in cell %d", i+1)
					}
				}
			}
		}
	}
	// Keep the suffix order in sync with the editor for older imported notebooks.
	for i, c := range cells {
		if c.ID != "" {
			continue
		}
		base := "cell-" + strconv.Itoa(i)
		id := base
		for suffix := 1; ids[id]; suffix++ {
			id = base + "-" + strconv.Itoa(suffix)
		}
		cells[i].ID = id
		cells[i].generated = true
		ids[id] = true
	}
	return cells, nil
}

func cellText(b json.RawMessage) (string, error) {
	var s string
	if len(b) > 0 && b[0] == '"' && json.Unmarshal(b, &s) == nil {
		return s, nil
	}
	var lines []*string
	if json.Unmarshal(b, &lines) != nil || lines == nil {
		return "", errors.New("invalid cell source")
	}
	var text strings.Builder
	for _, line := range lines {
		if line == nil {
			return "", errors.New("invalid source line")
		}
		text.WriteString(*line)
	}
	return text.String(), nil
}

func Validate(b []byte) error {
	_, err := notebookCells(b)
	return err
}

// Keep the bytes and revision intact. For legacy notebooks expose the same
// IDs to both clients, including the native tool that has no JavaScript.
func parseDocument(content json.RawMessage) (Document, error) {
	cells, err := notebookCells(content)
	if err != nil {
		return Document{}, err
	}
	doc := Document{Content: content, Revision: revision(content)}
	for _, cell := range cells {
		if cell.generated {
			doc.CellIDs = make([]string, len(cells))
			for i, entry := range cells {
				doc.CellIDs[i] = entry.ID
			}
			break
		}
	}
	return doc, nil
}

func (d *Documents) Load(project, file string) (Document, error) {
	if !strings.HasSuffix(strings.ToLower(file), ".ipynb") {
		return Document{}, errors.New("notebook filename must end with .ipynb")
	}
	f, err := d.storage.OpenFile(project, file)
	if err != nil {
		return Document{}, err
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, MaxNotebookBytes+1))
	if err != nil {
		return Document{}, err
	}
	return parseDocument(b)
}
func (d *Documents) Save(ctx context.Context, project, file, expected string, content json.RawMessage) (Document, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if err := d.storage.RequireWrite(); err != nil {
		return Document{}, err
	}
	doc, err := parseDocument(content)
	if err != nil {
		return Document{}, err
	}
	if expected == "" {
		return Document{}, ErrConflict
	}
	before, err := d.Load(project, file)
	switch {
	case errors.Is(err, os.ErrNotExist) && !errors.Is(err, kaggle.ErrProjectNotFound):
		if expected != "*" {
			return Document{}, ErrConflict
		}
	case err != nil:
		// Creating over an existing file is a conflict even if that file cannot be parsed.
		if expected == "*" {
			if f, openErr := d.storage.OpenFile(project, file); openErr == nil {
				f.Close()
				if strings.HasSuffix(strings.ToLower(file), ".ipynb") {
					return Document{}, ErrConflict
				}
			}
		}
		return Document{}, err
	case expected == "*" || before.Revision != expected:
		return Document{}, ErrConflict
	}
	_, err = d.storage.WriteFileVersion(ctx, project, file, expected, bytes.NewReader(content), nil)
	if errors.Is(err, kaggle.ErrFileConflict) {
		return Document{}, ErrConflict
	}
	if err != nil {
		return Document{}, err
	}
	return doc, nil
}

func CellSource(doc Document, cellID string) (string, error) {
	cells, err := notebookCells(doc.Content)
	if err != nil {
		return "", err
	}
	for _, cell := range cells {
		if cell.ID == cellID {
			if cell.Kind != "code" {
				return "", errors.New("only code cells can execute")
			}
			return cellText(cell.Source)
		}
	}
	return "", errors.New("cell no longer exists")
}
