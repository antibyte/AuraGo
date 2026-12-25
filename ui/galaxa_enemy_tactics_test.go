package ui

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
	"time"
)

func TestGalaxaEnemyTacticsModuleRegistered(t *testing.T) {
	t.Parallel()
	loader := readEmbeddedText(t, "js/desktop/core/module-loader.js")
	fxIdx := strings.Index(loader, "/js/desktop/apps/galaxa-enemy-fx.js")
	tacIdx := strings.Index(loader, "/js/desktop/apps/galaxa-enemy-tactics.js")
	if fxIdx < 0 || tacIdx <= fxIdx {
		t.Fatal("module loader must register galaxa-enemy-tactics.js right after galaxa-enemy-fx.js")
	}
	if !strings.Contains(readEmbeddedText(t, "js/desktop/apps/galaxa-entities.js"), "GC.createEnemyTactics(ctx)") {
		t.Fatal("galaxa-entities.js must wire GC.createEnemyTactics(ctx)")
	}
	game := readEmbeddedText(t, "js/desktop/apps/galaxa-game.js")
	for _, marker := range []string{"ctx.resetEnemyTactics()", "ctx.updateEnemyTactics(dt)"} {
		if !strings.Contains(game, marker) {
			t.Fatalf("galaxa-game.js missing %q", marker)
		}
	}
	if !strings.Contains(readEmbeddedText(t, "js/desktop/apps/galaxa-render.js"), "ctx.drawEnemyTacticsWorld(c)") {
		t.Fatal("galaxa-render.js must draw ctx.drawEnemyTacticsWorld(c)")
	}
}

func TestGalaxaEnemyTacticsConstantsAndCaps(t *testing.T) {
	t.Parallel()
	consts := readEmbeddedText(t, "js/desktop/apps/galaxa-constants.js")
	for _, marker := range []string{
		"boomerang_shot:",
		"burst_orb:",
		"boomerang: { stageMin: 4",
		"flank_cut: { stageMin: 6",
		"id: 'flicker'",
		"id: 'martyr'",
		"GC.ESCORT_DIVE",
		"GC.AEGIS_LINK",
		"GC.FLICKER",
		"GC.MARTYR",
		"GC.ATTACKER_THRUST_COL",
	} {
		if !strings.Contains(consts, marker) {
			t.Fatalf("galaxa-constants.js missing %q", marker)
		}
	}
	for _, capKey := range []string{"tactics:", "mirage:", "martyr:", "thruster:"} {
		if strings.Count(consts, capKey) < 3 {
			t.Fatalf("FX_CAPS must define %q for all three particle tiers", capKey)
		}
	}
}

func TestGalaxaEnemyTacticsSfxMuteGuards(t *testing.T) {
	t.Parallel()
	sfx := readEmbeddedText(t, "js/desktop/apps/galaxa-audio-sfx.js")
	for _, marker := range []string{
		"escortLaunch(panX) { if (ctx.G.muted) return;",
		"leaderBreak(panX) { if (ctx.G.muted) return;",
		"mirageSplit(panX) { if (ctx.G.muted) return;",
		"martyrWarn(panX) { if (ctx.G.muted) return;",
		"martyrBurst(panX) { if (ctx.G.muted) return;",
		"turnWhip(panX) { if (ctx.G.muted) return;",
		"orbSplit(panX) { if (ctx.G.muted) return;",
		"aegisLink(panX) { if (ctx.G.muted) return;",
		"ctx._lastMartyrWarn",
		"ctx._lastAegisLink",
	} {
		if !strings.Contains(sfx, marker) {
			t.Fatalf("galaxa-audio-sfx.js missing %q", marker)
		}
	}
}

func TestGalaxaEnemyTacticsBehaviorAndEffectsMarkers(t *testing.T) {
	t.Parallel()
	checks := []struct {
		file    string
		markers []string
	}{
		{"js/desktop/apps/galaxa-enemy-tactics.js", []string{
			"function stepSpecialEnemyBullet(",
			"function resetEnemyTactics()",
			"function updateEnemyTactics(dt)",
			"function drawEnemyTacticsWorld(c)",
			"ctx.fxEscortLaunch = fxEscortLaunch;",
			"ctx.fxLeaderBreak = fxLeaderBreak;",
			"ctx.fxAegisLink = fxAegisLink;",
			"ctx.fxAegisBreak = fxAegisBreak;",
			"ctx.fxMirageClone = fxMirageClone;",
			"ctx.fxMartyrWarn = fxMartyrWarn;",
			"ctx.fxMartyrBurst = fxMartyrBurst;",
			"ctx.fxTurnWhip = fxTurnWhip;",
			"ctx.fxOrbSplit = fxOrbSplit;",
			"ctx.fxSpeciesHit = fxSpeciesHit;",
		}},
		{"js/desktop/apps/galaxa-entities-behaviors.js", []string{
			"b.curveDir = -b.curveDir",
			"P.boomerang_shot(",
			"P.burst_orb(",
			"k === 'boomerang'",
			"k === 'flank_cut'",
			"GC.ESCORT_DIVE",
			"GC.AEGIS_LINK",
			"e.quirk === 'flicker'",
			"ctx.fxLeaderBreak",
		}},
		{"js/desktop/apps/galaxa-entities-combat.js", []string{
			"ctx.stepSpecialEnemyBullet",
		}},
		{"js/desktop/apps/galaxa-entities-rewards.js", []string{
			"ctx.fxAegisBreak",
			"e.quirk === 'martyr'",
			"ctx.fxMartyrWarn",
			"ctx.fxMartyrBurst",
		}},
		{"js/desktop/apps/galaxa-campaign.js", []string{
			"GC.AEGIS_LINK",
			"ctx.fxAegisBreak",
			"ctx.fxSpeciesHit",
		}},
		{"js/desktop/apps/galaxa-render-world.js", []string{
			"bullet.kind === 'orb'",
			"bullet.kind === 'boomerang'",
		}},
	}
	for _, check := range checks {
		text := readEmbeddedText(t, check.file)
		for _, marker := range check.markers {
			if !strings.Contains(text, marker) {
				t.Errorf("%s missing %q", check.file, marker)
			}
		}
	}
}

