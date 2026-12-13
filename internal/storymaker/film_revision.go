package storymaker

import (
	"context"
	"encoding/json"
)

// FilmRevision identifies the authored story and every active code bundle.
// The story etag alone does not change on edits to a scene's JavaScript.
func FilmRevision(tag string, bundles map[string][]byte) string {
	hashes := map[string]string{}
	for id, b := range bundles {
		hashes[id] = ETag(b)
	}
	// json.Marshal sorts string keys. Only strings are encoded here.
	raw, _ := json.Marshal(hashes)
	return ETag(append([]byte(tag+"\x00"), raw...))
}

func (p *ProjectStore) CurrentFilmRevision(ctx context.Context, id string) (string, error) {
	raw, tag, err := p.LoadStory(ctx, id)
	if err != nil {
		return "", err
	}
	story, _, err := DecodeStory(raw, p.lim)
	if err != nil {
		return "", err
	}
	bundles := map[string][]byte{}
	for _, sc := range story.Scenes {
		if sc.Kind != "code" {
			continue
		}
		b, err := p.LoadCodeBundle(ctx, id, sc.ID)
		if err != nil {
			return "", err
		}
		bundles[sc.ID] = b
	}
	return FilmRevision(tag, bundles), nil
}
