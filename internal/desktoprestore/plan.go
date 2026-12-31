package desktoprestore

import (
	"context"
	"errors"
	"io/fs"
	"path"
	"path/filepath"
	"runtime"
	"slices"
	"sort"
	"strings"

	"aurago/internal/desktopbackup"
	"aurago/internal/restoreguard"
)

// Item kinds of the move journal.
const (
	kindDir     = "mkdir"
	kindAside   = "aside"
	kindProject = "project"
	kindFile    = "file"
)

type item struct {
	Dest   string `json:"d"` // slash path below the root
	Kind   string `json:"k"`
	HadOld bool   `json:"o,omitempty"`
	Mode   uint32 `json:"m,omitempty"`
	MTime  int64  `json:"t,omitempty"`
	// content maps the path below Dest ("" for a file) to its indexed entry.
	content map[string]desktopbackup.Entry
}

type rootPlan struct {
	root        string
	items       []item
	summary     Summary
	guard       bool // gets the restore guard
	guardBefore bool // had an active guard already
	bytes       int64
}

// candidate is one destination claimed by the payload.
type candidate struct {
	root, rel, key, archive string
	dir                     bool
	entry                   desktopbackup.Entry
}

type project struct {
	root, rel, key, archive, reason string
	entries                         map[string]desktopbackup.Entry
	seen                            map[string]bool
	size                            int64
}

type planner struct {
	roots   []string
	plans   map[string]*rootPlan
	done    map[string]bool // roots that already have a journal
	live    *liveTree
	keep    []string
	private func(string) bool
	apps    AppChanges
	nowhere Summary // entries without a configured root
}

func newPlanner(r desktopbackup.Roots, keep []string) *planner {
	p := &planner{roots: distinctRoots(r), plans: map[string]*rootPlan{}, done: map[string]bool{}, live: newLiveTree()}
	for _, file := range keep {
		p.keep = append(p.keep, foldKey(file))
	}
	return p
}

func (p *planner) plan(root string) *rootPlan {
	if p.plans[root] == nil {
		p.plans[root] = &rootPlan{root: root}
	}
	return p.plans[root]
}

// summaryOf returns where a skipped entry is counted; nil when its root already
// has a journal that holds the numbers.
func (p *planner) summaryOf(root string) *Summary {
	switch {
	case root == "":
		return &p.nowhere
	case p.done[root]:
		return nil
	}
	return &p.plan(root).summary
}

func (p *planner) skip(root, archive, reason string, size int64) {
	if s := p.summaryOf(root); s != nil {
		s.skip(archive, reason, size)
	}
}

func destinationReason(err error) string {
	if errors.Is(err, desktopbackup.ErrName) {
		return desktopbackup.ReasonNameNotSupported
	}
	return desktopbackup.ReasonProjectUnavailable
}

// reserved reports names that belong to the restore itself.
func reserved(rel string) bool {
	for _, part := range strings.Split(rel, "/") {
		if strings.EqualFold(part, desktopbackup.RestoreDirName) || desktopbackup.IsDataLock(part) {
			return true
		}
	}
	// The restore folder may not exist yet, so its Windows short name is refused by shape.
	return runtime.GOOS == "windows" && strings.HasPrefix(strings.ToUpper(rel), "AURAGO~")
}

// group sorts the entries into projects and single destinations.
func (p *planner) group(r desktopbackup.Roots, entries []desktopbackup.Entry) ([]*project, []candidate) {
	projects := map[string]*project{}
	var order []*project
	var singles []candidate
	for _, e := range entries {
		kind, err := desktopbackup.KindOf(e.Path)
		if err != nil {
			continue // ReadIndex already refused these
		}
		root, rel, err := desktopbackup.Destination(r, e.Path)
		if root != "" {
			root = canonicalRoot(p.roots, root)
		}
		if err == nil && reserved(rel) {
			err = desktopbackup.ErrName
		}
		folder, configured, prefix := "", "", ""
		switch kind.Kind {
		case desktopbackup.KindCYDProject:
			folder, configured, prefix = "CYD/"+kind.Slug, r.Workspace, desktopbackup.PrefixCYDProjects+kind.Slug
		case desktopbackup.KindGameProject:
			folder, configured, prefix = "Games/"+kind.Slug, r.Games, desktopbackup.PrefixGameProjects+kind.Slug
		default:
			if err != nil {
				p.skip("", e.Path, destinationReason(err), e.Size)
				continue
			}
			singles = append(singles, candidate{root: root, rel: rel, key: foldKey(filepath.Join(root, rel)),
				archive: e.Path, dir: e.Dir, entry: e})
			continue
		}
		pr := projects[prefix]
		if pr == nil {
			pr = &project{rel: folder, archive: prefix, entries: map[string]desktopbackup.Entry{}, seen: map[string]bool{}}
			if configured == "" {
				pr.reason = desktopbackup.ReasonProjectUnavailable
			} else {
				pr.root = canonicalRoot(p.roots, configured)
				pr.key = foldKey(filepath.Join(pr.root, folder))
			}
			projects[prefix] = pr
			order = append(order, pr)
		}
		pr.size += e.Size
		fold := desktopbackup.FoldKey(kind.Rel, runtime.GOOS)
		switch {
		case err != nil:
			pr.reason = destinationReason(err)
		case pr.seen[fold]:
			pr.reason = ReasonCollision
		}
		pr.seen[fold] = true
		if kind.Rel != "" {
			pr.entries[kind.Rel] = e
		}
	}
	return order, singles
}

