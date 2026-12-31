package gamemaker

import (
	"aurago/internal/fileutil"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"
)

var slugPartPattern = regexp.MustCompile(`[^a-z0-9]+`)

type previewToken struct {
	Purpose      string
	Revision     int64
	ValidationID string
	ProjectID    string
	JobID        string
	ExpiresAt    time.Time
}

// Service owns Game Maker Studio persistence and job publication.
type Service struct {
	db         *sql.DB
	opts       Options
	stagingDir string
	blobDir    string

	mu                 sync.RWMutex
	buildMu            sync.Mutex
	visualMu           sync.Mutex
	fileMu             sync.Mutex
	swapMu             sync.Mutex // leaf lock around project folder swaps (backup.go)
	guardLog           sync.Once
	runner             Runner
	forma              FormaHooks
	policyMu           sync.RWMutex
	policy             Policy
	activeJobID        string
	jobCancels         map[string]context.CancelFunc
	subscribers        map[string]map[chan Event]struct{}
	tokens             map[string]previewToken
	previewJobs        map[string]string
	previewCheck       *previewCheck
	skills             []SkillInfo
	skillsReady        bool
	jobSummaries       map[string]string
	validationFailures map[string]int
	lastFailedBuild    map[string]string
	lastValidation     map[string]*BuildResult
	finishedBuilds     map[string]BuildResult
	previewMu          sync.Mutex
	agentPreviews      map[string]*agentPreview
	jobContexts        map[string]context.Context
}

var (
	defaultServiceMu sync.RWMutex
	defaultService   *Service
)

func SetDefaultService(service *Service) {
	defaultServiceMu.Lock()
	defer defaultServiceMu.Unlock()
	defaultService = service
}

func DefaultService() *Service {
	defaultServiceMu.RLock()
	defer defaultServiceMu.RUnlock()
	return defaultService
}

func NewService(opts Options) (*Service, error) {
	if strings.TrimSpace(opts.DBPath) == "" || strings.TrimSpace(opts.WorkspacePath) == "" {
		return nil, fmt.Errorf("game maker database and workspace paths are required")
	}
	if opts.MaxProjects <= 0 {
		opts.MaxProjects = 25
	}
	if opts.MaxFilesPerProject <= 0 {
		opts.MaxFilesPerProject = 250
	}
	if opts.MaxFileBytes <= 0 {
		opts.MaxFileBytes = 2 * 1024 * 1024
	}
	if opts.MaxAssetBytes <= 0 {
		opts.MaxAssetBytes = 32 * 1024 * 1024
	}
	if opts.MaxProjectBytes <= 0 {
		opts.MaxProjectBytes = 100 * 1024 * 1024
	}
	if opts.JobTimeout <= 0 {
		opts.JobTimeout = 30 * time.Minute
	}
	staging, blobs, err := ensureStorageDirs(opts)
	if err != nil {
		return nil, err
	}
	db, err := openDatabase(opts.DBPath)
	if err != nil {
		return nil, err
	}
	service := &Service{
		db:                 db,
		opts:               opts,
		policy:             policyFromOptions(opts),
		stagingDir:         staging,
		blobDir:            blobs,
		jobCancels:         map[string]context.CancelFunc{},
		subscribers:        map[string]map[chan Event]struct{}{},
		tokens:             map[string]previewToken{},
		previewJobs:        map[string]string{},
		jobSummaries:       map[string]string{},
		validationFailures: map[string]int{},
		lastFailedBuild:    map[string]string{},
		lastValidation:     map[string]*BuildResult{},
		finishedBuilds:     map[string]BuildResult{},
		agentPreviews:      map[string]*agentPreview{},
		jobContexts:        map[string]context.Context{},
	}
	if err := service.recoverFilesystemReceipts(context.Background()); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("recover game maker filesystem: %w", err)
	}
	return service, nil
}

func (s *Service) Close() error {
	if s == nil || s.db == nil {
		return nil
	}
	s.mu.Lock()
	for _, cancel := range s.jobCancels {
		cancel()
	}
	s.jobCancels = map[string]context.CancelFunc{}
	s.mu.Unlock()
	s.previewMu.Lock()
	for id, p := range s.agentPreviews {
		s.disposeAgentPreview(p)
		delete(s.agentPreviews, id)
	}
	s.previewMu.Unlock()
	return s.db.Close()
}

func (s *Service) SetRunner(runner Runner) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.runner = runner
}

// UpdatePolicy applies permission changes from a configuration hot reload.
// Filesystem paths and resource limits remain startup-only settings.
func (s *Service) UpdatePolicy(policy Policy) {
	s.policyMu.Lock()
	defer s.policyMu.Unlock()
	s.policy = policy
	if !policy.Enabled || policy.ReadOnly || !policy.AllowEdit {
		s.mu.Lock()
		defer s.mu.Unlock()
		for _, cancel := range s.jobCancels {
			cancel()
		}
	}
}

func policyFromOptions(opts Options) Policy {
	return Policy{
		Enabled:              opts.Enabled,
		ReadOnly:             opts.ReadOnly,
		AllowCreate:          opts.AllowCreate,
		AllowEdit:            opts.AllowEdit,
		AllowDelete:          opts.AllowDelete,
		AllowMediaGeneration: opts.AllowMediaGeneration,
	}
}

