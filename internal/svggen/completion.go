package svggen

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

func complete(ctx context.Context, client *http.Client, endpoint, key string, png []byte, outputTokens int, preview func(string)) (string, error) {
	var props struct {
		Marker string `json:"media_marker"`
	}
	res, err := llamaRequest(ctx, client, http.MethodGet, endpoint+"/props", key, nil)
	if err != nil {
		return "", err
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, (1<<20)+1))
	res.Body.Close()
	if err != nil || len(data) > 1<<20 || json.Unmarshal(data, &props) != nil ||
		!strings.HasPrefix(props.Marker, "<__media") || !strings.HasSuffix(props.Marker, "__>") || len(props.Marker) > 128 {
		return "", ErrRuntime
	}
	body, err := encodeCompletionRequest(props.Marker, png, outputTokens)
	if err != nil {
		return "", ErrRuntime
	}
	res, err = llamaRequest(ctx, client, http.MethodPost, endpoint+"/completion", key, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	if !strings.HasPrefix(res.Header.Get("Content-Type"), "text/event-stream") {
		return "", ErrRuntime
	}
	return readCompletion(res.Body, preview)
}

// encodeCompletionRequest writes the completion payload straight into one buffer. The
// picture is Base64-encoded in place instead of through an intermediate string and a
// second JSON copy.
func encodeCompletionRequest(marker string, png []byte, outputTokens int) ([]byte, error) {
	prompt, err := json.Marshal(marker + " SVG:")
	if err != nil {
		return nil, err
	}
	var buf bytes.Buffer
	buf.Grow(base64.StdEncoding.EncodedLen(len(png)) + len(prompt) + 256)
	buf.WriteString(`{"cache_prompt":false,"n_predict":`)
	buf.WriteString(strconv.Itoa(outputTokens))
	buf.WriteString(`,"prompt":{"multimodal_data":["`)
	encoder := base64.NewEncoder(base64.StdEncoding, &buf)
	if _, err := encoder.Write(png); err != nil {
		return nil, err
	}
	if err := encoder.Close(); err != nil {
		return nil, err
	}
	buf.WriteString(`"],"prompt_string":`)
	buf.Write(prompt)
	buf.WriteString(`},"stop":["</svg>"],"stream":true,"temperature":0}`)
	return buf.Bytes(), nil
}

func llamaRequest(ctx context.Context, client *http.Client, method, url, key string, body io.Reader) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, method, url, body)
	if err != nil {
		return nil, ErrRuntime
	}
	req.Header.Set("Authorization", "Bearer "+key)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := client.Do(req)
	if err != nil {
		return nil, ErrRuntime
	}
	if res.StatusCode != http.StatusOK {
		res.Body.Close()
		return nil, fmt.Errorf("%w: HTTP %d", ErrRuntime, res.StatusCode)
	}
	return res, nil
}

type completionChunk struct {
	Content  string          `json:"content"`
	Stop     bool            `json:"stop"`
	StopType string          `json:"stop_type"`
	StopWord string          `json:"stopping_word"`
	Error    json.RawMessage `json:"error"`
}

func readCompletion(body io.Reader, preview func(string)) (string, error) {
	scanner := bufio.NewScanner(io.LimitReader(body, 32<<20))
	scanner.Buffer(make([]byte, 4096), maxSVGBytes)
	var content strings.Builder
	content.Grow(16 << 10)
	var chunk completionChunk
	for scanner.Scan() {
		data, ok := bytes.CutPrefix(scanner.Bytes(), []byte("data:"))
		if !ok {
			continue
		}
		chunk = completionChunk{}
		if json.Unmarshal(data, &chunk) != nil || len(chunk.Error) != 0 {
			return "", ErrRuntime
		}
		if content.Len()+len(chunk.Content) > maxSVGBytes {
			return "", ErrOutputLimit
		}
		content.WriteString(chunk.Content)
		if chunk.StopType == "limit" {
			if preview != nil {
				preview(content.String())
			}
			return "", ErrOutputLimit
		}
		if chunk.Stop {
			// The native completion endpoint removes the matched stop word.
			if chunk.StopType == "word" && chunk.StopWord == "</svg>" {
				content.WriteString(chunk.StopWord)
			}
			return content.String(), nil
		}
		if preview != nil && chunk.Content != "" {
			preview(content.String())
		}
	}
	return "", ErrRuntime
}

// Avoid re-parsing a long, unfinished path for every token. Only a new
// closing angle bracket can complete another drawable element.
func previewUpdates(area image.Rectangle, send func(string)) func(string) {
	if send == nil {
		return nil
	}
	var next time.Time
	var last string
	var scanned int
	return func(raw string) {
		if len(raw) > maxPreviewBytes || len(raw) <= scanned || time.Now().Before(next) {
			return
		}
		end := strings.LastIndexByte(raw[scanned:], '>')
		offset := scanned
		scanned = len(raw)
		if end < 0 {
			return
		}
		svg, err := sanitizeSVG(raw[:offset+end+1], area, true)
		// An SVG header has no geometry. It must not delay the first shape.
		// Bound repeated validation of large or malformed prefixes as well.
		if err == nil || scanned > 4096 {
			next = time.Now().Add(400 * time.Millisecond)
		}
		if err == nil && svg != last {
			last = svg
			send(svg)
		}
	}
}
