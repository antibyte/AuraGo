package upkeep

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

var (
	qaBatch    = regexp.MustCompile(`^qa-[0-9]{8}$`)
	qaRollback = regexp.MustCompile(`^rollback-[a-zA-Z0-9][a-zA-Z0-9._-]*$`)
	qaBinary   = regexp.MustCompile(`^qa[0-9]*-[a-zA-Z0-9][a-zA-Z0-9._-]*$`)
	gitCommit  = regexp.MustCompile(`^[a-f0-9]{40}$`)
)

type qaVersion struct {
	path, base, candidate, pin string
	created                    time.Time
}

func readQAVersion(o Options, dir string) (qaVersion, error) {
	v := qaVersion{path: dir}
	if err := noLinks(dir); err != nil {
		return v, err
	}
	files, err := os.ReadDir(dir)
	if err != nil {
		return v, err
	}
	for _, file := range files {
		if file.Type()&os.ModeSymlink != 0 {
			return v, fmt.Errorf("linked QA content in %s", dir)
		}
		switch file.Name() {
		case "base", "candidate", "pin", "aurago_linux", "pre-update.bundle", "source-bundles":
		default:
			return v, fmt.Errorf("unexpected QA content in %s", dir)
		}
	}
	for name, dst := range map[string]*string{"base": &v.base, "candidate": &v.candidate, "pin": &v.pin} {
		p := filepath.Join(dir, name)
		s, err := os.Lstat(p)
		if err != nil || !s.Mode().IsRegular() || s.Size() > 66 {
			return v, fmt.Errorf("missing or unsafe QA metadata: %s", p)
		}
		b, err := os.ReadFile(p)
		if err != nil {
			return v, err
		}
		*dst = strings.TrimSpace(string(b))
		if name == "pin" {
			v.created = s.ModTime()
		}
	}
	if !gitCommit.MatchString(v.base) || !gitCommit.MatchString(v.candidate) || !hashPattern.MatchString(v.pin) {
		return v, fmt.Errorf("invalid QA metadata in %s", dir)
	}
	if err := regularPath(filepath.Join(dir, "pre-update.bundle")); err != nil {
		return v, err
	}
	bin := filepath.Join(dir, "aurago_linux")
	if err := regularPath(bin); err != nil {
		return v, err
	}
	if id, err := o.ReadPin(bin); err != nil || id != v.pin {
		return v, fmt.Errorf("cannot verify QA binary pin in %s", dir)
	}
	return v, nil
}

// Manual deployments can carry Git history that has never been pushed.
func (v qaVersion) checkHistory(ctx context.Context, root string) error {
	bundles := []string{filepath.Join(v.path, "pre-update.bundle")}
	extra := filepath.Join(v.path, "source-bundles")
	if err := noLinks(extra); err != nil {
		return err
	}
	files, err := os.ReadDir(extra)
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	for _, file := range files {
		if !strings.HasSuffix(file.Name(), ".bundle") {
			return fmt.Errorf("unknown QA source in %s", extra)
		}
		bundles = append(bundles, filepath.Join(extra, file.Name()))
	}
	commits := map[string]bool{v.base: true, v.candidate: true}
	for _, path := range bundles {
		if err := regularPath(path); err != nil {
			return err
		}
		out, err := exec.CommandContext(ctx, "git", "-C", root, "bundle", "list-heads", path).Output()
		if err != nil || len(out) == 0 {
			return fmt.Errorf("cannot identify QA source bundle %s", path)
		}
		for _, line := range strings.Split(strings.TrimSpace(string(out)), "\n") {
			sha, _, _ := strings.Cut(line, " ")
			commits[sha] = true
		}
	}
	for sha := range commits {
		if !gitCommit.MatchString(sha) || exec.CommandContext(ctx, "git", "-C", root, "merge-base", "--is-ancestor", sha, "HEAD").Run() != nil {
			return fmt.Errorf("QA history not confirmed in current checkout: %s", v.path)
		}
	}
	return nil
}

func planQA(ctx context.Context, o Options, r *Report, protected map[string]string) (map[string]bool, error) {
	state := filepath.Join(o.Root, StateDir)
	batches, err := os.ReadDir(state)
	if err != nil {
		return nil, err
	}
	var versions []qaVersion
	for _, batch := range batches {
		if !qaBatch.MatchString(batch.Name()) {
			continue
		}
		dir := filepath.Join(state, batch.Name())
		if err := noLinks(dir); err != nil {
			return nil, err
		}
		entries, err := os.ReadDir(dir)
		if err != nil {
			return nil, err
		}
		for _, entry := range entries {
			p := filepath.Join(dir, entry.Name())
			if qaRollback.MatchString(retiredOriginal(o.Root, entry.Name())) {
				r.candidate(p, "retry interrupted QA rollback deletion", nil)
				continue
			}
			if !qaRollback.MatchString(entry.Name()) {
				continue
			}
			v, err := readQAVersion(o, p)
			if err != nil {
				return nil, err
			}
			versions = append(versions, v)
		}
	}
	// The pin is written when taking the snapshot. Copying a bundle later
	// changes the directory timestamp without creating a newer rollback.
	sort.SliceStable(versions, func(i, j int) bool { return versions[i].created.After(versions[j].created) })
	kept := make(map[string]bool)
	obsolete := make(map[string]bool)
	for _, v := range versions {
		if len(versions) > 2 {
			if err := v.checkHistory(ctx, o.Root); err != nil {
				return nil, err
			}
		}
		if !kept[v.base] && len(kept) < 2 {
			if err := o.Verify(filepath.Join(o.Root, "assets", "web"), v.pin); err != nil {
				return nil, fmt.Errorf("cannot verify retained QA resources: %w", err)
			}
			kept[v.base] = true
			protected[v.pin] = "retained QA rollback"
			r.keep(v.path, "one of two verified QA rollback versions")
			continue
		}
		check := func() error {
			now, err := readQAVersion(o, v.path)
			if err != nil || now != v {
				return fmt.Errorf("QA rollback changed: %s", v.path)
			}
			return v.checkHistory(ctx, o.Root)
		}
		r.candidate(v.path, "obsolete QA rollback", check)
		if r.Entries[len(r.Entries)-1].Action != "delete" {
			return nil, fmt.Errorf("cannot safely retire QA rollback %s", v.path)
		}
		obsolete[v.pin] = true
	}
	return obsolete, nil
}
