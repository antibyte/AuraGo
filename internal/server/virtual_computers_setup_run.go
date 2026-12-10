package server

import (
	"context"
	"sync"
	"time"

	"aurago/internal/security"
	"aurago/internal/virtualcomputers"
)

// virtualComputersSetupInstall runs the install. Tests replace it so no host is touched.
var virtualComputersSetupInstall = func(ctx context.Context, m virtualcomputers.SetupManager) (virtualcomputers.SetupStatus, error) {
	return m.Install(ctx)
}

// virtualComputersSetupRun tracks the current / last Install / Repair run (manual or automatic).
var virtualComputersSetupRun struct {
	sync.Mutex
	running     bool
	action      string
	startedAt   time.Time
	finishedAt  time.Time
	lastState   string
	lastMessage string
}

type virtualComputersSetupRunInfo struct {
	Running     bool   `json:"running"`
	Action      string `json:"action"`
	StartedAt   string `json:"started_at"`
	FinishedAt  string `json:"finished_at"`
	LastState   string `json:"last_state"`
	LastMessage string `json:"last_message"`
}

func virtualComputersBeginSetupRun(action string) {
	virtualComputersSetupRun.Lock()
	virtualComputersSetupRun.running = true
	virtualComputersSetupRun.action = action
	virtualComputersSetupRun.startedAt = time.Now().UTC()
	virtualComputersSetupRun.finishedAt = time.Time{}
	virtualComputersSetupRun.Unlock()
}

func virtualComputersEndSetupRun(state, message string) {
	virtualComputersSetupRun.Lock()
	virtualComputersSetupRun.running = false
	virtualComputersSetupRun.finishedAt = time.Now().UTC()
	virtualComputersSetupRun.lastState = state
	virtualComputersSetupRun.lastMessage = security.Scrub(message)
	virtualComputersSetupRun.Unlock()
}

func virtualComputersSetupRunning() bool {
	virtualComputersSetupRun.Lock()
	defer virtualComputersSetupRun.Unlock()
	return virtualComputersSetupRun.running
}

func virtualComputersSetupRunSnapshot() virtualComputersSetupRunInfo {
	virtualComputersSetupRun.Lock()
	defer virtualComputersSetupRun.Unlock()
	info := virtualComputersSetupRunInfo{
		Running:     virtualComputersSetupRun.running,
		Action:      virtualComputersSetupRun.action,
		LastState:   virtualComputersSetupRun.lastState,
		LastMessage: virtualComputersSetupRun.lastMessage,
	}
	if !virtualComputersSetupRun.startedAt.IsZero() {
		info.StartedAt = virtualComputersSetupRun.startedAt.Format(time.RFC3339)
	}
	if !virtualComputersSetupRun.finishedAt.IsZero() {
		info.FinishedAt = virtualComputersSetupRun.finishedAt.Format(time.RFC3339)
	}
	return info
}
