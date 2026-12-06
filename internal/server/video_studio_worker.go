package server

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	stdimage "image"
	_ "image/gif"
	_ "image/jpeg"
	png "image/png"
	"io"
	"net/http/httptrace"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/fileutil"
	"aurago/internal/tools"
	"aurago/internal/videostudio"
	_ "golang.org/x/image/webp"
)

func (m *videoStudioManager) process(ctx context.Context, job *videoStudioJob, work *videoStudioWork, cfg *config.Config) (*videoStudioArtifact, map[string]interface{}, error) {
	svc, _, err := m.server.getDesktopService(ctx)
	if err != nil {
		return nil, nil, err
	}
	if cfg == nil {
		return nil, nil, fmt.Errorf("configuration unavailable")
	}
	if work.kind == "probe" {
		return m.processProbe(ctx, svc, job, work, cfg)
	}
	if work.kind == "preview" {
		return m.processPreview(ctx, svc, job, work, cfg)
	}
	if work.kind == "render" {
		return m.processRender(ctx, svc, job, work, cfg)
	}
	if work.kind == "reverse" {
		return m.processReverse(ctx, svc, job, work, cfg)
	}
	if work.kind == "still" {
		return m.processStill(ctx, svc, job, work, cfg)
	}
	if work.kind == "frame_export" {
		return m.processFrameExport(ctx, svc, job, work, cfg)
	}
	if work.kind == "duplicate" {
		return m.processDuplicate(ctx, svc, job, work, cfg)
	}
	if work.kind == "range_render" {
		return m.processRangeRender(ctx, svc, job, work, cfg)
	}
	if work.kind == "generate" {
		return m.processGenerate(ctx, svc, job, work, cfg)
	}
	if work.kind == "voiceover" {
		return m.processVoiceover(ctx, svc, job, work, cfg)
	}
	return nil, nil, fmt.Errorf("unsupported video studio job")
}

func (m *videoStudioManager) processProbe(ctx context.Context, svc *desktop.Service, job *videoStudioJob, work *videoStudioWork, cfg *config.Config) (*videoStudioArtifact, map[string]interface{}, error) {
	record, ok := m.mediaRecord(work.projectID, work.assetID)
	if !ok || record.Path != work.mediaPath {
		return nil, nil, fmt.Errorf("import record is unavailable")
	}
	stageDir, cleanup, err := m.newStageDir(job.ID)
	if err != nil {
		return nil, nil, err
	}
	defer cleanup()
	staged, err := m.stageAsset(ctx, svc, cfg, record, stageDir, 0)
	if err != nil {
		return nil, nil, err
	}
	// A .cube import was parsed before it was stored. The staged copy is parsed again here, without FFmpeg, and becomes
	// a lut asset {kind, lut_size, size_bytes} (index §4.20). attachPoster leaves it alone: only video and image have
	// posters.
	var asset videostudio.Asset
	if videostudio.IsLUTFileName(record.Asset.Name) {
		asset, err = videostudio.InspectLUTFile(staged)
	} else {
		asset, err = videostudio.Probe(ctx, cfg.VideoStudio.FFmpegPath, staged)
	}
	if err != nil {
		if ctx.Err() == nil && !errors.Is(err, context.Canceled) && !errors.Is(err, context.DeadlineExceeded) {
			cleanupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
			lock := m.projectLock(work.projectID)
			lock.Lock()
			_ = svc.DeletePath(m.stagingContext(cleanupCtx, ""), videoStudioProjectPath(work.projectID)+"/"+work.mediaPath, desktop.SourceUser)
			_ = m.removeMedia(work.projectID, work.assetID)
			lock.Unlock()
			cancel()
		}
		return nil, nil, err
	}
	asset.ID, asset.Name, asset.Path, asset.Folder = record.Asset.ID, record.Asset.Name, record.Path, record.Asset.Folder
	m.attachPoster(m.stagingContext(ctx, job.ID), svc, cfg, work.projectID, stageDir, staged, &asset)
	record.Asset = asset
	record.CreatedAt = time.Now().UTC()
	if err := m.recordMedia(record); err != nil {
		m.discardPoster(ctx, svc, work.projectID, asset)
		return nil, nil, err
	}
	saved, err := m.mergeProjectAsset(ctx, svc, cfg, work.projectID, asset)
	if err != nil {
		m.discardPoster(ctx, svc, work.projectID, asset)
		return nil, nil, err
	}
	return nil, map[string]interface{}{"asset": saved}, nil
}