func (s *Service) reserveWriter(id string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.activeJobID != "" {
		return false
	}
	s.activeJobID = id
	return true
}

func (s *Service) releaseWriter(id string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.activeJobID == id {
		s.activeJobID = ""
	}
}

func (s *Service) SetSkillStatus(skills []SkillInfo, ready bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.skills = append([]SkillInfo(nil), skills...)
	s.skillsReady = ready
}

func (s *Service) SkillStatus() ([]SkillInfo, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return append([]SkillInfo(nil), s.skills...), s.skillsReady
}

// ActiveJobInfo returns the currently running job, if any. Internal writer
// reservations that are not jobs (e.g. deletes) resolve to nil.
func (s *Service) ActiveJobInfo(ctx context.Context) *ActiveJobInfo {
	s.mu.RLock()
	id := s.activeJobID
	s.mu.RUnlock()
	if id == "" {
		return nil
	}
	job, err := s.GetJob(ctx, id)
	if err != nil {
		return nil
	}
	return &ActiveJobInfo{JobID: job.ID, ProjectID: job.ProjectID, Status: job.Status, Phase: job.Phase, StartedAt: job.StartedAt}
}

func (s *Service) ListProjects(ctx context.Context) ([]Project, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id,name,slug,project_key,dimension,description,
		provider_id,model,use_image,use_music,status,current_revision,created_at,updated_at,variant
		FROM gm_projects ORDER BY updated_at DESC`)
	if err != nil {
		return nil, fmt.Errorf("list game maker projects: %w", err)
	}
	defer rows.Close()
	var out []Project
	for rows.Next() {
		project, err := scanProject(rows)
		if err != nil {
			return nil, fmt.Errorf("scan game maker project: %w", err)
		}
		out = append(out, project)
	}
	return out, rows.Err()
}

func (s *Service) GetProject(ctx context.Context, id string) (Project, error) {
	project, err := scanProject(s.db.QueryRowContext(ctx, `SELECT id,name,slug,project_key,dimension,description,
		provider_id,model,use_image,use_music,status,current_revision,created_at,updated_at,variant
		FROM gm_projects WHERE id=?`, strings.TrimSpace(id)))
	if errors.Is(err, sql.ErrNoRows) {
		return Project{}, ErrNotFound
	}
	if err != nil {
		return Project{}, fmt.Errorf("get game maker project: %w", err)
	}
	return project, nil
}

func (s *Service) CreateProject(ctx context.Context, req CreateProjectRequest) (Project, error) {
	s.policyMu.RLock()
	defer s.policyMu.RUnlock()
	policy := s.policy
	if !policy.Enabled {
		return Project{}, ErrDisabled
	}
	if policy.ReadOnly || !policy.AllowCreate {
		return Project{}, ErrReadOnly
	}
	req.Name = strings.TrimSpace(req.Name)
	req.Description = strings.TrimSpace(req.Description)
	req.Dimension = strings.ToLower(strings.TrimSpace(req.Dimension))
	req.Variant = strings.ToLower(strings.TrimSpace(req.Variant))
	if req.Variant != "" && (req.Variant != "voxel" || req.Dimension != "3d") {
		return Project{}, fmt.Errorf("%w: variant must be empty or voxel with dimension 3d", ErrInvalidRequest)
	}
	if req.Name == "" || req.Description == "" {
		return Project{}, fmt.Errorf("%w: project name and description are required", ErrInvalidRequest)
	}
	if req.Dimension != "2d" && req.Dimension != "3d" {
		return Project{}, fmt.Errorf("%w: dimension must be 2d or 3d", ErrInvalidRequest)
	}
	var count int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM gm_projects`).Scan(&count); err != nil {
		return Project{}, fmt.Errorf("count game maker projects: %w", err)
	}
	if count >= s.opts.MaxProjects {
		return Project{}, ErrProjectLimit
	}
	slug, err := s.availableSlug(ctx, req.Name)
	if err != nil {
		return Project{}, err
	}
	now := time.Now().UTC()
	project := Project{
		ID:                 randomID("project"),
		Name:               req.Name,
		Slug:               slug,
		ProjectKey:         projectKey(slug),
		Dimension:          req.Dimension,
		Variant:            req.Variant,
		Description:        req.Description,
		ProviderID:         strings.TrimSpace(req.ProviderID),
		Model:              strings.TrimSpace(req.Model),
		UseImageGeneration: req.UseImageGeneration && policy.AllowMediaGeneration,
		UseMusicGeneration: req.UseMusicGeneration && policy.AllowMediaGeneration,
		Status:             "draft",
		CreatedAt:          now,
		UpdatedAt:          now,
	}
	_, err = s.db.ExecContext(ctx, `INSERT INTO gm_projects
		(id,name,slug,project_key,dimension,description,provider_id,model,use_image,use_music,status,current_revision,created_at,updated_at,variant)
		VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
		project.ID, project.Name, project.Slug, project.ProjectKey, project.Dimension, project.Description,
		project.ProviderID, project.Model, boolInt(project.UseImageGeneration), boolInt(project.UseMusicGeneration),
		project.Status, 0, now, now, project.Variant)
	if err != nil {
		return Project{}, fmt.Errorf("create game maker project: %w", err)
	}
	_, _ = s.emit(ctx, project.ID, "", "project_created", map[string]any{"project": project})
	return project, nil
}

func (s *Service) UpdateProject(ctx context.Context, id string, req UpdateProjectRequest) (Project, error) {
	s.policyMu.RLock()
	defer s.policyMu.RUnlock()
	policy := s.policy
	if !policy.Enabled {
		return Project{}, ErrDisabled
	}
	if policy.ReadOnly || !policy.AllowEdit {
		return Project{}, ErrReadOnly
	}
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return Project{}, fmt.Errorf("%w: project name is required", ErrInvalidRequest)
	}
	res, err := s.db.ExecContext(ctx, `UPDATE gm_projects SET name=?,updated_at=? WHERE id=?`, name, time.Now().UTC(), id)
	if err != nil {
		return Project{}, fmt.Errorf("rename game maker project: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return Project{}, ErrNotFound
	}
	project, err := s.GetProject(ctx, id)
	if err == nil {
		_, _ = s.emit(ctx, id, "", "project_updated", map[string]any{"name": name})
	}
	return project, err
}

func (s *Service) DeleteProject(ctx context.Context, id string) error {
	s.policyMu.RLock()
	defer s.policyMu.RUnlock()
	policy := s.policy
	if !policy.Enabled {
		return ErrDisabled
	}
	if policy.ReadOnly || !policy.AllowDelete {
		return ErrReadOnly
	}
	writerID := randomID("delete")
	if !s.reserveWriter(writerID) {
		return ErrBusy
	}
	defer s.releaseWriter(writerID)
	project, err := s.GetProject(ctx, id)
	if err != nil {
		return err
	}
	workingCopies, err := s.projectWorkingCopyIDs(ctx, id)
	if err != nil {
		return err
	}
	projectDir := filepath.Join(s.opts.WorkspacePath, filepath.FromSlash(project.ProjectKey))
	if err := rejectSymlinkComponents(s.opts.WorkspacePath, projectDir); err != nil {
		return err
	}
	receipt := filesystemReceipt{Version: 1, ID: writerID, Kind: "delete", ProjectID: project.ID, ProjectKey: project.ProjectKey, PreviousRevision: project.CurrentRevision}
	_, backupDir, _, err := s.receiptPaths(receipt)
	if err != nil {
		return err
	}
	if _, err := os.Lstat(backupDir); !os.IsNotExist(err) {
		return fmt.Errorf("deletion backup already exists or is unavailable")
	}
	hadProjectDir := false
	if _, err := os.Stat(projectDir); err == nil {
		hadProjectDir = true
	} else if !os.IsNotExist(err) {
		return fmt.Errorf("inspect game maker project files: %w", err)
	}
	receipt.HadTarget = hadProjectDir
	unlockSwap := sync.OnceFunc(s.LockProjectFiles())
	defer unlockSwap()
	receiptPath, err := s.writeFilesystemReceipt(receipt)
	if err != nil {
		return err
	}
	if hadProjectDir {
		if err := fileutil.Rename(projectDir, backupDir); err != nil {
			_ = os.Remove(receiptPath)
			return fmt.Errorf("stage game maker project deletion: %w", err)
		}
	}
	if _, err := s.db.ExecContext(ctx, `DELETE FROM gm_projects WHERE id=?`, id); err != nil {
		if hadProjectDir {
			if restoreErr := fileutil.Rename(backupDir, projectDir); restoreErr != nil {
				return fmt.Errorf("delete game maker project: %w (restore project files: %v)", err, restoreErr)
			}
		}
		_ = os.Remove(receiptPath)
		return fmt.Errorf("delete game maker project: %w", err)
	}
	if err := s.recoverFilesystemReceipt(context.Background(), receiptPath, receipt); err != nil && s.opts.Logger != nil {
		s.opts.Logger.Warn("Game Maker deletion cleanup retained for restart", "error", err)
	}
	unlockSwap()
	for _, jobID := range workingCopies {
		s.removeWorkingCopy(jobID)
	}
	if err := s.pruneOrphanBlobs(context.Background()); err != nil && s.opts.Logger != nil {
		s.opts.Logger.Warn("Failed to prune orphaned Game Maker blobs", "error", err)
	}
	return nil
}

func (s *Service) StartJob(ctx context.Context, projectID string, req StartJobRequest) (Job, error) {
	s.policyMu.RLock()
	defer s.policyMu.RUnlock()
	policy := s.policy
	if !policy.Enabled {
		return Job{}, ErrDisabled
	}
	if policy.ReadOnly || !policy.AllowEdit {
		return Job{}, ErrReadOnly
	}
	assetPackIDs, err := validateAssetPackIDs(req.AssetPackIDs)
	if err != nil {
		return Job{}, fmt.Errorf("%w: %w", ErrInvalidRequest, err)
	}
	project, err := s.GetProject(ctx, projectID)
	if err != nil {
		return Job{}, err
	}
	formaModels, err := validateFormaSelections(project.Dimension, req.FormaModels)
	if err != nil {
		return Job{}, fmt.Errorf("%w: %w", ErrInvalidRequest, err)
	}
	if req.AdoptWorkspace {
		if err := rejectAdoptRequest(req, project); err != nil {
			return Job{}, fmt.Errorf("%w: %w", ErrInvalidRequest, err)
		}
		drift, driftErr := s.WorkspaceDrift(ctx, project)
		if driftErr != nil {
			return Job{}, driftErr
		}
		if drift.Empty() {
			return Job{}, fmt.Errorf("%w: workspace matches the published revision", ErrInvalidRequest)
		}
	}
	modelAssetIDs := append([]string(nil), req.ModelAssetIDs...)
	assetSelections, err := s.validateAssetSelections(project.Dimension, req.AssetSelections)
	if err != nil {
		return Job{}, fmt.Errorf("%w: %w", ErrInvalidRequest, err)
	}
	if _, _, err := resolvePresentation(req.Presentation); err != nil {
		return Job{}, fmt.Errorf("%w: %w", ErrInvalidRequest, err)
	}
	if req.Presentation != nil {
		selection := *req.Presentation
		selection.Effects = slices.Clone(selection.Effects)
		selection.Sounds = slices.Clone(selection.Sounds)
		req.Presentation = &selection
	}
	if len(modelAssetIDs) > 0 {
		if project.Dimension != "3d" {
			return Job{}, fmt.Errorf("%w: 3D models require a 3D project", ErrInvalidRequest)
		}
		if _, _, err := validateModelSelection(modelAssetIDs); err != nil {
			return Job{}, fmt.Errorf("%w: %w", ErrInvalidRequest, err)
		}
	}
	imageGeneration := project.UseImageGeneration
	musicGeneration := project.UseMusicGeneration
	if req.ImageGeneration != nil {
		imageGeneration = *req.ImageGeneration && policy.AllowMediaGeneration
	}
	if req.MusicGeneration != nil {
		musicGeneration = *req.MusicGeneration && policy.AllowMediaGeneration
	}
	prompt := strings.TrimSpace(req.Prompt)
	var resumeFrom string
	kind := "create"
	if req.AdoptWorkspace {
		kind = "adopt"
		prompt = ""
	} else {
		if req.Resume || isContinuationPrompt(prompt) {
			resumeFrom, err = s.resumableJob(ctx, project)
			if err != nil {
				return Job{}, fmt.Errorf("restore game maker working copy: %w", err)
			}
			if prompt == "" {
				prompt = ContinuationPrompt
			}
		}
		if project.CurrentRevision > 0 {
			kind = "edit"
			if prompt == "" {
				return Job{}, fmt.Errorf("%w: change request is required", ErrInvalidRequest)
			}
		} else if prompt == "" {
			prompt = project.Description
		}
	}
	providerID := firstNonEmpty(req.ProviderID, project.ProviderID)
	model := firstNonEmpty(req.Model, project.Model)
	now := time.Now().UTC()
	job := Job{
		ResumeFrom:            resumeFrom,
		ValidateRestoredDraft: req.Resume && req.ValidateRestoredDraft && resumeFrom != "",
		ID:                    randomID("job"),
		ProjectID:             project.ID,
		Kind:                  kind,
		Prompt:                prompt,
		Status:                "queued",
		Phase:                 "queued",
		ProviderID:            providerID,
		Model:                 model,
		BaseRevision:          project.CurrentRevision,
		// The server resolves small-model detection before starting; the request
		// value is already the recorded decision.
		SmallModel:   false,
		BuildingMode: "",
		CreatedAt:    now,
	}

	s.mu.Lock()
	if s.activeJobID != "" {
		s.mu.Unlock()
		return Job{}, ErrBusy
	}
	jobCtx, cancel := s.jobContext(job, project)
	s.activeJobID = job.ID
	s.jobCancels[job.ID] = cancel
	s.jobContexts[job.ID] = jobCtx
	s.mu.Unlock()

	project.ProviderID = providerID
	project.Model = model
	project.UseImageGeneration = imageGeneration
	project.UseMusicGeneration = musicGeneration
	if _, err := s.db.ExecContext(ctx, `UPDATE gm_projects
		SET provider_id=?,model=?,use_image=?,use_music=?,updated_at=? WHERE id=?`,
		providerID, model, boolInt(imageGeneration), boolInt(musicGeneration), time.Now().UTC(), project.ID); err != nil {
		s.releaseJob(job.ID)
		return Job{}, fmt.Errorf("update game maker job preferences: %w", err)
	}
	selectionJSON := encodeRequestedSelection(assetPackIDs, modelAssetIDs, assetSelections, req.Presentation)
	if selectionJSON == "" && resumeFrom != "" {
		selectionJSON = s.storedSelection(ctx, resumeFrom)
	}
	_, err = s.db.ExecContext(ctx, `INSERT INTO gm_jobs
		(id,project_id,kind,prompt,status,phase,provider_id,model,base_revision,created_at,small_model,building_mode,requested_selection)
		VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`, job.ID, job.ProjectID, job.Kind, job.Prompt, job.Status, job.Phase,
		job.ProviderID, job.Model, job.BaseRevision, job.CreatedAt, boolInt(job.SmallModel), job.BuildingMode, selectionJSON)
	if err != nil {
		s.releaseJob(job.ID)
		return Job{}, fmt.Errorf("create game maker job: %w", err)
	}
	if kind != "adopt" {
		_, _ = s.appendMessage(ctx, project.ID, job.ID, "user", prompt)
	}
	_, _ = s.emit(ctx, project.ID, job.ID, "job_status", map[string]any{"status": "queued", "job": job})
	go s.executeJob(jobCtx, job, project, boundedPreviewDiagnostics(req.PreviewDiagnostics), assetPackIDs, modelAssetIDs, req.Presentation, assetSelections, formaModels)
	return job, nil
}

func (s *Service) executeJob(ctx context.Context, job Job, project Project, diagnostics []Diagnostic, assetPackIDs, modelAssetIDs []string, selection *Presentation, assetSelections []AssetSelection, formaModels []FormaSelection) {
	defer func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		delete(s.jobSummaries, job.ID)
		delete(s.finishedBuilds, job.ID)
		delete(s.validationFailures, job.ID)
		delete(s.lastFailedBuild, job.ID)
		delete(s.lastValidation, job.ID)
	}()
	defer s.releaseJob(job.ID)
	defer s.closeAgentPreview(job.ID)
	stage := filepath.Join(s.stagingDir, job.ID)
	_ = os.RemoveAll(stage)
	if err := os.MkdirAll(stage, 0o750); err != nil {
		s.terminateJob(job, ctx, err)
		return
	}

	if job.ResumeFrom != "" {
		source := filepath.Join(s.stagingDir, job.ResumeFrom)
		if err := copyTree(source, stage, s.opts.MaxFilesPerProject, s.opts.MaxProjectBytes); err != nil {
			_ = os.RemoveAll(stage)
			s.terminateJob(job, ctx, fmt.Errorf("restore game maker working copy: %w", err))
			return
		}
	} else if job.BaseRevision > 0 {
		if err := s.copyPublishedProject(project, stage); err != nil {
			_ = os.RemoveAll(stage)
			s.terminateJob(job, ctx, err)
			return
		}
	} else if err := WriteScaffold(stage, project); err != nil {
		_ = os.RemoveAll(stage)
		s.terminateJob(job, ctx, err)
		return
	}
	if job.Kind == "adopt" {
		s.runAdoptJob(ctx, job, project, stage)
		return
	}
	if err := s.updateJobPhase(ctx, &job, "building"); err != nil {
		s.terminateJob(job, ctx, err)
		return
	}
	assetPackIDs, modelAssetIDs, selection, assetSelections = s.replayPendingSelection(ctx, job, assetPackIDs, modelAssetIDs, selection, assetSelections)
	for _, id := range assetPackIDs {
		if _, err := s.importAssetPack(ctx, job.ID, id); err != nil {
			s.terminateJob(job, ctx, err)
			return
		}
	}
	importedPacks, err := s.importedJobPacks(ctx, job.ID)
	if err != nil {
		s.terminateJob(job, ctx, err)
		return
	}
	formaPacks, err := s.prepareFormaPacks(ctx, job, project, formaModels)
	if err != nil {
		s.terminateJob(job, ctx, err)
		return
	}
	importedPacks = append(importedPacks, formaPacks...)
	s.mu.RLock()
	runner := s.runner
	s.mu.RUnlock()
	if runner == nil {
		s.terminateJob(job, ctx, fmt.Errorf("game maker agent runner is unavailable"))
		return
	}
	var drift *WorkspaceDrift
	if project.CurrentRevision > 0 {
		current, err := s.WorkspaceDrift(ctx, project)
		if err != nil {
			s.terminateJob(job, ctx, err)
			return
		}
		drift = &current
	}
	err = runner.RunGameMakerJob(ctx, JobRun{WorkspaceDrift: drift, AssetPacks: importedPacks, Stage: "building", Job: job, Project: project, Diagnostics: diagnostics, ModelAssetIDs: modelAssetIDs, AssetSelections: assetSelections, Presentation: selection})
	if err != nil || ctx.Err() != nil {
		if err == nil {
			err = ctx.Err()
		}
		s.terminateJob(job, ctx, err)
		return
	}
	s.mu.RLock()
	result, finished := s.finishedBuilds[job.ID]
	s.mu.RUnlock()
	if !finished {
		s.terminateJob(job, ctx, &JobError{Code: "unfinished", Err: fmt.Errorf("agent stopped without finish; draft retained")})
		return
	}
	revision, err := s.publishValidated(ctx, stage, project, job, result)
	if err != nil {
		s.terminateJob(job, ctx, err)
		return
	}
	s.finishReady(job, project, revision)
}

func (s *Service) CancelJob(ctx context.Context, id string) error {
	s.mu.RLock()
	cancel := s.jobCancels[id]
	s.mu.RUnlock()
	if cancel == nil {
		return ErrNotFound
	}
	cancel()
	return nil
}

func (s *Service) GetJob(ctx context.Context, id string) (Job, error) {
	job, err := scanJob(s.db.QueryRowContext(ctx, `SELECT `+jobSelectColumns+` FROM gm_jobs WHERE id=?`, id))
	if errors.Is(err, sql.ErrNoRows) {
		return Job{}, ErrNotFound
	}
	if err != nil {
		return Job{}, fmt.Errorf("get game maker job: %w", err)
	}
	return job, nil
}

func (s *Service) updateJobPhase(ctx context.Context, job *Job, phase string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	now := time.Now().UTC()
	previous := job.Phase
	job.Status = phase
	job.Phase = phase
	if job.StartedAt == nil {
		job.StartedAt = &now
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE gm_jobs SET status=?,phase=?,started_at=COALESCE(started_at,?) WHERE id=?`,
		phase, phase, now, job.ID); err != nil {
		return fmt.Errorf("update game maker job phase: %w", err)
	}
	// Persisted phase events carry an absolute timestamp and the previous phase,
	// so an offline report can reconstruct phase durations without new state.
	_, _ = s.emit(ctx, job.ProjectID, job.ID, "phase", map[string]any{
		"phase": phase, "from_phase": previous, "at": now.Format(time.RFC3339Nano),
	})
	return nil
}

