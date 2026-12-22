package flows

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"time"
)

// MissionBridge connects flows with Mission Control. Plan 1c implements it on top of
// MissionManagerV2, the mission history, the planner and notifications.
//
// The rule for implementations: no method of the bridge may synchronously call a
// Service method that takes a flow lock, for any flow. Today those are Publish,
// SetEnabled, MissionState, DeleteFlow, DeleteFlowForMission, MissionEnabledChanged
// and ReconcileMissions. The Service calls the bridge while it holds a flow lock, and
// FlowRunFinished can run inside such an operation (deleting a flow ends its queued runs
// through Runner.CancelFlow on the caller's goroutine), so such a call could wait for
// itself, or for another operation that waits for it. Work that needs one of these
// methods goes through a goroutine, as FlowHooks.FlowMissionDeleted and
// FlowHooks.FlowEnabledChanged do. Lock-free reads (GetFlow, ListFlows, NextTimer) may
// be called synchronously; they must stay lock-free.
type MissionBridge interface {
	// CreateFlowMission creates the (disabled) mission that represents a flow.
	CreateFlowMission(flowID, name string) (string, error)
	// SyncFlowMission stores the published name and trigger bindings of a flow mission.
	SyncFlowMission(missionID, name string, bindings []TriggerBinding) error
	// SetFlowMissionEnabled turns the flow's Mission Control triggers on or off.
	SetFlowMissionEnabled(missionID, expectedFlowID string, enabled bool) error
	// FlowMissionState reports the switch only when Mission Control still identifies this exact owner.
	FlowMissionState(missionID, expectedFlowID string) MissionState
	// FlowMissionEnabled reports the mission's enabled switch.
	FlowMissionEnabled(missionID string) bool
	// DeleteFlowMission removes the mission; it must not call back into Service.DeleteFlow.
	// A mission that is already gone is not an error, so a failed delete can be retried.
	DeleteFlowMission(missionID string) error
	// FlowRunStarted records a live run in the mission history and returns the history id.
	// rec.TriggerData is untrusted and bounded like the run header: above
	// MaxStoredOutputBytes of JSON it is {"_preview": …}. Smaller data is the run's own
	// map; treat it as read-only.
	FlowRunStarted(missionID string, rec RunRecord) string
	// FlowRunFinished records the result, fires dependent missions and sends failure
	// notifications; info.Started tells whether FlowRunStarted was called for the run.
	// info.Record.TriggerData is bounded and read-only like FlowRunStarted's.
	FlowRunFinished(info RunFinishedInfo)
}

// MissionState is the bounded Mission Control status exposed for a flow.
type MissionState string

const (
	MissionStateEnabled     MissionState = "enabled"
	MissionStateDisabled    MissionState = "disabled"
	MissionStateMissing     MissionState = "missing"
	MissionStateMismatch    MissionState = "mismatch"
	MissionStateUnavailable MissionState = "unavailable"
)

// RunGate is an optional extension of MissionBridge that the Service looks for by type
// assertion (a bridge without it allows everything). AutomaticRunsAllowed says whether runs
// that no one asked for at that moment may start: nil when they may, else why not (missions
// read-only, flows switched off). It is asked when a Date/Time timer fires (a refused
// occurrence starts no run and counts as handled) and, through RunnerConfig.Gate, right before
// a queued run that a trigger started executes (a refused one ends with RunsPausedCode).
// Mission Control's own triggers are also gated on its side, by the hooks. Like every bridge
// method it follows the bridge rule: no call into a Service method that takes a flow lock.
type RunGate interface {
	AutomaticRunsAllowed() error
}

// StartFailureReporter is an optional MissionBridge extension, found by type assertion. A
// trigger start that failed for a reason of the flow (Service.TriggerFromMission: the flow is not
// published, the trigger is not an enabled one, the runner could not start the run) is recorded
// as a failed live run (StartFailedCode). FlowStartFailed is called off the caller's goroutine,
// once per failure streak, after that run was recorded. info.Started is false, no
// FlowRunStarted came before, and no FlowRunFinished follows; info.Record and info.Result hold
// the failed run, info.NotifyOnError the flow's setting. Like every bridge method it follows
// the bridge rule: no call into a Service method that takes a flow lock.
type StartFailureReporter interface {
	FlowStartFailed(info RunFinishedInfo)
}

