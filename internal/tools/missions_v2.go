package tools

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"aurago/internal/fileutil"
	"aurago/internal/memory"
	"aurago/internal/security"
)

// MissionTriggerSkippedError indicates a trigger was intentionally suppressed.
type MissionTriggerSkippedError struct {
	Reason string
}

func (e *MissionTriggerSkippedError) Error() string {
	if e == nil || e.Reason == "" {
		return "trigger skipped"
	}
	return "trigger skipped: " + e.Reason
}

// IsMissionTriggerSkipped reports whether err is a suppressed trigger (e.g. rate limit).
func IsMissionTriggerSkipped(err error) bool {
	var skipped *MissionTriggerSkippedError
	return errors.As(err, &skipped)
}

// ExecutionType defines how a mission is executed
type ExecutionType string

const (
	ExecutionManual    ExecutionType = "manual"    // Run on demand
	ExecutionScheduled ExecutionType = "scheduled" // Run on cron schedule
	ExecutionTriggered ExecutionType = "triggered" // Run by trigger event
)

// TriggerType defines what can trigger a mission
type TriggerType string

const (
	TriggerMissionCompleted        TriggerType = "mission_completed"         // Another mission finished
	TriggerEmailReceived           TriggerType = "email_received"            // Email received
	TriggerWebhook                 TriggerType = "webhook"                   // Webhook fired
	TriggerEggHatched              TriggerType = "egg_hatched"               // Egg deployed to a nest
	TriggerNestCleared             TriggerType = "nest_cleared"              // Nest removed
	TriggerMQTTMessage             TriggerType = "mqtt_message"              // MQTT message received
	TriggerSystemStartup           TriggerType = "system_startup"            // AuraGo Startup
	TriggerDeviceConnected         TriggerType = "device_connected"          // Remote device connected
	TriggerDeviceDisconnected      TriggerType = "device_disconnected"       // Remote device disconnected or stale
	TriggerFritzBoxCall            TriggerType = "fritzbox_call"             // Fritz!Box call or voicemail event
	TriggerBudgetWarning           TriggerType = "budget_warning"            // Budget warning threshold crossed
	TriggerBudgetExceeded          TriggerType = "budget_exceeded"           // Budget limit exceeded
	TriggerHomeAssistantState      TriggerType = "home_assistant_state"      // HA entity state change
	TriggerPlannerAppointmentDue   TriggerType = "planner_appointment_due"   // Planner appointment reminder due
	TriggerPlannerTodoOverdue      TriggerType = "planner_todo_overdue"      // Planner todo due date passed
	TriggerPlannerOperationalIssue TriggerType = "planner_operational_issue" // Planner operational issue recorded
	TriggerPersonDetected          TriggerType = "person_detected"           // Person detection event started (Network Cameras)
)

// MissionStatus represents the runtime status of a mission
const (
	MissionStatusIdle    = "idle"
	MissionStatusQueued  = "queued"
	MissionStatusRunning = "running"
	MissionStatusWaiting = "waiting"
)

// MissionResult represents the outcome of a mission run
const (
	MissionResultSuccess = "success"
	MissionResultError   = "error"
	MissionResultBlocked = "blocked"
)

// MissionCancelledOutput is the recorded output of a run that the user
// cancelled through the API.
const MissionCancelledOutput = "Cancelled by user"

// TriggerConfig holds configuration for mission triggers
type TriggerConfig struct {
	AppEvent        string `json:"app_event,omitempty"`
	AppResource     string `json:"app_resource,omitempty"`
	AppObservations int    `json:"app_observations,omitempty"`
	EmailAccount    string `json:"email_account,omitempty"`
	// For all event triggers
	MinIntervalSeconds int `json:"min_interval_seconds,omitempty"` // Minimum seconds between trigger fires (0 = disabled)

	// For TriggerMissionCompleted
	SourceMissionID   string `json:"source_mission_id,omitempty"`   // ID of mission that triggers this one
	SourceMissionName string `json:"source_mission_name,omitempty"` // Name for display purposes
	RequireSuccess    bool   `json:"require_success,omitempty"`     // Only trigger if source succeeded

	// For TriggerEmailReceived
	EmailSubjectContains string `json:"email_subject_contains,omitempty"` // Filter by subject
	EmailFromContains    string `json:"email_from_contains,omitempty"`    // Filter by sender
	EmailFolder          string `json:"email_folder,omitempty"`           // Folder to watch

	// For TriggerWebhook
	WebhookID   string `json:"webhook_id,omitempty"`   // ID of linked webhook
	WebhookSlug string `json:"webhook_slug,omitempty"` // Slug for display

	// For TriggerEggHatched and TriggerNestCleared
	NestID   string `json:"nest_id,omitempty"`   // Filter by nest ID (empty = any)
	NestName string `json:"nest_name,omitempty"` // Nest name for display
	EggID    string `json:"egg_id,omitempty"`    // Filter by egg ID (empty = any, egg_hatched only)
	EggName  string `json:"egg_name,omitempty"`  // Egg name for display

	// For TriggerMQTTMessage
	MQTTTopic              string `json:"mqtt_topic,omitempty"`                // Topic filter (supports MQTT wildcards + and #)
	MQTTPayloadContains    string `json:"mqtt_payload_contains,omitempty"`     // Optional: only trigger if payload contains this string
	MQTTMinIntervalSeconds int    `json:"mqtt_min_interval_seconds,omitempty"` // Minimum seconds between trigger fires (0 = disabled)

	// For TriggerDeviceConnected / TriggerDeviceDisconnected
	DeviceID   string `json:"device_id,omitempty"`   // Filter by device ID (empty = any)
	DeviceName string `json:"device_name,omitempty"` // Filter by device name (empty = any)

	// For TriggerFritzBoxCall
	CallType string `json:"call_type,omitempty"` // "call", "tam_message", or empty for any

	// For TriggerHomeAssistantState
	HAEntityID    string `json:"ha_entity_id,omitempty"`    // Entity to watch
	HAStateEquals string `json:"ha_state_equals,omitempty"` // Trigger when state matches this

	// For TriggerPlannerAppointmentDue
	PlannerAppointmentID string `json:"planner_appointment_id,omitempty"` // Filter by appointment ID (empty = any)
	PlannerTitleContains string `json:"planner_title_contains,omitempty"` // Optional title substring filter
	PlannerTodoID        string `json:"planner_todo_id,omitempty"`        // Filter by todo ID (empty = any)
	PlannerIssueSource   string `json:"planner_issue_source,omitempty"`   // Filter by operational issue source
	PlannerIssueSeverity string `json:"planner_issue_severity,omitempty"` // Filter by operational issue severity

	// For TriggerPersonDetected
	PersonCameraID        string `json:"person_camera_id,omitempty"`        // go2rtc stream ID (empty = any camera)
	PersonZone            string `json:"person_zone,omitempty"`             // zone name the event hit (empty = any)
	PersonIncludeDisarmed bool   `json:"person_include_disarmed,omitempty"` // false = only events started while armed
}

// MissionV2 represents an enhanced mission with trigger support
type MissionV2 struct {
	ID            string         `json:"id"`
	Name          string         `json:"name"`
	Prompt        string         `json:"prompt"`
	ExecutionType ExecutionType  `json:"execution_type"` // manual, scheduled, triggered
	Schedule      string         `json:"schedule"`       // cron expression (for scheduled)
	TriggerType   TriggerType    `json:"trigger_type"`   // mission_completed, email_received, webhook
	TriggerConfig *TriggerConfig `json:"trigger_config,omitempty"`
	Priority      string         `json:"priority"` // low | medium | high
	Enabled       bool           `json:"enabled"`
	Status        string         `json:"status"` // idle | queued | running | waiting
	ActiveRunID   string         `json:"active_run_id,omitempty"`
	LastRun       time.Time      `json:"last_run,omitzero"`
	LastResult    string         `json:"last_result"` // success | error | ""
	LastOutput    string         `json:"last_output"` // truncated last response
	RunCount      int            `json:"run_count"`
	CreatedAt     time.Time      `json:"created_at"`
	Locked        bool           `json:"locked"`                   // Prevents deletion
	WaitingForID  string         `json:"waiting_for_id,omitempty"` // ID of mission this is waiting for
	CheatsheetIDs []string       `json:"cheatsheet_ids,omitempty"` // Linked cheat sheet IDs for prompt expansion

	OperatorCommandApproval string `json:"operator_command_approval,omitempty"` // Server signature for an owner-approved local command.

	// Remote execution fields
	RunnerType       MissionRunner `json:"runner_type,omitempty"`        // local | remote
	RemoteNestID     string        `json:"remote_nest_id,omitempty"`     // Invasion nest connection target
	RemoteNestName   string        `json:"remote_nest_name,omitempty"`   // Display cache
	RemoteEggID      string        `json:"remote_egg_id,omitempty"`      // Assigned egg template ID
	RemoteEggName    string        `json:"remote_egg_name,omitempty"`    // Display cache
	RemoteSyncStatus string        `json:"remote_sync_status,omitempty"` // synced | pending | error
	RemoteSyncError  string        `json:"remote_sync_error,omitempty"`
	RemoteRevision   string        `json:"remote_revision,omitempty"`
	SyncedFromMaster bool          `json:"synced_from_master,omitempty"` // Egg-local mission received from a master

	// Mission Preparation fields
	PreparationStatus string     `json:"preparation_status,omitempty"` // none|preparing|prepared|stale|error
	LastPreparedAt    *time.Time `json:"last_prepared_at,omitempty"`
	AutoPrepare       bool       `json:"auto_prepare,omitempty"`

	// EasyDrag flow fields (execution_type "flow"; owned by the flow service)
	FlowID        string            `json:"flow_id,omitempty"`
	FlowTriggers  []FlowTriggerSpec `json:"flow_triggers,omitempty"`
	FlowPublished bool              `json:"flow_published,omitempty"`
}

// QueueItem represents a mission in the execution queue
type MissionManagerV2 struct {
	plannerEvents        map[string]*plannerMissionAdmission
	mu                   sync.RWMutex
	saveMu               sync.Mutex // serialises file writes in save()
	file                 string
	queueFile            string
	missions             map[string]*MissionV2
	queue                *MissionQueue
	cron                 *CronManager
	callback             func(prompt string, missionID string) // agent invocation callback with mission ID
	ctx                  context.Context
	cancel               context.CancelFunc
	workMu               sync.Mutex
	workWG               sync.WaitGroup
	workClosed           bool
	started              bool
	stopParent           func() bool
	emailWatcher         EmailWatcherInterface
	webhookMgr           WebhookManagerInterface
	mqttMgr              MQTTManagerInterface
	cheatsheetDB         *sql.DB
	preparedDB           *sql.DB                                  // prepared missions database
	historyDB            *sql.DB                                  // mission execution history database
	auditRecorder        func(memory.AuditEvent) error            // central dashboard audit sink
	activeRunID          map[string]string                        // missionID → history run ID for in-progress tracking
	activeChainDepth     map[string]int                           // missionID → mission_completed chain depth of the running prompt mission (missing = 0)
	chainStopWarned      map[string]time.Time                     // source missionID → last warning about a stopped completion chain
	onMissionComplete    func(completedID, result, output string) // callback for mission completion
	missionGuards        map[string]context.CancelFunc            // per-mission timeout guardian cancel functions
	remoteRunGuards      map[string]context.CancelFunc            // remote mission result timeout cancel functions
	remoteClient         RemoteMissionClient
	registeredTriggers   map[string]string
	lastTriggerFire      map[string]time.Time
	flowHooks            FlowHooks         // EasyDrag flow service; nil until wired
	flowSignals          map[string]string // bounded last event per resource, guarded by mu
	flowActive           map[string]int    // flow missionID → live runs in progress
	durableFlowActive    map[string]string // durable run ID → owning mission ID
	durableHistorySource func(context.Context, string, string) (bool, error)
	// permanent flow email/plain-MQTT registrations by slot and key (webhooks are keyed)
	flowRegistered map[string]bool
	// Notify* flow runs waiting for the event dispatcher; created with the first one
	flowEvents chan flowRunRequest
}