func (s *Service) failJob(job Job, failure error) {
	now := time.Now().UTC()
	message := s.RedactHostPaths(strings.TrimSpace(failure.Error()))
	job.Status = "failed"
	job.Phase = "failed"
	job.Error = message
	job.ErrorCode = jobErrorCode(failure)
	job.FinishedAt = &now
	s.finishWorkingCopy(job)
	s.mu.Lock()
	_, _ = s.db.Exec(`UPDATE gm_jobs SET status='failed',phase='failed',error=?,error_code=?,finished_at=?,gameplay_status=?,checks_passed=?,checks_failed=?,repair_passes=?,open_checks=? WHERE id=?`,
		message, job.ErrorCode, now, job.GameplayStatus, nullableInt(job.ChecksPassed), nullableInt(job.ChecksFailed), nullableInt(job.RepairPasses), encodeOpenChecks(job.OpenChecks), job.ID)
	_, _ = s.db.Exec(`UPDATE gm_projects SET status='failed',updated_at=? WHERE id=?`, now, job.ProjectID)
	s.releaseJobLocked(job.ID)
	s.mu.Unlock()
	s.attachPromptUsage(&job)
	// A stalled model belongs on the job card. Sending it as a game diagnostic
	// also offers a code repair and feeds the transport error into the next edit.
	if job.ErrorCode != JobErrorStreamIdleTimeout {
		_, _ = s.emit(context.Background(), job.ProjectID, job.ID, "diagnostic",
			map[string]any{"level": "error", "message": message})
	}
	_, _ = s.emit(context.Background(), job.ProjectID, job.ID, "job_status",
		applyJobOutcome(map[string]any{"status": "failed", "error": message}, job))
}