// RunFinishedInfo describes a finished live run for Mission Control. Every live run is
// reported, also one whose flow was deleted while the run was queued or active; then
// the fields hold what is still known.
type RunFinishedInfo struct {
	// MissionID is the mission the run was recorded in at its start, else the flow's
	// mission. It is empty when the flow has no mission, or when the flow could not be
	// read, neither at the start nor at the end (it is gone, or a store error).
	MissionID string
	// Started is true when FlowRunStarted was called for this run; HistoryID may still be
	// empty. Only started runs release the running state, count as a run or fire
	// dependent missions. A run that never started (cancelled while queued, or shut down)
	// is reported with Started false.
	Started bool
	// HistoryID is the mission history entry FlowRunStarted returned. It is empty when
	// FlowRunStarted was not called (see Started: the run never started, its flow could
	// not be read at the start, or the flow has no mission) or returned no entry. The
	// bridge then records the run without an entry to complete, or skips it.
	HistoryID string
	// FlowName is the flow's name when the run started (for a run that never started:
	// when it ended), else the name in the run's document; empty when none can be read.
	FlowName string
	// NotifyOnError is the setting of the revision the run executed (the runner hands the
	// Service that document when the run starts, also for a flow deleted meanwhile); only
	// if it is missing, the flow's current setting (live revision, else draft). It is empty
	// for a run that never started (it ends cancelled, which is no failure) and when no
	// document of the flow can be read.
	NotifyOnError string
	// Record is the run; its TriggerData is bounded like the run header (see
	// MissionBridge.FlowRunStarted).
	Record RunRecord
	Result RunResult
	// Outputs holds the outputs of the final nodes (nodes without successors) of the
	// revision the run executed, by key. It is empty, never nil, when the run produced
	// none (it never started) or, in a case the runner does not produce, the document the
	// run executed is unknown; it never holds the final nodes of another revision.
	Outputs map[string]any
}

// ServiceConfig tunes the service; zero values use the defaults.
type ServiceConfig struct {
	DurableEnabled   bool
	MaxParallelRuns  int
	MaxParallelNodes int
	MaxQueuedPerFlow int
	RunRetentionDays int
	MaxRunsPerFlow   int
	// MaxTestRunsPerFlow caps the finished test runs a flow keeps, counted apart from the other
	// runs (Store.PruneRunsByMode). Zero means DefaultMaxTestRunsPerFlow; it never exceeds
	// MaxRunsPerFlow.
	MaxTestRunsPerFlow int
	RetentionInterval  time.Duration
	// PurgeKey returns the master key (64 hex characters) the credential purge encrypts its safety
	// backup with; nil or an empty result makes the purge refuse to start.
	PurgeKey func() string
}

// ValidationError carries the issues that block saving or publishing.
type ValidationError struct {
	Issues []Issue
}

func (e *ValidationError) Error() string {
	n := 0
	for _, is := range e.Issues {
		if is.Severity == SeverityError {
			n++
		}
	}
	return fmt.Sprintf("the flow has %d problem(s)", n)
}

var (
	ErrNotPublished = errors.New("the flow has not been published yet")
	ErrNoTrigger    = errors.New("the flow has no matching active trigger")
	// ErrFlowDisabled refuses Run now of a published flow that is switched off, as
	// Mission Control refuses to run a disabled mission. Test runs are not affected.
	ErrFlowDisabled = errors.New("the flow is paused; switch it on first")
	// ErrFlowMissionMissing refuses Run now of a flow whose mission is gone from Mission
	// Control (publishing does not recreate it).
	ErrFlowMissionMissing = errors.New("the flow's Mission Control entry is missing")
	// ErrMissionControlUnavailable refuses Run now while Mission Control is not available,
	// so the flow's switch cannot be read.
	ErrMissionControlUnavailable = errors.New("Mission Control is not available")
)

