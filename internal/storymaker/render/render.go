package render

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"runtime/debug"
	"strings"
	"sync"
	"time"

	"aurago/internal/fileutil"
	"aurago/internal/security"
	"aurago/internal/storymaker"
	"aurago/internal/videostudio"
)

// DefaultTransport is the frame transport used when storymaker.render.transport is empty. The
// transport spike (plan task B12) measured png as the fastest of the four deterministic transports
// on the production path (strict proxy and CDP guard active): 10 to 16 fps at 1080p against 4.5
// for lossless WebP, 4.1 for screenshots and 1.5 for raw RGBA on the development box.
const DefaultTransport = TransportPNG

// measuredFPS is the rendering speed the render timeout assumes per transport: the slowest rate the
// spike measured, cut by about 40 percent for hosts slower than the development box. The timeout is
// max(render.timeout_seconds, 3 x frames / measuredFPS), so a 15-minute video (27000 frames at 30
// fps) gets 13500 s with png, inside the 14400 s ceiling of render.timeout_seconds.
var measuredFPS = map[string]float64{TransportPNG: 6, TransportWebP: 2.5, TransportRaw: 1, TransportScreenshot: 2.5}

// ProjectsRoot is the desktop folder of the projects.
const ProjectsRoot = "Documents/Storymaker"

// The waits of a render; variables so the tests can shorten them.
var (
	reportWait      = 3 * time.Minute
	noFrameWatchdog = 10 * time.Second
)

// frameDeadlineMS is the per-frame deadline offered to the render page (see PageParams).
const frameDeadlineMS = 5000

const (
	maxOutputBytes     = int64(2) << 30
	minFreeStagingByte = int64(256) << 20
	proxyHeaderTimeout = 5 * time.Minute
)

// Publisher writes render outputs into the desktop workspace.
type Publisher interface {
	// WriteStream creates path from r and fails when it exists (create-only). max is the size budget.
	WriteStream(ctx context.Context, path string, r io.Reader, max int64) error
	// WriteBytes writes a small file, replacing an earlier one.
	WriteBytes(ctx context.Context, path string, data []byte) error
}

// Settings are the render settings of one job, read when it starts.
type Settings struct {
	Preview            *storymaker.ScenePreview
	TimeoutSeconds     int
	MaxDurationSeconds int
	BrowserPath        string
	Transport          string // "" selects DefaultTransport
	FFmpegPath         string
	FFprobePath        string // empty fails the job with ffmpeg_unavailable
	Encoder            videostudio.Encoder
	EncoderName        string
	Limits             storymaker.Limits
	LogicalCPUs        int   // runtime.NumCPU() in production
	FreeMemoryMB       int64 // available memory in MiB; 0 means unknown, no memory bound
	// Stills makes a compile check take one still per measured scene in the same browser run (only CompileCheck reads it).
	Stills bool
	// Shots asks a compile check for pictures of these scenes in the same run (only CompileCheck reads it). With ShotSheet the
	// pictures come as one contact sheet.
	Shots     []storymaker.ShotRequest
	ShotSheet bool
}

// Deps are the services a render needs.
type Deps struct {
	// Dir is <DataDir>/storymaker.
	Dir string
	// UI is the ui tree (production: webassets.Namespace("ui")).
	UI        fs.FS
	Catalog   *storymaker.Catalog
	Projects  *storymaker.ProjectStore
	Browsers  *Browsers
	Publisher Publisher
	Settings  func(ctx context.Context) (Settings, error)
	Logger    *slog.Logger
	// MusicKey returns the key of the story's music. nil means key "".
	MusicKey storymaker.MusicKeyResolver

	// OpenPage starts the browser; nil uses the real Chrome. Tests replace it.
	OpenPage pageOpener
	// FrameObserver, when set, sees every frame before it is encoded (the transport spike and the
	// determinism test hash them). It must not keep or change data.
	FrameObserver func(n int, transport string, data []byte)
	// SessionTweak, when set, may change the browser session options before the browser starts (tests
	// switch the guard or the proxy off to measure and to prove each layer).
	SessionTweak func(o *sessionOptions)
	// ReportObserver, when set, sees every compile report body the page posts.
	ReportObserver func(body []byte)
	// Library copies the finished MP4 into the video library and returns its desktop path; nil skips the copy.
	Library func(ctx context.Context, slug string, r io.Reader, size int64) (string, error)
	// WorkspaceFree returns the free bytes of the desktop workspace; nil skips the check.
	WorkspaceFree func() (int64, error)
	// mixHook, when set, runs where the mix runs, on the mix context. Tests hold the start with it.
	mixHook func(ctx context.Context, run *renderRun) error
	// ListenerObserver, when set, receives the request counts of the listener when the job ends.
	ListenerObserver func(counts map[string]int64)
}

// Plan is the snapshot of a render request: the validated story after defaults and the bundles of
// its code scenes, taken when the job is queued (so edits while it waits change nothing).
type Plan struct {
	ProjectID   string
	Story       storymaker.Story
	StoryJSON   []byte
	Bundles     map[string][]byte
	FormaModels []storymaker.FormaModel
	FormaFiles  map[string][]byte
	StoryETag   string
	Music       *storymaker.MusicRef // nil unless the key's file and meta exist; volume 0 has no key
	Blocks      []storymaker.NarrationBlock
	AudioInfo   storymaker.AudioInfo
	// AudioJSON is AudioInfo marshalled once. boot.audio_info serves these bytes, so app and render compile the same input.
	AudioJSON []byte
	Options   RenderOptions
}

// PrepareError is a request that cannot become a job.
type PrepareError struct {
	Code    string
	Message string
	Issues  []storymaker.Issue
	// Stale is true when the story changed since the caller read it (HTTP 412).
	Stale bool
	// Missing and Chars go with CodeNarrationIncomplete.
	Missing []storymaker.MissingBlock
	Chars   storymaker.CharCounts
	// MusicKey and MusicIssue go with CodeMusicIncomplete. A moved source has no key and the issue "source_missing".
	MusicKey   string
	MusicIssue string
}

func (e *PrepareError) Error() string { return e.Code + ": " + e.Message }

// Runner executes render jobs.
type Runner struct{ deps Deps }

// NewRunner returns a Runner. Deps.Logger defaults to slog.Default().
func NewRunner(deps Deps) *Runner {
	if deps.Logger == nil {
		deps.Logger = slog.Default()
	}
	if deps.OpenPage == nil {
		deps.OpenPage = openSession
	}
	return &Runner{deps: deps}
}

