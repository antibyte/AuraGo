package render

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/url"
	"os"
	"slices"
	"sync"
	"time"

	"aurago/internal/security"
	"aurago/internal/storymaker"
)

// compileCheckLimit bounds one compile check, browser probe included. A variable, so a test can shorten it.
var compileCheckLimit = 60 * time.Second

// stillsLimitFactor widens compileCheckLimit when the run also takes stills.
const stillsLimitFactor = 3

const (
	// compileOnlyAnswer is the error of the report answer. host-render.js ends on any answer without start.
	compileOnlyAnswer = "compile_only"
	// Reasons a check could not run. None of them says anything about the story.
	compileReasonTimeout = "compile_timeout"
	compileReasonCrashed = "browser_crashed"
	compileReasonSetup   = "compile_setup"

	compileProxyConnections = 400
	compileProxyBytes       = int64(256) << 20
	compileShutdownWait     = 2 * time.Second
	compileMaxFrames        = math.MaxInt32
	compileSceneFix         = "Rewrite this scene with patch_scene or put_scene, then check again."
	compileCodeSceneFix     = "Read the source with storymaker_story operation get_code, fix it, save it with put_code, then check again. patch_scene and put_scene cannot change a code scene's source."
	compileMaxSceneErrors   = 16
)

// compileCheckReport is the part of the report a compile check keeps. parseReport validates the same body.
type compileCheckReport struct {
	FrameCount  int                      `json:"frame_count"`
	Scenes      []compileCheckScene      `json:"scenes"`
	Issues      []storymaker.Issue       `json:"issues"`
	Checks      []storymaker.Issue       `json:"checks"`
	Layout      []storymaker.LayoutScene `json:"layout"`
	LayoutError string                   `json:"layout_error"`
	ProbeError  string                   `json:"probe_error"`
}

type compileCheckScene struct {
	Kind       string            `json:"kind"`
	ID         string            `json:"id"`
	StartFrame int               `json:"start_frame"`
	EndFrame   int               `json:"end_frame"`
	Cues       []compileCheckCue `json:"cues"`
}

type compileCheckCue struct {
	Marker int     `json:"marker"`
	AtMS   float64 `json:"at_ms"`
}

// CompileCheck compiles the saved story in the real page and stops after the report: no FFmpeg, no frames, no download.
// A check that cannot run answers Available false with a Reason. A cancelled ctx returns its error. A page or compile
// failure is an issue with code compile_failed. Cue times are scene-local, as the report gives them.
func (r *Runner) CompileCheck(ctx context.Context, projectID string, st Settings) (storymaker.CompileSummary, error) {
	limit := compileCheckLimit
	if st.Stills || len(st.Shots) > 0 {
		limit *= stillsLimitFactor
	}
	checkCtx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	if r.deps.Browsers == nil {
		return compileUnavailable(ctx, CodeBrowserUnavailable)
	}
	status, bin := r.deps.Browsers.resolve(checkCtx, st.BrowserPath, false, nil)
	if !status.Ready {
		return compileUnavailable(ctx, CodeBrowserUnavailable)
	}
	plan, err := r.prepareCore(checkCtx, projectID, "", st, RenderOptions{}, nil)
	if err != nil {
		var refused *PrepareError
		if errors.As(err, &refused) {
			return compileUnavailable(ctx, refused.Code)
		}
		return storymaker.CompileSummary{}, err
	}
	return r.compileInBrowser(ctx, checkCtx, plan, bin, st)
}

// compileUnavailable is the answer of a check that could not run. A cancelled job is no such answer.
func compileUnavailable(ctx context.Context, reason string) (storymaker.CompileSummary, error) {
	if err := ctx.Err(); err != nil {
		return storymaker.CompileSummary{}, err
	}
	return storymaker.CompileSummary{Reason: reason}, nil
}

