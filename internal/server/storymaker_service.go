package server

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/config"
	"aurago/internal/fileutil"
	"aurago/internal/storymaker"
	"aurago/internal/storymaker/render"
	"aurago/internal/videostudio"

	"github.com/shirou/gopsutil/v4/mem"
)

const storymakerCatalogPath = "img/storymaker/catalog.json"

// storymakerMaxQueuedNarrations is the number of waiting jobs in the narrate queue.
const storymakerMaxQueuedNarrations = 128

// storymakerMaxQueuedAgentJobs is the number of waiting jobs in the agent queue.
const storymakerMaxQueuedAgentJobs = 8

// storymakerRuntime is everything Storymaker keeps alive between requests: the project store, the
// catalog, the browser resolver, the render job manager and its runner.
type storymakerRuntime struct {
	dataDir  string
	store    *storymakerStore
	projects *storymaker.ProjectStore
	catalog  *storymaker.Catalog
	browsers *render.Browsers
	ffmpeg   *storymakerFFmpegCache // the FFmpeg check of the status endpoint
	runner   *render.Runner
	jobs     *render.Manager           // the render queue
	narrate  *render.Manager           // the narrate and music queue
	usage    *storymakerNarrationUsage // daily characters of the cloud voices

	agent      *render.Manager       // the agent queue
	agentLog   *agentEventLog        // the agent events of the stream
	agentUsage *storymakerAgentUsage // daily agent jobs of the app and the chat tool

	// gate makes a job check and its enqueue, and make-silent's read and save, one step. It is held
	// only for short store and queue steps, never during Prepare, a provider call or a wait. It is
	// not reentrant, so no gated section may call another gated function.
	gate sync.Mutex

	// deleting holds the ids of projects whose delete started, guarded by gate. A successful delete
	// leaves the id in the set: project ids are random UUIDs and never reused, so a render that
	// prepared before the delete cannot queue afterwards. A refused or failed delete removes it.
	deleting map[string]struct{}

	musicMu      sync.Mutex
	musicResults map[string]string // project id + music key -> result path, for a paid result whose pending file was not written

	// browserRetryAfter is the time (unix nanoseconds) before which no agent job asks for the browser again, after a setup
	// that failed. Zero means no back-off.
	browserRetryAfter atomic.Int64

	// eventStreams counts the open event streams, capped at storymakerMaxEventStreams.
	eventStreams atomic.Int64
}

// storymakerMaxEventStreams caps the concurrent server-sent event streams of the runtime; a variable so tests can lower it.
var storymakerMaxEventStreams int64 = 32

// storymakerBrowserBackoff is how long the agent jobs leave the browser alone after a failed setup, so that a job queue does
// not repeat a download that cannot work.
const storymakerBrowserBackoff = 15 * time.Minute

// browserBackedOff says whether a failed browser setup still holds the agent jobs back at now.
func (rt *storymakerRuntime) browserBackedOff(now time.Time) bool {
	return now.UnixNano() < rt.browserRetryAfter.Load()
}

// noteBrowserFailure starts the back-off after a browser setup that failed at now.
func (rt *storymakerRuntime) noteBrowserFailure(now time.Time) {
	rt.browserRetryAfter.Store(now.Add(storymakerBrowserBackoff).UnixNano())
}

// storymakerUIFiles returns the ui tree the catalog and the player bundles are read from: the
// injected one (tests) or the embedded asset set.
func (s *Server) storymakerUIFiles() fs.FS {
	if s.storymakerUI != nil {
		return s.storymakerUI
	}
	return uiFiles
}

// storymakerDir is the folder of jobs.json, the staging area and the pinned browser.
func storymakerDir(dataDir string) string { return filepath.Join(dataDir, "storymaker") }

