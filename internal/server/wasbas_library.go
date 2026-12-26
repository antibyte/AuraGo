package server

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"sync"

	"aurago/internal/gamemaker"
)

// Only the signed Game Maker catalog is in scope. Never resolve a supplied
// path against a workspace or pass it to AssetPackFile.
type wasbasLibrary struct {
	server *Server
	mu     sync.Mutex
	index  *wasbasAssetIndex
}

type wasbasAssetIndex struct {
	items, variants []*wasbasAsset
	byPath          map[string]*wasbasAsset
}

type wasbasAsset struct {
	Name                                 string        `json:"name"`
	Pack                                 string        `json:"pack"`
	Kind                                 string        `json:"kind"`
	Path                                 string        `json:"path"`
	Loader                               string        `json:"loader"`
	Frames                               int           `json:"frames,omitempty"`
	FPS                                  float64       `json:"fps,omitempty"`
	Width                                int           `json:"width,omitempty"`
	Height                               int           `json:"height,omitempty"`
	Columns                              int           `json:"columns,omitempty"`
	Loop                                 bool          `json:"loop,omitempty"`
	PingPong                             bool          `json:"ping_pong,omitempty"`
	Origin                               *wasbasOrigin `json:"origin,omitempty"`
	Clips                                []wasbasClip  `json:"clips,omitempty"`
	animationLibrary                     string
	packID, file, preview, terms, notice string
	license                              []byte
	rects                                []wasbasFrame
}

type wasbasOrigin struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

// Model clips use names because glTF track order can differ from the catalog.
// Full sprite sheets use absolute, row-major frame IDs including deliberate holds.
type wasbasClip struct {
	Name     string        `json:"name"`
	Frames   []int         `json:"frames,omitempty"`
	FPS      float64       `json:"fps,omitempty"`
	Loop     bool          `json:"loop"`
	PingPong bool          `json:"ping_pong,omitempty"`
	Origin   *wasbasOrigin `json:"origin,omitempty"`
}

type wasbasFrame struct {
	Index, ID, X, Y, W, H, Width, Height int
	Atlas                                string
}

type wasbasAssetQuery struct {
	Kind  string `json:"kind"`
	Query string `json:"query"`
}

func (q wasbasAssetQuery) valid() bool {
	return len(q.Query) <= 200 && (q.Kind == "2d" || q.Kind == "sheet" || q.Kind == "3d" || q.Kind == "sound")
}

func wasbasLibraryEnabled(s *Server) bool {
	cfg := s.ConfigSnapshot()
	return cfg != nil && cfg.GameMaker.Enabled && s.GameMaker != nil
}

