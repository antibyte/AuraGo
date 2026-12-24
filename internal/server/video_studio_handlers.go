package server

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/phonon"
	"aurago/internal/tools"
	"aurago/internal/uid"
	"aurago/internal/videostudio"
)

const videoStudioAPIBase = "/api/desktop/video-studio"
const videoStudioJSONLimit = 8 << 20

// videoStudioUploadFolderBytes bounds the multipart folder field (MaxFolderPathRunes runes of up to four bytes).
const videoStudioUploadFolderBytes = 1024

// videoStudioProjectListLimit bounds GET /projects to the most recently changed projects.
var videoStudioProjectListLimit = 200

type videoStudioProjectItem struct {
	ID          string              `json:"id"`
	Project     videostudio.Project `json:"project"`
	DesktopPath string              `json:"desktop_path"`
	ETag        string              `json:"etag"`
	UpdatedAt   time.Time           `json:"updated_at,omitempty"`
	// StorageBytes is listed only for GET /projects?sizes=1, and omitted when the capped size walk gave up.
	StorageBytes int64 `json:"storage_bytes,omitempty"`
}

type videoStudioMediaItem struct {
	Asset    videostudio.Asset `json:"asset"`
	MediaURL string            `json:"media_url"`
	State    string            `json:"state"`
	JobID    string            `json:"job_id,omitempty"`
}

func handleVideoStudio(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == videoStudioAPIBase || r.URL.Path == videoStudioAPIBase+"/" {
			writeVideoStudioError(w, http.StatusNotFound, "not_found", "Video Studio endpoint not found.")
			return
		}
		if !strings.HasPrefix(r.URL.Path, videoStudioAPIBase+"/") {
			writeVideoStudioError(w, http.StatusNotFound, "not_found", "Video Studio endpoint not found.")
			return
		}
		parts := strings.Split(strings.Trim(strings.TrimPrefix(r.URL.Path, videoStudioAPIBase), "/"), "/")
		if len(parts) == 1 && parts[0] == "status" {
			handleVideoStudioStatus(s, w, r)
			return
		}
		if len(parts) == 1 && parts[0] == "voices" {
			handleVideoStudioVoices(s, w, r)
			return
		}
		if len(parts) == 3 && parts[0] == "luts" && parts[1] == "builtin" {
			handleVideoStudioBuiltinLUT(s, w, r, parts[2])
			return
		}
		if len(parts) == 1 && parts[0] == "projects" {
			handleVideoStudioProjects(s, w, r)
			return
		}
		if len(parts) >= 2 && parts[0] == "projects" {
			if !validVideoStudioProjectID(parts[1]) {
				writeVideoStudioError(w, http.StatusNotFound, "project_not_found", "Project not found.")
				return
			}
			switch {
			case len(parts) == 2:
				handleVideoStudioProject(s, w, r, parts[1])
			case len(parts) == 3 && parts[2] == "media":
				handleVideoStudioMedia(s, w, r, parts[1])
			case len(parts) == 4 && parts[2] == "media":
				handleVideoStudioMediaFile(s, w, r, parts[1], parts[3])
			case len(parts) == 5 && parts[2] == "media" && parts[4] == "poster.jpg":
				handleVideoStudioPoster(s, w, r, parts[1], parts[3])
			case len(parts) == 3 && parts[2] == "versions":
				handleVideoStudioVersions(s, w, r, parts[1])
			case len(parts) == 4 && parts[2] == "versions":
				handleVideoStudioVersion(s, w, r, parts[1], parts[3])
			case len(parts) == 5 && parts[2] == "versions" && parts[4] == "restore":
				handleVideoStudioVersionRestore(s, w, r, parts[1], parts[3])
			case len(parts) == 3 && parts[2] == "jobs":
				if r.Method == http.MethodGet {
					handleVideoStudioJobList(s, w, r, parts[1])
				} else {
					handleVideoStudioJobCreate(s, w, r, parts[1])
				}
			case len(parts) == 4 && parts[2] == "previews":
				handleVideoStudioPreviewFile(s, w, r, parts[1], parts[3])
			case len(parts) == 4 && parts[2] == "exports":
				handleVideoStudioExportFile(s, w, r, parts[1], parts[3])
			case len(parts) == 3 && parts[2] == "plan":
				handleVideoStudioPlan(s, w, r, parts[1])
			case len(parts) == 4 && parts[2] == "plan" && parts[3] == "agent":
				handleVideoStudioPlanAgent(s, w, r, parts[1])
			case len(parts) == 5 && parts[2] == "plan" && parts[3] == "agent" && parts[4] == "stop":
				handleVideoStudioPlanAgentStop(s, w, r, parts[1])
			default:
				writeVideoStudioError(w, http.StatusNotFound, "not_found", "Video Studio endpoint not found.")
			}
			return
		}
		if len(parts) == 1 && parts[0] == "jobs" && r.Method == http.MethodGet {
			handleVideoStudioJobList(s, w, r, "")
			return
		}
		if len(parts) == 2 && parts[0] == "jobs" {
			if !validVideoStudioProjectID(parts[1]) {
				writeVideoStudioError(w, http.StatusNotFound, "job_not_found", "Job not found.")
				return
			}
			if r.Method == http.MethodGet {
				handleVideoStudioJobGet(s, w, r, parts[1])
				return
			}
		}
		if len(parts) == 3 && parts[0] == "jobs" && parts[2] == "cancel" && r.Method == http.MethodPost {
			if !validVideoStudioProjectID(parts[1]) {
				writeVideoStudioError(w, http.StatusNotFound, "job_not_found", "Job not found.")
				return
			}
			handleVideoStudioJobCancel(s, w, r, parts[1])
			return
		}
		writeVideoStudioError(w, http.StatusNotFound, "not_found", "Video Studio endpoint not found.")
	}
}

func normalizedVideoStudioConfig(s *Server) (*config.Config, error) {
	if s == nil {
		return nil, fmt.Errorf("server unavailable")
	}
	return normalizeVideoStudioConfigSnapshot(s.ConfigSnapshot())
}

func normalizeVideoStudioConfigSnapshot(cfg *config.Config) (*config.Config, error) {
	if cfg == nil {
		return nil, fmt.Errorf("configuration unavailable")
	}
	copyCfg := *cfg
	if err := config.NormalizeVideoStudioConfig(&copyCfg.VideoStudio); err != nil {
		return nil, err
	}
	return &copyCfg, nil
}

func handleVideoStudioStatus(s *Server, w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeVideoStudioMethodError(w)
		return
	}
	if !requireDesktopOperation(s, w, r, desktopScopeRead, desktopRead) {
		return
	}
	cfg, err := normalizedVideoStudioConfig(s)
	if err != nil {
		writeVideoStudioError(w, http.StatusInternalServerError, "configuration_invalid", "Video Studio configuration is invalid.")
		return
	}
	runtime := videostudio.CheckRuntime(r.Context(), cfg.VideoStudio.FFmpegPath)
	provider := strings.ToLower(cfg.VideoGeneration.ProviderType)
	model := cfg.VideoGeneration.ResolvedModel
	if model == "" {
		model = cfg.VideoGeneration.Model
	}
	if provider == "agnes" {
		model = tools.AgnesVideoModel(model)
	}
	configured := videoStudioGenerationConfigured(cfg)
	issue := ""
	switch {
	case !cfg.VideoStudio.Enabled:
		// Same code the gated endpoints return, so the editor can explain it.
		issue = "video_studio_disabled"
	case !cfg.VirtualDesktop.Enabled:
		issue = "desktop_disabled"
	case !runtime.Ready:
		issue = "ffmpeg_unavailable"
	}
	sizes := make([]map[string]int, 0, len(videostudio.CanvasSizes()))
	for _, size := range videostudio.CanvasSizes() {
		sizes = append(sizes, map[string]int{"width": size[0], "height": size[1]})
	}
	// The same table Validate uses, so the editor offers exactly the accepted rates.
	frameRates := make([]map[string]interface{}, 0, len(videostudio.FrameRateOptions()))
	for _, option := range videostudio.FrameRateOptions() {
		rate := map[string]interface{}{"fps": option.FPS}
		if option.NTSC {
			rate["ntsc"] = true
		}
		frameRates = append(frameRates, rate)
	}
	limits := map[string]interface{}{
		"max_asset_size_bytes":   int64(cfg.VideoStudio.MaxAssetSizeMB) << 20,
		"max_project_size_bytes": int64(cfg.VideoStudio.MaxProjectSizeMB) << 20,
		"max_duration_seconds":   videostudio.MaxDurationSeconds,
		// Kept for editors that still count 30 fps frames; per-project limits use max_duration_seconds.
		"max_duration_frames": videostudio.MaxDurationSeconds * videostudio.FramesPerSecond,
		"fps":                 videostudio.FramesPerSecond,
		"frame_rates":         frameRates,
		"max_tracks":          map[string]int{"video": videostudio.MaxVideoTracks, "audio": videostudio.MaxAudioTracks, "overlay": videostudio.MaxOverlayTracks},
		"max_clips":           videostudio.MaxClipsPerProject,
		"max_segment_inputs":  videostudio.MaxSegmentInputs,
		"canvas_sizes":        sizes,
	}
	// The effect registry (plan index §4.2) and what this server's FFmpeg lacks (§4.3). CheckRuntime leaves Missing empty
	// when FFmpeg is not ready, so nothing is listed then; the four lists are always arrays.
	registry := videostudio.EffectRegistry()
	unavailable := videoStudioUnavailableJSON(registry.Unavailable(runtime.Missing))
	generation := map[string]interface{}{
		"enabled":           cfg.VideoGeneration.Enabled,
		"configured":        configured,
		"provider":          provider,
		"model":             model,
		"durations_seconds": videoStudioDurationOptions(cfg, "", false),
		"image_modes":       videoStudioImageModes(provider),
		"budget_blocked":    s.BudgetTracker != nil && s.BudgetTracker.IsBlocked("video_generation"),
		// The capability profile at the default resolution; plan mode and the storyboard read it.
		"profile": videoStudioGenerationProfile(cfg, ""),
	}
	var encoder interface{}
	if runtime.Ready && cfg.VideoStudio.Enabled {
		// Finish (and cache) a started encoder test even when the client stops waiting; each candidate has its
		// own 15-second limit.
		encoder = videoStudioEncoder(context.WithoutCancel(r.Context()), cfg)
	}
	voiceProvider := videoStudioVoiceoverProvider(cfg)
	voiceReady := runtime.Ready && tools.TTSReady(cfg, videoStudioPlanTTSRoute)
	if voiceReady && voiceProvider == "phonon" {
		root := phonon.Root()
		_, voiceErr := phonon.VoicePath(root, cfg.Directories.DataDir, videoStudioConfiguredVoice(r.Context(), cfg, voiceProvider))
		voiceReady = phonon.Ready(root) == nil && voiceErr == nil
	}
	w.Header().Set("Cache-Control", "no-store")
	writeVideoStudioJSON(w, http.StatusOK, map[string]interface{}{
		"enabled":         cfg.VideoStudio.Enabled,
		"read_only":       cfg.VideoStudio.ReadOnly || cfg.VirtualDesktop.ReadOnly,
		"desktop_enabled": cfg.VirtualDesktop.Enabled,
		"ffmpeg_ready":    runtime.Ready,
		"ffmpeg_version":  runtime.Version,
		"issue":           issue,
		"generation":      generation,
		"limits":          limits,
		"registry":        registry,
		"unavailable":     unavailable,
		"encoder":         encoder,
		"plan":            videoStudioPlanAvailabilityFor(cfg, videoStudioGenerationProfile(cfg, "")),
		"voiceover": map[string]interface{}{
			"available": voiceReady,
			"provider":  voiceProvider,
		},
	})
}

