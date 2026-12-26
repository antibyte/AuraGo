package codehistory

import (
	"context"
	"database/sql"
	"strings"
	"time"
)

// How many lines a turn added to its files and deleted from them. The numbers are counted
// once, when the checkpoint is sealed: a list of checkpoints must not read contents.

const (
	countedBytes = 1 << 20     // of a content; a larger one is not shown either
	countingTime = time.Second // for all files, because the end of the turn waits for it
)

type lineCount struct{ added, deleted int }

// countLines notes the numbers for all files of a checkpoint that it can compare. A failure
// only leaves them out.
func (s *Store) countLines(ctx context.Context, c Checkpoint, limit time.Duration) {
	limited, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	rows := make(map[string]CheckpointFile, len(c.Files))
	for _, f := range c.Files {
		rows[f.Path] = f
	}
	counts := map[string]lineCount{}
	for _, f := range c.Files {
		if limited.Err() != nil {
			break
		}
		if f.FolderOnly() {
			continue
		}
		if count, ok := s.countFile(limited, f, rows); ok {
			counts[f.Path] = count
		}
	}
	err := s.tx(ctx, func(tx *sql.Tx) error {
		for path, count := range counts {
			if _, err := tx.ExecContext(ctx, `UPDATE checkpoint_files SET added = ?, deleted = ? WHERE checkpoint_id = ? AND path = ?`,
				count.added, count.deleted, c.ID, path); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil && ctx.Err() == nil {
		s.logger.Warn("Code Studio could not note the size of a change", "error", err)
	}
}

// countFile compares both contents of a file. It reports false for secrets, for what is no
// text, for what is too large and for what the store does not hold.
func (s *Store) countFile(ctx context.Context, f CheckpointFile, rows map[string]CheckpointFile) (lineCount, bool) {
	old := f
	if f.Kind == FileMoved {
		known := false
		if old, known = rows[f.From]; !known {
			return lineCount{}, false
		}
	}
	switch {
	case !f.AfterKnown || f.Sensitive || old.Sensitive || f.Binary || old.Binary || old.SizeBefore > countedBytes || f.SizeAfter > countedBytes:
		return lineCount{}, false
	case f.Kind == FileMoved && f.Carried:
		return lineCount{}, true // only moved, often without reading the content
	}
	content := func(exists, kept bool, sha string) (string, bool) {
		if !exists || !kept {
			return "", !exists
		}
		data, err := s.GetBlob(ctx, sha)
		return string(data), err == nil
	}
	before, ok := content(old.Existed && old.TypeBefore != TypeFolder, old.BeforeSHA != "", old.BeforeSHA)
	if !ok {
		return lineCount{}, false
	}
	after, ok := content(f.Exists && f.TypeAfter != TypeFolder, f.AfterKept, f.AfterSHA)
	if !ok {
		return lineCount{}, false
	}
	return changedLines(ctx, before, after)
}

// changedLines counts lines like git diff --numstat: a last line without a line break is
// another line than one with it. It reports false when ctx ends first.
func changedLines(ctx context.Context, before, after string) (lineCount, bool) {
	a, b := splitLines(before), splitLines(after)
	for len(a) > 0 && len(b) > 0 && a[0] == b[0] {
		a, b = a[1:], b[1:]
	}
	for len(a) > 0 && len(b) > 0 && a[len(a)-1] == b[len(b)-1] {
		a, b = a[:len(a)-1], b[:len(b)-1]
	}
	// A line that only one side has is certainly added or deleted. Without these, two files
	// that have nothing in common cost nothing.
	numbers := map[string]int32{} // of the lines of a, from 1
	for _, line := range a {
		if numbers[line] == 0 {
			numbers[line] = int32(len(numbers) + 1)
		}
	}
	var left, right []int32
	var count lineCount
	shared := make([]bool, len(numbers)+1)
	for _, line := range b {
		if number := numbers[line]; number == 0 {
			count.added++
		} else {
			shared[number], right = true, append(right, number)
		}
	}
	for _, line := range a {
		if number := numbers[line]; shared[number] {
			left = append(left, number)
		} else {
			count.deleted++
		}
	}
	steps, ok := editSteps(ctx, left, right)
	count.added += (steps + len(right) - len(left)) / 2
	count.deleted += (steps - len(right) + len(left)) / 2
	return count, ok
}

func splitLines(text string) []string {
	lines := strings.SplitAfter(text, "\n")
	if last := len(lines) - 1; lines[last] == "" {
		return lines[:last]
	}
	return lines
}

// editSteps returns the smallest number of insertions and deletions that turn a into b
// (Myers, "An O(ND) Difference Algorithm"). far holds how far down a each diagonal got;
// diagonals that would leave the table are not visited.
func editSteps(ctx context.Context, a, b []int32) (int, bool) {
	n, m := len(a), len(b)
	far := make([]int, n+m+3)
	at := func(diagonal int) *int { return &far[diagonal+m+1] }
	for steps := 0; steps <= n+m; steps++ {
		if steps%64 == 0 && ctx.Err() != nil {
			return 0, false
		}
		for k := -steps + 2*max(0, steps-m); k <= steps-2*max(0, steps-n); k += 2 {
			x := 0
			if k == -steps || k != steps && *at(k - 1) < *at(k + 1) {
				x = *at(k + 1)
			} else {
				x = *at(k - 1) + 1
			}
			for x < n && x-k < m && a[x] == b[x-k] {
				x++
			}
			*at(k) = x
			if x >= n && x-k >= m {
				return steps, true
			}
		}
	}
	return n + m, true
}
