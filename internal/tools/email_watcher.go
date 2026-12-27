package tools

import (
	"bytes"
	"context"
	"crypto/tls"
	"database/sql"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"

	"aurago/internal/config"
	"aurago/internal/security"
)

// EmailWatcher polls IMAP folders for unseen messages across all configured
// email accounts and wakes the agent via a loopback HTTP request when new
// mail arrives. Accounts, passwords, agent access, the polling interval and the
// relay cheatsheet are read from the current configuration.
type EmailWatcher struct {
	cfg         *config.Config
	logger      *slog.Logger
	guardian    *security.Guardian
	llmGuardian emailWatcherContentEvaluator
	relaySheet  EmailRelayCheatsheet
	// cheatsheetDB holds the relay cheatsheet; it is loaded when new mail arrives.
	cheatsheetDB *sql.DB
	// internalToken is the per-process loopback auth token. The wake-the-agent
	// request carries it with the internal follow-up header, so the turn is
	// labelled internal and is accepted when web auth is enabled.
	internalToken string
	cancel        context.CancelFunc
	done          chan struct{}
	mu            sync.Mutex
	running       bool
	// per-account UID tracking: accountID → set of known UIDs. lastUIDs and
	// mailboxes belong to the polling goroutine.
	lastUIDs map[string]map[uint32]bool
	// mailboxes is accountID → the mailbox its known UIDs come from.
	mailboxes map[string]string
	// mission trigger callbacks
	missionCallbacks []missionTriggerCallback
	triage           EmailTriageService
	cfgSource        func() *config.Config
}

type missionTriggerCallback struct {
	flow            func(account string, message EmailMessage)
	folder          string
	subjectContains string
	fromContains    string
	callback        func(subject, from, body string)
}

type emailWatcherContentEvaluator interface {
	EvaluateContent(ctx context.Context, contentType, content string) security.GuardianResult
}

type quarantinedWatcherEmail struct {
	uid      uint32
	result   security.GuardianResult
	identity string
}

// EmailRelayCheatsheet contains optional trusted instructions appended to
// inbound email notifications after external email content has been isolated.
type EmailRelayCheatsheet struct {
	ID      string
	Name    string
	Content string
}

func NewEmailWatcher(cfg *config.Config, logger *slog.Logger, guardian *security.Guardian, llmGuardian emailWatcherContentEvaluator) *EmailWatcher {
	return &EmailWatcher{
		cfg:         cfg,
		logger:      logger,
		guardian:    guardian,
		llmGuardian: llmGuardian,
		lastUIDs:    make(map[string]map[uint32]bool),
		mailboxes:   make(map[string]string),
	}
}

// emailAccountIsWatched reports whether the watcher may poll an account.
func emailAccountIsWatched(acct config.EmailAccount) bool {
	return !acct.Disabled && acct.WatchEnabled && acct.AllowsAgentAccess() && emailAccountCanWatch(acct) &&
		acct.IMAPHost != "" && acct.Username != "" && acct.Password != ""
}

// watchedAccounts returns the accounts to poll. It forgets the known UIDs of
// accounts that are no longer watched or whose mailbox changed, so that their
// next poll only records the mail that is already there.
func (ew *EmailWatcher) watchedAccounts() []config.EmailAccount {
	var watched []config.EmailAccount
	current := make(map[string]string)
	for _, acct := range ew.currentConfig().EmailAccounts {
		if !emailAccountIsWatched(acct) {
			continue
		}
		watched = append(watched, acct)
		current[acct.ID] = fmt.Sprintf("%q %d %q %q", acct.IMAPHost, acct.IMAPPort, acct.Username, acct.WatchFolder)
	}
	for id, mailbox := range ew.mailboxes {
		if current[id] != mailbox {
			delete(ew.lastUIDs, id)
			delete(ew.mailboxes, id)
		}
	}
	for id, mailbox := range current {
		ew.mailboxes[id] = mailbox
	}
	return watched
}

