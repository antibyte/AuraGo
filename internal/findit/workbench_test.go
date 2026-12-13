package findit

import (
	"context"
	"database/sql"
	"encoding/json"
	"path/filepath"
	"testing"
)

func TestFavoriteMigrationAndReplay(t *testing.T) {
	path := filepath.Join(t.TempDir(), "findit.db")
	store, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	item := createTestItem(t, store, "Cap", "C11", "piece", false, nil)
	other := createTestItem(t, store, "Cap", "C12", "piece", false, nil)
	location := createTestLocation(t, store, "Drawer", "")
	received, err := executeTest(t, store, "stock", "", "", 0, "pre-v2", map[string]any{
		"kind": "receive", "quantity": "9", "item_id": other.ID, "location_id": location.ID,
	})
	if err != nil {
		t.Fatal(err)
	}
	created, err := executeTest(t, store, "create", "projects", "", 0, "", map[string]any{
		"name": "Radio", "lines": []map[string]any{{"item_id": other.ID, "quantity": "2"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	project := created.(Project)
	if _, err := executeTest(t, store, "project_status", "projects", project.ID, project.Version, "release", map[string]any{"status": "released"}); err != nil {
		t.Fatal(err)
	}
	if _, err := executeTest(t, store, "reserve", "", "", 0, "hold", map[string]any{
		"project_id": project.ID, "line_id": project.Lines[0].ID, "stock_id": received.(StockCommandResult).Stock.ID, "quantity": "2",
	}); err != nil {
		t.Fatal(err)
	}
	// The v1 schema has all the same inventory tables but no favorite table.
	if _, err := store.db.Exec("DROP TABLE item_favorites; PRAGMA user_version=1"); err != nil {
		t.Fatal(err)
	}
	if err := store.Close(); err != nil {
		t.Fatal(err)
	}
	store, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	backups, err := filepath.Glob(path + ".findit-v1-*.bak")
	if err != nil || len(backups) != 1 {
		t.Fatalf("migration backup: %v, %v", backups, err)
	}
	backup, err := sql.Open("sqlite", backups[0])
	if err != nil {
		t.Fatal(err)
	}
	defer backup.Close()
	for _, check := range []struct {
		db      *sql.DB
		version int
	}{{backup, 1}, {store.db, 2}} {
		for query, want := range map[string]int{
			"PRAGMA user_version": check.version, "SELECT count(*) FROM items": 2,
			"SELECT count(*) FROM project_lines": 1, "SELECT sum(quantity_micro) FROM stocks": 9_000_000,
			"SELECT count(*) FROM command_replays":                           3,
			"SELECT sum(quantity_micro) FROM reservations":                   2_000_000,
			"SELECT count(*) FROM sqlite_master WHERE name='item_favorites'": check.version - 1,
		} {
			var got int
			if err := check.db.QueryRow(query).Scan(&got); err != nil || got != want {
				t.Fatalf("%s: %v, %v (want %v)", query, got, err, want)
			}
		}
	}
	set := func(version int64, request string, value any) (any, error) {
		return executeTest(t, store, "set_favorite", "items", item.ID, version, request, map[string]any{"favorite": value})
	}
	for _, bad := range []any{nil, "true", 1} {
		if _, err := set(item.Version, "invalid", bad); ErrorCode(err) != "invalid" {
			t.Fatalf("invalid value %v accepted: %v", bad, err)
		}
	}
	if _, err := set(item.Version, "", true); ErrorCode(err) != "invalid" {
		t.Fatal("missing request id")
	}
	first, err := set(item.Version, "star", true)
	if err != nil || !first.(FavoriteResult).Favorite || first.(FavoriteResult).Version != item.Version+1 {
		t.Fatalf("star: %#v %v", first, err)
	}
	if same, err := set(first.(FavoriteResult).Version, "same", true); err != nil || same != first {
		t.Fatalf("setting an existing star changed the item: %#v %v", same, err)
	}
	if _, err := set(item.Version, "stale", false); ErrorCode(err) != "conflict" {
		t.Fatal("stale update accepted")
	}
	if _, err := set(item.Version, "star", false); ErrorCode(err) != "conflict" {
		t.Fatal("reused receipt accepted")
	}
	favorites := func(want int) {
		t.Helper()
		found, err := store.Query(context.Background(), QueryRequest{Operation: "search", Entity: "items", Query: "Cap", FavoritesOnly: true})
		if err != nil || found.(SearchResult).Total != want || (want == 1 && !found.(SearchResult).Items[0].(Item).Favorite) {
			t.Fatalf("favorites: %v %v", found, err)
		}
	}
	favorites(1)
	second, err := set(first.(FavoriteResult).Version, "remove", false)
	if err != nil {
		t.Fatal(err)
	}
	replay, err := set(item.Version, "star", true)
	original, _ := json.Marshal(first)
	if err != nil || string(replay.(json.RawMessage)) != string(original) {
		t.Fatalf("receipt replay: %v", err)
	}
	favorites(0)
	third, err := set(second.(FavoriteResult).Version, "again", true)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = executeTest(t, store, "archive", "items", item.ID, third.(FavoriteResult).Version, "archive", map[string]any{}); err != nil {
		t.Fatal(err)
	}
	favorites(0)
	archived, err := store.Query(context.Background(), QueryRequest{Operation: "get", Entity: "items", ID: item.ID})
	if err != nil || archived.(Item).Favorite {
		t.Fatal("archived favorite was retained")
	}
}

func TestLocationContentsExactScope(t *testing.T) {
	store := openTestStore(t)
	room := createTestLocation(t, store, "Lab", "")
	drawer := createTestLocation(t, store, "Tray", room.ID)
	box := createTestLocation(t, store, "Box", drawer.ID)
	outside := createTestLocation(t, store, "Elsewhere", "")
	item := createTestItem(t, store, "A resistor", "R1", "piece", false, map[string]any{"resistance_ohms": 4700})
	cable := createTestItem(t, store, "Wire", "W1", "m", false, nil)
	command := func(op, entity, id string, version int64, key string, data map[string]any) any {
		t.Helper()
		result, err := executeTest(t, store, op, entity, id, version, key, data)
		if err != nil {
			t.Fatalf("%s: %v", key, err)
		}
		return result
	}
	receive := func(part Item, loc Location, qty, key string) StockRecord {
		return command("stock", "", "", 0, key, map[string]any{"kind": "receive", "quantity": qty, "item_id": part.ID, "location_id": loc.ID, "lot": key}).(StockCommandResult).Stock
	}
	stock := receive(item, box, "10", "box")
	receive(item, drawer, "2", "drawer")
	receive(item, drawer, "3", "drawer2")
	receive(item, outside, "100", "outside")
	receive(cable, room, "0.000001", "wire")
	p := command("create", "projects", "", 0, "create", map[string]any{"name": "Build", "lines": []map[string]any{{"item_id": item.ID, "quantity": "7"}}}).(Project)
	p = command("project_status", "projects", p.ID, p.Version, "release", map[string]any{"status": "released"}).(Project)
	for _, n := range []string{"2", "4"} {
		command("reserve", "", "", 0, "hold"+n, map[string]any{"project_id": p.ID, "line_id": p.Lines[0].ID, "stock_id": stock.ID, "quantity": n})
	}
	for _, tc := range []struct {
		loc                       Location
		scope, query              string
		offset, total             int
		hand, reserved, available string
	}{
		{room, "", "", 0, 2, "15", "6", "9"},
		{room, "subtree", "", 1, 2, "0.000001", "0", "0.000001"},
		{drawer, "direct", "", 0, 1, "5", "0", "5"},
		{box, "direct", "4k7", 0, 1, "10", "6", "4"},
		{room, "direct", "R1", 0, 0, "", "", ""},
		{room, "subtree", "Wire", 0, 1, "0.000001", "0", "0.000001"},
	} {
		result, err := store.Query(context.Background(), QueryRequest{Operation: "location_contents", Entity: "locations", ID: tc.loc.ID, LocationScope: tc.scope, Query: tc.query, Limit: 1, Offset: tc.offset})
		if err != nil {
			t.Fatal(err)
		}
		page := result.(SearchResult)
		if page.Total != tc.total || len(page.Items) != min(1, tc.total) {
			t.Fatalf("page %+v: %+v", tc, page)
		}
		if tc.total > 0 {
			got := page.Items[0].(LocationContent).Availability
			if got.OnHand != tc.hand || got.Reserved != tc.reserved || got.Available != tc.available {
				t.Fatalf("%+v: %+v", tc, got)
			}
		}
	}
	if _, err := store.Query(context.Background(), QueryRequest{Operation: "location_contents", Entity: "locations", ID: room.ID, LocationScope: "all"}); ErrorCode(err) != "invalid" {
		t.Fatal("invalid scope")
	}
}
