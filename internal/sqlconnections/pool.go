package sqlconnections

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/url"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/go-sql-driver/mysql"
	_ "github.com/lib/pq"
)

// VaultReader is the interface for reading secrets from the vault.
type VaultReader interface {
	ReadSecret(key string) (string, error)
}

// ErrPoolClosed reports that SQL connections are switched off or AuraGo is stopping.
var ErrPoolClosed = errors.New("SQL connections are switched off")

var errPoolReconfigured = errors.New("the SQL connection settings just changed; try again")

// PoolSettings are the runtime settings of a pool. Limits of zero or less mean the default;
// a rate limit window of zero or less means no rate limit.
type PoolSettings struct {
	Enabled              bool
	MaxPoolSize          int
	ConnectionTimeoutSec int
	RateLimitWindowSec   int
	IdleTTLSec           int
}

// poolEntry holds a database connection along with metadata for lifecycle management.
type poolEntry struct {
	db        *sql.DB
	createdAt time.Time
	lastUsed  time.Time
	rec       ConnectionRecord // connection metadata for reference
}

// poolLimits are the limits Configure can change. A value is never modified after it is published.
type poolLimits struct {
	maxConns int
	timeout  time.Duration
}

// ConnectionPool manages lazy-opened database connections keyed by connection ID.
// It provides TTL-based eviction and non-blocking connection retrieval.
type ConnectionPool struct {
	mu      sync.Mutex
	conns   map[string]*poolEntry
	metaDB  *sql.DB
	vault   VaultReader
	idleTTL time.Duration // how long idle connections are kept
	logger  *slog.Logger

	generation uint64 // grows with every CloseAll and Configure

	// Written only with mu held, but atomic to read: connections are opened and
	// tested without mu.
	closed atomic.Bool // a closed pool opens no new connections
	limits atomic.Pointer[poolLimits]

	// Rate limiting
	rateLimiter        *RateLimiter
	rateLimitPerSecond int
	rateLimitBurst     int
}

// RateLimiter provides per-connection rate limiting using a token bucket approach.
type RateLimiter struct {
	mu        sync.Mutex
	lastCheck map[string]time.Time // connection ID -> last access time
	windowSec int                  // minimum seconds between accesses per connection
}

// logSafe logs a message using the provided logger if it is not nil.
func logSafe(logger *slog.Logger, msg string, args ...any) {
	if logger != nil {
		logger.Info(msg, args...)
	}
}

// NewRateLimiter creates a rate limiter with the specified minimum window between accesses.
// If windowSeconds <= 0, rate limiting is effectively disabled (all accesses are allowed).
func NewRateLimiter(windowSeconds int) *RateLimiter {
	return &RateLimiter{
		lastCheck: make(map[string]time.Time),
		windowSec: windowSeconds,
	}
}

// Allow checks if an access is allowed for the given connection.
// Returns false if the connection was accessed too recently.
// If windowSec <= 0, rate limiting is disabled and all accesses are allowed.
func (rl *RateLimiter) Allow(connID string) bool {
	if rl == nil || rl.windowSec <= 0 {
		return true
	}
	rl.mu.Lock()
	defer rl.mu.Unlock()

	now := time.Now()
	if last, ok := rl.lastCheck[connID]; ok {
		elapsed := now.Sub(last).Seconds()
		if elapsed < float64(rl.windowSec) {
			return false
		}
	}
	rl.lastCheck[connID] = now
	return true
}

// RemainingDelay returns the seconds to wait before the next access is allowed.
func (rl *RateLimiter) RemainingDelay(connID string) float64 {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	if last, ok := rl.lastCheck[connID]; ok {
		elapsed := time.Since(last).Seconds()
		remaining := float64(rl.windowSec) - elapsed
		if remaining > 0 {
			return remaining
		}
	}
	return 0
}

// NewConnectionPool creates a ready-to-use pool.
func NewConnectionPool(metaDB *sql.DB, vault VaultReader, maxConns int, timeoutSec int, logger *slog.Logger) *ConnectionPool {
	p := &ConnectionPool{
		conns:  make(map[string]*poolEntry),
		metaDB: metaDB,
		vault:  vault,
		logger: logger,
	}
	p.applyLimitsLocked(maxConns, timeoutSec, 0) // not shared yet, so no lock
	return p
}

// applyLimitsLocked sets the limits and fills in the defaults.
// Caller must hold p.mu.
func (p *ConnectionPool) applyLimitsLocked(maxConns, timeoutSec, idleTTLSec int) {
	if maxConns <= 0 {
		maxConns = 5
	}
	if timeoutSec <= 0 {
		timeoutSec = 30
	}
	idleTTL := time.Duration(idleTTLSec) * time.Second
	if idleTTL <= 0 {
		idleTTL = 10 * time.Minute
	}
	p.limits.Store(&poolLimits{maxConns: maxConns, timeout: time.Duration(timeoutSec) * time.Second})
	p.idleTTL = idleTTL
}