// Prepare reads the project's story, checks it against ifMatch (an etag; "" skips the check),
// decodes, defaults and validates it like the save endpoint does and collects the bundles of its
// code scenes. A story with an error issue is refused with CodeInvalidStory and the issues.
func (r *Runner) Prepare(ctx context.Context, projectID, ifMatch string, st Settings, opts RenderOptions) (*Plan, error) {
	plan, err := r.prepareStory(ctx, projectID, ifMatch, st, opts)
	if err != nil {
		return nil, err
	}
	plan.Options = opts
	return plan, nil
}

func (r *Runner) prepareStory(ctx context.Context, projectID, ifMatch string, st Settings, opts RenderOptions) (*Plan, error) {
	return r.prepareCore(ctx, projectID, ifMatch, st, opts, checkAudioGates)
}

// prepareCore builds the plan. gate judges the stored audio after validation and before the code bundles, so the order
// of the refusals stays the same. A nil gate skips it: the compile check estimates what has no audio.
func (r *Runner) prepareCore(ctx context.Context, projectID, ifMatch string, st Settings, opts RenderOptions, gate func(answer storymaker.AudioAnswer, musicKey string) error) (*Plan, error) {
	data, etag, err := r.deps.Projects.LoadStory(ctx, projectID)
	if err != nil {
		return nil, err
	}
	if ifMatch != "" && ifMatch != etag {
		return nil, &PrepareError{Code: "stale_story", Message: "The story changed since it was loaded.", Stale: true}
	}
	if st.Preview != nil {
		if st.Preview.ETag != etag || gate != nil {
			return nil, &PrepareError{Code: "stale_story", Message: "Draft preview expired.", Stale: true}
		}
		data, err = storymaker.CanonicalJSON(st.Preview.Story)
		if err != nil {
			return nil, err
		}
	}
	story, issues, err := storymaker.DecodeStory(data, st.Limits)
	if err != nil {
		var de *storymaker.DecodeError
		if errors.As(err, &de) {
			return nil, &PrepareError{Code: CodeInvalidStory, Message: de.Message, Issues: de.Issues}
		}
		return nil, err
	}
	_ = issues
	storymaker.ApplyDefaults(&story)
	storymaker.ApplyPhononVoices(&story, r.deps.Catalog)
	if opts.Silent {
		storymaker.SilenceSnapshot(&story)
	}
	storymaker.ApplyCaptionOverride(&story, opts.BurnInCaptions)
	issues = storymaker.Validate(&story, r.deps.Catalog, st.Limits)
	status, err := r.deps.Projects.CodeSceneStatus(ctx, projectID)
	if err != nil {
		return nil, err
	}
	if st.Preview != nil && len(st.Preview.Bundle) > 0 {
		status = append(status, storymaker.CodeSceneStatus{SceneID: st.Preview.ID, OK: true})
	}
	issues = append(issues, storymaker.CodeSceneIssues(&story, status)...)
	if storymaker.HasErrors(issues) {
		first := issues[0]
		for _, is := range issues {
			if is.Severity == storymaker.SeverityError {
				first = is
				break
			}
		}
		return nil, &PrepareError{Code: CodeInvalidStory, Message: clip(first.Message, 300), Issues: issues}
	}
	// The gate names the music key in its refusal, and the answer has no key while Music is null. Keep what the one
	// resolve of this answer returned.
	musicKey := ""
	resolve := r.deps.MusicKey
	if resolve != nil {
		resolve = func(ctx context.Context, m *storymaker.Music) (string, error) {
			key, err := r.deps.MusicKey(ctx, m)
			musicKey = key
			return key, err
		}
	}
	answer, err := r.deps.Projects.AudioAnswer(ctx, projectID, &story, resolve)
	if err != nil {
		return nil, err
	}
	audioInfo := answer.Info()
	audioJSON, err := json.Marshal(audioInfo)
	if err != nil {
		return nil, err
	}
	if gate != nil {
		if err := gate(answer, musicKey); err != nil {
			return nil, err
		}
	}
	bundles := map[string][]byte{}
	for _, sc := range story.Scenes {
		if sc.Kind != "code" {
			continue
		}
		if st.Preview != nil && sc.ID == st.Preview.ID && len(st.Preview.Bundle) > 0 {
			bundles[sc.ID] = st.Preview.Bundle
			continue
		}
		b, err := r.deps.Projects.LoadCodeBundle(ctx, projectID, sc.ID)
		if err != nil {
			return nil, &PrepareError{Code: CodeCodeError, Message: "The code scene " + sc.ID + " has no bundle: " + clip(err.Error(), 200)}
		}
		bundles[sc.ID] = b
	}
	models, files, err := r.deps.Projects.SnapshotForma(ctx, projectID, &story)
	if err != nil {
		return nil, &PrepareError{Code: CodeInvalidStory, Message: "A project Forma model is missing, damaged or too large."}
	}
	storyJSON, err := storymaker.CanonicalJSON(story)
	if err != nil {
		return nil, err
	}
	return &Plan{ProjectID: projectID, Story: story, StoryJSON: storyJSON, Bundles: bundles, FormaModels: models, FormaFiles: files, StoryETag: etag, Music: answer.Music, Blocks: storymaker.Blocks(&story), AudioInfo: audioInfo, AudioJSON: audioJSON}, nil
}

// checkAudioGates refuses a story whose stored audio is not complete: narration first, then music. It reads nothing
// itself and judges the answer the plan is built from, so a music job that ends during Prepare cannot pass this gate
// and leave the plan without music. musicKey is what the resolver returned for that answer.
// Volume 0 has one owner, the resolver: it returns "", so that music needs nothing.
func checkAudioGates(answer storymaker.AudioAnswer, musicKey string) error {
	if len(answer.Missing) > 0 {
		return &PrepareError{
			Code:    CodeNarrationIncomplete,
			Message: fmt.Sprintf("%d narration blocks have no audio yet. Generate the narration first.", len(answer.Missing)),
			Missing: answer.Missing,
			Chars:   answer.Chars,
		}
	}
	if answer.MusicIssue != "" {
		return &PrepareError{Code: CodeMusicIncomplete, Message: "The music source no longer exists. Choose another file.", MusicIssue: answer.MusicIssue}
	}
	if answer.Music != nil || musicKey == "" {
		return nil
	}
	return &PrepareError{Code: CodeMusicIncomplete, Message: "The background music is not stored yet. Generate it first.", MusicKey: musicKey}
}

// CanvasSize returns the export size of an aspect: 1920x1080, 1080x1920 or 1080x1080.
func CanvasSize(aspect string) (int, int) {
	switch aspect {
	case "9:16":
		return 1080, 1920
	case "1:1":
		return 1080, 1080
	}
	return 1920, 1080
}

