package server

import (
	"context"
	"errors"
	"mime"
	"os"
	"path"
	"time"

	"aurago/internal/diskmanagement"
	"aurago/internal/tools"
)

type desktopHostVolume struct {
	files   *diskmanagement.Files
	access  diskmanagement.FileAccess
	release func()
}

func (d *desktopStorageSession) hostVolume(loc tools.StorageLocation, write bool) (*diskmanagement.Files, error) {
	if !validDesktopMountID(loc.MountID) || loc.AccountID != "" || loc.ItemID != "" || loc.ParentID != "" {
		return nil, diskmanagement.Invalid
	}
	if err := diskmanagement.ValidatePath(loc.Path); err != nil {
		return nil, err
	}
	if d.diskRequest == nil || !d.s.diskRequestAllowed(d.diskRequest, write) {
		return nil, tools.ErrStorageAccessDenied
	}
	code, writable := d.s.diskDesktopState()
	if code != "" {
		return nil, tools.ErrStorageUnavailable
	}
	if write && !writable {
		return nil, tools.ErrStorageReadOnly
	}
	if v, ok := d.hostVolumes[loc.MountID]; ok {
		if write && !v.access.Write {
			return nil, tools.ErrStorageReadOnly
		}
		return v.files, d.ctx.Err()
	}
	release, ok := d.s.diskMountUse.acquire(loc.MountID, false)
	if !ok {
		return nil, tools.ErrStorageUnavailable
	}
	request := diskmanagement.Request{Action: "files", ID: loc.MountID}
	reply, err := d.s.callDiskService(d.ctx, request, false)
	if err != nil || reply.Files == nil {
		release()
		return nil, tools.ErrStorageUnavailable
	}
	access := *reply.Files
	if write && !access.Write {
		release()
		return nil, tools.ErrStorageReadOnly
	}
	check := func(ctx context.Context, write bool) error {
		if !d.s.diskRequestAllowed(d.diskRequest, write) {
			return tools.ErrStorageAccessDenied
		}
		reply, err := d.s.callDiskService(ctx, request, write)
		if err != nil {
			return err
		}
		if reply.Files == nil || *reply.Files != access {
			return tools.ErrStorageUnavailable
		}
		if write && !access.Write {
			return tools.ErrStorageReadOnly
		}
		return nil
	}
	files, err := diskmanagement.OpenFiles(access, check)
	if err != nil {
		release()
		return nil, diskStorageError(err)
	}
	if d.hostVolumes == nil {
		d.hostVolumes = make(map[string]desktopHostVolume)
	}
	d.hostVolumes[loc.MountID] = desktopHostVolume{files, access, release}
	go d.watchHostVolume(check)
	return files, nil
}

func (d *desktopStorageSession) watchHostVolume(check func(context.Context, bool) error) {
	timer := time.NewTicker(2 * time.Second)
	defer timer.Stop()
	for {
		select {
		case <-d.ctx.Done():
			return
		case <-timer.C:
			probe, cancel := context.WithTimeout(d.ctx, 5*time.Second)
			err := check(probe, false)
			cancel()
			if err != nil && !errors.Is(err, diskmanagement.Busy) {
				d.diskCancel()
				return
			}
		}
	}
}

func (d *desktopStorageSession) closeHostVolumes() {
	for _, v := range d.hostVolumes {
		_ = v.files.Close()
		v.release()
	}
}

func diskStorageEntry(e diskmanagement.Entry) tools.StorageEntry {
	entry := tools.StorageEntry{
		Name: e.Name, Path: e.Path, Size: e.Size, Type: "file", Version: e.Version,
		Modified: e.Modified.Format(time.RFC3339Nano), ContentType: mime.TypeByExtension(path.Ext(e.Name)),
	}
	if e.Dir {
		entry.Type, entry.ContentType = "directory", ""
	}
	return entry
}

func diskStorageError(err error) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, diskmanagement.Conflict), errors.Is(err, os.ErrExist):
		return tools.ErrStorageConflict
	case errors.Is(err, diskmanagement.ReadOnly), errors.Is(err, tools.ErrStorageReadOnly):
		return tools.ErrStorageReadOnly
	case errors.Is(err, diskmanagement.Protected), errors.Is(err, os.ErrPermission), errors.Is(err, tools.ErrStorageAccessDenied):
		return tools.ErrStorageAccessDenied
	case errors.Is(err, os.ErrNotExist):
		return tools.ErrStorageNotFound
	default:
		return tools.ErrStorageUnavailable
	}
}

func (d *desktopStorageSession) listHostVolume(loc tools.StorageLocation, transfer bool) ([]tools.StorageEntry, error) {
	fs := d.hostVolumes[loc.MountID].files
	var entries []diskmanagement.Entry
	var err error
	if transfer {
		entries, err = fs.ListTransfer(loc.Path)
	} else {
		entries, err = fs.List(loc.Path)
	}
	if err != nil {
		return nil, diskStorageError(err)
	}
	out := make([]tools.StorageEntry, 0, len(entries))
	for _, entry := range entries {
		out = append(out, diskStorageEntry(entry))
	}
	return out, nil
}

func (s *Server) desktopVolumeSources(ctx context.Context) []tools.StorageMount {
	result := []tools.StorageMount{}
	reply, err := s.callDiskService(ctx, diskmanagement.Request{Action: "sources"}, false)
	if err != nil || reply.Snapshot == nil {
		return result
	}
	for _, m := range reply.Snapshot.Mounts {
		if m.Show {
			online := m.Status == "mounted"
			result = append(result, tools.StorageMount{ID: m.ID, Name: m.Label, Online: &online, Read: online, Write: m.Writable})
		}
	}
	return result
}
