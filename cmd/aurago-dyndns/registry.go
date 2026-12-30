package main

import (
	"context"
	"crypto/hmac"
	"database/sql"
	"errors"
	"fmt"
	"net/netip"
	"strings"
	"time"

	"aurago/internal/dbutil"
	"aurago/internal/dyndns"
	_ "modernc.org/sqlite"
)

type registry struct {
	db      *sql.DB
	auth    auth
	notify  chan struct{}
	publish func(context.Context, string, string, string) error
}

func openRegistry(path string, secret []byte) (*registry, error) {
	if len(secret) != 32 {
		return nil, errors.New("expected a 32-byte owner secret")
	}
	db, err := dbutil.Open(path, dbutil.WithMaxOpenConns(1), dbutil.WithSynchronous("FULL"))
	if err != nil {
		return nil, fmt.Errorf("open registry: %w", err)
	}
	// Ownership, key rotation, the quota and publication intent survive together.
	_, err = db.Exec(`CREATE TABLE IF NOT EXISTS hosts (
 name TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL,
 mode TEXT NOT NULL DEFAULT '', family TEXT NOT NULL DEFAULT '',
 proof TEXT NOT NULL DEFAULT '', keyid TEXT NOT NULL DEFAULT '',
 v4 TEXT NOT NULL DEFAULT '', v6 TEXT NOT NULL DEFAULT '',
 revision INTEGER NOT NULL DEFAULT 0, pending INTEGER NOT NULL DEFAULT 0
 );
 CREATE INDEX IF NOT EXISTS owners ON hosts(owner);
 CREATE INDEX IF NOT EXISTS outbox ON hosts(pending) WHERE pending>0;
 CREATE INDEX IF NOT EXISTS deadlines ON hosts(expires);
 CREATE TABLE IF NOT EXISTS identity (id INTEGER PRIMARY KEY CHECK(id=1), stamp TEXT NOT NULL);`)
	if err != nil {
		db.Close()
		return nil, fmt.Errorf("initialize registry: %w", err)
	}
	s := &registry{db: db, auth: auth{secret: secret}, notify: make(chan struct{}, 1)}
	// A mismatched backup must fail closed instead of orphaning every owner.
	stamp := s.auth.digest("database", dyndns.Zone)
	if _, err = db.Exec("INSERT OR IGNORE INTO identity VALUES(1,?)", stamp); err != nil {
		db.Close()
		return nil, fmt.Errorf("initialize registry identity: %w", err)
	}
	var saved string
	if err = db.QueryRow("SELECT stamp FROM identity WHERE id=1").Scan(&saved); err != nil || saved != stamp {
		db.Close()
		return nil, errors.New("owner credential does not match registry")
	}
	return s, nil
}

func expiry(t time.Time) int64 {
	t = t.UTC()
	first := time.Date(t.Year(), t.Month()+4, 1, t.Hour(), t.Minute(), t.Second(), 0, time.UTC)
	last := first.AddDate(0, 1, -1).Day()
	return first.AddDate(0, 0, min(last, t.Day())-1).Unix()
}

func (s *registry) wake() {
	select {
	case s.notify <- struct{}{}:
	default:
	}
}

func (s *registry) list(ctx context.Context, owner string, now time.Time, reply *dyndns.Reply) error {
	rows, err := s.db.QueryContext(ctx, `SELECT name,mode,family,keyid,v4,v6,expires,pending>0 FROM hosts WHERE owner=? AND expires>? ORDER BY name`, owner, now.Unix())
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var rec dyndns.Record
		if err := rows.Scan(&rec.Name, &rec.Mode, &rec.Family, &rec.KeyID, &rec.IPv4, &rec.IPv6, &rec.Expires, &rec.Pending); err != nil {
			return err
		}
		reply.Names = append(reply.Names, rec)
	}
	return rows.Err()
}

