// Package diskmanagement manages the host-local volume inventory and mount assignments.
package diskmanagement

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strings"
	"sync"

	"aurago/internal/fileutil"
)

const (
	Provider = "host_volume"
	VaultKey = "desktop_disk_service_token"
)

type Failure string

func (e Failure) Error() string { return string(e) }

const (
	Invalid     Failure = "disk_invalid"
	Unavailable Failure = "disk_unavailable"
	NotFound    Failure = "disk_not_found"
	Protected   Failure = "disk_protected"
	ReadOnly    Failure = "disk_readonly"
	Conflict    Failure = "disk_conflict"
	Busy        Failure = "disk_busy"
	Unsupported Failure = "disk_unsupported"
	Uncertain   Failure = "disk_uncertain"

	PairingRequired Failure = "disk_pairing"
	PairingRejected Failure = "disk_pairing_rejected"
)

type HostConfig struct {
	ClientIdentity string   `json:"client_identity"`
	TokenSHA256    string   `json:"token_sha256"`
	MountRoot      string   `json:"mount_root"`
	DriveLetters   string   `json:"drive_letters,omitempty"`
	PublishedPaths []string `json:"published_paths,omitempty"`
	ProtectedPaths []string `json:"protected_paths"`
}

type Disk struct {
	Name    string   `json:"name"`
	Device  string   `json:"device"`
	Size    uint64   `json:"size"`
	Volumes []Volume `json:"volumes"`
}

type Volume struct {
	ID        string      `json:"id"`
	Name      string      `json:"name"`
	Device    string      `json:"device"`
	Format    string      `json:"format"`
	Size      uint64      `json:"size"`
	Protected bool        `json:"protected"`
	Supported bool        `json:"supported"`
	Auto      bool        `json:"auto"`
	Paths     []MountPath `json:"paths"`
	driverKey string
}

type MountPath struct {
	Path      string  `json:"path"`
	Free      *uint64 `json:"free,omitempty"`
	ReadOnly  bool    `json:"readonly"`
	CanShare  bool    `json:"can_share"`
	HostProof string  `json:"-"`
	FileProof string  `json:"-"`
}

type Assignment struct {
	ID        string `json:"id"`
	Revision  uint64 `json:"revision"`
	VolumeID  string `json:"volume_id"`
	Kind      string `json:"kind"`
	Target    string `json:"target"`
	Label     string `json:"label"`
	Show      bool   `json:"show"`
	Write     bool   `json:"write"`
	AutoMount bool   `json:"auto_mount"`
}

type assignmentState struct {
	Assignment
	Proof   string `json:"proof,omitempty"`
	Pending bool   `json:"pending,omitempty"`
	Result  string `json:"result,omitempty"`
}

type Mount struct {
	Assignment
	Path     string `json:"path"`
	Status   string `json:"status"`
	Result   string `json:"result,omitempty"`
	Writable bool   `json:"writable"`
}

type Snapshot struct {
	Platform     string  `json:"platform"`
	Disks        []Disk  `json:"disks"`
	Mounts       []Mount `json:"mounts"`
	DriveLetters string  `json:"drive_letters"`
}

type FileAccess struct {
	Path       string `json:"path"`
	Proof      string `json:"proof"`
	Generation string `json:"generation"`
	Write      bool   `json:"write"`
}

type Request struct {
	Action     string     `json:"action"`
	ID         string     `json:"id,omitempty"`
	Revision   uint64     `json:"revision,omitempty"`
	Assignment Assignment `json:"assignment,omitempty"`
}

type Reply struct {
	Snapshot *Snapshot   `json:"snapshot,omitempty"`
	Mount    *Mount      `json:"mount,omitempty"`
	Files    *FileAccess `json:"files,omitempty"`
	Error    string      `json:"error,omitempty"`
}

type hostBackend interface {
	inventory(context.Context, HostConfig, bool) ([]Disk, error)
	attach(context.Context, Volume, string, bool) error
	detach(context.Context, Volume, MountPath) error
}

type Manager struct {
	mu       sync.Mutex
	config   HostConfig
	backend  hostBackend
	state    []assignmentState
	filename string
}