// videoStudioUnavailableJSON returns set with every list as an array, so the status JSON never sends null for one.
func videoStudioUnavailableJSON(set videostudio.UnavailableSet) videostudio.UnavailableSet {
	for _, list := range []*[]string{&set.Effects, &set.Transitions, &set.BlendModes, &set.AnimPresets} {
		if *list == nil {
			*list = []string{}
		}
	}
	return set
}

func firstNonEmptyVideoStudio(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return strings.TrimSpace(value)
		}
	}
	return ""
}

func handleVideoStudioProjects(s *Server, w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		svc, manager, cfg, ok := videoStudioReadAccess(s, w, r)
		if !ok {
			return
		}
		// Sizes walk every listed project folder, so only the project manager asks for them.
		withSizes := r.URL.Query().Get("sizes") == "1"
		entries, err := svc.ListFiles(r.Context(), "Documents/Video Studio")
		if errors.Is(err, os.ErrNotExist) {
			writeVideoStudioJSON(w, http.StatusOK, map[string]interface{}{"projects": []videoStudioProjectItem{}})
			return
		}
		if err != nil {
			writeVideoStudioError(w, http.StatusInternalServerError, "project_list_failed", "Projects could not be listed.")
			return
		}
		candidates := make([]desktop.FileEntry, 0, len(entries))
		for _, entry := range entries {
			if entry.Type == "directory" && validVideoStudioProjectID(entry.Name) {
				candidates = append(candidates, entry)
			}
		}
		// Read only the most recently changed projects; each project.json may be up to 8 MiB.
		sort.SliceStable(candidates, func(i, j int) bool { return candidates[i].ModTime.After(candidates[j].ModTime) })
		truncated := len(candidates) > videoStudioProjectListLimit
		if truncated {
			candidates = candidates[:videoStudioProjectListLimit]
		}
		items := make([]videoStudioProjectItem, 0, len(candidates))
		for _, entry := range candidates {
			project, body, _, readErr := readVideoStudioProject(r.Context(), svc, videoStudioProjectPath(entry.Name))
			if readErr != nil {
				continue
			}
			project, readErr = manager.canonicalizeProject(entry.Name, project)
			if readErr == nil {
				readErr = validateVideoStudioProject(project)
			}
			if readErr != nil || !cfg.VideoStudio.Enabled {
				continue
			}
			item := videoStudioProjectItem{ID: entry.Name, Project: project, DesktopPath: videoStudioProjectPath(entry.Name), ETag: desktop.NoteVersion(body), UpdatedAt: videoStudioProjectFileTime(r.Context(), svc, entry.Name, entry.ModTime)}
			if withSizes {
				if storage, ok := manager.listedProjectStorage(r.Context(), svc, entry.Name); ok {
					item.StorageBytes = storage
				}
			}
			items = append(items, item)
		}
		response := map[string]interface{}{"projects": items}
		if truncated {
			response["truncated"] = true
		}
		writeVideoStudioJSON(w, http.StatusOK, response)
	case http.MethodPost:
		svc, _, _, ok := videoStudioMutationAccess(s, w, r, desktopScopeWrite)
		if !ok {
			return
		}
		var body struct {
			Name   string `json:"name"`
			Width  int    `json:"width"`
			Height int    `json:"height"`
			FPS    int    `json:"fps"`
			NTSC   bool   `json:"ntsc"`
		}
		if err := decodeVideoStudioJSON(w, r, &body, desktopSmallJSONBodyLimit); err != nil {
			writeVideoStudioJSONDecodeError(w, err, "invalid_request", "Project settings are invalid.")
			return
		}
		project := videostudio.Project{Version: videostudio.CurrentVersion, Name: strings.TrimSpace(body.Name), Width: body.Width, Height: body.Height, FPS: body.FPS, NTSC: body.NTSC, Assets: []videostudio.Asset{}, Tracks: []videostudio.Track{}}
		if project.Width == 0 {
			project.Width = 1920
		}
		if project.Height == 0 {
			project.Height = 1080
		}
		if project.FPS == 0 {
			project.FPS = videostudio.FramesPerSecond
		}
		if err := videostudio.Validate(project); err != nil {
			writeVideoStudioError(w, http.StatusBadRequest, "invalid_project", "Project settings do not meet the supported canvas and timeline limits.")
			return
		}
		id := uid.New()
		projectRoot := "Documents/Video Studio"
		if err := svc.CreateDirectory(r.Context(), projectRoot, desktop.SourceUser); err != nil {
			writeVideoStudioError(w, http.StatusInternalServerError, "project_create_failed", "Project storage could not be created.")
			return
		}
		projectPath := videoStudioProjectPath(id)
		if err := svc.CreateDirectory(r.Context(), projectPath+"/media", desktop.SourceUser); err != nil {
			writeVideoStudioError(w, http.StatusInternalServerError, "project_create_failed", "Project storage could not be created.")
			return
		}
		if err := svc.CreateDirectory(r.Context(), projectPath+"/exports", desktop.SourceUser); err != nil {
			cleanupCtx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 5*time.Second)
			_ = svc.DeletePath(cleanupCtx, projectPath, desktop.SourceUser)
			cancel()
			writeVideoStudioError(w, http.StatusInternalServerError, "project_create_failed", "Project export storage could not be created.")
			return
		}
		data, _ := json.Marshal(project)
		entry, err := svc.WriteFileBytesConditional(r.Context(), projectPath+"/project.json", data, desktop.SourceUser, func(state desktop.FileWriteState) error {
			if state.Exists {
				return fmt.Errorf("project already exists")
			}
			return nil
		})
		if err != nil {
			cleanupCtx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 5*time.Second)
			_ = svc.DeletePath(cleanupCtx, projectPath, desktop.SourceUser)
			cancel()
			writeVideoStudioError(w, http.StatusInternalServerError, "project_create_failed", "Project settings could not be saved.")
			return
		}
		w.Header().Set("ETag", desktop.NoteVersion(data))
		writeVideoStudioJSON(w, http.StatusCreated, videoStudioProjectItem{ID: id, Project: project, DesktopPath: projectPath, ETag: desktop.NoteVersion(data), UpdatedAt: entry.Modified})
	default:
		writeVideoStudioMethodError(w)
	}
}

// videoStudioProjectFileTime is the modification time of a project's document; the folder time also changes when
// media, exports or versions change.
func videoStudioProjectFileTime(ctx context.Context, svc *desktop.Service, projectID string, fallback time.Time) time.Time {
	entries, err := svc.ListFiles(ctx, videoStudioProjectPath(projectID))
	if err != nil {
		return fallback
	}
	for _, entry := range entries {
		if entry.Name == "project.json" && entry.Type == "file" {
			return entry.ModTime
		}
	}
	return fallback
}