// Cache only the version-bound metadata. Consult the live service policy
// even on cache hits, and re-check it for every file read.
func (l *wasbasLibrary) catalog() (*wasbasAssetIndex, error) {
	if !wasbasLibraryEnabled(l.server) {
		return nil, gamemaker.ErrDisabled
	}
	gm := l.server.GameMaker
	packs, err := gm.ListAssetPacks()
	if err != nil {
		return nil, err
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.index != nil {
		return l.index, nil
	}
	idx := &wasbasAssetIndex{byPath: make(map[string]*wasbasAsset)}
	for _, meta := range packs {
		// Effects depend on JavaScript recipes in Studio.
		if meta.Kind == "effect" {
			continue
		}
		pack, err := gm.DescribeAssetPack(meta.ID)
		if err != nil {
			return nil, err
		}
		if err = idx.addPack(pack); err != nil {
			return nil, fmt.Errorf("read Game Maker pack %s: %w", meta.ID, err)
		}
	}
	// Keep primary results ahead of directional poses and action clips.
	idx.items = append(idx.items, idx.variants...)
	idx.variants = nil
	l.index = idx
	return idx, nil
}

var wasbasSlug = regexp.MustCompile(`[^a-z0-9_-]+`)

func (idx *wasbasAssetIndex) addPack(pack gamemaker.AssetPack) error {
	type entry struct {
		ID, Name, Category, Description, View, Action, Preview string
		Tags                                                   []string
		Frames                                                 []int
		LODs, Files                                            []struct{ File string }
		Animations                                             []struct {
			ID   string
			Loop bool
		}
		AnimationLibrary struct{ File string } `json:"animation_library"`
		Origin           json.RawMessage
		pivot            *wasbasOrigin
		variant          bool
		clip             *wasbasClip
	}
	var assets []entry
	var frames []wasbasFrame
	var provenance struct {
		Text string `json:"license_text"`
	}
	if err := json.Unmarshal(pack.Assets, &assets); err != nil {
		return err
	}
	// Legacy grid sheets omit kind. Some actions share the ID of their
	// parent but use a different sequence than the storage cells.
	grid := pack.Image != "" && pack.Columns > 0 && pack.Rows > 0
	var sequences []wasbasClip
	if grid || pack.Kind == "sprite2d" {
		for i := range assets {
			if len(assets[i].Origin) > 0 {
				if err := json.Unmarshal(assets[i].Origin, &assets[i].pivot); err != nil {
					return err
				}
			}
		}
	}
	if (grid || pack.Kind == "sprite2d") && len(pack.Animations) > 0 {
		var clips []struct {
			ID, Action, Direction string
			AssetID               string `json:"asset_id"`
			Frames                []int
			FPS                   float64 `json:"frame_rate"`
			Repeat                int
			Yoyo                  bool
		}
		if err := json.Unmarshal(pack.Animations, &clips); err != nil {
			return err
		}
		parents := make(map[string]int, len(assets))
		for i, a := range assets {
			parents[a.ID] = i
		}
		for _, clip := range clips {
			i, ok := parents[clip.AssetID]
			if !ok || len(clip.Frames) == 0 {
				continue
			}
			a := assets[i]
			info := wasbasClip{Name: clip.ID, Frames: clip.Frames, FPS: clip.FPS, Loop: clip.Repeat < 0, PingPong: clip.Yoyo, Origin: a.pivot}
			if grid {
				sequences = append(sequences, info)
			}
			if clip.ID == clip.AssetID {
				// Never reuse a path for bytes already imported as a raw strip.
				if !slices.Equal(a.Frames, clip.Frames) {
					assets[i].ID += "-clip"
				}
				assets[i].Frames, assets[i].clip = clip.Frames, &info
				continue
			}
			a.Name += " · " + strings.TrimSpace(clip.Action+" "+clip.Direction)
			a.ID, a.Frames, a.clip, a.variant = clip.ID, clip.Frames, &info, true
			a.Preview = "" // The pack thumbnail shows the default pose.
			assets = append(assets, a)
		}
	}
	if len(pack.Frames) > 0 {
		if err := json.Unmarshal(pack.Frames, &frames); err != nil {
			return err
		}
	}
	if len(pack.Provenance) > 0 {
		if err := json.Unmarshal(pack.Provenance, &provenance); err != nil {
			return err
		}
	}
	license := []byte(provenance.Text)
	frameByID := make(map[int]wasbasFrame, len(frames))
	for _, f := range frames {
		if f.Atlas != "" {
			f.Index, f.W, f.H = f.ID, f.Width, f.Height
		}
		frameByID[f.Index] = f
	}
	// The pack key also names its shared license file across repeated imports.
	key := fmt.Sprintf("%x", sha256.Sum256([]byte(pack.ID+"\n"+pack.Version)))[:12]
	if grid && pack.FrameWidth > 0 && pack.FrameHeight > 0 && pack.Columns*pack.FrameWidth <= 2048 && pack.Rows*pack.FrameHeight <= 2048 {
		sheet := &wasbasAsset{
			Name: pack.Name, Pack: pack.Name, Kind: "sheet", Loader: "LoadImage", packID: pack.ID, file: pack.Image,
			Path: "assets/gm-" + key + "-spritesheet.png", notice: "assets/gm-" + key + "-license.txt", license: license,
			Width: pack.FrameWidth, Height: pack.FrameHeight, Columns: pack.Columns, Frames: pack.Columns * pack.Rows, Clips: sequences,
			terms: strings.ToLower(pack.ID + " " + pack.Name + " spritesheet " + strings.Join(pack.Tags, " ")),
		}
		for _, clip := range sequences {
			sheet.terms += " " + strings.ToLower(clip.Name)
		}
		idx.items = append(idx.items, sheet)
		idx.byPath[sheet.Path] = sheet
	}
	for _, a := range assets {
		item := &wasbasAsset{
			Name: a.Name, Pack: pack.Name, packID: pack.ID, preview: a.Preview,
			license: license, notice: "assets/gm-" + key + "-license.txt",
		}
		ext := ".png"
		var actions []string
		switch pack.Kind {
		case "model3d":
			if len(a.LODs) == 0 || !strings.HasSuffix(a.LODs[0].File, ".glb") {
				continue
			}
			item.Kind, item.Loader, item.file, ext = "3d", "LoadMesh", a.LODs[0].File, ".glb"
			for _, anim := range a.Animations {
				item.Clips = append(item.Clips, wasbasClip{Name: anim.ID, Loop: anim.Loop})
				actions = append(actions, anim.ID)
			}
			if library := a.AnimationLibrary.File; library != "" {
				item.animationLibrary = library
				a.ID += "-animated"
			}
		case "audio":
			if len(a.Files) == 0 || !strings.HasSuffix(a.Files[0].File, ".wav") {
				continue
			}
			item.Kind, item.Loader, item.file, ext = "sound", "LoadSound", a.Files[0].File, ".wav"
		default:
			item.Kind, item.Loader, item.file = "2d", "LoadImage", pack.Image
			item.Origin = a.pivot
			if a.clip != nil {
				item.FPS, item.Loop, item.PingPong = a.clip.FPS, a.clip.Loop, a.clip.PingPong
			}
			for i, id := range a.Frames {
				f, ok := frameByID[id]
				if !ok || f.W < 1 || f.H < 1 || f.W > 2048 || f.H > 2048 {
					return gamemaker.ErrNotFound
				}
				if i == 0 {
					item.Width, item.Height = f.W, f.H
					if f.Atlas != "" {
						item.file = f.Atlas
					}
				}
				if f.W != item.Width || f.H != item.Height || (i+1)*f.W > 2048 {
					// Never silently return a partial animation.
					item.rects = nil
					break
				}
				item.rects = append(item.rects, f)
			}
			item.Frames = len(item.rects)
			if item.Frames == 0 || item.file == "" {
				continue
			}
		}
		slug := wasbasSlug.ReplaceAllString(strings.ToLower(a.ID), "-")
		if len(slug) > 42 {
			slug = fmt.Sprintf("%.31s-%x", slug, sha256.Sum256([]byte(slug)))[:42]
		}
		item.Path = "assets/gm-" + key + "-" + slug + ext
		if slug == "" || idx.byPath[item.Path] != nil {
			return fmt.Errorf("invalid or duplicate catalog ID")
		}
		item.terms = strings.ToLower(strings.Join([]string{pack.ID, pack.Name, a.Name, a.ID, a.Description, a.View, a.Action, a.Category, strings.Join(a.Tags, " "), strings.Join(actions, " ")}, " "))
		if a.variant {
			idx.variants = append(idx.variants, item)
		} else {
			idx.items = append(idx.items, item)
		}
		idx.byPath[item.Path] = item
	}
	return nil
}

func (idx *wasbasAssetIndex) find(q wasbasAssetQuery, offset, limit int) ([]*wasbasAsset, int) {
	words := strings.Fields(strings.ToLower(q.Query))
	matches := make([]*wasbasAsset, 0, limit)
	total := 0
	for _, item := range idx.items {
		if item.Kind != q.Kind {
			continue
		}
		if slices.ContainsFunc(words, func(word string) bool { return !strings.Contains(item.terms, word) }) {
			continue
		}
		if total >= offset && len(matches) < limit {
			matches = append(matches, item)
		}
		total++
	}
	return matches, total
}

func (l *wasbasLibrary) search(w http.ResponseWriter, r *http.Request) {
	if !wasbasHostAllowed(l.server, w, r) {
		return
	}
	var req struct {
		wasbasAssetQuery
		Offset int `json:"offset"`
	}
	if !decodeWasBasJSON(w, r, &req, 2048) {
		return
	}
	if !req.valid() || req.Offset < 0 {
		writeWasBasError(w, 400, "invalid_input", "")
		return
	}
	idx, err := l.catalog()
	if err != nil {
		writeWasBasError(w, 503, "library_unavailable", "")
		return
	}
	items, total := idx.find(req.wasbasAssetQuery, req.Offset, 12)
	writeWasBasJSON(w, 200, map[string]any{"items": items, "total": total})
}

func (l *wasbasLibrary) lookup(w http.ResponseWriter, path string) *wasbasAsset {
	idx, err := l.catalog()
	if err != nil {
		writeWasBasError(w, 503, "library_unavailable", "")
		return nil
	}
	item := idx.byPath[path]
	if item == nil {
		writeWasBasError(w, 404, "not_found", "")
	}
	return item
}

func (l *wasbasLibrary) file(w http.ResponseWriter, r *http.Request) {
	if !wasbasHostAllowed(l.server, w, r) {
		return
	}
	var req struct {
		Path string `json:"path"`
	}
	if !decodeWasBasJSON(w, r, &req, 1024) {
		return
	}
	item := l.lookup(w, req.Path)
	if item == nil {
		return
	}
	files, err := l.files([]*wasbasAsset{item})
	if err != nil {
		writeWasBasError(w, 422, "asset_failed", "")
		return
	}
	writeWasBasJSON(w, 200, map[string]any{"assets": files})
}

func (l *wasbasLibrary) preview(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(405)
		return
	}
	if !requireDesktopOperation(l.server, w, r, desktopScopeWrite, desktopRead) {
		return
	}
	item := l.lookup(w, r.URL.Query().Get("path"))
	if item == nil {
		return
	}
	strip := item.Kind == "2d" && item.Frames > 1 && r.URL.Query().Get("strip") == "1"
	data, mime, err := item.read(l.server.GameMaker, !strip)
	if err != nil {
		writeWasBasError(w, 404, "not_found", "")
		return
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, no-cache")
	_, _ = w.Write(data)
}
