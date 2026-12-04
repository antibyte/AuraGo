package diskmanagement

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"

	"golang.org/x/sys/unix"
)

type nativeBackend struct{ config HostConfig }

type blockDevice struct {
	Path     string        `json:"path"`
	Type     string        `json:"type"`
	Size     uint64        `json:"size"`
	Label    string        `json:"label"`
	Model    string        `json:"model"`
	Format   string        `json:"fstype"`
	UUID     string        `json:"uuid"`
	PartUUID string        `json:"partuuid"`
	PartType string        `json:"parttype"`
	Device   string        `json:"maj:min"`
	WWN      string        `json:"wwn"`
	Serial   string        `json:"serial"`
	ReadOnly bool          `json:"ro"`
	Children []blockDevice `json:"children"`
}

type linuxMount struct {
	id, device, root, path string
	readonly               bool
}

func linuxMounts() ([]linuxMount, error) {
	raw, err := os.ReadFile("/proc/self/mountinfo")
	if err != nil {
		return nil, err
	}
	var mounts []linuxMount
	for line := range strings.SplitSeq(string(raw), "\n") {
		fields := strings.Fields(line)
		if len(fields) >= 10 {
			mounts = append(mounts, linuxMount{
				id: fields[0], device: fields[2], root: unescapeMountField(fields[3]),
				path: unescapeMountField(fields[4]), readonly: strings.HasPrefix(fields[5]+",", "ro,"),
			})
		}
	}
	return mounts, nil
}

