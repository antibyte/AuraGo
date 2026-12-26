package server

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"strings"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/flows"
	"aurago/internal/tools"
)

const (
	// flowHookTimeout bounds FlowMissionDeleted and FlowEnabledChanged. Both wait for the
	// flow's lock; without a bound, a stuck lock holder would keep one goroutine per Mission
	// Control delete or switch for ever. Once a hook holds the lock the Service finishes
	// without the deadline (it detaches), so the bound covers the lookup and the wait.
	flowHookTimeout = 2 * time.Minute
)

// flowMissionBridge implements flows.MissionBridge on top of MissionManagerV2, the mission
// history, the planner and notifications.
//
// Like every MissionBridge it never calls a Service method that takes a flow lock
// (Publish, SetEnabled, DeleteFlow, DeleteFlowForMission, MissionEnabledChanged,
// ReconcileMissions): the Service calls it while it holds one. broadcastMissionState,
// which most methods call, reads the missions and the queue under the manager's own lock
// and asks each flow mission's next run through FlowHooks.NextFlowRun, which ends in the
// lock-free Service.NextTimer.
type flowMissionBridge struct{ s *Server }

func (b flowMissionBridge) missions() (*tools.MissionManagerV2, error) {
	if b.s.MissionManagerV2 == nil {
		return nil, errors.New("Mission Control is not available")
	}
	return b.s.MissionManagerV2, nil
}

// CreateFlowMission implements flows.MissionBridge.
func (b flowMissionBridge) CreateFlowMission(flowID, name string) (string, error) {
	mm, err := b.missions()
	if err != nil {
		return "", err
	}
	id, err := mm.CreateFlowMission(flowID, name)
	broadcastMissionState(b.s)
	return id, err
}

func (b flowMissionBridge) RestoreFlowMission(missionID, flowID, name string, bindings []flows.TriggerBinding, published bool) error {
	mm, err := b.missions()
	if err != nil {
		return fmt.Errorf("%w: %v", flows.ErrMissionControlUnavailable, err)
	}
	specs, err := flowTriggerSpecs(bindings)
	if err != nil {
		return err
	}
	err = mm.EnsureRestoredFlowMission(missionID, flowID, name, specs, published)
	if err == nil {
		broadcastMissionState(b.s)
	}
	return err
}

func (b flowMissionBridge) FlowMissionExists(missionID string) (bool, error) {
	mm, err := b.missions()
	if err != nil {
		return false, fmt.Errorf("%w: %v", flows.ErrMissionControlUnavailable, err)
	}
	_, exists := mm.Get(missionID)
	return exists, nil
}

// SyncFlowMission implements flows.MissionBridge.
func (b flowMissionBridge) SyncFlowMission(missionID, name string, bindings []flows.TriggerBinding) error {
	mm, err := b.missions()
	if err != nil {
		return err
	}
	specs, err := flowTriggerSpecs(bindings)
	if err != nil {
		return err
	}
	err = mm.SyncFlowMission(missionID, name, specs)
	broadcastMissionState(b.s)
	return err
}

// SetFlowMissionEnabled implements flows.MissionBridge.
func (b flowMissionBridge) SetFlowMissionEnabled(missionID, expectedFlowID string, enabled bool) error {
	mm, err := b.missions()
	if err != nil {
		return err
	}
	err = mm.SetFlowMissionEnabled(missionID, expectedFlowID, enabled)
	broadcastMissionState(b.s)
	return err
}

// FlowMissionState implements flows.MissionBridge without exposing a mission record.
func (b flowMissionBridge) FlowMissionState(missionID, expectedFlowID string) flows.MissionState {
	mm, err := b.missions()
	if err != nil {
		return flows.MissionStateUnavailable
	}
	status := mm.FlowMissionStatus(missionID, expectedFlowID)
	switch {
	case !status.Exists:
		return flows.MissionStateMissing
	case !status.OwnerMatches:
		return flows.MissionStateMismatch
	case status.Enabled:
		return flows.MissionStateEnabled
	default:
		return flows.MissionStateDisabled
	}
}

// FlowMissionEnabled implements flows.MissionBridge.
func (b flowMissionBridge) FlowMissionEnabled(missionID string) bool {
	mm, err := b.missions()
	if err != nil {
		return false
	}
	m, ok := mm.Get(missionID)
	return ok && m.Enabled
}