// storymakerRuntime returns the runtime for the current data directory, creating it on first use.
func (s *Server) storymakerRuntime() (*storymakerRuntime, error) {
	if s == nil {
		return nil, errors.New("storymaker unavailable")
	}
	s.storymakerMu.Lock()
	defer s.storymakerMu.Unlock()
	if s.storymakerClosed {
		return nil, errors.New("storymaker is shutting down")
	}
	cfg := s.ConfigSnapshot()
	if cfg == nil || strings.TrimSpace(cfg.Directories.DataDir) == "" {
		return nil, errors.New("the data directory is unavailable")
	}
	dataDir := normalizedVideoStudioRoot(cfg.Directories.DataDir)
	if s.storymaker != nil {
		if s.storymaker.dataDir == dataDir {
			return s.storymaker, nil
		}
		old := s.storymaker
		s.storymaker = nil
		old.close()
	}
	rt, err := s.newStorymakerRuntime(dataDir)
	if err != nil {
		return nil, err
	}
	s.storymaker = rt
	return rt, nil
}

func (s *Server) newStorymakerRuntime(dataDir string) (*storymakerRuntime, error) {
	ui := s.storymakerUIFiles()
	catalog, err := storymaker.LoadCatalog(ui, storymakerCatalogPath)
	if err != nil {
		return nil, fmt.Errorf("the Storymaker catalog could not be loaded: %w", err)
	}
	if catalog.Schema == storymaker.CatalogSchema {
		if err := catalog.VerifyFiles(ui, "img/storymaker"); err != nil {
			return nil, fmt.Errorf("the Storymaker artwork failed verification: %w", err)
		}
	}
	dir := storymakerDir(dataDir)
	logger := s.Logger
	if logger == nil {
		logger = slog.Default()
	}
	store := &storymakerStore{}
	rt := &storymakerRuntime{
		dataDir:  dataDir,
		store:    store,
		projects: storymaker.NewProjectStore(store, render.ProjectsRoot),
		catalog:  catalog,
		browsers: render.NewBrowsers(dir),
		ffmpeg:   newStorymakerFFmpegCache(),
		usage:    newStorymakerNarrationUsage(filepath.Join(dir, "narrate")),
	}
	rt.agentUsage = newStorymakerAgentUsage(filepath.Join(dir, "agent"))
	rt.agentLog = newAgentEventLog(filepath.Join(dir, "agent", "events"))
	if s.storymakerBrowsers != nil {
		rt.browsers = s.storymakerBrowsers
	}
	rt.runner = render.NewRunner(render.Deps{
		Dir: dir, UI: ui, Catalog: catalog, Projects: rt.projects, Browsers: rt.browsers, Publisher: store,
		Settings: func(ctx context.Context) (render.Settings, error) { return s.storymakerSettings(ctx) },
		Logger:   logger, FrameObserver: s.storymakerFrameObserver,
		WorkspaceFree: s.storymakerWorkspaceFree,
		Library:       store.WriteLibraryVideo,
		MusicKey:      s.storymakerMusicKey,
	})
	run := rt.runner.Run
	if s.storymakerRunOverride != nil {
		run = s.storymakerRunOverride
	}
	audioRun := func(ctx context.Context, job render.Job, payload any, h *render.Handle) (render.Output, error) {
		return s.storymakerAudioRun(ctx, rt, job, payload, h)
	}
	if s.storymakerAudioRunOverride != nil {
		audioRun = s.storymakerAudioRunOverride
	}
	agentRun := s.storymakerAgentJobRun(rt)
	if s.storymakerAgentRunOverride != nil {
		agentRun = s.storymakerAgentRunOverride
	}
	jobs, narrate, err := openStorymakerManagers(dir, run, audioRun, logger, render.NewManager)
	if err != nil {
		return nil, err
	}
	agentJobs, err := render.NewManager(render.ManagerOptions{
		Dir:       filepath.Join(dir, "agent"),
		Kinds:     []string{render.KindAgent},
		MaxQueued: storymakerMaxQueuedAgentJobs,
		Workers:   1,
		Run:       agentRun,
		Logger:    logger,
	})
	if err != nil {
		jobs.Close()
		narrate.Close()
		return nil, err
	}
	rt.jobs, rt.narrate, rt.agent = jobs, narrate, agentJobs
	return rt, nil
}