const galaxaEnemyTacticsProbe = `async()=>{
 const c=game,g=c.G,out={checks:{}},ok=(k,v)=>{out.checks[k]=!!v};
 c.settings.mode='classic';c.settings.diff='normal';c.resize();c.resetRun(73);g.stage=9;c.startStage();g.st='PLAYING';
 g.dTmr=1e9;g.p.alive=true;g.p.inv=1e9;g.p.x=270;g.p.y=620;
 const mk=(type,x,y,extra)=>Object.assign(c.newEnemy(type,x,y,0,extra?.hp||2),{x,y,fx:x,fy:y,st:'FORM',dTmr:1e9,sTmr:1e9,quirk:null},extra||{});

 // Escort dive + leader break
 const origRand=c.random;c.random=()=>0.05;
 const leader=mk('hunter',260,110,{hp:3,maxHp:3,diveReady:true});
 const w1=mk('bee',220,115),w2=mk('bee',300,115);
 g.enemies=[leader,w1,w2];c.startDive(leader);
 ok('escort-launch',w1.escortOf===leader&&w2.escortOf===leader);
 leader.hp=0;c.finishEnemyKill(leader,{noSmolder:true});
 ok('leader-break',w1.escortOf===null&&w2.escortOf===null&&g.combatText.some(t=>t.text==='LEADER BREAK!'));
 c.random=origRand;

 // Aegis link + damage reduction + break
 const guard=mk('shield_bee',180,120,{hp:3,maxHp:3,guardT:1200,guardCd:5000});
 const ward=mk('hunter',220,120,{hp:4,maxHp:4});
 guard.aegisWard=ward;ward.aegisBy=guard;g.enemies=[guard,ward];
 const dealt=c.damageEnemy(ward,2);
 ok('aegis-link-halves',dealt===1&&ward.hp===3&&guard.guardT===0&&ward.aegisBy===null);

 // Boomerang & flank_cut dives
 const boom=mk('bee',200,100,{st:'DIVING',dTmr:6000,dPath:{ph:0,kind:'boomerang',amp:30,vx:0}});
 const flank=mk('butterfly',180,120,{st:'DIVING',dTmr:6000,dPath:{ph:0,kind:'flank_cut',amp:30,vx:0}});
 g.enemies=[boom,flank];
 for(let i=0;i<220;i++)c.updateE(1/60);
 ok('boomerang-dive',boom.st==='RETURN'||!!(boom.dPath&&boom.dPath.uTurn));
 ok('flank-cut-dive',flank.x>360||!!(flank.dPath&&(flank.dPath.cutting||flank.dPath.cutDone)));

 // Flicker mirage
 const flick=mk('stalker',80,260,{st:'DIVING',quirk:'flicker',mirageUsed:false,dTmr:4000,dPath:{ph:0,kind:'sine',amp:0,vx:0}});
 g.enemies=[flick];c.updateE(1/60);
 ok('flicker-mirage',flick.mirageUsed===true);

 // Martyr delayed burst
 const mart=mk('bomber',220,180,{hp:0,quirk:'martyr'});
 g.enemies=[mart];g.ebul=[];
 c.finishEnemyKill(mart,{noSmolder:true});
 for(let i=0;i<25;i++)c.tickGameSchedule(16);
 ok('martyr-burst',g.ebul.length===4);

 // Boomerang shot curve + burst orb split & asteroid block
 g.ebul=c.ATTACK_PATTERNS.boomerang_shot({x:270,y:120},0.48,260);
 const bvx0=g.ebul[0].vx;for(let i=0;i<24;i++)c.updateBul(1/60);
 ok('boomerang-shot-curves',g.ebul.length===2&&g.ebul[0].vx>bvx0);

 g.ebul=c.ATTACK_PATTERNS.burst_orb({x:270,y:120},0.36,260);
 g.ebul[0].t=760;c.updateBul(1/60);
 ok('burst-orb-splits',g.ebul.length===4&&g.ebul.every(b=>b.kind==='plasma'));

 const rock=g.asteroids?.[0]||{x:270,y:120,r:30,warning:0,hp:10,size:2,effect:'rock-shatter'};
 rock.x=270;rock.y=120;rock.warning=0;rock.hp=10;rock.r=30;g.asteroids=[rock];
 g.ebul=c.ATTACK_PATTERNS.burst_orb({x:270,y:110},0.36,260);g.ebul[0].t=760;
 c.updateBul(1/60);
 ok('burst-orb-asteroid-blocked',g.ebul.length===0);
 g.asteroids=[];

 // Render under every particle tier and reducedMotion
 for(const rm of [false,true])for(const tier of ['low','medium','high']){
  c.settings.reducedMotion=rm;c.settings.particles=tier;
  c.fxEscortLaunch(leader,[w1]);c.fxLeaderBreak(200,200,[w1]);c.fxAegisLink(guard,ward);
  c.fxAegisBreak(180,120,220,120);c.fxMirageClone(flick,80,260);c.fxMartyrWarn(220,180,320);
  c.fxMartyrBurst(220,180);c.fxTurnWhip(200,300,1,0,'#ffaa44');c.fxOrbSplit(270,220);
  c.fxSpeciesHit(ward,220,120);
  c.updateEnemyTactics(1/60);c.renderFrame();
 }
 c.settings.reducedMotion=false;c.settings.particles='high';
 ok('render-matrix-ok',window.errors.length===0);

 // 30 / 60 / 144 FPS determinism on stage 9 (non-bonus elite wave)
 let baseSig;
 for(const fps of [30,60,144]){
  c.settings.mode='daily';c.resetRun(88421);g.stage=9;c.startStage();g.st='PLAYING';g.p.inv=1e8;g.kb.f=true;
  for(let i=0;i<fps*6;i++){c.stepFrame(1/fps);c.renderFrame();}
  const sig=JSON.stringify({score:g.score,t:g.simTime,enemies:g.enemies.map(e=>[e.type,e.quirk,e.st,e.hp,e.x,e.y]),ebul:g.ebul.map(b=>[b.kind,b.x,b.y,b.vx,b.vy])});
  if(baseSig)ok('determinism-'+fps,sig===baseSig);else baseSig=sig;
 }

 // OfflineAudioContext verification for all 8 new SFX
 const rate=48000,ac=Object.create(GalaxaCore);
 ac.state={disposed:false};ac.settings={vol:100,musicVol:0,sfxVol:100,adaptiveMusic:false};
 ac.G={muted:false,vol:1,biome:'nebula',demoMode:false};
 ac.actx=new OfflineAudioContext(2,rate*12,rate);GalaxaCore.createAudio(ac);ac.audio();
 const names=['escortLaunch','leaderBreak','mirageSplit','martyrWarn','martyrBurst','turnWhip','orbSplit','aegisLink'];
 ac.SFX[names[0]](270);
 for(let i=1;i<names.length;i++)ac.actx.suspend(i*1.2).then(()=>{ac.SFX[names[i]](270);ac.actx.resume();});
 const buf=await ac.actx.startRendering(),l=buf.getChannelData(0),r=buf.getChannelData(1);
 let peak=0,clipped=0;
 for(const d of [l,r])for(const n of d){peak=Math.max(peak,Math.abs(n));if(Math.abs(n)>=0.999)clipped++;}
 ok('sfx-no-clip',peak<0.98&&clipped===0&&peak>0.01);
 for(let i=0;i<names.length;i++){
  const slice=l.slice(Math.floor(i*1.2*rate),Math.floor((i*1.2+0.5)*rate));
  ok('sfx-audible-'+names[i],slice.some(n=>Math.abs(n)>0.005));
 }
 ac.disposeAudio();
 ok('sfx-no-leak',ac.audioStats().effects===0&&ac.audioStats().music===0);
 out.errors=window.errors.slice();
 return JSON.stringify(out);
}`

func TestGalaxaEnemyTacticsBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1")
	}
	server := galaxaArcadeServer(t)
	page := newGalaxaSmokeBrowser(t).NoDefaultDevice().MustPage(server.URL + "/fixture").Timeout(150 * time.Second)
	defer page.Close()
	page.MustWaitLoad()
	waitForJSBool(t, page, `()=>game?.G.st==='TITLE' || errors.length>0`)
	page.MustEval(`()=>{cancelAnimationFrame(game.rafId);game.GalagaMusic.stop();game.G.muted=true;game.settings.crt=false;}`)

	raw := page.MustEval(galaxaEnemyTacticsProbe).Str()
	var result struct {
		Errors []string        `json:"errors"`
		Checks map[string]bool `json:"checks"`
	}
	if err := json.Unmarshal([]byte(raw), &result); err != nil {
		t.Fatalf("decode probe result: %v (%s)", err, raw)
	}
	t.Log(raw)
	if len(result.Errors) > 0 {
		t.Fatalf("page errors: %v", result.Errors)
	}
	if len(result.Checks) == 0 {
		t.Fatal("probe produced no checks")
	}
	for name, passed := range result.Checks {
		if !passed {
			t.Errorf("check failed: %s", name)
		}
	}
}