var _ flows.MissionReconciler = flowMissionBridge{}
var _ flows.RunGate = flowMissionBridge{}
var _ flows.LiveIssuesNoter = flowMissionBridge{}
var _ flows.StartFailureReporter = flowMissionBridge{}

// NoteFlowLiveIssues implements flows.LiveIssuesNoter: Mission Control shows on the flow mission
// that its published version no longer passes the current checks.
func (b flowMissionBridge) NoteFlowLiveIssues(missionID string, _ []flows.Issue) {
	mm, err := b.missions()
	if err != nil {
		return
	}
	if mm.NoteFlowLiveRevisionOutdated(missionID) {
		broadcastMissionState(b.s)
	}
}

// ClearFlowLiveIssues implements flows.LiveIssuesNoter: the flow mission no longer shows the
// outdated-revision note.
func (b flowMissionBridge) ClearFlowLiveIssues(missionID string) {
	mm, err := b.missions()
	if err != nil {
		return
	}
	if mm.ClearFlowLiveRevisionOutdated(missionID) {
		broadcastMissionState(b.s)
	}
}

// AutomaticRunsAllowed implements flows.RunGate: the Date/Time timers start no run while
// automaticFlowRunsAllowed refuses (read-only missions, flows switched off).
func (b flowMissionBridge) AutomaticRunsAllowed() error { return b.s.automaticFlowRunsAllowed() }

// FlowMissions implements flows.MissionReconciler: the flow missions Mission Control
// holds, mission id → flow id; nil without Mission Control.
func (b flowMissionBridge) FlowMissions() map[string]string {
	mm, err := b.missions()
	if err != nil {
		return nil
	}
	out := map[string]string{}
	for _, m := range mm.List() {
		if m.ExecutionType == tools.ExecutionFlow {
			out[m.ID] = m.FlowID
		}
	}
	return out
}

// FlowMissionInSync implements flows.MissionReconciler: the mission is a published flow
// mission whose name and trigger specs equal what SyncFlowMission would store (a blank
// name keeps the stored one there, so it matches any).
func (b flowMissionBridge) FlowMissionInSync(missionID, name string, bindings []flows.TriggerBinding) bool {
	mm, err := b.missions()
	if err != nil {
		return false
	}
	specs, err := flowTriggerSpecs(bindings)
	if err != nil {
		return false
	}
	m, ok := mm.Get(missionID)
	if !ok || m.ExecutionType != tools.ExecutionFlow || !m.FlowPublished {
		return false
	}
	if strings.TrimSpace(name) != "" && m.Name != name {
		return false
	}
	if len(m.FlowTriggers) == 0 && len(specs) == 0 {
		return true
	}
	return reflect.DeepEqual(m.FlowTriggers, specs)
}

// DeleteFlowMission implements flows.MissionBridge.
func (b flowMissionBridge) DeleteFlowMission(missionID string) error {
	mm, err := b.missions()
	if err != nil {
		return err
	}
	err = mm.DeleteFlowMission(missionID)
	broadcastMissionState(b.s)
	return err
}

// DeleteCreatedFlowMission removes only the exact disabled owner used by a pack import rollback.
func (b flowMissionBridge) DeleteCreatedFlowMission(missionID, expectedFlowID string) error {
	mm, err := b.missions()
	if err != nil {
		return err
	}
	err = mm.DeleteCreatedFlowMission(missionID, expectedFlowID)
	if err == nil {
		broadcastMissionState(b.s)
	}
	return err
}

// FlowRunStarted implements flows.MissionBridge. The trigger data (untrusted, at most
// flows.MaxStoredOutputBytes of JSON) is scrubbed value by value, within the budget of what
// the history keeps (boundFlowTriggerData), before it is encoded for the history.
func (b flowMissionBridge) FlowRunStarted(missionID string, rec flows.RunRecord) string {
	mm, err := b.missions()
	if err != nil {
		return ""
	}
	id := mm.FlowRunStarted(missionID, rec.TriggerType, boundFlowTriggerData(rec.TriggerData))
	broadcastMissionState(b.s)
	return id
}

