package ui

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
	"time"
)

func TestGalaxaMusicRecoversFromRejectedInitialPlayback(t *testing.T) {
	t.Parallel()

	music := readEmbeddedText(t, "js/desktop/apps/galaxa-audio-music.js")
	for _, marker := range []string{
		"_playPending: null",
		"this._playPending = pending",
		"pending.then(() => {",
		"if (this._playPending !== pending) return",
		"(!fromGesture && this._playPending)",
		"this._playing = false",
		"err.name === 'NotAllowedError'",
		"resumeFromGesture()",
		"this.play(true)",
	} {
		if !strings.Contains(music, marker) {
			t.Fatalf("Galaxa music recovery missing marker %q", marker)
		}
	}

	playBody := sectionBetween(t, music, "play(fromGesture) {", "resumeFromGesture() {")
	if strings.Contains(playBody, "p.catch(() => {})") || strings.Contains(playBody, "this._playing = true; } catch") {
		t.Fatal("Galaxa music must not report playback before the play promise resolves")
	}

	game := readEmbeddedText(t, "js/desktop/apps/galaxa-game.js")
	for _, handler := range []string{"function onKey(e)", "function onTouchStart(e)"} {
		body := sectionBetween(t, game, handler, "\n        }")
		if !strings.Contains(body, "ctx.GalagaMusic.resumeFromGesture()") {
			t.Fatalf("%s must retry blocked music inside the user gesture", handler)
		}
	}
}

