package gamemaker

import (
	"context"
	"errors"
	"log/slog"
	"time"
)

const (
	PhaserVersion = "4.3.0"
	ThreeVersion  = "0.188.0"
)

var (
	ErrStreamLimit       = errors.New("too many studio streams")
	ErrInvalidRequest    = errors.New("invalid game maker request")
	ErrProjectLimit      = errors.New("game maker project limit reached")
	ErrNoRevision        = errors.New("project has no playable revision")
	ErrRevisionIntegrity = errors.New("exported revision integrity check failed")
	ErrDisabled          = errors.New("game maker is disabled")
	ErrReadOnly          = errors.New("game maker is read-only")
	ErrBusy              = errors.New("another game maker job is active")
	ErrNotFound          = errors.New("game maker record not found")
	ErrInvalidPath       = errors.New("invalid game maker path")
	ErrInvalidToken      = errors.New("invalid or expired preview token")
	ErrSkillsUnusable    = errors.New("curated game maker skills are not verified")
	ErrRepairLimit       = errors.New("repair_limit_reached: three repair passes have been exhausted; end this turn")
)

// Options contains the resolved service configuration. Paths are runtime-only
// and are never serialized through the public API.
type Options struct {
	DBPath               string
	WorkspacePath        string
	Enabled              bool
	ReadOnly             bool
	AllowCreate          bool
	AllowEdit            bool
	AllowDelete          bool
	AllowMediaGeneration bool
	MaxProjects          int
	MaxFilesPerProject   int
	MaxFileBytes         int64
	MaxAssetBytes        int64
	MaxProjectBytes      int64
	JobTimeout           time.Duration
	InstalledChromium    func() (string, bool)
	Logger               *slog.Logger
}

// Policy contains the permissions that can be updated at runtime without
// reopening the database or moving the workspace.
type Policy struct {
	Enabled              bool
	ReadOnly             bool
	AllowCreate          bool
	AllowEdit            bool
	AllowDelete          bool
	AllowMediaGeneration bool
}

type Project struct {
	ID                 string    `json:"id"`
	Name               string    `json:"name"`
	Slug               string    `json:"slug"`
	ProjectKey         string    `json:"project_key"`
	Dimension          string    `json:"dimension"`
	Variant            string    `json:"variant,omitempty"`
	Description        string    `json:"description"`
	ProviderID         string    `json:"provider_id,omitempty"`
	Model              string    `json:"model,omitempty"`
	UseImageGeneration bool      `json:"use_image_generation"`
	UseMusicGeneration bool      `json:"use_music_generation"`
	Status             string    `json:"status"`
	CurrentRevision    int64     `json:"current_revision,omitempty"`
	CreatedAt          time.Time `json:"created_at"`
	UpdatedAt          time.Time `json:"updated_at"`
}

type CreateProjectRequest struct {
	Name               string `json:"name"`
	Dimension          string `json:"dimension"`
	Variant            string `json:"variant,omitempty"`
	Description        string `json:"description"`
	ProviderID         string `json:"provider_id"`
	Model              string `json:"model"`
	UseImageGeneration bool   `json:"use_image_generation"`
	UseMusicGeneration bool   `json:"use_music_generation"`
}

type UpdateProjectRequest struct {
	Name string `json:"name"`
}

type Job struct {
	// ResumeFrom is server-owned and never accepted as an arbitrary client path.
	ResumeFrom            string `json:"-"`
	ValidateRestoredDraft bool   `json:"-"`
	ID                    string `json:"id"`
	ProjectID             string `json:"project_id"`
	Kind                  string `json:"kind"`
	Prompt                string `json:"prompt"`
	Status                string `json:"status"`
	Phase                 string `json:"phase"`
	ProviderID            string `json:"provider_id,omitempty"`
	Model                 string `json:"model,omitempty"`
	Error                 string `json:"error,omitempty"`
	ErrorCode             string `json:"error_code,omitempty"`
	ChecksPassed          *int   `json:"checks_passed,omitempty"`
	ChecksFailed          *int   `json:"checks_failed,omitempty"`
	RepairPasses          *int   `json:"repair_passes,omitempty"`
	GameplayStatus        string `json:"gameplay_status,omitempty"`
	// Legacy plan and model decisions are retained for historical readers only.
	SmallModel     bool             `json:"small_model,omitempty"`
	PlanAccepted   bool             `json:"plan_accepted"`
	BuildingMode   string           `json:"building_mode,omitempty"`
	OpenChecks     []OpenCheck      `json:"open_checks,omitempty"`
	Usage          *PromptUsageCard `json:"usage,omitempty"`
	BaseRevision   int64            `json:"base_revision,omitempty"`
	ResultRevision int64            `json:"result_revision,omitempty"`
	CreatedAt      time.Time        `json:"created_at"`
	StartedAt      *time.Time       `json:"started_at,omitempty"`
	FinishedAt     *time.Time       `json:"finished_at,omitempty"`
}