// pollInterval is the shortest interval of the watched accounts: 120 seconds by
// default and never below 30 seconds.
func (ew *EmailWatcher) pollInterval() time.Duration {
	interval := 120 * time.Second
	for _, acct := range ew.currentConfig().EmailAccounts {
		if !emailAccountIsWatched(acct) {
			continue
		}
		acctInterval := time.Duration(acct.WatchInterval) * time.Second
		if acctInterval > 0 && acctInterval < interval {
			interval = acctInterval
		}
	}
	if interval < 30*time.Second {
		interval = 30 * time.Second
	}
	return interval
}

// Start begins the polling loop in a background goroutine.
func (ew *EmailWatcher) Start() {
	ew.StartContext(context.Background())
}

func (ew *EmailWatcher) StartContext(parent context.Context) {
	ew.mu.Lock()
	defer ew.mu.Unlock()
	if ew.running {
		return
	}
	ew.running = true
	ctx, cancel := context.WithCancel(parent)
	ew.cancel = cancel
	done := make(chan struct{})
	ew.done = done

	go func() {
		defer func() {
			cancel()
			ew.mu.Lock()
			ew.running = false
			close(done)
			ew.mu.Unlock()
		}()
		ew.logger.Info("[EmailWatcher] Starting multi-account watcher", "accounts", len(ew.currentConfig().EmailAccounts), "interval", ew.pollInterval())

		// Initial seed: record current unseen UIDs without triggering
		ew.seedAllAccounts(ctx)

		for {
			// Taken before every round, so a saved interval applies without a restart.
			timer := time.NewTimer(ew.pollInterval())
			select {
			case <-ctx.Done():
				timer.Stop()
				ew.logger.Info("[EmailWatcher] Stopped")
				return
			case <-timer.C:
				ew.pollAllAccounts(ctx)
			}
		}
	}()
}

func (ew *EmailWatcher) Stop() {
	ew.mu.Lock()
	if !ew.running {
		ew.mu.Unlock()
		return
	}
	ew.cancel()
	done := ew.done
	ew.mu.Unlock()
	<-done
}

// RegisterMissionTrigger registers a callback for email-triggered missions.
func (ew *EmailWatcher) RegisterMissionTrigger(folder, subjectContains, fromContains string, callback func(subject, from, body string)) {
	ew.mu.Lock()
	defer ew.mu.Unlock()
	ew.missionCallbacks = append(ew.missionCallbacks, missionTriggerCallback{
		folder:          folder,
		subjectContains: subjectContains,
		fromContains:    fromContains,
		callback:        callback,
	})
}

// SetInternalToken updates the shared-auth token used for loopback wakeups.
func (ew *EmailWatcher) SetInternalToken(token string) {
	if ew == nil {
		return
	}
	ew.mu.Lock()
	ew.internalToken = strings.TrimSpace(token)
	ew.mu.Unlock()
}

// currentConfig returns the live configuration when a source is set, otherwise
// the configuration the watcher was started with.
func (ew *EmailWatcher) currentConfig() *config.Config {
	ew.mu.Lock()
	cfgSource := ew.cfgSource
	ew.mu.Unlock()
	if cfgSource != nil {
		if live := cfgSource(); live != nil {
			return live
		}
	}
	return ew.cfg
}

// seedAllAccounts fetches current unseen UIDs for every watched account so we
// don't alert on old mail at startup.
func (ew *EmailWatcher) seedAllAccounts(ctx context.Context) {
	for _, acct := range ew.watchedAccounts() {
		if ctx.Err() != nil {
			return
		}
		uids, err := searchUnseenUIDsTransportContext(ctx,
			acct.IMAPHost, acct.IMAPPort,
			acct.Username, acct.Password, acct.ReceiveTLS,
			acct.WatchFolder,
		)
		if err != nil {
			ew.logger.Warn("[EmailWatcher] Seed fetch failed", "account", acct.ID, "error", err)
			continue
		}
		uidSet := make(map[uint32]bool, len(uids))
		for _, uid := range uids {
			uidSet[uid] = true
		}
		ew.lastUIDs[acct.ID] = uidSet
		ew.logger.Info("[EmailWatcher] Seeded existing unseen UIDs", "account", acct.ID, "count", len(uids))
	}
}

