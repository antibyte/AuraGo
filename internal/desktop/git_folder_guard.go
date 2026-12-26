package desktop

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"aurago/internal/fileutil"
)

// ErrAgentGitFolder keeps the agent out of the folder .git of every repository. Its settings
// and hooks are commands that run as soon as somebody uses the repository, so writing there
// is running a command, for which the agent needs the consent of the user.
var ErrAgentGitFolder = errors.New("agents cannot change anything in the .git folder of a repository with file tools; run the git command for it in the terminal, which the user can allow")

// guardGitFolder refuses a change by the agent that reaches into a folder .git, or that
// moves, copies, deletes or replaces a folder with one inside. The caller holds
// desktopMutationMu.
func (s *Service) guardGitFolder(ctx context.Context, source string, m Mutation) error {
	if source != SourceAgent {
		return nil
	}
	for _, name := range []string{m.Path, m.NewPath} {
		if name == "" {
			continue
		}
		if fileutil.InGitFolder(name) {
			return ErrAgentGitFolder
		}
		place, err := s.placeOf(name, m.Media)
		if err != nil {
			return err
		}
		real, err := finalPlace(place)
		if err != nil {
			return fmt.Errorf("look for a .git folder: %w", err)
		}
		if root, err := finalPath(s.Config().WorkspaceDir); err == nil && isWithinPath(root, real) {
			real = strings.TrimPrefix(real, root) // the desktop itself may lie in a repository
		}
		if fileutil.InGitFolder(real) {
			return ErrAgentGitFolder
		}
	}
	switch m.Kind {
	case MutationMove, MutationCopy, MutationDelete, MutationReplace:
	default:
		return nil
	}
	place, err := s.placeOf(m.Path, m.Media)
	if err != nil {
		return err
	}
	return filepath.WalkDir(place, func(path string, entry fs.DirEntry, err error) error {
		switch {
		case ctx.Err() != nil:
			return ctx.Err()
		case errors.Is(err, fs.ErrNotExist):
			return nil
		case err != nil: // it could be in there
			return fmt.Errorf("look for a .git folder: %w", err)
		case path != place && fileutil.InGitFolder(entry.Name()):
			return ErrAgentGitFolder
		}
		return nil
	})
}

func (s *Service) placeOf(name string, media bool) (string, error) {
	if !media {
		return filepath.Join(s.Config().WorkspaceDir, filepath.FromSlash(name)), nil
	}
	_, place, _, ok, err := s.resolveMediaMount(name)
	if err == nil && !ok {
		err = fmt.Errorf("desktop media path not found")
	}
	return place, err
}

// finalPlace is where a path leads to, whether something is there or not. A link at its end
// stands for itself: whoever changes it does not change what it leads to.
func finalPlace(path string) (string, error) {
	switch info, err := os.Lstat(path); {
	case err == nil && info.Mode()&(fs.ModeSymlink|fs.ModeIrregular) == 0:
		return finalPath(path)
	case err != nil && !errors.Is(err, fs.ErrNotExist):
		return "", err
	}
	parent := filepath.Dir(path)
	if parent == path {
		return path, nil
	}
	real, err := finalPath(parent)
	if errors.Is(err, fs.ErrNotExist) {
		real, err = finalPlace(parent)
	}
	return filepath.Join(real, filepath.Base(path)), err
}

// finalPath also works on Windows volumes that cannot name the final path of a file.
func finalPath(path string) (string, error) {
	real, err := fileutil.FinalPath(path)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return filepath.EvalSymlinks(path)
	}
	return real, err
}