// Service is the entry point for the HTTP API, Mission Control and timers.
type Service struct {
	store      *Store
	reg        *Registry
	services   *Services
	bridge     MissionBridge
	cfg        ServiceConfig
	logger     *slog.Logger
	engine     *Engine
	runner     *Runner
	timers     *TimerService
	locks      flowLocks
	draftLocks flowLocks
	lastSweep  time.Time // retentionLoop only
	scan       scanCache
	purge      purgeState

	// startMu serializes Start. It is not taken by Shutdown, which only needs mu.
	startMu sync.Mutex
	// mu guards the fields below. It is held only briefly and never across a call into
	// the bridge, the runner or the store.
	mu       sync.Mutex
	history  map[string]runHistory // live runs that started, by run id
	started  bool
	closed   bool
	bootTime time.Time
	// liveIssues holds CheckLiveRevisions' findings by flow id (see LiveIssues).
	liveIssues map[string]liveCompat
	stop       chan struct{}
	done       chan struct{}
	stopOnce   sync.Once
	// reconciling counts the ReconcileMissions calls in progress; Shutdown waits for them.
	// Add happens only under mu while !closed, so it never races with Shutdown's Wait.
	reconciling sync.WaitGroup
	// startStreaks holds, by flow id, the reason of the flow's current start-failure streak
	// (see recordStartFailure); guarded by mu. A successful start and a delete remove the entry.
	startStreaks map[string]string
	// startFailures counts the goroutines that record a start failure. Add happens only under mu
	// while !closed, so it never races with Shutdown's Wait.
	startFailures sync.WaitGroup
	// Purge admission and preflight are counted under mu before touching the store.
	purging sync.WaitGroup
	// nexter is the schedule source of NextRun (SetScheduleNexter); guarded by mu.
	nexter ScheduleNexter
}

// NewService wires engine, runner and timers. Call Start, and Shutdown when done.
func NewService(store *Store, reg *Registry, services *Services, bridge MissionBridge, cfg ServiceConfig, logger *slog.Logger) *Service {
	if services == nil {
		services = &Services{}
	}
	if logger == nil {
		logger = slog.Default()
	}
	if cfg.RunRetentionDays <= 0 {
		cfg.RunRetentionDays = 30
	}
	if cfg.MaxRunsPerFlow <= 0 {
		cfg.MaxRunsPerFlow = 200
	}
	if cfg.MaxTestRunsPerFlow <= 0 {
		cfg.MaxTestRunsPerFlow = DefaultMaxTestRunsPerFlow
	}
	if cfg.MaxTestRunsPerFlow > cfg.MaxRunsPerFlow {
		cfg.MaxTestRunsPerFlow = cfg.MaxRunsPerFlow
	}
	if cfg.RetentionInterval <= 0 {
		cfg.RetentionInterval = time.Hour
	}
	s := &Service{store: store, reg: reg, services: services, bridge: bridge, cfg: cfg, logger: logger,
		history: map[string]runHistory{}, startStreaks: map[string]string{}, stop: make(chan struct{}), done: make(chan struct{})}
	s.bootTime = services.Now()
	authority, _ := bridge.(DurableAuthority)
	approvalAuthority, _ := bridge.(DurableApprovalAuthority)
	projector, _ := bridge.(DurableHistoryProjector)
	services.DurableApprovalAuthority = approvalAuthority
	if _, ok := reg.Lookup(durableWaitType); ok {
		reg.Replace(durableWaitDef(cfg.DurableEnabled && authority != nil && services.CheckpointKeys != nil))
	}
	if def, ok := reg.Lookup(durableApprovalType); ok {
		reg.Replace(durableApprovalDef(cfg.DurableEnabled && authority != nil && services.CheckpointKeys != nil, def.approvalAuthAvailable))
	}
	s.engine = NewEngine(reg, services, logger, cfg.MaxParallelNodes)
	s.runner = NewRunner(s.engine, store, RunnerHooks{OnRunStarted: s.onRunStarted, OnRunFinished: s.onRunFinished},
		RunnerConfig{MaxParallelRuns: cfg.MaxParallelRuns, MaxQueuedPerFlow: cfg.MaxQueuedPerFlow, Gate: s.automaticRunsAllowed, DurableEnabled: cfg.DurableEnabled, DurableAuthority: authority, DurableHistory: projector}, logger)
	// onTimerFired reports a failed start, so the occurrence stays stored and is retried.
	s.timers = newTimerService(store, services.clock(), s.onTimerFired, s.onTimerMissed, logger)
	// Yearly timers recur at their local time of day, in the zone the triggers are bound in.
	s.timers.SetLocation(services.Loc())
	return s
}

