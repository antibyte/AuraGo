package tools

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"aurago/internal/config"
	hf "aurago/internal/huggingface"
	"aurago/internal/security"
)

type HuggingFaceRequest struct {
	Operation      string            `json:"operation"`
	Query          string            `json:"query,omitempty"`
	Limit          int               `json:"limit,omitempty"`
	RepoType       string            `json:"repo_type,omitempty"`
	RepoID         string            `json:"repo_id,omitempty"`
	Name           string            `json:"name,omitempty"`
	Revision       string            `json:"revision,omitempty"`
	Path           string            `json:"path,omitempty"`
	Destination    string            `json:"destination,omitempty"`
	Dataset        string            `json:"dataset,omitempty"`
	Config         string            `json:"config,omitempty"`
	Split          string            `json:"split,omitempty"`
	Offset         int               `json:"offset,omitempty"`
	Length         int               `json:"length,omitempty"`
	Where          string            `json:"where,omitempty"`
	PaperID        string            `json:"paper_id,omitempty"`
	JobID          string            `json:"job_id,omitempty"`
	Tail           int               `json:"tail,omitempty"`
	Hardware       string            `json:"hardware,omitempty"`
	TimeoutMinutes int               `json:"timeout_minutes,omitempty"`
	Script         string            `json:"script,omitempty"`
	Image          string            `json:"image,omitempty"`
	Command        []string          `json:"command,omitempty"`
	Arguments      []string          `json:"arguments,omitempty"`
	Title          string            `json:"title,omitempty"`
	Body           string            `json:"body,omitempty"`
	Number         int               `json:"number,omitempty"`
	Private        *bool             `json:"private,omitempty"`
	LocalPath      string            `json:"local_path,omitempty"`
	Message        string            `json:"message,omitempty"`
	Scheduled      bool              `json:"scheduled,omitempty"`
	Schedule       string            `json:"schedule,omitempty"`
	Env            map[string]string `json:"env,omitempty"`
	InjectToken    bool              `json:"inject_token,omitempty"`
}

func EvaluateHuggingFacePolicy(cfg config.HuggingFaceConfig, req HuggingFaceRequest, token string) error {
	op := normalizeHFOperation(req.Operation)
	if op == "" {
		return fmt.Errorf("operation is required")
	}
	if !cfg.Enabled {
		return fmt.Errorf("Hugging Face integration is not enabled. Set huggingface.enabled=true in config.yaml")
	}
	if id, named := hfNamedReadIdentity(op, req); named {
		if _, err := hf.CanonicalRepoID(id); err != nil {
			return err
		}
		if huggingfaceAllowlistConfigured(cfg) {
			if err := checkHFRepoAllowlist(cfg, id); err != nil {
				return err
			}
		}
	} else if id := requestRepoID(req); id != "" && isHFWriteOperation(op) {
		if _, err := hf.CanonicalRepoID(id); err != nil {
			return err
		}
	}
	if cfg.MaxDatasetRows <= 0 {
		cfg.MaxDatasetRows = 100
	}
	if op == "dataset_rows" || op == "dataset_search" || op == "dataset_filter" {
		if req.Length > cfg.MaxDatasetRows {
			return fmt.Errorf("requested dataset rows exceed huggingface.max_dataset_rows (%d)", cfg.MaxDatasetRows)
		}
	}
	if op == "whoami" && strings.TrimSpace(token) == "" {
		return fmt.Errorf("huggingface_token is required for whoami")
	}
	if isHFJobReadOperation(op) {
		if !cfg.AllowJobs {
			return fmt.Errorf("Hugging Face job access is not allowed. Set huggingface.allow_jobs=true")
		}
		if strings.TrimSpace(token) == "" {
			return fmt.Errorf("huggingface_token is required for job inspection")
		}
		return nil
	}
	if isHFJobMutationOperation(op) {
		if cfg.ReadOnly {
			return fmt.Errorf("Hugging Face is in read-only mode; job mutations are blocked")
		}
		if !cfg.AllowJobs {
			return fmt.Errorf("Hugging Face jobs are not allowed. Set huggingface.allow_jobs=true")
		}
		if strings.TrimSpace(token) == "" {
			return fmt.Errorf("huggingface_token is required for jobs")
		}
		if op == "job_cancel" {
			return nil
		}
		if req.InjectToken && !cfg.AllowJobTokenInjection {
			return fmt.Errorf("Hugging Face Job token injection is not allowed. Set huggingface.allow_job_token_injection=true")
		}
		if req.Scheduled && !cfg.AllowScheduledJobs {
			return fmt.Errorf("scheduled Hugging Face jobs are not allowed. Set huggingface.allow_scheduled_jobs=true")
		}
		if req.Scheduled && strings.TrimSpace(req.Schedule) == "" {
			return fmt.Errorf("schedule is required for scheduled Hugging Face jobs")
		}
		hardware := hfDefaultString(strings.TrimSpace(req.Hardware), "cpu-basic")
		if !hfStringInList(hardware, hfDefaultStringSlice(cfg.AllowedHardware, []string{"cpu-basic"})) {
			return fmt.Errorf("Hugging Face hardware %q is not in huggingface.allowed_hardware", hardware)
		}
		return nil
	}
	if isHFWriteOperation(op) {
		if cfg.ReadOnly {
			return fmt.Errorf("Hugging Face is in read-only mode; writes are blocked")
		}
		if !cfg.AllowWrites {
			return fmt.Errorf("Hugging Face writes are not allowed. Set huggingface.allow_writes=true")
		}
		if op == "create_repo" && req.Private != nil && !*req.Private && !cfg.AllowPublish {
			return fmt.Errorf("Public repositories require huggingface.allow_publish=true")
		}
		if strings.TrimSpace(token) == "" {
			return fmt.Errorf("huggingface_token is required for writes")
		}
		if isHFDeleteOperation(op) && !cfg.AllowDelete {
			return fmt.Errorf("Hugging Face delete operations are not allowed. Set huggingface.allow_delete=true")
		}
		repoID := requestRepoID(req)
		if repoID == "" {
			return fmt.Errorf("Hugging Face repository ID is required for writes")
		}
		if err := checkHFRepoAllowlist(cfg, repoID); err != nil {
			return err
		}
	}
	return nil
}

