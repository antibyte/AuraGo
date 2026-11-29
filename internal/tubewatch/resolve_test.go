package tubewatch

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"sync"
	"testing"
)

type fakePage struct {
	status int
	body   string
	ctype  string
	err    error
}

type fakeFetcher struct {
	mu    sync.Mutex
	pages map[string]fakePage
	calls []string
}

func newFakeFetcher() *fakeFetcher { return &fakeFetcher{pages: map[string]fakePage{}} }

func (f *fakeFetcher) set(u string, p fakePage) { f.mu.Lock(); f.pages[u] = p; f.mu.Unlock() }

func (f *fakeFetcher) count(u string) (n int) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, c := range f.calls {
		if c == u {
			n++
		}
	}
	return n
}

func (f *fakeFetcher) Get(_ context.Context, rawURL string, limit int64, _ http.Header, stop func([]byte) bool) (*FetchResult, error) {
	f.mu.Lock()
	p, ok := f.pages[rawURL]
	f.calls = append(f.calls, rawURL)
	f.mu.Unlock()
	if !ok {
		return &FetchResult{Status: http.StatusNotFound}, nil
	}
	if p.err != nil {
		return nil, p.err
	}
	body := []byte(p.body)
	if int64(len(body)) > limit {
		if stop == nil {
			return nil, ErrTooLarge
		}
		body = body[:limit]
	}
	for n := 4096; stop != nil && n < len(body); n += 4096 {
		if stop(body[:n]) {
			body = body[:n]
			break
		}
	}
	if p.status == 0 {
		p.status = http.StatusOK
	}
	return &FetchResult{Status: p.status, Body: body, ContentType: p.ctype}, nil
}

func TestResolveParseInputForms(t *testing.T) {
	for _, c := range []struct {
		in    string
		kind  inputKind
		value string
	}{
		{"@example", inputHandle, "@example"},
		{"https://www.youtube.com/@example/videos", inputHandle, "@example"},
		{"youtube.com/channel/" + testChannel, inputChannelID, testChannel},
		{testChannel, inputChannelID, testChannel},
		{"https://m.youtube.com/c/ExampleShow", inputCustom, "ExampleShow"},
		{"https://www.youtube.com/user/example", inputUser, "example"},
		{"https://www.youtube.com/watch?v=" + vid(1) + "&t=10", inputVideo, vid(1)},
		{"https://youtu.be/" + vid(2), inputVideo, vid(2)},
		{"https://www.youtube.com/shorts/" + vid(3), inputVideo, vid(3)},
	} {
		if got, err := parseInput(c.in); err != nil || got.Kind != c.kind || got.Value != c.value {
			t.Fatalf("%q = %+v, %v", c.in, got, err)
		}
	}
	for _, bad := range []string{"", "hello world", "@x", "https://evil.example/@example", "https://www.youtube.com/channel/UCshort", "ftp://youtube.com/@example", "https://www.youtube.com/playlist?list=PL1"} {
		if _, err := parseInput(bad); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("%q: %v", bad, err)
		}
	}
}

func TestResolveCanonicalScanConsentAndOEmbed(t *testing.T) {
	ctx := context.Background()
	f := newFakeFetcher()
	page := strings.Repeat("<!-- filler -->", 2000) + `<link rel="canonical" href="https://www.youtube.com/channel/` + testChannel +
		`"><meta property="og:title" content="Example &amp; Co"><meta property="og:image" content="https://yt3.googleusercontent.com/abc=s900-c-k-c0x00ffffff-no-rj">` +
		strings.Repeat("<!-- tail -->", 20000)
	f.set("https://www.youtube.com/@example", fakePage{body: page})
	f.set(channelFeedURL(testChannel), fakePage{body: feedXML(testChannel, "Example Feed")})
	f.set("https://www.youtube.com/@consent", fakePage{body: `<html><form action="https://consent.youtube.com/save"></form></html>`})
	f.set("https://www.youtube.com/@redirected", fakePage{err: ErrConsentRequired})
	f.set(oembedURL(vid(1)), fakePage{body: `{"author_url":"https://www.youtube.com/@example","author_name":"Example"}`})
	rv := &resolver{fetch: f}
	r, err := rv.resolve(ctx, "@example")
	if err != nil || r.ID != testChannel || r.Title != "Example & Co" || r.Handle != "@example" || r.AvatarURL != "https://yt3.googleusercontent.com/abc=s176-c-k-c0x00ffffff-no-rj" {
		t.Fatalf("handle = %+v, %v", r, err)
	}
	if r, err := rv.resolve(ctx, "https://youtu.be/"+vid(1)); err != nil || r.ID != testChannel {
		t.Fatalf("oEmbed = %+v, %v", r, err)
	}
	for _, in := range []string{"@consent", "@redirected"} {
		if _, err := rv.resolve(ctx, in); !errors.Is(err, ErrConsentRequired) {
			t.Fatalf("%s: %v", in, err)
		}
	}
	rv.fallback = func(context.Context, string) (string, error) { return testChannel, nil }
	if r, err := rv.resolve(ctx, "https://www.youtube.com/watch?v="+vid(2)); err != nil || r.ID != testChannel || r.Title != "Example Feed" {
		t.Fatalf("fallback = %+v, %v", r, err)
	}
	if _, err := rv.resolve(ctx, testChannel2); !errors.Is(err, ErrResolveFailed) {
		t.Fatalf("missing feed: %v", err)
	}
}
