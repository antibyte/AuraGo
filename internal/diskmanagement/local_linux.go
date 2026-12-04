package diskmanagement

import (
	"context"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strconv"

	"golang.org/x/sys/unix"
)

const socketPath = "/run/aurago-disk-service/control.sock"

func dialLocal(ctx context.Context, _, _ string) (net.Conn, error) {
	dialer := net.Dialer{}
	c, err := dialer.DialContext(ctx, "unix", socketPath)
	if err != nil {
		return nil, err
	}
	if uid, e := peerUID(c.(*net.UnixConn)); e != nil || uid != 0 {
		_ = c.Close()
		return nil, Protected
	}
	return c, nil
}

func peerUID(c *net.UnixConn) (uint32, error) {
	raw, err := c.SyscallConn()
	if err != nil {
		return 0, err
	}
	var cred *unix.Ucred
	var ctlErr error
	if err = raw.Control(func(fd uintptr) {
		cred, ctlErr = unix.GetsockoptUcred(int(fd), unix.SOL_SOCKET, unix.SO_PEERCRED)
	}); err != nil {
		return 0, err
	}
	if ctlErr != nil {
		return 0, ctlErr
	}
	return cred.Uid, nil
}

type localListener struct {
	*net.UnixListener
	uid uint32
}

func (l localListener) Accept() (net.Conn, error) {
	for {
		c, err := l.AcceptUnix()
		if err != nil {
			return nil, err
		}
		if uid, err := peerUID(c); err == nil && uid == l.uid {
			return c, nil
		}
		_ = c.Close()
	}
}

func listenLocal(cfg HostConfig) (net.Listener, error) {
	uid, err := strconv.ParseUint(cfg.ClientIdentity, 10, 32)
	if err != nil {
		return nil, fmt.Errorf("client_identity must be the Linux UID of AuraGo")
	}
	if os.Geteuid() != 0 {
		return nil, fmt.Errorf("the disk service must run as root")
	}
	if err = os.MkdirAll(filepath.Dir(socketPath), 0755); err != nil {
		return nil, err
	}
	listener, err := net.ListenUnix("unix", &net.UnixAddr{Name: socketPath, Net: "unix"})
	if err != nil {
		return nil, err
	}
	if err = os.Chown(socketPath, int(uid), -1); err == nil {
		err = os.Chmod(socketPath, 0600)
	}
	if err != nil {
		_ = listener.Close()
		return nil, err
	}
	return localListener{listener, uint32(uid)}, nil
}

func validateMountRoot(path string) error {
	for {
		var stat unix.Stat_t
		if err := unix.Lstat(path, &stat); err != nil {
			return err
		}
		if stat.Uid != 0 || stat.Mode&unix.S_IFMT != unix.S_IFDIR || stat.Mode&0022 != 0 {
			return Protected
		}
		parent := filepath.Dir(path)
		if parent == path {
			return nil
		}
		path = parent
	}
}