func RunHuggingFace(ctx context.Context, cfg config.HuggingFaceConfig, token, workspaceDir, dataDir string, req HuggingFaceRequest) string {
	req.Operation = normalizeHFOperation(req.Operation)
	if err := EvaluateHuggingFacePolicy(cfg, req, token); err != nil {
		return hfToolJSON("error", nil, err)
	}
	client := hf.NewClient(hf.ClientConfig{
		HubBaseURL:            cfg.HubBaseURL,
		DatasetBaseURL:        cfg.DatasetBaseURL,
		JobsBaseURL:           cfg.JobsBaseURL,
		JobNamespace:          cfg.JobNamespace,
		Token:                 huggingfaceAuthorizationToken(cfg, req, token),
		MaxDatasetRows:        cfg.MaxDatasetRows,
		MaxDownloadMB:         cfg.MaxDownloadMB,
		MaxUploadMB:           cfg.MaxUploadMB,
		MaxResultBytes:        cfg.MaxResultBytes,
		RequestTimeoutSeconds: cfg.RequestTimeoutSeconds,
	})
	result, err := executeHuggingFaceOperation(ctx, client, cfg, token, workspaceDir, dataDir, req)
	if err != nil {
		return hfToolJSON("error", nil, err)
	}
	return hfToolJSON("success", result, nil)
}