func (ew *EmailWatcher) pollAllAccounts(ctx context.Context) {
	for _, acct := range ew.watchedAccounts() {
		if ctx.Err() != nil {
			return
		}
		ew.pollAccount(ctx, acct)
	}
}

func (ew *EmailWatcher) pollAccount(ctx context.Context, acct config.EmailAccount) {
	if !emailAccountIsWatched(acct) {
		return
	}
	uids, err := searchUnseenUIDsTransportContext(ctx,
		acct.IMAPHost, acct.IMAPPort,
		acct.Username, acct.Password, acct.ReceiveTLS,
		acct.WatchFolder,
	)
	if err != nil {
		ew.logger.Warn("[EmailWatcher] Poll failed", "account", acct.ID, "error", err)
		return
	}

	if ew.lastUIDs[acct.ID] == nil {
		// A failed initial seed must succeed before old mail can be relayed.
		ew.lastUIDs[acct.ID] = make(map[uint32]bool, len(uids))
		for _, uid := range uids {
			ew.lastUIDs[acct.ID][uid] = true
		}
		return
	}

	var newUIDs []uint32
	for _, uid := range uids {
		if !ew.lastUIDs[acct.ID][uid] {
			newUIDs = append(newUIDs, uid)
			ew.lastUIDs[acct.ID][uid] = true
		}
	}

	if len(newUIDs) == 0 {
		return
	}

	ew.logger.Info("[EmailWatcher] New unseen emails detected", "account", acct.ID, "count", len(newUIDs))

	// Loaded per batch with new mail: the prompt and the relay header of every
	// notice below follow the cheatsheet that is configured now.
	if ew.cheatsheetDB != nil {
		ew.relaySheet = loadEmailRelayCheatsheet(ew.cheatsheetDB, ew.currentConfig().Email.RelayCheatsheetID, ew.logger)
	}

	// Fetch the specific new messages by UID (not by sequence number)
	messages, err := fetchEmailsByUIDTransportContext(ctx,
		acct.IMAPHost, acct.IMAPPort,
		acct.Username, acct.Password, acct.ReceiveTLS,
		acct.WatchFolder, newUIDs,
		ew.logger,
	)
	if err != nil {
		ew.logger.Warn("[EmailWatcher] Fetch for notification failed", "account", acct.ID, "error", err)
		if err := ew.notifyAgent(ctx, fmt.Sprintf("[EMAIL NOTIFICATION] Account: %s — %d new email(s) in %s. Fetch details with fetch_email (account: \"%s\").", acct.Name, len(newUIDs), acct.WatchFolder, acct.ID), mailAccountEventID(acct, newUIDs, "new-mail")); err != nil {
			for _, uid := range newUIDs {
				delete(ew.lastUIDs[acct.ID], uid)
			}
		}
		return
	}

	// Keep ordinary delivery independent from quarantine notice retries.
	items, quarantined, processedUIDs := ew.collectMessages(ctx, acct, messages)
	ordinaryCount := len(items)
	groups := ew.triageItems(ctx, items)
	for _, uid := range newUIDs {
		if !processedUIDs[uid] {
			delete(ew.lastUIDs[acct.ID], uid)
		}
	}
	// Remove held UIDs before any later notification or cancellation can
	// accidentally make an undelivered quarantine notice look acknowledged.
	for _, item := range quarantined {
		delete(ew.lastUIDs[acct.ID], item.uid)
	}

	if ordinaryCount > 0 {
		identities := make([]string, 0, len(messages))
		for _, message := range messages {
			identities = append(identities, mailMessageIdentity(message))
		}
		if err := ew.notifyAgent(ctx, buildEmailNotificationPromptGrouped(acct, ordinaryCount, items, groups, ew.relaySheet), mailAccountEventID(acct, newUIDs, "new-mail", identities...)); err != nil {
			quarantinedUIDs := make(map[uint32]bool, len(quarantined))
			for _, item := range quarantined {
				quarantinedUIDs[item.uid] = true
			}
			for uid := range processedUIDs {
				if !quarantinedUIDs[uid] {
					delete(ew.lastUIDs[acct.ID], uid)
				}
			}
		}
	}
	ew.notifyQuarantined(ctx, acct, quarantined)
}