// ChooseTransport resolves the configured transport.
func ChooseTransport(configured string) string {
	switch configured {
	case TransportPNG, TransportWebP, TransportRaw, TransportScreenshot:
		return configured
	}
	return DefaultTransport
}

// RenderTimeout is max(render.timeout_seconds, 3 x frame_count / measured fps of the transport).
func RenderTimeout(timeoutSeconds, frames int, transport string) time.Duration {
	base := time.Duration(timeoutSeconds) * time.Second
	fps := measuredFPS[transport]
	if fps <= 0 {
		fps = 4
	}
	scaled := time.Duration(3 * float64(frames) / fps * float64(time.Second))
	if scaled > base {
		return scaled
	}
	return base
}

// Run is the RunFunc of the job manager.
func (r *Runner) Run(ctx context.Context, job Job, payload any, h *Handle) (Output, error) {
	plan, ok := payload.(*Plan)
	if !ok || plan == nil {
		return Output{}, Fail(CodeRenderFailed, "The render job has no snapshot.")
	}
	settings, err := r.deps.Settings(ctx)
	if err != nil {
		var je *JobError
		if errors.As(err, &je) {
			return Output{}, je
		}
		return Output{}, Fail(CodeFFmpegUnavailable, "%v", err)
	}
	run := &renderRun{r: r, job: job, h: h, plan: plan, st: settings, failCh: make(chan *JobError, 1), reportCh: make(chan struct{}), doneCh: make(chan struct{})}
	return run.execute(ctx)
}

// renderRun is the state of one running render.
type renderRun struct {
	r    *Runner
	job  Job
	h    *Handle
	plan *Plan
	st   Settings

	transport  string
	width      int
	height     int
	fps        int
	frameLimit int
	encoder    videostudio.Encoder
	encName    string
	output     string // staging MP4
	ingest     *Ingest
	base       string
	prefix     string
	token      string
	catVersion string

	failCh   chan *JobError
	reportCh chan struct{}
	doneCh   chan struct{}

	// page is set under mu before Navigate, because driveScreenshots needs it.
	page browserPage
	// mixCtx derives from the job ctx and is created in execute before the page opens.
	mixCtx    context.Context
	cancelMix context.CancelFunc
	// onReport adds to mixWG under mu before it starts the goroutine, and never once mixClosed is set (also under mu), so
	// Add cannot run concurrently with or after Wait.
	mixWG     sync.WaitGroup
	mixClosed bool
	// startCh is closed once FFmpeg runs or the start failed; startErr is read after that.
	startCh  chan struct{}
	startErr *JobError
	// audioPath is set under mu before the first FFmpeg start. startFFmpeg reads it, so recoverEncoder keeps the mix.
	audioPath string
	// mixResult and warnings are guarded by mu.
	mixResult MixResult
	warnings  []JobWarning

	mu        sync.Mutex
	ctx       context.Context
	reported  bool
	restarted bool
	frames    int
	ff        *FFmpeg
	watchdog  *time.Timer
	closeDone sync.Once
	report    compileReport
	startedAt time.Time
	renderEnd time.Time
}

// fail records the first failure of the run.
func (run *renderRun) fail(err *JobError) {
	select {
	case run.failCh <- err:
	default:
	}
	if run.ingest != nil {
		run.ingest.Stop()
	}
}

