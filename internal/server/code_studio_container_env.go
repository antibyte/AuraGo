package server

import (
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/tools"
)

// codeStudioKnownEnv is what the latest container lacks. The environment of a container
// never changes, so one look is enough for each.
var codeStudioKnownEnv struct {
	sync.Mutex
	container string // host and ID
	missing   []string
}

// codeStudioContainerEnv returns the variables that let a process of the user find a Rust
// in the home folder. New containers have them; one from an earlier AuraGo gets them with
// each process and need not be replaced. Without an answer of Docker the process starts
// with what the container has.
func codeStudioContainerEnv(ctx context.Context, cfg tools.DockerConfig, containerID string) []string {
	container := cfg.Host + " " + containerID
	codeStudioKnownEnv.Lock()
	known, missing := codeStudioKnownEnv.container == container, codeStudioKnownEnv.missing
	codeStudioKnownEnv.Unlock()
	if known {
		return missing
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	data, code, err := tools.DockerRequestContext(ctx, cfg, http.MethodGet, "/containers/"+url.PathEscape(containerID)+"/json", "")
	var inspected struct {
		Config *struct{ Env []string }
	}
	if err != nil || code != http.StatusOK || json.Unmarshal(data, &inspected) != nil || inspected.Config == nil {
		return nil
	}
	missing = desktop.CodeContainerRustEnv(inspected.Config.Env)
	codeStudioKnownEnv.Lock()
	codeStudioKnownEnv.container, codeStudioKnownEnv.missing = container, missing
	codeStudioKnownEnv.Unlock()
	return missing
}

// joinCodeStudioEnv returns env with the defaults that it does not replace in front.
func joinCodeStudioEnv(defaults, env []string) []string {
	joined := make([]string, 0, len(defaults)+len(env)+1)
	for _, entry := range defaults {
		name, _, _ := strings.Cut(entry, "=")
		if !slices.ContainsFunc(env, func(own string) bool { return strings.HasPrefix(own, name+"=") }) {
			joined = append(joined, entry)
		}
	}
	return append(joined, env...)
}