// storymakerAgentRunner is the job body of the agent queue. storymakerAgentRun in storymaker_agent.go implements it.
type storymakerAgentRunner interface {
	storymakerAgentRun(ctx context.Context, rt *storymakerRuntime, job render.Job, payload any, h *render.Handle) (render.Output, error)
}

// storymakerAgentJobRun binds the agent job body to this runtime. Without a body the job fails with
// model_error. The assertion keeps this file compiling until storymakerAgentRun exists.
func (s *Server) storymakerAgentJobRun(rt *storymakerRuntime) render.RunFunc {
	return func(ctx context.Context, job render.Job, payload any, h *render.Handle) (render.Output, error) {
		runner, ok := any(s).(storymakerAgentRunner)
		if !ok {
			return render.Output{}, render.Fail(render.CodeModelError, "The Storymaker agent runner is not available.")
		}
		return runner.storymakerAgentRun(ctx, rt, job, payload, h)
	}
}

// openStorymakerManagers opens the render queue and the narrate queue. A failure of the second closes
// the first, or its worker would stay alive with no owner.
func openStorymakerManagers(dir string, run, audioRun render.RunFunc, logger *slog.Logger, open func(render.ManagerOptions) (*render.Manager, error)) (*render.Manager, *render.Manager, error) {
	jobs, err := open(render.ManagerOptions{Dir: dir, Run: run, Logger: logger})
	if err != nil {
		return nil, nil, err
	}
	narrate, err := open(render.ManagerOptions{
		Dir:       filepath.Join(dir, "narrate"),
		Kinds:     []string{render.KindNarrate, render.KindMusic},
		MaxQueued: storymakerMaxQueuedNarrations,
		Workers:   1,
		Run:       audioRun,
		Logger:    logger,
	})
	if err != nil {
		jobs.Close()
		return nil, nil, err
	}
	return jobs, narrate, nil
}

// closeStorymaker stops the job manager (a running render ends as interrupted).
func (s *Server) closeStorymaker() {
	if s == nil {
		return
	}
	s.storymakerMu.Lock()
	s.storymakerClosed = true
	rt := s.storymaker
	s.storymaker = nil
	s.storymakerMu.Unlock()
	if rt != nil {
		rt.close()
	}
}

// jobByID finds a job in any queue and returns the manager that holds it.
func (rt *storymakerRuntime) jobByID(id string) (render.Job, *render.Manager, bool) {
	if job, ok := rt.jobs.Get(id); ok {
		return job, rt.jobs, true
	}
	if job, ok := rt.agent.Get(id); ok {
		return job, rt.agent, true
	}
	if job, ok := rt.narrate.Get(id); ok {
		return job, rt.narrate, true
	}
	return render.Job{}, nil, false
}

// listJobs merges the jobs of a project from all queues, newest first.
func (rt *storymakerRuntime) listJobs(projectID string) []render.Job {
	jobs := append(rt.jobs.List(projectID), rt.narrate.List(projectID)...)
	jobs = append(jobs, rt.agent.List(projectID)...)
	sort.Slice(jobs, func(i, j int) bool {
		if !jobs[i].CreatedAt.Equal(jobs[j].CreatedAt) {
			return jobs[i].CreatedAt.After(jobs[j].CreatedAt)
		}
		return jobs[i].ID > jobs[j].ID
	})
	return jobs
}

// initialJobs is the first list of the event stream, newest first: every unfinished job of all
// queues plus the merged latest five, so newer narrate jobs cannot push a running export out of it.
func (rt *storymakerRuntime) initialJobs(projectID string) []render.Job {
	all := rt.listJobs(projectID)
	out := make([]render.Job, 0, len(all))
	for i, job := range all {
		if i < 5 || !job.Terminal() {
			out = append(out, job)
		}
	}
	return out
}