func (m *videoStudioManager) processPreview(ctx context.Context, svc *desktop.Service, job *videoStudioJob, work *videoStudioWork, cfg *config.Config) (*videoStudioArtifact, map[string]interface{}, error) {
	record, ok := m.mediaRecord(work.projectID, work.request.AssetID)
	if !ok {
		return nil, nil, fmt.Errorf("asset is unavailable")
	}
	if record.Asset.Kind != videostudio.AssetVideo {
		return nil, nil, fmt.Errorf("previews require video assets")
	}
	stageDir, cleanup, err := m.newStageDir(job.ID)
	if err != nil {
		return nil, nil, err
	}
	defer cleanup()
	staged, err := m.stageAsset(ctx, svc, cfg, record, stageDir, 0)
	if err != nil {
		return nil, nil, err
	}
	previewDir := filepath.Join(m.previewDir, job.ProjectID)
	if err := os.MkdirAll(previewDir, 0o700); err != nil {
		return nil, nil, err
	}
	_ = os.Chmod(previewDir, 0o700)
	output := filepath.Join(stageDir, "preview.mp4")
	if err := videostudio.PreparePreviewWith(ctx, cfg.VideoStudio.FFmpegPath, staged, output, videoStudioEncoder(ctx, cfg).Encoder); err != nil {
		_ = os.Remove(output)
		return nil, nil, err
	}
	info, err := os.Stat(output)
	if err != nil || !info.Mode().IsRegular() || info.Size() <= 0 || info.Size() > videostudio.MaxPreviewBytes {
		_ = os.Remove(output)
		return nil, nil, fmt.Errorf("preview output is unavailable or exceeds 2 GiB")
	}
	projectLock := m.projectLock(job.ProjectID)
	projectLock.Lock()
	defer projectLock.Unlock()
	projectBytes, previewBytes, err := m.projectStorageUsage(ctx, svc, job.ProjectID)
	if err != nil {
		return nil, nil, err
	}
	oldJobs := m.previewJobIDs(job.ProjectID, record.Asset.ID, job.ID)
	var oldBytes int64
	oldPaths := make([]string, 0, len(oldJobs))
	for _, oldID := range oldJobs {
		oldPath := filepath.Join(previewDir, oldID+".mp4")
		oldInfo, statErr := os.Lstat(oldPath)
		if os.IsNotExist(statErr) {
			continue
		}
		if statErr != nil || !oldInfo.Mode().IsRegular() {
			return nil, nil, fmt.Errorf("cached preview is not a regular file")
		}
		oldBytes += oldInfo.Size()
		oldPaths = append(oldPaths, oldPath)
	}
	maxProject := int64(cfg.VideoStudio.MaxProjectSizeMB) << 20
	if projectBytes > maxProject || previewBytes < oldBytes || info.Size() > maxProject-projectBytes || previewBytes-oldBytes > maxProject-projectBytes-info.Size() {
		return nil, nil, errVideoStudioProjectSizeLimit
	}
	if err := os.MkdirAll(previewDir, 0o700); err != nil {
		return nil, nil, err
	}
	finalPath := filepath.Join(previewDir, job.ID+".mp4")
	if _, statErr := os.Lstat(finalPath); !os.IsNotExist(statErr) {
		return nil, nil, fmt.Errorf("preview already exists")
	}
	if err := fileutil.PublishContext(ctx, func() error {
		if err := os.Rename(output, finalPath); err != nil {
			return err
		}
		for _, oldPath := range oldPaths {
			if err := os.Remove(oldPath); err != nil && !os.IsNotExist(err) {
				_ = os.Remove(finalPath)
				return err
			}
		}
		return nil
	}); err != nil {
		return nil, nil, err
	}
	m.expirePreviewJobs(job.ProjectID, record.Asset.ID, oldJobs)
	artifact := &videoStudioArtifact{Name: "preview.mp4", DownloadURL: fmt.Sprintf("/api/desktop/video-studio/projects/%s/previews/%s", job.ProjectID, job.ID), Size: info.Size()}
	return artifact, map[string]interface{}{"asset_id": record.Asset.ID}, nil
}

