package tubewatch

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func testResponse(status int, location, body string) *http.Response {
	h := http.Header{}
	if location != "" {
		h.Set("Location", location)
	}
	return &http.Response{StatusCode: status, Header: h, Body: io.NopCloser(strings.NewReader(body))}
}

func TestFetchAllowlistConsentAndLimits(t *testing.T) {
	ctx := context.Background()
	var cookies []string
	f := &strictFetcher{client: func(context.Context, string) (*http.Client, error) {
		return &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }, Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			cookies = append(cookies, r.Header.Get("Cookie"))
			switch r.URL.String() {
			case "https://www.youtube.com/@consent":
				return testResponse(302, "https://consent.youtube.com/m?continue=x", ""), nil
			case "https://www.youtube.com/@away":
				return testResponse(302, "https://evil.example/", ""), nil
			case "https://www.youtube.com/hop":
				return testResponse(301, "/feeds/videos.xml?channel_id="+testChannel, ""), nil
			case "https://www.youtube.com/feeds/videos.xml?channel_id=" + testChannel:
				return testResponse(200, "", "<feed/>"), nil
			case "https://www.youtube.com/big":
				return testResponse(200, "", strings.Repeat("x", 3000)), nil
			}
			return testResponse(404, "", ""), nil
		})}, nil
	}}
	for _, raw := range []string{"http://www.youtube.com/x", "https://evil.example/x", "https://www.youtube.com:8443/x", "https://u@www.youtube.com/x", "https://consent.youtube.com/x"} {
		if _, err := f.Get(ctx, raw, 1024, nil, nil); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("%s: %v", raw, err)
		}
	}
	if len(cookies) != 0 {
		t.Fatal("a rejected URL reached the transport")
	}
	if _, err := f.Get(ctx, "https://www.youtube.com/@consent", 1024, nil, nil); !errors.Is(err, ErrConsentRequired) {
		t.Fatalf("consent redirect: %v", err)
	}
	if _, err := f.Get(ctx, "https://www.youtube.com/@away", 1024, nil, nil); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("foreign redirect: %v", err)
	}
	if res, err := f.Get(ctx, "https://www.youtube.com/hop", 1024, nil, nil); err != nil || res.Status != 200 || string(res.Body) != "<feed/>" {
		t.Fatalf("redirect hop: %+v %v", res, err)
	}
	if res, err := f.Get(ctx, "https://www.youtube.com/missing", 1024, nil, nil); err != nil || res.Status != 404 {
		t.Fatalf("404: %+v %v", res, err)
	}
	for _, c := range cookies {
		if c != "SOCS=CAI" {
			t.Fatalf("cookie = %q", c)
		}
	}
	if _, err := f.Get(ctx, "https://www.youtube.com/big", 1024, nil, nil); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("over limit: %v", err)
	}
	if res, err := f.Get(ctx, "https://www.youtube.com/big", 4096, nil, func(b []byte) bool { return len(b) >= 10 }); err != nil || len(res.Body) != 3000 {
		t.Fatalf("early stop: %v", err)
	}
	if res, err := f.Get(ctx, "https://www.youtube.com/big", 1024, nil, func([]byte) bool { return false }); err != nil || len(res.Body) != 1024 {
		t.Fatalf("limit with stop: %v", err)
	}
}
