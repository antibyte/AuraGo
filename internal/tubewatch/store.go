package tubewatch

import (
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	_ "modernc.org/sqlite"

	"aurago/internal/dbutil"
)

const schemaVersion = 1

const schemaSQL = `CREATE TABLE IF NOT EXISTS channels (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, handle TEXT NOT NULL DEFAULT '', mode TEXT NOT NULL DEFAULT 'list',
    include_shorts INTEGER NOT NULL DEFAULT 0, paused INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending',
    last_error TEXT NOT NULL DEFAULT '', failures INTEGER NOT NULL DEFAULT 0, last_polled_at INTEGER NOT NULL DEFAULT 0,
    next_poll_at INTEGER NOT NULL DEFAULT 0, avatar_url TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS videos (
    id TEXT PRIMARY KEY, channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE, title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '', published_at INTEGER NOT NULL, detected_at INTEGER NOT NULL,
    is_short INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 0, seeded INTEGER NOT NULL DEFAULT 0,
    summary_json TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS videos_channel_published ON videos(channel_id, published_at DESC);
CREATE INDEX IF NOT EXISTS videos_published ON videos(published_at DESC, id);
CREATE INDEX IF NOT EXISTS videos_unseen ON videos(seen, published_at DESC);
CREATE TABLE IF NOT EXISTS jobs (
    video_id TEXT PRIMARY KEY REFERENCES videos(id) ON DELETE CASCADE, state TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
    attempts INTEGER NOT NULL DEFAULT 0, caption_tries INTEGER NOT NULL DEFAULT 0, manual INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT '', next_run_at INTEGER NOT NULL DEFAULT 0, delivery TEXT NOT NULL DEFAULT '',
    delivery_error TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS jobs_due ON jobs(state, next_run_at);
CREATE INDEX IF NOT EXISTS jobs_delivery ON jobs(delivery);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`

const (
	channelCols = `c.id, c.title, c.handle, c.mode, c.include_shorts, c.paused, c.status, c.last_error, c.failures, c.last_polled_at, c.next_poll_at, c.avatar_url, c.created_at, (SELECT COUNT(*) FROM videos v WHERE v.channel_id = c.id AND v.seen = 0)`
	videoSelect = `SELECT v.id, v.channel_id, COALESCE(c.title, ''), v.title, v.description, v.published_at, v.detected_at, v.is_short, v.seen, v.seeded, v.summary_json,
 j.state, j.reason, j.attempts, j.caption_tries, j.manual, j.source, j.next_run_at, j.delivery, j.delivery_error, j.created_at, j.updated_at
 FROM videos v LEFT JOIN channels c ON c.id = v.channel_id LEFT JOIN jobs j ON j.video_id = v.id `
	jobCols    = `video_id, state, reason, attempts, caption_tries, manual, source, next_run_at, delivery, delivery_error, created_at, updated_at`
	jobInsert  = `INSERT INTO jobs(` + jobCols + `) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`
	metaUpsert = `INSERT INTO meta(key,value) VALUES(?,?),(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`
)

type Store struct {
	db  *sql.DB
	now func() time.Time // clock for default timestamps; Service.New replaces it with the service clock
}

type rowScanner interface{ Scan(dest ...any) error }

func OpenStore(path string) (*Store, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, fmt.Errorf("create tubewatch directory: %w", err)
	}
	// dbutil.Open puts foreign_keys, synchronous and busy_timeout into the DSN, so every pooled connection has them.
	db, err := dbutil.Open(path, dbutil.WithMaxOpenConns(1))
	if err != nil {
		return nil, fmt.Errorf("open tubewatch database: %w", err)
	}
	fail := func(format string, err error) (*Store, error) {
		_ = db.Close()
		return nil, fmt.Errorf(format, err)
	}
	var version int
	if err := db.QueryRow("PRAGMA user_version").Scan(&version); err != nil {
		return fail("read tubewatch database version: %w", err)
	}
	if version > schemaVersion {
		return fail("unsupported tubewatch database version: %w", fmt.Errorf("%d", version))
	}
	if version > 0 && version < schemaVersion {
		backup := fmt.Sprintf("%s.pre-v%d-%d.db", path, schemaVersion, time.Now().UTC().UnixNano())
		if _, err := dbutil.BackupSQLite(context.Background(), db, backup); err != nil {
			return fail("back up tubewatch database before migration: %w", err)
		}
	}
	if _, err := db.Exec(schemaSQL); err != nil {
		return fail("migrate tubewatch database: %w", err)
	}
	if version < schemaVersion {
		if _, err := db.Exec(fmt.Sprintf("PRAGMA user_version=%d", schemaVersion)); err != nil {
			return fail("set tubewatch database version: %w", err)
		}
	}
	if _, err := db.Exec(`UPDATE jobs SET state='queued' WHERE state IN ('transcript','summarizing')`); err != nil {
		return fail("requeue interrupted tubewatch jobs: %w", err)
	}
	return &Store{db: db, now: time.Now}, nil
}

