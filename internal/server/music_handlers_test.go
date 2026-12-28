package server

import (
	"errors"
	"testing"
)

func TestLocalMusicTestErrorCodeKeepsOnlyKnownStates(t *testing.T) {
	for _, test := range []struct {
		name string
		err  error
		want string
	}{
		{name: "standby", err: errors.New("acestep_standby"), want: "acestep_standby"},
		{name: "starting", err: errors.New("acestep_starting"), want: "acestep_starting"},
		{name: "busy", err: errors.New("acestep_busy"), want: "acestep_busy"},
		{name: "model readiness", err: errors.New("acestep_models_not_ready"), want: "acestep_models_not_ready"},
		{name: "profile changed", err: errors.New("acestep_profile_changed"), want: "acestep_profile_changed"},
		{name: "unknown details are hidden", err: errors.New("https://private-host.invalid/runtime secret"), want: "acestep_not_ready"},
		{name: "nil", want: "acestep_not_ready"},
	} {
		t.Run(test.name, func(t *testing.T) {
			if got := localMusicTestErrorCode(test.err); got != test.want {
				t.Fatalf("localMusicTestErrorCode() = %q, want %q", got, test.want)
			}
		})
	}
}
