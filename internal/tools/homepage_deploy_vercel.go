package tools

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"aurago/internal/security"
)

func normalizeVercelDeployTarget(target string) string {
	target = strings.ToLower(strings.TrimSpace(target))
	switch target {
	case "", "preview", "staging":
		return "preview"
	case "prod", "production":
		return "production"
	default:
		return target
	}
}

func detectHomepageFramework(projectRoot string) string {
	switch {
	case isNextJsProject(projectRoot):
		return "nextjs"
	case fileExists(filepath.Join(projectRoot, "astro.config.mjs")) || fileExists(filepath.Join(projectRoot, "astro.config.ts")) || fileExists(filepath.Join(projectRoot, "astro.config.js")):
		return "astro"
	case fileExists(filepath.Join(projectRoot, "nuxt.config.ts")) || fileExists(filepath.Join(projectRoot, "nuxt.config.js")):
		return "nuxtjs"
	case fileExists(filepath.Join(projectRoot, "vite.config.ts")) || fileExists(filepath.Join(projectRoot, "vite.config.js")) || fileExists(filepath.Join(projectRoot, "vite.config.mjs")):
		return "vite"
	case fileExists(filepath.Join(projectRoot, "package.json")):
		return "other"
	default:
		return "other"
	}
}

func fileExists(path string) bool {
	if path == "" {
		return false
	}
	info, err := os.Stat(path)
	return err == nil && !info.IsDir()
}

func extractVercelDeploymentURL(output string) string {
	for _, field := range strings.Fields(output) {
		field = strings.TrimSpace(strings.TrimRight(field, ".,;\"')"))
		if strings.HasPrefix(field, "https://") && strings.Contains(field, ".vercel.app") {
			return field
		}
	}
	return ""
}

func parseToolJSON(raw string) map[string]interface{} {
	var out map[string]interface{}
	_ = json.Unmarshal([]byte(raw), &out)
	return out
}

func vercelHTTPCode(result map[string]interface{}) int {
	switch value := result["http_code"].(type) {
	case float64:
		return int(value)
	case int:
		return value
	default:
		return 0
	}
}

func vercelScopeFlag(cfg VercelConfig) string {
	if id := strings.TrimSpace(cfg.TeamID); id != "" {
		return " --scope " + shellSingleQuote(id)
	}
	if slug := strings.TrimSpace(cfg.TeamSlug); slug != "" {
		return " --scope " + shellSingleQuote(slug)
	}
	return ""
}

func buildVercelDeployCommand(deploySubdir, projectRef, target string, cfg VercelConfig) string {
	scopeFlag := vercelScopeFlag(cfg)
	linkPrefix := ""
	if projectRef = strings.TrimSpace(projectRef); projectRef != "" {
		linkPrefix = fmt.Sprintf("vercel link --yes --token $VERCEL_TOKEN --project %s%s && ",
			shellSingleQuote(projectRef), scopeFlag)
	}
	return fmt.Sprintf("cd /workspace/%s && %svercel deploy --yes --archive=tgz --token $VERCEL_TOKEN --target=%s%s 2>&1",
		deploySubdir, linkPrefix, shellSingleQuote(target), scopeFlag)
}

func HomepageDeployVercel(cfg HomepageConfig, vcfg VercelConfig, projectDir, buildDir, projectID, target, alias, domain string, allowProjectManagement, allowDomainManagement bool, logger *slog.Logger) string {
	return homepageDeployVercel(cfg, vcfg, cfg.WorkspacePath, projectDir, buildDir, projectID, target, alias, domain, allowProjectManagement, allowDomainManagement, logger)
}