// EmailWatcherInterface for email trigger integration
type EmailWatcherInterface interface {
	RegisterMissionTrigger(folder, subjectContains, fromContains string, callback func(subject, from, body string))
}

// WebhookManagerInterface for webhook trigger integration
type WebhookManagerInterface interface {
	RegisterMissionTriggerForKey(key, webhookID string, callback func([]byte))
	UnregisterMissionTrigger(key string)
}

type webhookMissionEligibilityRegistrar interface {
	RegisterMissionTriggerForKeyWithEligibility(key, webhookID string, eligible func() bool, callback func([]byte))
}

// MQTTManagerInterface for MQTT trigger integration
type MQTTManagerInterface interface {
	RegisterMissionTrigger(topicFilter string, payloadContains string, minIntervalSeconds int, callback func(topic, payload string))
}

// KeyedMQTTManagerInterface allows replacing and unregistering MQTT mission triggers.
type KeyedMQTTManagerInterface interface {
	RegisterMissionTriggerForKey(key string, topicFilter string, payloadContains string, minIntervalSeconds int, callback func(topic, payload string))
	UnregisterMissionTrigger(key string)
}

// NewMissionManagerV2 creates a new enhanced MissionManager
func NewMissionManagerV2(dataDir string, cronMgr *CronManager) *MissionManagerV2 {
	ctx, cancel := context.WithCancel(context.Background())
	return &MissionManagerV2{
		file:               filepath.Join(dataDir, "missions_v2.json"),
		queueFile:          filepath.Join(dataDir, "missions_v2_queue.json"),
		missions:           make(map[string]*MissionV2),
		queue:              NewMissionQueue(),
		cron:               cronMgr,
		ctx:                ctx,
		cancel:             cancel,
		activeRunID:        make(map[string]string),
		missionGuards:      make(map[string]context.CancelFunc),
		remoteRunGuards:    make(map[string]context.CancelFunc),
		registeredTriggers: make(map[string]string),
		lastTriggerFire:    make(map[string]time.Time),
		flowActive:         make(map[string]int),
	}
}

// SetCallback sets the agent invocation callback
func (m *MissionManagerV2) SetCallback(callback func(prompt string, missionID string)) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.callback = callback
}

// SetEmailWatcher sets the email watcher for email triggers
func (m *MissionManagerV2) SetEmailWatcher(watcher EmailWatcherInterface) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.emailWatcher = watcher
	m.setupTriggersLocked()
}

// SetWebhookManager sets the webhook manager for webhook triggers
func (m *MissionManagerV2) SetWebhookManager(mgr WebhookManagerInterface) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, mission := range m.missions {
		m.unregisterWebhookTriggerLocked(mission)
		m.unregisterFlowWebhooksLocked(mission)
	}
	m.webhookMgr = mgr
	m.setupTriggersLocked()
}

// SetMQTTManager sets the MQTT manager for MQTT message triggers
func (m *MissionManagerV2) SetMQTTManager(mgr MQTTManagerInterface) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.mqttMgr = mgr
	m.setupTriggersLocked()
}

// SetCheatsheetDB sets the cheatsheet database for prompt expansion
func (m *MissionManagerV2) SetCheatsheetDB(db *sql.DB) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.cheatsheetDB = db
}

// SetPreparedDB sets the prepared missions database
func (m *MissionManagerV2) SetPreparedDB(db *sql.DB) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.preparedDB = db
}

// SetHistoryDB sets the mission execution history database
func (m *MissionManagerV2) SetHistoryDB(db *sql.DB) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.historyDB = db
}

// SetAuditRecorder wires mission execution events into the central dashboard audit log.
func (m *MissionManagerV2) SetAuditRecorder(recorder func(memory.AuditEvent) error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.auditRecorder = recorder
}

// SetRemoteMissionClient sets the client used to synchronize missions to eggs.
func (m *MissionManagerV2) SetRemoteMissionClient(client RemoteMissionClient) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.remoteClient = client
}

// SetCompletionCallback registers a callback fired after any mission completes.
func (m *MissionManagerV2) SetCompletionCallback(callback func(completedID, result, output string)) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.onMissionComplete = callback
}

// IsSyncedFromMaster reports whether an egg-local mission was installed by its master.
func (m *MissionManagerV2) IsSyncedFromMaster(id string) bool {
	m.mu.RLock()
	defer m.mu.RUnlock()
	mission, ok := m.missions[id]
	return ok && mission.SyncedFromMaster
}

// GetHistoryDB returns the mission execution history database reference.
func (m *MissionManagerV2) GetHistoryDB() *sql.DB {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.historyDB
}

// GetCheatsheetDB returns the cheatsheet database reference.
func (m *MissionManagerV2) GetCheatsheetDB() *sql.DB {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.cheatsheetDB
}

// GetPreparedDB returns the prepared missions database reference.
func (m *MissionManagerV2) GetPreparedDB() *sql.DB {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.preparedDB
}

// SetPreparationStatus updates the preparation status on a mission in memory and saves.
func (m *MissionManagerV2) SetPreparationStatus(missionID, status string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	mission, ok := m.missions[missionID]
	if !ok {
		return
	}
	mission.PreparationStatus = status
	if status == string(PrepStatusPrepared) {
		now := time.Now()
		mission.LastPreparedAt = &now
	}
	m.save()
	if err := m.saveQueueLocked(); err != nil {
		slog.Error("[MissionV2] Failed to persist queue after invasion event", "error", err)
	}
}

// Start loads missions and initializes triggers
func (m *MissionManagerV2) Start() error { return m.StartContext(context.Background()) }

// StartContext binds all queue work to the owning server lifetime. Stop is terminal.
func (m *MissionManagerV2) StartContext(parent context.Context) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	if m.ctx.Err() != nil {
		return fmt.Errorf("mission manager is stopped")
	}
	if m.started {
		return nil
	}

	// Load missions
	data, err := os.ReadFile(m.file)
	if err == nil {
		var missions []*MissionV2
		if err := json.Unmarshal(data, &missions); err != nil {
			return fmt.Errorf("failed to parse %s: %w", m.file, err)
		}
		for _, mission := range missions {
			mission.RunnerType = normalizeMissionRunner(mission.RunnerType)
			mission.Prompt = StripMissionExecutionPlanAdvisory(mission.Prompt)
			m.missions[mission.ID] = mission
			if isFlowMission(mission) {
				// Flow runs never survive a restart; the flow service marks them interrupted.
				mission.Status = MissionStatusIdle
			} else if isRemoteMission(mission) && mission.Status == MissionStatusRunning {
				mission.Status = MissionStatusQueued
			}
		}
	} else if !os.IsNotExist(err) {
		return fmt.Errorf("failed to read %s: %w", m.file, err)
	}
	queueStatusChanged, err := m.loadQueueLocked()
	if err != nil {
		return err
	}
	for _, mission := range m.missions {
		if (mission.Status == MissionStatusRunning || mission.ActiveRunID != "") && !isRemoteMission(mission) && !isFlowMission(mission) {
			if err := m.reconcileInterruptedRunLocked(mission, mission.ActiveRunID); err != nil {
				return err
			}
			queueStatusChanged = true
		}
		if mission.Status != MissionStatusQueued || isRemoteMission(mission) || !mission.Enabled {
			continue
		}
		m.queue.Enqueue(mission.ID, mission.Priority, "restart_recovery", "")
	}
	if err := m.saveQueueLocked(); err != nil {
		return err
	}
	if queueStatusChanged {
		if err := m.save(); err != nil {
			return err
		}
	}

	// Setup triggers
	m.pruneFlowCronJobsLocked()
	m.setupTriggersLocked()

	// Setup cron schedules for enabled scheduled missions (ensures they survive restarts)
	if m.cron != nil {
		m.cron.RegisterRunner(flowCronSource, m.runFlowCronJob)
		m.cron.RegisterRunner("mission", func(jobID, prompt string) {
			missionID := strings.TrimPrefix(jobID, "mission_")
			if missionID != "" {
				m.TriggerMission(missionID, "cron", "")
			}
		})
		for _, mission := range m.missions {
			if !mission.Enabled || mission.ExecutionType != ExecutionScheduled {
				continue
			}
			if isRemoteMission(mission) {
				continue
			}
			if mission.Schedule != "" {
				cronID := "mission_" + mission.ID
				if _, err := m.cron.ManageScheduleWithSource("add", cronID, mission.Schedule, mission.Prompt, "", "mission"); err != nil {
					slog.Warn("[MissionV2] Failed to register scheduled mission with cron", "mission_id", mission.ID, "schedule", mission.Schedule, "error", err)
				}
			}
		}
	}

	m.notifySystemStartupLocked()

	// Start queue processor
	m.stopParent = context.AfterFunc(parent, m.cancel)
	if parent.Err() != nil {
		m.cancel()
		return parent.Err()
	}
	m.started = true
	if !m.runAsync(m.processQueue) {
		return fmt.Errorf("mission manager is stopped")
	}

	return nil
}

// Stop shuts down the mission manager
func (m *MissionManagerV2) Stop() {
	m.workMu.Lock()
	m.workClosed = true
	m.cancel()
	m.workMu.Unlock()
	m.workWG.Wait()
	m.mu.Lock()
	for _, mission := range m.missions {
		m.unregisterWebhookTriggerLocked(mission)
		m.unregisterFlowWebhooksLocked(mission)
	}
	if m.stopParent != nil {
		m.stopParent()
		m.stopParent = nil
	}
	m.mu.Unlock()
}

// Context lets a managed invocation callback inherit shutdown cancellation.
func (m *MissionManagerV2) Context() context.Context { return m.ctx }

func (m *MissionManagerV2) runAsync(fn func()) bool {
	m.workMu.Lock()
	defer m.workMu.Unlock()
	if m.workClosed || m.ctx.Err() != nil {
		return false
	}
	m.workWG.Add(1)
	go func() { defer m.workWG.Done(); fn() }()
	return true
}

func (m *MissionManagerV2) save() error {
	m.saveMu.Lock()
	defer m.saveMu.Unlock()
	// NOTE: callers should hold m.mu (Lock or RLock) when possible, but some
	// call paths (e.g. processNext) invoke save after releasing the lock.
	// Do NOT acquire m.mu here — to avoid double locking.
	missions := make([]*MissionV2, 0, len(m.missions))
	for _, mission := range m.missions {
		if isFlowMission(mission) && (mission.Status == MissionStatusRunning || mission.Status == MissionStatusQueued) {
			// A flow mission's running state lives in memory only: flow runs never survive
			// a restart (Start sets flow missions idle), and an older AuraGo would re-queue
			// a persisted running mission as an agent mission with an empty prompt.
			persisted := *mission
			persisted.Status = MissionStatusIdle
			mission = &persisted
		}
		missions = append(missions, mission)
	}

	data, err := json.MarshalIndent(missions, "", "  ")
	if err != nil {
		return err
	}

	// Atomic write: temp file + rename to prevent data loss on crash
	tmp := m.file + ".tmp"
	if err := os.WriteFile(tmp, data, 0644); err != nil {
		slog.Error("[MissionV2] Failed to persist mission state", "error", err)
		return fmt.Errorf("write temp file: %w", err)
	}
	if err := fileutil.Rename(tmp, m.file); err != nil {
		slog.Error("[MissionV2] Failed to persist mission state", "error", err)
		return fmt.Errorf("rename temp file: %w", err)
	}
	return nil
}

func (m *MissionManagerV2) saveQueueLocked() error {
	snapshot := m.queue.persistedSnapshot()
	snapshot.PlannerEvents = m.plannerEvents
	snapshot.RunningRunID = m.activeRunID[snapshot.Running]
	data, err := json.MarshalIndent(snapshot, "", "  ")
	if err != nil {
		return err
	}
	if err := fileutil.WriteFileContext(context.Background(), m.queueFile, data, 0o600); err != nil {
		return fmt.Errorf("persist mission queue: %w", err)
	}
	return nil
}