// Configure closes all pooled connections and applies new settings. The server keeps
// one pool for its whole life, so every holder (a running agent, a flow, the heartbeat)
// follows a changed setting and none keeps a retired pool.
func (p *ConnectionPool) Configure(settings PoolSettings) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.closeAllLocked()
	p.applyLimitsLocked(settings.MaxPoolSize, settings.ConnectionTimeoutSec, settings.IdleTTLSec)
	p.rateLimiter = nil
	if settings.RateLimitWindowSec > 0 {
		p.rateLimiter = NewRateLimiter(settings.RateLimitWindowSec)
	}
	p.closed.Store(!settings.Enabled)
	limits := p.limits.Load()
	logSafe(p.logger, "SQL connection pool configured", "enabled", settings.Enabled,
		"max_connections", limits.maxConns, "timeout", limits.timeout,
		"rate_limit_window_sec", max(settings.RateLimitWindowSec, 0), "idle_ttl", p.idleTTL)
}

// Available reports whether the pool exists and may open connections.
func (p *ConnectionPool) Available() bool {
	return p != nil && !p.closed.Load()
}

// SetIdleTTL sets the maximum idle time before a connection is evicted.
func (p *ConnectionPool) SetIdleTTL(ttl time.Duration) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.idleTTL = ttl
}

// SetRateLimit configures per-connection rate limiting.
// windowSeconds: minimum seconds between accesses per connection (0 = disabled)
func (p *ConnectionPool) SetRateLimit(windowSeconds int) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.rateLimiter = NewRateLimiter(windowSeconds)
}

// GetConnection returns a cached or newly opened *sql.DB for the given connection ID.
// It applies rate limiting and TTL-based eviction before returning a connection.
func (p *ConnectionPool) GetConnection(id string) (*sql.DB, error) {
	p.mu.Lock()

	if p.closed.Load() {
		p.mu.Unlock()
		return nil, ErrPoolClosed
	}
	generation := p.generation

	// Check rate limit first (fast path under lock)
	if p.rateLimiter != nil && !p.rateLimiter.Allow(id) {
		delay := p.rateLimiter.RemainingDelay(id)
		p.mu.Unlock()
		return nil, fmt.Errorf("rate limit exceeded for connection %q — retry in %.1fs", id, delay)
	}

	// Evict stale entries before checking pool limit
	p.evictExpiredLocked()

	if entry, ok := p.conns[id]; ok {
		// Update last used time
		entry.lastUsed = time.Now()

		// Check connection health without blocking Ping
		// Use a quick non-blocking check via stats
		stats := entry.db.Stats()
		if stats.InUse == 0 && stats.Idle > 0 {
			// Connection appears healthy and idle
			p.mu.Unlock()
			return entry.db, nil
		}

		// Try a non-blocking PingContext with a short timeout
		ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
		defer cancel()

		if err := entry.db.PingContext(ctx); err != nil {
			// Stale connection — close and remove
			entry.db.Close()
			delete(p.conns, id)
			logSafe(p.logger, "SQL connection stale, removed from pool", "id", id)
		} else {
			p.mu.Unlock()
			return entry.db, nil
		}
	}

	// Pool limit check
	maxConns := p.limits.Load().maxConns // stable while p.mu is held
	if len(p.conns) >= maxConns {
		// Try to evict one idle connection to make room
		if evicted := p.evictOneIdleLocked(); evicted {
			logSafe(p.logger, "Pool limit reached, evicted idle connection to make room", "remaining", len(p.conns))
		} else {
			p.mu.Unlock()
			return nil, fmt.Errorf("connection pool limit reached (%d); close unused connections first", maxConns)
		}
	}
	p.mu.Unlock()

	// Fetch record outside the lock to avoid holding it during network I/O
	rec, err := GetByID(p.metaDB, id)
	if err != nil {
		return nil, fmt.Errorf("failed to get connection record: %w", err)
	}

	db, err := p.openConnection(rec)
	if err != nil {
		return nil, err
	}

	p.mu.Lock()
	defer p.mu.Unlock()

	// CloseAll or Configure ran while the connection was opening. Keeping it would
	// leave it open with nobody to close it, or with the old limits.
	if p.generation != generation {
		db.Close()
		if p.closed.Load() {
			return nil, ErrPoolClosed
		}
		return nil, errPoolReconfigured
	}

	// A change that ran while the connection was opening found nothing in the pool
	// to close; a later one waits for p.mu and closes the entry stored here. No
	// retry: the caller checked permissions against the old record.
	current, err := GetByID(p.metaDB, id)
	if err != nil {
		db.Close()
		return nil, fmt.Errorf("failed to get connection record: %w", err)
	}
	if current != rec {
		db.Close()
		return nil, errPoolReconfigured
	}

	// Another first caller was faster with the same record. Storing this one would
	// leave theirs open with nobody to close it. This must precede the limit check,
	// because the entry already has its place in the pool.
	if entry, ok := p.conns[id]; ok {
		db.Close()
		entry.lastUsed = time.Now()
		return entry.db, nil
	}

	// Double-check we haven't exceeded limit (another goroutine might have added)
	// The generation is unchanged, so maxConns is still the current limit.
	if len(p.conns) >= maxConns {
		db.Close()
		return nil, fmt.Errorf("connection pool limit reached (%d); close unused connections first", maxConns)
	}

	p.conns[id] = &poolEntry{
		db:        db,
		createdAt: time.Now(),
		lastUsed:  time.Now(),
		rec:       rec,
	}
	return db, nil
}