func (r *Runner) compileInBrowser(ctx, checkCtx context.Context, plan *Plan, bin string, st Settings) (storymaker.CompileSummary, error) {
	setupFailed := func(err error) (storymaker.CompileSummary, error) {
		r.deps.Logger.Warn("[Storymaker] The compile check could not start", "error", err)
		return compileUnavailable(ctx, compileReasonSetup)
	}
	root := StagingRoot(r.deps.Dir)
	if err := os.MkdirAll(root, 0o700); err != nil {
		return setupFailed(err)
	}
	staging, err := os.MkdirTemp(root, "compile-")
	if err != nil {
		return setupFailed(err)
	}
	defer os.RemoveAll(staging)
	snap, err := (&renderRun{r: r, plan: plan}).snapshot()
	if err != nil {
		return setupFailed(err)
	}
	prefix, err := NewPrefix()
	if err != nil {
		return setupFailed(err)
	}
	token, err := NewPrefix()
	if err != nil {
		return setupFailed(err)
	}
	width, height := CanvasSize(plan.Story.Format.Aspect)
	fps := plan.Story.Format.FPS
	if fps <= 0 {
		fps = storymaker.DefaultFPS
	}
	frameLimit := int(st.Limits.MaxDurationSeconds) * fps
	if frameLimit <= 0 {
		frameLimit = st.MaxDurationSeconds * fps
	}
	// With stills the page stays open and Go drives its screenshots; without them the report ends the run.
	compileTransport, reportAnswer := DefaultTransport, ReportAnswer{Error: compileOnlyAnswer, Message: "This page only compiles the story."}
	if st.Stills || len(st.Shots) > 0 {
		compileTransport, reportAnswer = TransportScreenshot, ReportAnswer{Start: true}
	}
	reports := make(chan []byte, 1)
	// Fatal page errors end the wait at once; errors the page survives are collected and merged into the report.
	collector := &sceneErrorCollector{}
	fatal := make(chan struct{}, 1)
	// No workers: helper workers would only start up for frames that never come.
	listener, err := StartListener(prefix, snap, PageParams{Width: width, Height: height, FPS: fps, Transport: compileTransport, FrameLimit: frameLimit, FrameDeadlineMS: frameDeadlineMS, Layout: true, Token: token, AudioInfo: plan.AudioJSON},
		Hooks{
			Report: func(body []byte) ReportAnswer {
				select {
				case reports <- body:
				default:
				}
				return reportAnswer
			},
			Error: func(e PageError) {
				if collector.add(e) {
					return
				}
				select {
				case fatal <- struct{}{}:
				default:
				}
			},
		})
	if err != nil {
		return setupFailed(err)
	}
	defer listener.Close()
	origin, err := url.Parse(listener.Origin())
	if err != nil {
		return setupFailed(err)
	}
	proxy, err := security.StartStrictCaptureProxy(origin, security.CaptureProxyLimits{
		MaxConcurrent:         16,
		MaxConnections:        compileProxyConnections,
		MaxBytes:              compileProxyBytes,
		ResponseHeaderTimeout: proxyHeaderTimeout,
	})
	if err != nil {
		return setupFailed(err)
	}
	defer proxy.Close()
	opts := sessionOptions{Bin: bin, Profile: staging + string(os.PathSeparator) + "profile", ProxyAddr: proxy.Addr(), Base: listener.Base(), Width: width, Height: height}
	if r.deps.SessionTweak != nil {
		r.deps.SessionTweak(&opts)
	}
	page, err := r.deps.OpenPage(checkCtx, opts)
	if err != nil {
		r.deps.Logger.Warn("[Storymaker] The compile check could not open a browser", "issue", launchIssue(err))
		return compileUnavailable(ctx, CodeBrowserUnavailable)
	}
	defer page.Close()
	if err := page.Navigate(checkCtx, listener.Base()+"/"); err != nil {
		return setupFailed(err)
	}

	ids := make([]string, len(plan.Story.Scenes))
	for i := range plan.Story.Scenes {
		ids[i] = plan.Story.Scenes[i].ID
	}
	blocks, captionText, maxEvents := planReportBlocks(plan)
	codeScenes := map[string]bool{}
	for i := range plan.Story.Scenes {
		if plan.Story.Scenes[i].Kind == "code" {
			codeScenes[plan.Story.Scenes[i].ID] = true
		}
	}
	want := reportExpect{CodeScenes: codeScenes, FPS: fps, Width: width, Height: height, MaxFrames: compileMaxFrames, CatalogVersion: r.deps.Catalog.Version(),
		Catalog: r.deps.Catalog, SFXEvents: sfxEventBound(&plan.Story, r.deps.Catalog), SceneIDs: ids,
		Blocks: blocks, CaptionText: captionText, MaxEvents: maxEvents, Prefix: prefix, Token: token}
	// Errors the page collected before it gave up: real findings, so they beat "unavailable".
	collectedOr := func(reason string) (storymaker.CompileSummary, error) {
		if err := ctx.Err(); err != nil {
			return storymaker.CompileSummary{}, err
		}
		if found := collector.list(); len(found) > 0 {
			return mergeSceneErrors(storymaker.CompileSummary{Available: true}, found, want), nil
		}
		return compileUnavailable(ctx, reason)
	}
	select {
	case <-checkCtx.Done():
		return collectedOr(compileReasonTimeout)
	case <-page.Crashed():
		return collectedOr(compileReasonCrashed)
	case <-fatal:
		return mergeSceneErrors(storymaker.CompileSummary{Available: true}, collector.list(), want), nil
	case body := <-reports:
		summary := summarizeCompileReport(body, want, frameLimit)
		if summary.Available {
			summary = mergeSceneErrors(summary, collector.list(), want)
		}
		if summary.LayoutError != "" {
			r.deps.Logger.Warn("[Storymaker] The layout measurement of the compile check failed", "issue", summary.LayoutError)
		}
		// The stills are taken before the listener shuts down: the page still needs it while it renders a frame.
		if st.Stills && summary.Available && !storymaker.HasErrors(summary.Issues) {
			r.captureStills(checkCtx, page, &summary, fps, frameLimit, prefix, token)
		}
		if len(st.Shots) > 0 && summary.Available && !storymaker.HasErrors(summary.Issues) {
			r.captureShots(checkCtx, page, &summary, st.Shots, st.ShotSheet, fps, frameLimit, prefix, token)
		}
		// Shutdown lets the handler finish, so the page reads its answer. Close would cut it.
		shutdownCtx, stop := context.WithTimeout(context.Background(), compileShutdownWait)
		_ = listener.srv.Shutdown(shutdownCtx)
		stop()
		return summary, nil
	}
}