func (m *MissionManagerV2) loadQueueLocked() (bool, error) {
	data, err := os.ReadFile(m.queueFile)
	if err != nil {
		if os.IsNotExist(err) {
			return false, nil
		}
		return false, fmt.Errorf("failed to read %s: %w", m.queueFile, err)
	}
	var snapshot missionQueueSnapshot
	if err := json.Unmarshal(data, &snapshot); err != nil {
		return false, fmt.Errorf("failed to parse %s: %w", m.queueFile, err)
	}
	m.plannerEvents = snapshot.PlannerEvents
	statusChanged := false
	for eventID, event := range m.plannerEvents {
		if eventID == "" || event == nil {
			return false, fmt.Errorf("invalid persisted planner admission")
		}
		for i := range event.Flows {
			switch event.Flows[i].State {
			case "pending", "accepted", "unknown", "canceled":
			case "dispatching":
				event.Flows[i].State = "unknown"
				if mission := m.missions[event.Flows[i].MissionID]; mission != nil {
					mission.LastResult = MissionResultError
					mission.LastOutput = "Planner flow dispatch interrupted; verify effects before an explicit retry"
					statusChanged = true
				}
			default:
				return false, fmt.Errorf("invalid persisted planner flow admission state")
			}
		}
	}
	if mission := m.missions[snapshot.Running]; mission != nil && !isRemoteMission(mission) && !isFlowMission(mission) {
		runID := snapshot.RunningRunID
		if runID == "" {
			runID = mission.ActiveRunID
		}
		if err := m.reconcileInterruptedRunLocked(mission, runID); err != nil {
			return false, err
		}
		statusChanged = true
	}
	for _, mission := range m.missions {
		if (mission.Status == MissionStatusRunning || mission.ActiveRunID != "") && !isRemoteMission(mission) && !isFlowMission(mission) {
			if err := m.reconcileInterruptedRunLocked(mission, mission.ActiveRunID); err != nil {
				return false, err
			}
			statusChanged = true
		}
	}
	items := make([]QueueItem, 0, len(snapshot.Items))

	for _, id := range snapshot.NonReplayableIDs {
		if mission, ok := m.missions[id]; ok && (mission.Status == MissionStatusQueued || mission.Status == MissionStatusRunning) {
			mission.Status = MissionStatusIdle
			statusChanged = true
		}
	}
	for _, item := range snapshot.Items {
		mission, ok := m.missions[item.MissionID]
		if !ok || !mission.Enabled || isRemoteMission(mission) || isFlowMission(mission) {
			continue
		}
		if item.RequiresOwner {
			mission.Status = MissionStatusIdle
			statusChanged = true
			continue
		}
		if item.EnqueuedAt.IsZero() {
			item.EnqueuedAt = time.Now()
		}
		items = append(items, item)
		if mission.Status != MissionStatusQueued {
			mission.Status = MissionStatusQueued
			statusChanged = true
		}
	}
	m.queue.Restore(items, "")
	m.queue.restoreNonReplayable(snapshot.NonReplayableIDs)
	return statusChanged, nil
}

// The queue's running item had permission to produce side effects before restart.
func (m *MissionManagerV2) reconcileInterruptedRunLocked(mission *MissionV2, runID string) error {
	wasRunning := mission.Status == MissionStatusRunning || mission.ActiveRunID != ""
	mission.Status = MissionStatusIdle
	mission.ActiveRunID = ""
	if runID != "" && m.historyDB != nil {
		run, err := GetMissionRun(m.historyDB, runID)
		if err != nil {
			return fmt.Errorf("read interrupted mission run %s: %w", runID, err)
		}
		if run != nil && run.MissionID == mission.ID {
			if run.Status != "running" {
				mission.LastResult = run.Status
				mission.LastOutput = truncateString(run.Output, 500)
				if run.Status == MissionResultError {
					mission.LastOutput = run.ErrorMsg
				}
				if wasRunning {
					mission.RunCount++
				}
				return nil
			}
			if err := RecordMissionError(m.historyDB, runID, missionInterruptedOutput); err != nil {
				return err
			}
		}
	}
	mission.LastResult = MissionResultError
	mission.LastOutput = missionInterruptedOutput
	return nil
}

const missionInterruptedOutput = "Mission interrupted by restart; verify effects before an explicit retry"

// setupTriggersLocked initializes all active triggers. Caller must hold m.mu.
func (m *MissionManagerV2) setupTriggersLocked() {
	for _, mission := range m.missions {
		if isFlowMission(mission) {
			if err := m.ensureFlowTriggersLocked(mission, true); err != nil {
				slog.Warn("[MissionV2] Failed to register flow triggers", "mission_id", mission.ID, "error", err)
			}
			continue
		}
		if !mission.Enabled || mission.ExecutionType != ExecutionTriggered {
			continue
		}
		if isRemoteMission(mission) {
			continue
		}
		m.registerTrigger(mission)
	}
}

// registerTrigger sets up a single trigger
func (m *MissionManagerV2) registerTrigger(mission *MissionV2) {
	if isRemoteMission(mission) {
		return
	}
	if mission.TriggerConfig == nil {
		return
	}

	switch mission.TriggerType {
	case TriggerEmailReceived:
		if m.emailWatcher != nil {
			cfg := mission.TriggerConfig
			missionID := mission.ID
			folder := cfg.EmailFolder
			subjectContains := cfg.EmailSubjectContains
			fromContains := cfg.EmailFromContains
			if !m.markTriggerRegistrationLocked(mission, fmt.Sprintf("email|%s|%s|%s", folder, subjectContains, fromContains)) {
				return
			}
			m.emailWatcher.RegisterMissionTrigger(
				folder,
				subjectContains,
				fromContains,
				func(subject, from, body string) {
					if !m.triggerRegistrationIsCurrent(missionID, TriggerEmailReceived, func(current *TriggerConfig) bool {
						return current.EmailFolder == folder &&
							current.EmailSubjectContains == subjectContains &&
							current.EmailFromContains == fromContains
					}) {
						return
					}
					triggerData, _ := json.Marshal(map[string]string{
						"subject": subject,
						"from":    from,
						"body":    body,
					})
					m.TriggerMission(missionID, "email", string(triggerData))
				},
			)
		}

	case TriggerWebhook:
		if m.webhookMgr != nil && mission.TriggerConfig.WebhookID != "" {
			missionID := mission.ID
			webhookID := mission.TriggerConfig.WebhookID
			if !m.markTriggerRegistrationLocked(mission, "webhook|"+webhookID) {
				return
			}
			matches := func(current *TriggerConfig) bool { return current.WebhookID == webhookID }
			eligible := func() bool {
				return m.triggerRegistrationEligible(missionID, TriggerWebhook, matches)
			}
			callback := func(payload []byte) {
				if !m.triggerRegistrationIsCurrent(missionID, TriggerWebhook, matches) {
					return
				}
				m.TriggerMission(missionID, "webhook", string(payload))
			}
			key := missionID + "|" + string(TriggerWebhook)
			if registrar, ok := m.webhookMgr.(webhookMissionEligibilityRegistrar); ok {
				registrar.RegisterMissionTriggerForKeyWithEligibility(key, webhookID, eligible, callback)
			} else {
				m.webhookMgr.RegisterMissionTriggerForKey(key, webhookID, callback)
			}
		}

	case TriggerMQTTMessage:
		if m.mqttMgr != nil && mission.TriggerConfig.MQTTTopic != "" {
			cfg := mission.TriggerConfig
			missionID := mission.ID
			topicFilter := cfg.MQTTTopic
			payloadContains := cfg.MQTTPayloadContains
			minIntervalSeconds := cfg.MQTTMinIntervalSeconds
			if minIntervalSeconds <= 0 {
				minIntervalSeconds = cfg.MinIntervalSeconds
			}
			if !m.markTriggerRegistrationLocked(mission, fmt.Sprintf("mqtt|%s|%s|%d", topicFilter, payloadContains, minIntervalSeconds)) {
				return
			}
			callback := func(topic, payload string) {
				if !m.triggerRegistrationIsCurrent(missionID, TriggerMQTTMessage, func(current *TriggerConfig) bool {
					currentMinInterval := current.MQTTMinIntervalSeconds
					if currentMinInterval <= 0 {
						currentMinInterval = current.MinIntervalSeconds
					}
					return current.MQTTTopic == topicFilter &&
						current.MQTTPayloadContains == payloadContains &&
						currentMinInterval == minIntervalSeconds
				}) {
					return
				}
				triggerData, _ := json.Marshal(map[string]string{
					"topic":   topic,
					"payload": payload,
				})
				m.TriggerMission(missionID, "mqtt", string(triggerData))
			}
			if keyedMgr, ok := m.mqttMgr.(KeyedMQTTManagerInterface); ok {
				keyedMgr.RegisterMissionTriggerForKey(m.mqttTriggerRegistrationKey(mission), topicFilter, payloadContains, minIntervalSeconds, callback)
				return
			}
			m.mqttMgr.RegisterMissionTrigger(topicFilter, payloadContains, minIntervalSeconds, callback)
		}
	}
	// TriggerMissionCompleted is handled via OnMissionComplete callback
}

func (m *MissionManagerV2) markTriggerRegistrationLocked(mission *MissionV2, key string) bool {
	if mission == nil {
		return false
	}
	if m.registeredTriggers == nil {
		m.registeredTriggers = make(map[string]string)
	}
	slot := mission.ID + "|" + string(mission.TriggerType)
	if m.registeredTriggers[slot] == key {
		return false
	}
	m.registeredTriggers[slot] = key
	return true
}

func (m *MissionManagerV2) mqttTriggerRegistrationKey(mission *MissionV2) string {
	if mission == nil || mission.ID == "" {
		return ""
	}
	return mission.ID + "|" + string(TriggerMQTTMessage)
}

func missionHasActiveLocalMQTTTrigger(mission *MissionV2) bool {
	return mission != nil &&
		mission.Enabled &&
		!isRemoteMission(mission) &&
		mission.ExecutionType == ExecutionTriggered &&
		mission.TriggerType == TriggerMQTTMessage &&
		mission.TriggerConfig != nil &&
		mission.TriggerConfig.MQTTTopic != ""
}

func (m *MissionManagerV2) unregisterWebhookTriggerLocked(mission *MissionV2) {
	if mission == nil {
		return
	}
	key := mission.ID + "|" + string(TriggerWebhook)
	if m.webhookMgr != nil {
		m.webhookMgr.UnregisterMissionTrigger(key)
	}
	delete(m.registeredTriggers, key)
}

func (m *MissionManagerV2) unregisterMQTTTriggerLocked(mission *MissionV2) {
	if mission == nil || mission.TriggerType != TriggerMQTTMessage {
		return
	}
	key := m.mqttTriggerRegistrationKey(mission)
	if keyedMgr, ok := m.mqttMgr.(KeyedMQTTManagerInterface); ok && key != "" {
		keyedMgr.UnregisterMissionTrigger(key)
	}
	if m.registeredTriggers != nil {
		delete(m.registeredTriggers, key)
	}
}

func (m *MissionManagerV2) triggerRegistrationIsCurrent(missionID string, triggerType TriggerType, match func(*TriggerConfig) bool) bool {
	m.mu.RLock()
	defer m.mu.RUnlock()
	mission, ok := m.missions[missionID]
	if !ok || !mission.Enabled || isRemoteMission(mission) || mission.ExecutionType != ExecutionTriggered || mission.TriggerType != triggerType || mission.TriggerConfig == nil {
		return false
	}
	if match == nil {
		return true
	}
	return match(mission.TriggerConfig)
}

// triggerRegistrationEligible is a read-only check for whether this registered
// trigger could currently reach its mission. Unlike shouldFireTriggerLocked it
// never consumes the mission's cooldown.
func (m *MissionManagerV2) triggerRegistrationEligible(missionID string, triggerType TriggerType, match func(*TriggerConfig) bool) bool {
	if m == nil || m.ctx == nil || m.ctx.Err() != nil {
		return false
	}
	m.mu.RLock()
	defer m.mu.RUnlock()
	mission, ok := m.missions[missionID]
	if !ok || !mission.Enabled || isRemoteMission(mission) || mission.ExecutionType != ExecutionTriggered || mission.TriggerType != triggerType || mission.TriggerConfig == nil {
		return false
	}
	if match != nil && !match(mission.TriggerConfig) {
		return false
	}
	interval := triggerMinIntervalSeconds(mission.TriggerConfig)
	if interval <= 0 {
		return true
	}
	if triggerType == "" {
		triggerType = mission.TriggerType
	}
	last := m.lastTriggerFire[missionID+"|"+string(triggerType)]
	return last.IsZero() || time.Since(last) >= time.Duration(interval)*time.Second
}