func videoStudioPrivateTreeSize(root string) (int64, error) {
	entries, err := os.ReadDir(root)
	if os.IsNotExist(err) {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	var total int64
	for _, entry := range entries {
		path := filepath.Join(root, entry.Name())
		info, err := os.Lstat(path)
		if err != nil {
			return 0, err
		}
		if info.IsDir() {
			size, err := videoStudioPrivateTreeSize(path)
			if err != nil {
				return 0, err
			}
			if size > int64(^uint64(0)>>1)-total {
				return 0, fmt.Errorf("preview cache size overflows")
			}
			total += size
		} else if info.Mode().IsRegular() {
			if info.Size() > int64(^uint64(0)>>1)-total {
				return 0, fmt.Errorf("preview cache size overflows")
			}
			total += info.Size()
		} else {
			return 0, fmt.Errorf("preview cache contains a non-regular file")
		}
	}
	return total, nil
}

func (m *videoStudioManager) processRender(ctx context.Context, svc *desktop.Service, job *videoStudioJob, work *videoStudioWork, cfg *config.Config) (*videoStudioArtifact, map[string]interface{}, error) {
	stageDir, cleanup, err := m.newStageDir(job.ID)
	if err != nil {
		return nil, nil, err
	}
	defer cleanup()
	paths, err := m.stageRenderAssets(ctx, svc, cfg, job.ProjectID, work.project, stageDir)
	if err != nil {
		return nil, nil, err
	}
	exportLimit := int64(cfg.VideoStudio.MaxExportSizeMB) << 20
	maxProject := int64(cfg.VideoStudio.MaxProjectSizeMB) << 20
	usedBefore, err := m.projectStorageSize(ctx, svc, job.ProjectID)
	if err != nil {
		return nil, nil, err
	}
	if maxProject-usedBefore <= 0 {
		return nil, nil, errVideoStudioProjectSizeLimit
	}
	ext := ".mp4"
	if work.request.AudioOnly {
		ext = ".m4a"
	}
	output := filepath.Join(stageDir, "render"+ext)
	encoder := videoStudioEncoder(ctx, cfg)
	fallback := false
	// A range export renders [start, end) of the timeline; 0, 0 renders the whole project.
	start, end := 0, 0
	if work.request.Range != nil {
		start, end = work.request.Range.Start, work.request.Range.End
	}
	// Exports keep the project canvas; the result reports the size that was rendered (index §4.15).
	width, height := work.project.Width, work.project.Height
	err = videostudio.RenderWithOptions(ctx, videostudio.RenderOptions{
		FFmpegPath: cfg.VideoStudio.FFmpegPath, Project: work.project, AssetPaths: paths, Output: output,
		Width: width, Height: height,
		MaxOutputBytes:    min64(exportLimit, maxProject-usedBefore),
		Encoder:           encoder.Encoder,
		Quality:           work.request.Quality,
		AudioBitrate:      work.request.AudioBitrate,
		NormalizeAudio:    work.request.NormalizeAudio,
		AudioOnly:         work.request.AudioOnly,
		OnEncoderFallback: func(error) { fallback = true; invalidateVideoStudioEncoder() },
		Progress:          func(progress float64) { m.updateProgress(job.ID, progress) },
		Start:             start,
		End:               end,
	})
	if err != nil {
		_ = os.Remove(output)
		return nil, nil, videoStudioRenderLimitError(err, exportLimit, maxProject-usedBefore)
	}
	info, err := os.Stat(output)
	if err != nil || !info.Mode().IsRegular() {
		_ = os.Remove(output)
		return nil, nil, fmt.Errorf("render output is unavailable")
	}
	projectPath := videoStudioProjectPath(job.ProjectID)
	projectLock := m.projectLock(job.ProjectID)
	projectLock.Lock()
	defer projectLock.Unlock()
	used, err := m.projectStorageSize(ctx, svc, job.ProjectID)
	if err != nil {
		return nil, nil, err
	}
	remaining := maxProject - used
	if remaining <= 0 {
		return nil, nil, errVideoStudioProjectSizeLimit
	}
	maxOutput := min64(remaining, exportLimit)
	if info.Size() > maxOutput {
		return nil, nil, errVideoStudioProjectSizeLimit
	}
	file, err := os.Open(output)
	if err != nil {
		return nil, nil, err
	}
	exportPath := projectPath + "/exports/" + job.ID + ext
	_, err = svc.WriteFileStreamConditional(ctx, exportPath, file, info.Size(), desktop.SourceUser, nil)
	_ = file.Close()
	if err != nil {
		return nil, nil, err
	}
	artifact := &videoStudioArtifact{Name: job.ID + ext, Path: "exports/" + job.ID + ext, DownloadURL: fmt.Sprintf("/api/desktop/video-studio/projects/%s/exports/%s%s", job.ProjectID, job.ID, ext), Size: info.Size()}
	encoderName := encoder.Name
	if fallback {
		encoderName = videostudio.CodecX264
	}
	frames := videostudio.EnabledDuration(work.project)
	if work.request.Range != nil {
		frames = end - start
	}
	result := map[string]interface{}{"duration_frames": frames, "width": width, "height": height,
		"encoder": encoderName, "encoder_fallback": fallback}
	if work.request.AudioOnly {
		result["audio_only"] = true
	}
	if work.request.Quality != "" {
		result["quality"] = work.request.Quality
	}
	if work.request.AudioBitrate != "" {
		result["audio_bitrate"] = work.request.AudioBitrate
	}
	if work.request.NormalizeAudio {
		result["normalize_audio"] = true
	}
	if work.request.Range != nil {
		result["range"] = map[string]int{"start": start, "end": end}
	}
	return artifact, result, nil
}

// stageRenderAssets checks that the admitted project still validates and lists only media imported into the project,
// then stages the media a render reads (videoStudioRenderAssetIDs) into stageDir. It returns asset id -> staged path.
// Exports and range checks share it.
func (m *videoStudioManager) stageRenderAssets(ctx context.Context, svc *desktop.Service, cfg *config.Config, projectID string, project videostudio.Project, stageDir string) (map[string]string, error) {
	if err := validateVideoStudioProject(project); err != nil {
		return nil, err
	}
	assets := m.canonicalProjectAssets(projectID, project.Assets)
	if len(assets) != len(project.Assets) {
		return nil, fmt.Errorf("project references untrusted media")
	}
	active := videoStudioRenderAssetIDs(project)
	paths := make(map[string]string, len(assets))
	var stagedTotal int64
	for _, asset := range project.Assets {
		if _, used := active[asset.ID]; !used {
			continue
		}
		staged, size, err := m.stageAssetSized(ctx, svc, cfg, assets[asset.ID], stageDir, stagedTotal)
		if err != nil {
			return nil, err
		}
		stagedTotal += size
		paths[asset.ID] = staged
	}
	return paths, nil
}

// processRangeRender renders a timeline range through the export pipeline at RangeRenderSize ("render range exactly",
// index §4.15) with the configured encoder and its libx264 fallback. The result is a temporary file in the project's
// preview folder: it counts toward the project quota, replaces the project's previous range render, and is removed with
// the project or when its job is trimmed. It is never written to exports/.
func (m *videoStudioManager) processRangeRender(ctx context.Context, svc *desktop.Service, job *videoStudioJob, work *videoStudioWork, cfg *config.Config) (*videoStudioArtifact, map[string]interface{}, error) {
	if work.request.Range == nil {
		return nil, nil, fmt.Errorf("range render needs a range")
	}
	start, end := work.request.Range.Start, work.request.Range.End
	if start < 0 || end <= start || end > videostudio.EnabledDuration(work.project) || end-start > videostudio.MaxRangeRenderFrames(videostudio.ProjectRate(work.project)) {
		return nil, nil, fmt.Errorf("range render range is outside the admitted bounds")
	}
	stageDir, cleanup, err := m.newStageDir(job.ID)
	if err != nil {
		return nil, nil, err
	}
	defer cleanup()
	paths, err := m.stageRenderAssets(ctx, svc, cfg, job.ProjectID, work.project, stageDir)
	if err != nil {
		return nil, nil, err
	}
	previewDir := filepath.Join(m.previewDir, job.ProjectID)
	exportLimit := int64(cfg.VideoStudio.MaxExportSizeMB) << 20
	maxProject := int64(cfg.VideoStudio.MaxProjectSizeMB) << 20
	usedBefore, err := m.projectStorageSize(ctx, svc, job.ProjectID)
	if err != nil {
		return nil, nil, err
	}
	// The previous range render is replaced, so its bytes are available to this one.
	_, replacedBefore, err := videoStudioRangeFiles(previewDir, m.rangeRenderJobIDs(job.ProjectID, job.ID))
	if err != nil {
		return nil, nil, err
	}
	budget := maxProject - usedBefore + replacedBefore
	if budget <= 0 {
		return nil, nil, errVideoStudioProjectSizeLimit
	}
	width, height := videostudio.RangeRenderSize(work.project)
	output := filepath.Join(stageDir, "range.mp4")
	encoder := videoStudioEncoder(ctx, cfg)
	fallback := false
	err = videostudio.RenderWithOptions(ctx, videostudio.RenderOptions{
		FFmpegPath: cfg.VideoStudio.FFmpegPath, Project: work.project, AssetPaths: paths, Output: output,
		Start: start, End: end, Width: width, Height: height,
		MaxOutputBytes:    min64(exportLimit, budget),
		Encoder:           encoder.Encoder,
		OnEncoderFallback: func(error) { fallback = true; invalidateVideoStudioEncoder() },
		Progress:          func(progress float64) { m.updateProgress(job.ID, progress) },
	})
	if err != nil {
		_ = os.Remove(output)
		return nil, nil, videoStudioRenderLimitError(err, exportLimit, budget)
	}
	info, err := os.Stat(output)
	if err != nil || !info.Mode().IsRegular() || info.Size() <= 0 {
		_ = os.Remove(output)
		return nil, nil, fmt.Errorf("range render output is unavailable")
	}
	projectLock := m.projectLock(job.ProjectID)
	projectLock.Lock()
	defer projectLock.Unlock()
	projectBytes, previewBytes, err := m.projectStorageUsage(ctx, svc, job.ProjectID)
	if err != nil {
		return nil, nil, err
	}
	oldJobs := m.rangeRenderJobIDs(job.ProjectID, job.ID)
	oldPaths, oldBytes, err := videoStudioRangeFiles(previewDir, oldJobs)
	if err != nil {
		return nil, nil, err
	}
	if projectBytes > maxProject || previewBytes < oldBytes || info.Size() > maxProject-projectBytes || previewBytes-oldBytes > maxProject-projectBytes-info.Size() {
		return nil, nil, errVideoStudioProjectSizeLimit
	}
	finalPath := filepath.Join(previewDir, job.ID+".mp4")
	if _, statErr := os.Lstat(finalPath); !os.IsNotExist(statErr) {
		return nil, nil, fmt.Errorf("range render result already exists")
	}
	// Inside the publication gate: a deleted project or a revoked job creates no folder and leaves no file.
	if err := fileutil.PublishContext(ctx, func() error {
		if err := os.MkdirAll(previewDir, 0o700); err != nil {
			return err
		}
		_ = os.Chmod(previewDir, 0o700)
		if err := os.Rename(output, finalPath); err != nil {
			return err
		}
		for _, oldPath := range oldPaths {
			if err := os.Remove(oldPath); err != nil && !os.IsNotExist(err) {
				_ = os.Remove(finalPath)
				return err
			}
		}
		return nil
	}); err != nil {
		return nil, nil, err
	}
	m.expireRangeRenderJobs(job.ProjectID, oldJobs)
	encoderName := encoder.Name
	if fallback {
		encoderName = videostudio.CodecX264
	}
	artifact := &videoStudioArtifact{Name: "range.mp4", DownloadURL: fmt.Sprintf("/api/desktop/video-studio/projects/%s/previews/%s", job.ProjectID, job.ID), Size: info.Size()}
	result := map[string]interface{}{"range": map[string]int{"start": start, "end": end}, "duration_frames": end - start, "width": width, "height": height,
		"encoder": encoderName, "encoder_fallback": fallback}
	return artifact, result, nil
}

// videoStudioRangeFiles lists the result files of earlier range renders that exist in dir, with their total size. The
// ids come from rangeRenderJobIDs, which returns only ids in the uid format.
func videoStudioRangeFiles(dir string, ids []string) ([]string, int64, error) {
	var paths []string
	var total int64
	for _, id := range ids {
		path := filepath.Join(dir, id+".mp4")
		info, err := os.Lstat(path)
		if os.IsNotExist(err) {
			continue
		}
		if err != nil || !info.Mode().IsRegular() {
			return nil, 0, fmt.Errorf("range render result is not a regular file")
		}
		total += info.Size()
		paths = append(paths, path)
	}
	return paths, total, nil
}

// videoStudioRenderLimitError names the limit that stopped an export: the remaining project storage when it was
// smaller than the export limit, otherwise the configured export size limit. Other errors pass through.
func videoStudioRenderLimitError(err error, exportLimit, remainingProject int64) error {
	if !errors.Is(err, videostudio.ErrOutputLimit) {
		return err
	}
	if remainingProject < exportLimit {
		return errVideoStudioProjectSizeLimit
	}
	return errVideoStudioExportSizeLimit
}

// videoStudioRenderAssetIDs lists the media a render reads:
//   - the assets of enabled clips on visible tracks (audio tracks only when they are not muted and the clip is
//     audible);
//   - the LUT assets of on lut effects on enabled clips of visible visual tracks (videoStudioEffectLUTRefs), which
//     videostudio.collectRenderSources loads.
func videoStudioRenderAssetIDs(project videostudio.Project) map[string]struct{} {
	active := make(map[string]struct{})
	for _, track := range project.Tracks {
		if track.Hidden || track.Kind == videostudio.TrackAudio && track.Muted {
			continue
		}
		for _, clip := range track.Clips {
			if clip.Disabled || track.Kind == videostudio.TrackAudio && clip.Volume <= 0 {
				continue
			}
			active[clip.AssetID] = struct{}{}
		}
	}
	_, rendered := videoStudioEffectLUTRefs(project)
	for id := range rendered {
		active[id] = struct{}{}
	}
	return active
}

func (m *videoStudioManager) processGenerate(ctx context.Context, svc *desktop.Service, job *videoStudioJob, work *videoStudioWork, cfg *config.Config) (artifact *videoStudioArtifact, metadata map[string]interface{}, runErr error) {
	providerReturnedVideo := false
	defer func() {
		if providerReturnedVideo && runErr != nil &&
			!errors.Is(runErr, errVideoStudioProjectSizeLimit) &&
			!errors.Is(runErr, errVideoStudioAssetSizeLimit) &&
			!errors.Is(runErr, errVideoStudioGenerationImport) {
			runErr = fmt.Errorf("%w: %w", errVideoStudioGenerationImport, runErr)
		}
	}()
	if !cfg.VideoGeneration.Enabled || cfg.VideoGeneration.APIKey == "" || cfg.VideoGeneration.ProviderType == "" {
		return nil, nil, fmt.Errorf("generation_unavailable")
	}
	if m.server.BudgetTracker != nil && m.server.BudgetTracker.IsBlocked("video_generation") {
		return nil, nil, fmt.Errorf("budget_blocked")
	}
	projectLock := m.projectLock(job.ProjectID)
	projectLock.Lock()
	assetCount := len(m.mediaForProject(job.ProjectID))
	used, err := m.projectStorageSize(ctx, svc, job.ProjectID)
	projectLock.Unlock()
	if err != nil {
		return nil, nil, fmt.Errorf("inspect project storage before generation: %w", err)
	}
	if assetCount >= videostudio.MaxAssetsPerProject {
		return nil, nil, fmt.Errorf("asset_count_limit")
	}
	if used >= int64(cfg.VideoStudio.MaxProjectSizeMB)<<20 {
		return nil, nil, errVideoStudioProjectSizeLimit
	}
	params := tools.VideoGenParams{Prompt: work.request.Prompt, NegativePrompt: work.request.NegativePrompt, DurationSeconds: work.request.DurationSeconds, Resolution: work.request.Resolution, AspectRatio: work.request.AspectRatio}
	provider := strings.ToLower(cfg.VideoGeneration.ProviderType)
	if provider == "agnes" && (work.request.FirstFrameAssetID != "" || work.request.LastFrameAssetID != "" || len(work.request.ReferenceAssetIDs) != 0) {
		return nil, nil, fmt.Errorf("provider_image_mode_unsupported")
	}
	image := func(id string) (string, error) {
		if id == "" {
			return "", nil
		}
		record, ok := m.mediaRecord(job.ProjectID, id)
		if !ok || record.Asset.Kind != videostudio.AssetImage {
			return "", fmt.Errorf("generation image must be a project image asset")
		}
		file, entry, _, err := svc.OpenPreviewFile(ctx, videoStudioProjectPath(job.ProjectID)+"/"+record.Path)
		if err != nil {
			return "", err
		}
		defer file.Close()
		const maxImageBytes = int64(20 << 20)
		if entry.Size <= 0 || entry.Size > maxImageBytes {
			return "", fmt.Errorf("generation image exceeds 20 MiB")
		}
		data, err := io.ReadAll(io.LimitReader(file, maxImageBytes+1))
		if err != nil {
			return "", err
		}
		if int64(len(data)) > maxImageBytes {
			return "", fmt.Errorf("generation image exceeds 20 MiB")
		}
		digest := sha256.Sum256(data)
		if record.SHA256 == "" || hex.EncodeToString(digest[:]) != record.SHA256 {
			return "", fmt.Errorf("generation image changed after import")
		}
		return videoStudioGenerationImagePayload(provider, data)
	}
	params.FirstFrameImage, err = image(work.request.FirstFrameAssetID)
	if err != nil {
		return nil, nil, err
	}
	params.LastFrameImage, err = image(work.request.LastFrameAssetID)
	if err != nil {
		return nil, nil, err
	}
	for _, id := range work.request.ReferenceAssetIDs {
		value, err := image(id)
		if err != nil {
			return nil, nil, err
		}
		params.ReferenceImages = append(params.ReferenceImages, value)
	}
	if provider == "minimax" {
		// The helper formats all imported images for this provider; preserve that
		// convention if optional modes are added to a provider-specific request.
		if params.LastFrameImage != "" && !strings.HasPrefix(params.LastFrameImage, "data:image/png;base64,") {
			params.LastFrameImage = "data:image/png;base64," + params.LastFrameImage
		}
		for i := range params.ReferenceImages {
			if !strings.HasPrefix(params.ReferenceImages[i], "data:image/png;base64,") {
				params.ReferenceImages[i] = "data:image/png;base64," + params.ReferenceImages[i]
			}
		}
	}
	if err := m.checkGenerationAdmitted(job.ID, work); err != nil {
		return nil, nil, err
	}
	providerCtx, stopProvider, providerMarkErr := m.providerRequestContext(ctx, job.ID, work)
	result := tools.GenerateVideoResult(providerCtx, cfg, m.server.MediaRegistryDB, m.server.Logger, params)
	stopProvider()
	if err := providerMarkErr(); err != nil {
		return nil, nil, err
	}
	if result.Status != "ok" {
		if result.ProviderFailure {
			if err := m.markExternalStatusResolved(job.ID); err != nil {
				return nil, nil, err
			}
			return nil, nil, videoStudioProviderFailure(result.ProviderHTTPStatus)
		}
		if result.ProviderHTTPStatus != 0 {
			return nil, nil, fmt.Errorf("provider_generation_failed (HTTP %d)", result.ProviderHTTPStatus)
		}
		return nil, nil, fmt.Errorf("provider_generation_failed")
	}
	providerReturnedVideo = true
	if m.server.BudgetTracker != nil && result.CostEstimate > 0 {
		m.server.BudgetTracker.RecordCostForCategory("video_generation", result.CostEstimate)
	}
	if err := m.markExternalStatusResolved(job.ID); err != nil {
		return nil, nil, err
	}
	// The provider's file is never deleted here: data/generated_videos is the
	// Desktop "Videos" library and the file is registered in the media registry,
	// like every generate_video result. It is also the only copy of a paid result
	// when the import below fails. The project receives its own copy.
	outputRoot := filepath.Join(cfg.Directories.DataDir, "generated_videos")
	rootAbs, err := filepath.Abs(outputRoot)
	if err != nil {
		return nil, nil, err
	}
	resultAbs, err := filepath.Abs(result.FilePath)
	if err != nil {
		return nil, nil, err
	}
	rel, err := filepath.Rel(rootAbs, resultAbs)
	if err != nil || !filepath.IsLocal(rel) || rel == "." {
		return nil, nil, fmt.Errorf("generated video path is invalid")
	}
	info, err := os.Lstat(resultAbs)
	if err != nil || !info.Mode().IsRegular() || info.Size() <= 0 {
		return nil, nil, fmt.Errorf("generated video output is unavailable")
	}
	maxAsset := int64(cfg.VideoStudio.MaxAssetSizeMB) << 20
	if info.Size() > maxAsset {
		return nil, nil, errVideoStudioAssetSizeLimit
	}
	assetID := uidNew()
	name := safeVideoStudioFilename(result.Filename)
	mediaPath := "media/" + assetID + "_" + name
	input, err := os.Open(resultAbs)
	if err != nil {
		return nil, nil, err
	}
	projectLock = m.projectLock(job.ProjectID)
	projectLock.Lock()
	used, err = m.projectStorageSize(ctx, svc, job.ProjectID)
	if err != nil {
		projectLock.Unlock()
		_ = input.Close()
		return nil, nil, err
	}
	remaining := (int64(cfg.VideoStudio.MaxProjectSizeMB) << 20) - used
	if remaining <= 0 || info.Size() > remaining {
		projectLock.Unlock()
		_ = input.Close()
		return nil, nil, errVideoStudioProjectSizeLimit
	}
	if remaining < maxAsset {
		maxAsset = remaining
	}
	stagingCtx := m.stagingContext(ctx, job.ID)
	desktopPath := videoStudioProjectPath(job.ProjectID) + "/" + mediaPath
	_, err = svc.WriteFileStreamConditional(stagingCtx, desktopPath, input, info.Size(), desktop.SourceUser, nil)
	_ = input.Close()
	projectLock.Unlock()
	if err != nil {
		return nil, nil, err
	}
	mediaPublished := true
	defer func() {
		if mediaPublished {
			if removeErr := m.removeMedia(job.ProjectID, assetID); removeErr != nil {
				videoStudioLog(m.server.Logger, "Video Studio generated media cleanup could not update manifest", "job_id", job.ID, "error", removeErr)
				return
			}
			cleanupCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			if deleteErr := svc.DeletePath(cleanupCtx, desktopPath, desktop.SourceUser); deleteErr != nil {
				videoStudioLog(m.server.Logger, "Video Studio generated media file cleanup failed", "job_id", job.ID, "error", deleteErr)
			}
			cancel()
		}
	}()
	assetRecord := videoStudioMediaRecord{ProjectID: job.ProjectID, Asset: videostudio.Asset{ID: assetID, Name: name, Path: mediaPath}, Path: mediaPath, SHA256: fileSHA256(resultAbs), CreatedAt: time.Now().UTC()}
	stageDir, cleanup, err := m.newStageDir(job.ID + "-generated")
	if err != nil {
		return nil, nil, err
	}
	defer cleanup()
	staged, err := m.stageAsset(ctx, svc, cfg, assetRecord, stageDir, 0)
	if err != nil {
		return nil, nil, err
	}
	asset, err := videostudio.Probe(ctx, cfg.VideoStudio.FFmpegPath, staged)
	if err != nil {
		return nil, nil, err
	}
	asset.ID, asset.Name, asset.Path = assetID, name, mediaPath
	m.attachPoster(stagingCtx, svc, cfg, job.ProjectID, stageDir, staged, &asset)
	assetRecord.Asset = asset
	if err := m.recordMedia(assetRecord); err != nil {
		m.discardPoster(ctx, svc, job.ProjectID, asset)
		return nil, nil, err
	}
	saved, err := m.mergeProjectAsset(ctx, svc, cfg, job.ProjectID, asset)
	if err != nil {
		m.discardPoster(ctx, svc, job.ProjectID, asset)
		return nil, nil, err
	}
	mediaPublished = false
	return nil, map[string]interface{}{"asset": saved, "provider": result.Provider, "model": result.Model, "cost_estimate": result.CostEstimate}, nil
}

// providerRequestContext records the uncertain provider outcome when the first
// provider connection is ready, before any request byte is written. Failures
// before that point (daily limit, local setup, DNS, refused connections) never
// reached the provider and stay plain failures.
func (m *videoStudioManager) providerRequestContext(ctx context.Context, id string, work *videoStudioWork) (context.Context, context.CancelFunc, func() error) {
	ctx, cancel := context.WithCancel(ctx)
	var mu sync.Mutex
	marked := false
	var markErr error
	trace := &httptrace.ClientTrace{GotConn: func(httptrace.GotConnInfo) {
		mu.Lock()
		defer mu.Unlock()
		if marked {
			return
		}
		marked = true
		if markErr = m.markExternalStatusUnknownForWork(id, work); markErr != nil {
			cancel()
		}
	}}
	return httptrace.WithClientTrace(ctx, trace), cancel, func() error {
		mu.Lock()
		defer mu.Unlock()
		return markErr
	}
}

func videoStudioGenerationImagePayload(provider string, data []byte) (string, error) {
	const maxImageBytes = int64(20 << 20)
	if len(data) == 0 || int64(len(data)) > maxImageBytes {
		return "", fmt.Errorf("generation image exceeds 20 MiB")
	}
	imageConfig, _, err := stdimage.DecodeConfig(bytes.NewReader(data))
	if err != nil || imageConfig.Width <= 0 || imageConfig.Height <= 0 || imageConfig.Width > 8192 || imageConfig.Height > 8192 || int64(imageConfig.Width)*int64(imageConfig.Height) > 16_000_000 {
		return "", fmt.Errorf("generation image dimensions or format are unsupported")
	}
	decoded, _, err := stdimage.Decode(bytes.NewReader(data))
	if err != nil {
		return "", fmt.Errorf("decode local generation image: %w", err)
	}
	var normalized bytes.Buffer
	if err := png.Encode(&normalized, decoded); err != nil {
		return "", err
	}
	if normalized.Len() == 0 || int64(normalized.Len()) > maxImageBytes {
		return "", fmt.Errorf("normalized generation image exceeds 20 MiB")
	}
	payload := base64.StdEncoding.EncodeToString(normalized.Bytes())
	if strings.EqualFold(provider, "minimax") {
		payload = "data:image/png;base64," + payload
	}
	return payload, nil
}

func (m *videoStudioManager) stageAsset(ctx context.Context, svc *desktop.Service, cfg *config.Config, record videoStudioMediaRecord, dir string, already int64) (string, error) {
	path, _, err := m.stageAssetSized(ctx, svc, cfg, record, dir, already)
	return path, err
}

func (m *videoStudioManager) stageAssetSized(ctx context.Context, svc *desktop.Service, cfg *config.Config, record videoStudioMediaRecord, dir string, already int64) (string, int64, error) {
	if !videoStudioMediaPathValid(record.Path, record.Asset.ID) {
		return "", 0, fmt.Errorf("project asset path is invalid")
	}
	file, entry, _, err := svc.OpenPreviewFile(ctx, videoStudioProjectPath(record.ProjectID)+"/"+record.Path)
	if err != nil {
		return "", 0, err
	}
	defer file.Close()
	maxAsset := int64(cfg.VideoStudio.MaxAssetSizeMB) << 20
	if entry.Size <= 0 || entry.Size > maxAsset {
		return "", 0, fmt.Errorf("asset exceeds the configured size limit")
	}
	maxProject := int64(cfg.VideoStudio.MaxProjectSizeMB) << 20
	if already > maxProject || entry.Size > maxProject-already {
		return "", 0, fmt.Errorf("staged project assets exceed the configured project limit")
	}
	name := filepath.Join(dir, record.Asset.ID+filepath.Ext(record.Asset.Name))
	out, err := os.OpenFile(name, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return "", 0, err
	}
	hasher := sha256.New()
	written, copyErr := io.Copy(io.MultiWriter(out, hasher), io.LimitReader(videoStudioContextReader{ctx: ctx, reader: file}, maxAsset+1))
	syncErr := out.Sync()
	closeErr := out.Close()
	if copyErr != nil {
		_ = os.Remove(name)
		return "", 0, copyErr
	}
	if syncErr != nil {
		_ = os.Remove(name)
		return "", 0, syncErr
	}
	if closeErr != nil {
		_ = os.Remove(name)
		return "", 0, closeErr
	}
	if written != entry.Size {
		_ = os.Remove(name)
		return "", 0, fmt.Errorf("asset changed while it was staged")
	}
	if record.SHA256 == "" || hex.EncodeToString(hasher.Sum(nil)) != record.SHA256 {
		_ = os.Remove(name)
		return "", 0, fmt.Errorf("asset content changed after import")
	}
	if err := ctx.Err(); err != nil {
		_ = os.Remove(name)
		return "", 0, err
	}
	return name, written, nil
}

func (m *videoStudioManager) newStageDir(suffix string) (string, func(), error) {
	base := filepath.Join(filepath.Dir(m.path), "staging")
	if err := os.MkdirAll(base, 0o700); err != nil {
		return "", func() {}, err
	}
	_ = os.Chmod(base, 0o700)
	dir, err := os.MkdirTemp(base, safeVideoStudioFilename(suffix)+"-")
	if err != nil {
		return "", func() {}, err
	}
	_ = os.Chmod(dir, 0o700)
	return dir, func() { _ = os.RemoveAll(dir) }, nil
}

// mediaRecord returns an asset's media record; a record whose removal has started counts as gone.
func (m *videoStudioManager) mediaRecord(projectID, assetID string) (videoStudioMediaRecord, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	items := m.media[projectID]
	record, ok := items[assetID]
	return record, ok && !record.Removing
}

func (m *videoStudioManager) recordMedia(record videoStudioMediaRecord) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if !videoStudioMediaPathValid(record.Path, record.Asset.ID) || record.ProjectID == "" {
		return fmt.Errorf("invalid media manifest entry")
	}
	records := m.media[record.ProjectID]
	previous, existed := records[record.Asset.ID]
	if records == nil {
		records = make(map[string]videoStudioMediaRecord)
		m.media[record.ProjectID] = records
	}
	records[record.Asset.ID] = record
	if err := m.persistLocked(); err != nil {
		if existed {
			records[record.Asset.ID] = previous
		} else {
			delete(records, record.Asset.ID)
			if len(records) == 0 {
				delete(m.media, record.ProjectID)
			}
		}
		return err
	}
	return nil
}