// Registry returns the node registry.
func (s *Service) Registry() *Registry { return s.reg }

// Store returns the flow store.
func (s *Service) Store() *Store { return s.store }

// Runner returns the run scheduler.
func (s *Service) Runner() *Runner { return s.runner }

// Location returns the zone triggers are bound in and yearly timers recur in
// (Services.Loc).
func (s *Service) Location() *time.Location { return s.services.Loc() }

// Start marks runs interrupted by a restart, arms the timers and starts the retention loop.
// Runs started after NewService (for example by Mission Control during startup) are kept,
// so Start may be called after MissionManagerV2.Start.
//
// Start is idempotent: once it succeeded, further calls return nil and do nothing, so
// there is never a second retention loop. Concurrent calls wait for each other. After a
// failed Start nothing runs and Start may be called again. After Shutdown, Start returns
// ErrRunnerClosed.
//
// Known limits: Start repairs nothing that a crash cut short. A stop between the store
// publish and the mission sync (Publish), or between the mission switch and the timers
// (SetEnabled), leaves the mission or the timers behind the store until
// ReconcileMissions (which the server runs once after Start) or the next successful
// Publish or SetEnabled of that flow. Shutdown does not wait for flow operations in
// flight; stop the API before closing the store (see Shutdown).
func (s *Service) Start(ctx context.Context) error {
	s.startMu.Lock()
	defer s.startMu.Unlock()
	s.mu.Lock()
	closed, started := s.closed, s.started
	s.mu.Unlock()
	if closed {
		return ErrRunnerClosed
	}
	if started {
		return nil
	}
	if s.runner.recoveryErr != nil {
		return fmt.Errorf("durable run recovery unavailable: %w", s.runner.recoveryErr)
	}
	// A failed earlier attempt may have marked the interrupted runs already; doing it
	// again only touches runs from before the boot time, so it is harmless.
	n, err := s.store.MarkInterruptedRuns(ctx, s.bootTime, s.now())
	if err != nil {
		return err
	}
	if n > 0 {
		s.logger.Warn("flow runs were interrupted by a restart", "count", n)
	}
	if err := s.timers.Start(ctx); err != nil {
		if s.isClosed() { // Shutdown stopped the timers while they started
			return ErrRunnerClosed
		}
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		// Shutdown ran meanwhile and stopped the timers; it does not wait for a loop
		// that was not started, so none may start now.
		return ErrRunnerClosed
	}
	s.started = true
	go s.retentionLoop()
	s.startDurableHistoryReconcile()
	s.startDurableScheduler()
	return nil
}

// Shutdown stops the timers, cancels the runs and waits for them, for the retention
// loop, credential purge/preflight, ReconcileMissions and start-failure writers (which stop after the flow they are
// working on), or until ctx ends (then it returns ctx's error and the rest ends in the
// background). It may be called more than once, and without Start.
//
// Known limit: Shutdown does not wait for flow operations in flight (CreateFlow,
// SaveDraft, Publish, SetEnabled, the deletes), which may still use the store and the
// bridge. The caller stops the API and Mission Control's calls into the Service first,
// and closes the store only after Shutdown.
func (s *Service) Shutdown(ctx context.Context) error {
	s.mu.Lock()
	s.closed = true
	started := s.started
	s.mu.Unlock()
	s.stopOnce.Do(func() { close(s.stop) })
	s.timers.Stop()
	err := s.runner.Shutdown(ctx)
	if started {
		select {
		case <-s.done:
		case <-ctx.Done():
			if err == nil {
				err = ctx.Err()
			}
		}
	}
	reconciled := make(chan struct{})
	go func() {
		s.reconciling.Wait()
		s.startFailures.Wait()
		s.purging.Wait()
		close(reconciled)
	}()
	select {
	case <-reconciled:
	case <-ctx.Done():
		if err == nil {
			err = ctx.Err()
		}
	}
	return err
}

func (s *Service) isClosed() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.closed
}