func handleVideoStudioProject(s *Server, w http.ResponseWriter, r *http.Request, id string) {
	switch r.Method {
	case http.MethodGet:
		svc, manager, _, ok := videoStudioReadAccess(s, w, r)
		if !ok {
			return
		}
		project, _, version, err := readVideoStudioProject(r.Context(), svc, videoStudioProjectPath(id))
		if err != nil {
			writeVideoStudioError(w, http.StatusNotFound, "project_not_found", "Project not found.")
			return
		}
		project, err = manager.canonicalizeProject(id, project)
		if err == nil {
			err = validateVideoStudioProject(project)
		}
		if err != nil {
			writeVideoStudioError(w, http.StatusConflict, "project_asset_invalid", "Project media references could not be verified.")
			return
		}
		w.Header().Set("ETag", version)
		writeVideoStudioJSON(w, http.StatusOK, videoStudioProjectItem{ID: id, Project: project, DesktopPath: videoStudioProjectPath(id), ETag: version})
	case http.MethodPut:
		svc, manager, cfg, ok := videoStudioMutationAccess(s, w, r, desktopScopeWrite)
		if !ok {
			return
		}
		if strings.TrimSpace(r.Header.Get("If-Match")) == "" {
			writeVideoStudioError(w, http.StatusPreconditionRequired, "precondition_required", "Save requires the current project ETag in If-Match.")
			return
		}
		precondition, err := desktopFilePrecondition(r)
		if err != nil {
			writeVideoStudioFileError(w, err)
			return
		}
		var project videostudio.Project
		if err := decodeVideoStudioJSON(w, r, &project, videoStudioJSONLimit); err != nil {
			writeVideoStudioJSONDecodeError(w, err, "invalid_project", "Project document is invalid or too large.")
			return
		}
		project, err = videostudio.Upgrade(project)
		if err != nil {
			writeVideoStudioError(w, http.StatusBadRequest, "invalid_project", "Project document is invalid or too large.")
			return
		}
		lock := manager.projectLock(id)
		lock.Lock()
		defer lock.Unlock()
		oldProject, oldData, oldVersion, readErr := readVideoStudioProject(r.Context(), svc, videoStudioProjectPath(id))
		if readErr != nil {
			writeVideoStudioError(w, http.StatusNotFound, "project_not_found", "Project not found.")
			return
		}
		// A stale editor learns about the newer document first: its body may list media that was removed since, and
		// answering that with 400 would hide the conflict it can resolve. The conditional write below checks again.
		if err := precondition(desktop.FileWriteState{Exists: true, Data: oldData, Version: oldVersion, Entry: desktop.FileEntry{Path: videoStudioProjectPath(id) + "/project.json"}}); err != nil {
			writeVideoStudioFileError(w, err)
			return
		}
		project, err = manager.canonicalizeProject(id, project)
		if err != nil {
			writeVideoStudioError(w, http.StatusBadRequest, "project_asset_invalid", "Project may only reference media imported into this project.")
			return
		}
		if err := videostudio.Validate(project); err != nil {
			// Plan 2c: a validation error with a field path (crop, effects, LUT assets) names the field.
			var field *videostudio.FieldError
			if errors.As(err, &field) {
				writeVideoStudioErrorFields(w, http.StatusBadRequest, "invalid_project", "Project timeline exceeds supported editing limits.", map[string]any{"field": field.Path})
				return
			}
			writeVideoStudioError(w, http.StatusBadRequest, "invalid_project", "Project timeline exceeds supported editing limits.")
			return
		}
		data, err := json.Marshal(project)
		if err != nil || int64(len(data)) > int64(cfg.VideoStudio.MaxProjectSizeMB)<<20 {
			writeVideoStudioError(w, http.StatusRequestEntityTooLarge, "project_size_limit", "Project document exceeds the configured project limit.")
			return
		}
		used, err := manager.projectStorageSize(r.Context(), svc, id)
		if err != nil {
			writeVideoStudioError(w, http.StatusNotFound, "project_not_found", "Project not found.")
			return
		}
		maxProject := int64(cfg.VideoStudio.MaxProjectSizeMB) << 20
		newSize := used - int64(len(oldData)) + int64(len(data))
		if newSize > maxProject {
			writeVideoStudioError(w, http.StatusRequestEntityTooLarge, "project_size_limit", "Project storage exceeds the configured project limit.")
			return
		}
		// The document being replaced is kept as an automatic version when none is recent. The snapshot never
		// blocks the save: it is taken only when it fits the quota, and it is written after the save.
		snapshot := false
		if index, indexErr := readVideoStudioVersionIndex(r.Context(), svc, id); indexErr == nil && autoVersionDue(index, videoStudioNow()) && newSize+int64(len(oldData))+videoStudioVersionIndexReserve <= maxProject {
			snapshot = true
		}
		entry, err := svc.WriteFileBytesConditional(r.Context(), videoStudioProjectPath(id)+"/project.json", data, desktop.SourceUser, precondition)
		if err != nil {
			writeVideoStudioFileError(w, err)
			return
		}
		if snapshot {
			_, _ = snapshotVideoStudioVersion(r.Context(), svc, id, videoStudioVersionAuto, "", oldProject.Name, oldData)
		}
		version := desktop.NoteVersion(data)
		w.Header().Set("ETag", version)
		writeVideoStudioJSON(w, http.StatusOK, videoStudioProjectItem{ID: id, Project: project, DesktopPath: videoStudioProjectPath(id), ETag: version, UpdatedAt: entry.Modified})
	case http.MethodDelete:
		svc, manager, _, ok := videoStudioMutationAccess(s, w, r, desktopScopeWrite)
		if !ok {
			return
		}
		lock := manager.projectLock(id)
		lock.Lock()
		// Delete first: a failed delete leaves the project and its jobs as they
		// were. Workers publish into a project only under this lock, so no output
		// lands between the delete and the cancellation.
		err := svc.DeletePath(r.Context(), videoStudioProjectPath(id), desktop.SourceUser)
		if err == nil {
			s.videoStudioPlanAgents().CancelProject(id)
			manager.cancelProject(id)
			manager.removeProject(id)
		}
		lock.Unlock()
		if err != nil {
			writeVideoStudioDeleteError(w, r, err)
			return
		}
		writeVideoStudioJSON(w, http.StatusOK, map[string]interface{}{"deleted": true, "id": id})
	default:
		writeVideoStudioMethodError(w)
	}
}

