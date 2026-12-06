package server

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"os/exec"
	"strings"
	"testing"
	"time"

	"aurago/internal/agent"
	"aurago/internal/desktop"
	"aurago/internal/videostudio"
)

func TestVideoStudioSafeMediaContentTypeAndFilename(t *testing.T) {
	if ct, attach := videoStudioSafeMediaContentType(videostudio.AssetImage, "evil.svg"); ct != "application/octet-stream" || !attach {
		t.Fatalf("svg image = (%q, %v), want application/octet-stream attachment", ct, attach)
	}
	if ct, attach := videoStudioSafeMediaContentType(videostudio.AssetImage, "ok.png"); ct != "image/png" || attach {
		t.Fatalf("png image = (%q, %v), want inline image/png", ct, attach)
	}
	if ct, attach := videoStudioSafeMediaContentType(videostudio.AssetAudio, "mix.m4a"); ct != "audio/mp4" || attach {
		t.Fatalf("m4a audio = (%q, %v), want inline audio/mp4", ct, attach)
	}
	if ct, attach := videoStudioSafeMediaContentType(videostudio.AssetLUT, "grade.cube"); ct != "text/plain; charset=utf-8" || !attach {
		t.Fatalf("lut = (%q, %v), want text/plain attachment", ct, attach)
	}

	cleaned := safeVideoStudioFilename(`..\..\secret..clip?.mp4`)
	if strings.Contains(cleaned, "..") || strings.ContainsAny(cleaned, `/\?`) || !strings.HasSuffix(cleaned, ".mp4") {
		t.Fatalf("safeVideoStudioFilename = %q", cleaned)
	}
}

func TestVideoStudioOversizedJSONReturns413(t *testing.T) {
	s, _, writeToken := videoStudioAPIFixture(t)
	oversized := bytes.Repeat([]byte("a"), videoStudioJSONLimit+64)
	body := append([]byte(`{"name":"`), oversized...)
	body = append(body, []byte(`"}`)...)
	w := videoStudioAPIRequest(s, writeToken, http.MethodPost, "/projects", bytes.NewReader(body), nil)
	if w.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized create status = %d %s, want 413", w.Code, w.Body.String())
	}
	if !strings.Contains(w.Body.String(), `"request_too_large"`) {
		t.Fatalf("expected request_too_large code, got %s", w.Body.String())
	}
}

func TestVideoStudioServedMediaSetsSandboxCSP(t *testing.T) {
	s, readToken, writeToken := videoStudioAPIFixture(t)
	project, _ := videoStudioAPICreate(t, s, writeToken)
	svc, _, _ := vspServices(t, s)
	manager, _ := s.videoStudioManager()
	assetID := uidNew()
	relPath := "media/" + assetID + "_frame.png"
	if err := svc.CreateDirectory(context.Background(), videoStudioProjectPath(project.ID)+"/media", desktop.SourceUser); err != nil {
		t.Fatal(err)
	}
	raw := []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}
	if _, err := svc.WriteFileStreamConditional(context.Background(), videoStudioProjectPath(project.ID)+"/"+relPath, bytes.NewReader(raw), int64(len(raw)), desktop.SourceUser, nil); err != nil {
		t.Fatal(err)
	}
	if err := manager.recordMedia(videoStudioMediaRecord{
		ProjectID: project.ID,
		Asset:     videostudio.Asset{ID: assetID, Name: "frame.png", Kind: videostudio.AssetImage, Path: relPath, Width: 2, Height: 2},
		Path:      relPath,
		CreatedAt: time.Now().UTC(),
	}); err != nil {
		t.Fatal(err)
	}

	w := videoStudioAPIRequest(s, readToken, http.MethodGet, "/projects/"+project.ID+"/media/"+assetID, nil, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("GET media = %d %s", w.Code, w.Body.String())
	}
	if got := w.Header().Get("Content-Security-Policy"); !strings.Contains(got, "sandbox") {
		t.Fatalf("Content-Security-Policy = %q, want sandbox", got)
	}
	if got := w.Header().Get("X-Content-Type-Options"); got != "nosniff" {
		t.Fatalf("X-Content-Type-Options = %q, want nosniff", got)
	}
	if got := w.Header().Get("Content-Type"); got != "image/png" {
		t.Fatalf("Content-Type = %q, want image/png", got)
	}
}