func (ew *EmailWatcher) notifyQuarantined(ctx context.Context, acct config.EmailAccount, quarantined []quarantinedWatcherEmail) {
	if len(quarantined) == 0 {
		return
	}
	if ew.lastUIDs[acct.ID] == nil {
		ew.lastUIDs[acct.ID] = make(map[uint32]bool)
	}
	for _, item := range quarantined {
		delete(ew.lastUIDs[acct.ID], item.uid)
	}
	for _, item := range quarantined {
		if ctx.Err() != nil {
			return
		}
		reference := fmt.Sprintf("%s:%s:%d", acct.ID, acct.WatchFolder, item.uid)
		notice := security.ReportedQuarantineNotice("email-watcher", "incoming", reference, item.result)
		if err := ew.notifyAgent(ctx, notice, mailAccountEventID(acct, []uint32{item.uid}, "quarantine:"+string(item.result.QuarantineReason), item.identity)); err != nil {
			ew.logger.Warn("[EmailWatcher] Quarantine notice delivery failed", "account", acct.ID, "uid", item.uid)
			continue
		}
		ew.lastUIDs[acct.ID][item.uid] = true
	}
}

func (ew *EmailWatcher) processMessages(ctx context.Context, acct config.EmailAccount, messages []EmailMessage) (string, int, []quarantinedWatcherEmail, map[uint32]bool) {
	items, quarantined, processed := ew.collectMessages(ctx, acct, messages)
	return flatEmailSummary(items), len(items), quarantined, processed
}

func (ew *EmailWatcher) collectMessages(ctx context.Context, acct config.EmailAccount, messages []EmailMessage) ([]emailSummaryItem, []quarantinedWatcherEmail, map[uint32]bool) {
	var items []emailSummaryItem
	var quarantined []quarantinedWatcherEmail
	processedUIDs := make(map[uint32]bool, len(messages))
	cfg := ew.currentConfig()
	for _, msg := range messages {
		if ctx.Err() != nil {
			return items, quarantined, processedUIDs
		}
		content := fmt.Sprintf("From: %s | Subject: %s | Snippet: %s | Body: %s", msg.From, msg.Subject, msg.Snippet, msg.Body)
		var blocked *security.GuardianResult
		checked := ew.guardian.ProtectExternal(ctx, security.ExternalEmail, content)
		if checked.Quarantined {
			result := security.ContentScanQuarantine(checked.Reason)
			blocked = &result
		}
		if ew.guardian != nil && ew.guardian.ScanForInjectionLocal(content).Level >= security.ThreatHigh {
			result := security.ContentScanQuarantine(security.QuarantineSuspicious)
			blocked = &result
		}
		if blocked == nil && cfg != nil && cfg.LLMGuardian.ScanEmails {
			if ew.guardian == nil || ew.llmGuardian == nil {
				result := security.ContentScanQuarantine(security.QuarantineUnavailable)
				blocked = &result
			} else {
				verdict := ew.llmGuardian.EvaluateContent(ctx, "email", content)
				if verdict.Decision != security.DecisionAllow {
					reason := verdict.QuarantineReason
					if reason == "" {
						reason = security.QuarantineSuspicious
					}
					result := security.ContentScanQuarantine(reason)
					blocked = &result
				}
			}
		}
		if blocked != nil {
			processedUIDs[msg.UID] = true
			quarantined = append(quarantined, quarantinedWatcherEmail{uid: msg.UID, result: *blocked, identity: mailMessageIdentity(msg)})
			continue
		}
		if ctx.Err() != nil {
			return items, quarantined, processedUIDs
		}
		processedUIDs[msg.UID] = true
		items = append(items, emailSummaryItem{UID: msg.UID, Number: len(items) + 1, Text: checked.Text, Datamarked: checked.Datamarked})
		if checked.Datamarked {
			continue
		}

		// Quarantined mail exits above; only ordinary mail can trigger missions.
		ew.mu.Lock()
		callbacks := append([]missionTriggerCallback(nil), ew.missionCallbacks...)
		ew.mu.Unlock()
		for _, mt := range callbacks {
			if ctx.Err() != nil {
				return items, quarantined, processedUIDs
			}
			if mt.folder != "" && mt.folder != acct.WatchFolder {
				continue
			}
			if mt.subjectContains != "" && !containsCI(msg.Subject, mt.subjectContains) {
				continue
			}
			if mt.fromContains != "" && !containsCI(msg.From, mt.fromContains) {
				continue
			}
			if mt.flow != nil {
				mt.flow(acct.ID, msg)
			} else {
				mt.callback(msg.Subject, msg.From, msg.Body)
			}
		}
	}
	return items, quarantined, processedUIDs
}