func handleVideoStudioMedia(s *Server, w http.ResponseWriter, r *http.Request, projectID string) {
	if r.Method == http.MethodGet {
		svc, manager, _, ok := videoStudioReadAccess(s, w, r)
		if !ok {
			return
		}
		project, _, _, err := readVideoStudioProject(r.Context(), svc, videoStudioProjectPath(projectID))
		if err != nil {
			writeVideoStudioError(w, http.StatusNotFound, "project_not_found", "Project not found.")
			return
		}
		rate := videostudio.ProjectRate(project)
		records := manager.mediaForProject(projectID)
		items := make([]videoStudioMediaItem, 0, len(records))
		for _, record := range records {
			state, jobID := "ready", ""
			if record.Asset.Kind == "" {
				state = "processing"
				jobID = manager.pendingProbeJob(projectID, record.Asset.ID)
			}
			items = append(items, videoStudioMediaItem{Asset: videoStudioAssetAtRate(record.Asset, rate), MediaURL: fmt.Sprintf("%s/projects/%s/media/%s", videoStudioAPIBase, projectID, record.Asset.ID), State: state, JobID: jobID})
		}
		// Leftovers of interrupted work are cleaned up, and media imported before posters existed gets one, in the
		// background (video_studio_media_upkeep.go).
		manager.requestMediaSweep(projectID)
		for _, record := range records {
			manager.requestPosterBackfill(record)
		}
		writeVideoStudioJSON(w, http.StatusOK, map[string]interface{}{"media": items})
		return
	}
	if r.Method != http.MethodPost {
		writeVideoStudioMethodError(w)
		return
	}
	if !authenticateDesktopPermission(s, w, r, desktopScopeWrite) {
		return
	}
	cfg, err := normalizedVideoStudioConfig(s)
	if err != nil {
		writeVideoStudioError(w, http.StatusInternalServerError, "configuration_invalid", "Video Studio configuration is invalid.")
		return
	}
	if !videoStudioEnabled(cfg, w, true) {
		return
	}
	if !checkDesktopOperation(s, w, r, desktopWrite) {
		return
	}
	svc, _, err := s.getDesktopService(r.Context())
	if err != nil {
		writeVideoStudioError(w, http.StatusServiceUnavailable, "desktop_unavailable", "Virtual Desktop storage is unavailable.")
		return
	}
	manager, err := s.videoStudioManager()
	if err != nil {
		writeVideoStudioError(w, http.StatusInternalServerError, "storage_unavailable", "Video Studio storage is unavailable.")
		return
	}
	admittedConfig := s.ConfigSnapshot()
	if videoStudioConfigRootsChanged(admittedConfig, cfg) {
		writeVideoStudioError(w, http.StatusConflict, "configuration_changed", "Video Studio configuration changed before the import started.")
		return
	}
	admittedEpoch := manager.admissionEpoch()
	r = r.WithContext(manager.publicationContext(r.Context(), ""))
	uploadProject, _, _, err := readVideoStudioProject(r.Context(), svc, videoStudioProjectPath(projectID))
	if err != nil {
		writeVideoStudioError(w, http.StatusNotFound, "project_not_found", "Project not found.")
		return
	}
	uploadRate := videostudio.ProjectRate(uploadProject)
	key, err := videoStudioIdempotencyKey(r)
	if err != nil {
		writeVideoStudioError(w, http.StatusPreconditionRequired, "idempotency_key_required", "Media imports require an Idempotency-Key header.")
		return
	}
	maxAsset := int64(cfg.VideoStudio.MaxAssetSizeMB) << 20
	assetLimit := maxAsset
	r.Body = http.MaxBytesReader(w, r.Body, maxAsset+(1<<20))
	var name, folder string
	var source io.Reader
	var sourceCloser io.Closer
	var multipartReader *multipart.Reader
	var uploadPart *multipart.Part
	var expectedSize int64 = -1
	var restoreUploadDeadline func()
	contentType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if contentType == "application/json" {
		var body struct {
			SourcePath string `json:"source_path"`
			Folder     string `json:"folder"`
		}
		if err := decodeVideoStudioJSON(w, r, &body, desktopSmallJSONBodyLimit); err != nil || strings.TrimSpace(body.SourcePath) == "" {
			if err != nil && writeVideoStudioJSONDecodeError(w, err, "invalid_import", "A Desktop source_path is required.") {
				return
			}
			writeVideoStudioError(w, http.StatusBadRequest, "invalid_import", "A Desktop source_path is required.")
			return
		}
		normalized, folderErr := videostudio.NormalizeFolder(body.Folder)
		if folderErr != nil {
			writeVideoStudioError(w, http.StatusBadRequest, "invalid_upload", "The media folder is invalid.")
			return
		}
		folder = normalized
		file, entry, _, err := svc.OpenPreviewFile(r.Context(), body.SourcePath)
		if err != nil {
			writeVideoStudioError(w, http.StatusBadRequest, "import_source_invalid", "The Desktop source file could not be opened.")
			return
		}
		name, source, sourceCloser, expectedSize = entry.Name, file, file, entry.Size
	} else if strings.HasPrefix(strings.ToLower(r.Header.Get("Content-Type")), "multipart/form-data") {
		r.Body, restoreUploadDeadline, err = beginVideoStudioUploadReadWindow(w, r.Body, maxAsset)
		if err != nil {
			writeVideoStudioError(w, http.StatusRequestTimeout, "upload_timeout_setup_failed", "Upload could not establish a bounded read window.")
			return
		}
		defer restoreUploadDeadline()
		reader, err := r.MultipartReader()
		if err != nil {
			writeVideoStudioError(w, http.StatusBadRequest, "invalid_upload", "Upload must use multipart/form-data.")
			return
		}
		// The reader streams, so an optional folder field must come before the file part.
		var part *multipart.Part
		for part == nil {
			next, err := reader.NextPart()
			if err != nil {
				writeVideoStudioError(w, http.StatusBadRequest, "invalid_upload", "Upload must include one file field named file.")
				return
			}
			switch {
			case next.FormName() == "folder" && next.FileName() == "":
				raw, readErr := io.ReadAll(io.LimitReader(next, videoStudioUploadFolderBytes+1))
				_ = next.Close()
				normalized, folderErr := videostudio.NormalizeFolder(string(raw))
				if readErr != nil || len(raw) > videoStudioUploadFolderBytes || !utf8.Valid(raw) || folderErr != nil {
					writeVideoStudioError(w, http.StatusBadRequest, "invalid_upload", "The media folder is invalid.")
					return
				}
				folder = normalized
			case next.FormName() == "file" && next.FileName() != "":
				part = next
			default:
				_ = next.Close()
				writeVideoStudioError(w, http.StatusBadRequest, "invalid_upload", "Upload must include one file field named file.")
				return
			}
		}
		multipartReader, uploadPart = reader, part
		name, source, sourceCloser = part.FileName(), part, part
	} else {
		writeVideoStudioError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Use multipart file upload or a Desktop source_path.")
		return
	}
	if sourceCloser != nil {
		defer sourceCloser.Close()
	}
	// A .cube file becomes a LUT asset (index §4.20). It is read into memory (at most MaxLUTBytes+1 bytes) and parsed
	// before anything is written, and the probe job parses the stored copy again. A Desktop source_path has passed
	// OpenPreviewFile's path and access checks, and its stat size is checked before reading.
	isLUT := videostudio.IsLUTFileName(safeVideoStudioFilename(name))
	if isLUT {
		data, ok := readVideoStudioLUTUpload(w, source, expectedSize)
		if !ok {
			return
		}
		source, expectedSize = bytes.NewReader(data), int64(len(data))
	}
	if expectedSize > maxAsset {
		writeVideoStudioError(w, http.StatusRequestEntityTooLarge, "asset_size_limit", "Media file exceeds the configured asset limit.")
		return
	}
	assetID := uid.New()
	name = safeVideoStudioFilename(name)
	mediaPath := "media/" + assetID + "_" + name
	projectLock := manager.projectLock(projectID)
	projectLock.Lock()
	used, err := manager.projectStorageSize(r.Context(), svc, projectID)
	if err != nil {
		projectLock.Unlock()
		writeVideoStudioError(w, http.StatusNotFound, "project_not_found", "Project not found.")
		return
	}
	if len(manager.mediaForProject(projectID)) >= videostudio.MaxAssetsPerProject {
		projectLock.Unlock()
		writeVideoStudioError(w, http.StatusRequestEntityTooLarge, "asset_count_limit", "Project already contains the maximum number of media assets.")
		return
	}
	if isLUT && videoStudioLUTCount(manager.mediaForProject(projectID)) >= videostudio.MaxLUTAssetsPerProject {
		projectLock.Unlock()
		writeVideoStudioError(w, http.StatusConflict, "lut_count_limit", "Project already contains the maximum number of LUTs.")
		return
	}
	remaining := int64(cfg.VideoStudio.MaxProjectSizeMB)<<20 - used
	if remaining <= 0 {
		projectLock.Unlock()
		writeVideoStudioError(w, http.StatusRequestEntityTooLarge, "project_size_limit", "Project storage is full.")
		return
	}
	if remaining < maxAsset {
		maxAsset = remaining
	}
	if expectedSize > maxAsset {
		projectLock.Unlock()
		writeVideoStudioError(w, http.StatusRequestEntityTooLarge, "project_size_limit", "Media file exceeds the remaining project storage limit.")
		return
	}
	projectLock.Unlock()

	// Stream and hash upload outside projectLock so slow HTTP uploads never stall metadata reads or saves.
	stageDir, stageCleanup, err := manager.newStageDir("upload-" + assetID)
	if err != nil {
		writeVideoStudioError(w, http.StatusInternalServerError, "media_store_failed", "Media file could not be stored.")
		return
	}
	defer stageCleanup()
	stagedPath := filepath.Join(stageDir, "upload.bin")
	stagedOut, err := os.OpenFile(stagedPath, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		writeVideoStudioError(w, http.StatusInternalServerError, "media_store_failed", "Media file could not be stored.")
		return
	}
	hasher := sha256.New()
	counted := &videoStudioUploadSource{reader: source}
	writtenSize, copyErr := io.Copy(io.MultiWriter(stagedOut, hasher), io.LimitReader(counted, maxAsset+1))
	syncErr := stagedOut.Sync()
	closeErr := stagedOut.Close()
	if copyErr == nil {
		copyErr = syncErr
	}
	if copyErr == nil {
		copyErr = closeErr
	}
	if copyErr != nil || writtenSize > maxAsset || counted.err != nil {
		if copyErr == nil && writtenSize > maxAsset {
			copyErr = fmt.Errorf("upload exceeds limit")
		} else if copyErr == nil {
			copyErr = counted.err
		}
		writeVideoStudioUploadError(w, r, copyErr, counted, maxAsset, assetLimit, uploadPart != nil)
		return
	}
	if uploadPart != nil {
		_ = uploadPart.Close()
		if _, extraErr := multipartReader.NextPart(); extraErr != io.EOF {
			writeVideoStudioError(w, http.StatusBadRequest, "invalid_upload", "Upload must contain exactly one file.")
			return
		}
	}
	digest := hex.EncodeToString(hasher.Sum(nil))
	cleanupDelete := func() {
		cleanupCtx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 5*time.Second)
		_ = svc.DeletePath(cleanupCtx, videoStudioProjectPath(projectID)+"/"+mediaPath, desktop.SourceUser)
		cancel()
	}

	projectLock.Lock()
	defer projectLock.Unlock()
	used, err = manager.projectStorageSize(r.Context(), svc, projectID)
	if err != nil {
		writeVideoStudioError(w, http.StatusNotFound, "project_not_found", "Project not found.")
		return
	}
	if len(manager.mediaForProject(projectID)) >= videostudio.MaxAssetsPerProject {
		writeVideoStudioError(w, http.StatusRequestEntityTooLarge, "asset_count_limit", "Project already contains the maximum number of media assets.")
		return
	}
	if isLUT && videoStudioLUTCount(manager.mediaForProject(projectID)) >= videostudio.MaxLUTAssetsPerProject {
		writeVideoStudioError(w, http.StatusConflict, "lut_count_limit", "Project already contains the maximum number of LUTs.")
		return
	}
	remaining = int64(cfg.VideoStudio.MaxProjectSizeMB)<<20 - used
	if remaining <= 0 || writtenSize > remaining {
		writeVideoStudioError(w, http.StatusRequestEntityTooLarge, "project_size_limit", "Media file exceeds the remaining project storage limit.")
		return
	}
	_ = svc.CreateDirectory(r.Context(), videoStudioProjectPath(projectID)+"/media", desktop.SourceUser)
	stagedIn, err := os.Open(stagedPath)
	if err != nil {
		writeVideoStudioError(w, http.StatusInternalServerError, "media_store_failed", "Media file could not be stored.")
		return
	}
	_, err = svc.WriteFileStreamConditional(r.Context(), videoStudioProjectPath(projectID)+"/"+mediaPath, stagedIn, max(writtenSize, 1), desktop.SourceUser, nil)
	_ = stagedIn.Close()
	if err != nil {
		writeVideoStudioUploadError(w, r, err, counted, maxAsset, assetLimit, false)
		return
	}
	record := videoStudioMediaRecord{ProjectID: projectID, Asset: videostudio.Asset{ID: assetID, Name: name, Folder: folder, Path: mediaPath}, Path: mediaPath, SHA256: digest, CreatedAt: time.Now().UTC()}
	if err := manager.recordMedia(record); err != nil {
		cleanupDelete()
		writeVideoStudioError(w, http.StatusInternalServerError, "media_manifest_failed", "Media metadata could not be recorded.")
		return
	}
	fingerprint := "import:" + name + ":" + digest
	work := &videoStudioWork{assetID: assetID, mediaPath: mediaPath, admittedConfig: admittedConfig, admittedEpoch: admittedEpoch}
	job, duplicate, err := manager.enqueue(projectID, "probe", fingerprint, key, work)
	if err != nil {
		if cleanupErr := manager.removeMedia(projectID, assetID); cleanupErr != nil {
			writeVideoStudioError(w, http.StatusInternalServerError, "media_cleanup_failed", "The media import failed and its cleanup could not be recorded safely.")
			return
		}
		cleanupDelete()
		writeVideoStudioEnqueueError(w, err)
		return
	}
	if duplicate {
		if cleanupErr := manager.removeMedia(projectID, assetID); cleanupErr != nil {
			writeVideoStudioError(w, http.StatusInternalServerError, "media_cleanup_failed", "The duplicate media import could not be cleaned up safely.")
			return
		}
		cleanupDelete()
		if existingAsset := manager.jobAsset(job.ID); existingAsset != nil {
			if existingRecord, exists := manager.mediaRecord(projectID, existingAsset.ID); exists {
				record = existingRecord
			}
		} else if existingID := manager.workAssetID(job.ID); existingID != "" {
			if existingRecord, exists := manager.mediaRecord(projectID, existingID); exists {
				record = existingRecord
			}
		}
	}
	writeVideoStudioJSON(w, http.StatusAccepted, map[string]interface{}{"asset": videoStudioAssetAtRate(record.Asset, uploadRate), "media_url": fmt.Sprintf("%s/projects/%s/media/%s", videoStudioAPIBase, projectID, record.Asset.ID), "job": job})
}