func (s *Service) retentionLoop() {
	defer close(s.done)
	s.sweepPurgeBackups()
	s.initialCredentialScan()
	ticker := time.NewTicker(s.cfg.RetentionInterval)
	defer ticker.Stop()
	for {
		select {
		case <-s.stop:
			return
		case <-ticker.C:
			if _, err := s.PruneNow(context.Background()); err != nil {
				s.logger.Warn("flow run retention failed", "error", err)
			}
			s.sweepPurgeBackups()
		}
	}
}

// sweepPurgeBackups deletes expired encrypted backups at start and then once a day.
func (s *Service) sweepPurgeBackups() {
	if !s.lastSweep.IsZero() && s.now().Sub(s.lastSweep) < 24*time.Hour {
		return
	}
	s.lastSweep = s.now()
	dir, err := s.store.dir()
	if err != nil || dir == "" {
		return
	}
	// A running purge owns its work directory, so only a quiet service sweeps plaintext leftovers.
	s.purge.mu.Lock()
	running := s.purge.state.Status == "running"
	s.purge.mu.Unlock()
	deleted, err := sweepPurgeDir(dir, s.now(), !running)
	if err != nil {
		s.logger.Warn("expired flows backups could not be deleted", "error", err)
	}
	if len(deleted) > 0 {
		s.logger.Info("expired encrypted flows backups deleted", "count", len(deleted))
	}
}

// PruneNow applies run retention and forgets old event logs.
func (s *Service) PruneNow(ctx context.Context) (int64, error) {
	n, err := s.store.PruneRunsByMode(ctx, s.cfg.RunRetentionDays, s.cfg.MaxRunsPerFlow, s.cfg.MaxTestRunsPerFlow, s.now())
	if _, perr := s.store.PrunePurgedVersions(ctx, ""); perr != nil {
		s.logger.Warn("marked flow versions could not be deleted", "error", perr)
	}
	s.runner.Bus().Sweep()
	return n, err
}

func (s *Service) now() time.Time { return s.services.Now() }

func (s *Service) vc(mode ValidationMode) ValidateContext {
	return ValidateContext{Mode: mode, Now: s.now(), Location: s.services.Loc()}
}

// CreateRequest creates a flow: empty, from a template, or from an imported document.
type CreateRequest struct {
	Name      string
	Template  string
	Import    *Flow
	Translate func(string) string
}

// CreateFlow creates the flow and its mission.
func (s *Service) CreateFlow(ctx context.Context, req CreateRequest) (*FlowRecord, error) {
	var f *Flow
	switch {
	case req.Import != nil:
		if req.Import.Kind == KindBlock {
			return nil, ErrWrongFlowKind
		}
		clone, err := req.Import.Clone()
		if err != nil {
			return nil, err
		}
		f = clone
	case req.Template != "":
		tpl, err := TemplateFlow(req.Template, req.Translate)
		if err != nil {
			return nil, err
		}
		f = tpl
	default:
		f = &Flow{Schema: SchemaVersion}
	}
	f.ID = NewFlowID()
	f.Kind = KindFlow
	if name := strings.TrimSpace(req.Name); name != "" {
		f.Name = name
	}
	f.Normalize()
	if issues := Validate(f, s.reg, s.vc(ModeDraft)); HasErrors(issues) {
		return nil, &ValidationError{Issues: issues}
	}
	missionID, err := s.bridge.CreateFlowMission(f.ID, f.Name)
	if err != nil {
		return nil, fmt.Errorf("create flow mission: %w", err)
	}
	rec, err := s.store.CreateFlow(ctx, f, missionID, s.now())
	if err != nil {
		_ = s.bridge.DeleteFlowMission(missionID)
		return nil, err
	}
	return rec, nil
}

// GetFlow returns a flow. It takes no flow lock, so a MissionBridge may call it
// synchronously (see MissionBridge); keep it that way.
func (s *Service) GetFlow(ctx context.Context, id string) (*FlowRecord, error) {
	return s.requireFlow(ctx, id)
}

// Validate checks a document without saving it.
func (s *Service) Validate(doc *Flow, mode ValidationMode) []Issue {
	if doc != nil && doc.Kind == KindBlock {
		return []Issue{{Code: IssueSchema, Severity: SeverityError, Message: "a reusable block requires block validation"}}
	}
	return Validate(doc, s.reg, s.vc(mode))
}

