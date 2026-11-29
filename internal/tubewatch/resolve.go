package tubewatch

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"net/http"
	"net/url"
	"regexp"
	"strings"
)

type inputKind int

const (
	inputChannelID inputKind = iota + 1
	inputHandle
	inputCustom
	inputUser
	inputVideo
)

type parsedInput struct {
	Kind  inputKind
	Value string
}

type resolved struct {
	ID, Title, Handle, AvatarURL string
}

type resolver struct {
	fetch    Fetcher
	fallback func(ctx context.Context, url string) (string, error)
}

var (
	handleRe     = regexp.MustCompile(`^@[\p{L}\p{N}._-]{3,30}$`)
	nameRe       = regexp.MustCompile(`^[\p{L}\p{N}._-]{1,100}$`)
	canonicalRe  = regexp.MustCompile(`<link rel="canonical" href="https://www\.youtube\.com/channel/(UC[A-Za-z0-9_-]{22})"`)
	ogTitleRe    = regexp.MustCompile(`<meta property="og:title" content="([^"]*)"`)
	ogImageRe    = regexp.MustCompile(`<meta property="og:image" content="([^"]*)"`)
	avatarSizeRe = regexp.MustCompile(`=s\d+(-|$)`)
	pageIDRes    = []*regexp.Regexp{
		regexp.MustCompile(`<meta itemprop="(?:channelId|identifier)" content="(UC[A-Za-z0-9_-]{22})"`),
		regexp.MustCompile(`"externalId":"(UC[A-Za-z0-9_-]{22})"`),
		regexp.MustCompile(`"channelId":"(UC[A-Za-z0-9_-]{22})"`),
	}
)

func parseInput(raw string) (parsedInput, error) {
	in := strings.TrimSpace(raw)
	bad := fmt.Errorf("%w: unsupported channel input", ErrInvalidInput)
	switch {
	case in == "" || len(in) > 500:
		return parsedInput{}, bad
	case ValidChannelID(in):
		return parsedInput{inputChannelID, in}, nil
	case strings.HasPrefix(in, "@"):
		if handleRe.MatchString(in) {
			return parsedInput{inputHandle, in}, nil
		}
		return parsedInput{}, bad
	}
	if lower := strings.ToLower(in); !strings.Contains(lower, "://") && (strings.Contains(lower, "youtube.com") || strings.Contains(lower, "youtu.be")) {
		in = "https://" + in
	}
	u, err := url.Parse(in)
	if err != nil || u.User != nil || (u.Scheme != "https" && u.Scheme != "http") {
		return parsedInput{}, bad
	}
	host := strings.ToLower(u.Hostname())
	for _, p := range []string{"www.", "m.", "music."} {
		host = strings.TrimPrefix(host, p)
	}
	segs := strings.FieldsFunc(u.Path, func(r rune) bool { return r == '/' })
	second := ""
	if len(segs) > 1 {
		second = segs[1]
	}
	switch {
	case host == "youtu.be" && len(segs) > 0 && ValidVideoID(segs[0]):
		return parsedInput{inputVideo, segs[0]}, nil
	case host != "youtube.com" || len(segs) == 0:
		return parsedInput{}, bad
	case segs[0] == "watch" && ValidVideoID(u.Query().Get("v")):
		return parsedInput{inputVideo, u.Query().Get("v")}, nil
	case (segs[0] == "shorts" || segs[0] == "live" || segs[0] == "embed") && ValidVideoID(second):
		return parsedInput{inputVideo, second}, nil
	case segs[0] == "channel" && ValidChannelID(second):
		return parsedInput{inputChannelID, second}, nil
	case segs[0] == "c" && nameRe.MatchString(second):
		return parsedInput{inputCustom, second}, nil
	case segs[0] == "user" && nameRe.MatchString(second):
		return parsedInput{inputUser, second}, nil
	case handleRe.MatchString(segs[0]):
		return parsedInput{inputHandle, segs[0]}, nil
	}
	return parsedInput{}, bad
}

func channelPageURL(in parsedInput) string {
	switch in.Kind {
	case inputHandle:
		return "https://www.youtube.com/" + url.PathEscape(in.Value)
	case inputCustom:
		return "https://www.youtube.com/c/" + url.PathEscape(in.Value)
	case inputUser:
		return "https://www.youtube.com/user/" + url.PathEscape(in.Value)
	}
	return ChannelURL(in.Value)
}

func oembedURL(videoID string) string {
	return "https://www.youtube.com/oembed?format=json&url=" + url.QueryEscape(VideoURL(videoID))
}

func statusErr(status int) error {
	switch status {
	case http.StatusOK:
		return nil
	case http.StatusTooManyRequests:
		return ErrRateLimited
	}
	return fmt.Errorf("%w: http %d", ErrResolveFailed, status)
}

type pageScanner struct{ from, canonicalAt int }

func (p *pageScanner) stop(read []byte) bool {
	if p.canonicalAt < 0 {
		start := max(0, p.from-256)
		loc := canonicalRe.FindIndex(read[start:])
		p.from = len(read)
		if loc == nil {
			return false
		}
		p.canonicalAt = start + loc[0]
	}
	tail := read[p.canonicalAt:]
	return (ogTitleRe.Match(tail) && ogImageRe.Match(tail)) || len(tail) > 64<<10
}

