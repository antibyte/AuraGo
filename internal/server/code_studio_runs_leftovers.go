package server

import (
	"context"
	"slices"
	"strings"
	"time"
)

// What AuraGo could not end, because the connection was lost, for example, or because a
// process belongs to another user.

const codeStudioRunUnfinishedMax = 32

// codeStudioUnfinishedRun is a group that may still have processes. It stays in the list
// until a try finds none; each start in its workspace is one.
type codeStudioUnfinishedRun struct {
	workspace string
	tag       string              // "" for what an earlier AuraGo process left in the container
	entry     *codeStudioRunEntry // of the tag
	end       codeStudioRunEnd    // as the last try has found it
	trying    bool
}

// clearLeftovers ends what the list has for the workspace, and once per container what an
// earlier AuraGo process left there. An SSH host is not swept: another AuraGo may use the
// same account. Other starts in the workspace wait.
func (s *codeStudioRuns) clearLeftovers(ctx context.Context, processes codeStudioProcessBackend, workspace string) {
	finished := make(chan struct{})
	for {
		s.leftoverMu.Lock()
		other := s.cleaning[workspace]
		if other == nil {
			s.cleaning[workspace] = finished
		}
		s.leftoverMu.Unlock()
		if other == nil {
			break
		}
		select {
		case <-other:
		case <-ctx.Done():
			return
		}
	}
	groups, survivors := s.takeLeftovers(processes, workspace)
	if len(survivors) > 0 {
		// KILL has not helped before. Another try takes seconds, so no start waits for it.
		go s.tryLeftovers(context.Background(), processes, survivors)
	}
	s.tryLeftovers(ctx, processes, groups)

	s.leftoverMu.Lock()
	defer s.leftoverMu.Unlock()
	delete(s.cleaning, workspace)
	close(finished)
}

// takeLeftovers marks the groups of the workspace that nobody is trying to end. survivors
// are those of which something is known to be running.
func (s *codeStudioRuns) takeLeftovers(processes codeStudioProcessBackend, workspace string) (groups, survivors []*codeStudioUnfinishedRun) {
	s.leftoverMu.Lock()
	defer s.leftoverMu.Unlock()
	if local, ok := processes.(*codeStudioLocalBackend); ok && !s.swept[local.containerID] {
		s.swept[local.containerID] = true
		s.unfinished = slices.Insert(s.unfinished, 0, &codeStudioUnfinishedRun{workspace: workspace})
	}
	for _, group := range s.unfinished {
		switch {
		case group.workspace != workspace || group.trying:
			continue
		case group.end.left.Count > 0:
			survivors = append(survivors, group)
		default:
			groups = append(groups, group)
		}
		group.trying = true
	}
	return groups, survivors
}

// tryLeftovers ends groups once more. When the workspace does not answer, the others would
// wait just as long for nothing; the next start begins with them.
func (s *codeStudioRuns) tryLeftovers(ctx context.Context, processes codeStudioProcessBackend, groups []*codeStudioUnfinishedRun) {
	for i, group := range groups {
		left, err := endCodeStudioLeftover(ctx, processes, group.tag)
		s.noteLeftover(group, left, err)
		if err != nil {
			s.leftoverMu.Lock()
			defer s.leftoverMu.Unlock()
			for _, other := range groups[i+1:] {
				if other.trying = false; other.entry != nil {
					other.entry.change(func(run *codeStudioRun) { run.Stopping = false })
				}
			}
			return
		}
	}
}

func endCodeStudioLeftover(ctx context.Context, processes codeStudioProcessBackend, tag string) (codeStudioLeft, error) {
	ctx, cancel := context.WithTimeout(ctx, codeStudioEndGroupTimeout)
	defer cancel()
	if local, ok := processes.(*codeStudioLocalBackend); ok && tag == "" {
		return local.sweepProcesses(ctx)
	}
	return processes.EndManaged(ctx, tag)
}