func executeHuggingFaceOperation(ctx context.Context, client *hf.Client, cfg config.HuggingFaceConfig, token, workspaceDir, dataDir string, req HuggingFaceRequest) (interface{}, error) {
	if req.Operation == "upload_file" || req.Operation == "create_discussion" || req.Operation == "comment_discussion" {
		var metadata map[string]interface{}
		var err error
		switch strings.ToLower(strings.TrimSpace(req.RepoType)) {
		case "dataset", "datasets":
			metadata, err = client.GetDataset(ctx, requestRepoID(req))
		case "space", "spaces":
			metadata, err = client.GetSpace(ctx, requestRepoID(req))
		default:
			metadata, err = client.GetModel(ctx, requestRepoID(req))
		}
		private, known := metadata["private"].(bool)
		if err != nil || !known {
			return nil, fmt.Errorf("Repository visibility could not be verified; publication blocked")
		}
		if !private && !cfg.AllowPublish {
			return nil, fmt.Errorf("Public repository mutations require huggingface.allow_publish=true")
		}
	}
	switch req.Operation {
	case "whoami":
		return client.WhoAmI(ctx)
	case "search_models":
		return client.SearchModels(ctx, hf.SearchOptions{Query: req.Query, Limit: req.Limit})
	case "get_model":
		return client.GetModel(ctx, requestRepoID(req))
	case "search_datasets":
		return client.SearchDatasets(ctx, hf.SearchOptions{Query: req.Query, Limit: req.Limit})
	case "get_dataset":
		return client.GetDataset(ctx, requestRepoID(req))
	case "search_spaces":
		return client.SearchSpaces(ctx, hf.SearchOptions{Query: req.Query, Limit: req.Limit})
	case "get_space":
		return client.GetSpace(ctx, requestRepoID(req))
	case "list_files":
		return client.ListFiles(ctx, hf.RepoOptions{RepoType: req.RepoType, RepoID: requestRepoID(req), Revision: req.Revision})
	case "download_file":
		return publishHuggingFaceDownload(ctx, client, workspaceDir, dataDir, req)
	case "dataset_splits":
		return client.DatasetSplits(ctx, req.Dataset)
	case "dataset_rows":
		return client.DatasetRows(ctx, hf.DatasetRowsOptions{Dataset: req.Dataset, Config: req.Config, Split: req.Split, Offset: req.Offset, Length: req.Length})
	case "dataset_search":
		return client.DatasetSearch(ctx, hf.DatasetSearchOptions{Dataset: req.Dataset, Config: req.Config, Split: req.Split, Query: req.Query, Offset: req.Offset, Length: req.Length})
	case "dataset_filter":
		return client.DatasetFilter(ctx, hf.DatasetFilterOptions{Dataset: req.Dataset, Config: req.Config, Split: req.Split, Where: req.Where, Offset: req.Offset, Length: req.Length})
	case "dataset_parquet":
		return client.DatasetParquet(ctx, req.Dataset)
	case "dataset_statistics":
		return client.DatasetStatistics(ctx, req.Dataset, req.Config, req.Split)
	case "daily_papers":
		return client.DailyPapers(ctx)
	case "search_papers":
		return client.SearchPapers(ctx, hf.SearchOptions{Query: req.Query, Limit: req.Limit})
	case "get_paper":
		return client.GetPaper(ctx, hfFirstNonEmpty(req.PaperID, requestRepoID(req)))
	case "paper_links":
		return client.PaperLinks(ctx, hfFirstNonEmpty(req.PaperID, requestRepoID(req)))
	case "jobs_list":
		return client.JobsList(ctx)
	case "job_get":
		return client.JobGet(ctx, req.JobID)
	case "job_logs":
		return client.JobLogs(ctx, req.JobID, hf.JobLogsOptions{Tail: req.Tail})
	case "job_cancel":
		return client.JobCancel(ctx, req.JobID)
	case "job_run_python":
		opts := hfJobRunOptions(cfg, req, token)
		result, err := client.JobRunPython(ctx, opts)
		attachHuggingFaceLedgerWarning(result, recordHuggingFaceJob(ctx, dataDir, req.Operation, opts.Hardware, req, result, err))
		return result, err
	case "job_run_uv_script":
		opts := hfJobRunOptions(cfg, req, token)
		result, err := client.JobRunUVScript(ctx, opts)
		attachHuggingFaceLedgerWarning(result, recordHuggingFaceJob(ctx, dataDir, req.Operation, opts.Hardware, req, result, err))
		return result, err
	case "job_run_container":
		opts := hfJobRunOptions(cfg, req, token)
		result, err := client.JobRunContainer(ctx, opts)
		attachHuggingFaceLedgerWarning(result, recordHuggingFaceJob(ctx, dataDir, req.Operation, opts.Hardware, req, result, err))
		return result, err
	case "create_repo":
		return client.CreateRepo(ctx, hf.CreateRepoOptions{RepoID: requestRepoID(req), Type: req.RepoType, Private: req.Private == nil || *req.Private})
	case "upload_file":
		return uploadHuggingFaceWorkspaceFile(ctx, client, cfg, workspaceDir, dataDir, req)
	case "create_discussion":
		return client.CreateDiscussion(ctx, hf.DiscussionOptions{RepoType: req.RepoType, RepoID: requestRepoID(req), Title: req.Title, Body: req.Body})
	case "comment_discussion":
		return client.CommentDiscussion(ctx, hf.DiscussionOptions{RepoType: req.RepoType, RepoID: requestRepoID(req), Number: req.Number, Body: req.Body})
	case "delete_repo":
		return client.DeleteRepo(ctx, req.RepoType, requestRepoID(req))
	default:
		return nil, fmt.Errorf("unknown huggingface operation %q", req.Operation)
	}
}