func videoStudioSafeMediaContentType(kind videostudio.AssetKind, filename string) (string, bool) {
	ext := strings.ToLower(filepath.Ext(filename))
	switch kind {
	case videostudio.AssetVideo:
		switch ext {
		case ".mp4", ".m4v":
			return "video/mp4", false
		case ".webm":
			return "video/webm", false
		case ".mov":
			return "video/quicktime", false
		case ".mkv":
			return "video/x-matroska", false
		case ".ogv":
			return "video/ogg", false
		}
	case videostudio.AssetAudio:
		switch ext {
		case ".mp3":
			return "audio/mpeg", false
		case ".m4a":
			return "audio/mp4", false
		case ".wav":
			return "audio/wav", false
		case ".ogg", ".oga", ".opus":
			return "audio/ogg", false
		case ".flac":
			return "audio/flac", false
		case ".aac":
			return "audio/aac", false
		case ".weba":
			return "audio/webm", false
		}
	case videostudio.AssetImage:
		switch ext {
		case ".png":
			return "image/png", false
		case ".jpg", ".jpeg":
			return "image/jpeg", false
		case ".webp":
			return "image/webp", false
		case ".gif":
			return "image/gif", false
		}
	case videostudio.AssetLUT:
		return "text/plain; charset=utf-8", true
	}
	return "application/octet-stream", true
}

func handleVideoStudioMediaFile(s *Server, w http.ResponseWriter, r *http.Request, projectID, assetID string) {
	if r.Method == http.MethodDelete {
		handleVideoStudioMediaDelete(s, w, r, projectID, assetID)
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		writeVideoStudioMethodError(w)
		return
	}
	if !validVideoStudioAssetID(assetID) {
		writeVideoStudioError(w, http.StatusNotFound, "media_not_found", "Media not found.")
		return
	}
	svc, manager, _, ok := videoStudioReadAccess(s, w, r)
	if !ok {
		return
	}
	record, ok := manager.mediaRecord(projectID, assetID)
	if !ok || record.Asset.Kind == "" || !videoStudioMediaPathValid(record.Path, assetID) {
		writeVideoStudioError(w, http.StatusNotFound, "media_not_found", "Media not found.")
		return
	}
	file, entry, _, err := svc.OpenPreviewFile(r.Context(), videoStudioProjectPath(projectID)+"/"+record.Path)
	if err != nil {
		writeVideoStudioError(w, http.StatusNotFound, "media_not_found", "Media not found.")
		return
	}
	defer file.Close()
	safeType, forceAttachment := videoStudioSafeMediaContentType(record.Asset.Kind, record.Asset.Name)
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	w.Header().Set("Content-Type", safeType)
	if forceAttachment {
		safeName := safeVideoStudioFilename(record.Asset.Name)
		w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": safeName}))
	}
	http.ServeContent(w, r, record.Asset.Name, entry.ModTime, file)
}

