package diskmanagement

import (
	"context"
	"io"
	"path"
)

func (v *Files) Delete(ctx context.Context, rel, version string, max int64) error {
	entry, err := v.Stat(ctx, rel, max)
	if err != nil {
		return err
	}
	if !entry.Dir {
		return v.Remove(ctx, rel, version, false, max)
	}
	if rel == "" {
		return Invalid
	}
	var (
		entries []Entry
		bytes   int64
	)
	var collect func(Entry) error
	collect = func(e Entry) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		bytes += e.Size
		if len(entries) >= 10000 || bytes > 512<<20 {
			return Invalid
		}
		entries = append(entries, e)
		if !e.Dir {
			return nil
		}
		dir, err := v.directory(e.Path)
		if err != nil {
			return err
		}
		defer dir.Close()
		f, err := dir.Open(".")
		if err != nil {
			return err
		}
		names, err := f.Readdirnames(10001)
		f.Close()
		if err != nil && err != io.EOF {
			return err
		}
		for _, name := range names {
			if !safeName(name) {
				return Protected
			}
			child, err := v.statEntry(ctx, dir, name, path.Join(e.Path, name), max)
			if err != nil {
				return err
			}
			if err = collect(child); err != nil {
				return err
			}
		}
		return nil
	}
	if err = collect(entry); err != nil {
		return err
	}
	for i := len(entries) - 1; i >= 0; i-- {
		e := entries[i]
		if err = v.Remove(ctx, e.Path, e.Version, e.Dir, max); err != nil {
			return err
		}
	}
	return nil
}
