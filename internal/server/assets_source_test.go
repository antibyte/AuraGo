package server

import (
	"io/fs"
	"log/slog"
	"os"
	"testing"

	"aurago/internal/testutil"
)

func TestMain(m *testing.M) {
	// Every test builds its routes from the same UI, so they share one translation load.
	loadRouteTranslations = func(fs.FS, *slog.Logger) { loadUITranslations() }
	// The isolated router check has no game assets and a 30-second process budget.
	if os.Getenv(routerIngressChildEnv) == "1" {
		os.Exit(m.Run())
	}
	os.Exit(testutil.RunWithGameMakerAssets(m.Run))
}