func (m *videoStudioManager) canonicalProjectAssets(projectID string, input []videostudio.Asset) map[string]videoStudioMediaRecord {
	assets := make(map[string]videoStudioMediaRecord, len(input))
	for _, asset := range input {
		record, ok := m.mediaRecord(projectID, asset.ID)
		if !ok {
			return nil
		}
		assets[asset.ID] = record
	}
	return assets
}

// mergeProjectAsset stores a probed or imported asset in the project document and returns it as saved: at the
// project's rate, with the name and folder the document owns. A rename or move that landed while the job ran is kept.
func (m *videoStudioManager) mergeProjectAsset(ctx context.Context, svc *desktop.Service, cfg *config.Config, projectID string, asset videostudio.Asset) (videostudio.Asset, error) {
	lock := m.projectLock(projectID)
	lock.Lock()
	defer lock.Unlock()
	path := videoStudioProjectPath(projectID)
	for attempt := 0; attempt < 6; attempt++ {
		project, body, version, err := readVideoStudioProject(ctx, svc, path)
		if err != nil {
			return videostudio.Asset{}, err
		}
		found := false
		for i := range project.Assets {
			if project.Assets[i].ID != asset.ID {
				continue
			}
			merged := asset
			if strings.TrimSpace(project.Assets[i].Name) != "" {
				merged.Name = project.Assets[i].Name
			}
			merged.Folder = project.Assets[i].Folder
			project.Assets[i] = merged
			found = true
			break
		}
		if !found {
			project.Assets = append(project.Assets, asset)
		}
		canonical, err := m.canonicalizeProject(projectID, project)
		if err != nil {
			return videostudio.Asset{}, err
		}
		if err := validateVideoStudioProject(canonical); err != nil {
			return videostudio.Asset{}, err
		}
		encoded, err := json.Marshal(canonical)
		if err != nil {
			return videostudio.Asset{}, err
		}
		maxProject := int64(cfg.VideoStudio.MaxProjectSizeMB) << 20
		used, err := m.projectStorageSize(ctx, svc, projectID)
		if err != nil {
			return videostudio.Asset{}, err
		}
		if used-int64(len(body))+int64(len(encoded)) > maxProject || int64(len(encoded)) > maxProject {
			return videostudio.Asset{}, errVideoStudioProjectSizeLimit
		}
		precondition := func(state desktop.FileWriteState) error {
			current := desktop.NoteVersion(state.Data)
			if state.Exists && current == version {
				return nil
			}
			return &desktopFileConflict{Code: "file_conflict", Path: path, Version: current, Status: 412}
		}
		_, err = svc.WriteFileBytesConditional(ctx, path+"/project.json", encoded, desktop.SourceUser, precondition)
		if err == nil {
			for _, item := range canonical.Assets {
				if item.ID == asset.ID {
					return item, nil
				}
			}
			return asset, nil
		}
		var conflict *desktopFileConflict
		if !errors.As(err, &conflict) {
			return videostudio.Asset{}, err
		}
	}
	return videostudio.Asset{}, fmt.Errorf("project changed repeatedly while media metadata was being merged")
}