func (run *renderRun) execute(ctx context.Context) (Output, error) {
	r, h := run.r, run.h
	run.ctx = ctx
	run.startedAt = time.Now()
	aspect := run.plan.Story.Format.Aspect
	run.width, run.height = CanvasSize(aspect)
	run.fps = run.plan.Story.Format.FPS
	if run.fps <= 0 {
		run.fps = storymaker.DefaultFPS
	}
	run.transport = ChooseTransport(run.st.Transport)
	run.frameLimit = int(run.st.Limits.MaxDurationSeconds) * run.fps
	if run.frameLimit <= 0 {
		run.frameLimit = run.st.MaxDurationSeconds * run.fps
	}
	run.encoder, run.encName = run.plan.Options.encoder(run.st.Encoder), run.st.EncoderName
	if run.encName == "" {
		run.encName = videostudio.CodecX264
		if run.encoder.Hardware() {
			run.encName = run.encoder.Codec
		}
	}
	run.catVersion = r.deps.Catalog.Version()
	h.SetPhase(PhaseStarting)

	if run.st.FFmpegPath == "" {
		return Output{}, Fail(CodeFFmpegUnavailable, "FFmpeg was not found.")
	}
	if run.st.FFprobePath == "" {
		return Output{}, Fail(CodeFFmpegUnavailable, "FFprobe was not found.")
	}
	// A first export may download the pinned Chromium. That happens before the render clock starts
	// (wait), so the render timeout bounds it here; OpenPage keeps the job context, because rod ties
	// the browser's lifetime to the context it is given.
	setupTimeout := time.Duration(run.st.TimeoutSeconds) * time.Second
	if setupTimeout <= 0 {
		setupTimeout = time.Hour
	}
	setupCtx, cancelSetup := context.WithTimeout(ctx, setupTimeout)
	status, bin := r.deps.Browsers.Ensure(setupCtx, run.st.BrowserPath, func(done, total int64) {
		if total > 0 {
			h.SetProgress(0.05 * float64(done) / float64(total))
		}
	})
	cancelSetup()
	if !status.Ready {
		return Output{}, Fail(CodeBrowserUnavailable, "%s", status.Issue)
	}

	staging := filepath.Join(StagingRoot(r.deps.Dir), run.job.ID)
	if err := os.MkdirAll(staging, 0o700); err != nil {
		return Output{}, Fail(CodeRenderFailed, "The render folder could not be created: %v", err)
	}
	defer os.RemoveAll(staging)
	defer func() {
		run.mu.Lock()
		if run.watchdog != nil {
			run.watchdog.Stop()
		}
		run.mu.Unlock()
	}()
	if free, err := fileutil.FreeDiskBytes(staging); err == nil && free < minFreeStagingByte {
		return Output{}, Fail(CodeRenderFailed, "Not enough free disk space for the render (%d MB free).", free>>20)
	}
	run.output = filepath.Join(staging, "out.mp4")

	snap, err := run.snapshot()
	if err != nil {
		return Output{}, Fail(CodeRenderFailed, "%v", err)
	}
	prefix, err := NewPrefix()
	if err != nil {
		return Output{}, Fail(CodeRenderFailed, "%v", err)
	}
	// NewPrefix gives 128 bits from crypto/rand as 32 hex characters, which is what the token needs too.
	token, err := NewPrefix()
	if err != nil {
		return Output{}, Fail(CodeRenderFailed, "%v", err)
	}
	run.prefix, run.token = prefix, token
	h.SetPrefixHash(HashPrefix(prefix))
	workers := ChooseWorkers(run.transport, run.st.LogicalCPUs, run.st.FreeMemoryMB, run.width, run.height, parallelChunk,
		storyUsesCJK(&run.plan.Story, r.deps.Catalog.Glyphs()), codeSceneCount(&run.plan.Story))
	if r.deps.Catalog.Schema == storymaker.CatalogSchema {
		files := r.deps.Catalog.DeliveryFiles()
		for _, m := range run.plan.FormaModels {
			files = append(files, m.File())
		}
		workers = BoundRasterWorkers(workers, run.st.FreeMemoryMB, files)
	}
	run.ingest = NewIngest(IngestConfig{Width: run.width, Height: run.height, Transport: run.transport, FrameLimit: run.frameLimit})
	listener, err := StartListener(prefix, snap, PageParams{Width: run.width, Height: run.height, FPS: run.fps, Transport: run.transport, FrameLimit: run.frameLimit, FrameDeadlineMS: frameDeadlineMS, Workers: workers, Chunk: parallelChunk, PreRoll: renderPreRoll, Token: token, AudioInfo: run.plan.AudioJSON},
		Hooks{Report: run.onReport, Frame: run.onFrame, Error: run.onPageError, Start: run.onStart})
	if err != nil {
		return Output{}, Fail(CodeRenderFailed, "%v", err)
	}
	defer listener.Close()
	run.base = listener.Base()
	if obs := r.deps.ListenerObserver; obs != nil {
		defer func() { obs(listener.Counts()) }()
	}

	origin, _ := url.Parse(listener.Origin())
	maxFrame := MaxFrameBytes(IngestConfig{Width: run.width, Height: run.height, Transport: run.transport})
	proxy, err := security.StartStrictCaptureProxy(origin, security.CaptureProxyLimits{
		MaxConcurrent:         16,
		MaxConnections:        400 + run.frameLimit,
		MaxBytes:              int64(run.frameLimit)*maxFrame + (256 << 20),
		ResponseHeaderTimeout: proxyHeaderTimeout,
	})
	if err != nil {
		return Output{}, Fail(CodeRenderFailed, "%v", err)
	}
	defer proxy.Close()

	opts := sessionOptions{Bin: bin, Profile: filepath.Join(staging, "profile"), ProxyAddr: proxy.Addr(), Base: run.base, Width: run.width, Height: run.height}
	if r.deps.SessionTweak != nil {
		r.deps.SessionTweak(&opts)
	}
	run.startCh = make(chan struct{})
	run.mixCtx, run.cancelMix = context.WithCancel(ctx)
	page, err := r.deps.OpenPage(ctx, opts)
	if err != nil {
		if ctx.Err() != nil {
			return Output{}, ctx.Err()
		}
		return Output{}, Fail(CodeBrowserUnavailable, "%s", launchIssue(err))
	}
	defer page.Close()
	defer func() {
		run.mu.Lock()
		ff := run.ff
		run.mu.Unlock()
		if ff != nil {
			ff.Discard()
		}
	}()
	// Runs before the discard above: stop the mix and wait, so FFmpeg never starts or is in run.ff.
	defer func() {
		run.mu.Lock()
		run.mixClosed = true
		run.mu.Unlock()
		run.cancelMix()
		run.mixWG.Wait()
	}()
	run.mu.Lock()
	run.page = page
	run.mu.Unlock()

	h.SetPhase(PhaseCompiling)
	h.SetProgress(0.05)
	if err := page.Navigate(ctx, run.base+"/"); err != nil {
		if ctx.Err() != nil {
			return Output{}, ctx.Err()
		}
		return Output{}, Fail(CodeRenderFailed, "The render page could not be opened: %v", err)
	}

	if err := run.wait(ctx, page); err != nil {
		return Output{}, err
	}
	return run.finish(ctx)
}

// wait runs until the last frame was accepted or the job failed, timed out or was cancelled.
func (run *renderRun) wait(ctx context.Context, page browserPage) error {
	reportTimer := time.NewTimer(reportWait)
	defer reportTimer.Stop()
	overall := time.NewTimer(RenderTimeout(run.st.TimeoutSeconds, 0, run.transport))
	defer overall.Stop()
	reportC := run.reportCh
	reportTimeout := reportTimer.C
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case je := <-run.failCh:
			return je
		case <-page.Crashed():
			return Fail(CodeRenderFailed, "The browser tab crashed.")
		case <-reportC:
			reportC = nil
			reportTimeout = nil
			// The report is in: the frame count is known and fixes the timeout.
			if !overall.Stop() {
				select {
				case <-overall.C:
				default:
				}
			}
			run.mu.Lock()
			frameCount := run.report.FrameCount
			run.mu.Unlock()
			overall.Reset(RenderTimeout(run.st.TimeoutSeconds, frameCount, run.transport))
		case <-reportTimeout:
			msg := "The render page did not report within " + reportWait.String() + "."
			if status := page.Status(ctx); status != "" && status != "null" {
				msg += " Page status: " + clip(withoutSecrets(status, run.prefix, run.token), 300)
			}
			return Fail(CodeRenderFailed, "%s", msg)
		case <-overall.C:
			run.mu.Lock()
			frameCount := run.report.FrameCount
			run.mu.Unlock()
			return Fail(CodeRenderTimeout, "The render took longer than %s and was stopped.", RenderTimeout(run.st.TimeoutSeconds, frameCount, run.transport).Round(time.Second))
		case <-run.doneCh:
			return nil
		}
	}
}

