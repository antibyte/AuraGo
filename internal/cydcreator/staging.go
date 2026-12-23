package cydcreator

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// stagingDirName is the workspace folder that holds job working copies
// (<workspace>/.cyd-creator-staging/<job_id>/) and restore stages.
const stagingDirName = ".cyd-creator-staging"

const (
	maxStagingFiles = 1000
	maxStagingBytes = 64 << 20
)

func (s *Service) stagingRoot() string { return filepath.Join(s.workspaceDir, stagingDirName) }

// stagingPath is the working copy of a job.
func (s *Service) stagingPath(jobID string) string { return filepath.Join(s.stagingRoot(), jobID) }

// stagingRel is the staging_dir column value (workspace-relative, slash form).
func stagingRel(jobID string) string { return stagingDirName + "/" + jobID }

// Persist the copied tree and its entry in the staging root before SQLite
// makes it the project's only draft.
func syncDraft(stage string) error {
	if err := syncTree(stage); err != nil {
		return fmt.Errorf("sync draft tree: %w", err)
	}
	parent := filepath.Dir(stage)
	// copyTree may have created the staging root along with the first draft.
	if err := errors.Join(syncDir(parent), syncDir(filepath.Dir(parent))); err != nil {
		return fmt.Errorf("sync draft directory entry: %w", err)
	}
	return nil
}

// copyTree copies the regular files of src into the new directory dst (each
// file synced; publishStage syncs the directories before a swap). Symlinks
// and other special files are refused; the copy is bounded.
func copyTree(src, dst string) error {
	srcRoot, err := os.OpenRoot(src)
	if err != nil {
		return fmt.Errorf("open copy source: %w", err)
	}
	defer srcRoot.Close()
	if err := os.MkdirAll(filepath.Dir(dst), 0o750); err != nil {
		return err
	}
	if err := os.Mkdir(dst, 0o750); err != nil {
		return fmt.Errorf("create copy target: %w", err)
	}
	dstRoot, err := os.OpenRoot(dst)
	if err != nil {
		return err
	}
	defer dstRoot.Close()
	files, total := 0, int64(0)
	return fs.WalkDir(srcRoot.FS(), ".", func(rel string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if rel == "." {
			return nil
		}
		if strings.HasPrefix(path.Base(rel), ".cyd-write-") {
			return nil // an interrupted atomic write, never project content
		}
		switch {
		case d.IsDir():
			return dstRoot.Mkdir(filepath.FromSlash(rel), 0o750)
		case !d.Type().IsRegular():
			return fmt.Errorf("%s is not a regular file", rel)
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		files++
		total += info.Size()
		if files > maxStagingFiles || total > maxStagingBytes {
			return errors.New("the project is too large to copy")
		}
		in, err := srcRoot.Open(filepath.FromSlash(rel))
		if err != nil {
			return err
		}
		defer in.Close()
		out, err := dstRoot.OpenFile(filepath.FromSlash(rel), os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o640)
		if err != nil {
			return err
		}
		// Copy at most the counted size; a file that grew meanwhile fails the
		// copy instead of exceeding the bound.
		n, err := io.Copy(out, io.LimitReader(in, info.Size()+1))
		if err == nil && n != info.Size() {
			err = fmt.Errorf("%s changed while it was copied", rel)
		}
		if err == nil {
			// A working copy may become the project (publishStage), which then
			// deletes the old directory: the copy must be on disk.
			err = out.Sync()
		}
		if err != nil {
			_ = out.Close()
			return err
		}
		return out.Close()
	})
}

// checkStagingRoot refuses a staging folder that is a link or another reparse
// point: removing or writing below it would follow the link out of the
// workspace.
func (s *Service) checkStagingRoot() error {
	return rejectLinkedComponents(s.workspaceDir, stagingDirName)
}

// removeStaging deletes a job's working copy (only well-formed job ids, so
// the path never leaves the staging folder; nothing while the staging folder
// is a link).
func (s *Service) removeStaging(jobID string) {
	if !validElementID(jobID) {
		return
	}
	if err := s.checkStagingRoot(); err != nil {
		s.logger.Warn("CYD Creator working copy was not removed", "job_id", jobID, "error", err)
		return
	}
	if err := os.RemoveAll(s.stagingPath(jobID)); err != nil {
		s.logger.Warn("CYD Creator working copy could not be removed", "job_id", jobID, "error", err)
	}
}

func dirExists(p string) bool {
	info, err := os.Stat(p)
	return err == nil && info.IsDir()
}