func hfJobRunOptions(cfg config.HuggingFaceConfig, req HuggingFaceRequest, token string) hf.JobRunOptions {
	timeout := req.TimeoutMinutes
	if timeout <= 0 {
		timeout = cfg.JobDefaultTimeoutMinutes
	}
	if cfg.JobMaxRuntimeMinutes > 0 && timeout > cfg.JobMaxRuntimeMinutes {
		timeout = cfg.JobMaxRuntimeMinutes
	}
	hardware := hfDefaultString(req.Hardware, "cpu-basic")
	secrets := map[string]string{}
	if req.InjectToken && strings.TrimSpace(token) != "" {
		secrets["HF_TOKEN"] = token
	}
	return hf.JobRunOptions{
		Command:        req.Command,
		Arguments:      req.Arguments,
		Image:          req.Image,
		Script:         req.Script,
		Hardware:       hardware,
		TimeoutMinutes: timeout,
		Env:            req.Env,
		Secrets:        secrets,
		Scheduled:      req.Scheduled,
		Schedule:       req.Schedule,
	}
}

func recordHuggingFaceJob(ctx context.Context, dataDir, operation, hardware string, req HuggingFaceRequest, result map[string]interface{}, runErr error) error {
	store, err := hf.OpenJobStore(dataDir)
	if err != nil {
		return err
	}
	defer store.Close()
	jobID := hf.ExtractJobID(result)
	if jobID == "" {
		// The ledger upserts by job ID, so a repeated clock reading would
		// overwrite the previous local record.
		jobID = "local-" + strconv.FormatInt(processUniqueNano(time.Now()), 10)
	}
	rec := hf.JobRecord{
		HFJobID:      jobID,
		Operation:    operation,
		Hardware:     hardware,
		Status:       hfFirstStringFromMap(result, "status", "state"),
		RequestJSON:  huggingFaceLedgerRequest(req),
		ResponseJSON: security.Scrub(hf.EncodeLedgerPayload(result)),
	}
	if runErr != nil {
		rec.Status = "error"
		rec.LastError = security.Scrub(runErr.Error())
	}
	return store.RecordJob(ctx, rec)
}

func attachHuggingFaceLedgerWarning(result map[string]interface{}, err error) {
	if result == nil || err == nil {
		return
	}
	result["ledger_warning"] = "remote job completed, but AuraGo could not update the local job ledger"
}

func huggingFaceLedgerRequest(req HuggingFaceRequest) string {
	redacted := req
	redacted.Script = ""
	redacted.Command = nil
	redacted.Arguments = nil
	redacted.Body = ""
	if len(req.Env) > 0 {
		redacted.Env = make(map[string]string, len(req.Env))
		for key := range req.Env {
			redacted.Env[key] = "[redacted]"
		}
	}
	return hf.EncodeLedgerPayload(redacted)
}

func huggingFaceDownloadRelative(req HuggingFaceRequest) string {
	dest := strings.TrimSpace(req.Destination)
	if dest == "" {
		dest = filepath.Join("huggingface", safeHFPathSegment(req.RepoType), safeHFPathSegment(requestRepoID(req)), filepath.FromSlash(strings.TrimLeft(req.Path, "/")))
	}
	return dest
}

