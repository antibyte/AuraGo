// Package desktopbackup is the contract of the desktop part of an AuraGo
// backup: where the files live, how they are named inside the archive and how
// the index describes them. It must not import server, desktop, cydcreator or
// gamemaker.
package desktopbackup

// Roots are the live folders of the desktop part. Each is absolute with the
// root itself resolved by EvalSymlinks; an unconfigured root is "".
type Roots struct{ Workspace, CYDData, Games, GameData string }

// Entry is one indexed archive entry. Path is the full archive path
// ("desktop/..."), MTime is in Unix seconds and Mode holds permission bits.
// Directories have no size, hash, mode requirement or content entry.
type Entry struct {
	Path   string
	Size   int64
	SHA256 string
	Mode   uint32
	MTime  int64
	Dir    bool
}

// Reasons why a file or project is left out with a warning.
const (
	ReasonTooLarge            = "too_large"
	ReasonTotalLimit          = "total_limit"
	ReasonTooManyFiles        = "too_many_files"
	ReasonNoSpace             = "no_space"
	ReasonUnreadable          = "unreadable"
	ReasonChangedWhileReading = "changed_while_reading"
	ReasonLink                = "link"
	ReasonMount               = "mount"
	ReasonSecretNoPassword    = "secret_no_password"
	ReasonNameNotSupported    = "name_not_supported"
	ReasonProjectUnavailable  = "project_unavailable"
	ReasonCollision           = "collision" // two owners claim one place
)

// MaxReportSkipped bounds Report.Skipped; SkippedCounts stays complete.
const MaxReportSkipped = 200

// Skipped is one file or folder that is missing from a backup or restore.
type Skipped struct {
	Path   string `json:"path"`
	Reason string `json:"reason"`
	Size   int64  `json:"size"`
}

// Report sums up what a desktop step did.
type Report struct {
	Files         int            `json:"files"`
	Bytes         int64          `json:"bytes"`
	Skipped       []Skipped      `json:"skipped"`        // max MaxReportSkipped
	SkippedCounts map[string]int `json:"skipped_counts"` // complete, by reason
	Omitted       map[string]int `json:"omitted"`        // left out on purpose
}

// Skip records a warning. It always counts and keeps the first
// MaxReportSkipped paths.
func (r *Report) Skip(path, reason string, size int64) {
	if r.SkippedCounts == nil {
		r.SkippedCounts = map[string]int{}
	}
	r.SkippedCounts[reason]++
	if len(r.Skipped) < MaxReportSkipped {
		r.Skipped = append(r.Skipped, Skipped{Path: path, Reason: reason, Size: size})
	}
}
