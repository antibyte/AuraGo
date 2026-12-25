package server

import (
	"context"
	"sync"
	"time"
)

// A copy is made in a hidden folder next to its place. When the connection, AuraGo or the
// workspace breaks off, that folder stays. So every copy is noted before it begins, and
// forgotten when its folder is gone. What is left of one goes with the next use of its
// workspace, whatever that is.

const (
	codeStudioCopyFolder = ".aurago-copy-" // see code_studio_file_copy.sh
	// codeStudioCopiesTime bounds one round of cleaning in a workspace.
	codeStudioCopiesTime = 10 * time.Minute
)

// codeStudioCopyAgain is how long a folder waits that could not be removed, and twice as long
// after each further try, up to codeStudioCopyAgainMost.
var codeStudioCopyAgain = time.Minute

const codeStudioCopyAgainMost = 15 * time.Minute

type codeStudioCopyRest struct {
	Program   codeStudioProcessTag // the name of the hidden folder has its nonce
	Workspace string
	Place     string // the workspace, and for the local one also its folder on the host
	Folder    string // of the target, relative to the root

	busy bool
	next time.Time
	wait time.Duration
}

// codeStudioCopies are the copies whose hidden folders are not known to be gone.
type codeStudioCopies struct {
	mu     sync.Mutex
	loaded bool                           // what an earlier AuraGo has left
	open   map[string]*codeStudioCopyRest // by the nonce
}

func (c *codeStudioCopies) add(rest *codeStudioCopyRest) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.open == nil {
		c.open = map[string]*codeStudioCopyRest{}
	}
	if c.open[rest.Program.Nonce] == nil {
		c.open[rest.Program.Nonce] = rest
	}
}

func (c *codeStudioCopies) forget(rest *codeStudioCopyRest) {
	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.open, rest.Program.Nonce)
}

// later lets a rest wait for another try.
func (c *codeStudioCopies) later(rest *codeStudioCopyRest) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if rest.wait *= 2; rest.wait == 0 {
		rest.wait = codeStudioCopyAgain
	} else if rest.wait > codeStudioCopyAgainMost {
		rest.wait = codeStudioCopyAgainMost
	}
	rest.busy, rest.next = false, time.Now().Add(rest.wait)
}

// take hands out the rests of a place that are due. Nobody else gets them until later.
func (c *codeStudioCopies) take(place string) (due []*codeStudioCopyRest) {
	c.mu.Lock()
	defer c.mu.Unlock()
	for _, rest := range c.open {
		if rest.Place == place && !rest.busy && !time.Now().Before(rest.next) {
			rest.busy = true
			due = append(due, rest)
		}
	}
	return due
}

func (c *codeStudioCopies) forgetWorkspace(ctx context.Context, store *codeStudioWorkspaceStore, workspace string) {
	c.mu.Lock()
	for nonce, rest := range c.open {
		if rest.Workspace == workspace {
			delete(c.open, nonce)
		}
	}
	c.mu.Unlock()
	_, _ = store.db.ExecContext(ctx, `DELETE FROM code_studio_copies WHERE workspace = ?`, workspace)
}

