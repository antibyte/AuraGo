package lower

import (
	"testing"

	"aurago/internal/wasbas/interp"
)

// An implicit QB array of rank 7 would exceed rtlib.MaxLen: it raises error 7
// where it is allocated (the prologue, so line 0), not an internal error.
func TestImplicitArrayRank7RaisesOutOfMemory(t *testing.T) {
	runCases(t, []runCase{
		{name: "rank 7", src: lines("'$DIALECT: QB", "a(1, 1, 1, 1, 1, 1, 1) = 1", "PRINT \"ok\""), stop: interp.StopError, err: 7, line: 0},
	})
}

// The generated GOSUB stack overflow (error 28) stays fatal under a handler.
func TestGosubOverflowFatalUnderHandler(t *testing.T) {
	runCases(t, []runCase{
		{name: "gosub 28", src: lines("'$DIALECT: QB", "ON ERROR RESUME NEXT", "a:", "GOSUB a", "PRINT \"after\""), stop: interp.StopError, err: 28, line: 4},
	})
}