// classify decides what happens to every destination. Roots in p.done are not
// looked at again.
func (p *planner) classify(ctx context.Context, r desktopbackup.Roots, entries []desktopbackup.Entry, progress func(int)) error {
	projects, singles := p.group(r, entries)
	claimed := map[string]bool{}
	for _, pr := range projects {
		if pr.reason == "" && (claimed[pr.key] || p.holdsRootOrKept(pr.key)) {
			pr.reason = ReasonCollision
		}
		claimed[pr.key] = pr.key != ""
		if p.done[pr.root] {
			continue
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		if err := p.classifyProject(pr); err != nil {
			return err
		}
		progress(len(pr.entries))
	}

	parents := map[string]bool{}
	for _, c := range singles {
		for key := path.Dir(c.key); key != path.Dir(key); key = path.Dir(key) {
			parents[key] = true
		}
	}
	for _, c := range singles {
		reason := ""
		switch {
		case p.insideClaimed(claimed, c.key) || slices.Contains(p.keep, c.key) || !c.dir && claimed[c.key] || p.isPrivate(c):
			reason = ReasonCollision
		case !c.dir && (parents[c.key] || p.holdsRootOrKept(c.key)):
			reason = ReasonTypeConflict
		}
		if !c.dir {
			claimed[c.key] = claimed[c.key] || reason == ""
		}
		if p.done[c.root] {
			continue
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		if reason != "" {
			p.skip(c.root, c.archive, reason, c.entry.Size)
		} else if err := p.classifySingle(c); err != nil {
			return err
		}
		progress(1)
	}
	return nil
}

// isPrivate reports an ordinary file or folder that would write AuraGo's own data.
func (p *planner) isPrivate(c candidate) bool {
	return p.private != nil && strings.HasPrefix(c.archive, desktopbackup.PrefixFiles) &&
		p.private(filepath.Join(c.root, filepath.FromSlash(c.rel)))
}

func (p *planner) insideClaimed(claimed map[string]bool, key string) bool {
	for dir := path.Dir(key); dir != path.Dir(dir); dir = path.Dir(dir) {
		if claimed[dir] {
			return true
		}
	}
	return false
}

// holdsRootOrKept reports whether key is, or contains, a live root or a file
// that must stay: such a destination is never moved.
func (p *planner) holdsRootOrKept(key string) bool {
	holds := func(other string) bool { return other == key || below(other, key) }
	return slices.ContainsFunc(p.keep, holds) ||
		slices.ContainsFunc(p.roots, func(root string) bool { return holds(foldKey(root)) })
}

func (p *planner) classifyProject(pr *project) error {
	if pr.reason != "" {
		p.skip(pr.root, pr.archive, pr.reason, pr.size)
		return nil
	}
	rel, info, reason, err := p.live.inspect(pr.root, pr.rel)
	if err != nil {
		return err
	}
	if reason == "" && info != nil && !info.IsDir() {
		reason = ReasonTypeConflict
	}
	diff := projectDiff{}
	if reason == "" && info != nil {
		if diff, err = p.live.diffProject(pr.root, filepath.Join(pr.root, rel), pr.entries); err != nil {
			return err
		}
		reason = diff.reason
	}
	if reason != "" {
		p.skip(pr.root, pr.archive, reason, pr.size)
		return nil
	}
	plan := p.plan(pr.root)
	if info == nil {
		for _, e := range pr.entries {
			if !e.Dir {
				diff.added++
			}
		}
	} else if diff.equal {
		plan.summary.Unchanged += diff.unchanged
		return nil
	} else {
		plan.summary.ProjectsReplaced++
		plan.summary.MovedAside += diff.movedAside
	}
	plan.summary.New += diff.added
	plan.summary.Replaced += diff.replaced
	plan.summary.Unchanged += diff.unchanged
	plan.bytes += pr.size
	plan.items = append(plan.items, item{Dest: rel, Kind: kindProject, HadOld: info != nil, content: pr.entries})
	return nil
}

func (p *planner) classifySingle(c candidate) error {
	rel, info, reason, err := p.live.inspect(c.root, c.rel)
	if err != nil {
		return err
	}
	plan := p.plan(c.root)
	if reason == "" && info != nil && info.IsDir() != c.dir {
		reason = ReasonTypeConflict
	}
	if reason != "" {
		plan.summary.skip(c.archive, reason, c.entry.Size)
		return nil
	}
	if c.dir {
		if info == nil {
			plan.items = append(plan.items, item{Dest: rel, Kind: kindDir, Mode: c.entry.Mode, MTime: c.entry.MTime})
		}
		return nil
	}
	if info != nil && sameContent(filepath.Join(c.root, rel), info, c.entry) {
		plan.summary.Unchanged++
		return nil
	}
	if info == nil {
		plan.summary.New++
	} else {
		plan.summary.Replaced++
	}
	p.apps.note(c.archive, info != nil)
	plan.bytes += c.entry.Size
	plan.items = append(plan.items, item{Dest: rel, Kind: kindFile, HadOld: info != nil,
		content: map[string]desktopbackup.Entry{"": c.entry}})
	return nil
}

// protect adds the guard and the aside move of a data folder.
func (p *planner) protect(dirs []string) error {
	for _, dir := range dirs {
		root := canonicalRoot(p.roots, dir)
		if root == "" || p.done[root] {
			continue
		}
		plan := p.plan(root)
		if plan.guard {
			continue
		}
		plan.guard, plan.guardBefore = true, restoreguard.Active(root)
		plan.summary.Protected = true
		rel, info, reason, err := p.live.inspect(root, asideName)
		if err != nil {
			return err
		}
		// A linked transactions folder is moved as the link it is.
		if info != nil || reason == desktopbackup.ReasonLink {
			plan.items = append(plan.items, item{Dest: rel, Kind: kindAside, HadOld: true})
		} else if reason != "" {
			plan.summary.skip(asideName, reason, 0)
		}
	}
	return nil
}

// addParents records every missing parent folder, so that rollback can remove
// exactly what the swap created, and orders the items for the swap.
func (p *planner) addParents() {
	for root, plan := range p.plans {
		dirs := map[string]item{}
		var rest []item
		for _, it := range plan.items {
			if it.Kind == kindDir {
				dirs[it.Dest] = it
			} else {
				rest = append(rest, it)
			}
		}
		for _, it := range plan.items {
			for _, parent := range parentDirs(it.Dest) {
				if _, ok := dirs[parent]; ok {
					continue
				}
				if _, info, _, err := p.live.inspect(root, parent); err == nil && info == nil {
					dirs[parent] = item{Dest: parent, Kind: kindDir}
				}
			}
		}
		items := make([]item, 0, len(dirs)+len(rest))
		for _, it := range dirs {
			items = append(items, it)
		}
		sort.Slice(items, func(i, j int) bool { return items[i].Dest < items[j].Dest })
		order := map[string]int{kindAside: 0, kindProject: 1, kindFile: 2}
		sort.SliceStable(rest, func(i, j int) bool {
			if a, b := order[rest[i].Kind], order[rest[j].Kind]; a != b {
				return a < b
			}
			return rest[i].Dest < rest[j].Dest
		})
		plan.items = append(items, rest...)
	}
}

// AppChanges counts desktop apps and widgets that a restore adds or changes,
// because their code runs inside AuraGo.
type AppChanges struct {
	New, Changed []string // paths below the workspace
}

func (a *AppChanges) note(archive string, existed bool) {
	rel, ok := strings.CutPrefix(archive, desktopbackup.PrefixFiles)
	top, _, _ := strings.Cut(rel, "/")
	if !ok || (!strings.EqualFold(top, "Apps") && !strings.EqualFold(top, "Widgets")) {
		return
	}
	if existed {
		a.Changed = append(a.Changed, rel)
	} else {
		a.New = append(a.New, rel)
	}
}

// Changes is the preview of a restore.
type Changes struct {
	Summary
	Files    int        `json:"files"`    // indexed files
	Bytes    int64      `json:"bytes"`    // their size
	Projects int        `json:"projects"` // project folders in the payload
	Apps     AppChanges `json:"-"`
	// NeededBytes is the disk space the restore needs for the new data, per root.
	NeededBytes map[string]int64 `json:"-"`
}

// Classify reports what the payload would change. It changes nothing.
// private is Options.Private of the later restore, or nil.
func (pl *Payload) Classify(ctx context.Context, r desktopbackup.Roots, private func(abs string) bool) (Changes, error) {
	p := newPlanner(r, nil)
	p.private = private
	if err := p.classify(ctx, r, pl.entries, func(int) {}); err != nil {
		return Changes{}, err
	}
	c := Changes{Apps: p.apps, NeededBytes: map[string]int64{}}
	projects := map[string]bool{}
	for _, e := range pl.entries {
		if !e.Dir {
			c.Files++
			c.Bytes += e.Size
		}
		if item, err := desktopbackup.KindOf(e.Path); err == nil && item.Slug != "" {
			projects[item.Kind+"/"+item.Slug] = true
		}
	}
	c.Projects = len(projects)
	c.add(p.nowhere)
	for _, root := range p.roots {
		if plan := p.plans[root]; plan != nil {
			c.add(plan.summary)
			c.NeededBytes[root] = plan.bytes
		}
	}
	return c, nil
}

// modes returns the permissions of a restored file or folder. An archive from
// Windows has no useful mode.
func modes(sourceOS string, mode uint32, dir bool) fs.FileMode {
	owner, fallback := fs.FileMode(0o600), fs.FileMode(0o644)
	if dir {
		owner, fallback = 0o700, 0o755
	}
	if sourceOS == "windows" || mode == 0 {
		return fallback
	}
	return fs.FileMode(mode)&0o755 | owner
}
