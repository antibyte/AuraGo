package desktopbackup

import (
	"archive/zip"
	"context"
	"errors"
	"fmt"
	"maps"
	"os"
	"runtime"
	"slices"
	"strings"
)

// DefaultMaxFile is the largest file a backup takes when Options.MaxFile is unset.
const DefaultMaxFile = 100 << 20

// Keys of Report.Omitted: what is left out on purpose.
const (
	OmittedTrash     = "trash"
	OmittedTemporary = "temporary" // staging, publication backups and half-written files
	OmittedCaches    = "caches"    // node_modules, virtual environments, caches
	OmittedBundled   = "bundled"   // unchanged shipped pets and apps
	OmittedInternal  = "internal"  // AuraGo's databases and data folders
)

// Project is one project folder known to a database. The folder is always
// <workspace>/CYD/<Slug> or <games root>/Games/<Slug>. Dir may be empty; a
// Dir naming another folder makes the project unavailable. Lock may be nil.
type Project struct {
	Kind, Slug, Dir string // Kind is KindCYDProject or KindGameProject
	Lock            func(context.Context) (func(), error)
	// Empty marks a project that never had a revision: without a folder there
	// is nothing to back up.
	Empty bool
}

// Blob is one revision blob named by a database. Size may be -1 (unknown).
type Blob struct {
	Kind, SHA256 string // Kind is KindCYDBlob or KindGameBlob
	Size         int64
}

// Options describes one backup of the desktop part.
type Options struct {
	Roots      Roots
	Budget     int64 // uncompressed bytes; 0 or less takes nothing
	MaxEntries int   // 0 or above MaxIndexEntries means MaxIndexEntries
	MaxFile    int64 // 0 means DefaultMaxFile
	// BudgetReason is reported for what exceeds Budget: ReasonTotalLimit
	// (default) or ReasonNoSpace when free disk space set the budget.
	BudgetReason string
	Projects     []Project
	Blobs        []Blob // newest first
	Builds       []string
	ExcludeFile  func(abs string) bool          // live SQLite files and their sidecars
	Bundled      func(rel string) (bool, error) // workspace-relative
	// Sensitive is nil when the archive gets a password. It sees root-relative
	// paths without their ".git" parts.
	Sensitive  func(rel string) bool
	StagingDir string // private folder for copies; needed by Write only
}

// Selection is what Plan found. Projects, blobs and artefacts are read again
// by Write; the ordinary files are the ones listed here.
type Selection struct {
	o          Options
	complete   bool
	layout     layout
	walk       Report       // findings of the workspace walk
	candidates []*candidate // ordinary files and empty folders, smallest first
	totalFiles int
	totalBytes int64
}

// Totals is everything that would be wanted, including what exceeds the budget.
func (s *Selection) Totals() (files int, bytes int64) { return s.totalFiles, s.totalBytes }

// Plan walks and stats the live folders and reports what Write would take; the
// only contents it reads are those Options.Bundled compares. When ctx ends it
// returns what it has and an error matching ctx.Err().
func Plan(ctx context.Context, o Options) (*Selection, Report, error) {
	if o.MaxEntries <= 0 || o.MaxEntries > MaxIndexEntries {
		o.MaxEntries = MaxIndexEntries
	}
	if o.MaxFile <= 0 {
		o.MaxFile = DefaultMaxFile
	}
	if o.BudgetReason == "" {
		o.BudgetReason = ReasonTotalLimit
	}
	o.Projects = orderedProjects(o.Projects)
	s := &Selection{o: o, layout: newLayout(o)}
	var sim Report
	room := newRoom(o)

	err := s.walkWorkspace(ctx)
	if err == nil {
		err = s.simulate(ctx, &sim, &room)
	}
	report := s.walk.clone()
	report.merge(sim)
	if err != nil {
		return s, report, fmt.Errorf("plan desktop backup: %w", err)
	}
	s.complete = true
	return s, report, nil
}

// simulate applies the budget to the stat sizes in the order of Write.
func (s *Selection) simulate(ctx context.Context, sim *Report, room *room) error {
	// The walk has counted the ordinary files into the totals already.
	take := func(path string, files, entries int, size int64) {
		if reason := room.take(size, entries); reason != "" {
			sim.Skip(path, reason, size)
			return
		}
		sim.Files += files
		sim.Bytes += size
	}
	for _, p := range s.o.Projects {
		f, err := s.scanProject(ctx, p)
		if err != nil {
			return err
		}
		if f.missing && p.Empty {
			continue
		}
		if f.reason != "" {
			sim.Skip(projectRel(p), f.reason, 0)
			continue
		}
		sim.merge(f.report)
		s.count(f.files, f.bytes)
		take(projectRel(p), f.files, len(f.items), f.bytes)
	}
	for _, b := range orderedBlobs(s.o.Blobs) {
		if err := ctx.Err(); err != nil {
			return err
		}
		size, reason := s.statBlob(b)
		if reason != "" {
			sim.Skip(blobName(b), reason, size)
			continue
		}
		s.count(1, size)
		take(blobName(b), 1, 1, size)
	}
	for _, c := range s.candidates {
		files := 1
		if c.dir {
			files = 0
		}
		take(c.rel, files, 1, c.size)
	}
	for _, build := range s.o.Builds {
		f, err := s.scanBuild(ctx, build)
		if err != nil {
			return err
		}
		if f.missing {
			continue
		}
		if f.reason != "" {
			sim.Skip(buildName(build), f.reason, 0)
			continue
		}
		sim.merge(f.report)
		s.count(f.files, f.bytes)
		take(buildName(build), f.files, len(f.items), f.bytes)
	}
	return nil
}