// SaveDraft validates (draft rules) and stores a new draft revision. The returned issues
// include warnings for the editor's hint panel.
func (s *Service) SaveDraft(ctx context.Context, id string, doc *Flow, baseRevision int) (int, []Issue, error) {
	return s.saveDraft(ctx, id, doc, baseRevision, KindFlow, false)
}

// saveDraft applies legacy-client group preservation only to ordinary edits.
// The lock and store CAS cover both the read and replacement.
func (s *Service) saveDraft(ctx context.Context, id string, doc *Flow, baseRevision int, kind Kind, replace bool) (int, []Issue, error) {
	if doc == nil {
		return 0, nil, errors.New("a flow document is required")
	}
	if kind == KindBlock && doc.Kind != KindBlock || kind == KindFlow && doc.Kind == KindBlock {
		return 0, nil, ErrWrongFlowKind
	}
	f, err := doc.Clone()
	if err != nil {
		return 0, nil, err
	}
	f.ID = id
	f.Kind = kind
	f.Normalize()
	var issues []Issue
	if kind == KindBlock {
		issues = s.ValidateBlock(f, ModeDraft)
	} else {
		issues = Validate(f, s.reg, s.vc(ModeDraft))
	}
	if HasErrors(issues) {
		return 0, issues, &ValidationError{Issues: issues}
	}
	unlock, err := s.draftLocks.lock(ctx, id)
	if err != nil {
		return 0, issues, err
	}
	defer unlock()
	var rec *FlowRecord
	if kind == KindBlock {
		rec, err = s.GetBlock(ctx, id)
	} else {
		rec, err = s.requireFlow(ctx, id)
	}
	if err != nil {
		return 0, nil, err
	}
	if rec.DraftRevision != baseRevision {
		return 0, nil, ErrRevisionConflict
	}
	if !replace && f.Groups == nil {
		f.Groups = rec.Draft.Groups
		// Only inherited groups changed after validation; do not call node hooks
		// while holding the draft lock.
		v := newValidator(f, s.reg, s.vc(ModeDraft))
		v.groupChecks()
		v.finish()
		if HasErrors(v.issues) {
			issues = append(issues, v.issues...)
			return 0, issues, &ValidationError{Issues: issues}
		}
	}
	rev, err := s.store.SaveDraft(ctx, id, f, baseRevision, s.now())
	return rev, issues, err
}

// FlowSummary is one card on the editor's start page.
type FlowSummary struct {
	ID                    string          `json:"id"`
	Name                  string          `json:"name"`
	Description           string          `json:"description,omitempty"`
	MissionID             string          `json:"mission_id"`
	Enabled               bool            `json:"enabled"`
	Published             bool            `json:"published"`
	HasUnpublishedChanges bool            `json:"has_unpublished_changes"`
	DraftRevision         int             `json:"draft_revision"`
	LiveRevision          int             `json:"live_revision"`
	UpdatedAt             time.Time       `json:"updated_at"`
	LastRun               *RunRecord      `json:"last_run,omitempty"`
	Triggers              []string        `json:"triggers"`
	Preview               []PreviewNode   `json:"preview"`
	PreviewEdges          [][2]int        `json:"preview_edges,omitempty"`
	LiveIssues            []Issue         `json:"live_issues,omitempty"`
	Library               LibraryMetadata `json:"library"`
	// LastRunFailedStep is the name of the step that failed the last run.
	LastRunFailedStep string `json:"last_run_failed_step,omitempty"`
	// Schedule is the first enabled schedule trigger of the draft, for the card's trigger line.
	Schedule *ScheduleBrief `json:"schedule,omitempty"`
}

// PreviewNode positions a node in the start page's mini preview.
type PreviewNode struct {
	X        float64 `json:"x"`
	Y        float64 `json:"y"`
	Category string  `json:"category"`
	// Type is the step type, so the preview can draw its icon.
	Type string `json:"type,omitempty"`
}

