package diskmanagement

import (
	"context"
	"net"
	"path/filepath"
	"unsafe"

	winio "github.com/tailscale/go-winio"
	"golang.org/x/sys/windows"
)

const (
	pipePath   = `\\.\pipe\AuraGoDiskService`
	pipeAccess = windows.FILE_READ_DATA | windows.FILE_WRITE_DATA | windows.FILE_READ_ATTRIBUTES | windows.SYNCHRONIZE | windows.READ_CONTROL
)

func listenLocal(cfg HostConfig) (net.Listener, error) {
	sid, err := windows.StringToSid(cfg.ClientIdentity)
	if err != nil {
		return nil, err
	}
	return winio.ListenPipe(pipePath, &winio.PipeConfig{
		SecurityDescriptor: "D:P(A;;GA;;;SY)(A;;GA;;;BA)(A;;0x00120083;;;" + sid.String() + ")",
	})
}

func dialLocal(ctx context.Context, _, _ string) (net.Conn, error) {
	conn, err := winio.DialPipeAccess(ctx, pipePath, pipeAccess)
	if err != nil {
		return nil, err
	}
	f, ok := conn.(interface{ Fd() uintptr })
	if !ok || !isDiskServicePipe(windows.Handle(f.Fd())) {
		_ = conn.Close()
		return nil, Protected
	}
	return conn, nil
}

func isDiskServicePipe(pipe windows.Handle) bool {
	var pid uint32
	if windows.GetNamedPipeServerProcessId(pipe, &pid) != nil || pid == 0 {
		return false
	}
	scm, err := windows.OpenSCManager(nil, nil, windows.SC_MANAGER_CONNECT)
	if err != nil {
		return false
	}
	defer windows.CloseServiceHandle(scm)
	name, _ := windows.UTF16PtrFromString(ServiceName)
	h, err := windows.OpenService(scm, name, windows.SERVICE_QUERY_STATUS)
	if err != nil {
		return false
	}
	defer windows.CloseServiceHandle(h)
	var status windows.SERVICE_STATUS_PROCESS
	var needed uint32
	err = windows.QueryServiceStatusEx(h, windows.SC_STATUS_PROCESS_INFO,
		(*byte)(unsafe.Pointer(&status)), uint32(unsafe.Sizeof(status)), &needed)
	return err == nil && status.ProcessId == pid && status.CurrentState == windows.SERVICE_RUNNING
}

func validateMountRoot(path string) error {
	volume := filepath.VolumeName(path)
	if len(volume) != 2 || volume[1] != ':' {
		return Protected
	}
	return CheckServiceDirectory(path)
}

// CheckServiceDirectory rejects ownership or write access outside SYSTEM and Administrators.
func CheckServiceDirectory(path string) error {
	admin := func(sid *windows.SID) bool {
		return sid.IsWellKnown(windows.WinLocalSystemSid) || sid.IsWellKnown(windows.WinBuiltinAdministratorsSid)
	}
	security, err := windows.GetNamedSecurityInfo(path, windows.SE_FILE_OBJECT, windows.OWNER_SECURITY_INFORMATION|windows.DACL_SECURITY_INFORMATION)
	if err != nil {
		return err
	}
	owner, _, err := security.Owner()
	if err != nil || owner == nil || !admin(owner) {
		return Protected
	}
	acl, _, err := security.DACL()
	if err != nil || acl == nil {
		return Protected
	}
	const fileDeleteChild = 0x0040
	const changes = windows.GENERIC_ALL | windows.GENERIC_WRITE | windows.DELETE | windows.WRITE_DAC |
		windows.WRITE_OWNER | windows.FILE_WRITE_DATA | windows.FILE_APPEND_DATA | windows.FILE_WRITE_ATTRIBUTES |
		windows.FILE_WRITE_EA | fileDeleteChild
	for i := uint32(0); i < uint32(acl.AceCount); i++ {
		var entry *windows.ACCESS_ALLOWED_ACE
		if err = windows.GetAce(acl, i, &entry); err != nil {
			return err
		}
		switch entry.Header.AceType {
		case windows.ACCESS_ALLOWED_ACE_TYPE:
			if uint32(entry.Mask)&changes != 0 && !admin((*windows.SID)(unsafe.Pointer(&entry.SidStart))) {
				return Protected
			}
		case windows.ACCESS_DENIED_ACE_TYPE:
		default:
			return Protected
		}
	}
	return nil
}