func publishHuggingFaceDownload(ctx context.Context, client *hf.Client, workspaceDir, dataDir string, req HuggingFaceRequest) (hf.DownloadResult, error) {
	rootPath, rel, resolved, err := huggingFacePublishTarget(workspaceDir, huggingFaceDownloadRelative(req))
	if err != nil {
		return hf.DownloadResult{}, err
	}
	if err := refuseHuggingFaceProtectedPath(resolved, workspaceDir, dataDir); err != nil {
		return hf.DownloadResult{}, err
	}
	if err := requireChangeablePath(resolved); err != nil {
		return hf.DownloadResult{}, err
	}
	result, err := client.DownloadFile(ctx, hf.DownloadFileOptions{
		RepoType: req.RepoType, RepoID: requestRepoID(req), Revision: req.Revision, Path: req.Path,
	})
	if err != nil {
		return hf.DownloadResult{}, err
	}
	tempPath := result.Path
	defer os.Remove(tempPath)
	src, err := os.Open(tempPath)
	if err != nil {
		return hf.DownloadResult{}, err
	}
	defer src.Close()
	root, err := os.OpenRoot(rootPath)
	if err != nil {
		return hf.DownloadResult{}, fmt.Errorf("open Hugging Face workspace: %w", err)
	}
	defer root.Close()
	if err := writeRootFromReaderAtomic(root, rel, src, 0o600, false); err != nil {
		return hf.DownloadResult{}, err
	}
	result.Path = resolved
	return result, nil
}

func uploadHuggingFaceWorkspaceFile(ctx context.Context, client *hf.Client, cfg config.HuggingFaceConfig, workspaceDir, dataDir string, req HuggingFaceRequest) (map[string]interface{}, error) {
	resolved, err := validateHuggingFaceUploadSource(workspaceDir, req.LocalPath, cfg.MaxUploadMB)
	if err != nil {
		return nil, err
	}
	if err := refuseHuggingFaceProtectedPath(resolved, workspaceDir, dataDir); err != nil {
		return nil, err
	}
	rootPath, rel, _, err := huggingFacePublishTarget(workspaceDir, req.LocalPath)
	if err != nil {
		return nil, err
	}
	root, err := os.OpenRoot(rootPath)
	if err != nil {
		return nil, fmt.Errorf("open Hugging Face workspace: %w", err)
	}
	defer root.Close()
	file, err := root.Open(rel)
	if err != nil {
		return nil, fmt.Errorf("open Hugging Face upload source: %w", err)
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return nil, fmt.Errorf("stat Hugging Face upload source: %w", err)
	}
	if !info.Mode().IsRegular() {
		return nil, fmt.Errorf("Hugging Face upload source must be a regular file")
	}
	return client.UploadFile(ctx, hf.UploadFileOptions{
		RepoType: req.RepoType,
		RepoID:   requestRepoID(req),
		Revision: req.Revision,
		Path:     req.Path,
		Body:     file,
		Size:     info.Size(),
		Message:  req.Message,
	})
}

func refuseHuggingFaceProtectedPath(resolved, workspaceDir, dataDir string) error {
	snapshot := &config.Config{}
	snapshot.Directories.DataDir = dataDir
	if IsProtectedSystemPath(resolved, workspaceDir, snapshot) {
		return fmt.Errorf("Hugging Face path refers to protected AuraGo state")
	}
	return nil
}

func huggingFacePublishTarget(workspaceDir, requestedPath string) (rootPath, rel, resolved string, err error) {
	resolved, err = resolveHuggingFaceWorkspaceFile(workspaceDir, requestedPath)
	if err != nil {
		return "", "", "", err
	}
	rootPath, err = huggingFaceWorkspaceRoot(workspaceDir)
	if err != nil {
		return "", "", "", err
	}
	rel, err = filepath.Rel(rootPath, resolved)
	if err != nil || !filepath.IsLocal(rel) {
		return "", "", "", fmt.Errorf("Hugging Face path must stay inside the AuraGo workspace")
	}
	return rootPath, rel, resolved, nil
}

func huggingfaceAllowlistConfigured(cfg config.HuggingFaceConfig) bool {
	return len(cfg.AllowedRepos) > 0 || len(cfg.AllowedNamespaces) > 0
}

