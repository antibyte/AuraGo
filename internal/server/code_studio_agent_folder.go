package server

import (
	"context"
	"path/filepath"
	"strings"

	"aurago/internal/tools"
)

// withClosedDesktop leaves the folder of the desktop to the tools of the desktop while the
// agent works for Code Studio. Only they keep files with credentials back and report their
// changes to the checkpoint. The other file tools reach all of agent_workspace, and the
// desktop lies in there. The files of an SSH workspace are out of their reach anyway.
func (s *Server) withClosedDesktop(ctx context.Context, workspaceID string) context.Context {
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
	}
	return tools.WithClosedFolder(ctx, tools.ClosedFolder{Path: folder, Answer: answer})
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