func (s *Store) Close() error { return s.db.Close() }

func unixOf(t time.Time) int64 {
	if t.IsZero() {
		return 0
	}
	return t.Unix()
}

func timeOf(n int64) time.Time {
	if n == 0 {
		return time.Time{}
	}
	return time.Unix(n, 0).UTC()
}

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func collectStrings(rows *sql.Rows) ([]string, error) {
	defer rows.Close()
	var out []string
	for rows.Next() {
		var v string
		if err := rows.Scan(&v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

func affected(res sql.Result, err error, missing error) error {
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return missing
	}
	return nil
}

func scanChannel(r rowScanner) (Channel, error) {
	var c Channel
	var mode, status, avatar string
	var shorts, paused int
	var polled, next, created int64
	if err := r.Scan(&c.ID, &c.Title, &c.Handle, &mode, &shorts, &paused, &status, &c.LastError, &c.Failures, &polled, &next, &avatar, &created, &c.Unseen); err != nil {
		return Channel{}, err
	}
	c.Mode, c.Status, c.IncludeShorts, c.Paused, c.HasAvatar = Mode(mode), ChannelStatus(status), shorts != 0, paused != 0, avatar != ""
	c.LastPolledAt, c.NextPollAt, c.CreatedAt = timeOf(polled), timeOf(next), timeOf(created)
	return c, nil
}

func (s *Store) queryChannels(ctx context.Context, tail string, args ...any) ([]Channel, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT "+channelCols+" FROM channels c "+tail, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Channel{}
	for rows.Next() {
		c, err := scanChannel(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) InsertChannel(ctx context.Context, c Channel, avatarURL string) error {
	res, err := s.db.ExecContext(ctx, `INSERT INTO channels(id,title,handle,mode,include_shorts,paused,status,last_error,failures,last_polled_at,next_poll_at,avatar_url,created_at)
VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`, c.ID, c.Title, c.Handle, string(c.Mode), boolInt(c.IncludeShorts), boolInt(c.Paused),
		string(c.Status), c.LastError, c.Failures, unixOf(c.LastPolledAt), unixOf(c.NextPollAt), avatarURL, unixOf(c.CreatedAt))
	return affected(res, err, ErrDuplicate)
}

func (s *Store) Channel(ctx context.Context, id string) (Channel, error) {
	c, err := scanChannel(s.db.QueryRowContext(ctx, "SELECT "+channelCols+" FROM channels c WHERE c.id = ?", id))
	if errors.Is(err, sql.ErrNoRows) {
		return Channel{}, ErrNotFound
	}
	return c, err
}

func (s *Store) Channels(ctx context.Context) ([]Channel, error) {
	return s.queryChannels(ctx, "ORDER BY c.title COLLATE NOCASE, c.id")
}

func (s *Store) DueChannels(ctx context.Context, now time.Time, limit int) ([]Channel, error) {
	return s.queryChannels(ctx, "WHERE c.paused = 0 AND c.next_poll_at <= ? ORDER BY c.next_poll_at, c.id LIMIT ?", now.Unix(), limit)
}

func (s *Store) AvatarURL(ctx context.Context, id string) (string, error) {
	var u string
	err := s.db.QueryRowContext(ctx, "SELECT avatar_url FROM channels WHERE id = ?", id).Scan(&u)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNotFound
	}
	return u, err
}

func (s *Store) ChannelExists(ctx context.Context, id string) (bool, error) {
	_, err := s.AvatarURL(ctx, id)
	if errors.Is(err, ErrNotFound) {
		return false, nil
	}
	return err == nil, err
}

func (s *Store) SetAvatarURL(ctx context.Context, id, avatarURL string) error {
	_, err := s.db.ExecContext(ctx, "UPDATE channels SET avatar_url = ? WHERE id = ?", avatarURL, id)
	return err
}

// SaveChannelSettings writes only the user-editable settings (mode, include_shorts, paused); the
// poller-owned status, error and schedule columns are never touched.
func (s *Store) SaveChannelSettings(ctx context.Context, c Channel) error {
	res, err := s.db.ExecContext(ctx, "UPDATE channels SET mode=?, include_shorts=?, paused=? WHERE id=?",
		string(c.Mode), boolInt(c.IncludeShorts), boolInt(c.Paused), c.ID)
	return affected(res, err, ErrNotFound)
}

// ChannelSettingsUpdate is a partial settings change; nil fields stay as stored.
type ChannelSettingsUpdate struct {
	Mode          *Mode
	IncludeShorts *bool
	Paused        *bool
}

// UpdateChannelSettings applies u in one statement. Turning include_shorts on re-seeds the channel
// (status pending, due now) and unpausing makes it due now; both are decided against the stored row, so a
// concurrent poller result in status/next_poll_at is never overwritten by a stale snapshot.
func (s *Store) UpdateChannelSettings(ctx context.Context, id string, u ChannelSettingsUpdate, now time.Time) error {
	var mode, shorts, paused any
	if u.Mode != nil {
		mode = string(*u.Mode)
	}
	if u.IncludeShorts != nil {
		shorts = boolInt(*u.IncludeShorts)
	}
	if u.Paused != nil {
		paused = boolInt(*u.Paused)
	}
	res, err := s.db.ExecContext(ctx, `UPDATE channels SET
 status = CASE WHEN ?2 = 1 AND include_shorts = 0 THEN 'pending' ELSE status END,
 next_poll_at = CASE WHEN (?2 = 1 AND include_shorts = 0) OR (?3 = 0 AND paused = 1) THEN ?4 ELSE next_poll_at END,
 mode = COALESCE(?1, mode), include_shorts = COALESCE(?2, include_shorts), paused = COALESCE(?3, paused)
 WHERE id = ?5`, mode, shorts, paused, unixOf(now), id)
	return affected(res, err, ErrNotFound)
}

func (s *Store) CountChannels(ctx context.Context) (int, error) {
	var n int
	err := s.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM channels").Scan(&n)
	return n, err
}

func (s *Store) SaveChannelPoll(ctx context.Context, c Channel) error {
	_, err := s.db.ExecContext(ctx, "UPDATE channels SET status=?, last_error=?, failures=?, last_polled_at=?, next_poll_at=? WHERE id=?",
		string(c.Status), c.LastError, c.Failures, unixOf(c.LastPolledAt), unixOf(c.NextPollAt), c.ID)
	return err
}

func (s *Store) MakeAllDue(ctx context.Context, now time.Time) (int, error) {
	res, err := s.db.ExecContext(ctx, "UPDATE channels SET next_poll_at = ? WHERE paused = 0", now.Unix())
	if err != nil {
		return 0, err
	}
	n, err := res.RowsAffected()
	return int(n), err
}

func (s *Store) DeleteChannel(ctx context.Context, id string) ([]string, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	rows, err := tx.QueryContext(ctx, "SELECT id FROM videos WHERE channel_id = ?", id)
	if err != nil {
		return nil, err
	}
	ids, err := collectStrings(rows)
	if err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM jobs WHERE video_id IN (SELECT id FROM videos WHERE channel_id = ?)", id); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM videos WHERE channel_id = ?", id); err != nil {
		return nil, err
	}
	res, err := tx.ExecContext(ctx, "DELETE FROM channels WHERE id = ?", id)
	if err := affected(res, err, ErrNotFound); err != nil {
		return nil, err
	}
	return ids, tx.Commit()
}

func scanVideo(r rowScanner) (Video, error) {
	var v Video
	var published, detected int64
	var short, seen, seeded int
	var summary string
	var state, reason, source, delivery, deliveryErr sql.NullString
	var attempts, tries, manual, nextRun, created, updated sql.NullInt64
	if err := r.Scan(&v.ID, &v.ChannelID, &v.ChannelTitle, &v.Title, &v.Description, &published, &detected, &short, &seen, &seeded, &summary,
		&state, &reason, &attempts, &tries, &manual, &source, &nextRun, &delivery, &deliveryErr, &created, &updated); err != nil {
		return Video{}, err
	}
	v.PublishedAt, v.DetectedAt, v.IsShort, v.Seen, v.Seeded = timeOf(published), timeOf(detected), short != 0, seen != 0, seeded != 0
	if summary != "" {
		var sum Summary
		if json.Unmarshal([]byte(summary), &sum) == nil {
			v.Summary = &sum
		}
	}
	if state.Valid {
		v.Job = &Job{VideoID: v.ID, State: JobState(state.String), Reason: reason.String, Attempts: int(attempts.Int64), CaptionTries: int(tries.Int64),
			Manual: manual.Int64 != 0, Source: source.String, NextRunAt: timeOf(nextRun.Int64), Delivery: DeliveryState(delivery.String),
			DeliveryError: deliveryErr.String, CreatedAt: timeOf(created.Int64), UpdatedAt: timeOf(updated.Int64)}
	}
	return v, nil
}

func (s *Store) InsertVideo(ctx context.Context, v Video) (bool, error) {
	res, err := s.db.ExecContext(ctx, `INSERT INTO videos(id,channel_id,title,description,published_at,detected_at,is_short,seen,seeded) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
		v.ID, v.ChannelID, v.Title, v.Description, unixOf(v.PublishedAt), unixOf(v.DetectedAt), boolInt(v.IsShort), boolInt(v.Seen), boolInt(v.Seeded))
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// InsertVideoWithJob stores a new video and its job (nil for none) in one transaction.
// It reports false, and stores nothing, when the video already exists.
func (s *Store) InsertVideoWithJob(ctx context.Context, v Video, j *Job) (bool, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	res, err := tx.ExecContext(ctx, `INSERT INTO videos(id,channel_id,title,description,published_at,detected_at,is_short,seen,seeded) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
		v.ID, v.ChannelID, v.Title, v.Description, unixOf(v.PublishedAt), unixOf(v.DetectedAt), boolInt(v.IsShort), boolInt(v.Seen), boolInt(v.Seeded))
	if err != nil {
		return false, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return false, nil
	}
	if j != nil {
		if _, err := tx.ExecContext(ctx, jobInsert+" ON CONFLICT(video_id) DO NOTHING", s.jobArgs(*j)...); err != nil {
			return false, err
		}
	}
	if err := tx.Commit(); err != nil {
		return false, err
	}
	return true, nil
}

func (s *Store) Video(ctx context.Context, id string) (Video, error) {
	v, err := scanVideo(s.db.QueryRowContext(ctx, videoSelect+"WHERE v.id = ?", id))
	if errors.Is(err, sql.ErrNoRows) {
		return Video{}, ErrNotListed
	}
	return v, err
}

func (s *Store) VideoWithChannel(ctx context.Context, id string) (Video, Channel, error) {
	v, err := s.Video(ctx, id)
	if err != nil {
		return Video{}, Channel{}, err
	}
	c, err := s.Channel(ctx, v.ChannelID)
	return v, c, err
}

func encodeCursor(published int64, id string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(strconv.FormatInt(published, 10) + ":" + id))
}

func decodeCursor(c string) (int64, string, error) {
	raw, err := base64.RawURLEncoding.DecodeString(c)
	if err != nil {
		return 0, "", ErrInvalidInput
	}
	pubText, id, ok := strings.Cut(string(raw), ":")
	pub, perr := strconv.ParseInt(pubText, 10, 64)
	if !ok || perr != nil || !ValidVideoID(id) {
		return 0, "", ErrInvalidInput
	}
	return pub, id, nil
}

func (s *Store) Videos(ctx context.Context, q VideoQuery) (VideoPage, error) {
	if q.Limit <= 0 {
		q.Limit = 50
	}
	where, args := []string{"1=1"}, []any{}
	if q.Filter == "new" {
		where = append(where, "v.seen = 0")
	}
	if q.ChannelID != "" {
		where, args = append(where, "v.channel_id = ?"), append(args, q.ChannelID)
	}
	if q.Before != "" {
		pub, id, err := decodeCursor(q.Before)
		if err != nil {
			return VideoPage{}, err
		}
		where, args = append(where, "(v.published_at < ? OR (v.published_at = ? AND v.id < ?))"), append(args, pub, pub, id)
	}
	rows, err := s.db.QueryContext(ctx, videoSelect+"WHERE "+strings.Join(where, " AND ")+" ORDER BY v.published_at DESC, v.id DESC LIMIT ?", append(args, q.Limit+1)...)
	if err != nil {
		return VideoPage{}, err
	}
	defer rows.Close()
	page := VideoPage{Videos: []Video{}}
	for rows.Next() {
		v, err := scanVideo(rows)
		if err != nil {
			return VideoPage{}, err
		}
		page.Videos = append(page.Videos, v)
	}
	if err := rows.Err(); err != nil {
		return VideoPage{}, err
	}
	if len(page.Videos) > q.Limit {
		page.Videos = page.Videos[:q.Limit]
		last := page.Videos[q.Limit-1]
		page.Next = encodeCursor(unixOf(last.PublishedAt), last.ID)
	}
	return page, nil
}

func (s *Store) KnownVideoIDs(ctx context.Context, channelID string) (map[string]bool, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT id FROM videos WHERE channel_id = ?", channelID)
	if err != nil {
		return nil, err
	}
	ids, err := collectStrings(rows)
	if err != nil {
		return nil, err
	}
	known := make(map[string]bool, len(ids))
	for _, id := range ids {
		known[id] = true
	}
	return known, nil
}

func (s *Store) MarkSeen(ctx context.Context, id string) error {
	res, err := s.db.ExecContext(ctx, "UPDATE videos SET seen = 1 WHERE id = ?", id)
	return affected(res, err, ErrNotListed)
}

func (s *Store) MarkAllSeen(ctx context.Context, channelID string) (int, error) {
	query, args := "UPDATE videos SET seen = 1 WHERE seen = 0", []any{}
	if channelID != "" {
		query, args = query+" AND channel_id = ?", append(args, channelID)
	}
	res, err := s.db.ExecContext(ctx, query, args...)
	if err != nil {
		return 0, err
	}
	n, err := res.RowsAffected()
	return int(n), err
}

func (s *Store) Counts(ctx context.Context) (Counts, error) {
	var c Counts
	err := s.db.QueryRowContext(ctx, "SELECT COALESCE(SUM(CASE WHEN seen = 0 THEN 1 ELSE 0 END), 0), COUNT(*) FROM videos").Scan(&c.New, &c.All)
	return c, err
}

func (s *Store) SetSummary(ctx context.Context, videoID string, sum Summary) error {
	b, err := json.Marshal(sum)
	if err != nil {
		return err
	}
	res, err := s.db.ExecContext(ctx, "UPDATE videos SET summary_json = ? WHERE id = ?", string(b), videoID)
	return affected(res, err, ErrNotListed)
}

func (s *Store) PruneVideos(ctx context.Context, channelID string, keep int, cutoff time.Time) ([]string, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	// Videos with queued/running work or an undelivered notification are never pruned.
	rows, err := tx.QueryContext(ctx, `SELECT id FROM videos WHERE channel_id = ? AND (published_at < ? OR id NOT IN
 (SELECT id FROM videos WHERE channel_id = ? ORDER BY published_at DESC, id DESC LIMIT ?))
 AND id NOT IN (SELECT video_id FROM jobs WHERE state IN ('queued','transcript','summarizing') OR delivery = 'pending')`, channelID, unixOf(cutoff), channelID, keep)
	if err != nil {
		return nil, err
	}
	ids, err := collectStrings(rows)
	if err != nil {
		return nil, err
	}
	for _, id := range ids {
		if _, err := tx.ExecContext(ctx, "DELETE FROM jobs WHERE video_id = ?", id); err != nil {
			return nil, err
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM videos WHERE id = ?", id); err != nil {
			return nil, err
		}
	}
	return ids, tx.Commit()
}

func scanJob(r rowScanner) (Job, error) {
	var j Job
	var state, delivery string
	var manual int
	var next, created, updated int64
	if err := r.Scan(&j.VideoID, &state, &j.Reason, &j.Attempts, &j.CaptionTries, &manual, &j.Source, &next, &delivery, &j.DeliveryError, &created, &updated); err != nil {
		return Job{}, err
	}
	j.State, j.Delivery, j.Manual = JobState(state), DeliveryState(delivery), manual != 0
	j.NextRunAt, j.CreatedAt, j.UpdatedAt = timeOf(next), timeOf(created), timeOf(updated)
	return j, nil
}

func (s *Store) jobArgs(j Job) []any {
	now := s.now()
	if j.CreatedAt.IsZero() {
		j.CreatedAt = now
	}
	if j.UpdatedAt.IsZero() {
		j.UpdatedAt = now
	}
	return []any{j.VideoID, string(j.State), j.Reason, j.Attempts, j.CaptionTries, boolInt(j.Manual), j.Source, unixOf(j.NextRunAt), string(j.Delivery), j.DeliveryError, unixOf(j.CreatedAt), unixOf(j.UpdatedAt)}
}

func (s *Store) InsertJob(ctx context.Context, j Job) (bool, error) {
	res, err := s.db.ExecContext(ctx, jobInsert+" ON CONFLICT(video_id) DO NOTHING", s.jobArgs(j)...)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

func (s *Store) PutJob(ctx context.Context, j Job) error {
	_, err := s.db.ExecContext(ctx, jobInsert+` ON CONFLICT(video_id) DO UPDATE SET state=excluded.state, reason=excluded.reason, attempts=excluded.attempts,
 caption_tries=excluded.caption_tries, manual=excluded.manual, source=excluded.source, next_run_at=excluded.next_run_at, delivery=excluded.delivery,
 delivery_error=excluded.delivery_error, updated_at=excluded.updated_at`, s.jobArgs(j)...)
	return err
}

func (s *Store) Job(ctx context.Context, videoID string) (Job, error) {
	j, err := scanJob(s.db.QueryRowContext(ctx, "SELECT "+jobCols+" FROM jobs WHERE video_id = ?", videoID))
	if errors.Is(err, sql.ErrNoRows) {
		return Job{}, ErrNotFound
	}
	return j, err
}

func (s *Store) UpdateJob(ctx context.Context, j Job) error {
	a := s.jobArgs(j)
	res, err := s.db.ExecContext(ctx, `UPDATE jobs SET state=?, reason=?, attempts=?, caption_tries=?, manual=?, source=?, next_run_at=?, delivery=?, delivery_error=?, updated_at=? WHERE video_id=?`,
		a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8], a[9], a[11], a[0])
	return affected(res, err, ErrNotFound)
}

func (s *Store) queryJobs(ctx context.Context, tail string, args ...any) ([]Job, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT "+jobCols+" FROM jobs "+tail, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Job{}
	for rows.Next() {
		j, err := scanJob(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, j)
	}
	return out, rows.Err()
}

func (s *Store) DueJobs(ctx context.Context, now time.Time, limit int) ([]Job, error) {
	return s.queryJobs(ctx, "WHERE state = 'queued' AND next_run_at <= ? ORDER BY manual DESC, next_run_at, video_id LIMIT ?", now.Unix(), limit)
}

// RequeueStale puts transcript and summarizing rows last touched before olderThan back to queued,
// due at now: a failed save must not leave a row nobody picks up.
func (s *Store) RequeueStale(ctx context.Context, olderThan, now time.Time) (int, error) {
	res, err := s.db.ExecContext(ctx, `UPDATE jobs SET state='queued', next_run_at=?, updated_at=? WHERE state IN ('transcript','summarizing') AND updated_at < ?`, now.Unix(), now.Unix(), olderThan.Unix())
	if err != nil {
		return 0, err
	}
	n, _ := res.RowsAffected()
	return int(n), nil
}

func (s *Store) PendingDeliveries(ctx context.Context, limit int) ([]Job, error) {
	return s.queryJobs(ctx, "WHERE delivery = 'pending' ORDER BY updated_at, video_id LIMIT ?", limit)
}

func (s *Store) LoadSettings(ctx context.Context) (Settings, bool, error) {
	var raw string
	err := s.db.QueryRowContext(ctx, "SELECT value FROM settings WHERE key = 'settings'").Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return Settings{}, false, nil
	}
	if err != nil {
		return Settings{}, false, err
	}
	var st Settings
	if json.Unmarshal([]byte(raw), &st) != nil {
		return Settings{}, false, nil
	}
	return st, true, nil
}