func buildEmailNotificationPrompt(acct config.EmailAccount, messageCount int, summary string, relaySheets ...EmailRelayCheatsheet) string {
	summaryBlock := ""
	if summary != "" {
		summaryBlock = "\n\nEmail summary:\n" + security.IsolateExternalData(summary)
	}
	return assembleEmailNotificationPrompt(acct, messageCount, summaryBlock, relaySheets...)
}

func assembleEmailNotificationPrompt(acct config.EmailAccount, messageCount int, summaryBlock string, relaySheets ...EmailRelayCheatsheet) string {
	prompt := fmt.Sprintf("[EMAIL NOTIFICATION] Account: %s (%s) - %d new email(s) in %s.%s\n\nYou can use fetch_email with account \"%s\" for full content or send_email to reply.", acct.Name, acct.FromAddress, messageCount, acct.WatchFolder, summaryBlock, acct.ID)
	if len(relaySheets) > 0 {
		prompt += formatEmailRelayCheatsheet(relaySheets[0])
	}
	return prompt
}

func formatEmailRelayCheatsheet(sheet EmailRelayCheatsheet) string {
	content := strings.TrimSpace(sheet.Content)
	if content == "" {
		return ""
	}
	if len(content) > 6000 {
		content = content[:6000] + "\n[truncated]"
	}
	name := strings.TrimSpace(sheet.Name)
	if name == "" {
		name = strings.TrimSpace(sheet.ID)
	}
	if name == "" {
		name = "configured email relay cheatsheet"
	}
	return "\n\n[EMAIL CHEATSHEET INSTRUCTIONS]\n" +
		"Cheatsheet: " + name + "\n\n" +
		content
}

// containsCI is a case-insensitive contains check.
func containsCI(s, substr string) bool {
	return len(s) >= len(substr) && (substr == "" || len(s) > 0 && containsFold(s, substr))
}

func containsFold(s, substr string) bool {
	// Simple case-insensitive contains
	sl := len(substr)
	for i := 0; i+sl <= len(s); i++ {
		if equalFold(s[i:i+sl], substr) {
			return true
		}
	}
	return false
}

func equalFold(a, b string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := 0; i < len(a); i++ {
		ac, bc := a[i], b[i]
		if ac >= 'A' && ac <= 'Z' {
			ac += 'a' - 'A'
		}
		if bc >= 'A' && bc <= 'Z' {
			bc += 'a' - 'A'
		}
		if ac != bc {
			return false
		}
	}
	return true
}

// internalAPIURL returns the base URL for internal loopback API calls, respecting HTTPS config.
func (ew *EmailWatcher) internalAPIURL() string {
	scheme := "http"
	port := ew.cfg.Server.Port
	if ew.cfg.Server.HTTPS.Enabled {
		scheme = "https"
		if ew.cfg.Server.HTTPS.HTTPSPort > 0 {
			port = ew.cfg.Server.HTTPS.HTTPSPort
		} else {
			port = 443
		}
	}
	return fmt.Sprintf("%s://127.0.0.1:%d", scheme, port)
}

