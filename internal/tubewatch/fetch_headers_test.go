package tubewatch

import (
	"context"
	"net/http"
	"testing"
)

func TestFetchDropsCallerHeadersAcrossHosts(t *testing.T) {
	var seen []http.Header
	f := &strictFetcher{client: func(context.Context, string) (*http.Client, error) {
		return &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }, Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			seen = append(seen, r.Header.Clone())
			switch r.URL.String() {
			case "https://www.youtube.com/a":
				return testResponse(302, "https://www.youtube.com/b", ""), nil
			case "https://www.youtube.com/b":
				return testResponse(302, "https://i.ytimg.com/img", ""), nil
			}
			return testResponse(200, "", "ok"), nil
		})}, nil
	}}
	h := http.Header{"Authorization": {"Bearer secret"}, "X-Custom": {"1"}}
	if _, err := f.Get(context.Background(), "https://www.youtube.com/a", 1024, h, nil); err != nil {
		t.Fatal(err)
	}
	if len(seen) != 3 {
		t.Fatalf("hops = %d", len(seen))
	}
	for i := 0; i < 2; i++ {
		if seen[i].Get("Authorization") != "Bearer secret" || seen[i].Get("X-Custom") != "1" {
			t.Fatalf("same-host hop %d lost caller headers: %v", i, seen[i])
		}
	}
	if seen[2].Get("Authorization") != "" || seen[2].Get("X-Custom") != "" || seen[2].Get("Cookie") != "" {
		t.Fatalf("cross-host hop carried caller headers: %v", seen[2])
	}
}