func huggingfaceAuthorizationToken(cfg config.HuggingFaceConfig, req HuggingFaceRequest, token string) string {
	token = strings.TrimSpace(token)
	if token == "" {
		return ""
	}
	op := normalizeHFOperation(req.Operation)
	if op == "whoami" || isHFJobReadOperation(op) || isHFJobMutationOperation(op) || isHFWriteOperation(op) {
		return token
	}
	if _, named := hfNamedReadIdentity(op, req); named && huggingfaceAllowlistConfigured(cfg) {
		return token
	}
	return ""
}

func hfNamedReadIdentity(op string, req HuggingFaceRequest) (string, bool) {
	switch op {
	case "get_model", "get_dataset", "get_space", "list_files", "download_file":
		return requestRepoID(req), true
	case "dataset_splits", "dataset_rows", "dataset_search", "dataset_filter", "dataset_parquet", "dataset_statistics":
		return req.Dataset, true
	default:
		return "", false
	}
}

func huggingFaceWorkspaceRoot(workspaceDir string) (string, error) {
	if strings.TrimSpace(workspaceDir) == "" {
		workspaceDir = filepath.Join("agent_workspace", "workdir")
	}
	workspaceRoot, err := filepath.EvalSymlinks(workspaceDir)
	if err != nil {
		workspaceRoot, err = filepath.Abs(workspaceDir)
		if err != nil {
			return "", fmt.Errorf("resolve Hugging Face workspace: %w", err)
		}
	}
	workspaceRoot, err = filepath.Abs(workspaceRoot)
	if err != nil {
		return "", fmt.Errorf("resolve Hugging Face workspace: %w", err)
	}
	return workspaceRoot, nil
}

func resolveHuggingFaceWorkspaceFile(workspaceDir, requestedPath string) (string, error) {
	if strings.TrimSpace(workspaceDir) == "" {
		workspaceDir = filepath.Join("agent_workspace", "workdir")
	}
	requestedPath = strings.TrimSpace(requestedPath)
	if requestedPath == "" {
		return "", fmt.Errorf("Hugging Face workspace path is required")
	}
	if filepath.IsAbs(requestedPath) || filepath.VolumeName(requestedPath) != "" {
		return "", fmt.Errorf("Hugging Face paths must be relative to the AuraGo workspace")
	}
	for _, part := range strings.FieldsFunc(filepath.ToSlash(requestedPath), func(r rune) bool { return r == '/' }) {
		if part == ".." {
			return "", fmt.Errorf("Hugging Face paths must not contain traversal components")
		}
	}
	workspaceRoot, err := huggingFaceWorkspaceRoot(workspaceDir)
	if err != nil {
		return "", err
	}
	resolved, err := secureResolveFinalPath(filepath.Join(workspaceRoot, filepath.Clean(requestedPath)))
	if err != nil {
		return "", err
	}
	inside, err := pathWithinDirectory(workspaceRoot, resolved)
	if err != nil {
		return "", err
	}
	if !inside {
		return "", fmt.Errorf("Hugging Face path must stay inside the AuraGo workspace")
	}
	return resolved, nil
}

func pathWithinDirectory(root, candidate string) (bool, error) {
	root, err := filepath.Abs(root)
	if err != nil {
		return false, err
	}
	candidate, err = filepath.Abs(candidate)
	if err != nil {
		return false, err
	}
	rel, err := filepath.Rel(root, candidate)
	if err != nil {
		return false, err
	}
	return rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) && !filepath.IsAbs(rel), nil
}

func validateHuggingFaceUploadSource(workspaceDir, requestedPath string, maxUploadMB int) (string, error) {
	resolved, err := resolveHuggingFaceWorkspaceFile(workspaceDir, requestedPath)
	if err != nil {
		return "", err
	}
	info, err := os.Stat(resolved)
	if err != nil {
		return "", fmt.Errorf("stat Hugging Face upload source: %w", err)
	}
	if !info.Mode().IsRegular() {
		return "", fmt.Errorf("Hugging Face upload source must be a regular file")
	}
	if maxUploadMB <= 0 {
		maxUploadMB = 10
	}
	if maxUploadMB > 10 {
		maxUploadMB = 10
	}
	if info.Size() > int64(maxUploadMB)*1024*1024 {
		return "", fmt.Errorf("upload exceeds huggingface.max_upload_mb (%d MB); AuraGo supports only small JSON uploads and does not yet implement Hugging Face LFS/Xet uploads", maxUploadMB)
	}
	return resolved, nil
}