// The CLI can only read its own workspace mount. Studio supplies a separate,
// prevalidated static input instead of the editable project as its source.
func homepageDeployVercel(cfg HomepageConfig, vcfg VercelConfig, cliWorkspace, projectDir, buildDir, projectID, target, alias, domain string, allowProjectManagement, allowDomainManagement bool, logger *slog.Logger) string {
	if msg := vercelDeployError(vcfg); msg != "" {
		return msg
	}
	if strings.TrimSpace(vcfg.Token) == "" {
		return errJSON("Vercel token is required")
	}
	projectRef := strings.TrimSpace(vcfg.DefaultProjectID)
	requestedProject := strings.TrimSpace(projectID)
	createProject := projectRef == ""
	if createProject {
		if !allowProjectManagement || !vcfg.AllowProjectManagement || requestedProject == "" || strings.HasPrefix(requestedProject, "prj_") {
			return errJSON("Bind an existing project ID in vercel.default_project_id. Creating a new project requires vercel.allow_project_management and an explicit new project name.")
		}
		projectRef = requestedProject
	} else if !strings.HasPrefix(projectRef, "prj_") || (requestedProject != "" && requestedProject != projectRef) {
		return errJSON("Deployment must match the project ID bound in vercel.default_project_id; project names and folder fallbacks are not accepted.")
	}
	if strings.TrimSpace(vcfg.TeamSlug) != "" && strings.TrimSpace(vcfg.TeamID) == "" {
		return errJSON("Bind the Vercel team with vercel.team_id before deployment.")
	}
	if (strings.TrimSpace(alias) != "" || strings.TrimSpace(domain) != "") && !allowDomainManagement {
		return errJSON("Alias or domain assignment for Vercel requires vercel.allow_domain_management=true.")
	}
	// The token must never reach the ledger or a tool result: register it for
	// scrubbing before the deploy output is produced.
	security.RegisterSensitive(vcfg.Token)
	if cfg.WorkspacePath == "" {
		return errJSON("Homepage workspace path is not configured")
	}
	if projectDir == "" {
		projectDir = "."
	}
	if projectDir != "." {
		if err := sanitizeProjectDir(projectDir); err != nil {
			return errJSON("%v", err)
		}
	}
	if buildDir != "" && buildDir != "." {
		if err := sanitizeProjectDir(buildDir); err != nil {
			return errJSON("%v", err)
		}
	}

	projectRoot := filepath.Join(cfg.WorkspacePath, projectDir)
	if _, err := os.Stat(projectRoot); err != nil {
		return errJSON("Project directory does not exist: %s", projectRoot)
	}

	target = normalizeVercelDeployTarget(target)
	framework := detectHomepageFramework(projectRoot)
	projectInfo, projectInfoErr := homepageResolveProject(cfg, projectDir)
	if projectInfoErr != nil {
		return errJSON("%v", projectInfoErr)
	}

	teamID := strings.TrimSpace(vcfg.TeamID)
	personalID := ""
	if createProject && teamID == "" {
		// An unscoped POST can create a project on Vercel's default team before we can reject its owner.
		data, status, err := vercelRequest(vcfg, http.MethodGet, "/v2/user", nil)
		var account struct {
			User struct {
				ID            string          `json:"id"`
				DefaultTeamID json.RawMessage `json:"defaultTeamId"`
			} `json:"user"`
		}
		if err != nil || status != http.StatusOK || json.Unmarshal(data, &account) != nil || account.User.ID == "" ||
			(string(account.User.DefaultTeamID) != "null" && string(account.User.DefaultTeamID) != `""`) {
			return errJSON("Bind the target team in vercel.team_id before creating a new project. No project was created.")
		}
		personalID = account.User.ID
	}

	if projectInfo.HasPackageJSON {
		logger.Info("[Homepage] Attempting build before Vercel deploy", "dir", projectDir, "target", target)
		buildResult := homepageBuildWithAutoFixOptions(cfg, projectDir, logger, homepageBuildOptions{RequireDeployableOutput: false})
		var br map[string]interface{}
		if err := json.Unmarshal([]byte(buildResult), &br); err != nil {
			return errJSON("Homepage build returned an unreadable result: %v", err)
		}
		if s, _ := br["status"].(string); s == "error" {
			return decorateHomepageBuildFailure(buildResult, projectDir)
		}
	}

	candidate := homepageDeployCandidate{
		BuildDir:        ".",
		Path:            projectRoot,
		ContainerSubdir: projectDir,
		Kind:            "framework-source",
	}
	if strings.TrimSpace(buildDir) != "" && buildDir != "." && !projectInfo.HasPackageJSON {
		var candidateErr error
		candidate, candidateErr = homepageDetectDeployCandidate(cfg, projectDir, buildDir, framework)
		if candidateErr != nil {
			return errJSON("No valid Vercel static deploy output for %q: %v", projectDir, candidateErr)
		}
	} else if !projectInfo.HasPackageJSON {
		var candidateErr error
		candidate, candidateErr = homepageDetectDeployCandidate(cfg, projectDir, ".", framework)
		if candidateErr != nil {
			return errJSON("No valid Vercel static deploy output for %q: %v", projectDir, candidateErr)
		}
	}
	deploySubdir, staticOutputDeploy := homepageVercelDeploySubdir(projectDir, framework, buildDir, candidate, projectInfo.HasPackageJSON)
	if !projectInfo.HasPackageJSON {
		staticOutputDeploy = true
	}
	publicationHash := ""
	if staticOutputDeploy {
		// The Vercel CLI runs in the dev container, so its temporary upload
		// directory must be visible there. Never use it for local serving.
		snapshot, _, err := homepageStaticSnapshot(cfg, projectDir, candidate.BuildDir, cliWorkspace, ".aurago/published")
		if err != nil {
			return errJSON("Cannot prepare a private Vercel publication: %v", err)
		}
		defer snapshot.Close()
		copyAssetsToBuildDir(snapshot.root, cfg.DataDir, logger)
		candidate.IndexSHA256, err = homepageStaticIndexHash(snapshot.root)
		if err != nil {
			return errJSON("Vercel publication failed integrity checks: %v", err)
		}
		manifest, err := BuildHomepageArtifactManifest(HomepageConfig{WorkspacePath: snapshot.root}, 0, ".", 0, "", ".")
		if err != nil {
			return errJSON("Cannot hash Vercel publication: %v", err)
		}
		publicationHash = manifest.ArtifactHash
		deploySubdir, err = filepath.Rel(cliWorkspace, snapshot.root)
		if err != nil {
			return errJSON("Cannot resolve Vercel publication: %v", err)
		}
		deploySubdir = filepath.ToSlash(deploySubdir)
	}
	deployPath := filepath.Join(cliWorkspace, filepath.FromSlash(deploySubdir))
	if _, err := os.Stat(deployPath); err != nil {
		return errJSON("Deploy path does not exist: %s", deployPath)
	}
	manifestBuildDir := candidate.BuildDir
	if projectInfo.HasPackageJSON {
		manifestBuildDir = "."
	}
	if manifest, manifestErr := BuildHomepageArtifactManifest(cfg, 0, projectDir, 0, "", manifestBuildDir); manifestErr == nil {
		if writeErr := WriteHomepageArtifactManifest(cfg, manifest); writeErr != nil {
			logger.Warn("[Homepage] Vercel: failed to write deployment manifest", "project_dir", projectDir, "build_dir", manifestBuildDir, "error", writeErr)
		}
	} else {
		logger.Warn("[Homepage] Vercel: failed to build deployment manifest", "project_dir", projectDir, "build_dir", manifestBuildDir, "error", manifestErr)
	}

	var projectResult map[string]interface{}
	if createProject {
		// A name conflict is an error, never permission to adopt the existing project.
		projectResult = parseToolJSON(VercelCreateProject(vcfg, projectRef, framework, "", ""))
	} else {
		projectResult = parseToolJSON(VercelGetProject(vcfg, projectRef))
	}
	if projectResult["status"] != "ok" {
		return errJSON("Vercel project selection failed; no existing project is adopted or created as a fallback")
	}
	projectObj, ok := projectResult["project"].(map[string]interface{})
	if !ok {
		return errJSON("Vercel project identity is unavailable")
	}
	resolvedID, accountID := strVal(projectObj, "id"), strVal(projectObj, "account_id")
	if !strings.HasPrefix(resolvedID, "prj_") || (!createProject && resolvedID != projectRef) || accountID == "" {
		return errJSON("Vercel project identity does not match the configured binding")
	}
	if (teamID != "" && accountID != teamID) || (teamID == "" && strings.HasPrefix(accountID, "team_")) || (personalID != "" && accountID != personalID) {
		return errJSON("Vercel project does not match vercel.team_id")
	}
	projectRef = resolvedID
	cliProjectRef := resolvedID

	logger.Info("[Homepage] Deploying to Vercel", "project", projectRef, "path", deploySubdir, "target", target, "static_output", staticOutputDeploy)

	scopeFlag := vercelScopeFlag(vcfg)
	deployCmd := buildVercelDeployCommand(deploySubdir, cliProjectRef, target, vcfg)
	deployRaw := HomepageExec(cfg, deployCmd, []string{"VERCEL_TOKEN=" + vcfg.Token, "VERCEL_PROJECT_ID=" + projectRef, "VERCEL_ORG_ID=" + accountID}, logger)
	deployOutput := security.Scrub(extractOutput(deployRaw))

	var deployResp map[string]interface{}
	if err := json.Unmarshal([]byte(deployRaw), &deployResp); err == nil {
		if code, _ := deployResp["exit_code"].(float64); code != 0 {
			return errJSON("Vercel deployment failed for project %q. Output: %s", projectRef, truncateStr(strings.TrimSpace(deployOutput), 1200))
		}
	}

	deploymentURL := extractVercelDeploymentURL(deployOutput)
	if deploymentURL == "" {
		return errJSON("Vercel deploy finished but no deployment URL could be detected. Output: %s", truncateStr(strings.TrimSpace(deployOutput), 1200))
	}
	aliasResults := []map[string]interface{}{}
	aliasTargets := []string{}
	for _, candidate := range []string{alias, domain} {
		candidate = strings.TrimSpace(candidate)
		if candidate == "" {
			continue
		}
		alreadyQueued := false
		for _, existing := range aliasTargets {
			if existing == candidate {
				alreadyQueued = true
				break
			}
		}
		if !alreadyQueued {
			aliasTargets = append(aliasTargets, candidate)
		}
	}
	if len(aliasTargets) > 0 && !allowDomainManagement {
		return errJSON("Alias or domain assignment for Vercel requires vercel.allow_domain_management=true.")
	}

	for _, candidate := range aliasTargets {
		if strings.EqualFold(candidate, strings.TrimSpace(domain)) {
			addResult := parseToolJSON(VercelAddDomain(vcfg, projectRef, candidate))
			addStatus, _ := addResult["status"].(string)
			if addStatus != "ok" {
				httpCode := vercelHTTPCode(addResult)
				msg, _ := addResult["message"].(string)
				if httpCode != 409 && !strings.Contains(strings.ToLower(msg), "already") {
					return errJSON("Vercel domain %q could not be added to project %q: %s", candidate, projectRef, truncateStr(msg, 500))
				}
			}
			verifyResult := parseToolJSON(VercelVerifyDomain(vcfg, projectRef, candidate))
			aliasResults = append(aliasResults, map[string]interface{}{
				"type":   "domain",
				"value":  candidate,
				"verify": verifyResult,
			})
		}

		aliasCmd := fmt.Sprintf("cd /workspace/%s && vercel alias set %s %s --token $VERCEL_TOKEN%s 2>&1",
			deploySubdir, shellSingleQuote(deploymentURL), shellSingleQuote(candidate), scopeFlag)
		aliasRaw := HomepageExec(cfg, aliasCmd, []string{"VERCEL_TOKEN=" + vcfg.Token}, logger)
		aliasOutput := security.Scrub(extractOutput(aliasRaw))
		var aliasResp map[string]interface{}
		if err := json.Unmarshal([]byte(aliasRaw), &aliasResp); err == nil {
			if code, _ := aliasResp["exit_code"].(float64); code != 0 {
				return errJSON("Vercel deployment succeeded, but alias assignment for %q failed. Output: %s", candidate, truncateStr(strings.TrimSpace(aliasOutput), 1200))
			}
		}
		aliasResults = append(aliasResults, map[string]interface{}{
			"type":   "alias",
			"value":  candidate,
			"output": strings.TrimSpace(aliasOutput),
		})
	}

	deploymentDetails := parseToolJSON(VercelListDeployments(vcfg, projectRef))
	deploymentID := ""
	verifyTargets := append([]string{}, aliasTargets...)
	if deployments, ok := deploymentDetails["deployments"].([]interface{}); ok {
		for _, item := range deployments {
			deployment, ok := item.(map[string]interface{})
			if !ok {
				continue
			}
			urlStr := strVal(deployment, "url")
			if urlStr != "" && !strings.HasPrefix(urlStr, "https://") && !strings.HasPrefix(urlStr, "http://") {
				urlStr = "https://" + urlStr
			}
			if urlStr == deploymentURL {
				deploymentID = strVal(deployment, "id")
				if target == "production" && len(verifyTargets) == 0 {
					if aliases, ok := deployment["aliases"].([]interface{}); ok {
						for _, value := range aliases {
							if alias, ok := value.(string); ok && alias != "" {
								verifyTargets = append(verifyTargets, alias)
							}
						}
					}
				}
				break
			}
		}
	}
	if target == "production" && len(aliasTargets) == 0 && deploymentID != "" {
		aliases := parseToolJSON(VercelListAliases(vcfg, projectRef, deploymentID))
		if items, ok := aliases["aliases"].([]interface{}); ok {
			for _, item := range items {
				if item, ok := item.(map[string]interface{}); ok && strVal(item, "alias") != "" {
					verifyTargets = append(verifyTargets, strVal(item, "alias"))
				}
			}
		}
	}
	if len(verifyTargets) == 0 {
		verifyTargets = append(verifyTargets, deploymentURL)
	}
	var verify homepageVerifyResult
	aliasObservations := []homepageVerifyResult{}
	for _, verifyURL := range verifyTargets {
		verify = homepageVerifyDeploymentExpected(verifyURL, candidate.IndexSHA256, cfg.Context)
		aliasObservations = append(aliasObservations, verify)
		if target == "production" && len(aliasTargets) == 0 {
			if verify.Status == "ok" {
				break
			}
			continue
		}
		if verify.Status != "ok" {
			out, _ := json.Marshal(map[string]interface{}{
				"status": "partial_success", "verified": false, "retry_safe": false,
				"message":    "Vercel upload completed but content verification failed: " + verify.Message,
				"project_id": projectRef, "project_dir": projectDir, "deployment_url": deploymentURL, "deployment_id": deploymentID,
				"verified_url": verify.URL, "expected_content_sha256": candidate.IndexSHA256, "content_sha256": verify.ContentSHA256,
			})
			return string(out)
		}
	}
	if verify.Status != "ok" {
		out, _ := json.Marshal(map[string]interface{}{"status": "partial_success", "verified": false, "retry_safe": false, "message": "Vercel upload completed but no public production URL passed content verification: " + verify.Message, "project_id": projectRef, "project_dir": projectDir, "deployment_id": deploymentID, "deployment_url": deploymentURL, "alias_observations": aliasObservations})
		return string(out)
	}

	result := map[string]interface{}{
		"status":      "ok",
		"message":     "Vercel deployment complete",
		"project_id":  projectRef,
		"project_dir": projectDir,
		"deploy_path": filepath.ToSlash(deploySubdir),
		"deploy_strategy": func() string {
			if staticOutputDeploy {
				return "static-output"
			}
			return "framework-source"
		}(),
		"target":                  target,
		"deployment_url":          deploymentURL,
		"verified":                true,
		"content_verified":        candidate.IndexSHA256 != "",
		"verified_url":            verify.URL,
		"content_sha256":          verify.ContentSHA256,
		"expected_content_sha256": candidate.IndexSHA256,
		"publication_hash":        publicationHash,
		"alias_observations":      aliasObservations,
		"aliases":                 aliasResults,
		"output":                  strings.TrimSpace(deployOutput),
	}
	if deploymentID != "" {
		result["deployment_id"] = deploymentID
	}
	out, _ := json.Marshal(result)
	return string(out)
}

// HomepagePublishToLocal rebuilds and refreshes the local web server.
// For plain HTML projects (no build script), the build step is skipped and
// the project directory is served directly.