func (s *Service) terminateJob(job Job, ctx context.Context, failure error) {
	if ctx != nil && (errors.Is(ctx.Err(), context.Canceled) || errors.Is(ctx.Err(), context.DeadlineExceeded)) {
		s.cancelledJob(job, context.Cause(ctx))
		return
	}
	s.failJob(job, failure)
}

func (s *Service) cancelledJob(job Job, cause error) {
	now := time.Now().UTC()
	message := "Game creation was cancelled."
	code := "cancelled"
	if errors.Is(cause, context.DeadlineExceeded) {
		message = "Game creation exceeded its time limit."
		code = "timeout"
	}
	job.Status = "cancelled"
	job.Phase = "cancelled"
	job.Error = message
	job.ErrorCode = code
	job.FinishedAt = &now
	s.finishWorkingCopy(job)
	s.mu.Lock()
	_, _ = s.db.Exec(`UPDATE gm_jobs SET status='cancelled',phase='cancelled',error=?,error_code=?,finished_at=?,gameplay_status=?,checks_passed=?,checks_failed=?,repair_passes=?,open_checks=? WHERE id=?`,
		message, job.ErrorCode, now, job.GameplayStatus, nullableInt(job.ChecksPassed), nullableInt(job.ChecksFailed), nullableInt(job.RepairPasses), encodeOpenChecks(job.OpenChecks), job.ID)
	s.releaseJobLocked(job.ID)
	s.mu.Unlock()
	s.attachPromptUsage(&job)
	_, _ = s.emit(context.Background(), job.ProjectID, job.ID, "job_status",
		applyJobOutcome(map[string]any{"status": "cancelled", "error": message}, job))
}

