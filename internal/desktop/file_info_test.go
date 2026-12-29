package desktop

import (
	"encoding/json"
	"io/fs"
	"testing"
	"testing/fstest"
	"time"
)

func TestFileEntryCreationTime(t *testing.T) {
	modified := time.Date(2026, 12, 1, 12, 30, 0, 0, time.UTC)
	info, err := fs.Stat(fstest.MapFS{"note": {ModTime: modified}}, "note")
	if err != nil {
		t.Fatal(err)
	}
	entry := FileEntry{Modified: info.ModTime(), Created: getCreationTime(info)}
	if !entry.Created.IsZero() {
		t.Fatalf("unknown creation time inferred from file metadata: %v", entry.Created)
	}
	for _, created := range []time.Time{{}, modified.Add(-time.Hour)} {
		entry.Created = created
		data, err := json.Marshal(entry)
		if err != nil {
			t.Fatal(err)
		}
		var fields map[string]any
		if err := json.Unmarshal(data, &fields); err != nil {
			t.Fatal(err)
		}
		got, present := fields["created"]
		if fields["modified"] != modified.Format(time.RFC3339) || present != !created.IsZero() || (present && got != created.Format(time.RFC3339)) {
			t.Fatalf("incorrect timestamps for creation time %v: %s", created, data)
		}
	}
}