// FlowRunFinished implements flows.MissionBridge: history, dependents, planner issue and
// the failure notification chosen by settings.notify_on_error.
//
// Only a started run (info.Started) reaches Mission Control: mm.FlowRunFinishedAtDepth
// releases one running slot, counts the run and fires dependents. A run that never started
// (cancelled while queued, or ended by a shutdown) only tells open editors to refresh; one the
// runner's gate stopped (flows.RunsPausedCode) is also noted on the mission (noteRunsPaused).
// That path stays free of database, file and network work, because it runs synchronously
// inside DeleteFlow (with the flow lock held), CancelMissionRuns and Runner.Shutdown, once
// per queued run.
//
// The run's mission_completed chain depth comes from its record (tools.CompletionChainDepth
// of info.Record's trigger type and data), not from the history copy that
// boundFlowTriggerData makes. The record keeps trigger data whole up to
// flows.MaxStoredOutputBytes, well above what mission_completed data can reach
// (TestC19bChainDepthSurvivesTheRunRecord pins that).
//
// MissionID and HistoryID may be empty for a started run (its flow is gone, or no history
// entry was made); mm.FlowRunFinishedAtDepth then completes what it can, and the planner
// issue carries no mission reference.
func (b flowMissionBridge) FlowRunFinished(info flows.RunFinishedInfo) {
	if !info.Started {
		b.s.Logger.Debug("Flow run ended before it started; Mission Control does not record it",
			"flow", info.Record.FlowID, "run", info.Record.ID, "status", string(info.Result.Status))
		if info.Result.ErrorCode == flows.RunsPausedCode {
			b.noteRunsPaused(info.MissionID)
		}
		b.s.broadcastFlowsChanged(info.Record.FlowID, "run_finished")
		return
	}
	mm, err := b.missions()
	if err != nil {
		return
	}
	// One bounded, scrubbed copy of the outputs, encoded once, gives the dependents' outputs
	// and the success text; the work does not grow with the outputs (up to 32 MiB).
	outputs := boundFlowOutputs(info.Outputs)
	result, output := flowOutcome(info, outputs)
	depth := tools.CompletionChainDepth(info.Record.TriggerType, info.Record.TriggerData)
	mm.FlowRunFinishedAtDepth(info.MissionID, info.HistoryID, result, output, outputs.mission, depth)
	if info.Result.Status != flows.RunCancelled {
		failed := result != tools.MissionResultSuccess
		b.s.flowIssue(info, failed, output)
		if failed {
			b.s.notifyFlowFailure(info, output)
		} else {
			b.s.flowNotify.recovered(info.Record.FlowID)
		}
	}
	broadcastMissionState(b.s)
	b.s.broadcastFlowsChanged(info.Record.FlowID, "run_finished")
}

// FlowStartFailed implements flows.StartFailureReporter: a trigger start that failed and was
// recorded as a failed run (flows.StartFailedCode). It runs on the Service's own goroutine,
// once per failure streak, so the planner and notification work here is safe. It gives the
// failure the same follow-up as a failed run (planner issue, failure notification by
// settings.notify_on_error, open editors refresh) but none of what a started run owns:
// FlowRunStarted was never called, so mm.FlowRunFinishedAtDepth must not run (it would release a
// running slot that no run took and count a run).
func (b flowMissionBridge) FlowStartFailed(info flows.RunFinishedInfo) {
	_, message := flowOutcome(info, flowRunOutputs{})
	b.s.flowIssue(info, true, message)
	b.s.notifyFlowFailure(info, message)
	b.s.broadcastFlowsChanged(info.Record.FlowID, "run_finished")
}

// noteRunsPaused shows on the mission that a queued run of its flow was not started because
// automatic runs are refused (flows.RunsPausedCode), as Mission Control shows a refused trigger.
// The runner keeps only the text, so the reason is asked again; when the switch was turned back
// meanwhile the note says paused. Such a run ends on its own goroutine, never inside DeleteFlow
// or a cancel, so the one missions-file write (only when the note changes) stays off those paths.
func (b flowMissionBridge) noteRunsPaused(missionID string) {
	mm, err := b.missions()
	if err != nil || missionID == "" {
		return
	}
	reason := b.s.automaticFlowRunsAllowed()
	if reason == nil {
		reason = tools.ErrFlowRunsPaused
	}
	if mm.NoteFlowRunRefused(missionID, reason) {
		broadcastMissionState(b.s)
	}
}

