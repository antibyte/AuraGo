package server

import (
	"archive/tar"
	"archive/zip"
	"bufio"
	"bytes"
	"compress/flate"
	"context"
	"errors"
	"fmt"
	"hash/maphash"
	"io"
	"io/fs"
	pathpkg "path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

// codeStudioPackNote is the file next to the folder in the archive that says what is missing.
const codeStudioPackNote = "ABOUT-THIS-ARCHIVE.txt"

// codeStudioPack makes a ZIP of what code_studio_folder_pack.sh prints.
type codeStudioPack struct {
	ctx    context.Context
	b      codeStudioFileBackend
	folder string // the path of the request
	top    string // the folder in the archive
	git    bool

	zip   *zip.Writer
	level *codeStudioZipLevel
	names maphash.Seed
	// seen has hashes of the names in the archive, because a folder can have millions. For a
	// symbolic link the value is true.
	seen  map[uint64]bool
	links []*tar.Header // more names of files that are in the archive already

	complaints codeStudioPackComplaints // by the program that reads the folder
	special    []string
	missing    []string
	damaged    []string
	renamed    []string
}

func newCodeStudioPack(ctx context.Context, b codeStudioFileBackend, folder string, git bool) *codeStudioPack {
	p := &codeStudioPack{ctx: ctx, b: b, folder: folder, top: codeStudioPackTop(b, folder), git: git, names: maphash.MakeSeed(), seen: map[uint64]bool{}}
	if rel := codeStudioRelativePath(folder); rel != "" {
		p.complaints.folders.in = rel + "/"
	}
	return p
}

func (p *codeStudioPack) mark(name string, link bool) { p.seen[maphash.String(p.names, name)] = link }
func (p *codeStudioPack) has(name string) bool {
	_, ok := p.seen[maphash.String(p.names, name)]
	return ok
}

// trusts reports whether an entry can come from tar. The name of another one comes a second
// time or lies behind a symbolic link of the archive, and a program that unpacks it could
// follow the link.
func (p *codeStudioPack) trusts(name string) bool {
	if p.has(name) {
		return false
	}
	for folder := pathpkg.Dir(name); folder != "." && folder != "/"; folder = pathpkg.Dir(folder) {
		if p.seen[maphash.String(p.names, "./"+folder)] {
			return false
		}
	}
	return true
}

// leftOut leaves out what the lists of code_studio_folder_pack.sh leave out, because not every
// tar can.
func (p *codeStudioPack) leftOut(name string) bool {
	for part := range strings.SplitSeq(name, "/") {
		if strings.HasPrefix(part, ".aurago-") || part == ".git" && !p.git {
			return true
		}
	}
	return false
}

// codeStudioPackName is the name of an entry in the form that find has for it.
func codeStudioPackName(name string) string {
	name = strings.TrimSuffix(strings.TrimPrefix(name, "./"), "/")
	if name == "" || name == "." {
		return "."
	}
	return "./" + name
}

// write puts the entries of tar into the ZIP, up to the end of the archive of tar.
func (p *codeStudioPack) write(out io.Writer, entries *tar.Reader, entry *tar.Header) (err error) {
	p.zip = zip.NewWriter(out)
	p.level = newCodeStudioZipLevel(p.zip)
	for ; err == nil; entry, err = entries.Next() {
		name := codeStudioPackName(entry.Name)
		if p.leftOut(name) {
			continue
		}
		if !p.trusts(name) {
			p.missing = append(p.missing, name)
			continue
		}
		p.mark(name, entry.Typeflag == tar.TypeSymlink)
		switch entry.Typeflag {
		case tar.TypeLink:
			p.links = append(p.links, entry)
		case tar.TypeReg, tar.TypeDir, tar.TypeSymlink, tar.TypeGNUSparse, tar.TypeCont:
			if err = p.add(name, entry, entries); err != nil {
				return err
			}
		}
	}
	if !errors.Is(err, io.EOF) {
		return codeStudioPackError(err)
	}
	return nil
}

func (p *codeStudioPack) add(name string, entry *tar.Header, content io.Reader) error {
	inside := pathpkg.Join(p.top, codeStudioZipName(name))
	if codeStudioZipName(name) != name {
		p.renamed = append(p.renamed, name)
	}
	header := &zip.FileHeader{Name: inside, Modified: entry.ModTime, Method: zip.Deflate}
	header.SetMode(entry.FileInfo().Mode() & (fs.ModePerm | fs.ModeType))
	switch entry.Typeflag {
	case tar.TypeDir:
		header.Name += "/"
		_, err := p.zip.CreateHeader(header)
		return err
	case tar.TypeSymlink:
		content = strings.NewReader(entry.Linkname)
	}
	p.level.of(inside)
	file, err := p.zip.CreateHeader(header)
	if err == nil {
		_, err = io.Copy(file, content)
	}
	return codeStudioPackError(err)
}

// finish reads what follows the archive of tar, and ends the ZIP.
func (p *codeStudioPack) finish(records *bufio.Reader) error {
	section := ""
	for section != "end" {
		record, err := readCodeStudioPackRecord(records)
		if err != nil {
			return err
		}
		mark, isMark := strings.CutPrefix(record, "//")
		switch {
		case isMark:
			section = mark
			// 1 and 2 are for what the list of names finds. Anything else is a tar that was ended.
			if text, ok := strings.CutPrefix(mark, "code "); ok && !slices.Contains([]string{"0", "1", "2"}, text) {
				return fmt.Errorf("tar ended with code %s: %w", text, errCodeStudioPackBroken)
			}
		case section == "special":
			p.special = append(p.special, record)
			p.mark(record, false)
		case section == "names" && !p.has(record):
			p.missing = append(p.missing, record)
		}
	}
	if _, err := io.Copy(io.Discard, records); err != nil { // until the program has ended and has no more complaints
		return codeStudioPackError(err)
	}
	for _, link := range p.links {
		if err := p.addLinked(link); err != nil {
			return err
		}
	}
	p.damaged = append(p.damaged, p.complaints.damaged...)
	if err := p.note(); err != nil {
		return err
	}
	return p.zip.Close()
}

// addLinked reads a file once more. A ZIP has no second names.
func (p *codeStudioPack) addLinked(entry *tar.Header) error {
	name := codeStudioPackName(entry.Name)
	file, err := p.b.OpenDownload(p.ctx, pathpkg.Join(p.folder, name))
	if err != nil {
		if p.ctx.Err() != nil {
			return p.ctx.Err()
		}
		p.missing = append(p.missing, name)
		return nil
	}
	defer file.Close()
	content := &io.LimitedReader{R: file.Content, N: file.Size}
	if err := p.add(name, &tar.Header{Typeflag: tar.TypeReg, Name: entry.Name, Mode: entry.Mode, ModTime: entry.ModTime}, content); err != nil {
		return err
	}
	if content.N > 0 {
		p.damaged = append(p.damaged, name)
	}
	return nil
}

// note adds a file that says how the archive differs from the folder, if it does.
func (p *codeStudioPack) note() error {
	var text strings.Builder
	closed := []string{}
	for path := range p.complaints.folders.known {
		closed = append(closed, "."+strings.TrimPrefix(path, p.folder))
	}
	p.missing = slices.DeleteFunc(p.missing, func(name string) bool {
		return p.complaints.folders.known[p.folder+strings.TrimPrefix(name, ".")]
	})
	section := func(title string, names []string) {
		if len(names) == 0 {
			return
		}
		fmt.Fprintf(&text, "\r\n%s\r\n", title)
		slices.Sort(names)
		for _, name := range names {
			if strings.ContainsFunc(name, unicode.IsControl) || !utf8.ValidString(name) {
				name = strconv.Quote(name)
			}
			fmt.Fprintf(&text, "  %s\r\n", strings.TrimPrefix(name, "./"))
		}
	}
	section("Not in the archive, because it could not be read or has changed meanwhile:", p.missing)
	section("Not in the archive, because it is a pipe, a socket or a device:", p.special)
	section("Folders that could not be opened. What is in them is not in the archive:", closed)
	section("Files that became shorter while they were read. Their end is missing or filled with zeros:", p.damaged)
	section("Names with characters that other systems do not allow. These are written as % and a number:", p.renamed)
	if text.Len() == 0 {
		return nil
	}
	name := codeStudioPackNote
	if p.top == name {
		name = "_" + name
	}
	file, err := p.zip.Create(name)
	if err == nil {
		_, err = io.WriteString(file, "This archive differs from the folder "+p.top+".\r\n"+text.String())
	}
	return err
}

// codeStudioZipWay is what could lead a program that unpacks the archive out of its folder.
// tar does not print the first one, but the host can be a hostile one.
var codeStudioZipWay = regexp.MustCompile(`(?:^|/)(?:\.\.(?:/|$)|[A-Za-z]:)`)

// codeStudioZipName replaces bytes that are no UTF-8, backslashes, which Windows takes for the
// end of a folder, and what leads out of the archive.
func codeStudioZipName(name string) string {
	if utf8.ValidString(name) && !strings.Contains(name, `\`) && !codeStudioZipWay.MatchString(name) {
		return name
	}
	parts := strings.Split(name, "/")
	for i, part := range parts {
		switch {
		case part == "..":
			parts[i] = "%2E%2E"
		case codeStudioZipWay.MatchString(part):
			parts[i] = part[:1] + "%3A" + part[2:]
		}
	}
	name = strings.Join(parts, "/")
	var clean strings.Builder
	for i, char := range name {
		if _, size := utf8.DecodeRuneInString(name[i:]); char == utf8.RuneError && size == 1 || char == '\\' {
			fmt.Fprintf(&clean, "%%%02X", name[i])
		} else {
			clean.WriteRune(char)
		}
	}
	return clean.String()
}

// codeStudioZipLevel saves the time for files that are compressed already. Entries are
// written one after the other, so one compressor of each kind is enough.
type codeStudioZipLevel struct {
	stored bool
	fast   map[bool]*flate.Writer
}

var codeStudioCompressed = regexp.MustCompile(`(?i)\.(?:zip|gz|tgz|xz|bz2|zst|br|7z|rar|jar|whl|png|jpe?g|gif|webp|avif|heic|mp3|m4a|aac|ogg|opus|flac|mp4|mov|mkv|webm|woff2?)$`)

func newCodeStudioZipLevel(archive *zip.Writer) *codeStudioZipLevel {
	l := &codeStudioZipLevel{fast: map[bool]*flate.Writer{}}
	archive.RegisterCompressor(zip.Deflate, func(out io.Writer) (io.WriteCloser, error) {
		if writer := l.fast[l.stored]; writer != nil {
			writer.Reset(out)
			return writer, nil
		}
		level := flate.BestSpeed
		if l.stored {
			level = flate.NoCompression
		}
		writer, err := flate.NewWriter(out, level)
		l.fast[l.stored] = writer
		return writer, err
	})
	return l
}

func (l *codeStudioZipLevel) of(name string) { l.stored = codeStudioCompressed.MatchString(name) }

// codeStudioPackDamaged is how tar (GNU) names a file whose end it has filled with zeros.
var codeStudioPackDamaged = regexp.MustCompile(`^tar: (\./.+): (?:File shrank by \d|Read error at byte)`)

// codeStudioPackComplaints reads what find and tar complain about.
type codeStudioPackComplaints struct {
	folders codeStudioFileComplaints
	damaged []string
	rest    []byte
}

func (c *codeStudioPackComplaints) Write(p []byte) (int, error) {
	c.rest = append(c.rest, p...)
	for {
		line, rest, ok := bytes.Cut(c.rest, []byte("\n"))
		if !ok {
			break
		}
		c.rest = rest
		if found := codeStudioPackDamaged.FindSubmatch(line); found != nil {
			c.damaged = append(c.damaged, string(found[1]))
		} else {
			c.folders.take(string(line))
		}
	}
	if len(c.rest) > codeStudioLaunchNoiseLimit {
		c.rest = nil
	}
	return len(p), nil
}
