# TubeWatch Plan A: Backend Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `internal/tubewatch` (types, SQLite store, allowlisted fetcher, Atom feed parser, channel resolver, Takeout import, thumbnail cache, poller, service), wire it into the server (`initTubeWatch`, HTTP handlers, route registration) and add the audit and backup entries. All names and shapes follow `documentation/tubewatch/plans/2026-11-29-contract.md`.

**Architecture:** The resolver, thumbnail cache and poller are small package-private structs (`resolver`, `thumbCache`, `poller`). `Service` (service.go) puts them together. This lets each task build and test on its own before `Service` exists. The default fetcher pins every hop with `security.NewStrictPublicHTTPClientForURLContext` (`internal/security/ssrf.go:512`), the client `fetchNewspaperFeed` uses (`internal/server/newspaper_feeds.go:102`). The `security` package does not import `tools`, `server` or `tubewatch`, so the import is cycle-free and no Options injection is needed. The server keeps one `*tubewatch.Service` in `Server.TubeWatch`. It is started on the `Start` server context and closed by a `defer`, like HomeDash (`internal/server/server.go:1251-1252`).

**Tech Stack:** Go 1.27, `modernc.org/sqlite` (`sql.Open("sqlite", …)`), `encoding/xml`, `encoding/csv`, `net/http`, `aurago/internal/dbutil`, `aurago/internal/security`.

---

## Contract deviations

None to names, types, schema or routes. Two points the contract does not cover:

1. **Responses written before TubeWatch code runs.** These keep the shared Desktop bodies, not the contract error body:
   - 401 `{"error":"unauthorized"}` and 403 `desktop_scope_required` (`internal/server/desktop_auth.go:40-63`).
   - 403 `{"error":"desktop_readonly","code":"desktop_readonly"}` when `virtual_desktop.readonly` is set (`internal/server/desktop_operation.go:119-120`, `:193-197`).

   The CSRF refusal has no matching contract code. It answers 403 `{"error":{"code":"forbidden",…}}`. Plan B should treat any unknown code as generic text.
2. **Additions on top of the contract (nothing renamed or reshaped):**
   - Exported helpers: `ValidChannelID`, `ValidVideoID`, `VideoURL`, `ChannelURL`, `SourceNotify`, `NewFetcher`, `ParseFeed`, `OpenStore`.
   - Extra exported `*Store` methods.
   - The private channel `Service.workerWake`. `RequestSummary` signals it, and Plan C's worker should select on it.
   - `OpenStore` puts jobs left in `transcript`/`summarizing` back to `queued`. `Store.DueJobs` returns only `queued` rows. Plan C must therefore put a job back to `queued` with a later `NextRunAt` for caption waits.
   - `Options.ResolveFallback` is wired to a new additive helper, `tools.YtDlpChannelID` (`internal/tools/tubewatch_ytdlp.go`). It calls the existing unexported `runYtDlp` (`internal/tools/video_download.go:269`), so `video_download.go` is not edited.
   - The desktop notification goes through `broadcastDesktopEvent` with `Type:"notification"`, the notification-center path the Desktop listens to (`ui/js/desktop/core/sdk-events-bootstrap.js:467`). This is modeled on `notifyDetective` (`internal/server/detective_notify.go:45-64`). The `shortTermMem.AddNotification` binding at `cmd/aurago/main.go:876-887` feeds the chat notification list (`/api/system/notifications`), not the Desktop, so it is not used.

## Repo rules (from the contract)

- Before editing an existing function or struct, run GitNexus impact from the repo root:
  ```
  node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "<symbol>" --direction upstream --repo .
  ```
  Report the callers, the processes and the risk. Warn on HIGH/CRITICAL. Hub symbols (`Server`, `Start`) usually report CRITICAL, and the edits here are additive. `UNKNOWN` means unresolved: confirm with Grep.