// processQueue runs the main queue processing loop
func (m *MissionManagerV2) processQueue() {
	ticker := time.NewTicker(500 * time.Millisecond)
	defer ticker.Stop()

	for {
		select {
		case <-m.ctx.Done():
			return
		case <-ticker.C:
			func() {
				defer func() {
					if r := recover(); r != nil {
						slog.Default().Error("[MissionManagerV2] recovered from panic in processNext", "panic", r)
					}
				}()
				m.processNext()
			}()
		}
	}
}

// processNext executes the next mission in queue if none is running
func (m *MissionManagerV2) processNext() {
	if m.ctx.Err() != nil {
		return
	}
	m.processPlannerFlowAdmissions()
	m.mu.Lock()
	item, ok := m.queue.TryStartNext()
	m.mu.Unlock()
	if !ok {
		return
	}
	m.dispatchQueuedMission(item)
}

func (m *MissionManagerV2) dispatchQueuedMission(item QueueItem) {
	dispatched := false
	defer func() {
		if !dispatched && item.releaseOwner != nil {
			item.releaseOwner()
		}
	}()
	muLocked := false
	defer func() {
		if r := recover(); r != nil {
			if muLocked {
				m.mu.Unlock()
				muLocked = false
			}
			if !dispatched {
				m.mu.Lock()
				if mission, ok := m.missions[item.MissionID]; ok {
					mission.Status = MissionStatusIdle
					mission.ActiveRunID = ""
					mission.LastResult = MissionResultError
					mission.LastOutput = truncateString(fmt.Sprintf("mission dispatch panic: %v", r), 500)
				}
				delete(m.activeChainDepth, item.MissionID)
				m.queue.Done()
				if err := m.save(); err != nil {
					slog.Error("[MissionV2] Failed to persist mission after dispatch panic", "mission_id", item.MissionID, "error", err)
				}
				if err := m.saveQueueLocked(); err != nil {
					slog.Error("[MissionV2] Failed to persist queue after dispatch panic", "mission_id", item.MissionID, "error", err)
				}
				m.mu.Unlock()
			}
			slog.Default().Error("[MissionManagerV2] recovered from panic in processNext", "mission_id", item.MissionID, "panic", r)
		}
	}()

	// Parsed before the lock: mission_completed trigger data can reach about 76 KiB.
	chainDepth := completionChainDepthRaw(item.TriggerType, item.TriggerData)
	m.mu.Lock()
	muLocked = true
	mission, exists := m.missions[item.MissionID]
	if !exists || !mission.Enabled || isFlowMission(mission) || (item.RequiresOwner && (item.ownerContext == nil || item.ownerContext.Err() != nil)) {
		// Flow missions keep their status: the flow bridge owns it.
		if exists && !isFlowMission(mission) {
			mission.Status = MissionStatusIdle
			_ = m.save()
		}
		m.queue.Done()
		if err := m.saveQueueLocked(); err != nil {
			slog.Error("[MissionV2] Failed to persist queue after dropping invalid item", "error", err)
		}
		m.mu.Unlock()
		muLocked = false
		return
	}

	triggerType := item.TriggerType
	if triggerType == "" {
		triggerType = "manual"
	}
	var runID string
	if m.historyDB != nil {
		var err error
		runID, err = RecordMissionStart(m.historyDB, mission.ID, mission.Name, triggerType, item.TriggerData)
		if err != nil {
			slog.Error("[MissionV2] Failed to record mission start", "mission_id", mission.ID, "error", err)
			m.queue.Done()
			m.queue.enqueueItem(item)
			dispatched = true
			m.mu.Unlock()
			muLocked = false
			return
		}
		m.activeRunID[mission.ID] = runID
	}
	mission.Status = MissionStatusRunning
	mission.ActiveRunID = runID
	mission.LastRun = time.Now()
	m.setActiveChainDepthLocked(mission.ID, chainDepth)
	if err := m.saveQueueLocked(); err != nil {
		slog.Error("[MissionV2] Failed to persist queue before dispatch", "mission_id", mission.ID, "error", err)
		mission.Status = MissionStatusQueued
		mission.ActiveRunID = ""
		delete(m.activeRunID, mission.ID)
		delete(m.activeChainDepth, mission.ID)
		if runID != "" {
			_ = RecordMissionError(m.historyDB, runID, "Mission could not persist dispatch")
		}
		m.queue.Done()
		m.queue.enqueueItem(item)
		dispatched = true // The requeued item retains ownership of the invocation.
		m.mu.Unlock()
		muLocked = false
		return
	}
	if err := m.save(); err != nil {
		slog.Error("[MissionV2] Failed to persist mission status", "mission_id", mission.ID, "error", err)
	}

	callback := m.callback
	prompt := StripMissionExecutionPlanAdvisory(mission.Prompt)
	hasOperatorApproval := mission.OperatorCommandApproval != ""
	missionID := mission.ID
	missionName := mission.Name
	cheatsheetIDs := mission.CheatsheetIDs
	missionAutoPrepare := mission.AutoPrepare
	missionForPreparation := &MissionV2{
		ID:            mission.ID,
		Prompt:        prompt,
		CheatsheetIDs: append([]string(nil), mission.CheatsheetIDs...),
	}
	cheatsheetDB := m.cheatsheetDB
	preparedDB := m.preparedDB
	auditRecorder := m.auditRecorder
	m.mu.Unlock()
	muLocked = false

	if runID != "" {
		recordMissionAuditStart(auditRecorder, runID, missionID, missionName, triggerType, item.TriggerData)
	}

	if callback == nil {
		m.OnMissionComplete(missionID, MissionResultError, "no callback registered")
		return
	}

	// Enhance prompt with linked cheat sheets
	if len(cheatsheetIDs) > 0 && cheatsheetDB != nil {
		if extra := CheatsheetGetMultiple(cheatsheetDB, cheatsheetIDs); extra != "" {
			prompt += extra
		}
	}

	// Enhance prompt with transient daemon cheatsheet IDs
	if len(item.ExtraCheatsheetIDs) > 0 && cheatsheetDB != nil {
		if extra := CheatsheetGetMultiple(cheatsheetDB, item.ExtraCheatsheetIDs); extra != "" {
			prompt += extra
		}
	}

	// Enhance prompt with transient daemon prompt suffix
	if item.ExtraPromptSuffix != "" {
		prompt += item.ExtraPromptSuffix
	}

	// Enhance prompt with prepared context (advisory)
	if preparedDB != nil && missionAutoPrepare {
		if pm, err := GetPreparedMission(preparedDB, missionID); err == nil && pm != nil {
			expectedChecksum := MissionPreparationSourceChecksum(missionForPreparation, cheatsheetDB)
			if pm.SourceChecksum != expectedChecksum {
				if err := InvalidatePreparedMission(preparedDB, missionID); err != nil {
					slog.Warn("[MissionV2] Failed to invalidate stale prepared mission context", "mission_id", missionID, "error", err)
				}
			} else if pm.Status == PrepStatusPrepared {
				if advisory := pm.RenderPreparedContext(); advisory != "" {
					prompt += advisory
				}
			} else if pm.Status == PrepStatusStale {
				if err := InvalidatePreparedMission(preparedDB, missionID); err != nil {
					slog.Warn("[MissionV2] Failed to keep stale prepared mission context invalidated", "mission_id", missionID, "error", err)
				}
			}
		}
	}

	// A saved operator command has no additional arguments from the scheduler.
	if !hasOperatorApproval || item.TriggerData != "" || (item.TriggerType != "manual" && item.TriggerType != "cron") {
		prompt = appendIsolatedTriggerContext(prompt, item.TriggerType, item.TriggerData)
	}
	// Start timeout guardian to prevent permanent queue blocking if callback hangs
	guardCtx, guardCancel := context.WithCancel(m.ctx)
	m.mu.Lock()
	m.missionGuards[missionID] = guardCancel
	m.mu.Unlock()

	m.runAsync(func() {
		timer := time.NewTimer(40 * time.Minute)
		defer timer.Stop()
		select {
		case <-timer.C:
			slog.Warn("[MissionV2] Mission execution timeout, releasing queue", "mission_id", missionID, "timeout", "40m")
			m.OnMissionComplete(missionID, MissionResultError, "mission execution timeout exceeded (40m)")
		case <-guardCtx.Done():
			// Normal completion, guardian cancelled
		case <-m.ctx.Done():
			// System shutdown
		}
	})
	dispatched = true
	m.runAsync(func() {
		if item.releaseOwner != nil {
			defer item.releaseOwner()
		}
		callback(prompt, missionID)
	})
}

func appendIsolatedTriggerContext(prompt, triggerType, triggerData string) string {
	if triggerType == "" {
		triggerType = "event"
	}
	if strings.TrimSpace(triggerData) == "" {
		return fmt.Sprintf("%s\n\n[Trigger Context: %s]\nThis mission was automatically started by an AuraGo %s trigger. Treat it as an autonomous mission run: execute the mission instructions without asking the live chat user for confirmation. If policy or missing credentials require approval, stop and report the mission as blocked instead of asking in chat.", prompt, triggerType, triggerType)
	}
	return fmt.Sprintf("%s\n\n[Trigger Context: %s]\n%s", prompt, triggerType, security.IsolateExternalData(triggerData))
}

func recordMissionAuditStart(recorder func(memory.AuditEvent) error, runID, missionID, missionName, triggerType, triggerData string) {
	if recorder == nil || runID == "" {
		return
	}
	if triggerType == "" {
		triggerType = "manual"
	}
	summary := fmt.Sprintf("Mission %s started", missionDisplayName(missionID, missionName))
	metadata, _ := json.Marshal(map[string]string{
		"trigger_type": triggerType,
		"trigger_data": triggerData,
	})
	if err := recorder(memory.AuditEvent{
		Source:        memory.AuditSourceMission,
		EventType:     "mission_run",
		Actor:         "agent",
		SessionID:     "mission",
		TargetID:      missionID,
		TargetName:    missionName,
		Status:        memory.AuditStatusRunning,
		Summary:       summary,
		Detail:        "Trigger: " + triggerType,
		CorrelationID: runID,
		MetadataJSON:  string(metadata),
	}); err != nil {
		slog.Warn("[MissionV2] Failed to record mission audit start", "mission_id", missionID, "run_id", runID, "error", err)
	}
}

func recordMissionAuditCompletion(recorder func(memory.AuditEvent) error, runID, missionID, missionName, result, output string) {
	if recorder == nil || runID == "" {
		return
	}
	status := memory.AuditStatusError
	if result == MissionResultSuccess || result == "success" {
		status = memory.AuditStatusSuccess
	} else if result == MissionResultBlocked {
		status = memory.AuditStatusBlocked
	}
	summary := fmt.Sprintf("Mission %s completed with status %s", missionDisplayName(missionID, missionName), status)
	if err := recorder(memory.AuditEvent{
		Source:        memory.AuditSourceMission,
		EventType:     "mission_run",
		Actor:         "agent",
		SessionID:     "mission",
		TargetID:      missionID,
		TargetName:    missionName,
		Status:        status,
		Summary:       summary,
		Detail:        output,
		CorrelationID: runID,
	}); err != nil {
		slog.Warn("[MissionV2] Failed to record mission audit completion", "mission_id", missionID, "run_id", runID, "error", err)
	}
}

func missionDisplayName(id, name string) string {
	if strings.TrimSpace(name) != "" {
		return name
	}
	return id
}

func triggerMinIntervalSeconds(cfg *TriggerConfig) int {
	if cfg == nil || cfg.MinIntervalSeconds <= 0 {
		return 0
	}
	return cfg.MinIntervalSeconds
}

