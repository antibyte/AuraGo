//go:build !linux && !windows

package setup

import (
	"context"

	"aurago/internal/diskmanagement"
)

func diskInstallation(string) (bool, bool, error) { return false, false, nil }
func installDiskService(context.Context, string, string, string, []byte, bool, string) error {
	return diskmanagement.Unsupported
}