// OpenCheck is one bounded, still-open browser check of a finished job. It is a
// copy of a CheckResult plus the model-facing next step, never source text.
type OpenCheck struct {
	ID         string         `json:"id"`
	Status     string         `json:"status"`
	Expected   string         `json:"expected,omitempty"`
	Observed   string         `json:"observed,omitempty"`
	Steps      []GameTestStep `json:"steps,omitempty"`
	Repairable bool           `json:"repairable,omitempty"`
	NextAction string         `json:"next_action,omitempty"`
}

type StartJobRequest struct {
	FormaModels           []FormaSelection `json:"forma_models,omitempty"`
	AssetSelections       []AssetSelection `json:"asset_selections,omitempty"`
	Resume                bool             `json:"resume,omitempty"`
	ValidateRestoredDraft bool             `json:"validate_restored_draft,omitempty"`
	Presentation          *Presentation    `json:"presentation,omitempty"`
	AssetPackIDs          []string         `json:"asset_pack_ids,omitempty"`
	ModelAssetIDs         []string         `json:"model_asset_ids,omitempty"`
	PreviewDiagnostics    []Diagnostic     `json:"preview_diagnostics,omitempty"`
	AdoptWorkspace        bool             `json:"adopt_workspace,omitempty"`
	Prompt                string           `json:"prompt"`
	ProviderID            string           `json:"provider_id"`
	Model                 string           `json:"model"`
	// MaxRepairPasses overrides the shared validation repair budget for this job
	// (0 keeps the default, values are clamped to 1–6).
	MaxRepairPasses int `json:"max_repair_passes,omitempty"`
	// AllowSmallModel starts a job on a model below the Studio context floor.
	AllowSmallModel bool `json:"allow_small_model,omitempty"`
	// SmallModel selects the compact small-model profile and (for a new game on a
	// plan-bound starter) the adapt building mode. It is an explicit client opt-in;
	// the server also sets it automatically when the resolved route is below the
	// small-model threshold. An explicit false never disables that detection.
	SmallModel      bool  `json:"small_model,omitempty"`
	ImageGeneration *bool `json:"image_generation,omitempty"`
	MusicGeneration *bool `json:"music_generation,omitempty"`
}

type AssetSelection struct {
	PackID  string `json:"pack_id"`
	AssetID string `json:"asset_id"`
}

type Event struct {
	ID        int64          `json:"id"`
	ProjectID string         `json:"project_id"`
	JobID     string         `json:"job_id,omitempty"`
	Type      string         `json:"type"`
	Payload   map[string]any `json:"payload"`
	CreatedAt time.Time      `json:"created_at"`
}

type Message struct {
	ID        int64     `json:"id"`
	ProjectID string    `json:"project_id"`
	JobID     string    `json:"job_id,omitempty"`
	Role      string    `json:"role"`
	Content   string    `json:"content"`
	CreatedAt time.Time `json:"created_at"`
	// Continuation marks the internal resume prompt so the UI can render it as a system line.
	Continuation bool `json:"continuation,omitempty"`
}

type Revision struct {
	// SummaryKind is "continuation" or "adopt" when Summary is an internal English marker.
	SummaryKind  string    `json:"summary_kind,omitempty"`
	ID           int64     `json:"id"`
	ProjectID    string    `json:"project_id"`
	Number       int64     `json:"number"`
	Parent       int64     `json:"parent,omitempty"`
	Source       string    `json:"source"`
	Summary      string    `json:"summary"`
	FileCount    int       `json:"file_count"`
	TotalBytes   int64     `json:"total_bytes"`
	CreatedAt    time.Time `json:"created_at"`
	ChangedPaths []string  `json:"changed_paths,omitempty"`
	ChangedCount int       `json:"changed_count,omitempty"`
	Truncated    bool      `json:"truncated,omitempty"`
}

