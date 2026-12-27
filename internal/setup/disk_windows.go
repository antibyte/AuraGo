package setup

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unsafe"

	"aurago/internal/diskmanagement"
	"aurago/internal/fileutil"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/svc"
	"golang.org/x/sys/windows/svc/mgr"
)

func diskFolders() (string, string, error) {
	data, err := windows.KnownFolderPath(windows.FOLDERID_ProgramData, 0)
	if err != nil {
		return "", "", err
	}
	return filepath.Join(data, diskmanagement.ServiceName), filepath.Join(filepath.VolumeName(data)+"\\", "AuraGoMounts"), nil
}

func diskInstallation(id string) (bool, bool, error) {
	dir, mount, err := diskFolders()
	if err != nil {
		return false, false, err
	}
	if _, err := os.Lstat(dir); !os.IsNotExist(err) {
		if !windows.GetCurrentProcessToken().IsElevated() {
			return false, true, nil
		}
		m, err := mgr.Connect()
		if err != nil {
			return false, false, err
		}
		defer m.Disconnect()
		s, err := m.OpenService(diskmanagement.ServiceName)
		if errors.Is(err, windows.ERROR_SERVICE_DOES_NOT_EXIST) {
			return false, true, nil
		}
		if err != nil {
			return false, false, err
		}
		defer s.Close()
		cfg, err := s.Config()
		return cfg.Description == "AuraGo disk management "+id, true, err
	}
	_, err = os.Lstat(mount)
	return false, !os.IsNotExist(err), nil
}

func diskFolderSecurity(sid string) (*windows.SECURITY_DESCRIPTOR, error) {
	acl := "O:BAD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)"
	if sid != "" {
		acl += "(A;;FRFX;;;" + sid + ")"
	}
	return windows.SecurityDescriptorFromString(acl)
}

func createDiskFolder(path, sid string) error {
	sd, err := diskFolderSecurity(sid)
	if err != nil {
		return err
	}
	p, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return err
	}
	sa := &windows.SecurityAttributes{SecurityDescriptor: sd}
	sa.Length = uint32(unsafe.Sizeof(*sa))
	return windows.CreateDirectory(p, sa)
}

func stopDiskService(s *mgr.Service) error {
	st, err := s.Query()
	if err != nil || st.State == svc.Stopped {
		return err
	}
	if _, err = s.Control(svc.Stop); err != nil && !errors.Is(err, windows.ERROR_SERVICE_NOT_ACTIVE) {
		return err
	}
	for deadline := time.Now().Add(45 * time.Second); time.Now().Before(deadline); {
		st, err = s.Query()
		if err != nil || st.State == svc.Stopped {
			return err
		}
		time.Sleep(200 * time.Millisecond)
	}
	return errors.New("disk service did not stop in time")
}

func installDiskService(ctx context.Context, _, path, id string, b []byte, managed bool, mode string) (err error) {
	token := windows.GetCurrentProcessToken()
	if !token.IsElevated() {
		return errors.New("run AuraGo setup as administrator")
	}
	account, err := token.GetTokenUser()
	if err != nil {
		return err
	}
	sid := account.User.Sid.String()
	dir, mount, err := diskFolders()
	if err != nil {
		return err
	}
	volume, err := windows.UTF16PtrFromString(filepath.VolumeName(mount) + "\\")
	if err != nil {
		return err
	}
	var fs [32]uint16
	if windows.GetVolumeInformation(volume, nil, 0, nil, nil, nil, &fs[0], uint32(len(fs))) != nil || windows.UTF16ToString(fs[:]) != "NTFS" {
		return errors.New("the disk service requires an NTFS mount directory")
	}
	m, err := mgr.Connect()
	if err != nil {
		return err
	}
	defer m.Disconnect()
	bin := filepath.Join(dir, "aurago-disk-service.exe")
	policy := filepath.Join(dir, "config.json")
	state := filepath.Join(dir, "mounts.json")
	args := []string{"--config", policy, "--state", state}
	description := "AuraGo disk management " + id
	var previous []byte
	s, err := m.OpenService(diskmanagement.ServiceName)
	defer func() {
		if s != nil {
			_ = s.Close()
		}
	}()
	if err == nil {
		cfg, e := s.Config()
		if e != nil {
			return e
		}
		if !managed || cfg.Description != description || cfg.BinaryPathName != windows.ComposeCommandLine(append([]string{bin}, args...)) {
			return errors.New("existing disk service left unchanged")
		}
	} else {
		if managed || !errors.Is(err, windows.ERROR_SERVICE_DOES_NOT_EXIST) {
			return err
		}
		if err = createDiskFolder(dir, ""); err != nil {
			return err
		}
		defer func() {
			if err != nil {
				_ = os.Remove(dir)
			}
		}()
		if err = createDiskFolder(mount, sid); err != nil {
			return err
		}
		defer func() {
			if err != nil {
				_ = os.Remove(mount)
			}
		}()
	}
	real, err := fileutil.FinalPath(dir)
	if err != nil || !strings.EqualFold(real, dir) || diskmanagement.CheckServiceDirectory(dir) != nil {
		return errors.New("unsafe disk service directory")
	}
	c, err := openDiskClient(path, os.Getenv("AURAGO_MASTER_KEY"), sid, mount, !managed)
	if err != nil {
		return err
	}
	if managed {
		host, e := diskmanagement.LoadHostConfig(policy)
		if e != nil || host.ClientIdentity != sid || !strings.EqualFold(host.TokenSHA256, c.policy.TokenSHA256) {
			return errors.New("check the existing disk policy, Vault pairing and service account")
		}
		st, e := s.Query()
		if e != nil {
			return e
		}
		if st.State != svc.Running && mode != "enable" {
			return errors.New("disk service is stopped; use --disk-management to restart it")
		}
		previous, err = os.ReadFile(bin)
		if err != nil {
			return err
		}
		if bytes.Equal(previous, b) {
			if st.State == svc.Stopped {
				if err = s.Start(); err != nil {
					return err
				}
			}
			return c.confirm(false)
		}
		if err = stopDiskService(s); err != nil {
			return err
		}
	} else {
		c.policy.DriveLetters = "XYZ"
		c.policy.ProtectedPaths = append(c.policy.ProtectedPaths, dir)
		data, e := json.Marshal(c.policy)
		if e != nil {
			return e
		}
		if err = fileutil.WriteFileContext(ctx, policy, data, 0600); err != nil {
			return err
		}
		defer func() {
			if err != nil {
				_ = os.Remove(policy)
			}
		}()
		if _, err = diskmanagement.LoadHostConfig(policy); err != nil {
			return err
		}
	}
	defer func() {
		if err == nil {
			return
		}
		if s != nil {
			if e := stopDiskService(s); e != nil {
				err = errors.Join(err, e)
				return
			}
		}
		if managed {
			if e := fileutil.WriteFileContext(context.Background(), bin, previous, 0755); e != nil {
				err = errors.Join(err, fmt.Errorf("restore disk service: %w", e))
			} else {
				err = errors.Join(err, s.Start())
			}
		} else {
			if s != nil {
				err = errors.Join(err, s.Delete())
			}
			_ = os.Remove(bin)
		}
	}()
	if err = fileutil.WriteFileContext(ctx, bin, b, 0755); err != nil {
		return err
	}
	if !managed {
		s, err = m.CreateService(diskmanagement.ServiceName, bin, mgr.Config{DisplayName: "AuraGo Desktop Disk Service", Description: description, StartType: mgr.StartAutomatic}, args...)
		if err != nil {
			return err
		}
	}
	if err = s.Start(); err != nil {
		return err
	}
	return c.confirm(!managed)
}