// ListFlows returns the start page cards. It takes no flow lock, so a MissionBridge may
// call it synchronously (see MissionBridge); keep it that way.
func (s *Service) ListFlows(ctx context.Context) ([]FlowSummary, error) {
	records, library, err := s.store.listFlowsWithLibrary(ctx)
	if err != nil {
		return nil, err
	}
	last, err := s.store.LastLiveRuns(ctx)
	if err != nil {
		return nil, err
	}
	var errored []string
	for _, rec := range records {
		if run, ok := last[rec.ID]; ok && run.Status == RunError {
			errored = append(errored, run.ID)
		}
	}
	// The step name only decorates the card: without it the card still says that the run failed.
	failed, err := s.store.failedSteps(ctx, errored)
	if err != nil {
		s.logger.Warn("flows: failed steps for the start page", "error", err)
		failed = map[string]failedStep{}
	}
	out := make([]FlowSummary, 0, len(records))
	for _, rec := range records {
		metadata, ok := library[rec.ID]
		if !ok {
			metadata = safeLibrary(LibraryMetadata{Tags: []string{}})
		}
		sum := FlowSummary{
			ID: rec.ID, Name: rec.Name, Description: rec.Description, MissionID: rec.MissionID,
			Published: rec.Published(), HasUnpublishedChanges: rec.HasUnpublishedChanges(),
			DraftRevision: rec.DraftRevision, LiveRevision: rec.LiveRevision, UpdatedAt: rec.UpdatedAt,
			Triggers: []string{}, Preview: []PreviewNode{},
			Library: metadata,
		}
		if run, ok := last[rec.ID]; ok {
			r := run
			sum.LastRun = &r
			if step, ok := failed[r.ID]; ok {
				sum.LastRunFailedStep = stepName(rec.Draft.Nodes, step)
			}
		}
		nodeIdx := make(map[string]int, len(rec.Draft.Nodes))
		for i, n := range rec.Draft.Nodes {
			nodeIdx[n.ID] = i
			category := "unknown"
			if def, ok := s.reg.Lookup(n.Type); ok {
				category = def.Category
				if def.Trigger && !n.Settings.Disabled {
					sum.Triggers = append(sum.Triggers, n.Type)
					if n.Type == TypeTriggerSchedule && sum.Schedule == nil {
						sum.Schedule = scheduleBrief(n.Params)
					}
				}
			}
			sum.Preview = append(sum.Preview, PreviewNode{X: n.Position.X, Y: n.Position.Y, Category: category, Type: n.Type})
		}
		for _, e := range rec.Draft.Edges {
			from, ok1 := nodeIdx[e.Source.Node]
			to, ok2 := nodeIdx[e.Target.Node]
			if ok1 && ok2 && from != to {
				sum.PreviewEdges = append(sum.PreviewEdges, [2]int{from, to})
				if len(sum.PreviewEdges) >= 48 {
					break
				}
			}
		}
		sum.Enabled = rec.MissionID != "" && s.bridge.FlowMissionEnabled(rec.MissionID)
		sum.LiveIssues = s.LiveIssues(rec)
		out = append(out, sum)
	}
	return out, nil
}

// ListVersions returns the stored published revisions of a flow, newest first.
func (s *Service) ListVersions(ctx context.Context, id string) ([]FlowVersionSummary, error) {
	if _, err := s.requireFlow(ctx, id); err != nil {
		return nil, err
	}
	return s.store.ListVersions(ctx, id)
}

// RestoreVersion loads a stored published revision and saves it as the new draft revision.
func (s *Service) RestoreVersion(ctx context.Context, id string, revision, baseRevision int) (*FlowRecord, []Issue, error) {
	if _, err := s.requireFlow(ctx, id); err != nil {
		return nil, nil, err
	}
	doc, err := s.store.GetVersionForCopy(ctx, id, revision)
	if err != nil {
		return nil, nil, err
	}
	if _, issues, err := s.saveDraft(ctx, id, doc, baseRevision, KindFlow, true); err != nil {
		return nil, issues, err
	} else {
		rec, err := s.requireFlow(ctx, id)
		if err != nil {
			return nil, nil, err
		}
		return rec, issues, nil
	}
}

// DiffSummary counts what changed between the published revision and the draft.
type DiffSummary struct {
	FirstPublish     bool         `json:"first_publish"`
	AddedNodes       int          `json:"added_nodes"`
	RemovedNodes     int          `json:"removed_nodes"`
	ChangedNodes     int          `json:"changed_nodes"`
	ChangedEdges     int          `json:"changed_edges"`
	Details          []DiffDetail `json:"details"`
	DetailsTruncated bool         `json:"details_truncated,omitempty"`
}