// summarizeCompileReport turns a report into the summary. An error issue keeps its scene, so the model can fix it. The
// frame limit is no refusal here: a film over it is reported as over_target.
func summarizeCompileReport(body []byte, want reportExpect, frameLimit int) storymaker.CompileSummary {
	var rep compileCheckReport
	if err := json.Unmarshal(body, &rep); err != nil {
		return compileFailure(want, "", "The compile report is not valid JSON.")
	}
	issues := cleanCompileIssues(rep.Issues, want)
	if storymaker.HasErrors(issues) {
		return storymaker.CompileSummary{Available: true, Issues: issues}
	}
	if _, refusal := parseReport(body, want); refusal != nil {
		return compileFailure(want, "", refusal.Message)
	}
	if frameLimit > 0 && rep.FrameCount > frameLimit {
		issues = append(issues, storymaker.Issue{
			Severity: storymaker.SeverityWarning, Path: "/scenes", Code: storymaker.CodeOverTarget,
			Message: fmt.Sprintf("The film runs %d seconds, and an export allows at most %d seconds.", rep.FrameCount/want.FPS, frameLimit/want.FPS),
			Fix:     "Shorten the narration or remove a scene.",
		})
	}
	probe := cleanProbeFindings(rep.Checks, want)
	if rep.ProbeError != "" && !slices.ContainsFunc(probe, func(is storymaker.Issue) bool { return is.Code == storymaker.CodeFlashUnverified }) {
		// The probe or its judging threw: flashing was not checked, which is the open check flash_unverified and never a pass.
		first := ""
		if len(want.SceneIDs) > 0 {
			first = want.SceneIDs[0]
		}
		probe = append(probe, storymaker.Issue{
			Severity: storymaker.SeverityWarning, SceneID: first, Path: "/scenes/0", Code: storymaker.CodeFlashUnverified,
			Message: "The flash probe failed, so flashing was not checked: " + want.clean(rep.ProbeError, 200),
			Fix:     "Nothing to fix in the story; check again.",
		})
	}
	issues = storymaker.CapIssues(append(issues, probe...), storymaker.MaxHTTPIssues)
	scenes := make([]storymaker.CompileScene, 0, len(rep.Scenes))
	storyboard, code := 0, 0
	for _, sc := range rep.Scenes {
		if sc.Kind == "code" {
			code++
		} else {
			storyboard++
		}
	}
	// The story order is Go's: parseReport has checked that the page lists the scenes of the story in this order.
	storyIndex := make(map[string]int, len(want.SceneIDs))
	for i, id := range want.SceneIDs {
		storyIndex[id] = i
	}
	var layout []storymaker.LayoutScene
	kept := map[string]bool{}
	for _, block := range rep.Layout {
		// The page is trusted for geometry only: a block for a scene the story does not have, or a second one, is dropped, and
		// the index of the scene is the story's, whatever the page wrote. Findings and stills point at /scenes/<index>.
		if index, ok := storyIndex[block.ID]; ok && !kept[block.ID] {
			kept[block.ID] = true
			block.Index = index
			layout = append(layout, cleanLayoutScene(block, want))
		}
	}
	for _, sc := range rep.Scenes {
		scene := storymaker.CompileScene{ID: sc.ID, StartMS: compileFrameMS(sc.StartFrame, want.FPS), EndMS: compileFrameMS(sc.EndFrame, want.FPS)}
		for _, cue := range sc.Cues {
			scene.CuesMS = append(scene.CuesMS, storymaker.CompileCue{Marker: cue.Marker, AtMS: int64(math.Round(cue.AtMS))})
		}
		scenes = append(scenes, scene)
	}
	return storymaker.CompileSummary{
		Available: true, DurationMS: compileFrameMS(rep.FrameCount, want.FPS), Scenes: scenes, Issues: issues,
		Layout: layout, StoryboardScenes: storyboard, CodeScenes: code, LayoutError: clip(withoutSecrets(rep.LayoutError, want.Prefix, want.Token), 200),
	}
}