// Write adds the selection and the index below "desktop/" to zw. Only an
// error of the archive, of StagingDir or of ctx aborts it; everything else is
// reported. An entry is written only after its copy was verified, so the
// archive never holds a partial entry or a name twice.
func Write(ctx context.Context, zw *zip.Writer, s *Selection) (Report, error) {
	if s == nil || !s.complete {
		return Report{}, errors.New("write desktop backup: the selection is incomplete")
	}
	if info, err := os.Stat(s.o.StagingDir); s.o.StagingDir == "" || err != nil || !info.IsDir() {
		return Report{}, fmt.Errorf("write desktop backup: staging folder %q is not usable", s.o.StagingDir)
	}
	w := &archive{s: s, zw: zw, report: s.walk.clone(), room: newRoom(s.o), index: NewIndexWriter(runtime.GOOS)}
	err := w.run(ctx)
	if err != nil {
		return w.report, fmt.Errorf("write desktop backup: %w", err)
	}
	return w.report, nil
}

func (s *Selection) count(files int, bytes int64) {
	s.totalFiles += files
	s.totalBytes += bytes
}

// room is what is left of the budget.
type room struct {
	bytes   int64
	entries int
	reason  string
}

func newRoom(o Options) room {
	return room{bytes: max(o.Budget, 0), entries: o.MaxEntries, reason: o.BudgetReason}
}

// fits returns why size bytes in the given number of entries do not fit.
func (r *room) fits(size int64, entries int) string {
	switch {
	case entries > r.entries:
		return ReasonTooManyFiles
	case size > r.bytes:
		return r.reason
	}
	return ""
}

func (r *room) take(size int64, entries int) string {
	reason := r.fits(size, entries)
	if reason == "" {
		r.bytes -= size
		r.entries -= entries
	}
	return reason
}

func (r *Report) omit(key string) {
	if r.Omitted == nil {
		r.Omitted = map[string]int{}
	}
	r.Omitted[key]++
}

func (r Report) clone() Report {
	r.Skipped = slices.Clone(r.Skipped)
	r.SkippedCounts = maps.Clone(r.SkippedCounts)
	r.Omitted = maps.Clone(r.Omitted)
	return r
}

func (r *Report) merge(other Report) {
	r.Files += other.Files
	r.Bytes += other.Bytes
	room := max(MaxReportSkipped-len(r.Skipped), 0)
	r.Skipped = append(r.Skipped, other.Skipped[:min(room, len(other.Skipped))]...)
	for key, n := range other.SkippedCounts {
		if r.SkippedCounts == nil {
			r.SkippedCounts = map[string]int{}
		}
		r.SkippedCounts[key] += n
	}
	for key, n := range other.Omitted {
		if r.Omitted == nil {
			r.Omitted = map[string]int{}
		}
		r.Omitted[key] += n
	}
}

// orderedProjects puts CYD projects first, drops duplicates and keeps the
// given order within a kind.
func orderedProjects(projects []Project) []Project {
	seen := map[string]bool{}
	var out []Project
	for _, kind := range []string{KindCYDProject, KindGameProject} {
		for _, p := range projects {
			if p.Kind == kind && !seen[projectRel(p)] {
				seen[projectRel(p)] = true
				out = append(out, p)
			}
		}
	}
	return out
}

func orderedBlobs(blobs []Blob) []Blob {
	seen := map[string]bool{}
	var out []Blob
	for _, kind := range []string{KindCYDBlob, KindGameBlob} {
		for _, b := range blobs {
			if b.Kind == kind && !seen[kind+b.SHA256] {
				seen[kind+b.SHA256] = true
				out = append(out, b)
			}
		}
	}
	return out
}

func projectRel(p Project) string {
	if p.Kind == KindGameProject {
		return "Games/" + p.Slug
	}
	return "CYD/" + p.Slug
}

func blobName(b Blob) string {
	return strings.TrimSuffix(b.Kind, "_blob") + "_blobs/" + b.SHA256
}

func buildName(build string) string { return "cyd_artifacts/" + build }
