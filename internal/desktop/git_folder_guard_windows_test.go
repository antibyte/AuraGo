package desktop

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/sys/windows"
)

// A volume of Windows can have a short name for every file.
func TestAgentCannotUseTheShortNameOfAGitFolder(t *testing.T) {
	ctx := context.Background()
	s := testService(t)
	for _, name := range []string{"project/.gita/x", "project/.gitb/x", "project/.gitc/x", "project/.gitd/x", "project/.gite/x", "project/.git/config"} {
		if err := s.WriteFile(ctx, name, "x", SourceUser); err != nil {
			t.Fatal(err)
		}
	}
	long, err := windows.UTF16PtrFromString(filepath.Join(s.Config().WorkspaceDir, "project", ".git"))
	if err != nil {
		t.Fatal(err)
	}
	buffer := make([]uint16, windows.MAX_LONG_PATH)
	length, err := windows.GetShortPathName(long, &buffer[0], uint32(len(buffer)))
	short := filepath.Base(windows.UTF16ToString(buffer[:length]))
	if err != nil || strings.EqualFold(short, ".git") {
		t.Skipf("this volume has no short names: %q %v", short, err)
	}
	t.Logf("the short name is %s", short)
	if err := s.WriteFile(ctx, "project/"+short+"/config", "y", SourceAgent); !errors.Is(err, ErrAgentGitFolder) {
		t.Errorf("the agent got %v", err)
	}
}