// canonicalizeProject replaces every asset with the imported media record, except for the fields the project
// document owns: the name (a blank name falls back to the imported name) and the folder. Validate checks them.
func (m *videoStudioManager) canonicalizeProject(projectID string, project videostudio.Project) (videostudio.Project, error) {
	rate := videostudio.ProjectRate(project)
	canonical := make([]videostudio.Asset, 0, len(project.Assets))
	for _, item := range project.Assets {
		record, ok := m.mediaRecord(projectID, item.ID)
		if !ok {
			return project, fmt.Errorf("project references an asset that was not imported")
		}
		if !videoStudioMediaPathValid(record.Path, record.Asset.ID) {
			return project, fmt.Errorf("project asset path is not valid")
		}
		asset := videoStudioAssetAtRate(record.Asset, rate)
		if name := strings.TrimSpace(item.Name); name != "" {
			asset.Name = name
		}
		asset.Folder = item.Folder
		canonical = append(canonical, asset)
	}
	project.Assets = canonical
	return project, nil
}

// videoStudioAssetAtRate expresses a trusted media record in a project's frame rate. Records probed before version 2
// carry 30 fps frames only; their microsecond duration comes from BackfillDurationUs.
func videoStudioAssetAtRate(asset videostudio.Asset, rate videostudio.Rate) videostudio.Asset {
	return videostudio.AssetAtRate(videostudio.BackfillDurationUs(asset), rate)
}

func validateVideoStudioProject(project videostudio.Project) error {
	return videostudio.Validate(project)
}

func min64(a, b int64) int64 {
	if a < b {
		return a
	}
	return b
}

type videoStudioContextReader struct {
	ctx    context.Context
	reader io.Reader
}

func (r videoStudioContextReader) Read(p []byte) (int, error) {
	if err := r.ctx.Err(); err != nil {
		return 0, err
	}
	return r.reader.Read(p)
}

func fileSHA256(path string) string {
	file, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer file.Close()
	hash := sha256.New()
	if _, err := io.Copy(hash, file); err != nil {
		return ""
	}
	return hex.EncodeToString(hash.Sum(nil))
}
