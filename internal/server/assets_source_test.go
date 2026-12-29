package server

import (
	"os"
	"testing"

	"aurago/internal/testutil"
)

func TestMain(m *testing.M) {
	// The isolated router check has no game assets and a 30-second process budget.
	if os.Getenv(routerIngressChildEnv) == "1" {
		os.Exit(m.Run())
	}
	os.Exit(testutil.RunWithGameMakerAssets(m.Run))
}