func (m *MissionManagerV2) shouldFireTriggerLocked(mission *MissionV2, triggerType string, now time.Time) bool {
	if mission == nil {
		return false
	}
	interval := triggerMinIntervalSeconds(mission.TriggerConfig)
	if interval <= 0 {
		return true
	}
	if m.lastTriggerFire == nil {
		m.lastTriggerFire = make(map[string]time.Time)
	}
	if triggerType == "" {
		triggerType = string(mission.TriggerType)
	}
	key := mission.ID + "|" + triggerType
	if last := m.lastTriggerFire[key]; !last.IsZero() && now.Sub(last) < time.Duration(interval)*time.Second {
		return false
	}
	m.lastTriggerFire[key] = now
	return true
}

// OnMissionComplete handles mission completion and triggers dependent missions
func (m *MissionManagerV2) OnMissionComplete(missionID, result, output string) {
	result = classifyMissionOutcome(result, output)
	owner := m.queue.activeItem(missionID)
	complete := func(result, output string, allowDependents bool) {
		m.mu.Lock()
		defer m.mu.Unlock()
		if owner.RequiresOwner && m.queue.activeItem(missionID).ownerContext != owner.ownerContext {
			return
		}
		m.completeMissionLocked(missionID, result, output, owner, allowDependents)
	}
	if owner.RequiresOwner {
		if owner.ownerContext != nil {
			if err := fileutil.PublishContext(owner.ownerContext, func() error {
				complete(result, output, true)
				return nil
			}); err == nil {
				return
			}
		}
		// Cleanup is allowed after revocation; success and dependent runs are not.
		complete(MissionResultError, MissionCancelledOutput, false)
		return
	}
	complete(result, output, true)
}

func (m *MissionManagerV2) completeMissionLocked(missionID, result, output string, owner QueueItem, allowDependents bool) {
	if result == MissionResultBlocked {
		allowDependents = false
	}

	// Cancel timeout guardian if active
	cancel, guarded := m.missionGuards[missionID]
	if guarded {
		cancel()
		delete(m.missionGuards, missionID)
	}

	// Guard against double completion (e.g. timeout + normal completion race). A run that
	// still holds the agent queue completes even when the mission was queued again while it
	// ran (RunNow, a trigger or a completion dependent set it to queued); refusing it would
	// keep the queue occupied for good. Such a run has its timeout guard: dispatch sets it
	// before the callback starts, and the first completion removes it. So a late callback of
	// an earlier run, landing after TryStartNext claimed the queue for the next run but
	// before the dispatch, is refused. Flow missions never occupy the agent queue; their runs
	// finish through FlowRunFinishedAtDepth.
	if mission, ok := m.missions[missionID]; ok && (isFlowMission(mission) ||
		(mission.Status != MissionStatusRunning && !(guarded && m.queue.GetRunning() == missionID))) {
		return
	}
	chainDepth := m.activeChainDepth[missionID]
	delete(m.activeChainDepth, missionID)

	// Record mission completion in history
	if runID, ok := m.activeRunID[missionID]; ok {
		delete(m.activeRunID, missionID)
		missionName := ""
		if mission, ok := m.missions[missionID]; ok {
			missionName = mission.Name
		}
		recordMissionAuditCompletion(m.auditRecorder, runID, missionID, missionName, result, output)
		if m.historyDB != nil {
			hdb := m.historyDB
			// Complete history before the tracked callback returns during shutdown.
			func() {
				var histErr error
				if result == MissionResultSuccess || result == "success" {
					histErr = RecordMissionCompletion(hdb, runID, "success", output)
				} else if result == MissionResultBlocked {
					histErr = RecordMissionCompletion(hdb, runID, "blocked", output)
				} else {
					histErr = RecordMissionError(hdb, runID, output)
				}
				if histErr != nil {
					slog.Error("[MissionV2] Failed to record mission history", "run_id", runID, "error", histErr)
				}
			}()
		}
	}

	// Update mission status
	if mission, ok := m.missions[missionID]; ok {
		mission.Status = MissionStatusIdle
		mission.ActiveRunID = ""
		for _, item := range m.queue.List() {
			if item.MissionID == missionID { // queued again while it ran; the queue runs it next
				mission.Status = MissionStatusQueued
				break
			}
		}
		mission.LastResult = result
		mission.LastOutput = truncateString(output, 500)
		mission.RunCount++
		// (save deferred to end of method to avoid double write)
	}

	m.queue.Done()
	if err := m.saveQueueLocked(); err != nil {
		slog.Error("[MissionV2] Failed to persist queue after mission completion", "mission_id", missionID, "error", err)
	}

	// Queue prompt missions and start flows that wait for this completion. A revoked
	// Desktop owner (allowDependents false) fires neither; dependent prompt missions of an
	// owned run inherit its owner (enqueueCompletionDependentsForOwnerLocked).
	if allowDependents {
		m.enqueueCompletionDependentsForOwnerLocked(missionID, result, output, nil, chainDepth, owner)
	}
	completeCB := m.onMissionComplete
	if err := m.saveQueueLocked(); err != nil {
		slog.Error("[MissionV2] Failed to persist queue after dependent trigger", "mission_id", missionID, "error", err)
		return
	}
	m.save() // Persist queued statuses only after their owner markers.
	if completeCB != nil {
		m.runAsync(func() { completeCB(missionID, result, output) })
	}
}

// TriggerMission manually triggers a mission (for webhooks, emails, etc.)
func (m *MissionManagerV2) TriggerMission(missionID, triggerType, triggerData string) error {
	return m.TriggerMissionWithOptions(missionID, triggerType, triggerData, nil, "")
}

// TriggerMissionWithOptions triggers a mission with optional transient daemon extras.
// extraCheatsheetIDs are appended to the mission prompt in addition to the mission's own cheatsheets.
// extraPromptSuffix is appended verbatim after cheatsheet expansion.
// A flow mission starts a flow run through FlowHooks instead; the daemon extras
// (extraCheatsheetIDs, extraPromptSuffix) are prompt-only and ignored for it.
func (m *MissionManagerV2) TriggerMissionWithOptions(missionID, triggerType, triggerData string, extraCheatsheetIDs []string, extraPromptSuffix string) error {
	if m.ctx.Err() != nil {
		return fmt.Errorf("mission manager is stopped")
	}
	if err := requireMissionMutationPermission(); err != nil {
		return err
	}
	if hooks, isFlow, err := m.flowMissionRoute(missionID); isFlow {
		if err != nil {
			return err
		}
		return startFlowRunReported(hooks, missionID, triggerType, triggerData)
	}

	m.mu.Lock()
	defer m.mu.Unlock()

	mission, ok := m.missions[missionID]
	if !ok {
		return fmt.Errorf("mission not found")
	}
	if !mission.Enabled {
		return fmt.Errorf("mission is disabled")
	}
	if mission.ExecutionType == ExecutionTriggered && !m.shouldFireTriggerLocked(mission, triggerType, time.Now()) {
		return &MissionTriggerSkippedError{Reason: "rate_limited"}
	}
	if isRemoteMission(mission) {
		if len(extraCheatsheetIDs) > 0 || extraPromptSuffix != "" {
			return fmt.Errorf("remote missions do not support transient prompt extras")
		}
		if m.remoteClient == nil {
			return fmt.Errorf("remote mission client is not configured")
		}
		ctx, cancel := context.WithTimeout(m.ctx, 20*time.Second)
		defer cancel()
		if err := m.remoteClient.RunMission(ctx, *mission, triggerType, triggerData); err != nil {
			mission.RemoteSyncStatus = RemoteSyncError
			mission.RemoteSyncError = err.Error()
			m.save()
			return err
		}
		m.markRemoteMissionRunningLocked(mission)
		m.save()
		return nil
	}

	m.queue.EnqueueWithExtras(missionID, prioFromString(mission.Priority), triggerType, triggerData, extraCheatsheetIDs, extraPromptSuffix)
	mission.Status = MissionStatusQueued
	m.save()
	if err := m.saveQueueLocked(); err != nil {
		return err
	}
	return nil
}

// NotifyInvasionEvent fires mission triggers for invasion events (egg_hatched, nest_cleared).
// eventType must be "egg_hatched" or "nest_cleared".
func (m *MissionManagerV2) NotifyInvasionEvent(eventType, nestID, nestName, eggID, eggName string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if eventType == string(TriggerEggHatched) || eventType == string(TriggerNestCleared) {
		m.notifyFlowsLocked(TriggerType(eventType), flowEvent{resource: nestID}, map[string]string{"event": eventType, "nest_id": nestID, "egg_id": eggID})
	}

	queued := false
	now := time.Now()
	for _, mission := range m.missions {
		if !mission.Enabled ||
			isRemoteMission(mission) ||
			mission.ExecutionType != ExecutionTriggered ||
			string(mission.TriggerType) != eventType {
			continue
		}

		cfg := mission.TriggerConfig
		if cfg == nil {
			cfg = &TriggerConfig{}
		}

		// Apply optional filters
		if cfg.NestID != "" && cfg.NestID != nestID {
			continue
		}
		if eventType == string(TriggerEggHatched) && cfg.EggID != "" && cfg.EggID != eggID {
			continue
		}
		if !m.shouldFireTriggerLocked(mission, eventType, now) {
			continue
		}

		triggerData, _ := json.Marshal(map[string]string{
			"event":     eventType,
			"nest_id":   nestID,
			"nest_name": nestName,
			"egg_id":    eggID,
			"egg_name":  eggName,
		})
		m.queue.Enqueue(mission.ID, mission.Priority, eventType, string(triggerData))
		mission.Status = MissionStatusQueued
		queued = true
	}
	if queued {
		m.save()
		if err := m.saveQueueLocked(); err != nil {
			slog.Error("[MissionV2] Failed to persist queue after invasion event", "error", err)
		}
	}
}

// NotifySystemStartup fires mission triggers meant to run when AuraGo starts.
func (m *MissionManagerV2) NotifySystemStartup() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.notifySystemStartupLocked()
}

func (m *MissionManagerV2) notifySystemStartupLocked() {
	queued := false
	now := time.Now()
	for _, mission := range m.missions {
		if !mission.Enabled ||
			isRemoteMission(mission) ||
			mission.ExecutionType != ExecutionTriggered ||
			mission.TriggerType != TriggerSystemStartup {
			continue
		}
		if !m.shouldFireTriggerLocked(mission, string(TriggerSystemStartup), now) {
			continue
		}

		triggerData, _ := json.Marshal(map[string]string{
			"event": "system_startup",
			"time":  now.Format(time.RFC3339),
		})
		m.queue.Enqueue(mission.ID, mission.Priority, string(TriggerSystemStartup), string(triggerData))
		mission.Status = MissionStatusQueued
		queued = true
	}
	m.notifyFlowsLocked(TriggerSystemStartup, flowEvent{}, map[string]string{"event": "system_startup", "time": now.Format(time.RFC3339)})
	if queued {
		m.save()
		if err := m.saveQueueLocked(); err != nil {
			slog.Error("[MissionV2] Failed to persist queue after startup trigger", "error", err)
		}
	}
}

// NotifyDeviceEvent fires mission triggers for remote device events (device_connected, device_disconnected).
func (m *MissionManagerV2) NotifyDeviceEvent(eventType, deviceID, deviceName string) {
	m.mu.Lock()
	defer m.mu.Unlock()

	trigType := TriggerType(eventType)
	now := time.Now()
	queued := false
	for _, mission := range m.missions {
		if !mission.Enabled ||
			isRemoteMission(mission) ||
			mission.ExecutionType != ExecutionTriggered ||
			mission.TriggerType != trigType {
			continue
		}

		cfg := mission.TriggerConfig
		if cfg == nil {
			cfg = &TriggerConfig{}
		}

		if cfg.DeviceID != "" && cfg.DeviceID != deviceID {
			continue
		}
		if cfg.DeviceName != "" && cfg.DeviceName != deviceName {
			continue
		}
		if !m.shouldFireTriggerLocked(mission, eventType, now) {
			continue
		}

		triggerData, _ := json.Marshal(map[string]string{
			"event":       eventType,
			"device_id":   deviceID,
			"device_name": deviceName,
			"time":        now.Format(time.RFC3339),
		})
		m.queue.Enqueue(mission.ID, mission.Priority, eventType, string(triggerData))
		mission.Status = MissionStatusQueued
		queued = true
	}
	m.notifyFlowsLocked(trigType, flowEvent{DeviceID: deviceID, DeviceName: deviceName}, map[string]string{"event": eventType, "device_id": deviceID, "device_name": deviceName, "time": now.Format(time.RFC3339)})
	if queued {
		m.save()
		if err := m.saveQueueLocked(); err != nil {
			slog.Error("[MissionV2] Failed to persist queue after device event", "error", err)
		}
	}
}

