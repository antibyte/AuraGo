package agent

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/tubewatch"
)

func tubeWatchOpenConfig() *config.Config {
	cfg := &config.Config{}
	cfg.VirtualDesktop.Enabled = true
	cfg.VirtualDesktop.AllowAgentControl = true
	cfg.Tools.VirtualDesktop.Enabled = true
	return cfg
}

func TestTubeWatchDispatchRechecksTheFullGate(t *testing.T) {
	ops := []map[string]interface{}{
		{"operation": "list_new"}, {"operation": "list_channels"},
		{"operation": "add_channel", "input": "@example"},
		{"operation": "remove_channel", "id": testTubeWatchChannelA},
		{"operation": "set_mode", "id": testTubeWatchChannelA, "mode": "notify"},
		{"operation": "summarize_video", "video": "dQw4w9WgXcQ"},
	}
	for name, mutate := range map[string]func(*config.Config){
		"nil cfg":               nil,
		"desktop off":           func(c *config.Config) { c.VirtualDesktop.Enabled = false },
		"agent control off":     func(c *config.Config) { c.VirtualDesktop.AllowAgentControl = false },
		"desktop tool disabled": func(c *config.Config) { c.Tools.VirtualDesktop.Enabled = false },
	} {
		fake := useFakeTubeWatch(t)
		fake.addVideo(tubewatch.Video{ID: "dQw4w9WgXcQ", ChannelID: testTubeWatchChannelA, Title: "t"})
		var cfg *config.Config
		if mutate != nil {
			cfg = tubeWatchOpenConfig()
			mutate(cfg)
		}
		for _, params := range ops {
			out := dispatchTubeWatch(context.Background(), ToolCall{Action: "tubewatch", Params: params}, &DispatchContext{Cfg: cfg, Logger: testLogger})
			if !strings.Contains(out, `"status":"policy_denied"`) || classifyLegacyToolResult(out) != ToolResultDenied {
				t.Errorf("%s %v = %s", name, params["operation"], out)
			}
		}
		if len(fake.added)+len(fake.removed)+len(fake.requested)+len(fake.patched) != 0 || fake.query.Limit != 0 {
			t.Errorf("%s: service was called: %+v", name, fake)
		}
	}
}

func TestTubeWatchRoleRestrictionCoAgentsMayOnlyList(t *testing.T) {
	local := &DispatchContext{SessionID: "coagent-1", IsCoAgent: true, MessageSource: "co_agent"}
	a2a := &DispatchContext{SessionID: "a2a-task-1", IsCoAgent: true, MessageSource: "a2a"}
	main := &DispatchContext{SessionID: "default"}
	for name, dc := range map[string]*DispatchContext{"co-agent": local, "a2a": a2a} {
		for _, op := range []string{"list_new", "list_channels"} {
			if got := roleToolRestriction(ToolCall{Action: "tubewatch", Operation: op}, dc); got != "" {
				t.Errorf("%s denied %s: %q", name, op, got)
			}
		}
		for _, op := range []string{"add_channel", "remove_channel", "set_mode", "summarize_video", ""} {
			if got := roleToolRestriction(ToolCall{Action: "tubewatch", Operation: op}, dc); !strings.Contains(got, "policy_denied") {
				t.Errorf("%s may call %q: %q", name, op, got)
			}
		}
	}
	for _, op := range []string{"add_channel", "summarize_video"} {
		if got := roleToolRestriction(ToolCall{Action: "tubewatch", Operation: op}, main); got != "" {
			t.Errorf("main agent denied %s: %q", op, got)
		}
	}
}

func TestTubeWatchUnattendedChannelChangesAreHighRisk(t *testing.T) {
	for _, op := range []string{"add_channel", "remove_channel", "set_mode", "summarize_video"} {
		if _, ok := unattendedReachOperations["tubewatch"][op]; !ok {
			t.Errorf("tubewatch.%s is not an unattended-reach operation", op)
		}
	}
	for _, op := range []string{"list_new", "list_channels"} {
		if _, ok := unattendedReachOperations["tubewatch"][op]; ok {
			t.Errorf("tubewatch.%s must stay a plain read", op)
		}
	}
}