func (s *Service) releaseJob(id string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.releaseJobLocked(id)
}

func (s *Service) releaseJobLocked(id string) {
	// Screenshots outlive neither a completed job nor its diagnostic cache.
	if last := s.lastValidation[id]; last != nil {
		last.Images = nil
		last.Captures = nil
		if last.check != nil {
			last.check.Images = nil
			last.check.Captures = nil
		}
	}
	if s.previewCheck != nil && s.previewCheck.JobID == id {
		s.previewCheck = nil
	}
	if cancel := s.jobCancels[id]; cancel != nil {
		cancel()
		delete(s.jobCancels, id)
		delete(s.jobContexts, id)
		for projectID, jobID := range s.previewJobs {
			if jobID == id {
				delete(s.previewJobs, projectID)
			}
		}
	}
	if s.activeJobID == id {
		s.activeJobID = ""
	}
}

func (s *Service) JobDirectory(jobID string) (string, error) {
	job, err := s.GetJob(context.Background(), jobID)
	if err != nil {
		return "", err
	}
	s.mu.RLock()
	_, active := s.jobCancels[jobID]
	s.mu.RUnlock()
	if !active {
		return "", fmt.Errorf("game maker job is not active")
	}
	stage := filepath.Join(s.stagingDir, job.ID)
	if err := rejectSymlinkComponents(s.stagingDir, stage); err != nil {
		return "", err
	}
	return stage, nil
}

