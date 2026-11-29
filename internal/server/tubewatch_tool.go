package server

import (
	"aurago/internal/agent"
	"aurago/internal/tubewatch"
)

// publishTubeWatchTool hands the server-owned TubeWatch service to the
// tubewatch agent tool. A nil service is never wrapped into the interface.
func publishTubeWatchTool(svc *tubewatch.Service) {
	if svc == nil {
		return
	}
	agent.SetTubeWatchService(svc)
}

// withdrawTubeWatchTool withdraws the service before it closes, but only while
// it is still the one this server published.
func withdrawTubeWatchTool(svc *tubewatch.Service) {
	if svc == nil {
		return
	}
	agent.WithdrawTubeWatchService(svc)
}