func TestTubeWatchIntentNeedsFollowOrName(t *testing.T) {
	for _, q := range []string{
		"folge dem YouTube-Kanal @x", "watch this youtube channel for new videos", "tubewatch: liste neue videos",
		"Bitte abonniere den YouTube Kanal von Foo", "Beobachte diesen YouTube-Kanal", "Überwache den YouTube Kanal @x",
		"monitor this youtube channel", "follow the youtube channel @x", "Welche neuen Videos gibt es auf meinen YouTube-Kanälen?",
		"add this YouTube channel to TubeWatch", "fasse das neueste Video aus TubeWatch zusammen",
	} {
		if !isTubeWatchIntent(normalizeAdaptiveIntentText(q)) {
			t.Errorf("%q: no tubewatch intent", q)
		}
	}
	for _, q := range []string{
		"how do I grow my YouTube channel", "YouTube Premium Abonnement kündigen", "youtube kanal erstellen",
		"show my youtube subscriptions", "Ich habe meine YouTube-Abos exportiert", "watch this youtube video",
		"play this youtube video for me", "Schick eine Nachricht in den Discord Kanal", "YouTube kann das Video nicht laden",
	} {
		if isTubeWatchIntent(normalizeAdaptiveIntentText(q)) {
			t.Errorf("%q: unexpected tubewatch intent", q)
		}
	}
}

func TestTubeWatchToolRateLimitTexts(t *testing.T) {
	fake := useFakeTubeWatch(t)
	fake.addVideo(tubewatch.Video{ID: "dQw4w9WgXcQ", ChannelID: testTubeWatchChannelA, Title: "t"})
	run := func(params map[string]interface{}) string {
		out := dispatchTubeWatch(context.Background(), ToolCall{Action: "tubewatch", Params: params}, &DispatchContext{Cfg: tubeWatchOpenConfig(), Logger: testLogger})
		if !strings.Contains(out, `"code":"rate_limited"`) {
			t.Fatalf("%v = %s", params, out)
		}
		return out
	}
	add := map[string]interface{}{"operation": "add_channel", "input": "@example"}
	fake.err = fmt.Errorf("resolve: %w", tubewatch.ErrResolveBusy)
	if out := run(add); !strings.Contains(out, "already resolving other channels") {
		t.Errorf("busy = %s", out)
	}
	fake.err = fmt.Errorf("resolve: %w", tubewatch.ErrRateLimited)
	if out := run(add); !strings.Contains(out, "YouTube is limiting requests right now, try again later") || strings.Contains(out, "already resolving") {
		t.Errorf("youtube 429 = %s", out)
	}
	fake.err = tubewatch.ErrManualLimit
	if out := run(map[string]interface{}{"operation": "summarize_video", "video": "dQw4w9WgXcQ"}); !strings.Contains(out, "daily limit of 50 manual summaries reached, try again tomorrow") {
		t.Errorf("manual limit = %s", out)
	}
}

// TestTubeWatchSummarizeVideoReportsNextRunAtOnlyWhenSet keeps the tool's promise honest: the manual says
// summarize_video returns next_run_at, so a job without one must not answer with a date in 1970 or year 1,
// and a running job reports its next run like a newly requested one.
func TestTubeWatchSummarizeVideoReportsNextRunAtOnlyWhenSet(t *testing.T) {
	const videoID = "dQw4w9WgXcQ"
	run := func(job *tubewatch.Job, requested *tubewatch.Job) map[string]interface{} {
		t.Helper()
		fake := useFakeTubeWatch(t)
		fake.addVideo(tubewatch.Video{ID: videoID, ChannelID: testTubeWatchChannelA, Title: "Listed", Job: job})
		fake.requestedJob = requested
		return runTubeWatch(t, map[string]interface{}{"operation": "summarize_video", "video": videoID})
	}
	next := time.Date(2026, 12, 29, 10, 0, 0, 0, time.UTC)

	running := run(&tubewatch.Job{State: tubewatch.JobTranscript, NextRunAt: next}, nil)
	if running["status"] != "success" || running["job_state"] != "transcript" || running["next_run_at"] != "2026-12-29T10:00:00Z" {
		t.Fatalf("a running job with a next run = %s", running["_raw"])
	}
	for name, job := range map[string]*tubewatch.Job{
		"zero time": {State: tubewatch.JobSummarizing},
		"unix zero": {State: tubewatch.JobSummarizing, NextRunAt: time.Unix(0, 0)},
	} {
		got := run(job, nil)
		raw := got["_raw"].(string)
		if _, ok := got["next_run_at"]; ok || !strings.Contains(raw, "already being prepared") {
			t.Errorf("%s: next_run_at must stay out of the answer: %s", name, raw)
		}
	}

	requested := run(nil, &tubewatch.Job{VideoID: videoID, State: tubewatch.JobQueued, Manual: true, NextRunAt: next})
	if requested["job_state"] != "queued" || requested["next_run_at"] != "2026-12-29T10:00:00Z" {
		t.Fatalf("a requested job with a next run = %s", requested["_raw"])
	}
	unset := run(nil, &tubewatch.Job{VideoID: videoID, State: tubewatch.JobQueued, Manual: true})
	raw := unset["_raw"].(string)
	if _, ok := unset["next_run_at"]; ok || strings.Contains(raw, "0001-01-01") || strings.Contains(raw, "1970-01-01") {
		t.Fatalf("a job without a next run must not report a date: %s", raw)
	}
}
