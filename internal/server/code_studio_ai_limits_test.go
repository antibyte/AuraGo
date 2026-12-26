package server

import (
	"testing"
	"time"
)

// One browser that takes all slots does not keep another one out.
func TestCodeStudioAISlotsAreFair(t *testing.T) {
	limiter, allowed, now := codeStudioAILimiterOf(&Server{}), codeStudioAIAllowance{group: "g", slots: 2, perMinute: 9}, time.Now()
	enter := func(key string) func(bool) {
		t.Helper()
		leave, err := limiter.enter(allowed, key, now)
		if err != nil {
			t.Fatalf("%s: %v", key, err)
		}
		return leave
	}
	busy := func(key string) {
		t.Helper()
		_, err := limiter.enter(allowed, key, now)
		requireCodeStudioError(t, err, 429, "ai_busy")
	}
	first, second := enter("a"), enter("a")
	busy("a")
	other := enter("b")
	busy("b")
	first(true)
	busy("a") // the slots of the server are still taken
	other(true)
	third := enter("a")
	second(true)
	third(true)
	if len(limiter.running) != 0 {
		t.Fatalf("slots taken: %v", limiter.running)
	}
}
