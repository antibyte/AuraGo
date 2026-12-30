package desktop

import (
	"bytes"
	"context"
	"encoding/json"
	"encoding/xml"
	"image/png"
	"io"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

type iconDirectory struct {
	name  string
	size  int
	Min   int `json:"min"`
	Max   int `json:"max"`
	Scale int `json:"scale"`
}

type iconVariant struct {
	Directory int    `json:"d"`
	File      string `json:"f"`
}

type linuxIconIndex struct {
	Directories []iconDirectory          `json:"dirs"`
	Icons       map[string][]iconVariant `json:"icons"`
}

func themeSections(data []byte) map[string]map[string]string {
	sections := make(map[string]map[string]string)
	var section map[string]string
	for line := range strings.SplitSeq(strings.TrimPrefix(string(data), "\ufeff"), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if strings.HasPrefix(line, "[") && strings.HasSuffix(line, "]") {
			section = make(map[string]string)
			sections[line[1:len(line)-1]] = section
		} else if key, value, ok := strings.Cut(line, "="); ok && section != nil {
			section[strings.TrimSpace(key)] = strings.TrimSpace(value)
		}
	}
	return sections
}

func iconDirectories(sections map[string]map[string]string) []iconDirectory {
	var dirs []iconDirectory
	theme := sections["Icon Theme"]
	seen := make(map[string]bool)
	for _, raw := range strings.Split(theme["Directories"]+","+theme["ScaledDirectories"], ",") {
		dir := strings.TrimSpace(raw)
		if dir == "" || seen[dir] {
			continue
		}
		seen[dir] = true
		clean, err := NormalizeArchiveEntryName(dir)
		if err != nil || clean != dir || len(dir) > 512 || len(dirs) >= 1024 {
			return nil
		}
		section := sections[dir]
		number := func(key string, fallback int) int {
			if section[key] == "" {
				return fallback
			}
			n, err := strconv.Atoi(section[key])
			if err != nil || n < 0 || n > 8192 {
				return -1
			}
			return n
		}
		size, scale := number("Size", 0), number("Scale", 1)
		if size < 1 || scale < 1 || scale > 16 {
			continue
		}
		low, high := size, size
		switch section["Type"] {
		case "Fixed":
		case "Scalable":
			low, high = number("MinSize", size), number("MaxSize", size)
		case "", "Threshold":
			threshold := number("Threshold", 2)
			if threshold < 0 {
				continue
			}
			low, high = max(1, size-threshold), size+threshold
		default:
			continue
		}
		if low >= 0 && low <= high {
			dirs = append(dirs, iconDirectory{name: dir, size: size, Min: low, Max: high, Scale: scale})
		}
	}
	return dirs
}

func parseIconPack(ctx context.Context, data []byte, theme string, pack *AppearancePack, files map[string][]byte) error {
	archive := themeArchive{files: make(map[string]*themeFile)}
	kind := kindFromMagic(data)
	var err error
	if kind == archiveZip {
		err = archive.readZip(ctx, data)
	} else {
		err = archive.readTar(ctx, data, kind)
	}
	if err != nil {
		return err
	}

	// Prefer a main theme over its panel-only or light/dark siblings.
	slices.SortStableFunc(archive.indexes, func(a, b string) int { return len(a) - len(b) })
	var root string
	var index linuxIconIndex
	for _, name := range archive.indexes {
		dir := path.Dir(name)
		if theme != "" && path.Base(dir) != theme {
			continue
		}
		sections := themeSections(archive.files[name].data)
		meta := sections["Icon Theme"]
		label := appearanceLabel(meta["Name"])
		if label == "" || strings.EqualFold(meta["Hidden"], "true") {
			continue
		}
		dirs := iconDirectories(sections)
		if len(dirs) <= len(index.Directories) {
			continue
		}
		index.Directories = dirs
		root = strings.TrimSuffix(name, "index.theme")
		pack.Theme, pack.Name = appearanceLabel(path.Base(dir)), label
		if dir == "." || theme == "" && strings.Contains(pack.Theme, "-") && len(pack.Theme) > 40 {
			pack.Theme = label
		}
		pack.Inherits = nil
		for parent := range strings.SplitSeq(meta["Inherits"], ",") {
			if p := appearanceLabel(parent); p != "" && len(pack.Inherits) < 32 {
				pack.Inherits = append(pack.Inherits, p)
			}
		}
	}
	if len(index.Directories) == 0 {
		return ErrAppearanceInvalid
	}
	byDir := make(map[string][]string)
	for name := range archive.files {
		if strings.HasPrefix(name, root) && (path.Ext(name) == ".png" || path.Ext(name) == ".svg" || path.Ext(name) == ".xpm") {
			dir, base := path.Split(name)
			byDir[strings.TrimSuffix(dir, "/")] = append(byDir[strings.TrimSuffix(dir, "/")], base)
		}
	}
	index.Icons = make(map[string][]iconVariant)
	type candidate struct {
		key, ext string
		dir      int
		file     *themeFile
	}
	var large []candidate
	var pixels int64
	collect := func(icon candidate, optional bool) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		variants := index.Icons[icon.key]
		if len(variants) > 0 && variants[len(variants)-1].Directory == icon.dir {
			return nil
		}
		file, ext := icon.file, icon.ext
		if !file.checked {
			file.checked = true
			switch ext {
			case ".svg":
				if !staticIconSVG(file.data) {
					return nil
				}
			case ".xpm":
				encoded, count := iconXPM(file.data)
				if encoded == nil {
					return nil
				}
				pixels += count
				if pixels > 256<<20 {
					return ErrAppearanceLimit
				}
				file.data, ext = encoded, ".png"
			case ".png":
				cfg, err := png.DecodeConfig(bytes.NewReader(file.data))
				if err != nil || cfg.Width > 2048 || cfg.Height > 2048 {
					return nil
				}
				count := int64(cfg.Width) * int64(cfg.Height)
				if pixels+count > 256<<20 {
					if optional {
						return nil
					}
					return ErrAppearanceLimit
				}
				pixels += count
				if _, err := png.Decode(bytes.NewReader(file.data)); err != nil {
					return nil
				}
			}
			file.item = strconv.Itoa(len(files)) + ext
			files[file.item] = file.data
		}
		if file.item != "" {
			index.Icons[icon.key] = append(variants, iconVariant{Directory: icon.dir, File: file.item})
		}
		return nil
	}
	candidates := 0
	for n, dir := range index.Directories {
		folder := archive.resolve(root, root+dir.name)
		names := byDir[folder]
		slices.Sort(names)
		for _, name := range names {
			if err := ctx.Err(); err != nil {
				return err
			}
			candidates++
			if candidates > 120000 {
				return ErrAppearanceLimit
			}
			ext := path.Ext(name)
			key := strings.TrimSuffix(name, ext)
			if key == "" || len(key) > 192 || !utf8.ValidString(key) || key != appearanceLabel(key) {
				continue
			}
			target := archive.resolve(root, folder+"/"+name)
			file := archive.files[target]
			if file == nil || path.Ext(target) != ext {
				continue
			}
			icon := candidate{key, ext, n, file}
			// Keep PNG, SVG and XPM siblings together in lookup order.
			if dir.size*dir.Scale > 256 {
				large = append(large, icon)
			} else if err := collect(icon, false); err != nil {
				return err
			}
		}
	}

	// Reserve the decode budget for coverage first. Even a very large PNG
	// can be the best match for a launcher in a scalable or HiDPI directory.
	extra := large[:0]
	for _, icon := range large {
		if len(index.Icons[icon.key]) > 0 {
			extra = append(extra, icon)
		} else if err := collect(icon, false); err != nil {
			return err
		}
	}
	for _, icon := range extra {
		if err := collect(icon, true); err != nil {
			return err
		}
	}
	for _, choices := range index.Icons {
		slices.SortFunc(choices, func(a, b iconVariant) int { return a.Directory - b.Directory })
	}
	pack.Count = len(index.Icons)
	if pack.Count == 0 {
		return ErrAppearanceInvalid
	}
	for _, name := range []string{"folder", "system-file-manager", "preferences-system", "utilities-terminal"} {
		if choices := index.Icons[name]; len(choices) > 0 {
			pack.Preview = choices[0].File
			for _, variant := range choices {
				dir := index.Directories[variant.Directory]
				if dir.Min <= 48 && dir.Max >= 48 {
					pack.Preview = variant.File
					break
				}
			}
			break
		}
	}
	if pack.Preview == "" {
		for _, choices := range index.Icons {
			if pack.Preview == "" || choices[0].File < pack.Preview {
				pack.Preview = choices[0].File
			}
		}
	}
	files["index"], err = json.Marshal(index)
	if len(files["index"]) > 8<<20 {
		return ErrAppearanceLimit
	}
	return err
}

