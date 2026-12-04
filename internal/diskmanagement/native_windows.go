package diskmanagement

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

type nativeBackend struct{ config HostConfig }

const diskInventoryScript = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$result = @(foreach ($disk in Get-Disk) {
  $partitions = @(foreach ($part in Get-Partition -DiskNumber $disk.Number -ErrorAction SilentlyContinue) {
    $vol = Get-Volume -Partition $part -ErrorAction SilentlyContinue | Select-Object -First 1
    @{
      guid = [string]$vol.Path
      name = [string]$vol.FileSystemLabel
      format = [string]$vol.FileSystem
      size = [uint64]$part.Size
      offset = [uint64]$part.Offset
      paths = @($part.AccessPaths | Where-Object { $_ -match '^[A-Za-z]:\\' })
      protected = [bool]($part.IsBoot -or $part.IsSystem -or $part.IsHidden -or $part.IsShadowCopy -or $part.IsOffline -or $disk.IsOffline -or $disk.IsClustered -or ($disk.PartitionStyle -eq 'GPT' -and [string]$part.GptType -notmatch 'ebd0a0a2-b9e5-4433-87c0-68b6b72699c7'))
      readonly = [bool]($part.IsReadOnly -or $disk.IsReadOnly)
    }
  })
  @{name = [string]$disk.FriendlyName; number = $disk.Number; size = [uint64]$disk.Size; unique_id = [string]$disk.UniqueId; volumes = $partitions }
})
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
ConvertTo-Json -InputObject $result -Depth 6 -Compress
`

type windowsDisk struct {
	Name     string
	Number   int
	Size     uint64
	UniqueID string `json:"unique_id"`
	Volumes  []struct {
		GUID, Name, Format  string
		Size, Offset        uint64
		Paths               []string
		Protected, ReadOnly bool
	}
}

func (nativeBackend) inventory(ctx context.Context, cfg HostConfig, withUsage bool) ([]Disk, error) {
	system, err := windows.GetSystemDirectory()
	if err != nil {
		return nil, Unavailable
	}
	powershell := filepath.Join(system, "WindowsPowerShell", "v1.0", "powershell.exe")
	out, err := collectInventory(exec.CommandContext(ctx, powershell, "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", diskInventoryScript))
	if err != nil {
		return nil, err
	}
	var native []windowsDisk
	if err = json.Unmarshal(out, &native); err != nil {
		return nil, Unavailable
	}
	disks := make([]Disk, 0, len(native))
	for _, d := range native {
		disk := Disk{Name: d.Name, Device: fmt.Sprintf("Disk %d", d.Number), Size: d.Size, Volumes: []Volume{}}
		for _, x := range d.Volumes {
			guid := volumeGUID(x.GUID)
			v := Volume{
				Name: x.Name, Device: x.GUID, Format: x.Format, Size: x.Size, driverKey: guid,
				Paths: []MountPath{}, Protected: x.Protected, Auto: d.UniqueID != "",
			}
			switch strings.ToUpper(x.Format) {
			case "NTFS", "EXFAT", "FAT32", "FAT":
				v.Supported = guid != ""
			}
			if guid != "" {
				v.ID = identity(guid, d.UniqueID, fmt.Sprint(x.Offset))
			}
			for _, target := range x.Paths {
				if systemMount(target, cfg) {
					v.Protected = true
				}
				p := MountPath{Path: filepath.Clean(target), ReadOnly: x.ReadOnly, CanShare: publishedPath(cfg, target)}
				if actual := mountedGUID(target); actual != "" && actual == guid {
					p.HostProof, p.FileProof = guid, guid
					if withUsage {
						name, _ := windows.UTF16PtrFromString(withBackslash(target))
						var free uint64
						if windows.GetDiskFreeSpaceEx(name, &free, nil, nil) == nil {
							p.Free = &free
						}
					}
				}
				v.Paths = append(v.Paths, p)
			}
			disk.Volumes = append(disk.Volumes, v)
		}
		disks = append(disks, disk)
	}
	return disks, nil
}

var (
	kernel32               = windows.NewLazySystemDLL("kernel32.dll")
	setVolumeMountPoint    = kernel32.NewProc("SetVolumeMountPointW")
	deleteVolumeMountPoint = kernel32.NewProc("DeleteVolumeMountPointW")
	getLogicalDrives       = kernel32.NewProc("GetLogicalDrives")
)

func (n nativeBackend) attach(ctx context.Context, v Volume, target string, _ bool) error {
	if v.driverKey == "" || mountedGUID(target) != "" {
		return Conflict
	}
	target = withBackslash(target)
	if len(target) == 3 && target[1:] == `:\` {
		for _, p := range v.Paths {
			if len(withBackslash(p.Path)) == 3 {
				return Conflict
			}
		}
		mask, _, _ := getLogicalDrives.Call()
		if target[0] < 'D' || target[0] > 'Z' || mask == 0 || mask&(1<<(target[0]-'A')) != 0 {
			return Conflict
		}
	} else if err := emptyMountDirectory(n.config.MountRoot, target); err != nil {
		return err
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	p, _ := windows.UTF16PtrFromString(target)
	src, _ := windows.UTF16PtrFromString(v.driverKey + `\`)
	status, _, err := setVolumeMountPoint.Call(uintptr(unsafe.Pointer(p)), uintptr(unsafe.Pointer(src)))
	if status == 0 {
		return windowsMountError(err)
	}
	return nil
}

func (nativeBackend) detach(ctx context.Context, v Volume, path MountPath) error {
	if v.driverKey == "" || mountedGUID(path.Path) != v.driverKey || path.HostProof != v.driverKey {
		return Conflict
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	p, _ := windows.UTF16PtrFromString(withBackslash(path.Path))
	status, _, err := deleteVolumeMountPoint.Call(uintptr(unsafe.Pointer(p)))
	if status == 0 {
		return windowsMountError(err)
	}
	return nil
}

func withBackslash(path string) string { return strings.TrimRight(path, `\`) + `\` }

func mountedGUID(target string) string {
	path, err := windows.UTF16PtrFromString(withBackslash(target))
	if err != nil {
		return ""
	}
	var name [128]uint16
	if windows.GetVolumeNameForVolumeMountPoint(path, &name[0], uint32(len(name))) != nil {
		return ""
	}
	return volumeGUID(windows.UTF16ToString(name[:]))
}

func volumeGUID(path string) string {
	path = strings.ToLower(path)
	end := strings.IndexByte(path, '}')
	if !strings.HasPrefix(path, `\\?\volume{`) || end != len(`\\?\volume{`)+36 {
		return ""
	}
	return path[:end+1]
}

func windowsMountError(err error) error {
	switch err {
	case windows.ERROR_DIR_NOT_EMPTY, windows.ERROR_ALREADY_ASSIGNED, windows.ERROR_ALREADY_EXISTS:
		return Conflict
	case windows.ERROR_ACCESS_DENIED, windows.ERROR_PRIVILEGE_NOT_HELD:
		return Protected
	case windows.ERROR_SHARING_VIOLATION, windows.ERROR_BUSY:
		return Busy
	default:
		return Unavailable
	}
}

func fileMountProof(f *os.File) (string, string, error) {
	buf := make([]uint16, 32768)
	const volumeNameGUID = 1
	n, err := windows.GetFinalPathNameByHandle(windows.Handle(f.Fd()), &buf[0], uint32(len(buf)), volumeNameGUID)
	if err != nil || n >= uint32(len(buf)) {
		return "", "", Unavailable
	}
	proof := volumeGUID(windows.UTF16ToString(buf[:n]))
	if proof == "" {
		return "", "", Unavailable
	}
	return proof, proof, nil
}

func safeReadFlags() int { return os.O_RDONLY }

func isReparsePoint(info os.FileInfo) bool {
	s, ok := info.Sys().(*syscall.Win32FileAttributeData)
	return !ok || s.FileAttributes&windows.FILE_ATTRIBUTE_REPARSE_POINT != 0
}