// layoutMaxBoxes bounds the actors, props, texts and blocks the page may report for one scene. A story holds far fewer.
const layoutMaxBoxes = 64

// cleanLayoutScene removes the render secrets from the ids the page wrote into a layout block and bounds their length and
// their number. The boxes and numbers stay: they are geometry, and Go decides what they mean.
func cleanLayoutScene(block storymaker.LayoutScene, want reportExpect) storymaker.LayoutScene {
	block.ID = want.clean(block.ID, 60)
	block.Actors = slices.Clone(block.Actors[:min(len(block.Actors), layoutMaxBoxes)])
	for i := range block.Actors {
		block.Actors[i].ID = want.clean(block.Actors[i].ID, 60)
	}
	block.Props = slices.Clone(block.Props[:min(len(block.Props), layoutMaxBoxes)])
	for i := range block.Props {
		block.Props[i].ID = want.clean(block.Props[i].ID, 60)
		block.Props[i].Item = want.clean(block.Props[i].Item, 60)
	}
	block.Texts = slices.Clone(block.Texts[:min(len(block.Texts), layoutMaxBoxes)])
	for i := range block.Texts {
		block.Texts[i].ID = want.clean(block.Texts[i].ID, 60)
	}
	block.Blocks = slices.Clone(block.Blocks[:min(len(block.Blocks), layoutMaxBoxes)])
	for i := range block.Blocks {
		block.Blocks[i].ID = want.clean(block.Blocks[i].ID, 60)
		block.Blocks[i].Kind = want.clean(block.Blocks[i].Kind, 20)
		block.Blocks[i].Layout = want.clean(block.Blocks[i].Layout, 20)
	}
	return block
}

// probeCodes are the codes the frame probe of the page may report. The page is trusted for measurements only: any other
// code is dropped, and a probe finding is always a warning, never an error that fails the check.
var probeCodes = []string{storymaker.CodeFlash, storymaker.CodeFlashUnverified, storymaker.CodeDeadStretch, storymaker.CodeFirstFrameEmpty, storymaker.CodePop}

// cleanProbeFindings keeps the page's probe findings that have a probe code, as warnings, cleaned like the other issues.
func cleanProbeFindings(list []storymaker.Issue, want reportExpect) []storymaker.Issue {
	kept := make([]storymaker.Issue, 0, len(list))
	for _, is := range list {
		if !slices.Contains(probeCodes, is.Code) {
			continue
		}
		is.Severity = storymaker.SeverityWarning
		kept = append(kept, is)
	}
	return cleanCompileIssues(kept, want)
}