func (s *registry) manage(ctx context.Context, now time.Time, owner string, in dyndns.Request, out *dyndns.Reply) error {
	if owner == "" {
		out.Error = "expired"
		return nil
	}
	if in.Action == "list" {
		return s.list(ctx, owner, now, out)
	}
	name := strings.ToLower(strings.TrimSpace(in.Name))
	if !dyndns.ValidName(name) {
		out.Error = "invalid_name"
		return nil
	}
	var result sql.Result
	var err error
	switch in.Action {
	case "reserve":
		// One statement prevents two concurrent reservations taking the last slot.
		result, err = s.db.ExecContext(ctx, `INSERT INTO hosts(name,owner,expires)
   SELECT ?,?,? WHERE (SELECT COUNT(*) FROM hosts WHERE owner=? AND expires>?)<?
   ON CONFLICT(name) DO NOTHING`, name, owner, expiry(now), owner, now.Unix(), dyndns.Limit)
	case "configure", "stop":
		var key, proof, id, mode, family string
		if in.Action == "configure" {
			mode, family = in.Mode, in.Family
			if mode != "auto" && mode != "router" || !dyndns.ValidFamily(family) {
				out.Error = "invalid_request"
				return nil
			}
			key = token()
			proof = s.auth.digest("key:"+name, key)
			id = s.auth.digest("id", key)[:16]
		}
		// Also withdraw the previous publisher's addresses when switching devices.
		result, err = s.db.ExecContext(ctx, `UPDATE hosts SET proof=?,keyid=?,mode=?,family=?,v4='',v6='',revision=revision+1,pending=?
     WHERE owner=? AND name=? AND expires>?`, proof, id, mode, family, now.Unix(), owner, name, now.Unix())
		out.Key = key
	case "delete":
		if in.Confirm != name {
			out.Error = "confirm"
			return nil
		}
		result, err = s.db.ExecContext(ctx, `UPDATE hosts SET owner='',proof='',keyid='',v4='',v6='',revision=revision+1,pending=?
    WHERE owner=? AND name=? AND expires>?`, now.Unix(), owner, name, now.Unix())
	default:
		out.Error = "invalid_request"
		return nil
	}
	if err != nil {
		return err
	}
	changed, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if changed == 0 {
		out.Key = ""
		out.Error = "not_found"
		if in.Action == "reserve" {
			var count int
			if err := s.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM hosts WHERE owner=? AND expires>?", owner, now.Unix()).Scan(&count); err != nil {
				return err
			}
			out.Error = "taken"
			if count >= dyndns.Limit {
				out.Error = "limit"
			}
		}
		return nil
	}
	if in.Action != "reserve" {
		s.wake()
	}
	return s.list(ctx, owner, now, out)
}

// The address comes only from the TLS peer attested by our front end.
func (s *registry) update(ctx context.Context, now time.Time, name, key string, ip netip.Addr) string {
	var proof, family, v4, v6 string
	var until int64
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return "911"
	}
	defer tx.Rollback()
	err = tx.QueryRowContext(ctx, `SELECT proof,family,v4,v6,expires FROM hosts WHERE name=? AND owner<>'' AND expires>?`, name, now.Unix()).Scan(&proof, &family, &v4, &v6, &until)
	if errors.Is(err, sql.ErrNoRows) {
		return "badauth"
	}
	if err != nil {
		return "911"
	}
	if proof == "" || !hmac.Equal([]byte(proof), []byte(s.auth.digest("key:"+name, key))) {
		return "badauth"
	}
	if family == "ipv4" && !ip.Is4() || family == "ipv6" && !ip.Is6() {
		return "badip"
	}
	address := ip.String()
	same := ip.Is4() && address == v4 || ip.Is6() && address == v6
	if same && expiry(now)-until < 3600 {
		return "nochg " + address
	}
	// Re-check the key at commit. A simultaneous update to the other family
	// must survive and revocation must win even after a successful read.
	result, err := tx.ExecContext(ctx, `UPDATE hosts SET expires=max(expires,?),
   v4=CASE WHEN ? THEN ? ELSE v4 END,v6=CASE WHEN ? THEN ? ELSE v6 END,
   revision=revision+1,pending=CASE WHEN ? THEN pending ELSE ? END
   WHERE name=? AND proof=? AND expires>?`, expiry(now), ip.Is4(), address, ip.Is6(), address, same, now.Unix(), name, proof, now.Unix())
	if err != nil {
		return "911"
	}
	n, err := result.RowsAffected()
	if err != nil {
		return "911"
	}
	if n != 1 {
		return "badauth"
	}
	if err := tx.Commit(); err != nil {
		return "911"
	}
	if same {
		return "nochg " + address
	}
	s.wake()
	return "good " + address
}
