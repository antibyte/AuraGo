package compiler

import (
	"testing"
	"time"
)

func TestDeadlineGrowsWithSourceSize(t *testing.T) {
	for _, c := range []struct {
		size int
		want time.Duration
	}{
		{0, 5 * time.Second},
		{128 << 10, 5 * time.Second},
		{128<<10 + 1, 10 * time.Second},
		{192 << 10, 10 * time.Second},
		{192<<10 + 1, 15 * time.Second},
		{512 << 10, 35 * time.Second},
		{640 << 10, 45 * time.Second},
		{2 << 20, 45 * time.Second},
	} {
		if got := deadlineFor(c.size); got != c.want {
			t.Errorf("deadlineFor(%d) = %v, want %v", c.size, got, c.want)
		}
	}
}