// cleanCompileIssues removes the render secrets from the page's text and bounds it. An error issue becomes compile_failed
// and keeps its own code in the message.
func cleanCompileIssues(list []storymaker.Issue, want reportExpect) []storymaker.Issue {
	out := make([]storymaker.Issue, 0, len(list))
	for _, is := range list {
		is.SceneID = want.clean(is.SceneID, 60)
		if !knownCompileScene(want, is.SceneID) {
			is.SceneID = ""
		}
		is.Path = want.clean(is.Path, 200)
		is.Message = want.clean(is.Message, 400)
		is.Fix = want.clean(is.Fix, 400)
		is.Code = want.clean(is.Code, 60)
		switch is.Severity {
		case storymaker.SeverityError:
			is.Message = is.Code + ": " + is.Message
			is.Code = storymaker.CodeCompileFailed
			if is.Fix == "" && is.SceneID != "" {
				is.Fix = want.sceneFix(is.SceneID)
			}
		case storymaker.SeverityWarning, storymaker.SeverityMinor:
		default:
			is.Severity = storymaker.SeverityMinor
		}
		out = append(out, is)
	}
	return storymaker.CapIssues(out, storymaker.MaxHTTPIssues)
}

func compileFailure(want reportExpect, sceneID, message string) storymaker.CompileSummary {
	issue := storymaker.Issue{Severity: storymaker.SeverityError, SceneID: sceneID, Code: storymaker.CodeCompileFailed, Message: message}
	if sceneID != "" {
		issue.Fix = want.sceneFix(sceneID)
	}
	return storymaker.CompileSummary{Available: true, Issues: []storymaker.Issue{issue}}
}

// sceneFix is the repair hint of a failed scene: a code scene is changed with get_code and put_code only.
func (e reportExpect) sceneFix(sceneID string) string {
	if e.CodeScenes[sceneID] {
		return compileCodeSceneFix
	}
	return compileSceneFix
}

// sceneErrorCollector keeps the page errors of one compile check: the first per scene, at most compileMaxSceneErrors.
type sceneErrorCollector struct {
	mu   sync.Mutex
	errs []PageError
}

// add records e and reports whether the page goes on after it: only an error marked continues and tied to a scene does.
// Every other error is fatal, but is still kept so the failure can name it next to the scene errors.
func (c *sceneErrorCollector) add(e PageError) (continues bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	continues = e.Continues && e.SceneID != ""
	if len(c.errs) >= compileMaxSceneErrors {
		return continues
	}
	if e.SceneID != "" && slices.ContainsFunc(c.errs, func(o PageError) bool { return o.SceneID == e.SceneID }) {
		return continues
	}
	c.errs = append(c.errs, e)
	return continues
}

func (c *sceneErrorCollector) list() []PageError {
	c.mu.Lock()
	defer c.mu.Unlock()
	return slices.Clone(c.errs)
}

// mergeSceneErrors adds the page errors to the summary as compile_failed error issues. A scene that already has an error
// issue keeps it. A page error of an unknown scene becomes an issue without a scene. The text is cleaned like the report's.
func mergeSceneErrors(summary storymaker.CompileSummary, errs []PageError, want reportExpect) storymaker.CompileSummary {
	summary.Available = true
	sceneIndex := map[string]int{}
	for i, id := range want.SceneIDs {
		sceneIndex[id] = i
	}
	issues := slices.Clone(summary.Issues)
	for _, e := range errs {
		sceneID := ""
		if knownCompileScene(want, e.SceneID) {
			sceneID = e.SceneID
		}
		if sceneID != "" && slices.ContainsFunc(issues, func(is storymaker.Issue) bool {
			return is.SceneID == sceneID && is.Severity == storymaker.SeverityError
		}) {
			continue
		}
		is := storymaker.Issue{
			Severity: storymaker.SeverityError, SceneID: sceneID, Code: storymaker.CodeCompileFailed,
			Message: want.clean(e.Code+": "+e.Message, 400),
		}
		if sceneID != "" {
			is.Path = fmt.Sprintf("/scenes/%d", sceneIndex[sceneID])
			is.Fix = want.sceneFix(sceneID)
		}
		issues = append(issues, is)
	}
	summary.Issues = storymaker.CapIssues(issues, storymaker.MaxHTTPIssues)
	return summary
}

func knownCompileScene(want reportExpect, id string) bool {
	for _, known := range want.SceneIDs {
		if known == id {
			return true
		}
	}
	return false
}

func compileFrameMS(frames, fps int) int64 {
	return int64(math.Round(float64(frames) * 1000 / float64(fps)))
}