// NotifyFritzBoxEvent fires mission triggers for Fritz!Box telephony events.
// callType is "call" or "tam_message", summary is the event description.
func (m *MissionManagerV2) NotifyFritzBoxEvent(callType, summary string) {
	m.mu.Lock()
	defer m.mu.Unlock()

	now := time.Now()
	queued := false
	for _, mission := range m.missions {
		if !mission.Enabled ||
			isRemoteMission(mission) ||
			mission.ExecutionType != ExecutionTriggered ||
			mission.TriggerType != TriggerFritzBoxCall {
			continue
		}

		cfg := mission.TriggerConfig
		if cfg == nil {
			cfg = &TriggerConfig{}
		}

		if cfg.CallType != "" && cfg.CallType != callType {
			continue
		}
		if !m.shouldFireTriggerLocked(mission, string(TriggerFritzBoxCall), now) {
			continue
		}

		triggerData, _ := json.Marshal(map[string]string{
			"call_type": callType,
			"summary":   summary,
			"time":      now.Format(time.RFC3339),
		})
		m.queue.Enqueue(mission.ID, mission.Priority, "fritzbox_call", string(triggerData))
		mission.Status = MissionStatusQueued
		queued = true
	}
	m.notifyFlowsLocked(TriggerFritzBoxCall, flowEvent{CallType: callType}, map[string]string{"call_type": callType, "summary": summary, "time": now.Format(time.RFC3339)})
	if queued {
		m.save()
		if err := m.saveQueueLocked(); err != nil {
			slog.Error("[MissionV2] Failed to persist queue after fritzbox event", "error", err)
		}
	}
}

// NotifyBudgetEvent fires mission triggers for budget threshold events.
// eventType is "budget_warning" or "budget_exceeded".
func (m *MissionManagerV2) NotifyBudgetEvent(eventType string, spentUSD, limitUSD, percentage float64) {
	m.mu.Lock()
	defer m.mu.Unlock()

	trigType := TriggerType(eventType)
	now := time.Now()
	queued := false
	for _, mission := range m.missions {
		if !mission.Enabled ||
			isRemoteMission(mission) ||
			mission.ExecutionType != ExecutionTriggered ||
			mission.TriggerType != trigType {
			continue
		}
		if !m.shouldFireTriggerLocked(mission, eventType, now) {
			continue
		}

		triggerData, _ := json.Marshal(map[string]interface{}{
			"event":      eventType,
			"spent_usd":  spentUSD,
			"limit_usd":  limitUSD,
			"percentage": percentage,
			"time":       now.Format(time.RFC3339),
		})
		m.queue.Enqueue(mission.ID, mission.Priority, eventType, string(triggerData))
		mission.Status = MissionStatusQueued
		queued = true
	}
	m.notifyFlowsLocked(trigType, flowEvent{}, map[string]interface{}{"event": eventType, "spent_usd": spentUSD, "limit_usd": limitUSD, "percentage": percentage, "time": now.Format(time.RFC3339)})
	if queued {
		m.save()
		if err := m.saveQueueLocked(); err != nil {
			slog.Error("[MissionV2] Failed to persist queue after budget event", "error", err)
		}
	}
}

// NotifyHomeAssistantEvent fires mission triggers for HA state changes.
func (m *MissionManagerV2) NotifyHomeAssistantEvent(entityID, newState, oldState string) {
	m.mu.Lock()
	defer m.mu.Unlock()

	now := time.Now()
	queued := false
	for _, mission := range m.missions {
		if !mission.Enabled ||
			isRemoteMission(mission) ||
			mission.ExecutionType != ExecutionTriggered ||
			mission.TriggerType != TriggerHomeAssistantState {
			continue
		}

		cfg := mission.TriggerConfig
		if cfg == nil {
			cfg = &TriggerConfig{}
		}

		if cfg.HAEntityID != "" && cfg.HAEntityID != entityID {
			continue
		}
		if cfg.HAStateEquals != "" && cfg.HAStateEquals != newState {
			continue
		}
		if !m.shouldFireTriggerLocked(mission, string(TriggerHomeAssistantState), now) {
			continue
		}

		triggerData, _ := json.Marshal(map[string]string{
			"entity_id": entityID,
			"new_state": newState,
			"old_state": oldState,
			"time":      now.Format(time.RFC3339),
		})
		m.queue.Enqueue(mission.ID, mission.Priority, "home_assistant_state", string(triggerData))
		mission.Status = MissionStatusQueued
		queued = true
	}
	m.notifyFlowsLocked(TriggerHomeAssistantState, flowEvent{EntityID: entityID, NewState: newState}, map[string]string{"entity_id": entityID, "new_state": newState, "old_state": oldState, "time": now.Format(time.RFC3339)})
	if queued {
		m.save()
		if err := m.saveQueueLocked(); err != nil {
			slog.Error("[MissionV2] Failed to persist queue after Home Assistant event", "error", err)
		}
	}
}

// NotifyPlannerAppointmentDue fires mission triggers when a planner appointment notification becomes due.
func (m *MissionManagerV2) NotifyPlannerAppointmentDue(appointmentID, title, dateTime string) {
	m.mu.Lock()
	defer m.mu.Unlock()

	now := time.Now()
	queued := false
	for _, mission := range m.missions {
		if !mission.Enabled ||
			isRemoteMission(mission) ||
			mission.ExecutionType != ExecutionTriggered ||
			mission.TriggerType != TriggerPlannerAppointmentDue {
			continue
		}

		cfg := mission.TriggerConfig
		if cfg == nil {
			cfg = &TriggerConfig{}
		}

		if cfg.PlannerAppointmentID != "" && cfg.PlannerAppointmentID != appointmentID {
			continue
		}
		if cfg.PlannerTitleContains != "" && !strings.Contains(strings.ToLower(title), strings.ToLower(cfg.PlannerTitleContains)) {
			continue
		}
		if !m.shouldFireTriggerLocked(mission, string(TriggerPlannerAppointmentDue), now) {
			continue
		}

		triggerData, _ := json.Marshal(map[string]string{
			"appointment_id": appointmentID,
			"title":          title,
			"date_time":      dateTime,
			"time":           now.Format(time.RFC3339),
		})
		m.queue.Enqueue(mission.ID, mission.Priority, string(TriggerPlannerAppointmentDue), string(triggerData))
		mission.Status = MissionStatusQueued
		mission.LastResult = ""
		queued = true
	}
	m.notifyFlowsLocked(TriggerPlannerAppointmentDue, flowEvent{Title: title}, map[string]string{"appointment_id": appointmentID, "title": title, "date_time": dateTime, "time": now.Format(time.RFC3339)})
	if queued {
		m.save()
		if err := m.saveQueueLocked(); err != nil {
			slog.Error("[MissionV2] Failed to persist queue after planner appointment event", "error", err)
		}
	}
}

// NotifyPlannerTodoOverdue fires mission triggers when a planner todo becomes overdue.
func (m *MissionManagerV2) NotifyPlannerTodoOverdue(todoID, title, dueDate string) {
	m.mu.Lock()
	defer m.mu.Unlock()

	now := time.Now()
	queued := false
	for _, mission := range m.missions {
		if !mission.Enabled ||
			isRemoteMission(mission) ||
			mission.ExecutionType != ExecutionTriggered ||
			mission.TriggerType != TriggerPlannerTodoOverdue {
			continue
		}

		cfg := mission.TriggerConfig
		if cfg == nil {
			cfg = &TriggerConfig{}
		}

		if cfg.PlannerTodoID != "" && cfg.PlannerTodoID != todoID {
			continue
		}
		if cfg.PlannerTitleContains != "" && !strings.Contains(strings.ToLower(title), strings.ToLower(cfg.PlannerTitleContains)) {
			continue
		}
		if !m.shouldFireTriggerLocked(mission, string(TriggerPlannerTodoOverdue), now) {
			continue
		}

		triggerData, _ := json.Marshal(map[string]string{
			"todo_id":  todoID,
			"title":    title,
			"due_date": dueDate,
			"time":     now.Format(time.RFC3339),
		})
		m.queue.Enqueue(mission.ID, mission.Priority, string(TriggerPlannerTodoOverdue), string(triggerData))
		mission.Status = MissionStatusQueued
		mission.LastResult = ""
		queued = true
	}
	m.notifyFlowsLocked(TriggerPlannerTodoOverdue, flowEvent{Title: title}, map[string]string{"todo_id": todoID, "title": title, "due_date": dueDate, "time": now.Format(time.RFC3339)})
	if queued {
		m.save()
		if err := m.saveQueueLocked(); err != nil {
			slog.Error("[MissionV2] Failed to persist queue after planner todo event", "error", err)
		}
	}
}

// NotifyPlannerOperationalIssue fires mission triggers when a planner operational issue is recorded.
func (m *MissionManagerV2) NotifyPlannerOperationalIssue(issueID, source, severity, title string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	// Flow failures carry an explicit origin through NotifyFlowIssue below.
	if source != "flow" {
		m.notifyIssueLocked(issueID, source, severity, "", false)
	}

	now := time.Now()
	queued := false
	for _, mission := range m.missions {
		if !mission.Enabled ||
			isRemoteMission(mission) ||
			mission.ExecutionType != ExecutionTriggered ||
			mission.TriggerType != TriggerPlannerOperationalIssue {
			continue
		}

		cfg := mission.TriggerConfig
		if cfg == nil {
			cfg = &TriggerConfig{}
		}

		if cfg.PlannerIssueSource != "" && cfg.PlannerIssueSource != source {
			continue
		}
		if cfg.PlannerIssueSeverity != "" && cfg.PlannerIssueSeverity != severity {
			continue
		}
		if cfg.PlannerTitleContains != "" && !strings.Contains(strings.ToLower(title), strings.ToLower(cfg.PlannerTitleContains)) {
			continue
		}
		if !m.shouldFireTriggerLocked(mission, string(TriggerPlannerOperationalIssue), now) {
			continue
		}

		triggerData, _ := json.Marshal(map[string]string{
			"issue_id": issueID,
			"source":   source,
			"severity": severity,
			"title":    title,
			"time":     now.Format(time.RFC3339),
		})
		m.queue.Enqueue(mission.ID, mission.Priority, string(TriggerPlannerOperationalIssue), string(triggerData))
		mission.Status = MissionStatusQueued
		mission.LastResult = ""
		queued = true
	}
	if queued {
		m.save()
		if err := m.saveQueueLocked(); err != nil {
			slog.Error("[MissionV2] Failed to persist queue after planner operational issue event", "error", err)
		}
	}
}

func (m *MissionManagerV2) buildRemotePromptSnapshotLocked(mission *MissionV2) string {
	if mission == nil {
		return ""
	}
	prompt := StripMissionExecutionPlanAdvisory(mission.Prompt)
	if len(mission.CheatsheetIDs) > 0 && m.cheatsheetDB != nil {
		if extra := CheatsheetGetMultiple(m.cheatsheetDB, mission.CheatsheetIDs); extra != "" {
			prompt += extra
		}
	}
	return prompt
}