var mountName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$`)

func Supported() bool { return runtime.GOOS == "linux" || runtime.GOOS == "windows" }

func OpenManager(cfg HostConfig, file string) (*Manager, error) {
	m := &Manager{config: cfg, filename: file, backend: nativeBackend{config: cfg}}
	f, err := os.Open(file)
	if errors.Is(err, os.ErrNotExist) {
		return m, nil
	}
	if err != nil {
		return nil, err
	}
	defer f.Close()
	if err = decode(io.LimitReader(f, 256<<10), &m.state); err != nil {
		return nil, fmt.Errorf("read disk assignments: %w", err)
	}
	if len(m.state) > 128 {
		return nil, fmt.Errorf("too many disk assignments")
	}
	return m, nil
}

func decode(r io.Reader, dst any) error {
	d := json.NewDecoder(r)
	d.DisallowUnknownFields()
	if err := d.Decode(dst); err != nil {
		return err
	}
	if d.Decode(new(json.RawMessage)) != io.EOF {
		return Invalid
	}
	return nil
}

func identity(parts ...string) string {
	sum := sha256.Sum256([]byte(strings.Join(parts, "\x00")))
	return hex.EncodeToString(sum[:])
}

func (m *Manager) save(ctx context.Context, state []assignmentState) error {
	data, err := json.MarshalIndent(state, "", "  ")
	if err != nil {
		return err
	}
	if err = fileutil.WriteFileContext(ctx, m.filename, data, 0600); err != nil {
		return err
	}
	m.state = state
	return nil
}

func (m *Manager) Call(ctx context.Context, req Request) (Reply, error) {
	if !m.mu.TryLock() {
		return Reply{}, Busy
	}
	defer m.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return Reply{}, err
	}
	disks, err := m.backend.inventory(ctx, m.config, req.Action == "snapshot")
	if err != nil {
		return Reply{}, err
	}
	if req.Action == "snapshot" || req.Action == "sources" {
		snapshot := Snapshot{Platform: runtime.GOOS, Disks: disks, Mounts: make([]Mount, 0, len(m.state)), DriveLetters: m.config.DriveLetters}
		for _, record := range m.state {
			volume := findVolume(disks, record.VolumeID)
			mount := m.view(record, volume)
			if mount.Status == "idle" && pathOccupied(disks, mount.Path) {
				mount.Status = "conflict"
			}
			snapshot.Mounts = append(snapshot.Mounts, mount)
		}
		return Reply{Snapshot: &snapshot}, nil
	}
	if req.Action == "create" {
		return m.create(ctx, disks, req.Assignment)
	}
	idx := slices.IndexFunc(m.state, func(record assignmentState) bool { return record.ID == req.ID })
	if idx < 0 {
		return Reply{}, NotFound
	}
	record := m.state[idx]
	volume := findVolume(disks, record.VolumeID)
	view := m.view(record, volume)
	if req.Action == "files" {
		if !view.Show || view.Status != "mounted" {
			return Reply{}, Unavailable
		}
		p := findPath(volume, view.Path)
		if p.FileProof == "" {
			return Reply{}, Unavailable
		}
		return Reply{Files: &FileAccess{
			Path: view.Path, Proof: p.FileProof, Write: view.Writable,
			Generation: identity(record.ID, fmt.Sprint(record.Revision), p.HostProof),
		}}, nil
	}
	if req.Revision != record.Revision {
		return Reply{}, Conflict
	}
	switch req.Action {
	case "update":
		params := req.Assignment
		params.ID, params.Revision, params.VolumeID, params.Kind = record.ID, record.Revision+1, record.VolumeID, record.Kind
		if (view.Status == "mounted" || pathOccupied(disks, view.Path)) && params.Target != record.Target {
			return Reply{}, Busy
		}
		if err := m.validate(params, volume, disks, record.ID); err != nil {
			return Reply{}, err
		}
		record.Assignment = params
		return m.store(ctx, idx, record, volume)
	case "delete":
		if record.Kind != "existing" && pathOccupied(disks, view.Path) {
			return Reply{}, Busy
		}
		state := slices.Delete(slices.Clone(m.state), idx, idx+1)
		return Reply{}, m.save(ctx, state)
	case "mount", "unmount":
		return m.apply(ctx, req.Action, idx, record, volume, view, disks)
	default:
		return Reply{}, Invalid
	}
}

func (m *Manager) create(ctx context.Context, disks []Disk, params Assignment) (Reply, error) {
	if len(m.state) >= 128 {
		return Reply{}, Conflict
	}
	volume := findVolume(disks, params.VolumeID)
	if err := m.validate(params, volume, disks, ""); err != nil {
		return Reply{}, err
	}
	if params.Kind != "existing" && pathOccupied(disks, m.path(params)) {
		return Reply{}, Conflict
	}
	params.ID, params.Revision = rand.Text(), 1
	record := assignmentState{Assignment: params}
	return m.store(ctx, len(m.state), record, volume)
}

func (m *Manager) validate(params Assignment, volume *Volume, disks []Disk, except string) error {
	if strings.TrimSpace(params.Label) == "" || len(params.Label) > 160 || strings.ContainsAny(params.Label, "\x00\r\n") {
		return Invalid
	}
	if volume == nil || volume.Protected || !volume.Supported {
		return Protected
	}
	if params.AutoMount && (!volume.Auto || params.Kind == "existing") {
		return Invalid
	}
	target := m.path(params)
	switch params.Kind {
	case "folder":
		if !mountName.MatchString(params.Target) || !filepath.IsLocal(params.Target) {
			return Invalid
		}
	case "letter":
		if runtime.GOOS != "windows" || len(params.Target) != 1 || !strings.Contains(m.config.DriveLetters, params.Target) {
			return Invalid
		}
	case "existing":
		p := findPath(volume, target)
		if p == nil || !p.CanShare || !params.Show {
			return Protected
		}
	default:
		return Invalid
	}
	for _, entry := range m.state {
		if entry.ID != except && samePath(m.path(entry.Assignment), target) {
			return Conflict
		}
	}
	return nil
}

func (m *Manager) path(p Assignment) string {
	switch p.Kind {
	case "folder":
		return filepath.Join(m.config.MountRoot, p.Target)
	case "letter":
		return p.Target + `:\`
	default:
		return p.Target
	}
}

func (m *Manager) view(record assignmentState, volume *Volume) Mount {
	v := Mount{Assignment: record.Assignment, Path: m.path(record.Assignment), Status: "idle", Result: record.Result}
	p := findPath(volume, v.Path)
	switch {
	case record.Pending && p != nil:
		v.Status = "uncertain"
	case volume == nil:
		v.Status = "missing"
	case volume.Protected || !volume.Supported:
		v.Status = "protected"
	case p != nil && ((record.Kind == "existing" && p.CanShare) || (record.Proof != "" && record.Proof == p.HostProof)):
		v.Status, v.Writable = "mounted", record.Write && !p.ReadOnly
	case p != nil:
		v.Status = "conflict"
	}
	return v
}

func (m *Manager) store(ctx context.Context, idx int, record assignmentState, volume *Volume) (Reply, error) {
	state := slices.Clone(m.state)
	if idx == len(state) {
		state = append(state, record)
	} else {
		state[idx] = record
	}
	if err := m.save(ctx, state); err != nil {
		return Reply{}, err
	}
	view := m.view(record, volume)
	return Reply{Mount: &view}, nil
}

func (m *Manager) apply(ctx context.Context, action string, idx int, record assignmentState, volume *Volume, view Mount, disks []Disk) (Reply, error) {
	if record.Kind == "existing" || volume == nil || volume.Protected || !volume.Supported {
		return Reply{}, Protected
	}
	if view.Status == "uncertain" || view.Status == "conflict" {
		return Reply{}, Conflict
	}
	if (action == "mount" && view.Status == "mounted") || (action == "unmount" && !pathOccupied(disks, view.Path)) {
		return Reply{Mount: &view}, nil
	}
	if action == "mount" && pathOccupied(disks, view.Path) {
		return Reply{}, Conflict
	}
	if action == "unmount" && view.Status != "mounted" {
		return Reply{}, Conflict
	}
	if err := m.validate(record.Assignment, volume, disks, record.ID); err != nil {
		return Reply{}, err
	}
	record.Pending = true
	record.Revision++
	if _, err := m.store(ctx, idx, record, volume); err != nil {
		return Reply{}, err
	}
	var opErr error
	if action == "mount" {
		opErr = m.backend.attach(ctx, *volume, view.Path, record.Write)
	} else {
		opErr = m.backend.detach(ctx, *volume, *findPath(volume, view.Path))
	}
	// Reconcile even if the request disappeared after handing the operation to the OS.
	afterCtx, cancel := recoveryContext()
	defer cancel()
	after, err := m.backend.inventory(afterCtx, m.config, false)
	if err != nil {
		return Reply{}, Uncertain
	}
	volume = findVolume(after, record.VolumeID)
	current := findPath(volume, view.Path)
	occupied := pathOccupied(after, view.Path)
	switch {
	case opErr == nil && action == "mount" && current != nil && current.HostProof != "":
		record.Proof = current.HostProof
	case action == "unmount" && !occupied:
		record.Proof = ""
	case opErr != nil && ((!occupied && action == "mount") ||
		(action == "unmount" && current != nil && current.HostProof == record.Proof)):
		record.Result = failureCode(opErr)
		record.Pending = false
		_, err = m.store(afterCtx, idx, record, volume)
		if err != nil {
			return Reply{}, Uncertain
		}
		return Reply{}, opErr
	default:
		return Reply{}, Uncertain
	}
	record.Pending, record.Result = false, ""
	return m.store(afterCtx, idx, record, volume)
}

func findVolume(disks []Disk, id string) *Volume {
	var found *Volume
	for _, disk := range disks {
		for i := range disk.Volumes {
			v := &disk.Volumes[i]
			if id == "" || v.ID != id {
				continue
			}
			if found != nil {
				return nil
			}
			found = v
		}
	}
	return found
}

func findPath(v *Volume, path string) *MountPath {
	if v != nil {
		for i := range v.Paths {
			if samePath(v.Paths[i].Path, path) {
				return &v.Paths[i]
			}
		}
	}
	return nil
}

func pathOccupied(disks []Disk, path string) bool {
	for _, d := range disks {
		for i := range d.Volumes {
			if findPath(&d.Volumes[i], path) != nil {
				return true
			}
		}
	}
	return false
}

func samePath(a, b string) bool {
	if a == "" || b == "" {
		return a == b
	}
	a, b = filepath.Clean(a), filepath.Clean(b)
	if runtime.GOOS == "windows" {
		return strings.EqualFold(a, b)
	}
	return a == b
}

func withinPath(root, path string) bool {
	if samePath(root, path) {
		return true
	}
	rel, err := filepath.Rel(root, path)
	return err == nil && filepath.IsLocal(rel)
}

func failureCode(err error) string {
	var failure Failure
	if errors.As(err, &failure) {
		return string(failure)
	}
	return string(Unavailable)
}
