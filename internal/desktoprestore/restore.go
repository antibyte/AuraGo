// Package desktoprestore applies the desktop part of an AuraGo backup: it keeps
// the verified payload, extracts it next to the live files and swaps both by
// renaming. Nothing of the user is deleted by a swap: replaced items stay in
// <root>/.aurago-restore/<id>/old until the next successful restore.
package desktoprestore

import (
	"errors"
	"fmt"
	"log/slog"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"time"

	"aurago/internal/desktopbackup"
)

// PayloadName is the file name of the payload inside a pending restore.
const PayloadName = "desktop-payload.zip"

// Reasons a restore leaves an entry out, besides those of desktopbackup.
const (
	ReasonTypeConflict = "type_conflict"               // a file meets a folder or the reverse
	ReasonCollision    = desktopbackup.ReasonCollision // two entries (or a live database) claim one destination
)

// ProtectFor is how long the restore guard keeps unknown data.
const ProtectFor = 30 * 24 * time.Hour

const (
	journalName   = "moves.jsonl"
	finishedName  = "finished"
	newDir        = "new"
	oldDir        = "old"
	conflictDir   = "conflict"
	asideName     = "transactions"
	progressEvery = 5 * time.Second
)

// ErrJournal marks a move journal that exists but cannot be trusted. It is never
// taken for "nothing was moved".
var ErrJournal = errors.New("desktop restore journal is damaged")

var idPattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`)

// Options tune Prepare.
type Options struct {
	// Protect lists data folders (Roots.CYDData, Roots.GameData) whose database
	// the restore replaces: they get the restore guard and their transactions
	// folder is moved aside.
	Protect []string
	// Keep lists absolute files that the payload must never replace.
	Keep []string
	// Private reports files of AuraGo that ordinary payload files must not
	// write (desktopbackup.PrivateFiles); nil allows all.
	Private func(abs string) bool
	Logger  *slog.Logger
}

// Summary is what a restore did, or for Classify what it would do.
type Summary struct {
	New              int `json:"new"`
	Replaced         int `json:"replaced"`
	Unchanged        int `json:"unchanged"`
	ProjectsReplaced int `json:"projects_replaced"`
	// MovedAside counts files that only the replaced project folders held.
	MovedAside    int                     `json:"moved_aside"`
	Skipped       []desktopbackup.Skipped `json:"skipped,omitempty"` // max desktopbackup.MaxReportSkipped
	SkippedCounts map[string]int          `json:"skipped_counts,omitempty"`
	// UnknownProjects are the slugs of live project folders that the restored
	// databases do not know. Filled by the caller.
	UnknownProjects []string `json:"unknown_projects,omitempty"`
	// KeptPaths are the folders that hold replaced items.
	KeptPaths []string `json:"kept_paths,omitempty"`
	Protected bool     `json:"protected,omitempty"`
}

func (s *Summary) add(o Summary) {
	s.New += o.New
	s.Replaced += o.Replaced
	s.Unchanged += o.Unchanged
	s.ProjectsReplaced += o.ProjectsReplaced
	s.MovedAside += o.MovedAside
	s.Protected = s.Protected || o.Protected
	for reason, n := range o.SkippedCounts {
		if s.SkippedCounts == nil {
			s.SkippedCounts = map[string]int{}
		}
		s.SkippedCounts[reason] += n
	}
	room := desktopbackup.MaxReportSkipped - len(s.Skipped)
	s.Skipped = append(s.Skipped, o.Skipped[:min(room, len(o.Skipped))]...)
}

func (s *Summary) skip(path, reason string, size int64) {
	if s.SkippedCounts == nil {
		s.SkippedCounts = map[string]int{}
	}
	s.SkippedCounts[reason]++
	if len(s.Skipped) < desktopbackup.MaxReportSkipped {
		s.Skipped = append(s.Skipped, desktopbackup.Skipped{Path: path, Reason: reason, Size: size})
	}
}

// foldKey is the comparison key of an absolute path on this system.
func foldKey(path string) string {
	return desktopbackup.FoldKey(filepath.ToSlash(filepath.Clean(path)), runtime.GOOS)
}

// below reports whether the key child lies inside the folder key parent.
func below(child, parent string) bool {
	return strings.HasPrefix(child, strings.TrimSuffix(parent, "/")+"/")
}

// distinctRoots returns every live folder once, also when roots are identical.
func distinctRoots(r desktopbackup.Roots) []string {
	var roots []string
	for _, root := range []string{r.Workspace, r.CYDData, r.Games, r.GameData} {
		if root != "" && canonicalRoot(roots, root) == "" {
			roots = append(roots, filepath.Clean(root))
		}
	}
	return roots
}

// canonicalRoot returns the member of roots that names the same folder as root.
func canonicalRoot(roots []string, root string) string {
	for _, have := range roots {
		if foldKey(have) == foldKey(root) || sameDir(have, root) {
			return have
		}
	}
	return ""
}

func checkID(id string) error {
	if !idPattern.MatchString(id) {
		return fmt.Errorf("invalid restore id %q", id)
	}
	return nil
}

func restorePath(root, id string) string {
	return filepath.Join(root, desktopbackup.RestoreDirName, id)
}