// PublishPreview is shown in the publish dialog.
type PublishPreview struct {
	DraftRevision          int             `json:"draft_revision"`
	LiveRevision           int             `json:"live_revision"`
	PublishedDraftRevision int             `json:"published_draft_revision"`
	Issues                 []Issue         `json:"issues"`
	Effects                []EffectSummary `json:"effects"`
	Diff                   DiffSummary     `json:"diff"`
	CanPublish             bool            `json:"can_publish"`
}

// PublishPreview validates the draft with publish rules and summarises effects and changes.
func (s *Service) PublishPreview(ctx context.Context, id string) (*PublishPreview, error) {
	rec, err := s.requireFlow(ctx, id)
	if err != nil {
		return nil, err
	}
	issues := append(Validate(rec.Draft, s.reg, s.vc(ModePublish)), selfTriggerIssues(rec.Draft, rec.MissionID)...)
	if _, err := prepareBlockPlan(ctx, s.store, rec.Draft, s.services); err != nil {
		if issue, ok := batchWorkIssue(err); ok {
			issues = append(issues, issue)
		} else {
			issues = append(issues, blockDependencyIssue(err))
		}
	}
	if issues == nil {
		issues = []Issue{}
	}
	effects := CollectEffects(rec.Draft, s.reg)
	if effects == nil {
		effects = []EffectSummary{}
	}
	return &PublishPreview{DraftRevision: rec.DraftRevision, LiveRevision: rec.LiveRevision, PublishedDraftRevision: rec.PublishedDraftRevision, Issues: issues, Effects: effects, Diff: DiffFlows(rec.Live, rec.Draft), CanPublish: !HasErrors(issues)}, nil
}

// DiffFlows compares the live revision with the draft. Moving a node is not a change.
//
// A nil live revision is a first publish; a nil draft counts as every live node and
// edge removed. Nodes are matched by id. Edges are compared as a set of their source
// and target ports, without their ids: edges with the same ports collapse into one (the
// validator rejects such duplicates anyway), and an edge whose ends changed counts
// twice, once for the old and once for the new connection. The counts do not depend on
// map order, so the result is deterministic.
func DiffFlows(live, draft *Flow) DiffSummary {
	if draft == nil {
		draft = &Flow{}
	}
	d := countDiff(live, draft)
	d.Details, d.DetailsTruncated = diffDetails(live, draft)
	return d
}

// countDiff is DiffFlows without the per-step details: only the counts. CountChanges
// shares it, so the editor's change count equals the publish preview's counts.
func countDiff(live, draft *Flow) DiffSummary {
	if draft == nil {
		draft = &Flow{}
	}
	if live == nil {
		return DiffSummary{FirstPublish: true, AddedNodes: len(draft.Nodes)}
	}
	signature := func(n Node) string {
		n.Position = Point{}
		data, _ := json.Marshal(n)
		return string(data)
	}
	before := map[string]string{}
	for _, n := range live.Nodes {
		before[n.ID] = signature(n)
	}
	var d DiffSummary
	seen := map[string]bool{}
	for _, n := range draft.Nodes {
		seen[n.ID] = true
		old, ok := before[n.ID]
		switch {
		case !ok:
			d.AddedNodes++
		case old != signature(n):
			d.ChangedNodes++
		}
	}
	for id := range before {
		if !seen[id] {
			d.RemovedNodes++
		}
	}
	edgeKey := func(e Edge) string {
		return e.Source.Node + "|" + e.Source.Port + "|" + e.Target.Node + "|" + e.Target.Port
	}
	liveEdges, draftEdges := map[string]bool{}, map[string]bool{}
	for _, e := range live.Edges {
		liveEdges[edgeKey(e)] = true
	}
	for _, e := range draft.Edges {
		draftEdges[edgeKey(e)] = true
	}
	for k := range draftEdges {
		if !liveEdges[k] {
			d.ChangedEdges++
		}
	}
	for k := range liveEdges {
		if !draftEdges[k] {
			d.ChangedEdges++
		}
	}
	return d
}
