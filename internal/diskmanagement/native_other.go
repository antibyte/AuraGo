//go:build !linux && !windows

package diskmanagement

import (
	"context"
	"net"
	"os"
)

type nativeBackend struct{ config HostConfig }

func renameNoReplace(*os.Root, string, *os.Root, string) error { return Unsupported }
func validateMountRoot(string) error                           { return Unsupported }

func (nativeBackend) inventory(context.Context, HostConfig, bool) ([]Disk, error) {
	return nil, Unsupported
}
func (nativeBackend) attach(context.Context, Volume, string, bool) error { return Unsupported }
func (nativeBackend) detach(context.Context, Volume, MountPath) error    { return Unsupported }
func listenLocal(HostConfig) (net.Listener, error)                       { return nil, Unsupported }
func dialLocal(context.Context, string, string) (net.Conn, error)        { return nil, Unsupported }
func fileMountProof(*os.File) (string, string, error)                    { return "", "", Unsupported }
func safeReadFlags() int                                                 { return os.O_RDONLY }
func isReparsePoint(os.FileInfo) bool                                    { return false }
