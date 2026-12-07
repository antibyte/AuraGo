package diskmanagement

import (
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
)

type diskServiceTransport func(*http.Request) (*http.Response, error)

func (f diskServiceTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	return f(req)
}

func TestDiskServicePairingFailures(t *testing.T) {
	originalClient := localHTTP
	t.Cleanup(func() { localHTTP = originalClient })
	token := strings.Repeat("aB", 32)
	for _, tc := range []struct {
		name   string
		token  string
		status int
		want   error
	}{
		{name: "short key", token: "1234", want: PairingRejected},
		{name: "non-hex key", token: strings.Repeat("g", 64), want: PairingRejected},
		{name: "rejected key", token: token, status: http.StatusForbidden, want: PairingRejected},
		{name: "service failure", token: token, status: http.StatusServiceUnavailable, want: Unavailable},
		{name: "paired", token: token, status: http.StatusOK},
	} {
		t.Run(tc.name, func(t *testing.T) {
			localHTTP = &http.Client{Transport: diskServiceTransport(func(req *http.Request) (*http.Response, error) {
				if tc.status == 0 {
					t.Fatal("transport used for invalid key")
				}
				if req.Header.Get("Authorization") != "Bearer "+token {
					t.Fatal("pairing key changed before transport")
				}
				return &http.Response{StatusCode: tc.status, Body: io.NopCloser(strings.NewReader(`{}`))}, nil
			})}
			if _, err := Call(t.Context(), tc.token, Request{Action: "snapshot"}); !errors.Is(err, tc.want) {
				t.Errorf("Call() error = %v, want %v", err, tc.want)
			}
		})
	}
}