// flowMissionHooks lets Mission Control start and manage flow runs (tools.FlowHooks).
//
// How MissionManagerV2 (internal/tools) calls the hooks, and why none can wait for
// a flow lock that its caller holds:
//   - InvalidateFlowAdmissions is the sole synchronous callback under the manager's
//     lock. It only cancels the bounded admission tracker and never calls the manager,
//     the database or a flow/service lock.
//   - FlowMissionDeleted and FlowEnabledChanged take the flow's lock (through
//     Service.DeleteFlowForMission and Service.MissionEnabledChanged). The manager calls them
//     only on goroutines of their own (its tracked runAsync work, which Stop waits for),
//     after its own lock is released or never held by them:
//     `m.runAsync(func() { hooks.FlowMissionDeleted(id) })` in MissionManagerV2.Delete
//     (missions_v2.go) and `m.runAsync(func() { hooks.FlowEnabledChanged(id, enabled) })` in
//     updateFlowMissionLocked (missions_v2_flow_runs.go). No bridge method calls them.
//   - StartFlowRun is called synchronously, outside the manager's lock: by RunNow and
//     TriggerMissionWithOptions (missions_v2.go), by fireFlowEvent and fireFlowSchedule
//     (missions_v2_flows.go, the webhook, email, MQTT and cron registrations), and, for the
//     Notify* events and mission_completed dependents, by the dispatcher goroutine that
//     notifyFlowsLocked feeds (dispatchFlowEvents). It calls Service.TriggerFromMission,
//     which takes no flow lock, so a run that finishes inside a flow delete can start its
//     dependents.
//   - NextFlowRun is called synchronously by nextFlowRun (missions_v2_flow_runs.go) after
//     the manager released its lock, also from broadcastMissionState while the Service holds
//     a flow lock. It calls Service.NextTimer, which takes no flow lock.
type flowMissionHooks struct{ s *Server }

var _ tools.FlowAdmissionRevoker = flowMissionHooks{}

// InvalidateFlowAdmissions is the manager's synchronous, bounded cancellation
// signal. It must not call back into the manager or take a flow/service lock.
func (h flowMissionHooks) InvalidateFlowAdmissions(missionID string) {
	if h.s.Flows != nil {
		h.s.Flows.InvalidateFlowAdmissions(missionID)
	}
}

// StartFlowRun implements tools.FlowHooks: StartFlowRunReported without the outcome.
func (h flowMissionHooks) StartFlowRun(missionID, nodeID, triggerType, triggerData string) error {
	_, err := h.StartFlowRunReported(missionID, nodeID, triggerType, triggerData)
	return err
}

// StartFlowRunReported implements tools.FlowRunReporter. It refuses while flows are switched off
// or missions are read-only (automaticFlowRunsAllowed: tools.ErrFlowsUnavailable or
// tools.ErrFlowRunsPaused), so cron, event and dependent-mission triggers follow the switches at
// once. It reports the run id and status (a skip of the flow's skip policy included) and marks a
// full queue (flowStartError). A start that fails for a reason of the flow (flows.IsStartFailure)
// is marked tools.ErrFlowStartFailed, so Mission Control notes it on the mission. A cancel does not come through here and stays open.
func (h flowMissionHooks) StartFlowRunReported(missionID, nodeID, triggerType, triggerData string) (tools.FlowStartOutcome, error) {
	if h.s.Flows == nil {
		return tools.FlowStartOutcome{}, tools.ErrFlowsUnavailable
	}
	if err := h.s.automaticFlowRunsAllowed(); err != nil {
		return tools.FlowStartOutcome{}, err
	}
	res, err := h.s.Flows.TriggerFromMission(missionID, nodeID, triggerType, flows.NormalizeTriggerData(triggerType, triggerData))
	if err != nil {
		err = flowStartError(err)
		if flows.IsStartFailure(err) {
			// The Service recorded a failed run for it (once per streak); Mission Control notes it.
			err = &tools.FlowStartFailedError{Err: err}
		}
		return tools.FlowStartOutcome{}, err
	}
	h.s.Logger.Debug("Flow run requested by Mission Control", "mission_id", missionID, "run", res.RunID, "status", string(res.Status))
	return tools.FlowStartOutcome{RunID: res.RunID, Status: string(res.Status)}, nil
}

