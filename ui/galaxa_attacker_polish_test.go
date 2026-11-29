package ui

import (
	"strings"
	"testing"
)

// Galaxa Deluxe attacker polish round (muzzle charge bloom, shy peek, return
// volley, berserk flare + the quirk contract fixes). Same marker style as
// galaxa_enemy_fx_test.go / galaxa_combat_juice_test.go: these assertions pin
// the wiring that is easy to sever during a later refactor. The behaviour
// itself (the volley answers once, the fake-out tell runs longer) is pinned by
// scripts/test-galaxa-attacker-polish.mjs.

func TestGalaxaAttackerPolishConstants(t *testing.T) {
	t.Parallel()
	consts := readEmbeddedText(t, "js/desktop/apps/galaxa-constants.js")
	for _, marker := range []string{
		"GC.MUZZLE_CHARGE",
		"GC.FAKEOUT",
		"GC.SHY",
		"GC.BERSERK",
		"GC.ENEMY_CHARGE_TINT",
	} {
		if !strings.Contains(consts, marker) {
			t.Fatalf("galaxa-constants missing %q", marker)
		}
	}
	for _, cap := range []string{"charge: 3", "charge: 5", "charge: 8"} {
		if !strings.Contains(consts, cap) {
			t.Fatalf("FX_CAPS must include the muzzle charge cap %q", cap)
		}
	}
}

func TestGalaxaAttackerPolishFxMarkers(t *testing.T) {
	t.Parallel()
	fx := readEmbeddedText(t, "js/desktop/apps/galaxa-enemy-fx.js")
	for _, marker := range []string{
		"function fxShyPeek(x, y)",
		"function fxVolleyReturn(x, y)",
		"function fxBerserkFlare(x, y)",
		"function chargeTint(e)",
		"function drawMuzzleCharge(c, e, time)",
		"ctx.fxShyPeek = fxShyPeek;",
		"ctx.fxVolleyReturn = fxVolleyReturn;",
		"ctx.fxBerserkFlare = fxBerserkFlare;",
		"ctx.drawMuzzleCharge = drawMuzzleCharge;",
		"kind: 'shyPeek'",
		"kind: 'volleyFlare'",
		"kind: 'berserk'",
		"if (!e || !e.shotPending) return;",
		"const chargeCap = caps().charge || 4;",
	} {
		if !strings.Contains(fx, marker) {
			t.Fatalf("galaxa-enemy-fx missing %q", marker)
		}
	}
	// The charge bloom must honour reduced motion and the particle setting.
	if !strings.Contains(fx, "prefers-reduced-motion") {
		t.Fatal("the muzzle charge bloom must respect prefers-reduced-motion")
	}
	if !strings.Contains(fx, "function reducedMotion()") {
		t.Fatal("galaxa-enemy-fx must keep the shared reduced-motion helper")
	}
}

func TestGalaxaAttackerPolishBehaviorMarkers(t *testing.T) {
	t.Parallel()
	behaviors := readEmbeddedText(t, "js/desktop/apps/galaxa-entities-behaviors.js")
	for _, marker := range []string{
		"e.shotWarnTotal = e.shotWarning;",
		"GC.FAKEOUT && GC.FAKEOUT.warningMult",
		"GC.FAKEOUT && GC.FAKEOUT.jitterPx",
		"e.volleySpent = true;",
		"(e.quirk === 'volley' && !e.volleySpent)",
		"e.shyNoticeT = shyCfg.noticeMs || 420;",
		"ctx.fxShyPeek(e.x, e.y)",
		"ctx.fxVolleyReturn(e.x, e.y)",
		"ctx.SFX.muzzleCharge(e.x)",
		"fe.filter(e => e.quirk !== 'shy')",
		"const attackable = fe.filter(e => e.quirk !== 'shy');",
		"if (e.quirk === 'shy') continue;",
	} {
		if !strings.Contains(behaviors, marker) {
			t.Fatalf("galaxa-entities-behaviors missing %q", marker)
		}
	}
	// The berserk overdrive flare belongs to the hull-drop damage path.
	campaign := readEmbeddedText(t, "js/desktop/apps/galaxa-campaign.js")
	for _, marker := range []string{"GC.BERSERK", "ctx.fxBerserkFlare(e.x, e.y)"} {
		if !strings.Contains(campaign, marker) {
			t.Fatalf("galaxa-campaign missing %q", marker)
		}
	}
}

func TestGalaxaAttackerPolishSfxRespectMute(t *testing.T) {
	t.Parallel()
	sfx := readEmbeddedText(t, "js/desktop/apps/galaxa-audio-sfx.js")
	for _, marker := range []string{
		"muzzleCharge(panX) { if (ctx.G.muted) return;",
		"shyPeek(panX) { if (ctx.G.muted) return;",
		"volleyReturn(panX) { if (ctx.G.muted) return;",
		"berserkFlare(panX) { if (ctx.G.muted) return;",
	} {
		if !strings.Contains(sfx, marker) {
			t.Fatalf("galaxa audio sfx missing mute guard %q", marker)
		}
	}
	// The charge cue must be rate limited: a whole wave can charge at once.
	if !strings.Contains(sfx, "ctx._lastChargeCue") {
		t.Fatal("muzzleCharge must be rate limited")
	}
}
