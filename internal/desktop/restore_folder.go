package desktop

import (
	"strings"

	"aurago/internal/desktopbackup"
)

// isRestoreFolder reports the restore's own folder at the top of a desktop root. It holds the files a restore
// replaced; listings and searches do not offer it, a path that names it still opens it.
func isRestoreFolder(name string) bool { return strings.EqualFold(name, desktopbackup.RestoreDirName) }