func handleVideoStudioJobCreate(s *Server, w http.ResponseWriter, r *http.Request, projectID string) {
	if r.Method != http.MethodPost {
		writeVideoStudioMethodError(w)
		return
	}
	if !authenticateDesktopPermission(s, w, r, desktopScopeWrite) {
		return
	}
	admittedConfig := s.ConfigSnapshot()
	cfg, err := normalizeVideoStudioConfigSnapshot(admittedConfig)
	if err != nil {
		writeVideoStudioError(w, 500, "configuration_invalid", "Video Studio configuration is invalid.")
		return
	}
	if !videoStudioEnabled(cfg, w, true) {
		return
	}
	var request videoStudioJobRequest
	var body struct {
		Kind              string            `json:"kind"`
		AssetID           string            `json:"asset_id,omitempty"`
		Prompt            string            `json:"prompt,omitempty"`
		NegativePrompt    string            `json:"negative_prompt,omitempty"`
		DurationSeconds   int               `json:"duration_seconds,omitempty"`
		Resolution        string            `json:"resolution,omitempty"`
		AspectRatio       string            `json:"aspect_ratio,omitempty"`
		FirstFrameAssetID string            `json:"first_frame_asset_id,omitempty"`
		LastFrameAssetID  string            `json:"last_frame_asset_id,omitempty"`
		ReferenceAssetIDs []string          `json:"reference_asset_ids,omitempty"`
		IdempotencyKey    string            `json:"idempotency_key,omitempty"`
		Offset            int               `json:"offset,omitempty"`
		Duration          int               `json:"duration,omitempty"`
		Frame             int               `json:"frame,omitempty"`
		ClipFrame         int               `json:"clip_frame,omitempty"`
		Speed             float64           `json:"speed,omitempty"`
		Purpose           string            `json:"purpose,omitempty"`
		Name              string            `json:"name,omitempty"`
		Range             *videoStudioRange `json:"range,omitempty"`
		Text              string            `json:"text,omitempty"`
		Voice             string            `json:"voice,omitempty"`
		SceneID           string            `json:"scene_id,omitempty"`
		Quality           string            `json:"quality,omitempty"`
		AudioBitrate      string            `json:"audio_bitrate,omitempty"`
		NormalizeAudio    bool              `json:"normalize_audio,omitempty"`
		AudioOnly         bool              `json:"audio_only,omitempty"`
	}
	if err := decodeVideoStudioJSON(w, r, &body, desktopSmallJSONBodyLimit); err != nil {
		writeVideoStudioJSONDecodeError(w, err, "invalid_job", "Job request is invalid.")
		return
	}
	request = videoStudioJobRequest{AssetID: body.AssetID, Prompt: body.Prompt, NegativePrompt: body.NegativePrompt, DurationSeconds: body.DurationSeconds, Resolution: body.Resolution, AspectRatio: body.AspectRatio, FirstFrameAssetID: body.FirstFrameAssetID, LastFrameAssetID: body.LastFrameAssetID, ReferenceAssetIDs: body.ReferenceAssetIDs, IdempotencyKey: body.IdempotencyKey, Offset: body.Offset, Duration: body.Duration, Frame: body.Frame, ClipFrame: body.ClipFrame, Speed: body.Speed, Purpose: body.Purpose, Name: strings.TrimSpace(body.Name), Range: body.Range, Text: body.Text, Voice: strings.TrimSpace(body.Voice), SceneID: strings.TrimSpace(body.SceneID), Quality: strings.ToLower(strings.TrimSpace(body.Quality)), AudioBitrate: strings.ToLower(strings.TrimSpace(body.AudioBitrate)), NormalizeAudio: body.NormalizeAudio, AudioOnly: body.AudioOnly}
	if request.IdempotencyKey == "" {
		request.IdempotencyKey = r.Header.Get("Idempotency-Key")
	}
	key, err := videoStudioIdempotencyKeyValue(request.IdempotencyKey)
	if err != nil {
		writeVideoStudioError(w, http.StatusPreconditionRequired, "idempotency_key_required", "Jobs require an Idempotency-Key header.")
		return
	}
	kind := strings.ToLower(strings.TrimSpace(body.Kind))
	if kind != "render" && kind != "preview" && kind != "probe" && kind != "generate" && kind != "reverse" && kind != "still" && kind != "frame_export" && kind != "duplicate" && kind != "range_render" && kind != "voiceover" {
		writeVideoStudioError(w, http.StatusBadRequest, "invalid_job_kind", "Supported jobs are probe, preview, render, range_render, generate, reverse, still, frame_export, duplicate, and voiceover.")
		return
	}
	if kind != "render" && (request.Quality != "" || request.AudioBitrate != "" || request.NormalizeAudio || request.AudioOnly) {
		writeVideoStudioError(w, http.StatusBadRequest, "invalid_job", "Export quality and audio options apply only to render jobs.")
		return
	}
	if kind == "render" {
		switch request.Quality {
		case "", "draft", "standard", "high", "master":
		default:
			writeVideoStudioError(w, http.StatusBadRequest, "invalid_job", "Render quality must be draft, standard, high, or master.")
			return
		}
		switch request.AudioBitrate {
		case "", "128k", "192k", "256k", "320k":
		default:
			writeVideoStudioError(w, http.StatusBadRequest, "invalid_job", "Audio bitrate must be 128k, 192k, 256k, or 320k.")
			return
		}
	}
	if kind == "generate" && !authenticateDesktopPermission(s, w, r, desktopScopeAdmin) {
		return
	}
	if !checkDesktopOperation(s, w, r, desktopWrite) {
		return
	}
	svc, _, err := s.getDesktopService(r.Context())
	if err != nil {
		writeVideoStudioError(w, http.StatusServiceUnavailable, "desktop_unavailable", "Virtual Desktop storage is unavailable.")
		return
	}
	manager, err := s.videoStudioManager()
	if err != nil {
		writeVideoStudioError(w, 500, "storage_unavailable", "Video Studio storage is unavailable.")
		return
	}
	r = r.WithContext(manager.publicationContext(r.Context(), ""))
	// The voice list is read before the project lock: Piper and Supertonic answer over the network (5 s bound).
	var voiceList videoStudioVoiceList
	if kind == "voiceover" {
		if !tools.TTSReady(cfg, videoStudioPlanTTSRoute) {
			writeVideoStudioError(w, http.StatusConflict, "voiceover_unavailable", "Text to speech is not set up for Video Studio.")
			return
		}
		// Cloud speech bills per use: admin scope, as for generate.
		if videoStudioVoiceoverIsCloud(videoStudioVoiceoverProvider(cfg)) {
			if !authenticateDesktopPermission(s, w, r, desktopScopeAdmin) {
				return
			}
			if s.BudgetTracker != nil && s.BudgetTracker.IsBlocked("tts") {
				writeVideoStudioError(w, http.StatusTooManyRequests, "budget_blocked", "Voice synthesis is blocked by the current budget policy.")
				return
			}
		}
		// Cheap text checks first, so an invalid request never asks piper or supertonic for a list.
		if request.SceneID == "" {
			if status, code, message := videoStudioVoiceoverTextCheck(strings.TrimSpace(request.Text), videoStudioVoiceoverProvider(cfg)); code != "" {
				writeVideoStudioError(w, status, code, message)
				return
			}
		}
		if voiceList = s.videoStudioVoices(r.Context(), cfg); !voiceList.Ready {
			writeVideoStudioError(w, http.StatusConflict, "voiceover_unavailable", "The active speech provider is not ready.")
			return
		}
	}
	var renderPrecondition desktop.FileWritePrecondition
	// A range check renders the saved project like an export, so it binds to the saved ETag the same way.
	if kind == "render" || kind == "range_render" || kind == "frame_export" {
		if strings.TrimSpace(r.Header.Get("If-Match")) == "" {
			writeVideoStudioError(w, http.StatusPreconditionRequired, "precondition_required", "Render requires the current saved project ETag in If-Match.")
			return
		}
		renderPrecondition, err = desktopFilePrecondition(r)
		if err != nil {
			writeVideoStudioFileError(w, err)
			return
		}
	}
	projectLock := manager.projectLock(projectID)
	projectLock.Lock()
	defer projectLock.Unlock()
	project, projectBytes, revision, err := readVideoStudioProject(r.Context(), svc, videoStudioProjectPath(projectID))
	if err != nil {
		writeVideoStudioError(w, http.StatusNotFound, "project_not_found", "Project not found.")
		return
	}
	if renderPrecondition != nil {
		if err := renderPrecondition(desktop.FileWriteState{Exists: true, Data: projectBytes, Version: revision}); err != nil {
			writeVideoStudioFileError(w, err)
			return
		}
	}
	project, err = manager.canonicalizeProject(projectID, project)
	if err != nil {
		writeVideoStudioError(w, http.StatusConflict, "project_asset_invalid", "Project media references could not be verified.")
		return
	}
	if err := videostudio.Validate(project); err != nil {
		writeVideoStudioError(w, http.StatusBadRequest, "invalid_project", "Project timeline exceeds supported editing limits.")
		return
	}
	if body.Range != nil && kind != "render" && kind != "range_render" {
		writeVideoStudioError(w, http.StatusBadRequest, "invalid_job", "Only render and range_render jobs take a range.")
		return
	}
	if kind == "range_render" && body.Range == nil {
		writeVideoStudioError(w, http.StatusBadRequest, "invalid_range", "A range check needs a timeline range.")
		return
	}
	// The renderer ends at the last enabled clip, so a range must lie inside EnabledDuration, not Duration.
	if body.Range != nil && (body.Range.Start < 0 || body.Range.End <= body.Range.Start || body.Range.End > videostudio.EnabledDuration(project)) {
		writeVideoStudioError(w, http.StatusBadRequest, "invalid_range", "The in/out range must lie inside the project.")
		return
	}
	// A range check covers at most MaxRangeRenderSeconds; a longer range is refused, never shortened.
	if kind == "range_render" && body.Range.End-body.Range.Start > videostudio.MaxRangeRenderFrames(videostudio.ProjectRate(project)) {
		writeVideoStudioError(w, http.StatusBadRequest, "range_too_long", "A range check covers at most 60 seconds.")
		return
	}
	if kind == "duplicate" {
		if n := utf8.RuneCountInString(request.Name); n < 1 || n > 120 {
			writeVideoStudioError(w, http.StatusBadRequest, "invalid_job", "A copy needs a name of 1 to 120 characters.")
			return
		}
		if status, code, message := manager.duplicateAdmission(r.Context(), svc, cfg, projectID, project, projectBytes); code != "" {
			writeVideoStudioError(w, status, code, message)
			return
		}
	}
	if kind == "generate" {
		provider := strings.ToLower(cfg.VideoGeneration.ProviderType)
		if !cfg.VideoGeneration.Enabled || cfg.VideoGeneration.APIKey == "" || cfg.VideoGeneration.ProviderType == "" {
			writeVideoStudioError(w, http.StatusConflict, "generation_unavailable", "Video generation is not configured.")
			return
		}
		if s.BudgetTracker != nil && s.BudgetTracker.IsBlocked("video_generation") {
			writeVideoStudioError(w, http.StatusTooManyRequests, "budget_blocked", "Video generation is blocked by the current budget policy.")
			return
		}
		if strings.TrimSpace(request.Prompt) == "" || len([]rune(request.Prompt)) > 4000 {
			writeVideoStudioError(w, http.StatusBadRequest, "invalid_prompt", "Prompt must contain 1 to 4000 characters.")
			return
		}
		if request.DurationSeconds == 0 {
			request.DurationSeconds = cfg.VideoGeneration.DefaultDurationSeconds
			if provider == "agnes" && (request.DurationSeconds < tools.AgnesVideoMinSeconds || request.DurationSeconds > tools.AgnesVideoMaxSeconds) {
				request.DurationSeconds = 6
			}
		}
		if request.DurationSeconds <= 0 {
			request.DurationSeconds = 6
		}
		if request.Resolution == "" && provider != "agnes" {
			request.Resolution = cfg.VideoGeneration.DefaultResolution
		}
		if request.AspectRatio == "" {
			request.AspectRatio = cfg.VideoGeneration.DefaultAspectRatio
		}
		if !containsVideoStudioInt(videoStudioDurationOptions(cfg, request.Resolution, len(request.ReferenceAssetIDs) > 0), request.DurationSeconds) {
			writeVideoStudioError(w, http.StatusBadRequest, "unsupported_duration", "Requested duration is not available for the configured provider and settings.")
			return
		}
		// The capability profile decides the image modes, the same profile plan mode validates against (spec
		// 2026-11-23 §4.1). Manual generation sends at most one first-frame image: last frames and references stay
		// refused even where the profile reports last_frame (MiniMax-Hailuo-02), and providers without first_frame
		// (Agnes) generate from text only.
		profile := videoStudioGenerationProfile(cfg, request.Resolution)
		withImages := request.FirstFrameAssetID != "" || request.LastFrameAssetID != "" || len(request.ReferenceAssetIDs) != 0
		if !profile.FirstFrame && withImages {
			writeVideoStudioError(w, http.StatusBadRequest, "unsupported_image_mode", "This provider accepts text-only generation in Video Studio.")
			return
		}
		if profile.FirstFrame && (request.LastFrameAssetID != "" || len(request.ReferenceAssetIDs) != 0) {
			writeVideoStudioError(w, http.StatusBadRequest, "unsupported_image_mode", "Video Studio currently supports only one first-frame image for this provider.")
			return
		}
		// A provider without durations has no generation mode; the duration check above already refuses it.
		if len(profile.DurationsSeconds) == 0 {
			writeVideoStudioError(w, http.StatusConflict, "generation_unavailable", "The configured provider has no supported Video Studio generation mode.")
			return
		}
		if request.FirstFrameAssetID != "" {
			if !validVideoStudioAssetID(request.FirstFrameAssetID) {
				writeVideoStudioError(w, http.StatusBadRequest, "invalid_image_asset", "Generation images must be imported project assets.")
				return
			}
			record, ok := manager.mediaRecord(projectID, request.FirstFrameAssetID)
			if !ok || record.Asset.Kind != videostudio.AssetImage {
				writeVideoStudioError(w, http.StatusBadRequest, "invalid_image_asset", "Generation images must be imported image assets in this project.")
				return
			}
		}
	}
	if kind == "voiceover" {
		if status, code, message := s.videoStudioVoiceoverAdmission(r.Context(), svc, manager, projectID, &request, voiceList); code != "" {
			writeVideoStudioError(w, status, code, message)
			return
		}
	}
	if kind == "preview" || kind == "probe" {
		if !validVideoStudioAssetID(request.AssetID) {
			writeVideoStudioError(w, http.StatusBadRequest, "invalid_asset_id", "A project asset_id is required.")
			return
		}
		record, ok := manager.mediaRecord(projectID, request.AssetID)
		if !ok {
			writeVideoStudioError(w, http.StatusNotFound, "media_not_found", "Project media was not found.")
			return
		}
		if kind == "preview" && record.Asset.Kind != videostudio.AssetVideo {
			writeVideoStudioError(w, http.StatusBadRequest, "preview_requires_video", "Previews are available for video assets.")
			return
		}
	}
	if kind == "reverse" || kind == "still" {
		if !validVideoStudioAssetID(request.AssetID) {
			writeVideoStudioError(w, http.StatusBadRequest, "invalid_asset_id", "A project asset_id is required.")
			return
		}
		record, ok := manager.mediaRecord(projectID, request.AssetID)
		if !ok {
			writeVideoStudioError(w, http.StatusNotFound, "media_not_found", "Project media was not found.")
			return
		}
		if record.Asset.Kind != videostudio.AssetVideo {
			writeVideoStudioError(w, http.StatusBadRequest, "derive_requires_video", "Reverse and frame capture need a video asset.")
			return
		}
		rate := videostudio.ProjectRate(project)
		asset := videoStudioAssetAtRate(record.Asset, rate)
		if kind == "reverse" {
			// Written as a difference so a huge offset cannot overflow past the check.
			if request.Duration < 1 || request.Offset < 0 || request.Offset > asset.DurationFrames-request.Duration {
				writeVideoStudioError(w, http.StatusBadRequest, "invalid_range", "The source range is outside the media.")
				return
			}
			if request.Duration > videostudio.MaxReverseFrames(rate) {
				writeVideoStudioError(w, http.StatusBadRequest, "reverse_range_too_long", "Reverse works on up to 5 minutes at a time.")
				return
			}
			if !validVideoStudioDerivedName(request.Name) {
				writeVideoStudioError(w, http.StatusBadRequest, "invalid_job", "The name of the reversed media is not valid.")
				return
			}
		} else {
			if request.Frame < 0 || request.Frame >= asset.DurationFrames || !validVideoStudioStillPosition(request) {
				writeVideoStudioError(w, http.StatusBadRequest, "invalid_range", "The frame is outside the media.")
				return
			}
			if request.Purpose != "freeze" && request.Purpose != "export" {
				writeVideoStudioError(w, http.StatusBadRequest, "invalid_purpose", "Frame purpose must be freeze or export.")
				return
			}
		}
	}
	if kind == "frame_export" {
		enabled := videostudio.EnabledDuration(project)
		if enabled <= 0 || request.Frame < 0 || request.Frame >= enabled {
			writeVideoStudioError(w, http.StatusBadRequest, "invalid_range", "The frame is outside the timeline.")
			return
		}
	}
	work := &videoStudioWork{project: project, revision: revision, request: request}
	work.admittedConfig = admittedConfig
	work.admittedEpoch = manager.admissionEpoch()
	work.voiceProvider = voiceList.Provider
	if kind == "probe" {
		record, _ := manager.mediaRecord(projectID, request.AssetID)
		work.assetID, work.mediaPath = request.AssetID, record.Path
	}
	keyFree := request
	keyFree.IdempotencyKey = ""
	fingerprintRevision := ""
	if kind == "render" || kind == "range_render" || kind == "duplicate" || kind == "frame_export" {
		fingerprintRevision = revision
	}
	canonicalRequest, _ := json.Marshal(struct {
		Kind     string                `json:"kind"`
		Revision string                `json:"revision,omitempty"`
		Request  videoStudioJobRequest `json:"request"`
	}{kind, fingerprintRevision, keyFree})
	fingerprint := videoStudioHash(string(canonicalRequest))
	job, _, err := manager.enqueue(projectID, kind, fingerprint, key, work)
	if err != nil {
		writeVideoStudioEnqueueError(w, err)
		return
	}
	writeVideoStudioJSON(w, http.StatusAccepted, map[string]interface{}{"job": job})
}