func parseChannelPage(body []byte) resolved {
	var r resolved
	for _, re := range append([]*regexp.Regexp{canonicalRe}, pageIDRes...) {
		if m := re.FindSubmatch(body); m != nil {
			r.ID = string(m[1])
			break
		}
	}
	if m := ogTitleRe.FindSubmatch(body); m != nil {
		r.Title = cleanText(html.UnescapeString(string(m[1])), 200)
	}
	if m := ogImageRe.FindSubmatch(body); m != nil {
		r.AvatarURL = avatarURLFrom(html.UnescapeString(string(m[1])))
	}
	return r
}

func avatarURLFrom(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || len(raw) > 2048 || u.Scheme != "https" || u.User != nil {
		return ""
	}
	if host := strings.ToLower(u.Hostname()); host != "yt3.googleusercontent.com" && host != "yt3.ggpht.com" {
		return ""
	}
	u.Fragment = ""
	return avatarSizeRe.ReplaceAllString(u.String(), "=s176${1}")
}

// resolve turns any supported input into a UC channel and validates it by fetching the channel feed.
func (rv *resolver) resolve(ctx context.Context, raw string) (resolved, error) {
	in, err := parseInput(raw)
	if err != nil {
		return resolved{}, err
	}
	var r resolved
	if in.Kind == inputVideo {
		r, err = rv.resolveVideo(ctx, in.Value)
	} else {
		r, err = rv.resolveParsed(ctx, in)
	}
	if err != nil {
		return resolved{}, err
	}
	feed, err := rv.validateFeed(ctx, r.ID)
	if err != nil {
		return resolved{}, err
	}
	if r.Title == "" {
		r.Title = feed.Title
	}
	if r.Title == "" {
		r.Title = r.ID
	}
	return r, nil
}

func (rv *resolver) resolveParsed(ctx context.Context, in parsedInput) (resolved, error) {
	r, err := rv.scanChannelPage(ctx, channelPageURL(in))
	if in.Kind == inputChannelID {
		if errors.Is(err, ErrRateLimited) {
			return resolved{}, err
		}
		if err != nil || r.ID != in.Value {
			return resolved{ID: in.Value}, nil
		}
		return r, nil
	}
	if err != nil {
		return resolved{}, err
	}
	if in.Kind == inputHandle {
		r.Handle = in.Value
	}
	return r, nil
}

func (rv *resolver) scanChannelPage(ctx context.Context, pageURL string) (resolved, error) {
	scan := &pageScanner{canonicalAt: -1}
	res, err := rv.fetch.Get(ctx, pageURL, PageLimit, nil, scan.stop)
	if err != nil {
		if errors.Is(err, ErrConsentRequired) {
			return resolved{}, err
		}
		return resolved{}, fmt.Errorf("%w: %v", ErrResolveFailed, err)
	}
	if err := statusErr(res.Status); err != nil {
		return resolved{}, err
	}
	r := parseChannelPage(res.Body)
	if r.ID == "" {
		if bytes.Contains(res.Body, []byte("consent.youtube.com")) {
			return resolved{}, ErrConsentRequired
		}
		return resolved{}, fmt.Errorf("%w: no channel id on page", ErrResolveFailed)
	}
	return r, nil
}

func (rv *resolver) resolveVideo(ctx context.Context, videoID string) (resolved, error) {
	res, err := rv.fetch.Get(ctx, oembedURL(videoID), OEmbedLimit, nil, nil)
	if err == nil && res.Status == http.StatusTooManyRequests {
		return resolved{}, ErrRateLimited
	}
	if err == nil && res.Status == http.StatusOK {
		var o struct {
			AuthorURL string `json:"author_url"`
		}
		if json.Unmarshal(res.Body, &o) == nil {
			if in, perr := parseInput(o.AuthorURL); perr == nil && in.Kind != inputVideo {
				r, rerr := rv.resolveParsed(ctx, in)
				if rerr == nil || errors.Is(rerr, ErrRateLimited) {
					return r, rerr
				}
				err = rerr
			}
		}
	}
	if rv.fallback != nil {
		if id, ferr := rv.fallback(ctx, VideoURL(videoID)); ferr == nil && ValidChannelID(strings.TrimSpace(id)) {
			return rv.resolveParsed(ctx, parsedInput{Kind: inputChannelID, Value: strings.TrimSpace(id)})
		}
	}
	if errors.Is(err, ErrConsentRequired) {
		return resolved{}, err
	}
	return resolved{}, fmt.Errorf("%w: video channel unknown", ErrResolveFailed)
}

func (rv *resolver) validateFeed(ctx context.Context, id string) (Feed, error) {
	res, err := rv.fetch.Get(ctx, channelFeedURL(id), FeedLimit, nil, nil)
	if err != nil {
		if errors.Is(err, ErrConsentRequired) {
			return Feed{}, err
		}
		return Feed{}, fmt.Errorf("%w: feed: %v", ErrResolveFailed, err)
	}
	if err := statusErr(res.Status); err != nil {
		return Feed{}, err
	}
	feed, err := ParseFeed(res.Body)
	if err != nil || (feed.ChannelID != "" && feed.ChannelID != id) {
		return Feed{}, fmt.Errorf("%w: feed invalid", ErrResolveFailed)
	}
	return feed, nil
}