type Diagnostic struct {
	Level        string `json:"level"`
	Message      string `json:"message"`
	File         string `json:"file,omitempty"`
	Line         int    `json:"line,omitempty"`
	Column       int    `json:"column,omitempty"`
	SourceSHA256 string `json:"source_sha256,omitempty"`
	Excerpt      string `json:"excerpt,omitempty"`
}

type BuildResult struct {
	BuildID             string          `json:"build_id,omitempty"`
	Captures            []VisualCapture `json:"-"`
	Visual              VisualReview    `json:"visual,omitempty"`
	check               *previewCheck
	sourceMap           *buildSourceMap
	fingerprint         string
	validationScope     string
	scenarioFingerprint string
	OK                  bool          `json:"ok"`
	Diagnostics         []Diagnostic  `json:"diagnostics"`
	RuntimeStatus       string        `json:"runtime_status,omitempty"`
	GameplayStatus      string        `json:"gameplay_status,omitempty"`
	VisualStatus        string        `json:"visual_status,omitempty"`
	RulesStatus         string        `json:"rules_status,omitempty"`
	TargetedChecks      bool          `json:"targeted_checks,omitempty"`
	Repairable          bool          `json:"repairable,omitempty"`
	Checks              []CheckResult `json:"checks,omitempty"`
	Images              []string      `json:"-"`
}

type JobRun struct {
	Captures        []VisualCapture
	Presentation    *Presentation
	Result          *BuildResult
	Stage           string
	Plan            *GamePlan
	Checks          []CheckResult
	Images          []string
	AssetPacks      []ImportedAssetPack
	ModelAssetIDs   []string
	AssetSelections []AssetSelection
	Job             Job
	Project         Project
	Diagnostics     []Diagnostic
	WorkspaceDrift  *WorkspaceDrift
}

// Runner is implemented by the server layer to execute the AuraGo agent with
// a tightly scoped tool and skill surface.
type Runner interface {
	RunGameMakerJob(ctx context.Context, run JobRun) error
}

type SkillInfo struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	Status      string `json:"status"`
	ActivePhase string `json:"active_phase,omitempty"`
	Source      string `json:"source"`
	Commit      string `json:"commit"`
	License     string `json:"license"`
}

type Capabilities struct {
	FormaModels          bool           `json:"forma_models"`
	Enabled              bool           `json:"enabled"`
	ReadOnly             bool           `json:"readonly"`
	AllowCreate          bool           `json:"allow_create"`
	AllowEdit            bool           `json:"allow_edit"`
	AllowDelete          bool           `json:"allow_delete"`
	AllowMediaGeneration bool           `json:"allow_media_generation"`
	ImageGeneration      bool           `json:"image_generation"`
	MusicGeneration      bool           `json:"music_generation"`
	CodeStudio           bool           `json:"code_studio"`
	PhaserVersion        string         `json:"phaser_version"`
	ThreeVersion         string         `json:"three_version"`
	VoxelVersion         int            `json:"voxel_version"`
	SkillsReady          bool           `json:"skills_ready"`
	Skills               []SkillInfo    `json:"skills"`
	Providers            []Provider     `json:"providers"`
	DefaultProviderID    string         `json:"default_provider_id,omitempty"`
	DefaultModel         string         `json:"default_model,omitempty"`
	ActiveJob            *ActiveJobInfo `json:"active_job,omitempty"`
}

// ActiveJobInfo exposes the single globally running Game Maker job so the
// studio UI can mark the owning project and block edits elsewhere.
type ActiveJobInfo struct {
	JobID     string     `json:"job_id"`
	ProjectID string     `json:"project_id"`
	Status    string     `json:"status"`
	Phase     string     `json:"phase"`
	StartedAt *time.Time `json:"started_at,omitempty"`
}

type Provider struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Type  string `json:"type"`
	Model string `json:"model"`
	Usage string `json:"usage"`
}

type PreviewGrant struct {
	PlayToken    string         `json:"play_token,omitempty"`
	Revision     int64          `json:"revision,omitempty"`
	Scenarios    []GameScenario `json:"scenarios,omitempty"`
	ValidationID string         `json:"validation_id,omitempty"`
	Token        string         `json:"token"`
	URL          string         `json:"url"`
	ExpiresAt    time.Time      `json:"expires_at"`
}
