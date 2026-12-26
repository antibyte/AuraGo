package tools

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"os"
	"path"
	"path/filepath"
	"sort"

	"github.com/pkg/sftp"
)

type homepageSFTPFile struct {
	target, staged string
	existing       bool
}

// Stage every file before changing any public name. SFTP cannot swap a shared
// document root atomically, so keep the entry page until the last rename.
func uploadHomepageSFTP(ctx context.Context, client *sftp.Client, localDir, remoteDir string) (int, error) {
	var files []homepageSFTPFile
	defer func() {
		for _, file := range files {
			if file.staged != "" {
				_ = client.Remove(file.staged)
			}
		}
	}()
	_, atomicReplace := client.HasExtension("posix-rename@openssh.com")
	closed := ClosedFolderFrom(ctx)
	err := filepath.WalkDir(localDir, func(local string, entry os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		if file, held := closed.Locate(local); held && !entry.Type().IsRegular() {
			return errors.New(closed.Answer(filepath.Base(local), file))
		}
		rel, err := filepath.Rel(localDir, local)
		if err != nil {
			return err
		}
		target := path.Join(filepath.ToSlash(remoteDir), filepath.ToSlash(rel))
		if entry.IsDir() {
			if err := client.MkdirAll(target); err != nil {
				return fmt.Errorf("create directory %s: %w", target, err)
			}
			return nil
		}
		if !entry.Type().IsRegular() {
			return fmt.Errorf("not a regular file: %s", rel)
		}
		current, err := client.Lstat(target)
		if err != nil && !os.IsNotExist(err) {
			return fmt.Errorf("inspect %s: %w", target, err)
		}
		if current != nil {
			if !current.Mode().IsRegular() {
				return fmt.Errorf("destination is not a regular file: %s", rel)
			}
			if !atomicReplace {
				return fmt.Errorf("SFTP server cannot replace %s atomically", rel)
			}
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		temp := path.Join(path.Dir(target), ".aurago-"+rand.Text()+".tmp")
		dst, err := client.OpenFile(temp, os.O_WRONLY|os.O_CREATE|os.O_EXCL)
		if err != nil {
			return fmt.Errorf("stage %s: %w", rel, err)
		}
		files = append(files, homepageSFTPFile{target: target, staged: temp, existing: current != nil})
		if err := writeHomepageSFTP(ctx, local, dst); err != nil {
			return fmt.Errorf("transfer %s: %w", rel, err)
		}
		if current != nil {
			if err := client.Chmod(temp, current.Mode().Perm()); err != nil {
				return fmt.Errorf("preserve permissions for %s: %w", rel, err)
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}

	index := path.Join(filepath.ToSlash(remoteDir), "index.html")
	sort.SliceStable(files, func(i, j int) bool { return files[i].target != index && files[j].target == index })
	for i, file := range files {
		if err := ctx.Err(); err != nil {
			return i, err
		}
		if file.existing {
			err = client.PosixRename(file.staged, file.target)
		} else {
			err = client.Rename(file.staged, file.target)
		}
		if err != nil {
			return i, fmt.Errorf("activate %s: %w", file.target, err)
		}
		files[i].staged = ""
	}
	return len(files), nil
}

func writeHomepageSFTP(ctx context.Context, local string, dst *sftp.File) (err error) {
	defer func() {
		if closeErr := dst.Close(); err == nil {
			err = closeErr
		}
	}()
	src, err := os.Open(local)
	if err != nil {
		return err
	}
	defer src.Close()
	info, err := src.Stat()
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() {
		return fmt.Errorf("unexpected local file type")
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	n, err := dst.ReadFrom(src)
	if err != nil {
		return err
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	remote, err := dst.Stat()
	if err != nil {
		return err
	}
	if n != info.Size() || remote.Size() != n {
		return fmt.Errorf("file size mismatch: expected %d bytes, sent %d, received %d", info.Size(), n, remote.Size())
	}
	return nil
}