// flowStartError marks a full run queue (flows.ErrQueueFull, the runner's ErrRunnerQueueFull too)
// as tools.ErrFlowQueueFull, so Mission Control notes the refusal on the mission instead of
// logging every dropped trigger; errors.Is still finds flows.ErrQueueFull (429 in the APIs).
func flowStartError(err error) error {
	if errors.Is(err, flows.ErrQueueFull) && !errors.Is(err, tools.ErrFlowQueueFull) {
		return fmt.Errorf("%w: %w", tools.ErrFlowQueueFull, err)
	}
	return err
}

// FlowMissionDeleted implements tools.FlowHooks. It takes the flow's lock, waiting at most
// flowHookTimeout.
func (h flowMissionHooks) FlowMissionDeleted(missionID string) {
	if h.s.Flows == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), flowHookTimeout)
	defer cancel()
	flowID := h.flowIDOf(ctx, missionID)
	if err := h.s.Flows.DeleteFlowForMission(ctx, missionID); err != nil {
		h.logError("The flow of a deleted mission could not be removed", missionID, err)
		return
	}
	h.s.broadcastFlowsChanged(flowID, "deleted")
}

// FlowEnabledChanged implements tools.FlowHooks. It takes the flow's lock, waiting at most
// flowHookTimeout.
func (h flowMissionHooks) FlowEnabledChanged(missionID string, _ bool) {
	if h.s.Flows == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), flowHookTimeout)
	defer cancel()
	flowID := h.flowIDOf(ctx, missionID)
	if err := h.s.Flows.MissionEnabledChanged(ctx, missionID); err != nil {
		h.logError("Flow timers could not follow Mission Control", missionID, err)
		return
	}
	h.s.broadcastFlowsChanged(flowID, "enabled")
}

// flowIDOf returns the id of the flow that holds missionID, read before the hook acts (a
// delete removes it), so the flows_changed broadcast names the flow and an editor that
// has it open reacts. The read is lock-free (Store.GetFlowByMission); when no single flow
// holds the mission it returns "" and the broadcast only refreshes flow lists.
func (h flowMissionHooks) flowIDOf(ctx context.Context, missionID string) string {
	rec, err := h.s.Flows.Store().GetFlowByMission(ctx, missionID)
	if err != nil || rec == nil {
		return ""
	}
	return rec.ID
}

// logError logs a failed FlowMissionDeleted or FlowEnabledChanged: a flow that is gone
// already (flows.ErrNotFound, a normal race with DeleteFlow) at Debug, a timeout and any
// other error at Warn, the error text bounded.
func (h flowMissionHooks) logError(msg, missionID string, err error) {
	switch {
	case errors.Is(err, flows.ErrNotFound):
		h.s.Logger.Debug(msg+": the flow is gone already", "mission_id", missionID)
	case errors.Is(err, context.DeadlineExceeded):
		h.s.Logger.Warn(msg+": the flow stayed busy", "mission_id", missionID, "timeout", flowHookTimeout.String())
	default:
		h.s.Logger.Warn(msg, "mission_id", missionID, "error", flowBoundRunes(err.Error(), flowErrorRunes))
	}
}

// NextFlowRun implements tools.FlowHooks: the Date/Time timers only. Mission Control asks
// SharedNextFlowRun first, which covers the schedules too.
func (h flowMissionHooks) NextFlowRun(missionID string) (time.Time, bool) {
	if h.s.Flows == nil {
		return time.Time{}, false
	}
	return h.s.Flows.NextTimer(context.Background(), missionID)
}

var _ tools.FlowNextRunner = flowMissionHooks{}

// SharedNextFlowRun implements tools.FlowNextRunner: the next time the flow starts by itself,
// from flows.Service.NextRunForMission, the function behind "next_run" in the flow API. So
// Mission Control and EasyDrag show the same time.
func (h flowMissionHooks) SharedNextFlowRun(missionID string) (time.Time, bool) {
	if h.s.Flows == nil {
		return time.Time{}, false
	}
	next, ok := h.s.Flows.NextRunForMission(missionID)
	return next.At, ok
}

// broadcastFlowsChanged tells open editors to refresh their flow list.
func (s *Server) broadcastFlowsChanged(flowID, reason string) {
	if s.Flows != nil {
		s.Flows.InvalidateCredentialScan()
	}
	broadcastDesktopEvent(s, s.currentDesktopHub(), desktop.Event{Type: "flows_changed",
		Payload: map[string]interface{}{"flow_id": flowID, "reason": reason}, CreatedAt: time.Now().UTC()})
}
