//go:build !linux

package server

import "testing"

func useBusyBox(t *testing.T) { t.Skip("BusyBox runs on Linux only") }
