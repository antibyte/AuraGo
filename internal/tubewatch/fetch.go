package tubewatch

import (
	"context"
	"net/http"
)

type Fetcher interface {
	Get(ctx context.Context, rawURL string, limit int64, header http.Header, stop func(read []byte) bool) (*FetchResult, error)
}

type FetchResult struct {
	Status       int
	Body         []byte
	ContentType  string
	ETag         string
	LastModified string
}