func handleVideoStudioJobList(s *Server, w http.ResponseWriter, r *http.Request, projectID string) {
	if r.Method != http.MethodGet {
		writeVideoStudioMethodError(w)
		return
	}
	_, manager, _, ok := videoStudioReadAccess(s, w, r)
	if !ok {
		return
	}
	if projectID == "" {
		projectID = r.URL.Query().Get("project_id")
	}
	if projectID != "" && !validVideoStudioProjectID(projectID) {
		writeVideoStudioError(w, http.StatusBadRequest, "invalid_project_id", "Project id is invalid.")
		return
	}
	jobs := make([]*videoStudioJob, 0)
	if projectID == "" {
		manager.mu.Lock()
		for _, job := range manager.jobs {
			copyJob := *job
			if job.Artifact != nil {
				artifact := *job.Artifact
				artifact.privatePath = ""
				copyJob.Artifact = &artifact
			}
			jobs = append(jobs, &copyJob)
		}
		manager.mu.Unlock()
		sort.Slice(jobs, func(i, j int) bool { return jobs[i].CreatedAt.After(jobs[j].CreatedAt) })
	} else {
		jobs = manager.jobsForProject(projectID)
	}
	writeVideoStudioJSON(w, http.StatusOK, map[string]interface{}{"jobs": jobs})
}

func handleVideoStudioJobGet(s *Server, w http.ResponseWriter, r *http.Request, id string) {
	if r.Method != http.MethodGet {
		writeVideoStudioMethodError(w)
		return
	}
	_, manager, _, ok := videoStudioReadAccess(s, w, r)
	if !ok {
		return
	}
	job := manager.job(id)
	if job == nil {
		writeVideoStudioError(w, http.StatusNotFound, "job_not_found", "Job not found.")
		return
	}
	writeVideoStudioJSON(w, http.StatusOK, job)
}

func handleVideoStudioJobCancel(s *Server, w http.ResponseWriter, r *http.Request, id string) {
	if r.Method != http.MethodPost {
		writeVideoStudioMethodError(w)
		return
	}
	if !requireDesktopOperation(s, w, r, desktopScopeWrite, desktopStop) {
		return
	}
	cfg, err := normalizedVideoStudioConfig(s)
	if err != nil {
		writeVideoStudioError(w, 500, "configuration_invalid", "Video Studio configuration is invalid.")
		return
	}
	s.videoStudioMu.Lock()
	existing := s.videoStudio
	s.videoStudioMu.Unlock()
	if !cfg.VideoStudio.Enabled && existing == nil {
		writeVideoStudioError(w, http.StatusNotFound, "job_not_found", "Job not found.")
		return
	}
	manager, err := s.videoStudioManager()
	if err != nil {
		writeVideoStudioError(w, 500, "storage_unavailable", "Video Studio storage is unavailable.")
		return
	}
	job := manager.job(id)
	if job == nil {
		writeVideoStudioError(w, http.StatusNotFound, "job_not_found", "Job not found.")
		return
	}
	cancelled := manager.cancelJob(id)
	job = manager.job(id)
	if job == nil {
		writeVideoStudioError(w, http.StatusNotFound, "job_not_found", "Job not found.")
		return
	}
	if !cancelled {
		// Already ended, or its output is already published and it is finishing.
		writeVideoStudioJSON(w, http.StatusConflict, map[string]interface{}{
			"error": "job_finished", "code": "job_finished",
			"message": "The job already finished or is saving its result and can no longer be cancelled.",
			"job":     job,
		})
		return
	}
	writeVideoStudioJSON(w, http.StatusOK, map[string]interface{}{"job": job})
}

func handleVideoStudioPreviewFile(s *Server, w http.ResponseWriter, r *http.Request, projectID, jobID string) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		writeVideoStudioMethodError(w)
		return
	}
	if !validVideoStudioProjectID(jobID) {
		writeVideoStudioError(w, http.StatusNotFound, "preview_not_found", "Preview not found.")
		return
	}
	_, manager, _, ok := videoStudioReadAccess(s, w, r)
	if !ok {
		return
	}
	job := manager.job(jobID)
	// Proxies (preview) and range checks (range_render) keep their file in the project's preview folder.
	if job == nil || job.ProjectID != projectID || (job.Kind != "preview" && job.Kind != "range_render") || job.Status != "succeeded" || job.Artifact == nil {
		writeVideoStudioError(w, http.StatusNotFound, "preview_not_found", "Preview not found.")
		return
	}
	name := "preview.mp4"
	if job.Kind == "range_render" {
		name = "range.mp4"
	}
	path := filepath.Join(manager.previewDir, projectID, jobID+".mp4")
	serveVideoStudioLocalFile(w, r, path, "video/mp4", name)
}

func handleVideoStudioExportFile(s *Server, w http.ResponseWriter, r *http.Request, projectID, filename string) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		writeVideoStudioMethodError(w)
		return
	}
	suffix, kind := ".mp4", "render"
	if strings.HasSuffix(filename, ".png") {
		suffix, kind = ".png", "still"
	} else if strings.HasSuffix(filename, ".m4a") {
		suffix = ".m4a" // a sound-only render
	}
	if !strings.HasSuffix(filename, suffix) || !validVideoStudioProjectID(strings.TrimSuffix(filename, suffix)) {
		writeVideoStudioError(w, http.StatusNotFound, "export_not_found", "Export not found.")
		return
	}
	_, manager, _, ok := videoStudioReadAccess(s, w, r)
	if !ok {
		return
	}
	jobID := strings.TrimSuffix(filename, suffix)
	job := manager.job(jobID)
	if job == nil || job.ProjectID != projectID || job.Kind != kind || job.Status != "succeeded" || job.Artifact == nil || job.Artifact.Path != "exports/"+filename {
		writeVideoStudioError(w, http.StatusNotFound, "export_not_found", "Export not found.")
		return
	}
	svc, _, err := s.getDesktopService(r.Context())
	if err != nil {
		writeVideoStudioError(w, 503, "desktop_unavailable", "Virtual Desktop storage is unavailable.")
		return
	}
	exportType := "video/mp4"
	if suffix == ".png" {
		exportType = "image/png"
	} else if suffix == ".m4a" {
		exportType = "audio/mp4"
	}
	file, entry, _, err := svc.OpenPreviewFile(r.Context(), videoStudioProjectPath(projectID)+"/"+job.Artifact.Path)
	if err != nil {
		writeVideoStudioError(w, http.StatusNotFound, "export_not_found", "Export not found.")
		return
	}
	defer file.Close()
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	w.Header().Set("Content-Type", exportType)
	http.ServeContent(w, r, job.Artifact.Name, entry.ModTime, file)
}