// errStorymakerProjectDeleting is returned by an enqueue for a project whose delete has started.
var errStorymakerProjectDeleting = errors.New("storymaker: the project is being deleted")

// storymakerDeleteWait bounds each of the two waits of a project delete; a variable so tests can lower it.
var storymakerDeleteWait = 15 * time.Second

// markDeleting marks the project as being deleted; every later enqueue for it is refused. It answers
// false when a delete of the project already runs, so a second one cannot lift the mark of the first.
func (rt *storymakerRuntime) markDeleting(projectID string) bool {
	rt.gate.Lock()
	defer rt.gate.Unlock()
	if rt.isDeletingLocked(projectID) {
		return false
	}
	if rt.deleting == nil {
		rt.deleting = map[string]struct{}{}
	}
	rt.deleting[projectID] = struct{}{}
	return true
}

// unmarkDeleting lifts the mark of a delete that was refused or failed.
func (rt *storymakerRuntime) unmarkDeleting(projectID string) {
	rt.gate.Lock()
	defer rt.gate.Unlock()
	delete(rt.deleting, projectID)
}

// isDeletingLocked reports whether the project is marked. The caller holds rt.gate.
func (rt *storymakerRuntime) isDeletingLocked(projectID string) bool {
	_, marked := rt.deleting[projectID]
	return marked
}

// enqueueGated checks the delete mark and queues the job as one step under the gate. Enqueue only
// takes the manager's own lock and never calls back into gated code. It must not be called with the
// gate held.
func (rt *storymakerRuntime) enqueueGated(m *render.Manager, req render.EnqueueRequest) (render.Job, bool, error) {
	rt.gate.Lock()
	defer rt.gate.Unlock()
	if rt.isDeletingLocked(req.ProjectID) {
		return render.Job{}, false, errStorymakerProjectDeleting
	}
	return m.Enqueue(req)
}

// cancelProject cancels every unfinished job of a project in all queues. The agent job goes first,
// because it can queue a narrate job.
func (rt *storymakerRuntime) cancelProject(projectID string) {
	rt.agent.CancelProject(projectID)
	rt.jobs.CancelProject(projectID)
	rt.narrate.CancelProject(projectID)
}

// stopProject stops every job of a project and reports whether all of them have ended. A job that was
// cancelled can still hold a file open or write one, so a delete waits before it removes the folder.
// The agent queue goes first and is waited for alone, because its job can still queue a narration or
// a music job; those are cancelled again afterwards. The agent wait and the second wait each get their
// own storymakerDeleteWait budget. The jobs stay cancelled when this answers false, so a retry works.
func (rt *storymakerRuntime) stopProject(ctx context.Context, projectID string) bool {
	rt.cancelProject(projectID)
	agentCtx, cancelAgent := context.WithTimeout(ctx, storymakerDeleteWait)
	err := rt.agent.WaitProject(agentCtx, projectID)
	cancelAgent()
	if err != nil {
		return false
	}
	rt.jobs.CancelProject(projectID)
	rt.narrate.CancelProject(projectID)
	restCtx, cancelRest := context.WithTimeout(ctx, storymakerDeleteWait)
	defer cancelRest()
	if err := rt.jobs.WaitProject(restCtx, projectID); err != nil {
		return false
	}
	return rt.narrate.WaitProject(restCtx, projectID) == nil
}

// close stops the managers. The agent queue goes first, because its job can wait on the narrate queue.
func (rt *storymakerRuntime) close() {
	rt.agent.Close()
	rt.jobs.Close()
	rt.narrate.Close()
}

// normalizedStorymakerConfig returns a copy of the configuration with the Storymaker section
// normalized.
func normalizedStorymakerConfig(s *Server) (*config.Config, error) {
	if s == nil {
		return nil, errors.New("server unavailable")
	}
	cfg := s.ConfigSnapshot()
	if cfg == nil {
		return nil, errors.New("configuration unavailable")
	}
	cp := *cfg
	if err := config.NormalizeStorymakerConfig(&cp.Storymaker); err != nil {
		return nil, err
	}
	return &cp, nil
}