func TestGalaxaAudioSystemUpgradeMarkers(t *testing.T) {
	t.Parallel()

	checks := []struct {
		file    string
		markers []string
	}{
		{"js/desktop/apps/galaxa-audio-core.js", []string{
			"musicReverbBus", "musicReverbGain", "musicReverbNode",
			"sfxTone", "musicFilter", "musicMidScoop",
			"setMusicFilter", "sfxCooldown", "opts?.pitchDur", "opts?.vibDepth",
			"syncVolume",
		}},
		{"js/desktop/apps/galaxa-audio-music.js", []string{
			"getActiveScale()", "stepAt(time, forceStep)", "syncVolume()",
			"kickSteps:", "snareSteps:", "bassStyle:", "leadVib:",
			"layer.def.noise", "pitchDur:",
		}},
		{"js/desktop/apps/galaxa-adaptive-music.js", []string{
			"setBaseMusicTempo", "updateMusicAtmosphere", "function recompute()",
			"modulation.enemies", "modulation.baseTempo",
		}},
		{"js/desktop/apps/galaxa-game.js", []string{
			"ctx.G.stage === 1", "ctx.setBaseMusicTempo", "ctx.updateMusicAtmosphere()",
			"ctx.modulateMusic('enemies', _aliveN)",
		}},
		{"js/desktop/apps/galaxa-deluxe.js", []string{
			"ctx.GalagaMusic.syncVolume()",
		}},
		{"js/desktop/apps/galaxa-audio-sfx.js", []string{
			"const scaleFreq =", "const throttled =", "throttled('enemyHit', 0.032)",
			"throttled('eExplode', 0.025)", "throttled('graze', 0.045)",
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

const galaxaAudioSystemProbe = `async()=>{
 const c=game,out={checks:{},themes:{},metrics:{}},ok=(k,v)=>{out.checks[k]=!!v},rate=48000;
 const mk=(settings,sec)=>{
  const ac=Object.create(GalaxaCore);
  ac.W=540;ac.H=720;ac.state={disposed:false};
  ac.settings={vol:100,musicVol:100,sfxVol:100,adaptiveMusic:true,...settings};
  ac.G={muted:false,vol:ac.settings.vol/100,biome:'nebula',demoMode:false,combo:0,st:'PLAYING',freezeT:0,timeScale:1,superPhase:'idle',chal:false};
  ac.actx=new OfflineAudioContext(2,Math.ceil(rate*sec),rate);
  GalaxaCore.createAudio(ac);GalaxaCore.createAdaptiveMusic(ac);ac.audio();return ac;
 };
 const peakOf=buf=>{let p=0,clip=0,bad=0;for(let ch=0;ch<buf.numberOfChannels;ch++)for(const n of buf.getChannelData(ch)){if(!Number.isFinite(n))bad++;const a=Math.abs(n);if(a>p)p=a;if(a>=0.999)clip++;}return {p,clip,bad};};

 // 1. Music reverb isolation & audible tail
 {
  const mOnly=mk({musicVol:100,sfxVol:0},0.8);
  mOnly.synthTone('sine',440,440,0.2,0.35,270,0,mOnly.musicBus,0,{attack:0.005,decay:0.04,sustain:0.85,release:0.05,reverb:0.38});
  const mb=await mOnly.actx.startRendering(),tail=mb.getChannelData(0).slice(Math.floor(0.32*rate),Math.floor(0.62*rate));
  const tailPeak=tail.reduce((m,n)=>Math.max(m,Math.abs(n)),0);
  out.metrics.musicReverbTailPeak=tailPeak;
  ok('music-reverb-tail',tailPeak>0.001);
  mOnly.disposeAudio();

  const mZero=mk({musicVol:0,sfxVol:100},0.7);
  mZero.synthTone('sine',440,440,0.2,0.35,270,0,mZero.musicBus,0,{reverb:0.35});
  const mz=peakOf(await mZero.actx.startRendering()).p;
  out.metrics.musicZeroPeak=mz;
  ok('music-reverb-isolated',mz<1e-7);
  mZero.disposeAudio();

  const sZero=mk({musicVol:100,sfxVol:0},0.7);
  sZero.synthTone('sine',440,440,0.2,0.35,270,0,sZero.sfxBus,0,{reverb:0.35});
  const sz=peakOf(await sZero.actx.startRendering()).p;
  out.metrics.sfxZeroPeak=sz;
  ok('sfx-reverb-isolated',sz<1e-7);
  sZero.disposeAudio();
 }

 // 2. ADSR + pitchDur + vibrato render cleanly without leak
 {
  const ac=mk({musicVol:100,sfxVol:0},0.7);
  ac.synthTone('sawtooth',440,220,0.35,0.25,270,0,ac.musicBus,0,{pitchDur:0.06,attack:0.01,decay:0.08,sustain:0.55,release:0.15,vibDepth:8,vibRate:6,reverb:0.2});
  const st=peakOf(await ac.actx.startRendering());
  ok('adsr-pitchdur-vib-ok',st.p>0.01&&st.p<0.98&&st.clip===0&&st.bad===0);
  ac.disposeAudio();
  ok('adsr-no-leak',ac.audioStats().effects===0&&ac.audioStats().music===0);
 }

 // 3. All 6 biomes, 6 boss variants, shop, challenge, victory, gameover
 const themeList=['nebula','asteroid','crystal','storm','blackhole','void','nebula_boss','asteroid_boss','crystal_boss','storm_boss','blackhole_boss','void_boss','shop','challenge','victory','gameover'];
 for(const th of themeList){
  const ac=mk({musicVol:100,sfxVol:0},1.6);
  const base=th.replace('_boss','');
  if(['nebula','asteroid','crystal','storm','blackhole','void'].includes(base))ac.applyBiomeAmbient(base);
  ac.MusicEngine.playing=th;
  for(let s=0;s<16;s++)ac.MusicEngine.stepAt(s*0.09,s);
  const st=peakOf(await ac.actx.startRendering());
  out.themes[th]={peak:st.p,clip:st.clip,bad:st.bad};
  ok('theme-'+th,st.p>0.01&&st.p<0.98&&st.clip===0&&st.bad===0);
  ac.disposeAudio();
 }

 // 4. Dynamic lowpass attenuation (880 Hz vs 18000 Hz on 4 kHz tone)
 {
  const hfRms=async cutoff=>{
   const ac=mk({musicVol:100,sfxVol:0},0.5);
   ac.setMusicFilter(cutoff,0.01);
   ac.synthTone('sine',4000,4000,0.35,0.3,270,0.05,ac.musicBus,0,{attack:0.005,decay:0.02,sustain:0.9,release:0.04});
   const d=(await ac.actx.startRendering()).getChannelData(0),s0=Math.floor(0.15*rate),s1=Math.floor(0.35*rate);
   let sum=0;for(let i=s0;i<s1;i++)sum+=d[i]*d[i];
   ac.disposeAudio();return Math.sqrt(sum/(s1-s0));
  };
  const muffled=await hfRms(880),open=await hfRms(18000);
  out.metrics.filterMuffledRms=muffled;
  out.metrics.filterOpenRms=open;
  ok('filter-attenuates-hf',open>0.01&&muffled<open*0.35);
 }

 // 5. 30-call burst stays <= 32 voices and zero leaks
 {
  const ac=mk({musicVol:0,sfxVol:100},1.0);
  for(let i=0;i<30;i++){ac.beep('sawtooth',120+i*18,70,0.3,0.3,270);ac.SFX.enemyHitSfx('bee',270);}
  ok('burst-voice-cap',ac.audioStats().effects<=32);
  const st=peakOf(await ac.actx.startRendering());
  ok('burst-no-clip',st.p>0.01&&st.p<0.98&&st.clip===0&&st.bad===0);
  ac.disposeAudio();
  ok('burst-no-leak',ac.audioStats().effects===0&&ac.audioStats().music===0);
 }
 out.errors=window.errors.slice();
 return JSON.stringify(out);
}`

func TestGalaxaAudioSystemBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1")
	}
	server := galaxaArcadeServer(t)
	page := newGalaxaSmokeBrowser(t).NoDefaultDevice().MustPage(server.URL + "/fixture").Timeout(150 * time.Second)
	defer page.Close()
	page.MustWaitLoad()
	waitForJSBool(t, page, `()=>game?.G.st==='TITLE' || errors.length>0`)
	page.MustEval(`()=>{cancelAnimationFrame(game.rafId);game.GalagaMusic.stop();game.G.muted=true;}`)

	raw := page.MustEval(galaxaAudioSystemProbe).Str()
	var result struct {
		Errors []string        `json:"errors"`
		Checks map[string]bool `json:"checks"`
	}
	if err := json.Unmarshal([]byte(raw), &result); err != nil {
		t.Fatalf("decode audio probe result: %v (%s)", err, raw)
	}
	t.Log(raw)
	if len(result.Errors) > 0 {
		t.Fatalf("page errors: %v", result.Errors)
	}
	if len(result.Checks) == 0 {
		t.Fatal("audio probe produced no checks")
	}
	for name, passed := range result.Checks {
		if !passed {
			t.Errorf("check failed: %s", name)
		}
	}
}