// finish encodes the tail, publishes the files and returns the output.
func (run *renderRun) finish(ctx context.Context) (Output, error) {
	h := run.h
	run.mu.Lock()
	ff := run.ff
	if run.watchdog != nil {
		run.watchdog.Stop()
	}
	run.mu.Unlock()
	h.SetPhase(PhaseEncoding)
	if ff == nil {
		return Output{}, Fail(CodeRenderFailed, "The encoder is missing.")
	}
	// The file is nearly complete here. What is left is the encoder's tail and the +faststart rewrite of all of it.
	// A failed stat leaves the 120 s floor, and the check below reports a missing file.
	var written int64
	if partial, err := os.Stat(run.output); err == nil {
		written = partial.Size()
	}
	if err := ff.Wait(ctx, postEncodeLimit(written)); err != nil {
		if ctx.Err() != nil {
			return Output{}, ctx.Err()
		}
		return Output{}, Fail(CodeRenderFailed, "%v", err)
	}
	info, err := os.Stat(run.output)
	if err != nil || !info.Mode().IsRegular() || info.Size() == 0 {
		return Output{}, Fail(CodeRenderFailed, "The encoder produced no file.")
	}
	if info.Size() > maxOutputBytes {
		return Output{}, Fail(CodeRenderFailed, "The video is larger than %d GB.", maxOutputBytes>>30)
	}
	probe, err := ProbeOutput(ctx, run.st.FFprobePath, run.output, postEncodeLimit(info.Size()))
	if err != nil {
		if ctx.Err() != nil {
			return Output{}, ctx.Err()
		}
		return Output{}, Fail(CodeRenderFailed, "The video could not be checked: %v", err)
	}
	if err := CheckOutput(probe, run.report.FrameCount); err != nil {
		return Output{}, Fail(CodeRenderFailed, "The video failed the frame check: %v", err)
	}

	h.SetPhase(PhaseWriting)
	h.SetProgress(0.97)
	slug := storymaker.Slugify(run.plan.Story.Title, run.plan.ProjectID)
	exportDir := ProjectsRoot + "/" + run.plan.ProjectID + "/exports"
	outPath := exportDir + "/" + slug + "-" + run.job.ID[:8] + ".mp4"
	file, err := os.Open(run.output)
	if err != nil {
		return Output{}, Fail(CodeRenderFailed, "The video could not be read: %v", err)
	}
	defer file.Close()
	if err := run.r.deps.Publisher.WriteStream(ctx, outPath, file, maxOutputBytes); err != nil {
		if ctx.Err() != nil {
			return Output{}, ctx.Err()
		}
		return Output{}, Fail(CodeRenderFailed, "The video could not be saved to the project: %v", err)
	}
	published := Output{Path: outPath, Size: info.Size()}
	run.publishExtras(ctx, slug, exportDir, &published)
	meta := map[string]any{
		"job_id": run.job.ID, "title": run.plan.Story.Title, "output_path": outPath, "size": info.Size(),
		"frames": run.report.FrameCount, "duration_ms": run.report.DurationMS, "fps": run.fps, "width": run.width, "height": run.height,
		"encoder": run.currentEncoderName(), "transport": run.transport, "catalog_version": run.catVersion,
		"created_at": time.Now().UTC().Format(time.RFC3339), "render_seconds": time.Since(run.startedAt).Seconds(),
	}
	run.addRecordExtras(meta, published)
	if data, err := json.MarshalIndent(meta, "", "  "); err == nil {
		if err := run.r.deps.Publisher.WriteBytes(ctx, exportDir+"/"+run.job.ID+".json", append(data, '\n')); err != nil {
			run.r.deps.Logger.Warn("[Storymaker] The export record could not be written", "error", err)
		}
	}
	return published, nil
}

// publishExtras writes the stems and subtitles into exports/<slug>-<job8>/. A failed extra leaves the MP4
// alone and becomes a warning.
func (run *renderRun) publishExtras(ctx context.Context, slug, exportDir string, out *Output) {
	opts := run.plan.Options
	dir := exportDir + "/" + slug + "-" + run.job.ID[:8]
	if opts.Stems {
		out.Stems = run.publishStems(ctx, dir)
	}
	if opts.SRT {
		out.SRT = run.publishSubtitle(ctx, dir+"/captions.srt", WriteSRT(run.report.Captions))
	}
	if opts.VTT {
		out.VTT = run.publishSubtitle(ctx, dir+"/captions.vtt", WriteVTT(run.report.Captions))
	}
	if run.r.deps.Library != nil {
		if err := run.publishLibrary(ctx, slug, out); err != nil {
			run.warn(warnLibraryFailed, "The copy in Videos/Storymaker could not be written: "+run.scrubbed(err))
		}
	}
}

func (run *renderRun) publishLibrary(ctx context.Context, slug string, out *Output) error {
	if err := run.workspaceHolds(out.Size); err != nil {
		return err
	}
	file, err := os.Open(run.output)
	if err != nil {
		return err
	}
	defer file.Close()
	target, err := run.r.deps.Library(ctx, slug, file, out.Size)
	if err != nil {
		return err
	}
	out.Library = target
	return nil
}

// workspaceHolds refuses an extra the desktop workspace has no room for. The stream path has no check of its own.
func (run *renderRun) workspaceHolds(size int64) error {
	free := run.r.deps.WorkspaceFree
	if free == nil {
		return nil
	}
	n, err := free()
	if err != nil {
		return err
	}
	if n < size+minFreeStagingByte {
		return fmt.Errorf("only %d MB are free on the desktop workspace", n>>20)
	}
	return nil
}

func (run *renderRun) publishStems(ctx context.Context, dir string) *OutputStems {
	run.mu.Lock()
	peaks := run.mixResult.StemPeak
	run.mu.Unlock()
	stems := &OutputStems{}
	for i, stem := range []struct {
		name   string
		target *string
	}{{"narration", &stems.Narration}, {"music", &stems.Music}, {"sfx", &stems.SFX}} {
		if peaks[i] <= 0 {
			continue // a silent stem is omitted
		}
		target := dir + "/" + stem.name + ".wav"
		if err := run.publishStem(ctx, stem.name, target); err != nil {
			run.warn(warnStemFailed, "The "+stem.name+" stem could not be saved: "+run.scrubbed(err))
			continue
		}
		*stem.target = target
	}
	return stems
}

func (run *renderRun) publishStem(ctx context.Context, name, target string) error {
	file, err := os.Open(filepath.Join(filepath.Dir(run.output), "stem-"+name+".wav"))
	if err != nil {
		return err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return err
	}
	if info.Size() > maxOutputBytes {
		return fmt.Errorf("the file is larger than %d GB", maxOutputBytes>>30)
	}
	if err := run.workspaceHolds(info.Size()); err != nil {
		return err
	}
	return run.r.deps.Publisher.WriteStream(ctx, target, file, maxOutputBytes)
}

func (run *renderRun) publishSubtitle(ctx context.Context, target string, data []byte) string {
	err := run.workspaceHolds(int64(len(data)))
	if err == nil {
		err = run.r.deps.Publisher.WriteBytes(ctx, target, data)
	}
	if err != nil {
		run.warn(warnSubtitleFailed, "The subtitle file "+path.Base(target)+" could not be saved: "+run.scrubbed(err))
		return ""
	}
	return target
}