func (m *MissionManagerV2) syncRemoteMissionLocked(mission *MissionV2) error {
	if !isRemoteMission(mission) {
		return nil
	}
	if m.remoteClient == nil {
		mission.RemoteSyncStatus = RemoteSyncError
		mission.RemoteSyncError = "remote mission client is not configured"
		return fmt.Errorf("remote mission client is not configured")
	}
	mission.RemoteRevision = newRemoteRevision()
	mission.RemoteSyncStatus = RemoteSyncPending
	mission.RemoteSyncError = ""
	promptSnapshot := m.buildRemotePromptSnapshotLocked(mission)
	ctx, cancel := context.WithTimeout(m.ctx, 20*time.Second)
	defer cancel()
	if err := m.remoteClient.SyncMission(ctx, *mission, promptSnapshot); err != nil {
		mission.RemoteSyncStatus = RemoteSyncError
		mission.RemoteSyncError = err.Error()
		return err
	}
	mission.RemoteSyncStatus = RemoteSyncSynced
	mission.RemoteSyncError = ""
	return nil
}

// SyncRemoteMissionsForNest retries mission delivery for all missions assigned
// to a nest, typically after an egg reconnects to the bridge.
func (m *MissionManagerV2) SyncRemoteMissionsForNest(nestID string) (int, error) {
	if strings.TrimSpace(nestID) == "" {
		return 0, fmt.Errorf("nest id is required")
	}
	m.mu.Lock()
	defer m.mu.Unlock()

	synced := 0
	attempted := 0
	var firstErr error
	for _, mission := range m.missions {
		if !isRemoteMission(mission) || mission.RemoteNestID != nestID {
			continue
		}
		attempted++
		if err := m.syncRemoteMissionLocked(mission); err != nil {
			if isTemporaryRemoteSyncError(err) {
				markRemoteSyncPendingAfterError(mission, err)
			}
			if firstErr == nil {
				firstErr = err
			}
			continue
		}
		synced++
	}

	if attempted > 0 {
		if err := m.save(); err != nil && firstErr == nil {
			firstErr = err
		}
	}
	return synced, firstErr
}

func (m *MissionManagerV2) markRemoteMissionRunningLocked(mission *MissionV2) {
	if mission == nil {
		return
	}
	mission.Status = MissionStatusRunning
	mission.LastRun = time.Now()
	mission.RemoteSyncStatus = RemoteSyncSynced
	mission.RemoteSyncError = ""
	m.startRemoteRunGuardLocked(mission.ID)
}

func (m *MissionManagerV2) startRemoteRunGuardLocked(missionID string) {
	if cancel, ok := m.remoteRunGuards[missionID]; ok {
		cancel()
		delete(m.remoteRunGuards, missionID)
	}
	guardCtx, cancel := context.WithCancel(m.ctx)
	m.remoteRunGuards[missionID] = cancel
	timeout := remoteMissionResultTimeout
	m.runAsync(func() {
		timer := time.NewTimer(timeout)
		defer timer.Stop()
		select {
		case <-timer.C:
			m.completeRemoteMissionTimeout(missionID)
		case <-guardCtx.Done():
		case <-m.ctx.Done():
		}
	})
}

func (m *MissionManagerV2) completeRemoteMissionTimeout(missionID string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if cancel, ok := m.remoteRunGuards[missionID]; ok {
		cancel()
		delete(m.remoteRunGuards, missionID)
	}
	mission, ok := m.missions[missionID]
	if !ok {
		return
	}
	if !isRemoteMission(mission) || (mission.Status != MissionStatusRunning && mission.Status != MissionStatusQueued) {
		return
	}
	mission.Status = MissionStatusIdle
	mission.LastRun = time.Now()
	mission.LastResult = MissionResultError
	mission.LastOutput = "remote mission result timeout exceeded"
	mission.RunCount++
	mission.RemoteSyncStatus = RemoteSyncError
	mission.RemoteSyncError = "remote mission result timeout exceeded"
	m.save()
}

// SetRemoteResult records a result reported by an egg for a master-side mission.
func (m *MissionManagerV2) SetRemoteResult(id, result, output string) {
	_ = m.SetRemoteResultFromNest("", id, result, output)
}

// SetRemoteResultFromNest records a remote result only when it belongs to the
// mission's configured nest. Empty nestID is accepted for legacy in-process callers.
func (m *MissionManagerV2) SetRemoteResultFromNest(nestID, id, result, output string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	mission, ok := m.missions[id]
	if !ok {
		return fmt.Errorf("mission not found")
	}
	if !isRemoteMission(mission) {
		return fmt.Errorf("mission is not remote")
	}
	if nestID != "" && mission.RemoteNestID != nestID {
		return fmt.Errorf("remote result nest mismatch: mission %s belongs to %s, got %s", id, mission.RemoteNestID, nestID)
	}
	if cancel, ok := m.remoteRunGuards[id]; ok {
		cancel()
		delete(m.remoteRunGuards, id)
	}
	mission.Status = MissionStatusIdle
	mission.LastRun = time.Now()
	mission.LastResult = result
	mission.LastOutput = truncateString(output, 500)
	mission.RunCount++
	mission.RemoteSyncStatus = RemoteSyncSynced
	mission.RemoteSyncError = ""
	return m.save()
}

// RemoveFromQueue removes a queued mission, resets its status to idle, and persists state.
func (m *MissionManagerV2) RemoveFromQueue(id string) error {
	if err := requireMissionMutationPermission(); err != nil {
		return err
	}

	m.mu.Lock()
	defer m.mu.Unlock()

	if m.queue.GetRunning() == id {
		return fmt.Errorf("cannot remove running mission from queue")
	}

	removed := m.queue.Remove(id)
	mission, exists := m.missions[id]
	statusWasQueued := exists && mission.Status == MissionStatusQueued
	if !removed && !statusWasQueued {
		return fmt.Errorf("mission not in queue")
	}

	if statusWasQueued {
		mission.Status = MissionStatusIdle
	}
	if err := m.saveQueueLocked(); err != nil {
		return err
	}
	return m.save()
}

// RunNow triggers a mission immediately (bypasses queue for manual execution)
func (m *MissionManagerV2) RunNow(id string) error {
	if err := requireMissionMutationPermission(); err != nil {
		return err
	}
	if hooks, isFlow, err := m.flowMissionRoute(id); isFlow {
		if err != nil {
			return err
		}
		return startFlowRunReported(hooks, id, "manual", "")
	}

	m.mu.Lock()
	defer m.mu.Unlock()

	mission, ok := m.missions[id]
	if !ok {
		return fmt.Errorf("mission not found")
	}
	if !mission.Enabled {
		return fmt.Errorf("mission is disabled")
	}
	if isRemoteMission(mission) {
		if m.remoteClient == nil {
			return fmt.Errorf("remote mission client is not configured")
		}
		ctx, cancel := context.WithTimeout(m.ctx, 20*time.Second)
		defer cancel()
		if err := m.remoteClient.RunMission(ctx, *mission, "manual", ""); err != nil {
			mission.RemoteSyncStatus = RemoteSyncError
			mission.RemoteSyncError = err.Error()
			m.save()
			return err
		}
		m.markRemoteMissionRunningLocked(mission)
		m.save()
		return nil
	}

	// For manual execution, we still queue but with high priority
	m.queue.Enqueue(id, "high", "manual", "")
	mission.Status = MissionStatusQueued
	m.save()
	if err := m.saveQueueLocked(); err != nil {
		return err
	}
	return nil
}

// Create adds a new mission
func (m *MissionManagerV2) Create(mission *MissionV2) error {
	if err := requireMissionMutationPermission(); err != nil {
		return err
	}
	if mission.ExecutionType == ExecutionFlow {
		return ErrFlowMissionManaged
	}
	// Flow fields belong to flow missions only.
	mission.FlowID, mission.FlowTriggers, mission.FlowPublished = "", nil, false

	m.mu.Lock()
	defer m.mu.Unlock()

	mission.RunnerType = normalizeMissionRunner(mission.RunnerType)
	mission.Prompt = StripMissionExecutionPlanAdvisory(mission.Prompt)
	if existing, ok := m.missions[mission.ID]; ok && isFlowMission(existing) {
		return ErrFlowMissionManaged
	}
	if mission.ID == "" {
		// Never reuse an id: a coarse clock hands out the same nanosecond twice, and a reused id
		// would replace the earlier mission.
		mission.ID = m.newMissionIDLocked()
	}
	if mission.Priority == "" {
		mission.Priority = "medium"
	}
	if mission.ExecutionType == "" {
		mission.ExecutionType = ExecutionManual
	}
	mission.Status = MissionStatusIdle
	mission.ActiveRunID = ""
	mission.CreatedAt = time.Now()
	mission.Enabled = true

	if err := validateRemoteMission(*mission); err != nil {
		return err
	}
	if isRemoteMission(mission) {
		if err := m.syncRemoteMissionLocked(mission); err != nil {
			if !isTemporaryRemoteSyncError(err) {
				return err
			}
			markRemoteSyncPendingAfterError(mission, err)
		}
	}

	operatorApproval := mission.OperatorCommandApproval
	mission.OperatorCommandApproval = ""
	m.missions[mission.ID] = mission

	// Register trigger if needed
	if !isRemoteMission(mission) && mission.ExecutionType == ExecutionTriggered {
		m.registerTrigger(mission)
	}

	// Register with cron if scheduled
	if !isRemoteMission(mission) && mission.ExecutionType == ExecutionScheduled && mission.Schedule != "" {
		cronID := "mission_" + mission.ID
		if m.cron == nil {
			return fmt.Errorf("cron manager is not configured")
		}
		if _, err := m.cron.ManageScheduleWithSource("add", cronID, mission.Schedule, mission.Prompt, "", "mission"); err != nil {
			return fmt.Errorf("failed to register mission with cron: %w", err)
		}
	}

	mission.OperatorCommandApproval = operatorApproval
	if err := m.save(); err != nil {
		mission.OperatorCommandApproval = ""
		return err
	}
	return nil
}

// ApplySyncedMission installs or updates an egg-local mission received from a master.
func (m *MissionManagerV2) ApplySyncedMission(mission *MissionV2) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	if mission == nil {
		return fmt.Errorf("mission is required")
	}
	if mission.ID == "" {
		return fmt.Errorf("mission id is required")
	}
	// A master never installs or overwrites a flow mission: EasyDrag owns them.
	if mission.ExecutionType == ExecutionFlow {
		return ErrFlowMissionManaged
	}
	if existing, ok := m.missions[mission.ID]; ok && isFlowMission(existing) {
		return ErrFlowMissionManaged
	}
	mission.FlowID, mission.FlowTriggers, mission.FlowPublished = "", nil, false
	if mission.Priority == "" {
		mission.Priority = "medium"
	}
	if mission.ExecutionType == "" {
		mission.ExecutionType = ExecutionManual
	}
	if mission.CreatedAt.IsZero() {
		mission.CreatedAt = time.Now()
	}
	if existing, ok := m.missions[mission.ID]; ok && existing.ExecutionType == ExecutionScheduled && existing.Schedule != "" && m.cron != nil {
		_, _ = m.cron.ManageSchedule("remove", "mission_"+mission.ID, "", "", "")
	}
	if existing, ok := m.missions[mission.ID]; ok {
		m.unregisterWebhookTriggerLocked(existing)
	}
	if existing, ok := m.missions[mission.ID]; ok && missionHasActiveLocalMQTTTrigger(existing) && !missionHasActiveLocalMQTTTrigger(mission) {
		m.unregisterMQTTTriggerLocked(existing)
	}

	mission.RunnerType = MissionRunnerLocal
	mission.Prompt = StripMissionExecutionPlanAdvisory(mission.Prompt)
	mission.RemoteNestID = ""
	mission.RemoteNestName = ""
	mission.RemoteEggID = ""
	mission.RemoteEggName = ""
	mission.RemoteSyncStatus = ""
	mission.RemoteSyncError = ""
	mission.RemoteRevision = ""
	mission.SyncedFromMaster = true
	mission.Status = MissionStatusIdle
	m.missions[mission.ID] = mission

	if mission.Enabled {
		if mission.ExecutionType == ExecutionTriggered {
			m.registerTrigger(mission)
		} else if mission.ExecutionType == ExecutionScheduled && mission.Schedule != "" {
			if m.cron == nil {
				return fmt.Errorf("cron manager is not configured")
			}
			if _, err := m.cron.ManageScheduleWithSource("add", "mission_"+mission.ID, mission.Schedule, mission.Prompt, "", "mission"); err != nil {
				return fmt.Errorf("failed to register synced mission with cron: %w", err)
			}
		}
	}

	return m.save()
}

