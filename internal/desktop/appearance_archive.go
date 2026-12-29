package desktop

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"context"
	"io"
	"io/fs"
	"path"
	"strings"

	"github.com/ulikunitz/xz"
)

// Linux archives often have thousands of aliases. Keep a bounded, inert set
// of candidate files and resolve links inside that set, never on the host.
const (
	iconArchiveExpanded = 192 << 20
	iconArchiveEntries  = 64000
	iconFileLimit       = 1 << 20
)

type themeFile struct {
	data    []byte
	link    string
	item    string
	checked bool
}

type themeArchive struct {
	files   map[string]*themeFile
	indexes []string
	bytes   int64
}

func (a *themeArchive) add(name, link string, size int64, src io.Reader) error {
	if len(name) > 1024 || len(link) > 1024 || size < 0 || size > iconArchiveExpanded-a.bytes {
		return ErrAppearanceLimit
	}
	a.bytes += size
	name, err := NormalizeArchiveEntryName(name)
	if err != nil || strings.ContainsRune(name, 0) || a.files[name] != nil {
		return ErrAppearanceInvalid
	}
	if link != "" {
		if strings.ContainsAny(link, ":\\\x00") || path.IsAbs(link) {
			return ErrAppearanceInvalid
		}
		target := path.Join(path.Dir(name), link)
		if target == ".." || strings.HasPrefix(target, "../") {
			return ErrAppearanceInvalid
		}
		a.files[name] = &themeFile{link: target}
		return nil
	}
	if path.Base(name) == "index.theme" {
		if size > 256<<10 || len(a.indexes) >= 128 {
			return ErrAppearanceLimit
		}
		a.indexes = append(a.indexes, name)
	} else if size > iconFileLimit || size == 0 || (path.Ext(name) != ".png" && path.Ext(name) != ".svg" && path.Ext(name) != ".xpm") {
		return nil
	}
	data, err := readLimited(src, size)
	if err != nil || int64(len(data)) != size {
		return ErrAppearanceInvalid
	}
	a.files[name] = &themeFile{data: data}
	return nil
}

func (a *themeArchive) readZip(ctx context.Context, data []byte) error {
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return ErrAppearanceInvalid
	}
	if len(z.File) > iconArchiveEntries {
		return ErrAppearanceLimit
	}
	for _, file := range z.File {
		if err := ctx.Err(); err != nil {
			return err
		}
		if file.FileInfo().IsDir() {
			continue
		}
		if !file.Mode().IsRegular() && file.Mode()&fs.ModeSymlink == 0 {
			return ErrAppearanceInvalid
		}
		rc, err := file.Open()
		if err != nil {
			return ErrAppearanceInvalid
		}
		var link string
		if file.Mode()&fs.ModeSymlink != 0 {
			raw, err := readLimited(rc, 1024)
			if err != nil || len(raw) == 0 {
				rc.Close()
				return ErrAppearanceInvalid
			}
			link = string(raw)
		}
		err = a.add(file.Name, link, int64(file.UncompressedSize64), rc)
		rc.Close()
		if err != nil {
			return err
		}
	}
	return nil
}

func (a *themeArchive) readTar(ctx context.Context, data []byte, kind archiveKind) error {
	src := bytes.NewReader(data)
	var stream io.Reader
	switch kind {
	case archiveXz:
		reader, err := (xz.ReaderConfig{DictCap: 32 << 20}).NewReader(src)
		if err != nil {
			return ErrAppearanceInvalid
		}
		stream = reader
	case archiveGz, archiveBz2, archiveTar, archiveUnknown:
		if kind == archiveUnknown {
			kind = archiveTar
		}
		reader, err := openNativeReader(src, kind)
		if err != nil {
			return ErrAppearanceInvalid
		}
		defer reader.Close()
		stream = reader
	default:
		return ErrAppearanceInvalid
	}
	limited := &io.LimitedReader{R: stream, N: iconArchiveExpanded + 1}
	reader := tar.NewReader(limited)
	for count := 0; ; count++ {
		if err := ctx.Err(); err != nil {
			return err
		}
		header, err := reader.Next()
		if limited.N <= 0 {
			return ErrAppearanceLimit
		}
		if err == io.EOF {
			break
		}
		if err != nil {
			return ErrAppearanceInvalid
		}
		if count >= iconArchiveEntries {
			return ErrAppearanceLimit
		}
		switch header.Typeflag {
		case tar.TypeDir, tar.TypeXGlobalHeader:
			continue
		case tar.TypeSymlink:
			if header.Linkname == "" {
				return ErrAppearanceInvalid
			}
		case tar.TypeReg:
			if header.Linkname != "" {
				return ErrAppearanceInvalid
			}
		default:
			return ErrAppearanceInvalid
		}
		if err := a.add(header.Name, header.Linkname, header.Size, reader); err != nil {
			return err
		}
	}
	// Consume trailers so a truncated gzip stream cannot be installed.
	if _, err := io.Copy(io.Discard, limited); err != nil {
		return ErrAppearanceInvalid
	}
	if limited.N == 0 {
		return ErrAppearanceLimit
	}
	return nil
}

func (a *themeArchive) resolve(root, name string) string {
	for hops := 0; hops < 24 && len(name) <= 1024 && strings.HasPrefix(name, root); hops++ {
		prefix := name
		for {
			if f := a.files[prefix]; f != nil && f.link != "" {
				name = f.link + name[len(prefix):]
				break
			}
			n := strings.LastIndexByte(prefix, '/')
			if n < len(root) {
				return name
			}
			prefix = prefix[:n]
		}
	}
	return ""
}