// evictExpiredLocked removes connections that have been idle beyond the TTL.
// Caller must hold p.mu.
func (p *ConnectionPool) evictExpiredLocked() {
	now := time.Now()
	for id, entry := range p.conns {
		if now.Sub(entry.lastUsed) > p.idleTTL {
			entry.db.Close()
			delete(p.conns, id)
			logSafe(p.logger, "Evicted idle connection", "id", id, "idle_duration", now.Sub(entry.lastUsed).Round(time.Second))
		}
	}
}

// evictOneIdleLocked removes a single idle connection if one exists.
// Returns true if a connection was evicted, false if none were idle.
// Caller must hold p.mu.
func (p *ConnectionPool) evictOneIdleLocked() bool {
	now := time.Now()
	for id, entry := range p.conns {
		stats := entry.db.Stats()
		if stats.InUse == 0 {
			entry.db.Close()
			delete(p.conns, id)
			logSafe(p.logger, "Evicted idle connection for pool make-room", "id", id, "idle_duration", now.Sub(entry.lastUsed).Round(time.Second))
			return true
		}
	}
	return false
}

// TestConnection opens a connection, pings it, and closes immediately without caching.
func (p *ConnectionPool) TestConnection(rec ConnectionRecord) error {
	if p.closed.Load() {
		return ErrPoolClosed
	}
	db, err := p.openConnection(rec)
	if err != nil {
		return err
	}
	defer db.Close()

	ctx, cancel := context.WithTimeout(context.Background(), p.limits.Load().timeout)
	defer cancel()
	return db.PingContext(ctx)
}

// TestConnectionWithCredentials pings a record with explicit credentials (edited,
// not yet saved) without caching the connection or reading the vault.
func (p *ConnectionPool) TestConnectionWithCredentials(rec ConnectionRecord, username, password string) error {
	if p.closed.Load() {
		return ErrPoolClosed
	}
	db, err := p.openWithCredentials(rec, username, password, false)
	if err != nil {
		return err
	}
	defer db.Close()

	ctx, cancel := context.WithTimeout(context.Background(), p.limits.Load().timeout)
	defer cancel()
	return db.PingContext(ctx)
}

// CloseConnection removes and closes a specific connection from the pool.
func (p *ConnectionPool) CloseConnection(id string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if entry, ok := p.conns[id]; ok {
		entry.db.Close()
		delete(p.conns, id)
	}
}

// CloseAll shuts down every pooled connection. The pool refuses new connections
// until Configure opens it again.
func (p *ConnectionPool) CloseAll() {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.closeAllLocked()
	p.closed.Store(true)
}

// closeAllLocked closes every pooled connection and starts a new generation.
// Caller must hold p.mu.
func (p *ConnectionPool) closeAllLocked() {
	p.generation++
	for id, entry := range p.conns {
		entry.db.Close()
		delete(p.conns, id)
	}
}

// PoolStats returns current pool statistics for monitoring.
func (p *ConnectionPool) PoolStats() map[string]interface{} {
	p.mu.Lock()
	defer p.mu.Unlock()

	total := len(p.conns)
	var idle, inUse int
	for _, entry := range p.conns {
		stats := entry.db.Stats()
		idle += stats.Idle
		inUse += stats.InUse
	}

	return map[string]interface{}{
		"total_connections": total,
		"idle":              idle,
		"in_use":            inUse,
		"max_connections":   p.limits.Load().maxConns,
		"rate_limit_window": func() int {
			if p.rateLimiter != nil {
				return p.rateLimiter.windowSec
			}
			return 0
		}(),
	}
}