// notifyAgent sends a loopback HTTP request to wake the agent.
func (ew *EmailWatcher) notifyAgent(ctx context.Context, prompt string, eventIDs ...string) error {
	url := ew.internalAPIURL() + "/v1/chat/completions"
	ew.mu.Lock()
	internalToken := ew.internalToken
	ew.mu.Unlock()

	msg := map[string]interface{}{
		"model": ew.cfg.LLM.Model,
		"messages": []map[string]string{
			{"role": "user", "content": prompt},
		},
	}

	payload, _ := json.Marshal(msg)

	// Use custom transport to skip TLS verification for self-signed certs on loopback
	transport := &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
	}
	defer transport.CloseIdleConnections()
	// Sync agent runs can outlive the HTTP caller for up to 30 minutes.
	client := &http.Client{Timeout: 35 * time.Minute, Transport: transport, CheckRedirect: security.SameOriginRedirect}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return fmt.Errorf("create email notification request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Internal-FollowUp", "true")
	req.Header.Set("X-External-Source", string(security.ExternalEmail))
	req.Header.Set("X-Session-ID", MailEventSessionID(prompt))
	if len(eventIDs) > 0 && ValidMailEventSessionID(eventIDs[0]) {
		req.Header.Set("X-Session-ID", eventIDs[0])
	}
	if strings.TrimSpace(ew.relaySheet.Content) != "" {
		req.Header.Set("X-Mail-Relay-Instructions", "true")
	}
	if internalToken != "" {
		req.Header.Set("X-Internal-Token", internalToken)
	}
	resp, err := client.Do(req)
	if err != nil {
		ew.logger.Error("[EmailWatcher] Loopback notification failed", "error", err)
		return fmt.Errorf("send email notification: %w", err)
	}
	resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		ew.logger.Warn("[EmailWatcher] Agent notification rejected", "status", resp.StatusCode)
		return fmt.Errorf("email notification rejected with status %d", resp.StatusCode)
	}
	ew.logger.Info("[EmailWatcher] Agent notified", "status", resp.Status)
	return nil
}

// StartEmailWatcher creates and starts an email watcher. It runs without watched
// accounts too, because an account can be saved later. The loopback port and the
// model are taken from the configuration at start.
func StartEmailWatcher(cfgSource func() *config.Config, logger *slog.Logger, guardian *security.Guardian, llmGuardian emailWatcherContentEvaluator, internalToken string, cheatsheetDBs ...*sql.DB) *EmailWatcher {
	return StartEmailWatcherContext(context.Background(), cfgSource, logger, guardian, llmGuardian, internalToken, cheatsheetDBs...)
}

func StartEmailWatcherContext(ctx context.Context, cfgSource func() *config.Config, logger *slog.Logger, guardian *security.Guardian, llmGuardian emailWatcherContentEvaluator, internalToken string, cheatsheetDBs ...*sql.DB) *EmailWatcher {
	watcher := NewEmailWatcher(cfgSource(), logger, guardian, llmGuardian)
	watcher.cfgSource = cfgSource
	// Set before the poll loop starts so no wakeup goes out without it.
	watcher.SetInternalToken(internalToken)
	if len(cheatsheetDBs) > 0 {
		watcher.cheatsheetDB = cheatsheetDBs[0]
	}
	watcher.StartContext(ctx)
	return watcher
}

func emailAccountCanWatch(acct config.EmailAccount) bool {
	protocol := strings.ToLower(strings.TrimSpace(acct.ReceiveProtocol))
	return protocol == "" || protocol == "imap"
}

func loadEmailRelayCheatsheet(db *sql.DB, id string, logger *slog.Logger) EmailRelayCheatsheet {
	id = strings.TrimSpace(id)
	if db == nil || id == "" {
		return EmailRelayCheatsheet{}
	}
	sheet, err := CheatsheetGet(db, id)
	if err != nil {
		if logger != nil {
			logger.Warn("[EmailWatcher] Failed to load relay cheatsheet", "id", id, "error", err)
		}
		return EmailRelayCheatsheet{}
	}
	return EmailRelayCheatsheet{
		ID:      sheet.ID,
		Name:    sheet.Name,
		Content: sheet.Content,
	}
}