func serveVideoStudioLocalFile(w http.ResponseWriter, r *http.Request, path, contentType, name string) {
	root, err := os.OpenRoot(filepath.Dir(path))
	if err != nil {
		writeVideoStudioError(w, http.StatusNotFound, "preview_not_found", "Preview not found.")
		return
	}
	defer root.Close()
	file, err := root.Open(filepath.Base(path))
	if err != nil {
		writeVideoStudioError(w, http.StatusNotFound, "preview_not_found", "Preview not found.")
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || info.Mode()&os.ModeSymlink != 0 || !info.Mode().IsRegular() {
		writeVideoStudioError(w, http.StatusNotFound, "preview_not_found", "Preview not found.")
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	w.Header().Set("Content-Type", contentType)
	http.ServeContent(w, r, name, info.ModTime(), file)
}

func videoStudioReadAccess(s *Server, w http.ResponseWriter, r *http.Request) (*desktop.Service, *videoStudioManager, *config.Config, bool) {
	if !requireDesktopOperation(s, w, r, desktopScopeRead, desktopRead) {
		return nil, nil, nil, false
	}
	cfg, err := normalizedVideoStudioConfig(s)
	if err != nil {
		writeVideoStudioError(w, 500, "configuration_invalid", "Video Studio configuration is invalid.")
		return nil, nil, nil, false
	}
	if !videoStudioEnabled(cfg, w, false) {
		return nil, nil, nil, false
	}
	svc, _, err := s.getDesktopService(r.Context())
	if err != nil {
		writeVideoStudioError(w, 503, "desktop_unavailable", "Virtual Desktop storage is unavailable.")
		return nil, nil, nil, false
	}
	manager, err := s.videoStudioManager()
	if err != nil {
		writeVideoStudioError(w, 500, "storage_unavailable", "Video Studio storage is unavailable.")
		return nil, nil, nil, false
	}
	return svc, manager, cfg, true
}

func videoStudioMutationAccess(s *Server, w http.ResponseWriter, r *http.Request, scope string) (*desktop.Service, *videoStudioManager, *config.Config, bool) {
	if !requireDesktopOperation(s, w, r, scope, desktopWrite) {
		return nil, nil, nil, false
	}
	cfg, err := normalizedVideoStudioConfig(s)
	if err != nil {
		writeVideoStudioError(w, 500, "configuration_invalid", "Video Studio configuration is invalid.")
		return nil, nil, nil, false
	}
	if !videoStudioEnabled(cfg, w, true) {
		return nil, nil, nil, false
	}
	svc, _, err := s.getDesktopService(r.Context())
	if err != nil {
		writeVideoStudioError(w, 503, "desktop_unavailable", "Virtual Desktop storage is unavailable.")
		return nil, nil, nil, false
	}
	manager, err := s.videoStudioManager()
	if err != nil {
		writeVideoStudioError(w, 500, "storage_unavailable", "Video Studio storage is unavailable.")
		return nil, nil, nil, false
	}
	*r = *r.WithContext(manager.publicationContext(r.Context(), ""))
	return svc, manager, cfg, true
}

func videoStudioEnabled(cfg *config.Config, w http.ResponseWriter, mutation bool) bool {
	if !cfg.VideoStudio.Enabled {
		writeVideoStudioError(w, http.StatusServiceUnavailable, "video_studio_disabled", "Video Studio is disabled in configuration.")
		return false
	}
	if !cfg.VirtualDesktop.Enabled {
		writeVideoStudioError(w, http.StatusServiceUnavailable, "desktop_disabled", "Virtual Desktop is disabled in configuration.")
		return false
	}
	if mutation && cfg.VideoStudio.ReadOnly {
		writeDesktopPolicyError(w, "video_studio_readonly", "Video Studio is read-only.")
		return false
	}
	return true
}

func videoStudioIdempotencyKey(r *http.Request) (string, error) {
	return videoStudioIdempotencyKeyValue(r.Header.Get("Idempotency-Key"))
}
func videoStudioIdempotencyKeyValue(value string) (string, error) {
	value = strings.TrimSpace(value)
	if value == "" || len(value) > 128 || strings.ContainsAny(value, "\r\n\x00") {
		return "", fmt.Errorf("idempotency key is required")
	}
	return value, nil
}

func decodeVideoStudioJSON(w http.ResponseWriter, r *http.Request, dst interface{}, maxBytes int64) error {
	if maxBytes <= 0 {
		maxBytes = videoStudioJSONLimit
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dst); err != nil {
		return err
	}
	var extra interface{}
	if err := decoder.Decode(&extra); err != io.EOF {
		return fmt.Errorf("unexpected trailing JSON")
	}
	return nil
}

func containsVideoStudioInt(values []int, target int) bool {
	for _, value := range values {
		if value == target {
			return true
		}
	}
	return false
}

func writeVideoStudioEnqueueError(w http.ResponseWriter, err error) {
	switch err.Error() {
	case "asset_count_limit":
		writeVideoStudioError(w, http.StatusRequestEntityTooLarge, "asset_count_limit", "Project already contains the maximum number of media assets.")
	case "idempotency_conflict":
		writeVideoStudioError(w, http.StatusConflict, "idempotency_conflict", "Idempotency-Key is already bound to a different request.")
	case "video_studio_queue_full":
		writeVideoStudioError(w, http.StatusTooManyRequests, "job_queue_full", "Video Studio is busy. Try again later.")
	case "video_studio_shutdown":
		writeVideoStudioError(w, http.StatusServiceUnavailable, "video_studio_shutdown", "Video Studio is shutting down.")
	case "configuration_changed":
		writeVideoStudioError(w, http.StatusConflict, "configuration_changed", "Video Studio configuration changed before the job was queued.")
	default:
		writeVideoStudioError(w, http.StatusInternalServerError, "job_enqueue_failed", "Video Studio job could not be queued.")
	}
}

func writeVideoStudioDeleteError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, os.ErrNotExist):
		writeVideoStudioError(w, http.StatusNotFound, "project_not_found", "Project not found.")
	case videoStudioPublicationRevoked(r, err):
		writeVideoStudioError(w, http.StatusConflict, "configuration_changed", "Video Studio configuration changed before the project was deleted.")
	default:
		writeVideoStudioError(w, http.StatusInternalServerError, "project_delete_failed", "Project could not be deleted.")
	}
}

// videoStudioPublicationRevoked reports a write refused by a publication gate
// (configuration change, read-only, shutdown) while the request is still alive.
func videoStudioPublicationRevoked(r *http.Request, err error) bool {
	return errors.Is(err, context.Canceled) && r.Context().Err() == nil
}

// videoStudioUploadSource counts what an upload stream delivered and keeps its
// first read error, so a failed write can be attributed to the size limit, the
// client or the storage.
type videoStudioUploadSource struct {
	reader io.Reader
	read   int64
	err    error
}

func (s *videoStudioUploadSource) Read(p []byte) (int, error) {
	n, err := s.reader.Read(p)
	s.read += int64(n)
	if err != nil && err != io.EOF && s.err == nil {
		s.err = err
	}
	return n, err
}

// writeVideoStudioUploadError answers 413 only for real size limits; a broken
// client stream is 400, a revoked publication 409 and anything else 500.
func writeVideoStudioUploadError(w http.ResponseWriter, r *http.Request, err error, source *videoStudioUploadSource, limit, assetLimit int64, clientStream bool) {
	var bodyLimit *http.MaxBytesError
	switch {
	case errors.As(source.err, &bodyLimit) || source.read > limit:
		if limit < assetLimit {
			writeVideoStudioError(w, http.StatusRequestEntityTooLarge, "project_size_limit", "Media file exceeds the remaining project storage limit.")
			return
		}
		writeVideoStudioError(w, http.StatusRequestEntityTooLarge, "asset_size_limit", "Media file exceeds the configured asset limit.")
	case clientStream && (source.err != nil || r.Context().Err() != nil):
		writeVideoStudioError(w, http.StatusBadRequest, "media_upload_failed", "The upload was interrupted or could not be read.")
	case videoStudioPublicationRevoked(r, err):
		writeVideoStudioError(w, http.StatusConflict, "configuration_changed", "Video Studio configuration changed before the import completed.")
	default:
		writeVideoStudioError(w, http.StatusInternalServerError, "media_store_failed", "Media file could not be stored.")
	}
}

func writeVideoStudioFileError(w http.ResponseWriter, err error) {
	var conflict *desktopFileConflict
	if errors.As(err, &conflict) {
		if conflict.Code == "file_precondition_required" {
			writeVideoStudioError(w, http.StatusPreconditionRequired, "precondition_required", "Current project version is required.")
			return
		}
		writeDesktopFileError(w, err)
		return
	}
	writeVideoStudioError(w, http.StatusBadRequest, "project_save_failed", "Project could not be saved.")
}

func writeVideoStudioMethodError(w http.ResponseWriter) {
	w.Header().Set("Allow", "GET, HEAD, POST, PUT, DELETE")
	writeVideoStudioError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method is not allowed for this endpoint.")
}

func writeVideoStudioJSONDecodeError(w http.ResponseWriter, err error, code, message string) bool {
	var maxErr *http.MaxBytesError
	if errors.As(err, &maxErr) {
		writeVideoStudioError(w, http.StatusRequestEntityTooLarge, "request_too_large", "Request body exceeds the allowed size limit.")
		return true
	}
	writeVideoStudioError(w, http.StatusBadRequest, code, message)
	return true
}

func writeVideoStudioJSON(w http.ResponseWriter, status int, payload interface{}) {
	data, err := json.Marshal(payload)
	if err != nil {
		writeVideoStudioError(w, http.StatusInternalServerError, "encode_failed", "Response could not be encoded.")
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(data)
}

func writeVideoStudioError(w http.ResponseWriter, status int, code, message string) {
	data, _ := json.Marshal(map[string]string{"error": code, "code": code, "message": message})
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(data)
}

// writeVideoStudioErrorFields writes an error body like writeVideoStudioError, with extra keys (plan 2c: "field" of a
// project validation error, "line" of an invalid LUT). Extra keys never replace error, code or message.
func writeVideoStudioErrorFields(w http.ResponseWriter, status int, code, message string, extra map[string]any) {
	body := make(map[string]any, len(extra)+3)
	for key, value := range extra {
		body[key] = value
	}
	body["error"], body["code"], body["message"] = code, code, message
	data, err := json.Marshal(body)
	if err != nil {
		writeVideoStudioError(w, status, code, message)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(data)
}