// addRecordExtras adds the phase 2 fields to the export record. The loudness is the level after the master
// gain. MixResult stores a silent reading as -70, so the values are finite and JSON can hold them.
func (run *renderRun) addRecordExtras(meta map[string]any, out Output) {
	if out.Stems != nil {
		meta["stems"] = out.Stems
	}
	if out.SRT != "" {
		meta["srt"] = out.SRT
	}
	if out.VTT != "" {
		meta["vtt"] = out.VTT
	}
	if out.Library != "" {
		meta["library"] = out.Library
	}
	run.mu.Lock()
	warnings := append([]JobWarning(nil), run.warnings...)
	mixed, res := run.audioPath != "", run.mixResult
	run.mu.Unlock()
	if len(warnings) > 0 {
		meta["warnings"] = warnings
	}
	if mixed {
		meta["loudness"] = map[string]float64{"i": res.PreI + res.MasterGainDB, "tp": res.PreTP + res.MasterGainDB, "master_gain_db": res.MasterGainDB}
	}
	meta["cue_precision"] = run.report.CuePrecision
}

func (run *renderRun) currentEncoderName() string {
	run.mu.Lock()
	defer run.mu.Unlock()
	if run.restarted {
		return videostudio.CodecX264
	}
	return run.encName
}

// snapshot copies everything the page may read.
func (run *renderRun) snapshot() (*Snapshot, error) {
	ui := run.r.deps.UI
	cat := run.r.deps.Catalog
	snap := &Snapshot{Story: run.plan.StoryJSON, CatalogFiles: map[string][]byte{}, CodeBundles: run.plan.Bundles}
	read := func(name string) ([]byte, error) {
		data, err := fs.ReadFile(ui, name)
		if err != nil {
			return nil, fmt.Errorf("read %s: %w", name, err)
		}
		return data, nil
	}
	var err error
	if snap.HostBundle, err = read("js/storymaker/host.bundle.js"); err != nil {
		return nil, err
	}
	if snap.PlayerBundle, err = read("js/storymaker/player.bundle.js"); err != nil {
		return nil, err
	}
	snap.VendorBundle, err = read("js/vendor/storymaker/runtime.js")
	if err != nil && cat.Schema == storymaker.CatalogSchema {
		return nil, err
	}
	files := map[string]bool{"catalog.json": true}
	delivery := map[string]storymaker.CatalogFile{}
	for _, file := range cat.DeliveryFiles() {
		if file.Type != "audio/wav" {
			files[file.Path] = true
			delivery[file.Path] = file
		}
	}
	if cat.Rig.File != "" {
		files[cat.Rig.File] = true
	}
	if glyphs := cat.GlyphsFile(); glyphs != "" {
		files[glyphs] = true
	}
	if icons := cat.IconsFile(); icons != "" {
		files[icons] = true
	}
	for _, e := range cat.Entries() {
		if e.File != "" && e.Kind != "sfx" { // the page never reads WAVs
			files[e.File] = true
		}
	}
	for rel := range files {
		if rel == "catalog.json" && cat.Schema == storymaker.CatalogSchema {
			snap.CatalogFiles[rel] = cat.ManifestJSON()
			if len(snap.CatalogFiles[rel]) == 0 {
				return nil, fmt.Errorf("the verified catalog manifest is unavailable")
			}
			continue
		}
		clean := path.Clean(rel)
		if clean != rel || !fs.ValidPath(clean) || strings.HasPrefix(clean, "/") {
			return nil, fmt.Errorf("the catalog names an unsafe file %q", rel)
		}
		if meta, ok := delivery[rel]; ok {
			file, openErr := ui.Open("img/storymaker/" + rel)
			if openErr != nil {
				return nil, fmt.Errorf("read catalog dependency %s: %w", rel, openErr)
			}
			data, readErr := io.ReadAll(io.LimitReader(file, meta.Bytes+1))
			closeErr := file.Close()
			if readErr != nil || closeErr != nil || int64(len(data)) != meta.Bytes || fmt.Sprintf("%x", sha256.Sum256(data)) != meta.SHA256 {
				return nil, fmt.Errorf("catalog dependency %s changed before the render snapshot", rel)
			}
			snap.CatalogFiles[rel] = data
		} else if snap.CatalogFiles[rel], err = read("img/storymaker/" + rel); err != nil {
			return nil, err
		}
	}
	if err := run.plan.addFormaAssets(snap); err != nil {
		return nil, err
	}
	readFont := func(file string) ([]byte, error) {
		// The prefix is checked on the cleaned path, so "/fonts/../x" cannot pass as a font.
		clean := path.Clean(file)
		rel := strings.TrimPrefix(clean, "/")
		if !strings.HasPrefix(clean, "/fonts/") || !fs.ValidPath(rel) {
			return nil, fmt.Errorf("the catalog font file %q is not a /fonts/ path", file)
		}
		return read(rel)
	}
	catalogFamilies := map[string]bool{}
	for _, f := range cat.Fonts {
		data, err := readFont(f.File)
		if err != nil {
			return nil, err
		}
		catalogFamilies[f.Family] = true
		snap.Fonts = append(snap.Fonts, SnapshotFont{Name: f.Name, Family: f.Family, Weight: f.Weight, File: f.File, Data: data})
	}
	// Every fallback face is offered, and the page fetches one only when compile needs it. A face whose
	// family is a catalog font loads through catalog.fonts, so it is not listed twice.
	if glyphs := cat.Glyphs(); glyphs != nil {
		for _, face := range glyphs.Faces {
			if catalogFamilies[face.Family] {
				continue
			}
			data, err := readFont(face.File)
			if err != nil {
				return nil, err
			}
			snap.Fonts = append(snap.Fonts, SnapshotFont{
				Name: face.ID, Family: face.Family, Weight: 400, File: face.File, Data: data,
				Fallback: true, UnicodeRange: face.UnicodeRange, WeightRange: face.Weight, MaxBytes: face.MaxBytes,
			})
		}
	}
	return snap, nil
}

