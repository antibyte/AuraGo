//go:build !windows

package systemguard

import (
	"context"
	"os"
)

func localFileAccess(ctx context.Context, path string, directory bool) (bool, error) {
	if err := ctx.Err(); err != nil {
		return false, err
	}
	info, err := os.Stat(path)
	if err != nil {
		return false, err
	}
	if directory && info.IsDir() {
		return info.Mode().Perm()&0o022 != 0, nil
	}
	if directory || !info.Mode().IsRegular() {
		return false, errUnavailable
	}
	return info.Mode().Perm()&0o066 != 0, nil
}
