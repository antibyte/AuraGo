package server

import (
	"context"
	"errors"
	"io"
	"net"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"aurago/internal/remote"
	"aurago/internal/tools"
)

// withClosedWorkspace leaves the files of the desktop and of the open workspace to the tools
// that belong to them, while the agent works for Code Studio. Only these tools keep files
// with credentials back and report their changes to the checkpoint. The other file tools
// reach all of agent_workspace, and the desktop lies in there. The host of an SSH workspace
// is closed as a whole, because a transfer or a remote device could use any path there. The
// programs that the agent starts itself (codeStudioShellTools) are the limit of both.
func (s *Server) withClosedWorkspace(ctx context.Context, workspaceID string) context.Context {
	cfg := s.ConfigSnapshot()
	if cfg == nil {
		return ctx
	}
	folder := cfg.VirtualDesktop.WorkspaceDir
	if strings.TrimSpace(folder) == "" {
		folder = filepath.Join(cfg.Directories.WorkspaceDir, "virtual_desktop")
	}
	answer := closedLocalWorkspace
	if workspaceID != codeStudioLocalWorkspaceID {
		answer = closedDesktopFiles
		ctx = remote.WithClosedHost(ctx, newCodeStudioHandlers(s).closedHost(workspaceID))
	}
	return tools.WithClosedFolder(ctx, tools.ClosedFolder{Path: folder, Answer: answer})
}

const codeStudioHostNameWait = 15 * time.Second

// closedHost describes the host of an SSH workspace. Nothing is asked before a tool needs it.
func (h codeStudioHandlers) closedHost(workspaceID string) remote.ClosedHost {
	device := func(ctx context.Context) (string, error) {
		store, err := h.workspaceStore(ctx)
		if err != nil {
			return "", err
		}
		rec, err := store.Get(ctx, workspaceID)
		return rec.DeviceID, err
	}
	var known atomic.Value // the name; a busy host must not hold up commands to others
	return remote.ClosedHost{
		Address: func(ctx context.Context) (string, error) {
			id, err := device(ctx)
			if err != nil {
				return "", err
			}
			target := h.codeStudioSSHTargetFor(h.remoteState(), id)
			if target.Host == "" {
				return "", errors.New("the device of the workspace has no address")
			}
			return net.JoinHostPort(target.Host, strconv.Itoa(target.Port)), nil
		},
		Name: func(ctx context.Context) (string, error) {
			if name, ok := known.Load().(string); ok {
				return name, nil
			}
			id, err := device(ctx)
			if err != nil {
				return "", err
			}
			ctx, cancel := context.WithTimeout(ctx, codeStudioHostNameWait)
			defer cancel()
			var name strings.Builder
			err = h.remoteState().pool.withConn(ctx, id, codeStudioSSHRetrySessionOpen, func(c *codeStudioSSHConn) error {
				name.Reset()
				code, err := c.run(ctx, "uname -n", nil, &name, io.Discard, nil)
				if err == nil && code != 0 {
					err = errors.New("the host does not tell its name")
				}
				return err
			})
			if err != nil {
				return "", err
			}
			known.Store(name.String())
			return name.String(), nil
		},
		Answer: "This is the host of the open workspace, which this tool cannot use during this request. Use code_studio_workspace for the files of the workspace.",
	}
}

func closedLocalWorkspace(named, file string) string {
	switch file {
	case "":
		return named + " contains the workspace of Code Studio, which this tool cannot use during this request. Name a folder without it, and use virtual_desktop_files for the files of the workspace."
	case ".":
		return named + " is the workspace of Code Studio, which this tool cannot use during this request. Use virtual_desktop_files for the files of the workspace."
	}
	return named + " lies in the workspace of Code Studio, which this tool cannot use during this request. Use virtual_desktop_files with the path " + file + "."
}

func closedDesktopFiles(named, file string) string {
	place := " lies in"
	if file == "" {
		place = " contains"
	}
	return named + place + " the folder of the desktop, which this tool cannot use during this request. Use code_studio_workspace for the files of the open workspace and virtual_desktop_files for files of the desktop."
}