func checkHFRepoAllowlist(cfg config.HuggingFaceConfig, repoID string) error {
	canonical, err := hf.CanonicalRepoID(repoID)
	if err != nil {
		return err
	}
	repoID = strings.ToLower(canonical)
	if !strings.Contains(repoID, "/") {
		return fmt.Errorf("Hugging Face repository access requires an explicit namespace/repository identity")
	}
	if len(cfg.AllowedRepos) == 0 && len(cfg.AllowedNamespaces) == 0 {
		return fmt.Errorf("Hugging Face repository access requires huggingface.allowed_repos or huggingface.allowed_namespaces")
	}
	if len(cfg.AllowedRepos) > 0 && !hfStringInList(repoID, cfg.AllowedRepos) {
		return fmt.Errorf("Hugging Face repo %q is not in huggingface.allowed_repos", repoID)
	}
	if len(cfg.AllowedNamespaces) > 0 {
		ns := repoID
		if idx := strings.Index(ns, "/"); idx >= 0 {
			ns = ns[:idx]
		}
		if !hfStringInList(ns, cfg.AllowedNamespaces) {
			return fmt.Errorf("Hugging Face namespace %q is not in huggingface.allowed_namespaces", ns)
		}
	}
	return nil
}

func hfToolJSON(status string, result interface{}, err error) string {
	payload := map[string]interface{}{"status": status}
	if err != nil {
		payload["message"] = err.Error()
	}
	if result != nil {
		payload["result"] = result
	}
	raw, marshalErr := json.Marshal(payload)
	if marshalErr != nil {
		return `{"status":"error","message":"failed to encode huggingface result"}`
	}
	return string(raw)
}

func normalizeHFOperation(op string) string {
	return strings.ToLower(strings.TrimSpace(op))
}

func isHFJobReadOperation(op string) bool {
	switch op {
	case "jobs_list", "job_get", "job_logs":
		return true
	default:
		return false
	}
}

func isHFJobMutationOperation(op string) bool {
	switch op {
	case "job_run_python", "job_run_uv_script", "job_run_container", "job_cancel":
		return true
	default:
		return false
	}
}

func isHFWriteOperation(op string) bool {
	switch op {
	case "create_repo", "upload_file", "create_discussion", "comment_discussion", "delete_repo":
		return true
	default:
		return false
	}
}

func isHFDeleteOperation(op string) bool {
	return op == "delete_repo"
}

func requestRepoID(req HuggingFaceRequest) string {
	return strings.TrimSpace(hfFirstNonEmpty(req.RepoID, req.Name))
}

func hfStringInList(value string, list []string) bool {
	value = strings.ToLower(strings.TrimSpace(value))
	for _, item := range list {
		if strings.ToLower(strings.TrimSpace(item)) == value {
			return true
		}
	}
	return false
}

func hfDefaultStringSlice(values, fallback []string) []string {
	if len(values) == 0 {
		return fallback
	}
	return values
}

func safeHFPathSegment(value string) string {
	value = strings.ReplaceAll(strings.TrimSpace(value), "\\", "_")
	value = strings.ReplaceAll(value, "/", "_")
	value = strings.ReplaceAll(value, "..", "_")
	if value == "" {
		return "default"
	}
	return value
}

func hfFirstNonEmpty(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return strings.TrimSpace(value)
		}
	}
	return ""
}

func hfDefaultString(value, fallback string) string {
	if strings.TrimSpace(value) == "" {
		return fallback
	}
	return strings.TrimSpace(value)
}

func hfFirstStringFromMap(values map[string]interface{}, keys ...string) string {
	for _, key := range keys {
		if value, ok := values[key].(string); ok && strings.TrimSpace(value) != "" {
			return strings.TrimSpace(value)
		}
	}
	return ""
}

func HuggingFaceLedgerJobs(ctx context.Context, dataDir string, limit int) ([]hf.JobRecord, error) {
	store, err := hf.OpenJobStore(dataDir)
	if err != nil {
		return nil, err
	}
	defer store.Close()
	return store.ListJobs(ctx, limit)
}

func ResolveHuggingFaceToken(cfg config.HuggingFaceConfig) string {
	return strings.TrimSpace(cfg.Token)
}