// onReport is the hook behind POST /report: it validates the report and answers pending at once. The
// mix and the encoder start in startAfterReport, because three timers would cut a mix inside this request.
func (run *renderRun) onReport(body []byte) ReportAnswer {
	if obs := run.r.deps.ReportObserver; obs != nil {
		obs(body)
	}
	run.mu.Lock()
	if run.reported {
		run.mu.Unlock()
		return ReportAnswer{Error: "report_repeated", Message: "A compile report was already accepted."}
	}
	if run.mixClosed {
		run.mu.Unlock()
		return ReportAnswer{Error: "render_closed", Message: "The render is shutting down."}
	}
	run.reported = true
	ids := make([]string, len(run.plan.Story.Scenes))
	for i, sc := range run.plan.Story.Scenes {
		ids[i] = sc.ID
	}
	blocks, captionText, maxEvents := planReportBlocks(run.plan)
	rep, refusal := parseReport(body, reportExpect{FPS: run.fps, Width: run.width, Height: run.height, MaxFrames: run.frameLimit, CatalogVersion: run.catVersion, Catalog: run.r.deps.Catalog, SFXEvents: sfxEventBound(&run.plan.Story, run.r.deps.Catalog), SceneIDs: ids,
		Blocks: blocks, CaptionText: captionText, MaxEvents: maxEvents,
		Prefix: run.prefix, Token: run.token})
	if refusal != nil {
		run.mu.Unlock()
		run.fail(&JobError{Code: refusal.Code, Message: refusal.Message})
		return ReportAnswer{Error: refusal.Code, Message: refusal.Message}
	}
	run.report = rep
	run.frames = rep.FrameCount
	run.mixWG.Add(1)
	close(run.reportCh)
	go run.startAfterReport()
	run.mu.Unlock()
	return ReportAnswer{Pending: true}
}

// onStart is the hook behind GET /start: 404 until a report was accepted, then it holds at most
// startHold and answers pending, start or the failure of the start.
func (run *renderRun) onStart(ctx context.Context) (StartAnswer, int) {
	run.mu.Lock()
	accepted := run.frames > 0
	run.mu.Unlock()
	if !accepted {
		return StartAnswer{}, 404
	}
	timer := time.NewTimer(startHold)
	defer timer.Stop()
	select {
	case <-run.startCh:
		if run.startErr != nil {
			return StartAnswer{Error: run.startErr.Code, Message: run.startErr.Message}, 200
		}
		return StartAnswer{Start: true}, 200
	case <-timer.C:
	case <-ctx.Done():
	}
	return StartAnswer{Pending: true}, 200
}

// failStart ends the start with err: the job fails and the next /start answer carries the error.
func (run *renderRun) failStart(err *JobError) {
	run.startErr = err
	run.fail(err)
	close(run.startCh)
}

// recoverStart is deferred by startAfterReport. This goroutine is out of reach of Manager.safeRun, so without it one bad
// stored file would end the whole server. Only this goroutine closes startCh, so the check cannot race.
func (run *renderRun) recoverStart() {
	rec := recover()
	if rec == nil {
		return
	}
	run.r.deps.Logger.Error("[Storymaker] Recovered from a panic while starting a render", "job", run.job.ID, "panic", rec, "stack", string(debug.Stack()))
	err := Fail(CodeRenderFailed, "The render stopped unexpectedly.")
	select {
	case <-run.startCh:
		run.fail(err)
	default:
		run.failStart(err)
	}
}

// startEncoder starts FFmpeg and the watchdog under run.mu. It returns no encoder and no error when the job is already
// over. The unlock is deferred because a panic must not leave run.mu held: recoverStart fails the job, and execute then
// takes the lock on its way out.
func (run *renderRun) startEncoder() (*FFmpeg, error) {
	run.mu.Lock()
	defer run.mu.Unlock()
	if run.mixCtx.Err() != nil {
		return nil, nil
	}
	ff, err := run.startFFmpeg(run.encoder, run.frames)
	if err != nil {
		return nil, err
	}
	run.ff = ff
	run.watchdog = time.AfterFunc(noFrameWatchdog, func() {
		run.fail(Fail(CodeCodeError, "The page rendered no frame for %s. A code scene may be stuck.", noFrameWatchdog))
	})
	return ff, nil
}

// startAfterReport runs after an accepted report. It prepares the audio, starts FFmpeg, the watchdog and the ingest, and
// then releases the page. The ingest starts after the run lock is released, because the ingest calls back into the run
// while it holds its own lock.
func (run *renderRun) startAfterReport() {
	defer run.mixWG.Done()
	defer run.recoverStart()
	run.h.SetPhase(PhaseMixing)
	if hook := run.r.deps.mixHook; hook != nil {
		if err := hook(run.mixCtx, run); err != nil && run.mixCtx.Err() == nil {
			run.failStart(Fail(CodeRenderFailed, "%v", err))
			return
		}
	}
	if HasAudio(run.plan, run.report) && run.mixCtx.Err() == nil {
		mixPath, res, err := run.mixAudio(run.mixCtx)
		if err != nil && run.mixCtx.Err() == nil {
			run.failStart(run.mixFailure(err))
			return
		}
		if err == nil {
			run.mu.Lock()
			run.audioPath, run.mixResult = mixPath, res
			run.mu.Unlock()
			if res.BedDropped {
				run.warn(warnMusicSilent, "The music track is silent, so the film has no music.")
			}
			for _, code := range res.Warnings {
				run.warn(code, mixWarningMessage(code, res.WarningAt[code]))
			}
			for _, code := range narrationFaults(run.plan) {
				run.warn(code, narrationFaultMessage(code))
			}
		}
	}

	ff, err := run.startEncoder()
	if err != nil {
		run.failStart(Fail(CodeFFmpegUnavailable, "%v", err))
		return
	}
	if ff == nil {
		// The job is over. FFmpeg must not start: on Windows RemoveAll fails while it holds a file.
		run.startErr = Fail(CodeRenderFailed, "The render stopped before it started.")
		close(run.startCh)
		return
	}
	run.mu.Lock()
	page, frames := run.page, run.frames
	run.mu.Unlock()

	run.ingest.Start(frames, ff, run.recoverEncoder, run.onFrameAccepted)
	run.h.SetPhase(PhaseRendering)
	run.h.SetFrames(0, frames)
	close(run.startCh)
	if run.transport == TransportScreenshot {
		go run.driveScreenshots(run.ctx, page)
	}
}

// mixAudio writes staging/mix.wav. ctx is the mix context, so a cancel stops it at the next block.
func (run *renderRun) mixAudio(ctx context.Context) (string, MixResult, error) {
	staging := filepath.Dir(run.output)
	plan, err := run.planMixInput(ctx)
	if err != nil {
		return "", MixResult{}, err
	}
	in, err := run.buildMixInput(ctx, plan, staging)
	if err != nil {
		return "", MixResult{}, err
	}
	mix := filepath.Join(staging, "mix.wav")
	newMeter := func(c context.Context) (*Meter, error) { return StartMeter(c, run.st.FFmpegPath) }
	outputs := MixOutputs{Mix: mix}
	if run.plan.Options.Stems {
		outputs.Narration = filepath.Join(staging, "stem-narration.wav")
		outputs.Music = filepath.Join(staging, "stem-music.wav")
		outputs.SFX = filepath.Join(staging, "stem-sfx.wav")
	}
	res, err := Mix(ctx, in, newMeter, outputs, func(float64) {})
	if err != nil {
		return "", MixResult{}, err
	}
	return mix, res, nil
}

