package desktop

import "testing"

func TestBuiltinVoxelTerritoryApp(t *testing.T) {
	for _, app := range BuiltinApps() {
		if app.ID != "voxel-territory" {
			continue
		}
		if app.Name != "Voxel Territory" || app.Runtime != BuiltinRuntime || app.Category != "games" || app.Entry != "builtin://voxel-territory" || app.Metadata["open_maximized"] != "true" || app.Metadata["logo_path"] != "/img/desktop-icons/voxel-territory.svg" || len(app.Requires)+len(app.Permissions) != 0 {
			t.Fatalf("unexpected Voxel Territory manifest: %+v", app)
		}
		return
	}
	t.Fatal("missing built-in Voxel Territory")
}