func (s *Service) ReadJobFile(ctx context.Context, jobID, rawPath string) (string, error) {
	stage, err := s.JobDirectory(jobID)
	if err != nil {
		return "", err
	}
	path, rel, err := secureJoin(stage, rawPath, true)
	if err != nil {
		return "", err
	}
	if strings.HasPrefix(rel, ".") || strings.Contains(rel, "/.") {
		return "", fmt.Errorf("%w: private project metadata", ErrInvalidPath)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return "", fileError("read", rel, err)
	}
	if int64(len(data)) > s.opts.MaxFileBytes {
		return "", fmt.Errorf("read %s: file exceeds the configured size limit", rel)
	}
	return string(data), nil
}

func (s *Service) WriteJobFile(ctx context.Context, jobID, rawPath, content string) error {
	_, err := s.WriteJobFileChecked(ctx, jobID, rawPath, content, "")
	return err
}

func (s *Service) writeJobFile(ctx context.Context, jobID, rawPath, content string) error {
	if err := s.CheckJobMutation(ctx, jobID); err != nil {
		return err
	}
	stage, err := s.JobDirectory(jobID)
	if err != nil {
		return err
	}
	path, rel, err := secureJoin(stage, rawPath, false)
	if err != nil {
		return err
	}
	if int64(len(content)) > s.opts.MaxFileBytes {
		return fmt.Errorf("game maker file exceeds configured limit")
	}
	oldBytes, extraFiles := int64(0), 1
	if info, err := os.Stat(path); err == nil {
		oldBytes, extraFiles = info.Size(), 0
	} else if !os.IsNotExist(err) {
		return fileError("inspect", rel, err)
	}
	if err := validateTreeLimits(stage, s.opts.MaxFilesPerProject-extraFiles, s.opts.MaxProjectBytes-int64(len(content))+oldBytes); err != nil {
		return fmt.Errorf("source exceeds project limits: %w", err)
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o750); err != nil {
		return fileError("create directory for", rel, err)
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".gm-write-*")
	if err != nil {
		return fileError("prepare", rel, err)
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)
	if _, err = io.WriteString(tmp, content); err != nil {
		_ = tmp.Close()
		return fileError("write", rel, err)
	}
	if err = tmp.Sync(); err != nil {
		_ = tmp.Close()
		return fileError("write", rel, err)
	}
	if err = tmp.Close(); err != nil {
		return fileError("write", rel, err)
	}
	if err = os.Rename(tmpName, path); err != nil {
		return fileError("save", rel, err)
	}
	job, _ := s.GetJob(ctx, jobID)
	_, _ = s.emit(ctx, job.ProjectID, jobID, "file_changed", map[string]any{"path": rel})
	return nil
}