// mixFailure maps a mix error to the job error: a *JobError keeps its code, anything else is render_failed.
func (run *renderRun) mixFailure(err error) *JobError {
	var je *JobError
	if errors.As(err, &je) {
		return je
	}
	return Fail(CodeRenderFailed, "The audio could not be mixed: %s", run.scrubbed(err))
}

// scrubbed is the text of err without the staging folder, because no absolute path may reach the user.
func (run *renderRun) scrubbed(err error) string {
	return clip(strings.ReplaceAll(err.Error(), filepath.Dir(run.output), "<staging>"), 400)
}

// warn adds a warning to the job and keeps it for the export record.
func (run *renderRun) warn(code, message string) {
	run.mu.Lock()
	run.warnings = append(run.warnings, JobWarning{Code: code, Message: clip(message, 400)})
	run.mu.Unlock()
	run.h.AddWarning(code, message)
}

func (run *renderRun) startFFmpeg(enc videostudio.Encoder, frames int) (*FFmpeg, error) {
	return StartFFmpeg(run.ctx, FFmpegConfig{
		Path: run.st.FFmpegPath, Encoder: enc, Transport: run.transport,
		Width: run.width, Height: run.height, FPS: run.fps, Frames: frames, Output: run.output,
		AudioPath: run.audioPath,
	})
}

// recoverEncoder is the one-shot software restart after a hardware encoder failed in the stream.
// It is called with the ingest lock held and the run lock free.
func (run *renderRun) recoverEncoder(cause error) (FrameSink, bool) {
	run.mu.Lock()
	defer run.mu.Unlock()
	if !run.encoder.Hardware() || run.restarted {
		return nil, false
	}
	run.restarted = true
	run.r.deps.Logger.Warn("[Storymaker] The hardware encoder failed, restarting the render with libx264", "encoder", run.encName, "error", cause)
	if run.ff != nil {
		run.ff.Discard()
	}
	ff, err := run.startFFmpeg(videostudio.Encoder{Quality: run.encoder.Quality}, run.frames)
	if err != nil {
		return nil, false
	}
	run.ff = ff
	return ff, true
}

func (run *renderRun) onFrameAccepted(n int) {
	run.mu.Lock()
	if run.watchdog != nil {
		run.watchdog.Reset(noFrameWatchdog)
	}
	total := run.frames
	run.mu.Unlock()
	run.h.SetFrames(n+1, total)
}

// holdWatchdog stops the no-frame timer while Go works on a frame the page has already delivered. The
// watchdog is there for a page that stops producing frames; the write to FFmpeg (bounded by
// ffmpegWriteTimeout), the settle of a hardware encoder, the software restart and the start of the
// replacement process all pass while the page waits for the answer, and on a loaded host they add up to
// more than the window. The timer runs again when the frame is accepted (onFrameAccepted for a taken
// frame or a restart); a refused frame fails the job, which stops the timer for good.
func (run *renderRun) holdWatchdog() {
	run.mu.Lock()
	if run.watchdog != nil {
		run.watchdog.Stop()
	}
	run.mu.Unlock()
}

// accept feeds one frame to the ingest and maps its outcome; it is the common path of the HTTP hook
// and the screenshot driver.
func (run *renderRun) accept(n int, contentType string, data []byte) (FrameOutcome, *IngestError) {
	run.holdWatchdog()
	if obs := run.r.deps.FrameObserver; obs != nil {
		obs(n, run.transport, data)
	}
	outcome, err := run.ingest.Accept(n, contentType, data)
	if err != nil {
		var ie *IngestError
		if !errors.As(err, &ie) {
			ie = refuse(500, "encoder_failed", "%v", err)
		}
		if ie.Code == "encoder_failed" {
			run.fail(Fail(CodeRenderFailed, "%s", ie.Message))
		} else {
			run.fail(Fail(CodeRenderFailed, "A frame was refused (%s): %s", ie.Code, ie.Message))
		}
		return outcome, ie
	}
	if outcome == FrameRestart {
		run.onFrameAccepted(-1)
	}
	if outcome == FrameDone {
		run.closeDone.Do(func() { close(run.doneCh) })
		run.h.SetPhase(PhaseEncoding)
	}
	return outcome, nil
}

func (run *renderRun) onFrame(n int, contentType string, data []byte) (FrameAnswer, int) {
	outcome, ie := run.accept(n, contentType, data)
	if ie != nil {
		return FrameAnswer{Stop: true, Error: ie.Code, Message: ie.Message}, ie.Status
	}
	switch outcome {
	case FrameDone:
		return FrameAnswer{OK: true, Done: true}, 200
	case FrameRestart:
		return FrameAnswer{Restart: true}, 200
	}
	return FrameAnswer{OK: true}, 200
}

// onPageError makes every error the page reports fatal (spec: a code scene that fails at frame time
// keeps rendering a placeholder, which would produce a video that looks fine and is not).
func (run *renderRun) onPageError(e PageError) {
	code := CodeRenderFailed
	switch e.Code {
	case storymaker.CodeCodeError, storymaker.CodeDeadline:
		code = CodeCodeError
	}
	msg := e.Message
	if e.SceneID != "" {
		msg = "Scene " + e.SceneID + ": " + msg
	}
	run.fail(&JobError{Code: code, Message: clip(msg, 500)})
}

// driveScreenshots renders and captures every frame for the screenshot transport.
func (run *renderRun) driveScreenshots(ctx context.Context, page browserPage) {
	if err := page.WaitReady(ctx); err != nil {
		// WaitReady's error quotes the message in __smStatus.
		run.fail(Fail(CodeRenderFailed, "%s", withoutSecrets(err.Error(), run.prefix, run.token)))
		return
	}
	total := run.frames
	for n := 0; n < total; {
		if ctx.Err() != nil {
			return
		}
		shot, err := page.Capture(ctx, n)
		if err != nil {
			if ctx.Err() == nil {
				// rod's error quotes the exception of __smRenderFrame, and its stack names the bundle URL under the base.
				run.fail(Fail(CodeRenderFailed, "Frame %d could not be captured: %s", n, withoutSecrets(err.Error(), run.prefix, run.token)))
			}
			return
		}
		outcome, ie := run.accept(n, "image/png", shot)
		if ie != nil {
			return
		}
		switch outcome {
		case FrameDone:
			return
		case FrameRestart:
			n = 0
		default:
			n++
		}
	}
}
