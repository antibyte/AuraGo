package server

import (
	"aurago/internal/storymaker"
	"crypto/sha256"
	"encoding/hex"
	"io"
)

// A catalog lookup can only return checked, public delivery thumbnails.
// It never resolves a model-supplied path or reads private project files.
func (s *Server) storymakerThumbnail(cat *storymaker.Catalog, entry storymaker.Entry) (storymaker.StudioImage, bool) {
	for _, meta := range cat.DeliveryFiles() {
		if meta.Path != entry.Thumb || meta.Bytes <= 0 || meta.Bytes > 256<<10 {
			continue
		}
		file, err := s.storymakerUIFiles().Open("img/storymaker/" + meta.Path)
		if err != nil {
			break
		}
		raw, err := io.ReadAll(io.LimitReader(file, meta.Bytes+1))
		file.Close()
		sum := sha256.Sum256(raw)
		if err != nil || int64(len(raw)) != meta.Bytes || hex.EncodeToString(sum[:]) != meta.SHA256 {
			break
		}
		mime := "image/png"
		if len(raw) >= 12 && string(raw[8:12]) == "WEBP" {
			mime = "image/webp"
		}
		return storymaker.StudioImage{Label: "Catalog " + entry.ID, MIME: mime, Data: raw}, true
	}
	return storymaker.StudioImage{}, false
}
