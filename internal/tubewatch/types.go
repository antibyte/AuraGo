package tubewatch

import (
	"context"
	"errors"
	"fmt"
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
	reseedGen     int64         // bumps when Include Shorts is switched on; SaveChannelPoll writes only for the generation it read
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
	VideoID        string        `json:"video_id"`
	State          JobState      `json:"state"`
	Reason         string        `json:"reason,omitempty"`
	Attempts       int           `json:"attempts"`
	CaptionTries   int           `json:"caption_tries"`
	Manual         bool          `json:"manual"`
	Source         string        `json:"source,omitempty"`
	NextRunAt      time.Time     `json:"next_run_at"`
	Delivery       DeliveryState `json:"delivery,omitempty"`
	DeliveryError  string        `json:"delivery_error,omitempty"`
	CreatedAt      time.Time     `json:"created_at"`
	UpdatedAt      time.Time     `json:"updated_at"`
	DeliveryNextAt time.Time     `json:"-"` // when the single delivery retry becomes due
	FinishedAt     time.Time     `json:"-"` // when the job reached a terminal state; base of the manual cooldown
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

	// ErrManualLimit: the fixed per-day cap on manual summary requests is used up.
	ErrManualLimit = fmt.Errorf("%w: manual summary limit reached", ErrRateLimited)
	// ErrResolveBusy: both channel-resolve slots are taken.
	ErrResolveBusy = fmt.Errorf("%w: already resolving other channels", ErrRateLimited)
)

// ManualSummaryDailyLimit caps manual summary requests (UI and agent tool) per local day.
const ManualSummaryDailyLimit = 50

type Segment struct {
	Start int
	Text  string
}

type Transcript struct {
	Text     string
	Segments []Segment
	Language string
	Source   string
	Duration int // known video length in seconds; 0 when no source reported one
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