var iconFragmentURL = regexp.MustCompile(`(?i)url\(\s*['"]?#[a-z0-9._:-]+['"]?\s*\)`)

func staticIconCSS(value string) bool {
	if strings.ContainsAny(value, "@\\") || strings.Contains(value, "/*") {
		return false
	}
	return !strings.Contains(strings.ToLower(iconFragmentURL.ReplaceAllString(value, "")), "url(")
}

// Artwork is displayed as an isolated image, never inserted into the page DOM.
func staticIconSVG(data []byte) bool {
	dec := xml.NewDecoder(bytes.NewReader(data))
	depth, style, nodes := 0, 0, 0
	var css strings.Builder
	for {
		token, err := dec.Token()
		if err == io.EOF {
			return depth == 0 && nodes > 0 && staticIconCSS(css.String())
		}
		if err != nil {
			return false
		}
		switch node := token.(type) {
		case xml.Directive:
			return false
		case xml.ProcInst:
			if node.Target != "xml" || nodes != 0 {
				return false
			}
		case xml.StartElement:
			tag := strings.ToLower(node.Name.Local)
			if depth == 0 && (nodes != 0 || tag != "svg" || node.Name.Space != "http://www.w3.org/2000/svg") {
				return false
			}
			depth++
			nodes++
			if depth > 96 || nodes > 16000 {
				return false
			}
			switch tag {
			case "script", "foreignobject", "iframe", "embed", "object", "audio", "video", "image", "feimage", "a", "set", "discard", "handler", "listener":
				return false
			case "style":
				style = depth
			}
			if strings.HasPrefix(tag, "animate") {
				return false
			}
			for _, attr := range node.Attr {
				key := strings.ToLower(attr.Name.Local)
				if strings.HasPrefix(key, "on") || key == "src" || key == "base" ||
					key == "href" && !strings.HasPrefix(strings.TrimSpace(attr.Value), "#") {
					return false
				}
				if (key == "style" || strings.Contains(attr.Value, "(")) && !staticIconCSS(attr.Value) {
					return false
				}
			}
		case xml.CharData:
			if style > 0 {
				css.Write(node)
			}
			if depth == 0 && len(bytes.TrimSpace(node)) > 0 {
				return false
			}
		case xml.EndElement:
			if style == depth {
				style = 0
			}
			depth--
		}
	}
}