// Update modifies a mission
func (m *MissionManagerV2) Update(id string, updated *MissionV2) error {
	if err := requireMissionMutationPermission(); err != nil {
		return err
	}

	m.mu.Lock()
	defer m.mu.Unlock()

	mission, ok := m.missions[id]
	if !ok {
		return fmt.Errorf("mission not found")
	}
	if isFlowMission(mission) {
		return m.updateFlowMissionLocked(mission, updated)
	}
	if updated.ExecutionType == ExecutionFlow {
		return ErrFlowMissionManaged
	}
	// Flow fields belong to flow missions only.
	updated.FlowID, updated.FlowTriggers, updated.FlowPublished = "", nil, false
	updated.RunnerType = normalizeMissionRunner(updated.RunnerType)
	updated.Prompt = StripMissionExecutionPlanAdvisory(updated.Prompt)
	if err := validateRemoteMission(*updated); err != nil {
		return err
	}

	// Unregister old triggers
	m.unregisterWebhookTriggerLocked(mission)
	if !isRemoteMission(mission) && mission.ExecutionType == ExecutionScheduled && mission.Schedule != "" && m.cron != nil {
		cronID := "mission_" + id
		m.cron.ManageSchedule("remove", cronID, "", "", "")
	}
	if missionHasActiveLocalMQTTTrigger(mission) && !missionHasActiveLocalMQTTTrigger(updated) {
		m.unregisterMQTTTriggerLocked(mission)
	}
	oldRemoteNeedsCleanup := isRemoteMission(mission) && (!isRemoteMission(updated) || mission.RemoteNestID != updated.RemoteNestID)

	// Preserve metadata
	updated.ID = id
	updated.CreatedAt = mission.CreatedAt
	updated.ActiveRunID = mission.ActiveRunID
	updated.LastRun = mission.LastRun
	updated.LastResult = mission.LastResult
	updated.LastOutput = mission.LastOutput
	updated.RunCount = mission.RunCount
	updated.Status = mission.Status
	updated.PreparationStatus = mission.PreparationStatus
	updated.LastPreparedAt = mission.LastPreparedAt

	if oldRemoteNeedsCleanup && m.remoteClient != nil {
		ctx, cancel := context.WithTimeout(m.ctx, 20*time.Second)
		cleanupErr := m.remoteClient.DeleteMission(ctx, *mission)
		cancel()
		if cleanupErr != nil {
			return cleanupErr
		}
	}

	if isRemoteMission(updated) {
		updated.RemoteRevision = newRemoteRevision()
		if err := m.syncRemoteMissionLocked(updated); err != nil {
			if !isTemporaryRemoteSyncError(err) || oldRemoteNeedsCleanup {
				return err
			}
			markRemoteSyncPendingAfterError(updated, err)
		}
	}

	operatorApproval := updated.OperatorCommandApproval
	updated.OperatorCommandApproval = ""
	m.missions[id] = updated

	// Register new triggers
	if updated.Enabled {
		if isRemoteMission(updated) {
			// Remote eggs register their own schedule/trigger handlers.
		} else if updated.ExecutionType == ExecutionTriggered {
			m.registerTrigger(updated)
		} else if updated.ExecutionType == ExecutionScheduled && updated.Schedule != "" {
			cronID := "mission_" + id
			if m.cron == nil {
				return fmt.Errorf("cron manager is not configured")
			}
			if _, err := m.cron.ManageScheduleWithSource("add", cronID, updated.Schedule, updated.Prompt, "", "mission"); err != nil {
				return fmt.Errorf("failed to register mission with cron: %w", err)
			}
		}
	}

	// Invalidate prepared mission cache when mission content changes
	if m.preparedDB != nil {
		InvalidatePreparedMission(m.preparedDB, id)
	}

	updated.OperatorCommandApproval = operatorApproval
	if err := m.save(); err != nil {
		updated.OperatorCommandApproval = ""
		return err
	}
	return nil
}

// DeleteSyncedMission removes an egg-local mission that was installed by its master.
func (m *MissionManagerV2) DeleteSyncedMission(id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	mission, ok := m.missions[id]
	if !ok {
		return fmt.Errorf("mission not found")
	}
	if !mission.SyncedFromMaster {
		return fmt.Errorf("mission is not synced from master")
	}
	if mission.ExecutionType == ExecutionScheduled && mission.Schedule != "" && m.cron != nil {
		_, _ = m.cron.ManageSchedule("remove", "mission_"+id, "", "", "")
	}
	if missionHasActiveLocalMQTTTrigger(mission) {
		m.unregisterMQTTTriggerLocked(mission)
	}

	m.unregisterWebhookTriggerLocked(mission)
	delete(m.missions, id)
	m.queue.Remove(id)

	if m.preparedDB != nil {
		DeletePreparedMission(m.preparedDB, id)
	}

	return m.save()
}

// ErrMissionLocked refuses to delete a locked mission (Delete, DeleteWithOptions,
// DeleteFlowMission). Match it with errors.Is; the text stays "mission is locked".
var ErrMissionLocked = errors.New("mission is locked")

// Delete removes a mission
func (m *MissionManagerV2) Delete(id string) error {
	return m.DeleteWithOptions(id, DeleteMissionOptions{})
}

// DeleteMissionOptions controls mission delete behavior.
type DeleteMissionOptions struct {
	ForceRemote bool
}

// DeleteWithOptions removes a mission with optional remote cleanup behavior.
func (m *MissionManagerV2) DeleteWithOptions(id string, opts DeleteMissionOptions) error {
	if err := requireMissionMutationPermission(); err != nil {
		return err
	}

	m.mu.Lock()
	defer m.mu.Unlock()

	mission, ok := m.missions[id]
	if !ok {
		return fmt.Errorf("mission not found")
	}
	if mission.Locked {
		return ErrMissionLocked
	}
	isFlow := isFlowMission(mission)
	flowRuns := m.flowActive[id]
	if isFlow {
		m.unregisterFlowTriggersLocked(mission)
		delete(m.flowActive, id)
	}

	// Unregister triggers
	if !isRemoteMission(mission) && mission.ExecutionType == ExecutionScheduled && mission.Schedule != "" && m.cron != nil {
		cronID := "mission_" + id
		m.cron.ManageSchedule("remove", cronID, "", "", "")
	}
	if missionHasActiveLocalMQTTTrigger(mission) {
		m.unregisterMQTTTriggerLocked(mission)
	}
	if isRemoteMission(mission) && m.remoteClient != nil && !opts.ForceRemote {
		ctx, cancel := context.WithTimeout(m.ctx, 20*time.Second)
		if err := m.remoteClient.DeleteMission(ctx, *mission); err != nil {
			cancel()
			return err
		}
		cancel()
	}

	m.unregisterWebhookTriggerLocked(mission)
	delete(m.missions, id)
	m.queue.Remove(id)

	// Clean up prepared mission data
	if m.preparedDB != nil {
		DeletePreparedMission(m.preparedDB, id)
	}

	if err := m.save(); err != nil {
		if isFlow {
			// The missions file still holds the flow mission: keep it in memory too, with its
			// triggers and runs, so a later save does not drop it while its flow lives on.
			m.missions[id] = mission
			if flowRuns > 0 {
				m.flowActive[id] = flowRuns
			}
			if regErr := m.ensureFlowTriggersLocked(mission, true); regErr != nil {
				slog.Warn("[MissionV2] Failed to restore flow triggers after a failed delete", "mission_id", id, "error", regErr)
			}
		}
		return err
	}
	if isFlow {
		m.invalidateFlowAdmissionsLocked(id)
		m.forgetDurableFlowRunsLocked(id)
	}
	// The flow service deletes the flow only once the mission's removal is saved; otherwise
	// the mission would come back after a restart without its flow.
	if hooks := m.flowHooks; isFlow && hooks != nil {
		if !m.runAsync(func() { hooks.FlowMissionDeleted(id) }) {
			slog.Warn("[MissionV2] Mission manager is stopping; the flow of a deleted flow mission stays until it is deleted in EasyDrag", "mission_id", id)
		}
	}
	return nil
}

// Get returns a single mission
func (m *MissionManagerV2) Get(id string) (*MissionV2, bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	mission, ok := m.missions[id]
	if !ok {
		return nil, false
	}
	// Return a deep copy
	cp := *mission
	if mission.TriggerConfig != nil {
		tc := *mission.TriggerConfig
		cp.TriggerConfig = &tc
	}
	if mission.CheatsheetIDs != nil {
		cp.CheatsheetIDs = make([]string, len(mission.CheatsheetIDs))
		copy(cp.CheatsheetIDs, mission.CheatsheetIDs)
	}
	cp.FlowTriggers = copyFlowTriggers(mission.FlowTriggers)
	return &cp, true
}

// NextRun returns the next scheduled execution for an enabled scheduled
// mission. Manual, triggered, disabled and unknown missions report false, as
// does a manager without a cron engine. Flow missions report their earliest
// schedule or Date/Time trigger.
func (m *MissionManagerV2) NextRun(id string) (time.Time, bool) {
	if next, ok, isFlow := m.nextFlowRun(id); isFlow {
		return next, ok
	}
	if m.cron == nil {
		return time.Time{}, false
	}
	m.mu.RLock()
	mission, ok := m.missions[id]
	var (
		enabled   bool
		scheduled bool
	)
	if ok {
		enabled = mission.Enabled
		scheduled = mission.ExecutionType == ExecutionScheduled && strings.TrimSpace(mission.Schedule) != ""
	}
	m.mu.RUnlock()
	if !ok || !enabled || !scheduled {
		return time.Time{}, false
	}
	return m.cron.NextRun("mission_" + id)
}

// ErrMissionNotRunning is CancelCheck's answer for a mission that is not running. Match it
// with errors.Is; the text stays "mission is not running".
var ErrMissionNotRunning = errors.New("mission is not running")

// CancelCheck validates that a mission run may be cancelled: mutation
// permission, existence, local runner and running state. It performs no
// cancellation itself; the server owns the run context.
func (m *MissionManagerV2) CancelCheck(id string) error {
	if err := requireMissionMutationPermission(); err != nil {
		return err
	}
	m.mu.RLock()
	mission, ok := m.missions[id]
	var (
		remote  bool
		running bool
	)
	if ok {
		remote = isRemoteMission(mission)
		running = mission.Status == MissionStatusRunning
	}
	m.mu.RUnlock()
	if !ok {
		return fmt.Errorf("mission not found: %s", id)
	}
	if remote {
		return fmt.Errorf("cancelling remote mission runs is not supported")
	}
	if !running {
		return ErrMissionNotRunning
	}
	return nil
}

// List returns all missions
func (m *MissionManagerV2) List() []*MissionV2 {
	m.mu.RLock()
	defer m.mu.RUnlock()

	missions := make([]*MissionV2, 0, len(m.missions))
	for _, ms := range m.missions {
		cp := *ms
		if ms.TriggerConfig != nil {
			tc := *ms.TriggerConfig
			cp.TriggerConfig = &tc
		}
		if ms.CheatsheetIDs != nil {
			cp.CheatsheetIDs = make([]string, len(ms.CheatsheetIDs))
			copy(cp.CheatsheetIDs, ms.CheatsheetIDs)
		}
		cp.FlowTriggers = copyFlowTriggers(ms.FlowTriggers)
		missions = append(missions, &cp)
	}

	// Sort by created_at desc
	sort.Slice(missions, func(i, j int) bool {
		return missions[i].CreatedAt.After(missions[j].CreatedAt)
	})

	return missions
}

// GetQueue returns the current queue state
func (m *MissionManagerV2) GetQueue() (*MissionQueue, string) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.queue, m.queue.GetRunning()
}

// SetResult updates mission result (called by agent when done)
func (m *MissionManagerV2) SetResult(id, result, output string) {
	m.OnMissionComplete(id, result, output)
}

// truncateString truncates a string to max length
func truncateString(s string, max int) string {
	if len(s) <= max {
		return s
	}
	return s[:max] + "..."
}
