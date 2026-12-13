package desktop

import (
	"errors"
	"testing"

	"aurago/internal/beyond/oracle"
)

func TestOracleVillageRevisionAndRestart(t *testing.T) {
	ctx := t.Context()
	s := testService(t)
	v, err := s.OracleVillage(ctx)
	if err != nil || v.Revision != 0 {
		t.Fatal(v, err)
	}
	v.Day = 1
	v.Owners[5] = 2
	v.Damage[3] = 1
	v.Chronicle = []oracle.Entry{{Day: 1, Story: 1, Animal: 1, Won: true, Used: 3, Damage: 1}}
	saved, err := s.SaveOracleVillage(ctx, v)
	if err != nil || saved.Revision != 1 {
		t.Fatal(saved, err)
	}
	if _, err := s.SaveOracleVillage(ctx, v); !errors.Is(err, ErrVillageConflict) {
		t.Fatal("overwrote the first save", err)
	}
	s.SetReadOnly(true)
	if _, err := s.SaveOracleVillage(ctx, saved); err == nil {
		t.Fatal("read-only update")
	}
	s.SetReadOnly(false)
	cfg := s.Config()
	// This fixture has no optional container backend. Ensure the actual
	// database connection closed before reading the save in a new service.
	db := s.getDB()
	_ = s.Close()
	if db.PingContext(ctx) == nil {
		t.Fatal("original desktop database still open")
	}
	next, err := NewService(cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer next.Close()
	next.SetIntegritySecretStore(newTestIntegritySecretStore())
	if err := next.Init(ctx); err != nil {
		t.Fatal(err)
	}
	got, err := next.OracleVillage(ctx)
	if err != nil || got.Revision != 1 || got.Damage[3] != 1 || got.Owners[5] != 2 || len(got.Chronicle) != 1 || got.Chronicle[0] != v.Chronicle[0] {
		t.Fatalf("lost state %+v: %v", got, err)
	}
	if _, err := next.SaveOracleVillage(ctx, got); err != nil {
		t.Fatal(err)
	}
	if _, err := next.SaveOracleVillage(ctx, got); !errors.Is(err, ErrVillageConflict) {
		t.Fatal("overwrote a later save", err)
	}
}