- Before every commit, run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .`. Changes from other sessions may show up; judge by the symbols listed.
- Other sessions share this checkout:
  - Commit only this task's paths, through a temporary index (snippet below). Commit after every task. Do not push.
  - Before committing, run `git diff --stat -- $paths` and make sure only this task's hunks are present.
- Tests:
  - Run only the tests listed here.
  - Use grouped `-run '(?i)(A|B)'` patterns with `-count=1 -v`, and count the PASS lines.
  - If `vet` is missing from the module cache, prefix the command with `GOTOOLCHAIN=go1.27.4`.
- No external assets. In Go string literals written with the Write tool, use `\x5c` instead of a literal backslash-u sequence.
- Run `gofmt -w` on every Go file you touch before running its tests.

Commit snippet (Git Bash), used by every task:
```bash
cd /c/Users/Andi/Documents/repo/AuraGo
paths="<paths>"
old=$(git rev-parse HEAD); export GIT_INDEX_FILE=$(mktemp); git read-tree HEAD
git update-index --add -- $paths; tree=$(git write-tree)
new=$(git commit-tree "$tree" -p "$old" -m "<subject>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>")
unset GIT_INDEX_FILE; git update-ref refs/heads/main "$new" "$old"; git reset -q -- $paths
```

## File structure

| Path | Action | Responsibility |
| --- | --- | --- |
| `internal/tubewatch/types.go` | Create | Contract types, errors, pipeline interfaces, Options, constants, ID helpers, settings defaults and clamping |
| `internal/tubewatch/fetch.go` | Create (T1), Replace (T3) | `Fetcher`, `FetchResult`; allowlisted strict fetcher |
| `internal/tubewatch/store.go` | Create | Schema v1, all store methods (A and C) |
| `internal/tubewatch/feed.go` | Create | YouTube Atom parsing, feed URLs, `cleanText` |
| `internal/tubewatch/resolve.go` | Create | Input parsing, canonical page scan, oEmbed, fallback, feed validation |
| `internal/tubewatch/takeout.go` | Create | Takeout CSV parsing and import |
| `internal/tubewatch/thumbs.go` | Create | Thumbnail and avatar disk cache |
| `internal/tubewatch/poller.go` | Create | Due-channel passes, seeding, notify/summarize jobs, backoff, pause, retention |
| `internal/tubewatch/service.go` | Create | `Service`, `New/Start/Close`, all public methods |
| `internal/tubewatch/*_test.go` | Create | Essential tests |
| `internal/config/sqlite_paths.go` | Modify | `TubeWatchDBFilename`, archive path |
| `internal/config/sqlite_paths_test.go` | Modify | Expected path set |
| `internal/server/server.go` | Modify | `TubeWatch` field, init and close in `Start` |
| `internal/server/tubewatch_service.go` | Create | `initTubeWatch`, `closeTubeWatch`, policy, capabilities, notify |
| `internal/tools/tubewatch_ytdlp.go` | Create | `YtDlpChannelID` resolver fallback |
| `internal/server/tubewatch_handlers.go` | Create | All contract routes |
| `internal/server/server_routes.go` | Modify | Route registration |
| `internal/server/tubewatch_*_test.go` | Create | Wiring and handler tests |
| `internal/audit/audit_manifests.go` | Modify | Route, outbound, DB domain entries |
| `internal/audit/sqlite_backup_coverage_test.go` | Modify | `tubewatch.db` required |

---

### Task 1: Types and Fetcher interface

**Files:** Create `internal/tubewatch/types.go`, `internal/tubewatch/fetch.go`. Test: `internal/tubewatch/types_test.go`.

- [ ] **Write the failing test** `internal/tubewatch/types_test.go`:
```go
package tubewatch

import (
	"strings"
	"testing"
)

func TestTypesIDHelpersAndSettings(t *testing.T) {
	id := "UC" + strings.Repeat("x", 22)
	if !ValidChannelID(id) || ValidChannelID("UC123") || !ValidVideoID("abcDEF12345") || ValidVideoID("abc!EF12345") {
		t.Fatal("id validation")
	}
	if VideoURL("abcDEF12345") != "https://www.youtube.com/watch?v=abcDEF12345" || ChannelURL(id) != "https://www.youtube.com/channel/"+id {
		t.Fatal("link builders")
	}
	def := defaultSettings("DE")
	if def.SummaryLanguage != "de" || def.PollMinutes != 30 || def.DailyCap != 20 || def.Model != "main" || def.SummaryLength != "medium" || def.STTMaxMinutes != 60 || defaultSettings("xx").SummaryLanguage != "en" {
		t.Fatalf("defaults = %+v", def)
	}
	got := clampSettings(Settings{PollMinutes: 3, SummaryLanguage: "xx", SummaryLength: "epic", Model: "big", STTMaxMinutes: 999, DailyCap: -4, DeliveryChannel: "telegram", EmailTo: "a@example.org"}, def)
	if got.PollMinutes != 10 || got.SummaryLanguage != "de" || got.SummaryLength != "medium" || got.Model != "main" || got.STTMaxMinutes != 240 || got.DailyCap != 0 || got.DeliveryChannel != "telegram" || got.EmailTo != "" {
		t.Fatalf("clamped = %+v", got)
	}
}
```
- [ ] Run `go test ./internal/tubewatch/ -run '(?i)(TestTypes)' -count=1 -v`. Expected: FAIL, `[build failed]` with `undefined: ValidChannelID`.
- [ ] **Implement** `internal/tubewatch/fetch.go`. Task 3 replaces this file.
```go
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
```
- [ ] **Implement** `internal/tubewatch/types.go`:
```go
package tubewatch

import (
	"context"
	"errors"
	"log/slog"
	"regexp"
	"slices"
	"strings"
	"time"
)

type Mode string

const (
	ModeList      Mode = "list"
	ModeNotify    Mode = "notify"
	ModeSummarize Mode = "summarize"
)

type ChannelStatus string

const (
	ChannelPending ChannelStatus = "pending"
	ChannelOK      ChannelStatus = "ok"
	ChannelError   ChannelStatus = "error"
)

type Channel struct {
	ID            string        `json:"id"`
	Title         string        `json:"title"`
	Handle        string        `json:"handle,omitempty"`
	Mode          Mode          `json:"mode"`
	IncludeShorts bool          `json:"include_shorts"`
	Paused        bool          `json:"paused"`
	Status        ChannelStatus `json:"status"`
	LastError     string        `json:"last_error,omitempty"`
	Failures      int           `json:"failures"`
	LastPolledAt  time.Time     `json:"last_polled_at"`
	NextPollAt    time.Time     `json:"next_poll_at"`
	HasAvatar     bool          `json:"has_avatar"`
	CreatedAt     time.Time     `json:"created_at"`
	Unseen        int           `json:"unseen"`
}

type JobState string

const (
	JobQueued       JobState = "queued"
	JobTranscript   JobState = "transcript"
	JobSummarizing  JobState = "summarizing"
	JobDone         JobState = "done"
	JobNoTranscript JobState = "no_transcript"
	JobFailed       JobState = "failed"
	JobSkipped      JobState = "skipped"
)

type DeliveryState string

const (
	DeliveryNone    DeliveryState = ""
	DeliveryPending DeliveryState = "pending"
	DeliverySent    DeliveryState = "sent"
	DeliveryFailed  DeliveryState = "failed"
)

// SourceNotify marks a delivery-only job row written for a notify-mode video.
const SourceNotify = "notify"

// Job.Reason codes: daily_limit, too_long, not_published, no_captions, llm_failed, invalid_summary,
// transcript_failed, disabled. Store.DueJobs returns queued rows only.
type Job struct {
	VideoID       string        `json:"video_id"`
	State         JobState      `json:"state"`
	Reason        string        `json:"reason,omitempty"`
	Attempts      int           `json:"attempts"`
	CaptionTries  int           `json:"caption_tries"`
	Manual        bool          `json:"manual"`
	Source        string        `json:"source,omitempty"`
	NextRunAt     time.Time     `json:"next_run_at"`
	Delivery      DeliveryState `json:"delivery,omitempty"`
	DeliveryError string        `json:"delivery_error,omitempty"`
	CreatedAt     time.Time     `json:"created_at"`
	UpdatedAt     time.Time     `json:"updated_at"`
}

type SummaryPoint struct {
	Text    string `json:"text"`
	Seconds *int   `json:"seconds,omitempty"`
}

type Summary struct {
	TLDR      string         `json:"tldr"`
	Points    []SummaryPoint `json:"points"`
	Language  string         `json:"language"`
	Source    string         `json:"source"`
	Model     string         `json:"model"`
	CreatedAt time.Time      `json:"created_at"`
}

type Video struct {
	ID           string    `json:"id"`
	ChannelID    string    `json:"channel_id"`
	ChannelTitle string    `json:"channel_title"`
	Title        string    `json:"title"`
	Description  string    `json:"-"`
	PublishedAt  time.Time `json:"published_at"`
	DetectedAt   time.Time `json:"detected_at"`
	IsShort      bool      `json:"is_short"`
	Seen         bool      `json:"seen"`
	Seeded       bool      `json:"seeded"`
	Summary      *Summary  `json:"summary,omitempty"`
	Job          *Job      `json:"job,omitempty"`
}

type Settings struct {
	PollMinutes     int    `json:"poll_minutes"`
	SummaryLanguage string `json:"summary_language"`
	SummaryLength   string `json:"summary_length"`
	Model           string `json:"model"`
	DeliveryChannel string `json:"delivery_channel"`
	EmailAccountID  string `json:"email_account_id"`
	EmailTo         string `json:"email_to"`
	STTFallback     bool   `json:"stt_fallback"`
	STTMaxMinutes   int    `json:"stt_max_minutes"`
	DailyCap        int    `json:"daily_cap"`
}

type Capabilities struct {
	YtDlp            bool                 `json:"ytdlp"`
	YepAPI           bool                 `json:"yepapi"`
	STT              bool                 `json:"stt"`
	HelperLLM        bool                 `json:"helper_llm"`
	DeliveryChannels []string             `json:"delivery_channels"`
	EmailAccounts    []EmailAccountOption `json:"email_accounts"`
}

type EmailAccountOption struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

type Policy struct {
	Enabled  bool
	ReadOnly bool
}

type Pause struct {
	Until  time.Time `json:"until"`
	Reason string    `json:"reason"`
}

type State struct {
	Channels       []Channel    `json:"channels"`
	Settings       Settings     `json:"settings"`
	Capabilities   Capabilities `json:"capabilities"`
	Counts         Counts       `json:"counts"`
	Pause          *Pause       `json:"pause,omitempty"`
	ReadOnly       bool         `json:"read_only"`
	SummariesToday int          `json:"summaries_today"`
}

type Counts struct {
	New int `json:"new"`
	All int `json:"all"`
}

type VideoQuery struct {
	Filter    string
	ChannelID string
	Before    string
	Limit     int
}

type VideoPage struct {
	Videos []Video `json:"videos"`
	Next   string  `json:"next,omitempty"`
}

type ChannelPreview struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Handle    string `json:"handle,omitempty"`
	HasAvatar bool   `json:"has_avatar"`
	Exists    bool   `json:"exists"`
}

type AddChannelRequest struct {
	Input         string `json:"input"`
	Mode          Mode   `json:"mode"`
	IncludeShorts bool   `json:"include_shorts"`
}

type ChannelPatch struct {
	Mode          *Mode `json:"mode,omitempty"`
	IncludeShorts *bool `json:"include_shorts,omitempty"`
	Paused        *bool `json:"paused,omitempty"`
}

type ImportResult struct {
	Added      int           `json:"added"`
	Duplicates int           `json:"duplicates"`
	Failed     int           `json:"failed"`
	Errors     []ImportError `json:"errors,omitempty"`
}

type ImportError struct {
	Row    int    `json:"row"`
	Reason string `json:"reason"`
}

var (
	ErrInvalidInput    = errors.New("tubewatch: invalid input")
	ErrNotFound        = errors.New("tubewatch: not found")
	ErrDuplicate       = errors.New("tubewatch: duplicate channel")
	ErrResolveFailed   = errors.New("tubewatch: channel could not be resolved")
	ErrConsentRequired = errors.New("tubewatch: youtube consent required")
	ErrReadOnly        = errors.New("tubewatch: read-only")
	ErrDisabled        = errors.New("tubewatch: disabled")
	ErrRateLimited     = errors.New("tubewatch: rate limited")
	ErrTooLarge        = errors.New("tubewatch: too large")
	ErrNotListed       = errors.New("tubewatch: video not listed")
	ErrNoTranscript    = errors.New("tubewatch: no transcript")
	ErrNotYetAvailable = errors.New("tubewatch: not yet available")
)

type Segment struct {
	Start int
	Text  string
}

type Transcript struct {
	Text     string
	Segments []Segment
	Language string
	Source   string
}

type TranscriptSource interface {
	Name() string
	Available(ctx context.Context) bool
	// Fetch returns ErrNotYetAvailable when the source may have it later and ErrNoTranscript when it never will.
	Fetch(ctx context.Context, v Video, s Settings) (Transcript, error)
}

type SummaryRequest struct {
	Video        Video
	ChannelTitle string
	Transcript   Transcript
	Language     string
	Length       string
	Model        string
}

type SummarizeFunc func(ctx context.Context, req SummaryRequest) (Summary, error)

type Delivery struct {
	Kind         string
	Channel      string
	Video        Video
	ChannelTitle string
	Summary      *Summary
	VideoURL     string
	ChannelURL   string
	Settings     Settings
}

type DeliverFunc func(ctx context.Context, d Delivery) error

type Notification struct {
	Kind      string
	Title     string
	Body      string
	VideoID   string
	ChannelID string
}

type NotifyFunc func(ctx context.Context, n Notification)

type Options struct {
	Path            string
	ThumbDir        string
	Policy          func() Policy
	Fetcher         Fetcher
	ResolveFallback func(ctx context.Context, url string) (string, error)
	Capabilities    func(ctx context.Context) Capabilities
	DefaultLanguage func() string
	Notify          NotifyFunc
	Transcripts     []TranscriptSource
	Summarize       SummarizeFunc
	Deliver         DeliverFunc
	Now             func() time.Time
	Logger          *slog.Logger
}

const (
	DefaultPollMinutes   = 30
	MinPollMinutes       = 10
	MaxPollMinutes       = 1440
	DefaultSTTMaxMinutes = 60
	DefaultDailyCap      = 20
	RetentionPerChannel  = 50
	RetentionAge         = 90 * 24 * time.Hour
	SummaryDelay         = 30 * time.Minute
	MaxDescriptionRunes  = 4000
)

var SupportedLanguages = []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}

var deliveryChannels = []string{"", "telegram", "discord", "whatsapp", "ntfy", "pushover", "email"}

var (
	channelIDRe = regexp.MustCompile(`^UC[A-Za-z0-9_-]{22}$`)
	videoIDRe   = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)
)

func ValidChannelID(id string) bool { return channelIDRe.MatchString(id) }
func ValidVideoID(id string) bool   { return videoIDRe.MatchString(id) }
func VideoURL(id string) string     { return "https://www.youtube.com/watch?v=" + id }
func ChannelURL(id string) string   { return "https://www.youtube.com/channel/" + id }

func defaultSettings(lang string) Settings {
	lang = strings.ToLower(strings.TrimSpace(lang))
	if !slices.Contains(SupportedLanguages, lang) {
		lang = "en"
	}
	return Settings{PollMinutes: DefaultPollMinutes, SummaryLanguage: lang, SummaryLength: "medium", Model: "main", STTMaxMinutes: DefaultSTTMaxMinutes, DailyCap: DefaultDailyCap}
}

func validLength(v string) bool { return v == "short" || v == "medium" || v == "detailed" }

func clampSettings(st, def Settings) Settings {
	if st.PollMinutes == 0 {
		st.PollMinutes = def.PollMinutes
	}
	st.PollMinutes = min(max(st.PollMinutes, MinPollMinutes), MaxPollMinutes)
	if !slices.Contains(SupportedLanguages, st.SummaryLanguage) {
		st.SummaryLanguage = def.SummaryLanguage
	}
	if !validLength(st.SummaryLength) {
		st.SummaryLength = def.SummaryLength
	}
	if st.Model != "main" && st.Model != "helper" {
		st.Model = def.Model
	}
	if st.STTMaxMinutes == 0 {
		st.STTMaxMinutes = def.STTMaxMinutes
	}
	st.STTMaxMinutes = min(max(st.STTMaxMinutes, 5), 240)
	st.DailyCap = min(max(st.DailyCap, 0), 200)
	if !slices.Contains(deliveryChannels, st.DeliveryChannel) {
		st.DeliveryChannel = ""
	}
	if st.DeliveryChannel != "email" {
		st.EmailAccountID, st.EmailTo = "", ""
	}
	return st
}
```
- [ ] Run the same command. Expected: `PASS: TestTypesIDHelpersAndSettings`, `ok aurago/internal/tubewatch`.
- [ ] **Commit.** Run detect-changes. Paths: `internal/tubewatch/types.go internal/tubewatch/fetch.go internal/tubewatch/types_test.go`. Subject: `feat(tubewatch): domain types, errors, options and fetcher interface`.

### Task 2: SQLite store (schema v1)

**Files:** Create `internal/tubewatch/store.go`. Test: `internal/tubewatch/store_test.go`.

- [ ] **Write the failing test** `internal/tubewatch/store_test.go`:
```go
package tubewatch

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

var (
	testChannel  = "UC" + strings.Repeat("a", 22)
	testChannel2 = "UC" + strings.Repeat("b", 22)
)

func vid(n int) string { return fmt.Sprintf("vid%08d", n) }

func openTestStore(t *testing.T) *Store {
	t.Helper()
	st, err := OpenStore(filepath.Join(t.TempDir(), "tubewatch.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = st.Close() })
	return st
}

func TestStoreSchemaAndCRUD(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "tubewatch.db")
	st, err := OpenStore(path)
	if err != nil {
		t.Fatal(err)
	}
	var version int
	if err := st.db.QueryRow("PRAGMA user_version").Scan(&version); err != nil || version != 1 {
		t.Fatalf("user_version = %d, %v", version, err)
	}
	for _, table := range []string{"channels", "videos", "jobs", "settings", "meta"} {
		var n int
		if err := st.db.QueryRow("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?", table).Scan(&n); err != nil || n != 1 {
			t.Fatalf("table %s missing", table)
		}
	}
	now := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	ch := Channel{ID: testChannel, Title: "Example", Mode: ModeSummarize, Status: ChannelPending, CreatedAt: now}
	if err := st.InsertChannel(ctx, ch, "https://yt3.ggpht.com/a=s176"); err != nil {
		t.Fatal(err)
	}
	if err := st.InsertChannel(ctx, ch, ""); !errors.Is(err, ErrDuplicate) {
		t.Fatalf("duplicate insert: %v", err)
	}
	for i := 1; i <= 3; i++ {
		if ok, err := st.InsertVideo(ctx, Video{ID: vid(i), ChannelID: testChannel, Title: fmt.Sprint("Video ", i), PublishedAt: now.Add(time.Duration(i) * time.Hour), DetectedAt: now}); err != nil || !ok {
			t.Fatalf("insert video %d: %v %v", i, ok, err)
		}
	}
	if ok, _ := st.InsertVideo(ctx, Video{ID: vid(1), ChannelID: testChannel, Title: "again"}); ok {
		t.Fatal("duplicate video inserted")
	}
	page, err := st.Videos(ctx, VideoQuery{Filter: "all", Limit: 2})
	if err != nil || len(page.Videos) != 2 || page.Videos[0].ID != vid(3) || page.Next == "" || page.Videos[0].ChannelTitle != "Example" {
		t.Fatalf("page 1 = %+v, %v", page, err)
	}
	page2, err := st.Videos(ctx, VideoQuery{Filter: "all", Limit: 2, Before: page.Next})
	if err != nil || len(page2.Videos) != 1 || page2.Videos[0].ID != vid(1) || page2.Next != "" {
		t.Fatalf("page 2 = %+v, %v", page2, err)
	}
	if err := st.MarkSeen(ctx, vid(1)); err != nil {
		t.Fatal(err)
	}
	if err := st.MarkSeen(ctx, vid(99)); !errors.Is(err, ErrNotListed) {
		t.Fatalf("mark unknown: %v", err)
	}
	if c, _ := st.Counts(ctx); c.New != 2 || c.All != 3 {
		t.Fatalf("counts = %+v", c)
	}
	if got, _ := st.Channel(ctx, testChannel); got.Unseen != 2 || !got.HasAvatar {
		t.Fatalf("channel = %+v", got)
	}
	if _, err := st.InsertJob(ctx, Job{VideoID: vid(2), State: JobQueued, NextRunAt: now, CreatedAt: now, UpdatedAt: now}); err != nil {
		t.Fatal(err)
	}
	due, err := st.DueJobs(ctx, now, 10)
	if err != nil || len(due) != 1 {
		t.Fatalf("due = %+v, %v", due, err)
	}
	job := due[0]
	job.State, job.Delivery, job.UpdatedAt = JobDone, DeliveryPending, now
	if err := st.UpdateJob(ctx, job); err != nil {
		t.Fatal(err)
	}
	if pend, _ := st.PendingDeliveries(ctx, 10); len(pend) != 1 {
		t.Fatal("pending delivery missing")
	}
	if err := st.SetSummary(ctx, vid(2), Summary{TLDR: "short", Points: []SummaryPoint{{Text: "p"}}, Language: "en", Source: "captions", Model: "main", CreatedAt: now}); err != nil {
		t.Fatal(err)
	}
	v, c, err := st.VideoWithChannel(ctx, vid(2))
	if err != nil || v.Summary == nil || v.Summary.TLDR != "short" || v.Job == nil || v.Job.Delivery != DeliveryPending || c.ID != testChannel {
		t.Fatalf("video with channel = %+v %+v %v", v, c, err)
	}
	if n, _ := st.IncrementSummariesToday(ctx, now); n != 1 {
		t.Fatal("first increment")
	}
	if n, _ := st.IncrementSummariesToday(ctx, now); n != 2 {
		t.Fatal("second increment")
	}
	if n, _ := st.SummariesToday(ctx, now.Add(24*time.Hour)); n != 0 {
		t.Fatal("counter did not reset on a new day")
	}
	ids, err := st.DeleteChannel(ctx, testChannel)
	if err != nil || len(ids) != 3 {
		t.Fatalf("delete = %v, %v", ids, err)
	}
	if c, _ := st.Counts(ctx); c.All != 0 {
		t.Fatal("videos survived channel removal")
	}
	if pend, _ := st.PendingDeliveries(ctx, 10); len(pend) != 0 {
		t.Fatal("jobs survived channel removal")
	}
	if _, err := st.db.Exec("PRAGMA user_version=99"); err != nil {
		t.Fatal(err)
	}
	_ = st.Close()
	if _, err := OpenStore(path); err == nil {
		t.Fatal("a newer schema version was accepted")
	}
}
```
- [ ] Run `go test ./internal/tubewatch/ -run '(?i)(TestStore)' -count=1 -v`. Expected: FAIL, `undefined: OpenStore`.
- [ ] **Implement** `internal/tubewatch/store.go`:
```go
package tubewatch

import (
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	_ "modernc.org/sqlite"

	"aurago/internal/dbutil"
)

const schemaVersion = 1

const schemaSQL = `CREATE TABLE IF NOT EXISTS channels (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, handle TEXT NOT NULL DEFAULT '', mode TEXT NOT NULL DEFAULT 'list',
    include_shorts INTEGER NOT NULL DEFAULT 0, paused INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending',
    last_error TEXT NOT NULL DEFAULT '', failures INTEGER NOT NULL DEFAULT 0, last_polled_at INTEGER NOT NULL DEFAULT 0,
    next_poll_at INTEGER NOT NULL DEFAULT 0, avatar_url TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS videos (
    id TEXT PRIMARY KEY, channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE, title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '', published_at INTEGER NOT NULL, detected_at INTEGER NOT NULL,
    is_short INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 0, seeded INTEGER NOT NULL DEFAULT 0,
    summary_json TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS videos_channel_published ON videos(channel_id, published_at DESC);
CREATE INDEX IF NOT EXISTS videos_published ON videos(published_at DESC, id);
CREATE INDEX IF NOT EXISTS videos_unseen ON videos(seen, published_at DESC);
CREATE TABLE IF NOT EXISTS jobs (
    video_id TEXT PRIMARY KEY REFERENCES videos(id) ON DELETE CASCADE, state TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
    attempts INTEGER NOT NULL DEFAULT 0, caption_tries INTEGER NOT NULL DEFAULT 0, manual INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT '', next_run_at INTEGER NOT NULL DEFAULT 0, delivery TEXT NOT NULL DEFAULT '',
    delivery_error TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS jobs_due ON jobs(state, next_run_at);
CREATE INDEX IF NOT EXISTS jobs_delivery ON jobs(delivery);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`

const (
	channelCols = `c.id, c.title, c.handle, c.mode, c.include_shorts, c.paused, c.status, c.last_error, c.failures, c.last_polled_at, c.next_poll_at, c.avatar_url, c.created_at, (SELECT COUNT(*) FROM videos v WHERE v.channel_id = c.id AND v.seen = 0)`
	videoSelect = `SELECT v.id, v.channel_id, COALESCE(c.title, ''), v.title, v.description, v.published_at, v.detected_at, v.is_short, v.seen, v.seeded, v.summary_json,
 j.state, j.reason, j.attempts, j.caption_tries, j.manual, j.source, j.next_run_at, j.delivery, j.delivery_error, j.created_at, j.updated_at
 FROM videos v LEFT JOIN channels c ON c.id = v.channel_id LEFT JOIN jobs j ON j.video_id = v.id `
	jobCols    = `video_id, state, reason, attempts, caption_tries, manual, source, next_run_at, delivery, delivery_error, created_at, updated_at`
	jobInsert  = `INSERT INTO jobs(` + jobCols + `) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`
	metaUpsert = `INSERT INTO meta(key,value) VALUES(?,?),(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`
)

type Store struct{ db *sql.DB }

type rowScanner interface{ Scan(dest ...any) error }

func OpenStore(path string) (*Store, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, fmt.Errorf("create tubewatch directory: %w", err)
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, fmt.Errorf("open tubewatch database: %w", err)
	}
	db.SetMaxOpenConns(1)
	fail := func(format string, err error) (*Store, error) {
		_ = db.Close()
		return nil, fmt.Errorf(format, err)
	}
	var version int
	if err := db.QueryRow("PRAGMA user_version").Scan(&version); err != nil {
		return fail("read tubewatch database version: %w", err)
	}
	if version > schemaVersion {
		return fail("unsupported tubewatch database version: %w", fmt.Errorf("%d", version))
	}
	if version > 0 && version < schemaVersion {
		backup := fmt.Sprintf("%s.pre-v%d-%d.db", path, schemaVersion, time.Now().UTC().UnixNano())
		if _, err := dbutil.BackupSQLite(context.Background(), db, backup); err != nil {
			return fail("back up tubewatch database before migration: %w", err)
		}
	}
	if _, err := db.Exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;\n" + schemaSQL); err != nil {
		return fail("migrate tubewatch database: %w", err)
	}
	if version < schemaVersion {
		if _, err := db.Exec(fmt.Sprintf("PRAGMA user_version=%d", schemaVersion)); err != nil {
			return fail("set tubewatch database version: %w", err)
		}
	}
	if _, err := db.Exec(`UPDATE jobs SET state='queued' WHERE state IN ('transcript','summarizing')`); err != nil {
		return fail("requeue interrupted tubewatch jobs: %w", err)
	}
	return &Store{db: db}, nil
}

func (s *Store) Close() error { return s.db.Close() }

func unixOf(t time.Time) int64 {
	if t.IsZero() {
		return 0
	}
	return t.Unix()
}

func timeOf(n int64) time.Time {
	if n == 0 {
		return time.Time{}
	}
	return time.Unix(n, 0).UTC()
}

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func collectStrings(rows *sql.Rows) ([]string, error) {
	defer rows.Close()
	var out []string
	for rows.Next() {
		var v string
		if err := rows.Scan(&v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

func affected(res sql.Result, err error, missing error) error {
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return missing
	}
	return nil
}

func scanChannel(r rowScanner) (Channel, error) {
	var c Channel
	var mode, status, avatar string
	var shorts, paused int
	var polled, next, created int64
	if err := r.Scan(&c.ID, &c.Title, &c.Handle, &mode, &shorts, &paused, &status, &c.LastError, &c.Failures, &polled, &next, &avatar, &created, &c.Unseen); err != nil {
		return Channel{}, err
	}
	c.Mode, c.Status, c.IncludeShorts, c.Paused, c.HasAvatar = Mode(mode), ChannelStatus(status), shorts != 0, paused != 0, avatar != ""
	c.LastPolledAt, c.NextPollAt, c.CreatedAt = timeOf(polled), timeOf(next), timeOf(created)
	return c, nil
}

func (s *Store) queryChannels(ctx context.Context, tail string, args ...any) ([]Channel, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT "+channelCols+" FROM channels c "+tail, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Channel{}
	for rows.Next() {
		c, err := scanChannel(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) InsertChannel(ctx context.Context, c Channel, avatarURL string) error {
	res, err := s.db.ExecContext(ctx, `INSERT INTO channels(id,title,handle,mode,include_shorts,paused,status,last_error,failures,last_polled_at,next_poll_at,avatar_url,created_at)
VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`, c.ID, c.Title, c.Handle, string(c.Mode), boolInt(c.IncludeShorts), boolInt(c.Paused),
		string(c.Status), c.LastError, c.Failures, unixOf(c.LastPolledAt), unixOf(c.NextPollAt), avatarURL, unixOf(c.CreatedAt))
	return affected(res, err, ErrDuplicate)
}

func (s *Store) Channel(ctx context.Context, id string) (Channel, error) {
	c, err := scanChannel(s.db.QueryRowContext(ctx, "SELECT "+channelCols+" FROM channels c WHERE c.id = ?", id))
	if errors.Is(err, sql.ErrNoRows) {
		return Channel{}, ErrNotFound
	}
	return c, err
}

func (s *Store) Channels(ctx context.Context) ([]Channel, error) {
	return s.queryChannels(ctx, "ORDER BY c.title COLLATE NOCASE, c.id")
}

func (s *Store) DueChannels(ctx context.Context, now time.Time, limit int) ([]Channel, error) {
	return s.queryChannels(ctx, "WHERE c.paused = 0 AND c.next_poll_at <= ? ORDER BY c.next_poll_at, c.id LIMIT ?", now.Unix(), limit)
}

func (s *Store) AvatarURL(ctx context.Context, id string) (string, error) {
	var u string
	err := s.db.QueryRowContext(ctx, "SELECT avatar_url FROM channels WHERE id = ?", id).Scan(&u)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNotFound
	}
	return u, err
}

func (s *Store) ChannelExists(ctx context.Context, id string) (bool, error) {
	_, err := s.AvatarURL(ctx, id)
	if errors.Is(err, ErrNotFound) {
		return false, nil
	}
	return err == nil, err
}

func (s *Store) SetAvatarURL(ctx context.Context, id, avatarURL string) error {
	_, err := s.db.ExecContext(ctx, "UPDATE channels SET avatar_url = ? WHERE id = ?", avatarURL, id)
	return err
}

func (s *Store) SaveChannelSettings(ctx context.Context, c Channel) error {
	res, err := s.db.ExecContext(ctx, "UPDATE channels SET mode=?, include_shorts=?, paused=?, status=?, next_poll_at=? WHERE id=?",
		string(c.Mode), boolInt(c.IncludeShorts), boolInt(c.Paused), string(c.Status), unixOf(c.NextPollAt), c.ID)
	return affected(res, err, ErrNotFound)
}

func (s *Store) SaveChannelPoll(ctx context.Context, c Channel) error {
	_, err := s.db.ExecContext(ctx, "UPDATE channels SET status=?, last_error=?, failures=?, last_polled_at=?, next_poll_at=? WHERE id=?",
		string(c.Status), c.LastError, c.Failures, unixOf(c.LastPolledAt), unixOf(c.NextPollAt), c.ID)
	return err
}

func (s *Store) MakeAllDue(ctx context.Context, now time.Time) (int, error) {
	res, err := s.db.ExecContext(ctx, "UPDATE channels SET next_poll_at = ? WHERE paused = 0", now.Unix())
	if err != nil {
		return 0, err
	}
	n, err := res.RowsAffected()
	return int(n), err
}

func (s *Store) DeleteChannel(ctx context.Context, id string) ([]string, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	rows, err := tx.QueryContext(ctx, "SELECT id FROM videos WHERE channel_id = ?", id)
	if err != nil {
		return nil, err
	}
	ids, err := collectStrings(rows)
	if err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM jobs WHERE video_id IN (SELECT id FROM videos WHERE channel_id = ?)", id); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM videos WHERE channel_id = ?", id); err != nil {
		return nil, err
	}
	res, err := tx.ExecContext(ctx, "DELETE FROM channels WHERE id = ?", id)
	if err := affected(res, err, ErrNotFound); err != nil {
		return nil, err
	}
	return ids, tx.Commit()
}

func scanVideo(r rowScanner) (Video, error) {
	var v Video
	var published, detected int64
	var short, seen, seeded int
	var summary string
	var state, reason, source, delivery, deliveryErr sql.NullString
	var attempts, tries, manual, nextRun, created, updated sql.NullInt64
	if err := r.Scan(&v.ID, &v.ChannelID, &v.ChannelTitle, &v.Title, &v.Description, &published, &detected, &short, &seen, &seeded, &summary,
		&state, &reason, &attempts, &tries, &manual, &source, &nextRun, &delivery, &deliveryErr, &created, &updated); err != nil {
		return Video{}, err
	}
	v.PublishedAt, v.DetectedAt, v.IsShort, v.Seen, v.Seeded = timeOf(published), timeOf(detected), short != 0, seen != 0, seeded != 0
	if summary != "" {
		var sum Summary
		if json.Unmarshal([]byte(summary), &sum) == nil {
			v.Summary = &sum
		}
	}
	if state.Valid {
		v.Job = &Job{VideoID: v.ID, State: JobState(state.String), Reason: reason.String, Attempts: int(attempts.Int64), CaptionTries: int(tries.Int64),
			Manual: manual.Int64 != 0, Source: source.String, NextRunAt: timeOf(nextRun.Int64), Delivery: DeliveryState(delivery.String),
			DeliveryError: deliveryErr.String, CreatedAt: timeOf(created.Int64), UpdatedAt: timeOf(updated.Int64)}
	}
	return v, nil
}

func (s *Store) InsertVideo(ctx context.Context, v Video) (bool, error) {
	res, err := s.db.ExecContext(ctx, `INSERT INTO videos(id,channel_id,title,description,published_at,detected_at,is_short,seen,seeded) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
		v.ID, v.ChannelID, v.Title, v.Description, unixOf(v.PublishedAt), unixOf(v.DetectedAt), boolInt(v.IsShort), boolInt(v.Seen), boolInt(v.Seeded))
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

func (s *Store) Video(ctx context.Context, id string) (Video, error) {
	v, err := scanVideo(s.db.QueryRowContext(ctx, videoSelect+"WHERE v.id = ?", id))
	if errors.Is(err, sql.ErrNoRows) {
		return Video{}, ErrNotListed
	}
	return v, err
}

func (s *Store) VideoWithChannel(ctx context.Context, id string) (Video, Channel, error) {
	v, err := s.Video(ctx, id)
	if err != nil {
		return Video{}, Channel{}, err
	}
	c, err := s.Channel(ctx, v.ChannelID)
	return v, c, err
}

func encodeCursor(published int64, id string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(strconv.FormatInt(published, 10) + ":" + id))
}

func decodeCursor(c string) (int64, string, error) {
	raw, err := base64.RawURLEncoding.DecodeString(c)
	if err != nil {
		return 0, "", ErrInvalidInput
	}
	pubText, id, ok := strings.Cut(string(raw), ":")
	pub, perr := strconv.ParseInt(pubText, 10, 64)
	if !ok || perr != nil || !ValidVideoID(id) {
		return 0, "", ErrInvalidInput
	}
	return pub, id, nil
}

func (s *Store) Videos(ctx context.Context, q VideoQuery) (VideoPage, error) {
	if q.Limit <= 0 {
		q.Limit = 50
	}
	where, args := []string{"1=1"}, []any{}
	if q.Filter == "new" {
		where = append(where, "v.seen = 0")
	}
	if q.ChannelID != "" {
		where, args = append(where, "v.channel_id = ?"), append(args, q.ChannelID)
	}
	if q.Before != "" {
		pub, id, err := decodeCursor(q.Before)
		if err != nil {
			return VideoPage{}, err
		}
		where, args = append(where, "(v.published_at < ? OR (v.published_at = ? AND v.id < ?))"), append(args, pub, pub, id)
	}
	rows, err := s.db.QueryContext(ctx, videoSelect+"WHERE "+strings.Join(where, " AND ")+" ORDER BY v.published_at DESC, v.id DESC LIMIT ?", append(args, q.Limit+1)...)
	if err != nil {
		return VideoPage{}, err
	}
	defer rows.Close()
	page := VideoPage{Videos: []Video{}}
	for rows.Next() {
		v, err := scanVideo(rows)
		if err != nil {
			return VideoPage{}, err
		}
		page.Videos = append(page.Videos, v)
	}
	if err := rows.Err(); err != nil {
		return VideoPage{}, err
	}
	if len(page.Videos) > q.Limit {
		page.Videos = page.Videos[:q.Limit]
		last := page.Videos[q.Limit-1]
		page.Next = encodeCursor(unixOf(last.PublishedAt), last.ID)
	}
	return page, nil
}

func (s *Store) KnownVideoIDs(ctx context.Context, channelID string) (map[string]bool, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT id FROM videos WHERE channel_id = ?", channelID)
	if err != nil {
		return nil, err
	}
	ids, err := collectStrings(rows)
	known := make(map[string]bool, len(ids))
	for _, id := range ids {
		known[id] = true
	}
	return known, err
}

func (s *Store) MarkSeen(ctx context.Context, id string) error {
	res, err := s.db.ExecContext(ctx, "UPDATE videos SET seen = 1 WHERE id = ?", id)
	return affected(res, err, ErrNotListed)
}

func (s *Store) MarkAllSeen(ctx context.Context, channelID string) (int, error) {
	query, args := "UPDATE videos SET seen = 1 WHERE seen = 0", []any{}
	if channelID != "" {
		query, args = query+" AND channel_id = ?", append(args, channelID)
	}
	res, err := s.db.ExecContext(ctx, query, args...)
	if err != nil {
		return 0, err
	}
	n, err := res.RowsAffected()
	return int(n), err
}

func (s *Store) Counts(ctx context.Context) (Counts, error) {
	var c Counts
	err := s.db.QueryRowContext(ctx, "SELECT COALESCE(SUM(CASE WHEN seen = 0 THEN 1 ELSE 0 END), 0), COUNT(*) FROM videos").Scan(&c.New, &c.All)
	return c, err
}

func (s *Store) SetSummary(ctx context.Context, videoID string, sum Summary) error {
	b, err := json.Marshal(sum)
	if err != nil {
		return err
	}
	res, err := s.db.ExecContext(ctx, "UPDATE videos SET summary_json = ? WHERE id = ?", string(b), videoID)
	return affected(res, err, ErrNotListed)
}

func (s *Store) PruneVideos(ctx context.Context, channelID string, keep int, cutoff time.Time) ([]string, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	rows, err := tx.QueryContext(ctx, `SELECT id FROM videos WHERE channel_id = ? AND (published_at < ? OR id NOT IN
 (SELECT id FROM videos WHERE channel_id = ? ORDER BY published_at DESC, id DESC LIMIT ?))`, channelID, unixOf(cutoff), channelID, keep)
	if err != nil {
		return nil, err
	}
	ids, err := collectStrings(rows)
	if err != nil {
		return nil, err
	}
	for _, id := range ids {
		if _, err := tx.ExecContext(ctx, "DELETE FROM jobs WHERE video_id = ?", id); err != nil {
			return nil, err
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM videos WHERE id = ?", id); err != nil {
			return nil, err
		}
	}
	return ids, tx.Commit()
}

func scanJob(r rowScanner) (Job, error) {
	var j Job
	var state, delivery string
	var manual int
	var next, created, updated int64
	if err := r.Scan(&j.VideoID, &state, &j.Reason, &j.Attempts, &j.CaptionTries, &manual, &j.Source, &next, &delivery, &j.DeliveryError, &created, &updated); err != nil {
		return Job{}, err
	}
	j.State, j.Delivery, j.Manual = JobState(state), DeliveryState(delivery), manual != 0
	j.NextRunAt, j.CreatedAt, j.UpdatedAt = timeOf(next), timeOf(created), timeOf(updated)
	return j, nil
}

func jobArgs(j Job) []any {
	now := time.Now()
	if j.CreatedAt.IsZero() {
		j.CreatedAt = now
	}
	if j.UpdatedAt.IsZero() {
		j.UpdatedAt = now
	}
	return []any{j.VideoID, string(j.State), j.Reason, j.Attempts, j.CaptionTries, boolInt(j.Manual), j.Source, unixOf(j.NextRunAt), string(j.Delivery), j.DeliveryError, unixOf(j.CreatedAt), unixOf(j.UpdatedAt)}
}

func (s *Store) InsertJob(ctx context.Context, j Job) (bool, error) {
	res, err := s.db.ExecContext(ctx, jobInsert+" ON CONFLICT(video_id) DO NOTHING", jobArgs(j)...)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

func (s *Store) PutJob(ctx context.Context, j Job) error {
	_, err := s.db.ExecContext(ctx, jobInsert+` ON CONFLICT(video_id) DO UPDATE SET state=excluded.state, reason=excluded.reason, attempts=excluded.attempts,
 caption_tries=excluded.caption_tries, manual=excluded.manual, source=excluded.source, next_run_at=excluded.next_run_at, delivery=excluded.delivery,
 delivery_error=excluded.delivery_error, updated_at=excluded.updated_at`, jobArgs(j)...)
	return err
}

func (s *Store) Job(ctx context.Context, videoID string) (Job, error) {
	j, err := scanJob(s.db.QueryRowContext(ctx, "SELECT "+jobCols+" FROM jobs WHERE video_id = ?", videoID))
	if errors.Is(err, sql.ErrNoRows) {
		return Job{}, ErrNotFound
	}
	return j, err
}

func (s *Store) UpdateJob(ctx context.Context, j Job) error {
	a := jobArgs(j)
	res, err := s.db.ExecContext(ctx, `UPDATE jobs SET state=?, reason=?, attempts=?, caption_tries=?, manual=?, source=?, next_run_at=?, delivery=?, delivery_error=?, updated_at=? WHERE video_id=?`,
		a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8], a[9], a[11], a[0])
	return affected(res, err, ErrNotFound)
}

func (s *Store) queryJobs(ctx context.Context, tail string, args ...any) ([]Job, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT "+jobCols+" FROM jobs "+tail, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Job{}
	for rows.Next() {
		j, err := scanJob(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, j)
	}
	return out, rows.Err()
}

func (s *Store) DueJobs(ctx context.Context, now time.Time, limit int) ([]Job, error) {
	return s.queryJobs(ctx, "WHERE state = 'queued' AND next_run_at <= ? ORDER BY manual DESC, next_run_at, video_id LIMIT ?", now.Unix(), limit)
}

func (s *Store) PendingDeliveries(ctx context.Context, limit int) ([]Job, error) {
	return s.queryJobs(ctx, "WHERE delivery = 'pending' ORDER BY updated_at, video_id LIMIT ?", limit)
}

func (s *Store) LoadSettings(ctx context.Context) (Settings, bool, error) {
	var raw string
	err := s.db.QueryRowContext(ctx, "SELECT value FROM settings WHERE key = 'settings'").Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return Settings{}, false, nil
	}
	if err != nil {
		return Settings{}, false, err
	}
	var st Settings
	if json.Unmarshal([]byte(raw), &st) != nil {
		return Settings{}, false, nil
	}
	return st, true, nil
}

func (s *Store) SaveSettings(ctx context.Context, st Settings) error {
	b, err := json.Marshal(st)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, "INSERT INTO settings(key,value) VALUES('settings',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", string(b))
	return err
}

// EffectiveSettings returns the stored settings clamped, or the defaults for defaultLang.
func (s *Store) EffectiveSettings(ctx context.Context, defaultLang string) (Settings, error) {
	st, ok, err := s.LoadSettings(ctx)
	def := defaultSettings(defaultLang)
	if err != nil || !ok {
		return def, err
	}
	return clampSettings(st, def), nil
}

func (s *Store) meta(ctx context.Context, q interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}, key string) (string, error) {
	var v string
	err := q.QueryRowContext(ctx, "SELECT value FROM meta WHERE key = ?", key).Scan(&v)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return v, err
}

func (s *Store) Pause(ctx context.Context) (*Pause, error) {
	until, err := s.meta(ctx, s.db, "pause_until")
	if err != nil || until == "" {
		return nil, err
	}
	n, perr := strconv.ParseInt(until, 10, 64)
	if perr != nil || n == 0 {
		return nil, nil
	}
	reason, err := s.meta(ctx, s.db, "pause_reason")
	if err != nil {
		return nil, err
	}
	return &Pause{Until: timeOf(n), Reason: reason}, nil
}

func (s *Store) SetPause(ctx context.Context, p Pause) error {
	_, err := s.db.ExecContext(ctx, metaUpsert, "pause_until", strconv.FormatInt(unixOf(p.Until), 10), "pause_reason", p.Reason)
	return err
}

func (s *Store) ClearPause(ctx context.Context) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM meta WHERE key IN ('pause_until','pause_reason')")
	return err
}

func (s *Store) SummariesToday(ctx context.Context, now time.Time) (int, error) {
	day, err := s.meta(ctx, s.db, "summaries_day")
	if err != nil || day != now.Format("2006-01-02") {
		return 0, err
	}
	count, err := s.meta(ctx, s.db, "summaries_count")
	n, _ := strconv.Atoi(count)
	return n, err
}

func (s *Store) IncrementSummariesToday(ctx context.Context, now time.Time) (int, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	today := now.Format("2006-01-02")
	day, err := s.meta(ctx, tx, "summaries_day")
	if err != nil {
		return 0, err
	}
	count, err := s.meta(ctx, tx, "summaries_count")
	if err != nil {
		return 0, err
	}
	n := 0
	if day == today {
		n, _ = strconv.Atoi(count)
	}
	n++
	if _, err := tx.ExecContext(ctx, metaUpsert, "summaries_day", today, "summaries_count", strconv.Itoa(n)); err != nil {
		return 0, err
	}
	return n, tx.Commit()
}
```
- [ ] Run the same command. Expected: `PASS: TestStoreSchemaAndCRUD`.
- [ ] **Commit.** Run detect-changes. Paths: `internal/tubewatch/store.go internal/tubewatch/store_test.go`. Subject: `feat(tubewatch): sqlite store with schema v1`.

### Task 3: Allowlisted strict fetcher

**Files:** Replace `internal/tubewatch/fetch.go`. Test: `internal/tubewatch/fetch_test.go`.

- [ ] **Write the failing test** `internal/tubewatch/fetch_test.go`:
```go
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
```
- [ ] Run `go test ./internal/tubewatch/ -run '(?i)(TestFetch)' -count=1 -v`. Expected: FAIL, `undefined: strictFetcher`.
- [ ] **Implement:** replace `internal/tubewatch/fetch.go` with:
```go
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
	for hop := 0; ; hop++ {
		res, next, err := f.once(ctx, u, limit, header, stop)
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
```
- [ ] Run the same command. Expected: `PASS: TestFetchAllowlistConsentAndLimits`.
- [ ] **Commit.** Run detect-changes. Paths: `internal/tubewatch/fetch.go internal/tubewatch/fetch_test.go`. Subject: `feat(tubewatch): allowlisted strict youtube fetcher`.

### Task 4: YouTube Atom feed parsing

**Files:** Create `internal/tubewatch/feed.go`. Test: `internal/tubewatch/feed_test.go`.

- [ ] **Write the failing test** `internal/tubewatch/feed_test.go`. Its fixture builder follows the spike entry shape and is reused by later tests.
```go
package tubewatch

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

type testEntry struct {
	id, title string
	short     bool
	published time.Time
}

func feedXML(channelID, title string, entries ...testEntry) string {
	var b strings.Builder
	fmt.Fprintf(&b, `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <link rel="self" href="http://www.youtube.com/feeds/videos.xml?channel_id=%[1]s"/>
 <id>yt:channel:%[1]s</id><yt:channelId>%[1]s</yt:channelId><title>%[2]s</title>
 <link rel="alternate" href="https://www.youtube.com/channel/%[1]s"/>
 <author><name>%[2]s</name><uri>https://www.youtube.com/channel/%[1]s</uri></author>
 <published>2015-03-01T10:00:00+00:00</published>
`, channelID, title)
	for _, e := range entries {
		link := "https://www.youtube.com/watch?v=" + e.id
		if e.short {
			link = "https://www.youtube.com/shorts/" + e.id
		}
		fmt.Fprintf(&b, ` <entry>
  <id>yt:video:%[1]s</id><yt:videoId>%[1]s</yt:videoId><yt:channelId>%[2]s</yt:channelId>
  <title>%[3]s</title><link rel="alternate" href="%[4]s"/>
  <author><name>%[5]s</name><uri>https://www.youtube.com/channel/%[2]s</uri></author>
  <published>%[6]s</published><updated>%[7]s</updated>
  <media:group><media:title>%[3]s</media:title>
   <media:content url="https://www.youtube.com/v/%[1]s?version=3" type="application/x-shockwave-flash" width="640" height="390"/>
   <media:thumbnail url="https://i4.ytimg.com/vi/%[1]s/hqdefault.jpg" width="480" height="360"/>
   <media:description>Description of %[3]s</media:description>
   <media:community><media:starRating count="10" average="5.00" min="1" max="5"/><media:statistics views="100"/></media:community>
  </media:group>
 </entry>
`, e.id, channelID, e.title, link, title, e.published.UTC().Format(time.RFC3339), e.published.Add(time.Hour).UTC().Format(time.RFC3339))
	}
	b.WriteString("</feed>\n")
	return b.String()
}

func TestFeedParsesNormalAndShortEntries(t *testing.T) {
	pub := time.Date(2026, 11, 28, 10, 0, 0, 0, time.UTC)
	feed, err := ParseFeed([]byte(feedXML(testChannel, "Example Channel",
		testEntry{id: vid(1), title: "Tom &amp; Jerry", published: pub},
		testEntry{id: vid(2), title: "A short", short: true, published: pub.Add(-time.Hour)},
		testEntry{id: "bad", title: "Invalid id", published: pub})))
	if err != nil || feed.ChannelID != testChannel || feed.Title != "Example Channel" || len(feed.Entries) != 2 {
		t.Fatalf("feed = %+v, %v", feed, err)
	}
	e := feed.Entries[0]
	if e.VideoID != vid(1) || e.Title != "Tom & Jerry" || e.IsShort || !e.Published.Equal(pub) || e.ChannelID != testChannel || e.Description != "Description of Tom & Jerry" || e.Author != "Example Channel" {
		t.Fatalf("entry = %+v", e)
	}
	if !feed.Entries[1].IsShort {
		t.Fatal("shorts link not detected")
	}
	if _, err := ParseFeed([]byte("<html><body>error</body></html>")); err == nil {
		t.Fatal("an HTML page parsed as a feed")
	}
}
```
- [ ] Run `go test ./internal/tubewatch/ -run '(?i)(TestFeed)' -count=1 -v`. Expected: FAIL, `undefined: ParseFeed`.
- [ ] **Implement** `internal/tubewatch/feed.go`:
```go
package tubewatch

import (
	"encoding/xml"
	"fmt"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"
)

type Feed struct {
	ChannelID string
	Title     string
	Entries   []FeedEntry
}

type FeedEntry struct {
	VideoID     string
	ChannelID   string
	Title       string
	Author      string
	Description string
	Published   time.Time
	Updated     time.Time
	IsShort     bool
}

type atomFeed struct {
	XMLName   xml.Name    `xml:"http://www.w3.org/2005/Atom feed"`
	ChannelID string      `xml:"http://www.youtube.com/xml/schemas/2015 channelId"`
	Title     string      `xml:"http://www.w3.org/2005/Atom title"`
	Entries   []atomEntry `xml:"http://www.w3.org/2005/Atom entry"`
}

type atomEntry struct {
	VideoID   string `xml:"http://www.youtube.com/xml/schemas/2015 videoId"`
	ChannelID string `xml:"http://www.youtube.com/xml/schemas/2015 channelId"`
	Title     string `xml:"http://www.w3.org/2005/Atom title"`
	Links     []struct {
		Rel  string `xml:"rel,attr"`
		Href string `xml:"href,attr"`
	} `xml:"http://www.w3.org/2005/Atom link"`
	Author struct {
		Name string `xml:"http://www.w3.org/2005/Atom name"`
	} `xml:"http://www.w3.org/2005/Atom author"`
	Published string `xml:"http://www.w3.org/2005/Atom published"`
	Updated   string `xml:"http://www.w3.org/2005/Atom updated"`
	Group     struct {
		Description string `xml:"http://search.yahoo.com/mrss/ description"`
	} `xml:"http://search.yahoo.com/mrss/ group"`
}

func channelFeedURL(id string) string {
	return "https://www.youtube.com/feeds/videos.xml?channel_id=" + id
}

func uploadsFeedURL(id string) string {
	return "https://www.youtube.com/feeds/videos.xml?playlist_id=UULF" + strings.TrimPrefix(id, "UC")
}

// ParseFeed reads a YouTube channel or playlist Atom feed. Entries without a valid video ID or date are dropped.
func ParseFeed(body []byte) (Feed, error) {
	var doc atomFeed
	if err := xml.Unmarshal(body, &doc); err != nil {
		return Feed{}, fmt.Errorf("parse youtube feed: %w", err)
	}
	feed := Feed{Title: cleanText(doc.Title, 200), Entries: []FeedEntry{}}
	if id := strings.TrimSpace(doc.ChannelID); ValidChannelID(id) {
		feed.ChannelID = id
	}
	for _, e := range doc.Entries {
		id := strings.TrimSpace(e.VideoID)
		published, updated := parseFeedTime(e.Published), parseFeedTime(e.Updated)
		if published.IsZero() {
			published = updated
		}
		if !ValidVideoID(id) || published.IsZero() {
			continue
		}
		entry := FeedEntry{VideoID: id, ChannelID: strings.TrimSpace(e.ChannelID), Title: cleanText(e.Title, 300), Author: cleanText(e.Author.Name, 200),
			Description: cleanText(e.Group.Description, MaxDescriptionRunes), Published: published, Updated: updated}
		if entry.Title == "" {
			entry.Title = id
		}
		for _, l := range e.Links {
			if l.Rel == "" || l.Rel == "alternate" {
				u, err := url.Parse(strings.TrimSpace(l.Href))
				entry.IsShort = err == nil && strings.HasPrefix(u.Path, "/shorts/")
				break
			}
		}
		feed.Entries = append(feed.Entries, entry)
	}
	return feed, nil
}

func parseFeedTime(s string) time.Time {
	t, err := time.Parse(time.RFC3339, strings.TrimSpace(s))
	if err != nil {
		return time.Time{}
	}
	return t.UTC()
}

func cleanText(s string, maxRunes int) string {
	s = strings.Map(func(r rune) rune {
		if r != '\n' && r != '\t' && (r < 0x20 || r == 0x7f) {
			return -1
		}
		return r
	}, strings.ToValidUTF8(s, ""))
	s = strings.TrimSpace(s)
	if utf8.RuneCountInString(s) > maxRunes {
		s = strings.TrimSpace(string([]rune(s)[:maxRunes]))
	}
	return s
}
```
- [ ] Run the same command. Expected: `PASS: TestFeedParsesNormalAndShortEntries`.
- [ ] **Commit.** Run detect-changes. Paths: `internal/tubewatch/feed.go internal/tubewatch/feed_test.go`. Subject: `feat(tubewatch): youtube atom feed parser`.

### Task 5: Channel resolver

**Files:** Create `internal/tubewatch/resolve.go`. Test: `internal/tubewatch/resolve_test.go`.

- [ ] **Write the failing test** `internal/tubewatch/resolve_test.go`. It defines the shared fake fetcher.
```go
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
```
- [ ] Run `go test ./internal/tubewatch/ -run '(?i)(TestResolve)' -count=1 -v`. Expected: FAIL, `undefined: inputKind`.
- [ ] **Implement** `internal/tubewatch/resolve.go`:
```go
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
```
- [ ] Run the same command. Expected: `PASS: TestResolveParseInputForms` and `PASS: TestResolveCanonicalScanConsentAndOEmbed`.
- [ ] **Commit.** Run detect-changes. Paths: `internal/tubewatch/resolve.go internal/tubewatch/resolve_test.go`. Subject: `feat(tubewatch): channel resolver with canonical scan, oembed and feed validation`.

### Task 6: Takeout import

**Files:** Create `internal/tubewatch/takeout.go`. Test: `internal/tubewatch/takeout_test.go`.

- [ ] **Write the failing test** `internal/tubewatch/takeout_test.go`:
```go
package tubewatch

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
)

func TestTakeoutGermanHeadersAndDuplicates(t *testing.T) {
	ctx := context.Background()
	st := openTestStore(t)
	now := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	existing := "UC" + strings.Repeat("c", 22)
	if err := st.InsertChannel(ctx, Channel{ID: existing, Title: "Old", Mode: ModeList, Status: ChannelOK, CreatedAt: now}, ""); err != nil {
		t.Fatal(err)
	}
	row := func(id, title string) string { return id + ",http://www.youtube.com/channel/" + id + "," + title + "\n" }
	csv := "\xef\xbb\xbfKanal-ID,Kanal-URL,Kanaltitel\n" + row(testChannel, "Erster Kanal") + row(testChannel2, `"Zweiter, Kanal"`) +
		row(testChannel, "Erster Kanal") + row(existing, "Old") + "kaputt,http://www.youtube.com/,Kaputt\n\n"
	res, err := importTakeout(ctx, st, strings.NewReader(csv), now)
	if err != nil || res.Added != 2 || res.Duplicates != 2 || res.Failed != 1 || len(res.Errors) != 1 || res.Errors[0].Row != 6 {
		t.Fatalf("result = %+v, %v", res, err)
	}
	first, _ := st.Channel(ctx, testChannel)
	second, _ := st.Channel(ctx, testChannel2)
	if first.Title != "Erster Kanal" || first.Status != ChannelPending || first.Mode != ModeList || second.Title != "Zweiter, Kanal" || !second.NextPollAt.After(first.NextPollAt) {
		t.Fatalf("channels = %+v / %+v", first, second)
	}
	if _, err := importTakeout(ctx, st, strings.NewReader("name,url\nfoo,bar\n"), now); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("no id column: %v", err)
	}
}
```
- [ ] Run `go test ./internal/tubewatch/ -run '(?i)(TestTakeout)' -count=1 -v`. Expected: FAIL, `undefined: importTakeout`.
- [ ] **Implement** `internal/tubewatch/takeout.go`:
```go
package tubewatch

import (
	"bytes"
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"
)

const (
	maxTakeoutBytes = 1 << 20
	maxTakeoutRows  = 5000
	importStagger   = 3 * time.Second
	maxImportErrors = 20
)

type takeoutRow struct {
	Row       int
	ChannelID string
	Title     string
}

// parseTakeout ignores header names (Takeout localizes them): the ID column is the one holding UC IDs,
// the title column the remaining non-URL text column. Row numbers count CSV records, header = 1.
func parseTakeout(r io.Reader) ([]takeoutRow, []ImportError, error) {
	data, err := io.ReadAll(io.LimitReader(r, maxTakeoutBytes+1))
	if err != nil {
		return nil, nil, fmt.Errorf("%w: read csv", ErrInvalidInput)
	}
	if len(data) > maxTakeoutBytes {
		return nil, nil, ErrTooLarge
	}
	cr := csv.NewReader(bytes.NewReader(bytes.TrimPrefix(data, []byte("\xef\xbb\xbf"))))
	cr.FieldsPerRecord, cr.LazyQuotes = -1, true
	records, err := cr.ReadAll()
	if err != nil {
		return nil, nil, fmt.Errorf("%w: csv: %v", ErrInvalidInput, err)
	}
	if len(records) > maxTakeoutRows+1 {
		return nil, nil, ErrTooLarge
	}
	idCol, titleCol := takeoutColumns(records)
	if idCol < 0 {
		return nil, nil, fmt.Errorf("%w: no channel id column", ErrInvalidInput)
	}
	var rows []takeoutRow
	var errs []ImportError
	for i, rec := range records {
		if strings.TrimSpace(strings.Join(rec, "")) == "" {
			continue
		}
		id := ""
		if idCol < len(rec) {
			id = strings.TrimSpace(rec[idCol])
		}
		if !ValidChannelID(id) {
			if i > 0 {
				errs = append(errs, ImportError{Row: i + 1, Reason: "invalid_channel_id"})
			}
			continue
		}
		title := ""
		if titleCol >= 0 && titleCol < len(rec) {
			title = cleanText(rec[titleCol], 200)
		}
		rows = append(rows, takeoutRow{Row: i + 1, ChannelID: id, Title: title})
	}
	return rows, errs, nil
}

func takeoutColumns(records [][]string) (int, int) {
	width := 0
	for _, rec := range records {
		width = max(width, len(rec))
	}
	ids, texts := make([]int, width), make([]int, width)
	for _, rec := range records {
		for c, v := range rec {
			switch v = strings.TrimSpace(v); {
			case ValidChannelID(v):
				ids[c]++
			case v != "" && !strings.Contains(v, "://"):
				texts[c]++
			}
		}
	}
	idCol, titleCol := -1, -1
	for c := range width {
		if ids[c] > 0 && (idCol < 0 || ids[c] > ids[idCol]) {
			idCol = c
		}
	}
	for c := range width {
		if c != idCol && texts[c] > 0 && (titleCol < 0 || texts[c] > texts[titleCol]) {
			titleCol = c
		}
	}
	return idCol, titleCol
}

func importTakeout(ctx context.Context, st *Store, r io.Reader, now time.Time) (ImportResult, error) {
	rows, rowErrs, err := parseTakeout(r)
	if err != nil {
		return ImportResult{}, err
	}
	res := ImportResult{Failed: len(rowErrs), Errors: rowErrs}
	seen := map[string]bool{}
	for _, row := range rows {
		if err := ctx.Err(); err != nil {
			return res, err
		}
		if seen[row.ChannelID] {
			res.Duplicates++
			continue
		}
		seen[row.ChannelID] = true
		title := row.Title
		if title == "" {
			title = row.ChannelID
		}
		ch := Channel{ID: row.ChannelID, Title: title, Mode: ModeList, Status: ChannelPending, NextPollAt: now.Add(time.Duration(res.Added) * importStagger), CreatedAt: now}
		switch err := st.InsertChannel(ctx, ch, ""); {
		case errors.Is(err, ErrDuplicate):
			res.Duplicates++
		case err != nil:
			res.Failed++
			res.Errors = append(res.Errors, ImportError{Row: row.Row, Reason: "store_failed"})
		default:
			res.Added++
		}
	}
	if len(res.Errors) > maxImportErrors {
		res.Errors = res.Errors[:maxImportErrors]
	}
	return res, nil
}
```
- [ ] Run the same command. Expected: `PASS: TestTakeoutGermanHeadersAndDuplicates`.
- [ ] **Commit.** Run detect-changes. Paths: `internal/tubewatch/takeout.go internal/tubewatch/takeout_test.go`. Subject: `feat(tubewatch): google takeout subscriptions import`.

### Task 7: Thumbnail and avatar cache

**Files:** Create `internal/tubewatch/thumbs.go`. Test: `internal/tubewatch/thumbs_test.go`.

- [ ] **Write the failing test** `internal/tubewatch/thumbs_test.go`:
```go
package tubewatch

import (
	"context"
	"errors"
	"log/slog"
	"path/filepath"
	"strings"
	"testing"
)

var testJPEG = "\xff\xd8\xff\xe0" + strings.Repeat("j", 64)

func TestThumbsCacheTypeAndSizeChecks(t *testing.T) {
	ctx := context.Background()
	f := newFakeFetcher()
	c := &thumbCache{dir: filepath.Join(t.TempDir(), "thumbs"), fetch: f, log: slog.Default()}
	f.set(thumbURL(vid(1)), fakePage{body: testJPEG, ctype: "image/jpeg"})
	f.set(thumbURL(vid(2)), fakePage{body: "<html>no</html>", ctype: "text/html"})
	f.set(thumbURL(vid(3)), fakePage{body: strings.Repeat("x", int(ImageLimit)+1), ctype: "image/jpeg"})
	for i := 0; i < 2; i++ {
		if data, ct, err := c.get(ctx, c.videoFile(vid(1)), thumbURL(vid(1))); err != nil || ct != "image/jpeg" || string(data) != testJPEG {
			t.Fatalf("thumb: %q %v", ct, err)
		}
	}
	if f.count(thumbURL(vid(1))) != 1 {
		t.Fatal("second read did not come from the disk cache")
	}
	if _, _, err := c.get(ctx, c.videoFile(vid(2)), thumbURL(vid(2))); !errors.Is(err, ErrNotFound) {
		t.Fatalf("non-image: %v", err)
	}
	if _, _, err := c.get(ctx, c.videoFile(vid(3)), thumbURL(vid(3))); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("too large: %v", err)
	}
	c.removeVideos([]string{vid(1)})
	if _, _, err := c.get(ctx, c.videoFile(vid(1)), thumbURL(vid(1))); err != nil || f.count(thumbURL(vid(1))) != 2 {
		t.Fatal("removed thumbnail was not fetched again")
	}
}
```
- [ ] Run `go test ./internal/tubewatch/ -run '(?i)(TestThumbs)' -count=1 -v`. Expected: FAIL, `undefined: thumbCache`.
- [ ] **Implement** `internal/tubewatch/thumbs.go`:
```go
package tubewatch

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"os"
	"path/filepath"
)

var imageTypes = map[string]bool{"image/jpeg": true, "image/png": true, "image/webp": true}

type thumbCache struct {
	dir   string
	fetch Fetcher
	log   *slog.Logger
}

func thumbURL(videoID string) string { return "https://i.ytimg.com/vi/" + videoID + "/mqdefault.jpg" }

func (c *thumbCache) file(prefix, id string) string {
	if c.dir == "" {
		return ""
	}
	return filepath.Join(c.dir, prefix+id)
}

func (c *thumbCache) videoFile(id string) string  { return c.file("v_", id) }
func (c *thumbCache) avatarFile(id string) string { return c.file("c_", id) }

func (c *thumbCache) removeVideos(ids []string) {
	for _, id := range ids {
		if f := c.videoFile(id); f != "" {
			_ = os.Remove(f)
		}
	}
}

func (c *thumbCache) removeAvatar(id string) {
	if f := c.avatarFile(id); f != "" {
		_ = os.Remove(f)
	}
}

func sniffImage(data []byte) string {
	if ct := http.DetectContentType(data); imageTypes[ct] {
		return ct
	}
	return ""
}

// get serves file when it holds a valid image, else fetches src (allowlisted hosts only) and caches it.
func (c *thumbCache) get(ctx context.Context, file, src string) ([]byte, string, error) {
	if file != "" {
		if f, err := os.Open(file); err == nil {
			data, rerr := io.ReadAll(io.LimitReader(f, ImageLimit+1))
			f.Close()
			if ct := sniffImage(data); rerr == nil && ct != "" && int64(len(data)) <= ImageLimit {
				return data, ct, nil
			}
			_ = os.Remove(file)
		}
	}
	res, err := c.fetch.Get(ctx, src, ImageLimit, nil, nil)
	switch {
	case errors.Is(err, ErrTooLarge):
		return nil, "", ErrTooLarge
	case err != nil:
		return nil, "", fmt.Errorf("%w: image fetch failed", ErrNotFound)
	case res.Status == http.StatusTooManyRequests:
		return nil, "", ErrRateLimited
	case res.Status != http.StatusOK:
		return nil, "", fmt.Errorf("%w: image http %d", ErrNotFound, res.Status)
	}
	declared, _, _ := mime.ParseMediaType(res.ContentType)
	ct := sniffImage(res.Body)
	if ct == "" || !imageTypes[declared] {
		return nil, "", fmt.Errorf("%w: not an image", ErrNotFound)
	}
	if file != "" {
		if err := writeAtomic(file, res.Body); err != nil && c.log != nil {
			c.log.Warn("[TubeWatch] Image cache write failed", "error", err)
		}
	}
	return res.Body, ct, nil
}

func writeAtomic(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".tw-*")
	if err != nil {
		return err
	}
	name := tmp.Name()
	_, werr := tmp.Write(data)
	if cerr := tmp.Close(); werr == nil {
		werr = cerr
	}
	if werr == nil {
		werr = os.Rename(name, path)
	}
	if werr != nil {
		_ = os.Remove(name)
	}
	return werr
}
```
- [ ] Run the same command. Expected: `PASS: TestThumbsCacheTypeAndSizeChecks`.
- [ ] **Commit.** Run detect-changes. Paths: `internal/tubewatch/thumbs.go internal/tubewatch/thumbs_test.go`. Subject: `feat(tubewatch): thumbnail and avatar disk cache`.

### Task 8: Poller

**Files:** Create `internal/tubewatch/poller.go`. Test: `internal/tubewatch/poller_test.go`.

- [ ] **Write the failing test** `internal/tubewatch/poller_test.go`:
```go
package tubewatch

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"
)

type testClock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *testClock) now() time.Time      { c.mu.Lock(); defer c.mu.Unlock(); return c.t }
func (c *testClock) set(t time.Time)     { c.mu.Lock(); c.t = t; c.mu.Unlock() }
func (c *testClock) add(d time.Duration) { c.set(c.now().Add(d)) }

func newTestPoller(t *testing.T, f Fetcher, clock *testClock, notify NotifyFunc) (*poller, *Store) {
	t.Helper()
	st := openTestStore(t)
	thumbs := &thumbCache{dir: filepath.Join(t.TempDir(), "thumbs"), fetch: f, log: slog.Default()}
	return &poller{store: st, fetch: f, rv: &resolver{fetch: f}, thumbs: thumbs, now: clock.now, policy: func() Policy { return Policy{Enabled: true} },
		lang: func() string { return "en" }, notify: notify, log: slog.Default(), wake: make(chan struct{}, 1)}, st
}

func TestPollerSeedNewNotifyAndSummarize(t *testing.T) {
	ctx := context.Background()
	start := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	clock := &testClock{t: start}
	f := newFakeFetcher()
	var notes []Notification
	p, st := newTestPoller(t, f, clock, func(_ context.Context, n Notification) { notes = append(notes, n) })
	if err := st.SaveSettings(ctx, Settings{PollMinutes: 30, DeliveryChannel: "telegram"}); err != nil {
		t.Fatal(err)
	}
	for _, c := range []Channel{{ID: testChannel, Title: "Sum", Mode: ModeSummarize, Status: ChannelPending}, {ID: testChannel2, Title: "Note", Mode: ModeNotify, Status: ChannelPending}} {
		if err := st.InsertChannel(ctx, c, ""); err != nil {
			t.Fatal(err)
		}
	}
	old := testEntry{id: vid(1), title: "Old", published: start.Add(-48 * time.Hour)}
	ancient := testEntry{id: vid(9), title: "Ancient", published: start.Add(-100 * 24 * time.Hour)}
	f.set(uploadsFeedURL(testChannel), fakePage{body: feedXML(testChannel, "Sum", old, ancient)})
	f.set(uploadsFeedURL(testChannel2), fakePage{status: http.StatusNotFound})
	f.set(channelFeedURL(testChannel2), fakePage{body: feedXML(testChannel2, "Note", testEntry{id: vid(5), title: "Seeded", published: start})})
	if n, err := p.pass(ctx); err != nil || n != 2 {
		t.Fatalf("seed pass = %d, %v", n, err)
	}
	if v, err := st.Video(ctx, vid(1)); err != nil || !v.Seen || !v.Seeded || v.Job != nil {
		t.Fatalf("seeded video = %+v, %v", v, err)
	}
	if _, err := st.Video(ctx, vid(9)); !errors.Is(err, ErrNotListed) {
		t.Fatal("an entry older than the retention window was stored")
	}
	ch, _ := st.Channel(ctx, testChannel)
	if ch.Status != ChannelOK || !ch.NextPollAt.After(start) || ch.NextPollAt.After(start.Add(30*time.Minute)) || f.count(channelFeedURL(testChannel)) != 0 || len(notes) != 0 {
		t.Fatalf("after seed: %+v, notes %v", ch, notes)
	}
	if n, _ := p.pass(ctx); n != 0 {
		t.Fatal("a channel was polled before it was due")
	}
	clock.add(31 * time.Minute)
	now := clock.now()
	f.set(uploadsFeedURL(testChannel), fakePage{body: feedXML(testChannel, "Sum", testEntry{id: vid(2), title: "Fresh", published: now.Add(-time.Minute)}, old)})
	f.set(channelFeedURL(testChannel2), fakePage{body: feedXML(testChannel2, "Note",
		testEntry{id: vid(6), title: "New video", published: now}, testEntry{id: vid(7), title: "New short", short: true, published: now})})
	if n, err := p.pass(ctx); err != nil || n != 2 {
		t.Fatalf("second pass = %d, %v", n, err)
	}
	if v, _ := st.Video(ctx, vid(2)); v.Seen || v.Job == nil || v.Job.State != JobQueued || !v.Job.NextRunAt.Equal(now.Add(SummaryDelay)) {
		t.Fatalf("summarize video = %+v", v)
	}
	if v, _ := st.Video(ctx, vid(6)); v.Seen || v.Job == nil || v.Job.Source != SourceNotify || v.Job.State != JobDone || v.Job.Delivery != DeliveryPending {
		t.Fatalf("notify video = %+v", v)
	}
	if _, err := st.Video(ctx, vid(7)); !errors.Is(err, ErrNotListed) {
		t.Fatal("a short was stored for a channel without shorts")
	}
	if len(notes) != 1 || notes[0].Kind != "new_video" || notes[0].VideoID != vid(6) || notes[0].Title != "Note" || notes[0].Body != "New video" {
		t.Fatalf("notes = %+v", notes)
	}
}

func TestPollerBackoffPauseAndRetention(t *testing.T) {
	ctx := context.Background()
	start := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	clock := &testClock{t: start}
	f := newFakeFetcher()
	p, st := newTestPoller(t, f, clock, nil)
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "Gone", Mode: ModeList, Status: ChannelOK, IncludeShorts: true}, ""); err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= 4; i++ {
		if _, err := p.pass(ctx); err != nil {
			t.Fatal(err)
		}
		ch, _ := st.Channel(ctx, testChannel)
		now := clock.now()
		if ch.Failures != i || ch.LastError != "not_found" ||
			(i < 3 && (ch.Status != ChannelOK || ch.NextPollAt.After(now.Add(30*time.Minute)))) ||
			(i == 3 && (ch.Status != ChannelError || !ch.NextPollAt.Equal(now.Add(time.Hour)))) ||
			(i == 4 && !ch.NextPollAt.Equal(now.Add(2*time.Hour))) {
			t.Fatalf("failure %d: %+v", i, ch)
		}
		clock.set(ch.NextPollAt)
	}
	if backoff(30*time.Minute, 12) != 24*time.Hour {
		t.Fatal("backoff is not capped at 24 h")
	}
	if err := st.InsertChannel(ctx, Channel{ID: testChannel2, Title: "Busy", Mode: ModeList, Status: ChannelOK, IncludeShorts: true}, ""); err != nil {
		t.Fatal(err)
	}
	f.set(channelFeedURL(testChannel2), fakePage{status: http.StatusTooManyRequests})
	if _, err := p.pass(ctx); err != nil {
		t.Fatal(err)
	}
	pause, _ := st.Pause(ctx)
	if pause == nil || pause.Reason != "rate_limited" || !pause.Until.Equal(clock.now().Add(time.Hour)) {
		t.Fatalf("pause = %+v", pause)
	}
	calls := len(f.calls)
	if n, _ := p.pass(ctx); n != 0 || len(f.calls) != calls {
		t.Fatal("polling continued during the global pause")
	}
	clock.add(61 * time.Minute)
	f.set(channelFeedURL(testChannel2), fakePage{status: http.StatusServiceUnavailable})
	if _, err := p.pass(ctx); err != nil {
		t.Fatal(err)
	}
	if pause, _ = st.Pause(ctx); pause == nil || pause.Reason != "server_error" {
		t.Fatalf("pause after 503 = %+v", pause)
	}
	if ch, _ := st.Channel(ctx, testChannel2); ch.Failures != 0 {
		t.Fatal("a global pause counted as a channel failure")
	}
	now := clock.now()
	for i := 1; i <= 55; i++ {
		if _, err := st.InsertVideo(ctx, Video{ID: vid(i), ChannelID: testChannel, Title: "v", PublishedAt: now.Add(-time.Duration(i) * time.Hour), DetectedAt: now}); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := st.InsertVideo(ctx, Video{ID: vid(60), ChannelID: testChannel, Title: "old", PublishedAt: now.Add(-91 * 24 * time.Hour), DetectedAt: now}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.InsertJob(ctx, Job{VideoID: vid(55), State: JobDone}); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{vid(1), vid(55), vid(60)} {
		if err := writeAtomic(p.thumbs.videoFile(id), []byte(testJPEG)); err != nil {
			t.Fatal(err)
		}
	}
	if err := p.prune(ctx, testChannel, now); err != nil {
		t.Fatal(err)
	}
	if c, _ := st.Counts(ctx); c.All != 50 {
		t.Fatalf("kept %d videos", c.All)
	}
	if _, err := os.Stat(p.thumbs.videoFile(vid(1))); err != nil {
		t.Fatal("kept video lost its thumbnail")
	}
	for _, id := range []string{vid(55), vid(60)} {
		if _, err := os.Stat(p.thumbs.videoFile(id)); !os.IsNotExist(err) {
			t.Fatalf("thumbnail of pruned %s kept", id)
		}
	}
	if _, err := st.Job(ctx, vid(55)); !errors.Is(err, ErrNotFound) {
		t.Fatal("job of a pruned video kept")
	}
}
```
- [ ] Run `go test ./internal/tubewatch/ -run '(?i)(TestPoller)' -count=1 -v`. Expected: FAIL, `undefined: poller`.
- [ ] **Implement** `internal/tubewatch/poller.go`:
```go
package tubewatch

import (
	"context"
	"errors"
	"hash/fnv"
	"log/slog"
	"net/http"
	"time"
)

const (
	pollTick       = 30 * time.Second
	pollBatch      = 20
	pollMaxPerPass = 200
	maxBackoff     = 24 * time.Hour
	rateLimitPause = time.Hour
	serverErrPause = 15 * time.Minute
	errorThreshold = 3
)

type poller struct {
	store  *Store
	fetch  Fetcher
	rv     *resolver
	thumbs *thumbCache
	now    func() time.Time
	policy func() Policy
	lang   func() string
	notify NotifyFunc
	log    *slog.Logger
	wake   chan struct{}
	gap    time.Duration
}

type feedOutcome struct {
	feed  Feed
	pause *Pause
	code  string
}

func (p *poller) run(ctx context.Context) {
	ticker := time.NewTicker(pollTick)
	defer ticker.Stop()
	for {
		if _, err := p.pass(ctx); err != nil && ctx.Err() == nil {
			p.log.Warn("[TubeWatch] Poll pass failed", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		case <-p.wake:
		}
	}
}

func (p *poller) kick() {
	select {
	case p.wake <- struct{}{}:
	default:
	}
}

// pass polls every due channel (oldest first) until none is due, a global pause starts or the cap is reached.
func (p *poller) pass(ctx context.Context) (int, error) {
	if !p.policy().Enabled {
		return 0, nil
	}
	polled := 0
	for polled < pollMaxPerPass {
		now := p.now()
		pause, err := p.store.Pause(ctx)
		if err != nil {
			return polled, err
		}
		if pause != nil {
			if now.Before(pause.Until) {
				return polled, nil
			}
			if err := p.store.ClearPause(ctx); err != nil {
				return polled, err
			}
		}
		due, err := p.store.DueChannels(ctx, now, pollBatch)
		if err != nil || len(due) == 0 {
			return polled, err
		}
		settings, err := p.store.EffectiveSettings(ctx, p.lang())
		if err != nil {
			return polled, err
		}
		for _, ch := range due {
			if err := ctx.Err(); err != nil {
				return polled, err
			}
			paused, err := p.pollChannel(ctx, ch, settings, p.now())
			polled++
			if err != nil || paused {
				return polled, err
			}
			if p.gap > 0 && !sleepCtx(ctx, p.gap) {
				return polled, ctx.Err()
			}
		}
	}
	return polled, nil
}

func (p *poller) pollChannel(ctx context.Context, ch Channel, st Settings, now time.Time) (bool, error) {
	interval := time.Duration(st.PollMinutes) * time.Minute
	out := p.fetchChannelFeed(ctx, ch)
	if out.pause != nil {
		return true, p.store.SetPause(ctx, *out.pause)
	}
	ch.LastPolledAt = now
	if out.code != "" {
		ch.Failures++
		ch.LastError, ch.NextPollAt = out.code, nextSlot(ch.ID, now, interval)
		if ch.Failures >= errorThreshold {
			ch.Status, ch.NextPollAt = ChannelError, now.Add(backoff(interval, ch.Failures))
		}
		return false, p.store.SaveChannelPoll(ctx, ch)
	}
	seeding := ch.Status == ChannelPending
	known, err := p.store.KnownVideoIDs(ctx, ch.ID)
	if err != nil {
		return false, err
	}
	cutoff := now.Add(-RetentionAge)
	for _, e := range out.feed.Entries {
		if known[e.VideoID] || e.Published.Before(cutoff) || (e.IsShort && !ch.IncludeShorts) {
			continue
		}
		v := Video{ID: e.VideoID, ChannelID: ch.ID, Title: e.Title, Description: e.Description, PublishedAt: e.Published, DetectedAt: now, IsShort: e.IsShort, Seen: seeding, Seeded: seeding}
		inserted, err := p.store.InsertVideo(ctx, v)
		if err != nil {
			return false, err
		}
		if inserted && !seeding {
			if err := p.onNewVideo(ctx, ch, v, st, now); err != nil {
				return false, err
			}
		}
	}
	if seeding && !ch.HasAvatar {
		p.backfillAvatar(ctx, ch.ID)
	}
	ch.Status, ch.Failures, ch.LastError, ch.NextPollAt = ChannelOK, 0, "", nextSlot(ch.ID, now, interval)
	if err := p.store.SaveChannelPoll(ctx, ch); err != nil {
		return false, err
	}
	return false, p.prune(ctx, ch.ID, now)
}

func (p *poller) onNewVideo(ctx context.Context, ch Channel, v Video, st Settings, now time.Time) error {
	var err error
	switch ch.Mode {
	case ModeNotify:
		if p.notify != nil {
			p.notify(ctx, Notification{Kind: "new_video", Title: cleanText(ch.Title, 80), Body: cleanText(v.Title, 200), VideoID: v.ID, ChannelID: ch.ID})
		}
		if st.DeliveryChannel != "" {
			_, err = p.store.InsertJob(ctx, Job{VideoID: v.ID, State: JobDone, Source: SourceNotify, Delivery: DeliveryPending, NextRunAt: now, CreatedAt: now, UpdatedAt: now})
		}
	case ModeSummarize:
		_, err = p.store.InsertJob(ctx, Job{VideoID: v.ID, State: JobQueued, NextRunAt: v.DetectedAt.Add(SummaryDelay), CreatedAt: now, UpdatedAt: now})
	}
	return err
}

func (p *poller) fetchChannelFeed(ctx context.Context, ch Channel) feedOutcome {
	if !ch.IncludeShorts {
		if out := p.fetchFeed(ctx, uploadsFeedURL(ch.ID)); out.code == "" || out.pause != nil {
			return out
		}
	}
	return p.fetchFeed(ctx, channelFeedURL(ch.ID))
}

func (p *poller) fetchFeed(ctx context.Context, feedURL string) feedOutcome {
	res, err := p.fetch.Get(ctx, feedURL, FeedLimit, nil, nil)
	switch {
	case errors.Is(err, ErrConsentRequired):
		return feedOutcome{code: "consent_required"}
	case err != nil:
		return feedOutcome{code: "unavailable"}
	case res.Status == http.StatusTooManyRequests:
		return feedOutcome{pause: &Pause{Until: p.now().Add(rateLimitPause), Reason: "rate_limited"}}
	case res.Status >= 500:
		return feedOutcome{pause: &Pause{Until: p.now().Add(serverErrPause), Reason: "server_error"}}
	case res.Status == http.StatusNotFound || res.Status == http.StatusGone:
		return feedOutcome{code: "not_found"}
	case res.Status != http.StatusOK:
		return feedOutcome{code: "unavailable"}
	}
	feed, err := ParseFeed(res.Body)
	if err != nil {
		return feedOutcome{code: "unavailable"}
	}
	return feedOutcome{feed: feed}
}

func (p *poller) backfillAvatar(ctx context.Context, id string) {
	if p.rv == nil {
		return
	}
	r, err := p.rv.scanChannelPage(ctx, ChannelURL(id))
	if err != nil || r.ID != id || r.AvatarURL == "" {
		return
	}
	if err := p.store.SetAvatarURL(ctx, id, r.AvatarURL); err != nil {
		p.log.Warn("[TubeWatch] Avatar backfill failed", "channel", id, "error", err)
	}
}

func (p *poller) prune(ctx context.Context, channelID string, now time.Time) error {
	ids, err := p.store.PruneVideos(ctx, channelID, RetentionPerChannel, now.Add(-RetentionAge))
	if err == nil {
		p.thumbs.removeVideos(ids)
	}
	return err
}

// nextSlot spreads channels over the interval: each channel has a fixed phase derived from its ID.
func nextSlot(id string, now time.Time, interval time.Duration) time.Time {
	sec := int64(interval / time.Second)
	if sec <= 0 {
		sec = DefaultPollMinutes * 60
	}
	h := fnv.New32a()
	_, _ = h.Write([]byte(id))
	phase, n := int64(h.Sum32())%sec, now.Unix()
	return time.Unix(n-((n-phase)%sec+sec)%sec+sec, 0).UTC()
}

func backoff(interval time.Duration, failures int) time.Duration {
	d := interval
	for i := errorThreshold - 1; i < failures && d < maxBackoff; i++ {
		d *= 2
	}
	return min(d, maxBackoff)
}

func sleepCtx(ctx context.Context, d time.Duration) bool {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-t.C:
		return true
	}
}
```
- [ ] Run the same command. Expected: `PASS: TestPollerSeedNewNotifyAndSummarize`, `PASS: TestPollerBackoffPauseAndRetention`.
- [ ] **Commit.** Run detect-changes. Paths: `internal/tubewatch/poller.go internal/tubewatch/poller_test.go`. Subject: `feat(tubewatch): poller with seeding, backoff, global pause and retention`.

### Task 9: Service

**Files:** Create `internal/tubewatch/service.go`. Test: `internal/tubewatch/service_test.go`.

- [ ] **Write the failing test** `internal/tubewatch/service_test.go`:
```go
package tubewatch

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

func ptr[T any](v T) *T { return &v }

func TestServicePolicySettingsAndActions(t *testing.T) {
	ctx := context.Background()
	clock := &testClock{t: time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)}
	f := newFakeFetcher()
	f.set("https://www.youtube.com/@example", fakePage{body: `<link rel="canonical" href="https://www.youtube.com/channel/` + testChannel + `"><meta property="og:title" content="Example"><meta property="og:image" content="https://yt3.ggpht.com/av=s88-c">`})
	f.set(channelFeedURL(testChannel), fakePage{body: feedXML(testChannel, "Example")})
	f.set("https://yt3.ggpht.com/av=s176-c", fakePage{body: testJPEG, ctype: "image/jpeg"})
	var mu sync.Mutex
	policy := Policy{Enabled: true}
	setPolicy := func(p Policy) { mu.Lock(); policy = p; mu.Unlock() }
	dir := t.TempDir()
	svc, err := New(Options{Path: filepath.Join(dir, "tubewatch.db"), ThumbDir: filepath.Join(dir, "thumbs"), Fetcher: f, Now: clock.now,
		Policy:          func() Policy { mu.Lock(); defer mu.Unlock(); return policy },
		Capabilities:    func(context.Context) Capabilities { return Capabilities{DeliveryChannels: []string{"telegram", "email"}, EmailAccounts: []EmailAccountOption{{ID: "acct", Label: "Mail"}}} },
		DefaultLanguage: func() string { return "de" }})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = svc.Close() })
	if p, err := svc.Resolve(ctx, "@example"); err != nil || p.ID != testChannel || !p.HasAvatar || p.Exists {
		t.Fatalf("preview = %+v, %v", p, err)
	}
	if _, ct, err := svc.Avatar(ctx, testChannel); err != nil || ct != "image/jpeg" {
		t.Fatalf("preview avatar: %v", err)
	}
	ch, err := svc.AddChannel(ctx, AddChannelRequest{Input: "@example", Mode: ModeNotify})
	if err != nil || ch.Status != ChannelPending || ch.Mode != ModeNotify || ch.Handle != "@example" || !ch.HasAvatar {
		t.Fatalf("add = %+v, %v", ch, err)
	}
	if _, err := svc.AddChannel(ctx, AddChannelRequest{Input: testChannel}); !errors.Is(err, ErrDuplicate) {
		t.Fatalf("duplicate add: %v", err)
	}
	if err := svc.Store().SaveChannelPoll(ctx, Channel{ID: testChannel, Status: ChannelOK, NextPollAt: clock.now().Add(time.Hour)}); err != nil {
		t.Fatal(err)
	}
	if up, err := svc.UpdateChannel(ctx, testChannel, ChannelPatch{IncludeShorts: ptr(true)}); err != nil || !up.IncludeShorts || up.Status != ChannelPending || up.NextPollAt.After(clock.now()) {
		t.Fatalf("shorts toggle = %+v, %v", up, err)
	}
	if _, err := svc.Store().InsertVideo(ctx, Video{ID: vid(1), ChannelID: testChannel, Title: "One", PublishedAt: clock.now(), DetectedAt: clock.now()}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Store().InsertJob(ctx, Job{VideoID: vid(1), State: JobDone, Source: SourceNotify, Delivery: DeliveryPending}); err != nil {
		t.Fatal(err)
	}
	if job, err := svc.RequestSummary(ctx, vid(1)); err != nil || job.State != JobQueued || !job.Manual || job.Source != "" || job.Delivery != DeliveryNone || !job.NextRunAt.Equal(clock.now()) {
		t.Fatalf("manual summary = %+v, %v", job, err)
	}
	if _, err := svc.RequestSummary(ctx, vid(2)); !errors.Is(err, ErrNotListed) {
		t.Fatalf("unknown video: %v", err)
	}
	if _, _, err := svc.Thumbnail(ctx, vid(2)); !errors.Is(err, ErrNotListed) || f.count(thumbURL(vid(2))) != 0 {
		t.Fatalf("unlisted thumbnail: %v", err)
	}
	if st, _ := svc.Settings(ctx); st.SummaryLanguage != "de" || st.PollMinutes != 30 {
		t.Fatalf("default settings = %+v", st)
	}
	got, err := svc.UpdateSettings(ctx, Settings{PollMinutes: 5, DeliveryChannel: "email", EmailAccountID: "acct", EmailTo: "me@example.org"})
	if err != nil || got.PollMinutes != 10 || got.SummaryLanguage != "de" || got.EmailTo != "me@example.org" {
		t.Fatalf("settings = %+v, %v", got, err)
	}
	for _, bad := range []Settings{{SummaryLanguage: "xx"}, {DeliveryChannel: "discord"}, {DeliveryChannel: "email", EmailAccountID: "other", EmailTo: "me@example.org"}, {DeliveryChannel: "email", EmailAccountID: "acct", EmailTo: "Me <me@example.org>"}} {
		if _, err := svc.UpdateSettings(ctx, bad); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("%+v accepted: %v", bad, err)
		}
	}
	csv := "Channel Id,Channel Url,Channel Title\n" + testChannel + ",https://www.youtube.com/channel/" + testChannel + ",Example\n" +
		testChannel2 + ",https://www.youtube.com/channel/" + testChannel2 + ",Two\n"
	if res, err := svc.ImportTakeout(ctx, strings.NewReader(csv)); err != nil || res.Added != 1 || res.Duplicates != 1 {
		t.Fatalf("import = %+v, %v", res, err)
	}
	if n, err := svc.CheckNow(ctx); err != nil || n != 2 {
		t.Fatalf("check now = %d, %v", n, err)
	}
	setPolicy(Policy{Enabled: true, ReadOnly: true})
	for name, fn := range map[string]func() error{
		"add":       func() error { _, err := svc.AddChannel(ctx, AddChannelRequest{Input: "@example"}); return err },
		"import":    func() error { _, err := svc.ImportTakeout(ctx, strings.NewReader(csv)); return err },
		"update":    func() error { _, err := svc.UpdateChannel(ctx, testChannel, ChannelPatch{}); return err },
		"remove":    func() error { return svc.RemoveChannel(ctx, testChannel) },
		"seen":      func() error { return svc.MarkSeen(ctx, vid(1)) },
		"seen-all":  func() error { _, err := svc.MarkAllSeen(ctx, ""); return err },
		"summarize": func() error { _, err := svc.RequestSummary(ctx, vid(1)); return err },
		"check-now": func() error { _, err := svc.CheckNow(ctx); return err },
		"settings":  func() error { _, err := svc.UpdateSettings(ctx, Settings{}); return err },
	} {
		if err := fn(); !errors.Is(err, ErrReadOnly) {
			t.Fatalf("%s in read-only: %v", name, err)
		}
	}
	if st, err := svc.State(ctx); err != nil || !st.ReadOnly || len(st.Channels) != 2 || st.Counts.All != 1 {
		t.Fatalf("read-only state = %+v, %v", st, err)
	}
	setPolicy(Policy{})
	if _, err := svc.State(ctx); !errors.Is(err, ErrDisabled) {
		t.Fatalf("disabled state: %v", err)
	}
	setPolicy(Policy{Enabled: true})
	if err := svc.RemoveChannel(ctx, testChannel); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Store().Channel(ctx, testChannel); !errors.Is(err, ErrNotFound) {
		t.Fatal("channel survived removal")
	}
}
```
- [ ] Run `go test ./internal/tubewatch/ -run '(?i)(TestService)' -count=1 -v`. Expected: FAIL, `undefined: New`.
- [ ] **Implement** `internal/tubewatch/service.go`:
```go
package tubewatch

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/mail"
	"slices"
	"strings"
	"sync"
	"time"
)

const previewTTL = 15 * time.Minute

type preview struct {
	avatarURL string
	at        time.Time
}

type Service struct {
	opts       Options
	store      *Store
	resolver   *resolver
	thumbs     *thumbCache
	poller     *poller
	now        func() time.Time
	log        *slog.Logger
	workerWake chan struct{}

	mu       sync.Mutex
	previews map[string]preview
	cancel   context.CancelFunc
	started  bool
	closed   bool
	wg       sync.WaitGroup
}

func New(opts Options) (*Service, error) {
	if strings.TrimSpace(opts.Path) == "" {
		return nil, fmt.Errorf("%w: database path is required", ErrInvalidInput)
	}
	store, err := OpenStore(opts.Path)
	if err != nil {
		return nil, err
	}
	if opts.Fetcher == nil {
		opts.Fetcher = NewFetcher()
	}
	if opts.Now == nil {
		opts.Now = time.Now
	}
	if opts.Logger == nil {
		opts.Logger = slog.Default()
	}
	if opts.Policy == nil {
		opts.Policy = func() Policy { return Policy{Enabled: true} }
	}
	if opts.DefaultLanguage == nil {
		opts.DefaultLanguage = func() string { return "en" }
	}
	rv := &resolver{fetch: opts.Fetcher, fallback: opts.ResolveFallback}
	thumbs := &thumbCache{dir: opts.ThumbDir, fetch: opts.Fetcher, log: opts.Logger}
	s := &Service{opts: opts, store: store, resolver: rv, thumbs: thumbs, now: opts.Now, log: opts.Logger, workerWake: make(chan struct{}, 1), previews: map[string]preview{}}
	s.poller = &poller{store: store, fetch: opts.Fetcher, rv: rv, thumbs: thumbs, now: opts.Now, policy: opts.Policy, lang: opts.DefaultLanguage,
		notify: opts.Notify, log: opts.Logger, wake: make(chan struct{}, 1), gap: time.Second}
	return s, nil
}

// Start launches the poller on ctx. Plan C starts its job worker here as well.
func (s *Service) Start(ctx context.Context) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.started || s.closed {
		return
	}
	s.started = true
	ctx, s.cancel = context.WithCancel(ctx)
	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		s.poller.run(ctx)
	}()
}

func (s *Service) Close() error {
	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return nil
	}
	s.closed = true
	cancel := s.cancel
	s.mu.Unlock()
	if cancel != nil {
		cancel()
	}
	s.wg.Wait()
	return s.store.Close()
}

func (s *Service) Store() *Store { return s.store }

func (s *Service) checkEnabled() error {
	if !s.opts.Policy().Enabled {
		return ErrDisabled
	}
	return nil
}

func (s *Service) checkWrite() error {
	p := s.opts.Policy()
	if !p.Enabled {
		return ErrDisabled
	}
	if p.ReadOnly {
		return ErrReadOnly
	}
	return nil
}

func (s *Service) wakeWorker() {
	select {
	case s.workerWake <- struct{}{}:
	default:
	}
}

func (s *Service) loadSettings(ctx context.Context) (Settings, error) {
	return s.store.EffectiveSettings(ctx, s.opts.DefaultLanguage())
}

func (s *Service) capabilities(ctx context.Context) Capabilities {
	var c Capabilities
	if s.opts.Capabilities != nil {
		c = s.opts.Capabilities(ctx)
	}
	if c.DeliveryChannels == nil {
		c.DeliveryChannels = []string{}
	}
	if c.EmailAccounts == nil {
		c.EmailAccounts = []EmailAccountOption{}
	}
	return c
}

func normalizeMode(m Mode) (Mode, error) {
	switch m {
	case "":
		return ModeList, nil
	case ModeList, ModeNotify, ModeSummarize:
		return m, nil
	}
	return "", fmt.Errorf("%w: mode", ErrInvalidInput)
}

func (s *Service) rememberPreview(r resolved) {
	if r.AvatarURL == "" {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.now()
	for id, p := range s.previews {
		if now.Sub(p.at) > previewTTL {
			delete(s.previews, id)
		}
	}
	if len(s.previews) >= 64 {
		clear(s.previews)
	}
	s.previews[r.ID] = preview{avatarURL: r.AvatarURL, at: now}
}

func (s *Service) previewAvatar(id string) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	if p, ok := s.previews[id]; ok && s.now().Sub(p.at) <= previewTTL {
		return p.avatarURL
	}
	return ""
}

func (s *Service) State(ctx context.Context) (State, error) {
	if err := s.checkEnabled(); err != nil {
		return State{}, err
	}
	channels, err := s.store.Channels(ctx)
	if err != nil {
		return State{}, err
	}
	settings, err := s.loadSettings(ctx)
	if err != nil {
		return State{}, err
	}
	counts, err := s.store.Counts(ctx)
	if err != nil {
		return State{}, err
	}
	pause, err := s.store.Pause(ctx)
	if err != nil {
		return State{}, err
	}
	if pause != nil && !s.now().Before(pause.Until) {
		pause = nil
	}
	today, err := s.store.SummariesToday(ctx, s.now())
	if err != nil {
		return State{}, err
	}
	return State{Channels: channels, Settings: settings, Capabilities: s.capabilities(ctx), Counts: counts, Pause: pause, ReadOnly: s.opts.Policy().ReadOnly, SummariesToday: today}, nil
}

func (s *Service) Videos(ctx context.Context, q VideoQuery) (VideoPage, error) {
	if err := s.checkEnabled(); err != nil {
		return VideoPage{}, err
	}
	if q.Filter == "" {
		q.Filter = "new"
	}
	if (q.Filter != "new" && q.Filter != "all") || (q.ChannelID != "" && !ValidChannelID(q.ChannelID)) {
		return VideoPage{}, fmt.Errorf("%w: video query", ErrInvalidInput)
	}
	if q.Limit <= 0 {
		q.Limit = 50
	}
	q.Limit = min(q.Limit, 200)
	return s.store.Videos(ctx, q)
}

func (s *Service) Video(ctx context.Context, id string) (Video, error) {
	if err := s.checkEnabled(); err != nil {
		return Video{}, err
	}
	if !ValidVideoID(id) {
		return Video{}, fmt.Errorf("%w: video id", ErrInvalidInput)
	}
	return s.store.Video(ctx, id)
}

func (s *Service) Resolve(ctx context.Context, input string) (ChannelPreview, error) {
	if err := s.checkEnabled(); err != nil {
		return ChannelPreview{}, err
	}
	r, err := s.resolver.resolve(ctx, input)
	if err != nil {
		return ChannelPreview{}, err
	}
	exists, err := s.store.ChannelExists(ctx, r.ID)
	if err != nil {
		return ChannelPreview{}, err
	}
	s.rememberPreview(r)
	return ChannelPreview{ID: r.ID, Title: r.Title, Handle: r.Handle, HasAvatar: r.AvatarURL != "", Exists: exists}, nil
}

func (s *Service) AddChannel(ctx context.Context, req AddChannelRequest) (Channel, error) {
	if err := s.checkWrite(); err != nil {
		return Channel{}, err
	}
	mode, err := normalizeMode(req.Mode)
	if err != nil {
		return Channel{}, err
	}
	r, err := s.resolver.resolve(ctx, req.Input)
	if err != nil {
		return Channel{}, err
	}
	now := s.now()
	ch := Channel{ID: r.ID, Title: r.Title, Handle: r.Handle, Mode: mode, IncludeShorts: req.IncludeShorts, Status: ChannelPending, NextPollAt: now, CreatedAt: now}
	if err := s.store.InsertChannel(ctx, ch, r.AvatarURL); err != nil {
		return Channel{}, err
	}
	s.poller.kick()
	return s.store.Channel(ctx, r.ID)
}

func (s *Service) ImportTakeout(ctx context.Context, r io.Reader) (ImportResult, error) {
	if err := s.checkWrite(); err != nil {
		return ImportResult{}, err
	}
	res, err := importTakeout(ctx, s.store, r, s.now())
	if res.Added > 0 {
		s.poller.kick()
	}
	return res, err
}

func (s *Service) UpdateChannel(ctx context.Context, id string, p ChannelPatch) (Channel, error) {
	if err := s.checkWrite(); err != nil {
		return Channel{}, err
	}
	if !ValidChannelID(id) {
		return Channel{}, fmt.Errorf("%w: channel id", ErrInvalidInput)
	}
	ch, err := s.store.Channel(ctx, id)
	if err != nil {
		return Channel{}, err
	}
	if p.Mode != nil {
		if ch.Mode, err = normalizeMode(*p.Mode); err != nil {
			return Channel{}, err
		}
	}
	if p.IncludeShorts != nil {
		if *p.IncludeShorts && !ch.IncludeShorts {
			ch.Status, ch.NextPollAt = ChannelPending, s.now()
		}
		ch.IncludeShorts = *p.IncludeShorts
	}
	if p.Paused != nil {
		if ch.Paused && !*p.Paused {
			ch.NextPollAt = s.now()
		}
		ch.Paused = *p.Paused
	}
	if err := s.store.SaveChannelSettings(ctx, ch); err != nil {
		return Channel{}, err
	}
	s.poller.kick()
	return s.store.Channel(ctx, id)
}

func (s *Service) RemoveChannel(ctx context.Context, id string) error {
	if err := s.checkWrite(); err != nil {
		return err
	}
	if !ValidChannelID(id) {
		return fmt.Errorf("%w: channel id", ErrInvalidInput)
	}
	ids, err := s.store.DeleteChannel(ctx, id)
	if err != nil {
		return err
	}
	s.thumbs.removeVideos(ids)
	s.thumbs.removeAvatar(id)
	return nil
}

func (s *Service) MarkSeen(ctx context.Context, videoID string) error {
	if err := s.checkWrite(); err != nil {
		return err
	}
	if !ValidVideoID(videoID) {
		return fmt.Errorf("%w: video id", ErrInvalidInput)
	}
	return s.store.MarkSeen(ctx, videoID)
}

func (s *Service) MarkAllSeen(ctx context.Context, channelID string) (int, error) {
	if err := s.checkWrite(); err != nil {
		return 0, err
	}
	if channelID != "" && !ValidChannelID(channelID) {
		return 0, fmt.Errorf("%w: channel id", ErrInvalidInput)
	}
	return s.store.MarkAllSeen(ctx, channelID)
}

// RequestSummary creates or resets a manual job (also replacing a notify delivery row); a running job is returned unchanged.
func (s *Service) RequestSummary(ctx context.Context, videoID string) (Job, error) {
	if err := s.checkWrite(); err != nil {
		return Job{}, err
	}
	if !ValidVideoID(videoID) {
		return Job{}, fmt.Errorf("%w: video id", ErrInvalidInput)
	}
	v, err := s.store.Video(ctx, videoID)
	if err != nil {
		return Job{}, err
	}
	if v.Job != nil && (v.Job.State == JobTranscript || v.Job.State == JobSummarizing) {
		return *v.Job, nil
	}
	now := s.now()
	job := Job{VideoID: videoID, State: JobQueued, Manual: true, NextRunAt: now, CreatedAt: now, UpdatedAt: now}
	if v.Job != nil && !v.Job.CreatedAt.IsZero() {
		job.CreatedAt = v.Job.CreatedAt
	}
	if err := s.store.PutJob(ctx, job); err != nil {
		return Job{}, err
	}
	s.wakeWorker()
	return s.store.Job(ctx, videoID)
}

func (s *Service) CheckNow(ctx context.Context) (int, error) {
	if err := s.checkWrite(); err != nil {
		return 0, err
	}
	n, err := s.store.MakeAllDue(ctx, s.now())
	if err == nil {
		s.poller.kick()
	}
	return n, err
}

func (s *Service) Settings(ctx context.Context) (Settings, error) {
	if err := s.checkEnabled(); err != nil {
		return Settings{}, err
	}
	return s.loadSettings(ctx)
}

func (s *Service) UpdateSettings(ctx context.Context, in Settings) (Settings, error) {
	if err := s.checkWrite(); err != nil {
		return Settings{}, err
	}
	def := defaultSettings(s.opts.DefaultLanguage())
	if in.SummaryLanguage == "" {
		in.SummaryLanguage = def.SummaryLanguage
	}
	if in.SummaryLength == "" {
		in.SummaryLength = def.SummaryLength
	}
	if in.Model == "" {
		in.Model = def.Model
	}
	invalid := fmt.Errorf("%w: settings", ErrInvalidInput)
	if !slices.Contains(SupportedLanguages, in.SummaryLanguage) || !validLength(in.SummaryLength) || (in.Model != "main" && in.Model != "helper") || !slices.Contains(deliveryChannels, in.DeliveryChannel) {
		return Settings{}, invalid
	}
	if in.DeliveryChannel != "" {
		caps := s.capabilities(ctx)
		if !slices.Contains(caps.DeliveryChannels, in.DeliveryChannel) {
			return Settings{}, invalid
		}
		if in.DeliveryChannel == "email" {
			to := strings.TrimSpace(in.EmailTo)
			addr, err := mail.ParseAddress(to)
			if err != nil || addr.Address != to || len(to) > 254 || !slices.ContainsFunc(caps.EmailAccounts, func(a EmailAccountOption) bool { return a.ID == in.EmailAccountID }) {
				return Settings{}, invalid
			}
			in.EmailTo = to
		}
	}
	out := clampSettings(in, def)
	if err := s.store.SaveSettings(ctx, out); err != nil {
		return Settings{}, err
	}
	return out, nil
}

func (s *Service) Thumbnail(ctx context.Context, videoID string) ([]byte, string, error) {
	if err := s.checkEnabled(); err != nil {
		return nil, "", err
	}
	if !ValidVideoID(videoID) {
		return nil, "", fmt.Errorf("%w: video id", ErrInvalidInput)
	}
	if _, err := s.store.Video(ctx, videoID); err != nil {
		return nil, "", err
	}
	return s.thumbs.get(ctx, s.thumbs.videoFile(videoID), thumbURL(videoID))
}

func (s *Service) Avatar(ctx context.Context, channelID string) ([]byte, string, error) {
	if err := s.checkEnabled(); err != nil {
		return nil, "", err
	}
	if !ValidChannelID(channelID) {
		return nil, "", fmt.Errorf("%w: channel id", ErrInvalidInput)
	}
	src, err := s.store.AvatarURL(ctx, channelID)
	file := s.thumbs.avatarFile(channelID)
	if errors.Is(err, ErrNotFound) {
		src, file, err = s.previewAvatar(channelID), "", nil
	}
	if err != nil {
		return nil, "", err
	}
	if src == "" {
		return nil, "", ErrNotFound
	}
	return s.thumbs.get(ctx, file, src)
}
```
- [ ] Run `go test ./internal/tubewatch/... -count=1 -v`. Expected: every test in the package PASSes (9 test functions): `ok aurago/internal/tubewatch`.
- [ ] **Commit.** Run detect-changes. Paths: `internal/tubewatch/service.go internal/tubewatch/service_test.go`. Subject: `feat(tubewatch): service with policy checks and public api`.

### Task 10: Server wiring, DB path and yt-dlp fallback

**Files:**
- Modify `internal/config/sqlite_paths.go`: constants `:12-32`, the data-dir block `:82-102`.
- Modify `internal/config/sqlite_paths_test.go:50`.
- Modify `internal/server/server.go`: imports `:84-86`, field `:343`, `Start` init block `:1242-1252`.
- Create `internal/server/tubewatch_service.go` and `internal/tools/tubewatch_ytdlp.go`.
- Test: `internal/server/tubewatch_service_test.go`.

- [ ] **Impact analysis.** Run:
  ```
  node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "SQLiteArchivePaths" --direction upstream --repo .
  node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Server" --direction upstream --repo .
  node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Start" --direction upstream --repo .
  ```
  Report:
  - `SQLiteArchivePaths` callers: expected `SQLiteDatabasePaths`/`SQLiteProtectedPaths`, `homedash_service.go:115`, `backup_security_changes.go`.
  - `Server` and `Start`: expected CRITICAL hubs. The only `Start` caller is `cmd/aurago/main.go:1340`.

  If the graph answers UNKNOWN or finds nothing, confirm with Grep (`SQLiteArchivePaths\(`, `server\.Start\(`). Warn about the HIGH/CRITICAL risk; every edit here is additive.
- [ ] **Write the failing test** `internal/server/tubewatch_service_test.go`:
```go
package server

import (
	"context"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"aurago/internal/config"
)

func TestTubeWatchInitAndCapabilities(t *testing.T) {
	cfg := &config.Config{}
	cfg.Directories.DataDir = t.TempDir()
	cfg.VirtualDesktop.Enabled = true
	s := &Server{Cfg: cfg, Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	s.initTubeWatch(ctx)
	if s.TubeWatch == nil {
		t.Fatal("initTubeWatch published no service")
	}
	if _, err := os.Stat(filepath.Join(cfg.Directories.DataDir, config.TubeWatchDBFilename)); err != nil {
		t.Fatalf("tubewatch.db: %v", err)
	}
	s.closeTubeWatch()
	none := &Server{Cfg: &config.Config{}}
	none.initTubeWatch(context.Background())
	if none.TubeWatch != nil {
		t.Fatal("TubeWatch started without Virtual Desktop")
	}
	c := &config.Config{}
	c.Telegram.UserID, c.Telegram.BotToken = 1, "token"
	c.YepAPI.Enabled, c.YepAPI.YouTube.Enabled = true, true
	c.Tools.VideoDownload.AllowTranscribe, c.Whisper.Provider = true, "openai"
	c.EmailAccounts = []config.EmailAccount{{ID: "mail", Name: "Mail", SMTPHost: "smtp.example.org"}, {ID: "off", Disabled: true, SMTPHost: "x"}}
	caps := tubeWatchCapabilities(c)
	if !caps.YepAPI || !caps.STT || caps.YtDlp || caps.HelperLLM || !slices.Equal(caps.DeliveryChannels, []string{"telegram", "email"}) || len(caps.EmailAccounts) != 1 {
		t.Fatalf("capabilities = %+v", caps)
	}
}
```
- [ ] Run `go test ./internal/server/ -run '(?i)(TestTubeWatchInit)' -count=1 -v`. Expected: FAIL, `s.initTubeWatch undefined`.
- [ ] **Implement `internal/config/sqlite_paths.go`.** After line 31 (`HomeDashDBFilename = "homedash.db"`), add:
```go
	// TubeWatchDBFilename is the TubeWatch store (<data_dir>/tubewatch.db).
	TubeWatchDBFilename = "tubewatch.db"
```
After line 101 (`paths["homedash"] = …`), add:
```go
		paths["tubewatch"] = filepath.Join(dataDir, TubeWatchDBFilename)
```
- [ ] **Implement `internal/config/sqlite_paths_test.go`.** After line 50, add `		filepath.Join(dataDir, "tubewatch.db"):                true,`.
- [ ] **Implement `internal/server/server.go`:**
  - After import line 85 (`"aurago/internal/tsnetnode"`), add `"aurago/internal/tubewatch"`.
  - After line 343 (`Newspaper *newspaper.Service`), add `TubeWatch                 *tubewatch.Service`.
  - After line 1245 (`s.initNewspaper()`), add:
```go
	s.initTubeWatch(serverCtx)
	defer s.closeTubeWatch()
```
- [ ] **Implement** `internal/tools/tubewatch_ytdlp.go`:
```go
package tools

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"time"

	"aurago/internal/config"
)

// YtDlpChannelID prints the channel ID of one video through the configured yt-dlp runner (native or Docker,
// same slot as video_download). TubeWatch uses it when oEmbed names no channel.
func YtDlpChannelID(ctx context.Context, cfg *config.Config, videoURL string, logger *slog.Logger) (string, error) {
	if cfg == nil || !cfg.Tools.VideoDownload.Enabled {
		return "", errors.New("video_download is disabled")
	}
	if err := validateVideoDownloadURL(videoURL); err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	stdout, stderr, err := runYtDlp(ctx, cfg, []string{"--skip-download", "--no-playlist", "--no-warnings", "--print", "channel_id", videoURL}, logger)
	if err != nil {
		return "", errors.New(commandErrMessage(err, stderr))
	}
	return strings.TrimSpace(stdout), nil
}
```
- [ ] **Implement** `internal/server/tubewatch_service.go`:
```go
package server

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/i18n"
	"aurago/internal/llm"
	"aurago/internal/tools"
	"aurago/internal/tubewatch"
)

// initTubeWatch opens <data_dir>/tubewatch.db and starts the poller on the server lifetime context.
func (s *Server) initTubeWatch(ctx context.Context) {
	if s == nil || ctx.Err() != nil {
		return
	}
	cfg := s.ConfigSnapshot()
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		return
	}
	path := config.SQLiteArchivePaths(cfg)[config.SQLiteArchivePrefix+"tubewatch.db"]
	if path == "" {
		s.Logger.Warn("[TubeWatch] No data directory configured; TubeWatch stays unavailable")
		return
	}
	service, err := tubewatch.New(tubewatch.Options{
		Path:     path,
		ThumbDir: filepath.Join(cfg.Directories.DataDir, "tubewatch", "thumbs"),
		Policy:   s.tubeWatchPolicy,
		ResolveFallback: func(ctx context.Context, videoURL string) (string, error) {
			return tools.YtDlpChannelID(ctx, s.ConfigSnapshot(), videoURL, s.Logger)
		},
		Capabilities: func(context.Context) tubewatch.Capabilities { return tubeWatchCapabilities(s.ConfigSnapshot()) },
		DefaultLanguage: func() string {
			if c := s.ConfigSnapshot(); c != nil {
				return i18n.NormalizeLang(c.Server.UILanguage)
			}
			return "en"
		},
		Notify: s.notifyTubeWatch,
		Logger: s.Logger,
	})
	if err != nil {
		s.Logger.Error("[TubeWatch] Initialization failed", "error", err)
		return
	}
	service.Start(ctx)
	s.TubeWatch = service
}

func (s *Server) closeTubeWatch() {
	if s == nil || s.TubeWatch == nil {
		return
	}
	if err := s.TubeWatch.Close(); err != nil && s.Logger != nil {
		s.Logger.Warn("[TubeWatch] Store did not close cleanly", "error", err)
	}
}

func (s *Server) tubeWatchPolicy() tubewatch.Policy {
	cfg := s.ConfigSnapshot()
	if cfg == nil {
		return tubewatch.Policy{}
	}
	return tubewatch.Policy{Enabled: cfg.VirtualDesktop.Enabled, ReadOnly: cfg.VirtualDesktop.ReadOnly}
}

// notifyTubeWatch is the Desktop notification-center sink, shaped like notifyDetective.
func (s *Server) notifyTubeWatch(_ context.Context, n tubewatch.Notification) {
	cfg := s.ConfigSnapshot()
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		return
	}
	s.DesktopMu.Lock()
	hub := s.DesktopHub
	s.DesktopMu.Unlock()
	broadcastDesktopEvent(s, hub, desktop.Event{Type: "notification", Payload: map[string]any{
		"title": n.Title, "message": n.Body, "type": "info", "appId": "tubewatch",
		"context": map[string]any{"kind": n.Kind, "video_id": n.VideoID, "channel_id": n.ChannelID},
	}, CreatedAt: time.Now().UTC()})
}

func tubeWatchYtDlpAvailable(cfg *config.Config) bool {
	vd := cfg.Tools.VideoDownload
	if !vd.Enabled {
		return false
	}
	if !strings.EqualFold(strings.TrimSpace(vd.Mode), "native") {
		return cfg.Docker.Enabled
	}
	if p := strings.TrimSpace(vd.YtDlpPath); p != "" {
		_, err := os.Stat(p)
		return err == nil
	}
	_, err := exec.LookPath("yt-dlp")
	return err == nil
}

func tubeWatchCapabilities(cfg *config.Config) tubewatch.Capabilities {
	caps := tubewatch.Capabilities{DeliveryChannels: []string{}, EmailAccounts: []tubewatch.EmailAccountOption{}}
	if cfg == nil {
		return caps
	}
	caps.YtDlp = tubeWatchYtDlpAvailable(cfg)
	caps.YepAPI = cfg.YepAPI.Enabled && cfg.YepAPI.YouTube.Enabled
	caps.STT = cfg.Tools.VideoDownload.AllowTranscribe && strings.TrimSpace(cfg.Whisper.Provider) != ""
	caps.HelperLLM = llm.IsHelperLLMAvailable(cfg)
	add := func(ok bool, name string) {
		if ok {
			caps.DeliveryChannels = append(caps.DeliveryChannels, name)
		}
	}
	add(!cfg.Telegram.ReadOnly && cfg.Telegram.UserID != 0 && cfg.Telegram.BotToken != "", "telegram")
	add(cfg.Discord.Enabled && !cfg.Discord.ReadOnly && cfg.Discord.DefaultChannelID != "", "discord")
	add(cfg.WhatsApp.Enabled && !cfg.WhatsApp.ReadOnly, "whatsapp")
	add(cfg.Notifications.Ntfy.Enabled && cfg.Notifications.Ntfy.Topic != "", "ntfy")
	add(cfg.Notifications.Pushover.Enabled && cfg.Notifications.Pushover.UserKey != "" && cfg.Notifications.Pushover.AppToken != "", "pushover")
	for _, a := range cfg.EmailAccounts {
		if !a.Disabled && !a.ReadOnly && a.SMTPHost != "" {
			caps.EmailAccounts = append(caps.EmailAccounts, tubewatch.EmailAccountOption{ID: a.ID, Label: a.Name})
		}
	}
	if cfg.AgentMail.Enabled && !cfg.AgentMail.ReadOnly && cfg.AgentMail.APIKey != "" && cfg.AgentMail.InboxID != "" {
		caps.EmailAccounts = append(caps.EmailAccounts, tubewatch.EmailAccountOption{ID: "agentmail", Label: "AgentMail"})
	}
	add(len(caps.EmailAccounts) > 0, "email")
	return caps
}
```
- [ ] Run:
  ```
  go test ./internal/server/ -run '(?i)(TestTubeWatchInit)' -count=1 -v
  go test ./internal/config/ -run '(?i)(TestSQLite)' -count=1 -v
  go build ./internal/tools/
  ```
  Expected: `PASS: TestTubeWatchInitAndCapabilities` and all `TestSQLite*` tests PASS.
- [ ] **Commit.** Run detect-changes. Paths: `internal/config/sqlite_paths.go internal/config/sqlite_paths_test.go internal/server/server.go internal/server/tubewatch_service.go internal/server/tubewatch_service_test.go internal/tools/tubewatch_ytdlp.go`. Subject: `feat(tubewatch): server wiring, data-dir store path and yt-dlp resolver fallback`.

### Task 11: HTTP handlers and route registration

**Files:** Create `internal/server/tubewatch_handlers.go`. Modify `internal/server/server_routes.go:671` (inside `(*Server).run`, `:31`). Test: `internal/server/tubewatch_handlers_test.go`.

- [ ] **Impact analysis.** Run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "run" --direction upstream --repo .`. Expected caller: `Start` (`internal/server/server.go:1949`); confirm with Grep `s\.run\(` if the result is ambiguous. Report the risk; the edit is a single additive line.
- [ ] **Write the failing test** `internal/server/tubewatch_handlers_test.go`:
```go
package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/tubewatch"
)

type tubeWatchTestFetcher map[string]string

func (f tubeWatchTestFetcher) Get(_ context.Context, rawURL string, _ int64, _ http.Header, _ func([]byte) bool) (*tubewatch.FetchResult, error) {
	body, ok := f[rawURL]
	if !ok {
		return &tubewatch.FetchResult{Status: http.StatusNotFound}, nil
	}
	ct := "text/html"
	if strings.HasPrefix(rawURL, "https://i.ytimg.com/") {
		ct = "image/jpeg"
	}
	return &tubewatch.FetchResult{Status: http.StatusOK, Body: []byte(body), ContentType: ct}, nil
}

func TestTubeWatchHandlersScopesOriginReadOnlyAndRoutes(t *testing.T) {
	s, readToken, writeToken := testDesktopPermissionServer(t)
	s.Cfg.VirtualDesktop.Enabled = true
	id, other := "UC"+strings.Repeat("h", 22), "UC"+strings.Repeat("o", 22)
	feed := func(c string) string {
		return `<?xml version="1.0"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom"><yt:channelId>` + c + `</yt:channelId><title>Handler</title></feed>`
	}
	fetcher := tubeWatchTestFetcher{
		"https://www.youtube.com/@handler": `<link rel="canonical" href="https://www.youtube.com/channel/` + id + `"><meta property="og:title" content="Handler"><meta property="og:image" content="https://yt3.googleusercontent.com/abc=s900-c-k">`,
		"https://www.youtube.com/feeds/videos.xml?channel_id=" + id: feed(id),
		"https://i.ytimg.com/vi/vid00000001/mqdefault.jpg":           "\xff\xd8\xff\xe0jpegdata",
	}
	var ro atomic.Bool
	svc, err := tubewatch.New(tubewatch.Options{Path: filepath.Join(t.TempDir(), "tubewatch.db"), ThumbDir: filepath.Join(t.TempDir(), "thumbs"), Fetcher: fetcher,
		Policy: func() tubewatch.Policy { return tubewatch.Policy{Enabled: true, ReadOnly: ro.Load()} }})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Close()
	s.TubeWatch = svc
	do := func(method, path, token, origin, ctype, body string) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, "/api/desktop/tubewatch/"+path, strings.NewReader(body))
		if token == "session" {
			r.AddCookie(&http.Cookie{Name: sessionCookieName, Value: createSessionValue(s.Cfg.Auth.SessionSecret, time.Now().Add(time.Hour))})
		} else if token != "" {
			r.Header.Set("Authorization", "Bearer "+token)
		}
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		if ctype != "" {
			r.Header.Set("Content-Type", ctype)
		}
		w := httptest.NewRecorder()
		s.handleTubeWatch(w, r)
		return w
	}
	expect := func(w *httptest.ResponseRecorder, status int, code string) {
		t.Helper()
		var body struct {
			Error struct{ Code string } `json:"error"`
		}
		_ = json.Unmarshal(w.Body.Bytes(), &body)
		if w.Code != status || (code != "" && body.Error.Code != code) {
			t.Fatalf("got %d %s, want %d %s", w.Code, w.Body.String(), status, code)
		}
	}
	expect(do("GET", "state", "", "", "", ""), 401, "")
	if w := do("GET", "state", readToken, "", "", ""); w.Code != 200 || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("state: %d %q", w.Code, w.Header().Get("Cache-Control"))
	}
	expect(do("POST", "check-now", readToken, "", "", ""), 403, "")
	expect(do("POST", "check-now", "session", "http://foreign.example", "", ""), 403, "forbidden")
	expect(do("POST", "check-now", "session", "http://example.com", "", ""), 200, "")
	if w := do("POST", "channels/resolve", writeToken, "", "", `{"input":"@handler"}`); w.Code != 200 || !strings.Contains(w.Body.String(), `"has_avatar":true`) {
		t.Fatalf("resolve: %d %s", w.Code, w.Body.String())
	}
	expect(do("POST", "channels/resolve", writeToken, "", "", `{"input":"not a channel"}`), 400, "invalid_input")
	expect(do("POST", "channels/resolve", writeToken, "", "", `{"input":"`+strings.Repeat("x", 70<<10)+`"}`), 413, "too_large")
	expect(do("POST", "channels", writeToken, "", "", `{"input":"@handler","mode":"notify"}`), 201, "")
	expect(do("POST", "channels", writeToken, "", "", `{"input":"@handler"}`), 409, "duplicate")
	if w := do("PATCH", "channels/"+id, writeToken, "", "", `{"paused":true}`); w.Code != 200 || !strings.Contains(w.Body.String(), `"paused":true`) {
		t.Fatalf("patch: %d %s", w.Code, w.Body.String())
	}
	expect(do("PATCH", "channels/"+other, writeToken, "", "", `{"paused":true}`), 404, "not_found")
	csv := "Channel Id,Channel Url,Channel Title\n" + other + ",http://www.youtube.com/channel/" + other + ",Other\n"
	if w := do("POST", "channels/import", writeToken, "", "text/csv", csv); w.Code != 200 || !strings.Contains(w.Body.String(), `"added":1`) {
		t.Fatalf("import: %d %s", w.Code, w.Body.String())
	}
	if _, err := svc.Store().InsertVideo(context.Background(), tubewatch.Video{ID: "vid00000001", ChannelID: id, Title: "One", PublishedAt: time.Now(), DetectedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	if w := do("GET", "videos?filter=all&limit=10", readToken, "", "", ""); w.Code != 200 || !strings.Contains(w.Body.String(), "vid00000001") {
		t.Fatalf("videos: %d %s", w.Code, w.Body.String())
	}
	expect(do("POST", "videos/vid00000001/seen", writeToken, "", "", ""), 204, "")
	if w := do("POST", "videos/seen-all", writeToken, "", "", `{"channel_id":""}`); w.Code != 200 || !strings.Contains(w.Body.String(), `"count"`) {
		t.Fatalf("seen-all: %d", w.Code)
	}
	if w := do("POST", "videos/vid00000001/summarize", writeToken, "", "", ""); w.Code != 202 || !strings.Contains(w.Body.String(), `"state":"queued"`) {
		t.Fatalf("summarize: %d %s", w.Code, w.Body.String())
	}
	expect(do("POST", "videos/vid99999999/summarize", writeToken, "", "", ""), 404, "not_listed")
	expect(do("GET", "settings", readToken, "", "", ""), 200, "")
	if w := do("PUT", "settings", writeToken, "", "", `{"poll_minutes":5}`); w.Code != 200 || !strings.Contains(w.Body.String(), `"poll_minutes":10`) {
		t.Fatalf("settings: %d %s", w.Code, w.Body.String())
	}
	if w := do("GET", "thumb/vid00000001", readToken, "", "", ""); w.Code != 200 || w.Header().Get("Content-Type") != "image/jpeg" || w.Header().Get("Cache-Control") != "private, max-age=86400" {
		t.Fatalf("thumb: %d %v", w.Code, w.Header())
	}
	expect(do("GET", "thumb/bad", readToken, "", "", ""), 400, "invalid_input")
	expect(do("DELETE", "channels/"+other, writeToken, "", "", ""), 204, "")
	ro.Store(true)
	expect(do("POST", "check-now", writeToken, "", "", ""), 403, "read_only")
	ro.Store(false)
	s.CfgMu.Lock()
	s.Cfg.VirtualDesktop.ReadOnly = true
	s.CfgMu.Unlock()
	expect(do("POST", "check-now", writeToken, "", "", ""), 403, "")
}

func TestTubeWatchErrorMapping(t *testing.T) {
	for _, c := range []struct {
		err    error
		status int
		code   string
	}{
		{tubewatch.ErrInvalidInput, 400, "invalid_input"}, {tubewatch.ErrNotFound, 404, "not_found"}, {tubewatch.ErrDuplicate, 409, "duplicate"},
		{tubewatch.ErrResolveFailed, 422, "resolve_failed"}, {tubewatch.ErrConsentRequired, 422, "consent_required"}, {tubewatch.ErrReadOnly, 403, "read_only"},
		{tubewatch.ErrDisabled, 403, "disabled"}, {tubewatch.ErrRateLimited, 429, "rate_limited"}, {tubewatch.ErrTooLarge, 413, "too_large"},
		{tubewatch.ErrNotListed, 404, "not_listed"}, {tubewatch.ErrNoTranscript, 503, "unavailable"}, {errors.New("boom"), 500, "internal"},
	} {
		w := httptest.NewRecorder()
		(&Server{}).tubeWatchError(w, fmt.Errorf("wrapped: %w", c.err))
		if w.Code != c.status || !strings.Contains(w.Body.String(), `"code":"`+c.code+`"`) {
			t.Fatalf("%v -> %d %s", c.err, w.Code, w.Body.String())
		}
	}
}
```
- [ ] Run `go test ./internal/server/ -run '(?i)(TestTubeWatchHandlers|TestTubeWatchErrorMapping)' -count=1 -v`. Expected: FAIL, `s.handleTubeWatch undefined`.
- [ ] **Implement** `internal/server/tubewatch_handlers.go`:
```go
package server

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"strconv"
	"strings"

	"aurago/internal/tubewatch"
)

const (
	tubeWatchJSONLimit = 64 << 10
	tubeWatchCSVLimit  = 1 << 20
)

func registerTubeWatchRoutes(mux *http.ServeMux, s *Server) {
	mux.HandleFunc("/api/desktop/tubewatch/", s.handleTubeWatch)
}

var tubeWatchErrors = []struct {
	err           error
	status        int
	code, message string
}{
	{tubewatch.ErrInvalidInput, http.StatusBadRequest, "invalid_input", "The request is not valid."},
	{tubewatch.ErrNotFound, http.StatusNotFound, "not_found", "Not found."},
	{tubewatch.ErrDuplicate, http.StatusConflict, "duplicate", "The channel is already in the list."},
	{tubewatch.ErrConsentRequired, http.StatusUnprocessableEntity, "consent_required", "YouTube answered with a consent page."},
	{tubewatch.ErrResolveFailed, http.StatusUnprocessableEntity, "resolve_failed", "The channel could not be resolved."},
	{tubewatch.ErrReadOnly, http.StatusForbidden, "read_only", "The desktop is read-only."},
	{tubewatch.ErrDisabled, http.StatusForbidden, "disabled", "TubeWatch is disabled."},
	{tubewatch.ErrRateLimited, http.StatusTooManyRequests, "rate_limited", "YouTube is rate limiting requests."},
	{tubewatch.ErrTooLarge, http.StatusRequestEntityTooLarge, "too_large", "The request or response is too large."},
	{tubewatch.ErrNotListed, http.StatusNotFound, "not_listed", "The video is not in the list."},
	{tubewatch.ErrNoTranscript, http.StatusServiceUnavailable, "unavailable", "No transcript is available."},
	{tubewatch.ErrNotYetAvailable, http.StatusServiceUnavailable, "unavailable", "Not available yet."},
}

func tubeWatchJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func tubeWatchFail(w http.ResponseWriter, status int, code, message string) {
	tubeWatchJSON(w, status, map[string]map[string]string{"error": {"code": code, "message": message}})
}

func (s *Server) tubeWatchError(w http.ResponseWriter, err error) {
	for _, e := range tubeWatchErrors {
		if errors.Is(err, e.err) {
			tubeWatchFail(w, e.status, e.code, e.message)
			return
		}
	}
	if s != nil && s.Logger != nil {
		s.Logger.Warn("[TubeWatch] Request failed", "error", err)
	}
	tubeWatchFail(w, http.StatusInternalServerError, "internal", "Internal error.")
}

func (s *Server) tubeWatchReply(w http.ResponseWriter, status int, v any, err error) {
	if err != nil {
		s.tubeWatchError(w, err)
		return
	}
	if v == nil {
		w.WriteHeader(status)
		return
	}
	tubeWatchJSON(w, status, v)
}

func (s *Server) tubeWatchImage(w http.ResponseWriter, data []byte, contentType string, err error) {
	if err != nil {
		s.tubeWatchError(w, err)
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", "private, max-age=86400")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func tubeWatchBodyErr(err error) error {
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return tubewatch.ErrTooLarge
	}
	return tubewatch.ErrInvalidInput
}

func tubeWatchDecode(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, tubeWatchJSONLimit)
	if err := json.NewDecoder(r.Body).Decode(dst); err != nil && !errors.Is(err, io.EOF) {
		return tubeWatchBodyErr(err)
	}
	return nil
}

func tubeWatchImportBody(w http.ResponseWriter, r *http.Request) (io.Reader, error) {
	r.Body = http.MaxBytesReader(w, r.Body, tubeWatchCSVLimit+(64<<10))
	mediaType, params, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil {
		mediaType = ""
	}
	var src io.Reader = r.Body
	switch mediaType {
	case "multipart/form-data":
		mr := multipart.NewReader(r.Body, params["boundary"])
		for {
			part, err := mr.NextPart()
			if err != nil {
				return nil, tubeWatchBodyErr(err)
			}
			if part.FormName() == "file" {
				src = part
				break
			}
			_ = part.Close()
		}
	case "", "text/csv", "text/plain", "application/csv", "application/vnd.ms-excel", "application/octet-stream":
	default:
		return nil, tubewatch.ErrInvalidInput
	}
	data, err := io.ReadAll(io.LimitReader(src, tubeWatchCSVLimit+1))
	if err != nil {
		return nil, tubeWatchBodyErr(err)
	}
	if len(data) > tubeWatchCSVLimit {
		return nil, tubewatch.ErrTooLarge
	}
	return bytes.NewReader(data), nil
}

func (s *Server) handleTubeWatch(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !requireDesktopPermission(s, w, r, desktopMethodScope(r.Method)) {
		return
	}
	if !newspaperOriginOK(r) {
		tubeWatchFail(w, http.StatusForbidden, "forbidden", "Same-origin request required.")
		return
	}
	svc := s.TubeWatch
	if svc == nil {
		tubeWatchFail(w, http.StatusServiceUnavailable, "unavailable", "TubeWatch is unavailable.")
		return
	}
	ctx, path := r.Context(), strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/desktop/tubewatch/"), "/")
	parts := strings.Split(path, "/")
	decode := func(dst any) bool {
		if err := tubeWatchDecode(w, r, dst); err != nil {
			s.tubeWatchError(w, err)
			return false
		}
		return true
	}
	get, post := r.Method == http.MethodGet, r.Method == http.MethodPost
	switch {
	case get && path == "state":
		st, err := svc.State(ctx)
		s.tubeWatchReply(w, http.StatusOK, st, err)
	case get && path == "videos":
		q := r.URL.Query()
		query := tubewatch.VideoQuery{Filter: q.Get("filter"), ChannelID: q.Get("channel"), Before: q.Get("before")}
		if raw := q.Get("limit"); raw != "" {
			n, err := strconv.Atoi(raw)
			if err != nil {
				s.tubeWatchError(w, tubewatch.ErrInvalidInput)
				return
			}
			query.Limit = n
		}
		page, err := svc.Videos(ctx, query)
		s.tubeWatchReply(w, http.StatusOK, page, err)
	case post && path == "channels/resolve":
		var in struct {
			Input string `json:"input"`
		}
		if decode(&in) {
			p, err := svc.Resolve(ctx, in.Input)
			s.tubeWatchReply(w, http.StatusOK, p, err)
		}
	case post && path == "channels":
		var in tubewatch.AddChannelRequest
		if decode(&in) {
			ch, err := svc.AddChannel(ctx, in)
			s.tubeWatchReply(w, http.StatusCreated, ch, err)
		}
	case post && path == "channels/import":
		body, err := tubeWatchImportBody(w, r)
		if err != nil {
			s.tubeWatchError(w, err)
			return
		}
		res, err := svc.ImportTakeout(ctx, body)
		s.tubeWatchReply(w, http.StatusOK, res, err)
	case r.Method == http.MethodPatch && len(parts) == 2 && parts[0] == "channels":
		var in tubewatch.ChannelPatch
		if decode(&in) {
			ch, err := svc.UpdateChannel(ctx, parts[1], in)
			s.tubeWatchReply(w, http.StatusOK, ch, err)
		}
	case r.Method == http.MethodDelete && len(parts) == 2 && parts[0] == "channels":
		s.tubeWatchReply(w, http.StatusNoContent, nil, svc.RemoveChannel(ctx, parts[1]))
	case post && path == "videos/seen-all":
		var in struct {
			ChannelID string `json:"channel_id"`
		}
		if decode(&in) {
			n, err := svc.MarkAllSeen(ctx, in.ChannelID)
			s.tubeWatchReply(w, http.StatusOK, map[string]int{"count": n}, err)
		}
	case post && len(parts) == 3 && parts[0] == "videos" && parts[2] == "seen":
		s.tubeWatchReply(w, http.StatusNoContent, nil, svc.MarkSeen(ctx, parts[1]))
	case post && len(parts) == 3 && parts[0] == "videos" && parts[2] == "summarize":
		job, err := svc.RequestSummary(ctx, parts[1])
		s.tubeWatchReply(w, http.StatusAccepted, job, err)
	case post && path == "check-now":
		n, err := svc.CheckNow(ctx)
		s.tubeWatchReply(w, http.StatusOK, map[string]int{"channels": n}, err)
	case get && path == "settings":
		st, err := svc.Settings(ctx)
		s.tubeWatchReply(w, http.StatusOK, st, err)
	case r.Method == http.MethodPut && path == "settings":
		var in tubewatch.Settings
		if decode(&in) {
			st, err := svc.UpdateSettings(ctx, in)
			s.tubeWatchReply(w, http.StatusOK, st, err)
		}
	case get && len(parts) == 2 && parts[0] == "thumb":
		data, ct, err := svc.Thumbnail(ctx, parts[1])
		s.tubeWatchImage(w, data, ct, err)
	case get && len(parts) == 2 && parts[0] == "avatar":
		data, ct, err := svc.Avatar(ctx, parts[1])
		s.tubeWatchImage(w, data, ct, err)
	default:
		tubeWatchFail(w, http.StatusNotFound, "not_found", "Not found.")
	}
}
```
- [ ] **Implement `internal/server/server_routes.go`.** After line 671 (`registerNewspaperRoutes(mux, s)`), add `	registerTubeWatchRoutes(mux, s)`.
- [ ] Run the same test command. Expected: `PASS: TestTubeWatchHandlersScopesOriginReadOnlyAndRoutes`, `PASS: TestTubeWatchErrorMapping`.
- [ ] **Commit.** Run detect-changes. Paths: `internal/server/tubewatch_handlers.go internal/server/tubewatch_handlers_test.go internal/server/server_routes.go`. Subject: `feat(tubewatch): desktop api handlers and route registration`.

### Task 12: Audit manifests and backup coverage

**Files:** Modify `internal/audit/audit_manifests.go`:
- `RouteContractManifest` (`:124`): add the entry after `:172`.
- `NetworkClientInventory` (`:236`): add the entry after `:292`.
- `DBMigrationManifest` (`:309`): add the entry after `:323`.

Modify `internal/audit/sqlite_backup_coverage_test.go:56`.

- [ ] **Impact analysis.** For `RouteContractManifest`, `NetworkClientInventory` and `DBMigrationManifest`, run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "<name>" --direction upstream --repo .`. The callers should be audit tests only. Report them.
- [ ] **Write the failing test.** In `internal/audit/sqlite_backup_coverage_test.go:56`, extend the list to `[]string{"detective.db", "newspaper.db", "mailer.db", "manus.db", "sip_calls.db", "huggingface.db", "tubewatch.db"}`. Then append this test to the same file:
```go
func TestTubeWatchManifestEntries(t *testing.T) {
	route, network, domain := false, false, false
	for _, c := range RouteContractManifest() {
		route = route || (c.Pattern == "/api/desktop/tubewatch/" && c.Auth == "session-or-desktop-token")
	}
	for _, e := range NetworkClientInventory() {
		network = network || (e.Path == "internal/tubewatch/" && e.RequiresSSRF && !e.AllowsLocalNet && !e.Credentialed)
	}
	for _, d := range DBMigrationManifest() {
		domain = domain || (d.Domain == "tubewatch" && d.SchemaVersioned && d.OwnsRuntimeData)
	}
	if !route || !network || !domain {
		t.Fatalf("route %v, network %v, domain %v", route, network, domain)
	}
}
```
- [ ] Run `go test ./internal/audit/ -run '(?i)(TestTubeWatchManifest|TestSQLiteOpens)' -count=1 -v`. Expected: FAIL in `TestTubeWatchManifestEntries` (`route false, network false, domain false`). `TestSQLiteOpensAreBackedUpOrExcluded` already passes because of Task 10.
- [ ] **Implement `internal/audit/audit_manifests.go`.** After line 172, add:
```go
		// TubeWatch desktop API: channels CRUD (PATCH, DELETE), Takeout CSV import, cached thumbnails (internal/server/tubewatch_handlers.go).
		{Pattern: "/api/desktop/tubewatch/", Methods: []string{"GET", "POST", "PUT", "PATCH", "DELETE"}, Auth: "session-or-desktop-token", Category: "tubewatch", ContentTypes: []string{"application/json", "text/csv", "multipart/form-data", "image/jpeg", "image/png", "image/webp"}},
```
After line 292 (`internal/truenas/`), add:
```go
		{Path: "internal/tubewatch/", Classification: "allowlisted-youtube-feed-page-oembed-and-image-hosts-strict-public-https-allowlisted-redirects", RequiresSSRF: true},
```
After line 323 (`newspaper` domain), add:
```go
		{Domain: "tubewatch", PackagePath: "internal/tubewatch", SchemaVersioned: true, OwnsRuntimeData: true},
```
- [ ] Run `go test ./internal/audit/ -count=1`. Expected: `ok aurago/internal/audit`. This covers `TestRouteContractManifestCoversRegisteredServerRoutes`, `TestNetworkClientInventoryCoversProductionHTTPClients`, `TestDBMigrationManifestTracksRuntimeSQLiteDomains` and the two TubeWatch checks.
- [ ] **Commit.** Run detect-changes. Paths: `internal/audit/audit_manifests.go internal/audit/sqlite_backup_coverage_test.go`. Subject: `chore(tubewatch): audit manifests and sqlite backup coverage`.

### Task 13: Final verification

**Files:** none changed.

- [ ] Run `go build ./... && go vet ./internal/tubewatch/ ./internal/server/ ./internal/tools/`. Expected: no output.
- [ ] Run:
  ```
  go test ./internal/tubewatch/... -count=1 -v
  go test ./internal/server/ ./internal/config/ ./internal/audit/ -run '(?i)(TubeWatch|SQLite|RouteContract|NetworkClient|DBMigration)' -count=1 -v
  ```
  Count the PASS lines:
  - all 11 tubewatch tests (Types, Store, Fetch, Feed, 2× Resolve, Takeout, Thumbs, 2× Poller, Service);
  - the 3 server TubeWatch tests;
  - the config `TestSQLite*` tests;
  - the audit route, network, DB, SQLite and TubeWatch tests.

  Expected: no FAIL.
- [ ] Run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope compare --base-ref "main" --repo .` and list the TubeWatch symbols. A `partial`/`truncated` result is not clean; re-run it and judge by symbols.
- [ ] Hand-off notes:
  - **Plan B:**
    - `State.read_only` and `capabilities` are available.
    - Foreign-origin refusals use code `forbidden`.
    - Avatar previews work through `GET avatar/{id}` for 15 minutes after `channels/resolve`.
  - **Plan C:**
    - `Service.workerWake`, `Store.EffectiveSettings` and `Store.PutJob` are available.
    - `DueJobs` returns only `queued` rows, and `OpenStore` requeues interrupted jobs.
    - The notify-mode delivery rows (`Source: "notify"`, `Delivery: pending`) are written by the poller.