func (s *Store) SaveSettings(ctx context.Context, st Settings) error {
	b, err := json.Marshal(st)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, "INSERT INTO settings(key,value) VALUES('settings',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", string(b))
	return err
}

// EffectiveSettings returns the stored settings clamped, or the defaults for defaultLang.
func (s *Store) EffectiveSettings(ctx context.Context, defaultLang string) (Settings, error) {
	st, ok, err := s.LoadSettings(ctx)
	def := defaultSettings(defaultLang)
	if err != nil || !ok {
		return def, err
	}
	return clampSettings(st, def), nil
}

func (s *Store) meta(ctx context.Context, q interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}, key string) (string, error) {
	var v string
	err := q.QueryRowContext(ctx, "SELECT value FROM meta WHERE key = ?", key).Scan(&v)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return v, err
}

func (s *Store) Pause(ctx context.Context) (*Pause, error) {
	until, err := s.meta(ctx, s.db, "pause_until")
	if err != nil || until == "" {
		return nil, err
	}
	n, perr := strconv.ParseInt(until, 10, 64)
	if perr != nil || n == 0 {
		return nil, nil
	}
	reason, err := s.meta(ctx, s.db, "pause_reason")
	if err != nil {
		return nil, err
	}
	return &Pause{Until: timeOf(n), Reason: reason}, nil
}