// load reads what an earlier AuraGo has left, once.
func (c *codeStudioCopies) load(ctx context.Context, h codeStudioHandlers) error {
	c.mu.Lock()
	loaded := c.loaded
	c.mu.Unlock()
	if loaded {
		return nil
	}
	svc, _, err := h.server.getDesktopService(ctx)
	if err != nil || svc.DB() == nil { // only looking must not set up a desktop
		return err
	}
	store, err := openCodeStudioWorkspaceStore(ctx, svc.DB())
	if err != nil {
		return err
	}
	rows, err := store.db.QueryContext(ctx, `SELECT program, workspace, place, folder FROM code_studio_copies`)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var program string
		rest := &codeStudioCopyRest{}
		if err := rows.Scan(&program, &rest.Workspace, &rest.Place, &rest.Folder); err != nil {
			return err
		}
		if tag, ok := parseCodeStudioProcessTag(program); ok {
			rest.Program = tag
			c.add(rest)
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	c.mu.Lock()
	c.loaded = true
	c.mu.Unlock()
	return nil
}

func (h codeStudioHandlers) codeStudioCopyPlace(b codeStudioBackend) string {
	place := b.Info().ID
	if cfg := h.server.ConfigSnapshot(); place == codeStudioLocalWorkspaceID && cfg != nil {
		place += " " + cfg.VirtualDesktop.WorkspaceDir
	}
	return place
}

// openCodeStudioCopy notes a copy that is about to begin.
func (h codeStudioHandlers) openCodeStudioCopy(ctx context.Context, b codeStudioBackend, program codeStudioProcessTag, folder string) *codeStudioCopyRest {
	rest := &codeStudioCopyRest{Program: program, Workspace: b.Info().ID, Place: h.codeStudioCopyPlace(b), Folder: folder, busy: true}
	h.server.codeStudioCopies.add(rest)
	store, err := h.workspaceStore(ctx)
	if err == nil {
		_, err = store.db.ExecContext(ctx, `INSERT INTO code_studio_copies (program, workspace, place, folder, created_at) VALUES (?, ?, ?, ?, ?)`,
			program.String(), rest.Workspace, rest.Place, folder, store.now().Format(time.RFC3339Nano))
	}
	if err != nil {
		h.warnCodeStudioFiles("code studio could not note a copy; its hidden folder stays if AuraGo ends now", "error", err)
	}
	return rest
}

func (h codeStudioHandlers) closeCodeStudioCopy(rest *codeStudioCopyRest) {
	h.server.codeStudioCopies.forget(rest)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	store, err := h.workspaceStore(ctx)
	if err == nil {
		_, err = store.db.ExecContext(ctx, `DELETE FROM code_studio_copies WHERE program = ?`, rest.Program.String())
	}
	if err != nil { // the next AuraGo looks for a folder that is gone
		h.warnCodeStudioFiles("code studio could not forget a copy", "error", err)
	}
}

// cleanCodeStudioCopy removes the hidden folder of a copy whose program has ended. It reports
// whether the copy had left it for its place, and whether the folder is gone. When the
// program can still begin after this look (stray), there is another one soon.
func (h codeStudioHandlers) cleanCodeStudioCopy(ctx context.Context, b codeStudioStreamBackend, rest *codeStudioCopyRest, stray bool, name, lock string) (moved, clean bool) {
	output, complaints := newCodeStudioCopyOutput(""), &codeStudioCopyComplaints{}
	code, err := runCodeStudioCopy(ctx, b, codeStudioCopyCleanTime, codeStudioStream{Stdout: output, Stderr: complaints}, "clean", rest.Program.Nonce,
		"", "", rest.Folder, name, lock)
	clean = err == nil && code == 0
	if clean && !stray {
		h.closeCodeStudioCopy(rest)
		return output.moved, true
	}
	if !clean {
		h.warnCodeStudioFiles("code studio could not remove the hidden folder of a copy", "folder", codeStudioCopyFolder+rest.Program.Nonce, "exit_code", code, "error", err)
	}
	h.server.codeStudioCopies.later(rest)
	if stray {
		time.AfterFunc(codeStudioCopyAgain, func() { h.clearCodeStudioCopies(context.Background(), b) })
	}
	return output.moved, clean
}

// clearCodeStudioCopies removes what earlier copies have left in the workspace, in the
// background.
func (h codeStudioHandlers) clearCodeStudioCopies(ctx context.Context, b codeStudioBackend) {
	streams, ok := b.(codeStudioStreamBackend)
	processes, can := b.(codeStudioProcessBackend)
	if !ok || !can || h.server == nil {
		return
	}
	copies := &h.server.codeStudioCopies
	if err := copies.load(ctx, h); err != nil {
		h.warnCodeStudioFiles("code studio could not read the list of copies", "error", err)
		return
	}
	due := copies.take(h.codeStudioCopyPlace(b))
	if len(due) == 0 {
		return
	}
	ctx, done, err := h.server.beginCodeStudioWork(desktopWrite, codeStudioCopiesTime)
	if err != nil {
		for _, rest := range due {
			copies.later(rest)
		}
		return
	}
	go func() {
		defer done()
		for _, rest := range due {
			if endCodeStudioStream(processes, rest.Program) {
				h.cleanCodeStudioCopy(ctx, streams, rest, false, "", "")
			} else {
				copies.later(rest)
			}
		}
	}()
}
