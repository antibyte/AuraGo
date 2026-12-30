package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"net/netip"
	"os/exec"
	"strings"
	"time"

	"aurago/internal/dyndns"
)

// Only our fixed loopback primary can receive updates. The key is passed by
// file name. No HTTP parameter is interpreted as a command or DNS type.
func dnsPublisher(keyfile string) func(context.Context, string, string, string) error {
	return func(ctx context.Context, name, v4, v6 string) error {
		if !dyndns.ValidName(name) {
			return errors.New("invalid DNS label")
		}
		fqdn := name + "." + dyndns.Zone + "."
		var changes strings.Builder
		fmt.Fprintf(&changes, "server 127.0.0.1\nzone %s.\n", dyndns.Zone)
		for kind, raw := range map[string]string{"A": v4, "AAAA": v6} {
			fmt.Fprintf(&changes, "update delete %s %s\n", fqdn, kind)
			if raw != "" {
				ip, err := netip.ParseAddr(raw)
				if err != nil || !publicIP(ip) || ip.Is4() != (kind == "A") {
					return errors.New("invalid DNS address")
				}
				fmt.Fprintf(&changes, "update add %s 60 %s %s\n", fqdn, kind, ip)
			}
		}
		changes.WriteString("send\n")
		ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
		defer cancel()
		cmd := exec.CommandContext(ctx, "/usr/bin/nsupdate", "-v", "-k", keyfile)
		cmd.Stdin = strings.NewReader(changes.String())
		return cmd.Run()
	}
}

func (s *registry) sweep(ctx context.Context, now time.Time) error {
	_, err := s.db.ExecContext(ctx, `UPDATE hosts SET owner='',proof='',keyid='',v4='',v6='',revision=revision+1,pending=?
  WHERE owner<>'' AND expires<=?`, now.Unix(), now.Unix())
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `DELETE FROM hosts WHERE owner='' AND pending=0 AND expires<=?`, now.Unix())
	return err
}

// Only this worker publishes. Never hold a database lock while waiting for DNS.
// The revision fence preserves a later change made during the DNS round trip.
func (s *registry) flush(ctx context.Context, now time.Time) error {
	for range 64 {
		var name, v4, v6 string
		var revision int64
		err := s.db.QueryRowContext(ctx, `SELECT name,v4,v6,revision FROM hosts WHERE pending>0 AND pending<=? ORDER BY pending LIMIT 1`, now.Unix()).Scan(&name, &v4, &v6, &revision)
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if err = s.publish(ctx, name, v4, v6); err != nil {
			if _, dbErr := s.db.ExecContext(ctx, `UPDATE hosts SET pending=? WHERE name=? AND revision=?`, now.Unix()+20, name, revision); dbErr != nil {
				return dbErr
			}
			return err
		}
		// Hold a withdrawn name for at least one full TTL after acknowledgement.
		_, err = s.db.ExecContext(ctx, `UPDATE hosts SET pending=0,expires=CASE WHEN owner='' THEN ? ELSE expires END WHERE name=? AND revision=?`, time.Now().Unix()+60, name, revision)
		if err != nil {
			return err
		}
	}
	s.wake()
	return nil
}

func (s *registry) run(ctx context.Context) {
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	for {
		now := time.Now()
		if err := s.sweep(ctx, now); err != nil && ctx.Err() == nil {
			slog.Error("DynDNS registry cleanup failed")
		}
		if err := s.flush(ctx, now); err != nil && ctx.Err() == nil {
			slog.Error("DynDNS publication pending, will retry")
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		case <-s.notify:
		}
	}
}