// openConnection builds a DSN from metadata + vault secret and opens the database.
func (p *ConnectionPool) openConnection(rec ConnectionRecord) (*sql.DB, error) {
	return p.openWithMode(rec, false)
}

func (p *ConnectionPool) openWithMode(rec ConnectionRecord, readOnly bool) (*sql.DB, error) {
	var username, password string

	if rec.VaultSecretID != "" {
		if p.vault == nil {
			return nil, fmt.Errorf("vault is required to read SQL connection credentials")
		}
		raw, err := p.vault.ReadSecret(rec.VaultSecretID)
		if err != nil {
			return nil, fmt.Errorf("failed to read credentials from vault: %w", err)
		}
		username, password, err = UnmarshalCredentials(raw)
		if err != nil {
			return nil, fmt.Errorf("failed to parse credentials: %w", err)
		}
	}
	return p.openWithCredentials(rec, username, password, readOnly)
}

// openWithCredentials opens the database with explicit credentials instead of the
// vault secret referenced by the record.
func (p *ConnectionPool) openWithCredentials(rec ConnectionRecord, username, password string, readOnly bool) (*sql.DB, error) {
	limits := p.limits.Load()
	maxOpenConns, timeout := limits.maxConns, limits.timeout
	dsn, driverName, err := BuildDSN(rec, username, password, timeout)
	if rec.Driver == "sqlite" {
		driverName = "sqlite"
		dsn, err = p.managedSQLiteDSN(rec, readOnly)
	}
	if err != nil {
		return nil, err
	}

	db, err := sql.Open(driverName, dsn)
	if err != nil {
		return nil, fmt.Errorf("failed to open %s connection: %w", rec.Driver, err)
	}

	if maxOpenConns <= 0 {
		maxOpenConns = 5
	}
	db.SetMaxOpenConns(maxOpenConns)
	db.SetMaxIdleConns(defaultMaxIdleConns(maxOpenConns))
	db.SetConnMaxLifetime(30 * time.Minute)
	db.SetConnMaxIdleTime(5 * time.Minute)

	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	if err := db.PingContext(ctx); err != nil {
		db.Close()
		return nil, fmt.Errorf("failed to ping %s database %q: %w", rec.Driver, rec.DatabaseName, err)
	}

	logSafe(p.logger, "SQL connection opened", "id", rec.ID, "name", rec.Name, "driver", rec.Driver)
	return db, nil
}

func defaultMaxIdleConns(maxOpenConns int) int {
	if maxOpenConns <= 1 {
		return 1
	}
	idleConns := maxOpenConns / 2
	if idleConns < 1 {
		idleConns = 1
	}
	if idleConns > 3 {
		idleConns = 3
	}
	return idleConns
}

// BuildDSN constructs a data source name from connection metadata.
// Exported for testing — never expose the result to the agent.
func BuildDSN(rec ConnectionRecord, username, password string, timeout time.Duration) (dsn string, driverName string, err error) {
	switch rec.Driver {
	case "postgres":
		driverName = "postgres"
		host := rec.Host
		if host == "" {
			host = "localhost"
		}
		port := rec.Port
		if port == 0 {
			port = 5432
		}
		sslMode := rec.SSLMode
		if sslMode == "" {
			sslMode = "disable"
		}
		u := url.URL{Scheme: "postgres", Host: net.JoinHostPort(host, strconv.Itoa(port)), Path: "/" + rec.DatabaseName, User: url.UserPassword(username, password)}
		q := u.Query()
		q.Set("sslmode", sslMode)
		q.Set("connect_timeout", strconv.Itoa(int(timeout.Seconds())))
		u.RawQuery = q.Encode()
		dsn = u.String()
		return

	case "mysql":
		driverName = "mysql"
		host := rec.Host
		if host == "" {
			host = "localhost"
		}
		port := rec.Port
		if port == 0 {
			port = 3306
		}
		addr := net.JoinHostPort(host, strconv.Itoa(port))
		tls := "false"
		switch rec.SSLMode {
		case "require", "verify-ca", "verify-full":
			tls = "true"
		}
		cfg := mysql.NewConfig()
		cfg.User = username
		cfg.Passwd = password
		cfg.Net = "tcp"
		cfg.Addr = addr
		cfg.DBName = rec.DatabaseName
		cfg.TLSConfig = tls
		cfg.ParseTime = true
		cfg.Timeout = timeout
		cfg.MultiStatements = false
		dsn = cfg.FormatDSN()
		return

	case "sqlite":
		driverName = "sqlite"
		return "", "sqlite", fmt.Errorf("%s: SQLite DSNs are resolved only by managed storage", SQLiteImportRequired)

	default:
		return "", "", fmt.Errorf("unsupported driver: %s", rec.Driver)
	}
}