func (s *Store) SetPause(ctx context.Context, p Pause) error {
	_, err := s.db.ExecContext(ctx, metaUpsert, "pause_until", strconv.FormatInt(unixOf(p.Until), 10), "pause_reason", p.Reason)
	return err
}

func (s *Store) ClearPause(ctx context.Context) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM meta WHERE key IN ('pause_until','pause_reason')")
	return err
}

func (s *Store) SummariesToday(ctx context.Context, now time.Time) (int, error) {
	day, err := s.meta(ctx, s.db, "summaries_day")
	if err != nil || day != now.Format("2006-01-02") {
		return 0, err
	}
	count, err := s.meta(ctx, s.db, "summaries_count")
	n, _ := strconv.Atoi(count)
	return n, err
}

func (s *Store) IncrementSummariesToday(ctx context.Context, now time.Time) (int, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	today := now.Format("2006-01-02")
	day, err := s.meta(ctx, tx, "summaries_day")
	if err != nil {
		return 0, err
	}
	count, err := s.meta(ctx, tx, "summaries_count")
	if err != nil {
		return 0, err
	}
	n := 0
	if day == today {
		n, _ = strconv.Atoi(count)
	}
	n++
	if _, err := tx.ExecContext(ctx, metaUpsert, "summaries_day", today, "summaries_count", strconv.Itoa(n)); err != nil {
		return 0, err
	}
	return n, tx.Commit()
}

// ManualSummariesToday returns how many manual summary requests were queued on now's local day.
func (s *Store) ManualSummariesToday(ctx context.Context, now time.Time) (int, error) {
	day, err := s.meta(ctx, s.db, "manual_summaries_day")
	if err != nil || day != now.Format("2006-01-02") {
		return 0, err
	}
	count, err := s.meta(ctx, s.db, "manual_summaries_count")
	n, _ := strconv.Atoi(count)
	return n, err
}

// IncrementManualSummariesToday counts one queued manual summary request and returns the new total.
func (s *Store) IncrementManualSummariesToday(ctx context.Context, now time.Time) (int, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	today := now.Format("2006-01-02")
	day, err := s.meta(ctx, tx, "manual_summaries_day")
	if err != nil {
		return 0, err
	}
	count, err := s.meta(ctx, tx, "manual_summaries_count")
	if err != nil {
		return 0, err
	}
	n := 0
	if day == today {
		n, _ = strconv.Atoi(count)
	}
	n++
	if _, err := tx.ExecContext(ctx, metaUpsert, "manual_summaries_day", today, "manual_summaries_count", strconv.Itoa(n)); err != nil {
		return 0, err
	}
	return n, tx.Commit()
}