// noteLeftover takes over what a try has found, also for the user, who may have read
// something else about the end of the run.
func (s *codeStudioRuns) noteLeftover(group *codeStudioUnfinishedRun, left codeStudioLeft, err error) {
	s.leftoverMu.Lock()
	was := group.end.final()
	group.end.left, group.end.failed, group.end.unsure, group.trying = left, err, false, false
	is := group.end.final()
	s.unfinished = slices.DeleteFunc(s.unfinished, func(other *codeStudioUnfinishedRun) bool { return other == group })
	if group.end.open() {
		s.keepLocked(group)
	}
	s.leftoverMu.Unlock()

	run := "of an earlier AuraGo process"
	if group.entry != nil {
		run = group.entry.id
	}
	if err != nil || left.Count > 0 {
		s.logger.Warn("Processes that Code Studio left behind could still not be ended", "run", run, "workspace", group.workspace, "left", left.Count, "why", left.Why, "error", err)
	}
	if group.entry == nil || !group.entry.correct(was, is, group.end) {
		return
	}
	if entry, err := s.find(group.workspace, group.entry.id); err == nil {
		s.events.note(entry.snapshot())
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pruneLocked(time.Now())
}

func (s *codeStudioRuns) keepUnfinished(entry *codeStudioRunEntry, end codeStudioRunEnd) {
	s.leftoverMu.Lock()
	defer s.leftoverMu.Unlock()
	s.keepLocked(&codeStudioUnfinishedRun{workspace: entry.workspace, tag: entry.tag, entry: entry, end: end})
}

// keepLocked drops the oldest group when there are too many.
func (s *codeStudioRuns) keepLocked(group *codeStudioUnfinishedRun) {
	s.unfinished = append(s.unfinished, group)
	if len(s.unfinished) > codeStudioRunUnfinishedMax {
		if oldest := slices.IndexFunc(s.unfinished, func(group *codeStudioUnfinishedRun) bool { return group.tag != "" }); oldest >= 0 {
			if entry := s.unfinished[oldest].entry; entry != nil {
				entry.change(func(run *codeStudioRun) { run.Stopping, run.Left.CanEnd = false, false })
			}
			s.unfinished = slices.Delete(s.unfinished, oldest, oldest+1)
		}
	}
}

// withSurvivors returns the runs of which something is still running.
func (s *codeStudioRuns) withSurvivors() map[*codeStudioRunEntry]bool {
	s.leftoverMu.Lock()
	defer s.leftoverMu.Unlock()
	entries := map[*codeStudioRunEntry]bool{}
	for _, group := range s.unfinished {
		if group.end.left.Count > 0 {
			entries[group.entry] = true
		}
	}
	return entries
}

// rest is what the page reads about the end of the group. What belongs to another user
// would refuse the next try as well.
func (e *codeStudioRunEntry) rest(end codeStudioRunEnd) codeStudioRunRest {
	return codeStudioRunRest{end.left, e.processes != nil && end.open() && end.left.Why != codeStudioLeftOtherUser}
}

// endRest tries once more to end what is left of a finished run, for a user who asks for
// it. The next start in the workspace would do the same.
func (s *codeStudioRuns) endRest(entry *codeStudioRunEntry) {
	s.leftoverMu.Lock()
	defer s.leftoverMu.Unlock()
	i := slices.IndexFunc(s.unfinished, func(group *codeStudioUnfinishedRun) bool { return group.entry == entry })
	if i < 0 || !entry.snapshot().Left.CanEnd {
		return
	}
	entry.change(func(run *codeStudioRun) { run.Stopping = true })
	if group := s.unfinished[i]; !group.trying { // else the try that is on its way answers
		group.trying = true
		go s.tryLeftovers(context.Background(), entry.processes, []*codeStudioUnfinishedRun{group})
	}
}

// correct replaces what was said about the end of the run and returns whether the page has to
// know. Settle may have added something to it, and a clone that is complete stays so.
func (e *codeStudioRunEntry) correct(was, is codeStudioRunFinal, end codeStudioRunEnd) (changed bool) {
	e.change(func(run *codeStudioRun) {
		if changed = run.Stopping || was != is; !changed {
			return
		}
		run.Stopping, run.Left = false, e.rest(end)
		if e.settle == nil || run.ExitCode == nil {
			run.State = is.State
		}
		if run.ReasonCode == was.ReasonCode {
			run.ReasonCode = is.ReasonCode
			run.Reason = strings.TrimSpace(is.Reason + strings.TrimPrefix(run.Reason, was.Reason))
		}
	})
	return changed
}

// endGroup ends all processes of a tag. An error is tried again, processes that survived
// are not: the script has already used KILL.
func (s *codeStudioRuns) endGroup(processes codeStudioProcessBackend, tag string, tries int) (left codeStudioLeft, err error) {
	for try := 1; ; try++ {
		ctx, cancel := context.WithTimeout(context.Background(), codeStudioEndGroupTimeout)
		left, err = processes.EndManaged(ctx, tag)
		cancel()
		if err == nil || try >= tries {
			return left, err
		}
		time.Sleep(time.Duration(try) * 500 * time.Millisecond)
	}
}