func unescapeMountField(s string) string {
	return strings.NewReplacer(`\040`, " ", `\011`, "\t", `\012`, "\n", `\134`, `\`).Replace(s)
}

func (nativeBackend) inventory(ctx context.Context, cfg HostConfig, withUsage bool) ([]Disk, error) {
	out, err := runInventory(ctx, "/usr/bin/lsblk",
		"--json", "--tree", "--bytes", "--output",
		"PATH,TYPE,SIZE,LABEL,MODEL,FSTYPE,UUID,PARTUUID,PARTTYPE,MAJ:MIN,WWN,SERIAL,RO")
	if err != nil {
		return nil, err
	}
	var blocks struct {
		Devices []blockDevice `json:"blockdevices"`
	}
	if err := json.Unmarshal(out, &blocks); err != nil {
		return nil, Unavailable
	}
	mounts, err := linuxMounts()
	if err != nil {
		return nil, Unavailable
	}
	boot, err := os.ReadFile("/proc/sys/kernel/random/boot_id")
	if err != nil {
		return nil, Unavailable
	}
	disks := make([]Disk, 0, len(blocks.Devices))
	for _, block := range blocks.Devices {
		disk := Disk{Name: strings.TrimSpace(block.Model), Device: block.Path, Size: block.Size}
		hardware := strings.TrimSpace(block.WWN)
		if hardware == "" {
			hardware = strings.TrimSpace(block.Serial)
		}
		if block.Format != "" || len(block.Children) == 0 || block.Type != "disk" {
			disk.Volumes = append(disk.Volumes, linuxVolume(block, block.Type != "disk", hardware, mounts, string(boot), cfg, withUsage))
		}
		for _, child := range block.Children {
			disk.Volumes = append(disk.Volumes, linuxVolume(child, block.Type != "disk" || child.Type != "part", hardware, mounts, string(boot), cfg, withUsage))
		}
		disks = append(disks, disk)
	}
	return disks, nil
}

func linuxVolume(b blockDevice, complex bool, hardware string, mounts []linuxMount, boot string, cfg HostConfig, withUsage bool) Volume {
	v := Volume{
		Name: b.Label, Device: b.Path, Format: b.Format, Size: b.Size, Paths: []MountPath{},
		Supported: linuxDriver(b.Format) != "" && b.UUID != "" && !complex,
		Auto:      hardware != "", driverKey: b.Device,
		Protected: complex || b.Format == "swap",
	}
	if b.UUID != "" && (b.Type != "part" || b.PartUUID != "" || hardware != "") {
		v.ID = identity(b.UUID, b.PartUUID, strings.ToLower(hardware))
	}
	switch strings.ToLower(b.PartType) {
	case "c12a7328-f81f-11d2-ba4b-00a0c93ec93b", "21686148-6449-6e6f-744e-656564454649",
		"0657fd6d-a4ab-43c4-84e5-0933c84b4f4f", "de94bba4-06d1-4d40-a16a-bfd50179d6ac", "0xef", "0x82", "0x27":
		v.Protected = true
	}
	for _, entry := range mounts {
		if entry.device != b.Device {
			continue
		}
		if systemMount(entry.path, cfg) {
			v.Protected = true
		}
		canShare := entry.root == "/" && publishedPath(cfg, entry.path)
		p := MountPath{
			Path: entry.path, ReadOnly: b.ReadOnly || entry.readonly, CanShare: canShare,
			HostProof: identity(boot, entry.id, entry.device, entry.root),
		}
		if entry.root == "/" {
			p.FileProof = entry.device
		}
		if withUsage && entry.root == "/" {
			var stat unix.Statfs_t
			if unix.Statfs(entry.path, &stat) == nil {
				free := uint64(stat.Bavail) * uint64(stat.Bsize)
				p.Free = &free
			}
		}
		v.Paths = append(v.Paths, p)
	}
	return v
}

func linuxDriver(format string) string {
	switch format {
	case "ext4", "xfs", "vfat", "exfat", "ntfs3":
		return format
	case "ntfs":
		return "ntfs3"
	}
	return ""
}

func (n nativeBackend) attach(ctx context.Context, v Volume, target string, write bool) error {
	if len(v.Paths) != 0 {
		return Conflict
	}
	if err := emptyMountDirectory(n.config.MountRoot, target); err != nil {
		return err
	}
	f, err := os.OpenFile(v.Device, os.O_RDONLY|unix.O_NONBLOCK|unix.O_NOFOLLOW, 0)
	if err != nil {
		return Unavailable
	}
	defer f.Close()
	var stat unix.Stat_t
	if err = unix.Fstat(int(f.Fd()), &stat); err != nil || stat.Mode&unix.S_IFMT != unix.S_IFBLK ||
		deviceNumber(stat.Rdev) != v.driverKey {
		return Conflict
	}
	mounts, err := linuxMounts()
	if err != nil {
		return Unavailable
	}
	for _, p := range mounts {
		if samePath(p.path, target) || p.device == v.driverKey {
			return Conflict
		}
	}
	format := linuxDriver(v.Format)
	if format == "" {
		return Unsupported
	}
	flags := uintptr(unix.MS_NODEV | unix.MS_NOSUID | unix.MS_NOEXEC)
	options := ""
	if format == "vfat" || format == "exfat" || format == "ntfs3" {
		options = "uid=" + n.config.ClientIdentity + ",umask=077"
	}
	if !write {
		flags |= unix.MS_RDONLY
		switch format {
		case "ext4":
			options = "noload"
		case "xfs":
			options = "norecovery"
		}
	}
	if err = ctx.Err(); err != nil {
		return err
	}
	if err = unix.Mount("/proc/self/fd/"+strconv.FormatUint(uint64(f.Fd()), 10), target, format, flags, options); err != nil {
		return linuxMountError(err)
	}
	return nil
}

func (n nativeBackend) detach(ctx context.Context, v Volume, path MountPath) error {
	mounts, err := linuxMounts()
	if err != nil {
		return Unavailable
	}
	boot, err := os.ReadFile("/proc/sys/kernel/random/boot_id")
	if err != nil {
		return Unavailable
	}
	var match bool
	for _, p := range mounts {
		if samePath(p.path, path.Path) {
			proof := identity(string(boot), p.id, p.device, p.root)
			if p.device != v.driverKey || path.HostProof != proof {
				return Conflict
			}
			match = true
		} else if withinPath(path.Path, p.path) {
			return Busy
		}
	}
	if !match || !withinPath(n.config.MountRoot, path.Path) {
		return Conflict
	}
	if err = ctx.Err(); err != nil {
		return err
	}
	if err = unix.Unmount(path.Path, 0); err != nil {
		return linuxMountError(err)
	}
	return nil
}

func linuxMountError(err error) error {
	switch {
	case errors.Is(err, unix.EBUSY):
		return Busy
	case errors.Is(err, unix.ENODEV), errors.Is(err, unix.EOPNOTSUPP):
		return Unsupported
	case errors.Is(err, unix.EACCES), errors.Is(err, unix.EPERM):
		return Protected
	default:
		return Unavailable
	}
}

func deviceNumber(d uint64) string { return fmt.Sprintf("%d:%d", unix.Major(d), unix.Minor(d)) }

func fileMountProof(f *os.File) (string, string, error) {
	var stat unix.Statx_t
	if err := unix.Statx(int(f.Fd()), "", unix.AT_EMPTY_PATH, unix.STATX_MNT_ID, &stat); err != nil || stat.Mask&unix.STATX_MNT_ID == 0 {
		return "", "", Unsupported
	}
	return fmt.Sprintf("%d:%d", stat.Dev_major, stat.Dev_minor), strconv.FormatUint(stat.Mnt_id, 10), nil
}

func safeReadFlags() int              { return os.O_RDONLY | unix.O_NONBLOCK | unix.O_NOFOLLOW }
func isReparsePoint(os.FileInfo) bool { return false }

func runInventory(ctx context.Context, program string, args ...string) ([]byte, error) {
	cmd := exec.CommandContext(ctx, program, args...)
	cmd.Env = []string{"PATH=/usr/bin:/bin", "LC_ALL=C"}
	return collectInventory(cmd)
}
