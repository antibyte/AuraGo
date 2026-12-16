package service

import (
	"encoding/json"
	"testing"

	"aurago/internal/wasbas/examples"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

func BenchmarkWasBasService(b *testing.B) {
	d, ok := examples.Get("pulse", "en")
	if !ok {
		b.Fatal("missing PULSE")
	}
	p := project.FromFiles(d.Files)
	ctx := b.Context()
	b.Run("Check", func(b *testing.B) {
		for b.Loop() {
			if res := Check(ctx, p); res.Index == nil {
				b.Fatal(res.Diagnostics)
			}
		}
	})
	for _, profile := range []ir.Profile{ir.ProfileIDERun, ir.ProfileRelease} {
		build := func() BuildResponse { return BuildTarget(ctx, p, profile, profile == ir.ProfileRelease) }
		ref := build()
		if !ref.OK {
			b.Fatal(ref.Diagnostics)
		}
		b.Run(profile.String()+"/Build", func(b *testing.B) {
			for b.Loop() {
				if res := build(); !res.OK || res.WasmB64 != ref.WasmB64 {
					b.Fatal("inconsistent build", res.Diagnostics)
				}
			}
		})
		b.Run(profile.String()+"/JSON", func(b *testing.B) {
			for b.Loop() {
				if _, err := json.Marshal(ref); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}
