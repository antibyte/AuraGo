package server

import (
	"testing"

	"aurago/internal/agent"
	"aurago/internal/tubewatch"
)

func TestPublishAndWithdrawTubeWatchTool(t *testing.T) {
	agent.SetTubeWatchService(nil)
	t.Cleanup(func() { agent.SetTubeWatchService(nil) })
	publishTubeWatchTool(nil)
	if agent.TubeWatchToolAvailable() {
		t.Fatal("a nil service must not be published")
	}
	svc := &tubewatch.Service{}
	publishTubeWatchTool(svc)
	if !agent.TubeWatchToolAvailable() {
		t.Fatal("the published service must be available to the tool")
	}
	withdrawTubeWatchTool(&tubewatch.Service{})
	if !agent.TubeWatchToolAvailable() {
		t.Fatal("withdrawing another service must keep the published one")
	}
	withdrawTubeWatchTool(svc)
	if agent.TubeWatchToolAvailable() {
		t.Fatal("a withdrawn service must not be available")
	}
	withdrawTubeWatchTool(nil)
}
