package server

import (
	"bytes"
	"image"
	"image/draw"
	"image/png"
	"strings"

	"aurago/internal/gamemaker"
)

// Extract exactly the requested sprite. Preserve animation order in a
// horizontal strip so SetFrames can address it without the Studio runtime.
func (a *wasbasAsset) read(gm *gamemaker.Service, preview bool) ([]byte, string, error) {
	if preview && a.preview != "" {
		mime := "image/png"
		if strings.HasSuffix(a.preview, ".webp") {
			mime = "image/webp"
		}
		data, err := gm.AssetPackFile(a.packID, a.preview)
		return data, mime, err
	}
	if a.Kind == "2d" {
		return a.sprite(gm, preview)
	}
	data, err := gm.AssetPackFile(a.packID, a.file)
	if err != nil {
		return nil, "", err
	}
	switch a.Kind {
	case "sheet":
		conf, err := png.DecodeConfig(bytes.NewReader(data))
		if err != nil || conf.Width != a.Width*a.Columns || conf.Height != a.Height*(a.Frames/a.Columns) {
			return nil, "", gamemaker.ErrNotFound
		}
		return data, "image/png", nil
	case "3d":
		if preview || !bytes.HasPrefix(data, []byte("glTF")) {
			return nil, "", gamemaker.ErrNotFound
		}
		if a.animationLibrary != "" {
			clips, err := gm.AssetPackFile(a.packID, a.animationLibrary)
			if err != nil {
				return nil, "", err
			}
			data, err = wasbasAnimatedGLB(data, clips, a.Clips)
			if err != nil {
				return nil, "", err
			}
		}
		return data, "model/gltf-binary", nil
	case "sound":
		if len(data) < 12 || string(data[:4]) != "RIFF" || string(data[8:12]) != "WAVE" {
			return nil, "", gamemaker.ErrNotFound
		}
		return data, "audio/wav", nil
	}
	return nil, "", gamemaker.ErrNotFound
}

func (a *wasbasAsset) sprite(gm *gamemaker.Service, preview bool) ([]byte, string, error) {
	frames := a.rects
	if preview {
		// Effects often start at a single pixel. Show a representative pose.
		mid := len(frames) / 2
		frames = frames[mid : mid+1]
	}
	// Group draws by source sheet while preserving destination order and
	// repeated frames. Only one decoded atlas needs to be live at a time.
	pages := make(map[string][]int)
	for i, f := range frames {
		file := f.Atlas
		if file == "" {
			file = a.file
		}
		pages[file] = append(pages[file], i)
	}
	strip := image.NewNRGBA(image.Rect(0, 0, a.Width*len(frames), a.Height))
	for file, indices := range pages {
		data, err := gm.AssetPackFile(a.packID, file)
		if err != nil {
			return nil, "", err
		}
		config, err := png.DecodeConfig(bytes.NewReader(data))
		if err != nil || config.Width > 4096 || config.Height > 4096 {
			return nil, "", gamemaker.ErrNotFound
		}
		img, err := png.Decode(bytes.NewReader(data))
		if err != nil {
			return nil, "", err
		}
		for _, i := range indices {
			f := frames[i]
			src := image.Rect(f.X, f.Y, f.X+f.W, f.Y+f.H)
			if !src.In(img.Bounds()) {
				return nil, "", gamemaker.ErrNotFound
			}
			draw.Draw(strip, image.Rect(i*f.W, 0, (i+1)*f.W, f.H), img, src.Min, draw.Src)
		}
	}
	var out bytes.Buffer
	if err := png.Encode(&out, strip); err != nil {
		return nil, "", err
	}
	return out.Bytes(), "image/png", nil
}

func (l *wasbasLibrary) files(items []*wasbasAsset) (map[string][]byte, error) {
	files := make(map[string][]byte)
	total := 0
	for _, item := range items {
		if files[item.Path] != nil {
			continue
		}
		if !wasbasLibraryEnabled(l.server) {
			return nil, gamemaker.ErrDisabled
		}
		data, _, err := item.read(l.server.GameMaker, false)
		if err != nil {
			return nil, err
		}
		if len(files[item.notice]) == 0 {
			license := item.license
			if len(license) == 0 {
				license, err = l.server.GameMaker.AssetPackFile(item.packID, "LICENSE.txt")
				if err != nil {
					return nil, err
				}
			}
			if len(license) == 0 || len(license) > wasbasMaxAssetBytes {
				return nil, gamemaker.ErrNotFound
			}
			files[item.notice] = license
			total += len(license)
		}
		total += len(data)
		if len(data) == 0 || len(data) > wasbasMaxAssetBytes || total > 64<<20 {
			return nil, gamemaker.ErrNotFound
		}
		files[item.Path] = data
	}
	return files, nil
}