func (s *Service) StoreJobAsset(ctx context.Context, jobID, rawPath, kind, generator, provenance string, data []byte) (string, error) {
	s.fileMu.Lock()
	defer s.fileMu.Unlock()
	if err := s.CheckJobMutation(ctx, jobID); err != nil {
		return "", err
	}
	stage, err := s.JobDirectory(jobID)
	if err != nil {
		return "", err
	}
	rel, err := safeRelativePath(rawPath, false)
	if err != nil {
		return "", err
	}
	if !strings.HasPrefix(strings.ToLower(rel), "assets/") {
		return "", fmt.Errorf("%w: generated assets must be stored under assets/", ErrInvalidPath)
	}
	if int64(len(data)) > s.opts.MaxAssetBytes {
		return "", fmt.Errorf("game maker asset exceeds configured asset limit")
	}
	path, _, err := secureJoin(stage, rel, false)
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o750); err != nil {
		return "", fileError("create directory for", rel, err)
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".gm-asset-*")
	if err != nil {
		return "", fileError("prepare asset", rel, err)
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)
	if _, err := tmp.Write(data); err != nil {
		_ = tmp.Close()
		return "", fileError("write asset", rel, err)
	}
	if err := tmp.Close(); err != nil {
		return "", fileError("write asset", rel, err)
	}
	if err := os.Rename(tmpName, path); err != nil {
		return "", fileError("save asset", rel, err)
	}
	sum := sha256Bytes(data)
	job, err := s.GetJob(ctx, jobID)
	if err != nil {
		return "", err
	}
	_, err = s.db.ExecContext(ctx, `INSERT INTO gm_assets(project_id,job_id,path,kind,generator,provenance,content_hash,created_at)
		VALUES(?,?,?,?,?,?,?,?)`, job.ProjectID, jobID, rel, kind, generator, provenance, sum, time.Now().UTC())
	if err != nil {
		return "", fmt.Errorf("record game maker asset: %w", err)
	}
	_, _ = s.emit(ctx, job.ProjectID, jobID, "asset_changed", map[string]any{
		"path": rel, "kind": kind, "generator": generator, "provenance": provenance,
	})
	return rel, nil
}

