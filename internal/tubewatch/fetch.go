package tubewatch

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"aurago/internal/security"
)

type Fetcher interface {
	// Get fetches an allowlisted https URL. limit caps the body. stop, when set, sees the bytes read so far
	// after each chunk and ends the read when it returns true; reaching limit is ErrTooLarge only when stop is nil.
	Get(ctx context.Context, rawURL string, limit int64, header http.Header, stop func(read []byte) bool) (*FetchResult, error)
}

type FetchResult struct {
	Status       int
	Body         []byte
	ContentType  string
	ETag         string
	LastModified string
}

const (
	FeedLimit    int64 = 1 << 20
	PageLimit    int64 = 3 << 20
	OEmbedLimit  int64 = 64 << 10
	ImageLimit   int64 = 512 << 10
	fetchTimeout       = 15 * time.Second
	maxRedirects       = 4
	browserAgent       = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

var allowedHosts = map[string]bool{"www.youtube.com": true, "i.ytimg.com": true, "yt3.googleusercontent.com": true, "yt3.ggpht.com": true}

type strictFetcher struct {
	client func(ctx context.Context, rawURL string) (*http.Client, error)
}

// NewFetcher returns the default fetcher: allowlisted hosts, https only, a fresh DNS-pinned public client per hop.
func NewFetcher() Fetcher {
	return &strictFetcher{client: func(ctx context.Context, rawURL string) (*http.Client, error) {
		return security.NewStrictPublicHTTPClientForURLContext(ctx, rawURL, fetchTimeout)
	}}
}

func allowedURL(raw string) (*url.URL, error) {
	u, err := url.Parse(raw)
	if err != nil {
		return nil, fmt.Errorf("%w: bad url", ErrInvalidInput)
	}
	if u.Scheme != "https" || u.User != nil || u.Fragment != "" || !allowedHosts[strings.ToLower(u.Hostname())] || (u.Port() != "" && u.Port() != "443") {
		return nil, fmt.Errorf("%w: url not allowed", ErrInvalidInput)
	}
	return u, nil
}

func consentHost(host string) bool {
	host = strings.ToLower(host)
	return host == "consent.youtube.com" || host == "consent.google.com"
}

func (f *strictFetcher) Get(ctx context.Context, rawURL string, limit int64, header http.Header, stop func(read []byte) bool) (*FetchResult, error) {
	if limit <= 0 {
		limit = FeedLimit
	}
	ctx, cancel := context.WithTimeout(ctx, fetchTimeout)
	defer cancel()
	u, err := allowedURL(rawURL)
	if err != nil {
		return nil, err
	}
	origin := strings.ToLower(u.Hostname())
	for hop := 0; ; hop++ {
		// Caller headers (possibly credentials) go only to the host the caller addressed, never across redirects to another host.
		hdr := header
		if strings.ToLower(u.Hostname()) != origin {
			hdr = nil
		}
		res, next, err := f.once(ctx, u, limit, hdr, stop)
		if err != nil || next == nil {
			return res, err
		}
		if hop >= maxRedirects {
			return nil, errors.New("tubewatch fetch: too many redirects")
		}
		if consentHost(next.Hostname()) {
			return nil, ErrConsentRequired
		}
		if u, err = allowedURL(next.String()); err != nil {
			return nil, err
		}
	}
}

func (f *strictFetcher) once(ctx context.Context, u *url.URL, limit int64, header http.Header, stop func([]byte) bool) (*FetchResult, *url.URL, error) {
	client, err := f.client(ctx, u.String())
	if err != nil {
		return nil, nil, fmt.Errorf("tubewatch fetch: %w", err)
	}
	defer client.CloseIdleConnections()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, nil, err
	}
	for k, vs := range header {
		for _, v := range vs {
			req.Header.Add(k, v)
		}
	}
	if req.Header.Get("User-Agent") == "" {
		req.Header.Set("User-Agent", browserAgent)
	}
	if req.Header.Get("Accept-Language") == "" {
		req.Header.Set("Accept-Language", "en-US,en;q=0.8")
	}
	if strings.EqualFold(u.Hostname(), "www.youtube.com") && req.Header.Get("Cookie") == "" {
		req.Header.Set("Cookie", "SOCS=CAI")
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, nil, fmt.Errorf("tubewatch fetch: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 && resp.StatusCode < 400 {
		loc := resp.Header.Get("Location")
		if loc == "" {
			return nil, nil, errors.New("tubewatch fetch: redirect without location")
		}
		next, err := u.Parse(loc)
		if err != nil {
			return nil, nil, fmt.Errorf("tubewatch fetch: redirect: %w", err)
		}
		return nil, next, nil
	}
	res := &FetchResult{Status: resp.StatusCode, ContentType: resp.Header.Get("Content-Type"), ETag: resp.Header.Get("ETag"), LastModified: resp.Header.Get("Last-Modified")}
	if resp.StatusCode != http.StatusOK {
		return res, nil, nil
	}
	if res.Body, err = readLimited(resp.Body, limit, stop); err != nil {
		return nil, nil, err
	}
	return res, nil, nil
}

func readLimited(r io.Reader, limit int64, stop func([]byte) bool) ([]byte, error) {
	buf := make([]byte, 0, min(limit, 64<<10))
	chunk := make([]byte, 32<<10)
	for {
		n, err := r.Read(chunk)
		if n > 0 {
			if room := limit - int64(len(buf)); int64(n) > room {
				buf = append(buf, chunk[:room]...)
				if stop == nil {
					return nil, ErrTooLarge
				}
				stop(buf)
				return buf, nil
			}
			buf = append(buf, chunk[:n]...)
			if stop != nil && stop(buf) {
				return buf, nil
			}
		}
		if errors.Is(err, io.EOF) {
			return buf, nil
		}
		if err != nil {
			return nil, fmt.Errorf("tubewatch fetch: read: %w", err)
		}
	}
}