func TestVideoStudioFrameExportAndRenderAudioOnly(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg is not installed")
	}
	s, _, writeToken := videoStudioAPIFixture(t)
	project, etag := videoStudioAPICreate(t, s, writeToken)

	// Upload a valid PNG asset into the project via Multipart upload or recordMedia + project update.
	svc, manager, _ := vspServices(t, s)
	assetID := uidNew()
	relPath := "media/" + assetID + "_bg.png"
	if err := svc.CreateDirectory(context.Background(), videoStudioProjectPath(project.ID)+"/media", desktop.SourceUser); err != nil {
		t.Fatal(err)
	}
	var pngBuf bytes.Buffer
	img := image.NewRGBA(image.Rect(0, 0, 16, 16))
	for y := 0; y < 16; y++ {
		for x := 0; x < 16; x++ {
			img.SetRGBA(x, y, color.RGBA{R: 20, G: 120, B: 220, A: 255})
		}
	}
	if err := png.Encode(&pngBuf, img); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.WriteFileStreamConditional(context.Background(), videoStudioProjectPath(project.ID)+"/"+relPath, bytes.NewReader(pngBuf.Bytes()), int64(pngBuf.Len()), desktop.SourceUser, nil); err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256(pngBuf.Bytes())
	asset := videostudio.Asset{ID: assetID, Name: "bg.png", Kind: videostudio.AssetImage, Path: relPath, DurationFrames: 150, Width: 16, Height: 16}
	if err := manager.recordMedia(videoStudioMediaRecord{ProjectID: project.ID, Asset: asset, Path: relPath, SHA256: hex.EncodeToString(sum[:]), CreatedAt: time.Now().UTC()}); err != nil {
		t.Fatal(err)
	}

	doc := project.Project
	doc.Version = videostudio.CurrentVersion
	doc.Assets = []videostudio.Asset{asset}
	doc.Tracks = []videostudio.Track{{
		ID: "v1", Name: "Video 1", Kind: videostudio.TrackVideo,
		Clips: []videostudio.Clip{{ID: "c1", AssetID: assetID, Start: 0, Offset: 0, Duration: 30, Width: 1, Height: 1, Opacity: 1, Volume: 1, Fit: videostudio.FitContain}},
	}}
	rawDoc, err := json.Marshal(doc)
	if err != nil {
		t.Fatal(err)
	}
	put := videoStudioAPIRequest(s, writeToken, http.MethodPut, "/projects/"+project.ID, bytes.NewReader(rawDoc), map[string]string{"If-Match": etag})
	if put.Code != http.StatusOK {
		t.Fatalf("PUT project = %d %s", put.Code, put.Body.String())
	}
	etag = put.Header().Get("ETag")

	// 1. Audio-only export on a silent project should finish failed with no_audio.
	renderRes := videoStudioAPIRequest(s, writeToken, http.MethodPost, "/projects/"+project.ID+"/jobs", bytes.NewBufferString(`{"kind":"render","audio_only":true,"audio_bitrate":"256k"}`), map[string]string{
		"If-Match":        etag,
		"Idempotency-Key": "render-audio-only-silent",
	})
	if renderRes.Code != http.StatusAccepted {
		t.Fatalf("audio-only render create = %d %s", renderRes.Code, renderRes.Body.String())
	}
	var created struct {
		Job videoStudioJob `json:"job"`
	}
	if err := json.Unmarshal(renderRes.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	silentJob := waitVideoStudioJobTerminal(t, manager, created.Job.ID)
	if silentJob.Status != "failed" || silentJob.Error != "no_audio" {
		t.Fatalf("silent audio-only job = %+v, want failed/no_audio", silentJob)
	}

	// 2. frame_export renders frame 5 as PNG artifact.
	frameRes := videoStudioAPIRequest(s, writeToken, http.MethodPost, "/projects/"+project.ID+"/jobs", bytes.NewBufferString(`{"kind":"frame_export","frame":5}`), map[string]string{
		"If-Match":        etag,
		"Idempotency-Key": "frame-export-5",
	})
	if frameRes.Code != http.StatusAccepted {
		t.Fatalf("frame_export create = %d %s", frameRes.Code, frameRes.Body.String())
	}
	if err := json.Unmarshal(frameRes.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	frameJob := waitVideoStudioJobTerminal(t, manager, created.Job.ID)
	if frameJob.Status != "succeeded" || frameJob.Artifact == nil || !strings.HasSuffix(frameJob.Artifact.Name, ".png") {
		t.Fatalf("frame_export job = %+v, want succeeded with .png artifact", frameJob)
	}
}

func TestVideoStudioPlanAgentsShutdownAndCancelProject(t *testing.T) {
	s, _, projectID := vspFixture(t)
	s.Cfg.LLM.Model = vspScriptNativeModel
	blocked := make(chan struct{})
	client := &vspScriptClient{
		onBlock: func() { close(blocked) },
		turns:   map[string][]vspTurn{agent.VideoStudioPlanPhaseOutline: {{block: true}}},
	}
	s.LLMClient = client
	mgr := s.videoStudioPlanAgents()
	if _, err := mgr.Start(videoStudioPlanAgentRequest{ProjectID: projectID, Mode: "create", Idea: "Test idea", TargetSeconds: 12, Language: "en"}); err != nil {
		t.Fatalf("Start plan agent failed: %v", err)
	}
	select {
	case <-blocked:
	case <-time.After(3 * time.Second):
		t.Fatal("timed out waiting for plan agent to block")
	}
	mgr.CancelProject(projectID)
	mgr.Shutdown()
}