func (s *Service) ProjectForJob(ctx context.Context, jobID string) (Project, Job, error) {
	job, err := s.GetJob(ctx, jobID)
	if err != nil {
		return Project{}, Job{}, err
	}
	project, err := s.GetProject(ctx, job.ProjectID)
	return project, job, err
}

func (s *Service) ListJobFiles(ctx context.Context, jobID string) ([]string, error) {
	stage, err := s.JobDirectory(jobID)
	if err != nil {
		return nil, err
	}
	var paths []string
	err = filepath.WalkDir(stage, func(path string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if path != stage && strings.HasPrefix(entry.Name(), ".") {
			if entry.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if entry.IsDir() {
			return nil
		}
		rel, err := filepath.Rel(stage, path)
		if err != nil {
			return err
		}
		paths = append(paths, filepath.ToSlash(rel))
		if len(paths) > s.opts.MaxFilesPerProject {
			return fmt.Errorf("game maker file count exceeds configured limit")
		}
		return nil
	})
	sort.Strings(paths)
	return paths, err
}

func (s *Service) appendMessage(ctx context.Context, projectID, jobID, role, content string) (Message, error) {
	now := time.Now().UTC()
	result, err := s.db.ExecContext(ctx, `INSERT INTO gm_messages(project_id,job_id,role,content,created_at)
		VALUES(?,?,?,?,?)`, projectID, jobID, role, content, now)
	if err != nil {
		return Message{}, fmt.Errorf("append game maker message: %w", err)
	}
	id, _ := result.LastInsertId()
	return Message{ID: id, ProjectID: projectID, JobID: jobID, Role: role, Content: content, CreatedAt: now}, nil
}

// ListMessages returns the most recent page. Use MessagesBefore to go further back.
func (s *Service) ListMessages(ctx context.Context, projectID string) ([]Message, error) {
	page, err := s.MessagesBefore(ctx, projectID, 0)
	return page.Messages, err
}

func (s *Service) RecordAgentMessage(ctx context.Context, projectID, jobID, content string) error {
	content = strings.TrimSpace(content)
	if content == "" {
		return nil
	}
	_, err := s.appendMessage(ctx, projectID, jobID, "assistant", content)
	return err
}

func (s *Service) availableSlug(ctx context.Context, name string) (string, error) {
	base := strings.Trim(slugPartPattern.ReplaceAllString(strings.ToLower(name), "-"), "-")
	if base == "" {
		base = "game"
	}
	if len(base) > 48 {
		base = strings.Trim(base[:48], "-")
	}
	for i := 0; i < 1000; i++ {
		slug := base
		if i > 0 {
			slug = fmt.Sprintf("%s-%d", base, i+1)
		}
		var exists int
		err := s.db.QueryRowContext(ctx, `SELECT 1 FROM gm_projects WHERE slug=?`, slug).Scan(&exists)
		if err == nil {
			continue
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return "", fmt.Errorf("check game maker slug: %w", err)
		}
		// A folder without a row (for example after a restore) is somebody's
		// work: a new project must not replace it.
		if _, err := os.Lstat(filepath.Join(s.opts.WorkspacePath, "Games", slug)); errors.Is(err, fs.ErrNotExist) {
			return slug, nil
		} else if err != nil {
			return "", fmt.Errorf("check game maker project folder: %w", err)
		}
	}
	return "", fmt.Errorf("could not allocate project slug")
}

func (s *Service) copyPublishedProject(project Project, stage string) error {
	source := filepath.Join(s.opts.WorkspacePath, filepath.FromSlash(project.ProjectKey))
	return copyTree(source, stage, s.opts.MaxFilesPerProject, s.opts.MaxProjectBytes)
}

func copyTree(source, destination string, maxFiles int, maxBytes int64) error {
	var files int
	var total int64
	return filepath.WalkDir(source, func(path string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		info, err := os.Lstat(path)
		if err != nil {
			return err
		}
		if info.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("%w: symlink in project", ErrInvalidPath)
		}
		rel, err := filepath.Rel(source, path)
		if err != nil {
			return err
		}
		target := filepath.Join(destination, rel)
		if entry.IsDir() {
			return os.MkdirAll(target, 0o750)
		}
		files++
		total += info.Size()
		if files > maxFiles || total > maxBytes {
			return fmt.Errorf("game maker project exceeds configured limits")
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o750); err != nil {
			return err
		}
		return os.WriteFile(target, data, 0o640)
	})
}

func randomID(prefix string) string {
	var raw [12]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return fmt.Sprintf("%s_%d", prefix, time.Now().UnixNano())
	}
	return prefix + "_" + hex.EncodeToString(raw[:])
}

func boolInt(value bool) int {
	if value {
		return 1
	}
	return 0
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if value = strings.TrimSpace(value); value != "" {
			return value
		}
	}
	return ""
}

func diagnosticsText(diagnostics []Diagnostic) string {
	var parts []string
	for _, diagnostic := range diagnostics {
		parts = append(parts, diagnostic.Message)
	}
	return strings.Join(parts, "; ")
}

func eventJSON(payload map[string]any) string {
	if payload == nil {
		payload = map[string]any{}
	}
	data, _ := json.Marshal(payload)
	return string(data)
}

func sha256Bytes(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}