// storymakerLimits is storymaker.DefaultLimits with the configured maximum duration, so the
// validator and the render agree.
func storymakerLimits(cfg *config.Config) storymaker.Limits {
	lim := storymaker.DefaultLimits()
	lim.MaxDurationSeconds = float64(cfg.Storymaker.Render.MaxDurationSeconds)
	return lim
}

// storymakerSettings reads the render settings of a job: the Storymaker section, FFmpeg and the
// encoder (selected like Video Studio does and cached the same way).
func (s *Server) storymakerSettings(ctx context.Context) (render.Settings, error) {
	cfg, err := normalizedStorymakerConfig(s)
	if err != nil {
		return render.Settings{}, err
	}
	// A job that waited in the queue while the feature was switched off, or the desktop made read-only,
	// ends here instead of rendering for nothing.
	if !cfg.Storymaker.Enabled || !cfg.VirtualDesktop.Enabled {
		return render.Settings{}, render.Fail(render.CodeDisabled, "Storymaker was switched off before this export started.")
	}
	if cfg.VirtualDesktop.ReadOnly {
		return render.Settings{}, render.Fail(render.CodeRenderFailed, "The desktop is read-only; the export was not started.")
	}
	ffmpeg, err := videostudio.ResolveFFmpeg(cfg.VideoStudio.FFmpegPath)
	if err != nil {
		return render.Settings{}, fmt.Errorf("FFmpeg is not available: %v", err)
	}
	ffprobe, err := videostudio.ResolveFFprobe(ffmpeg)
	if err != nil {
		return render.Settings{}, fmt.Errorf("FFprobe is not available: %v", err)
	}
	enc := videoStudioEncoder(ctx, cfg)
	return render.Settings{
		TimeoutSeconds:     cfg.Storymaker.Render.TimeoutSeconds,
		MaxDurationSeconds: cfg.Storymaker.Render.MaxDurationSeconds,
		BrowserPath:        cfg.Storymaker.Render.BrowserPath,
		Transport:          cfg.Storymaker.Render.Transport,
		FFmpegPath:         ffmpeg,
		FFprobePath:        ffprobe,
		Encoder:            enc.Encoder,
		EncoderName:        enc.Name,
		Limits:             storymakerLimits(cfg),
		LogicalCPUs:        runtime.NumCPU(),
		FreeMemoryMB:       storymakerFreeMemoryMB(),
	}, nil
}

// storymakerWorkspaceFree is the free space of the desktop workspace, checked before each export extra.
func (s *Server) storymakerWorkspaceFree() (int64, error) {
	cfg := s.ConfigSnapshot()
	if cfg == nil {
		return 0, errors.New("configuration unavailable")
	}
	return fileutil.FreeDiskBytes(cfg.VirtualDesktop.WorkspaceDir)
}

// storymakerFreeMemoryMB is the available memory in MiB, bounded by the cgroup limit of a container. 0
// means unknown, and ChooseWorkers then sets no memory bound.
func storymakerFreeMemoryMB() int64 {
	var hostMB int64
	if vm, err := mem.VirtualMemory(); err == nil && vm != nil {
		hostMB = int64(vm.Available >> 20)
	}
	return render.BoundMemoryToCgroup(hostMB, os.DirFS("/sys/fs/cgroup"))
}

// storymakerAvailable is the capability behind Requires: ["storymaker"]: the feature flag and an
// enabled virtual desktop.
func (s *Server) storymakerAvailable() bool {
	cfg := s.ConfigSnapshot()
	return cfg != nil && cfg.Storymaker.Enabled && cfg.VirtualDesktop.Enabled
}

// warmStorymakerBrowser probes the browser in the background so the first status request finds the
// result cached.
func (rt *storymakerRuntime) warmBrowser(cfg *config.Config) {
	path := cfg.Storymaker.Render.BrowserPath
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
		defer cancel()
		_ = rt.browsers.Status(ctx, path)
	}()
}
