package ui

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

// TestDesktopAuraDriftZombieBrowser drives the live race renderer through the zombie: the Zombert model and its seven
// VARCO clips load (not the stand-in), the zombie walks its stretch on one road half, and a real collision flings it
// and brakes the player. Software GL reports no useful frame rates, so nothing here asserts one.
func TestDesktopAuraDriftZombieBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := auraDriftFixture(t).CancelTimeout().Timeout(8 * time.Minute)
	t.Cleanup(func() { _ = page.Close() })
	requireWebGL2(t, page)
	auraDriftReopen(page, map[string]interface{}{"quality": "low", "reducedMotion": false}, "")
	page.MustEval(`async()=>{
        const AD=AuraDriftCore, make=AD.createZombieView;
        AD.createZombieView=(...args)=>{const api=make(...args);window.__zombie=api;return api;};
        window.__events=[];const emit=AD.emit;
        AD.emit=(race,type,data)=>{if(type.indexOf('zombie_')===0&&!race.muteEvents)window.__events.push({type,t:race.time,data});return emit(race,type,data);};
        await AuraDriftApp.debug.start({mode:'quick',trackId:'wald-rallye',opponents:0});
        await __zombie.ready;
    }`)
	auraDriftSkipCountdown(t, page)
	artifacts := auraDriftArtifactDir(t, "drift-zombie")
	shot := func(name string) {
		if artifacts != "" {
			page.MustScreenshot(filepath.Join(artifacts, name+".png"))
		}
	}

	page.MustEval(`()=>{AuraDriftApp.debug.warpToZombie(45,0);}`)
	auraDriftSleep(page, 1500)
	result := page.MustEval(`()=>{
        const s=AuraDriftApp.debug.zombie();
        if(!s.feature||!s.render)return 'no zombie: '+JSON.stringify(s);
        const r=s.render,f=s.feature;
        if(r.failed!==0||r.loaded!==1||r.standIn||r.clips!==7)return 'zombie is not the GLB with seven clips: '+JSON.stringify(r);
        if(!r.visible||f.phase!=='none')return 'zombie not standing in view: '+JSON.stringify(s);
        const smp=AuraDriftCore.sampleTrack(AuraDriftApp.debug.race().track,f.x,f.y);
        if(Math.sign(smp.offset)!==f.side||Math.abs(Math.abs(smp.offset)-Math.abs(f.lat))>1.5)return 'zombie left its road half: '+JSON.stringify({offset:smp.offset,f});
        return 'ok';
    }`).Str()
	if result != "ok" {
		t.Fatal("zombie model: ", result)
	}
	before := page.MustEval(`()=>AuraDriftApp.debug.zombie().render.mixerTime`).Num()
	auraDriftSleep(page, 1000)
	after := page.MustEval(`()=>AuraDriftApp.debug.zombie().render.mixerTime`).Num()
	if page.MustEval(`()=>AuraDriftApp.debug.zombie().render.reduced`).Bool() {
		// The Windows animation setting turns prefers-reduced-motion on in rod browsers; the mixer rightly stands still.
		t.Log("reduced motion is active in this browser: the mixer freeze is expected, advance not asserted")
	} else if !(after > before+0.05) {
		t.Fatalf("zombie mixer did not advance (%v -> %v): %s", before, after, page.MustEval(`()=>JSON.stringify(AuraDriftApp.debug.zombie())`).Str())
	}
	shot("zombie-standing")
	page.MustEval(`()=>{AuraDriftApp.debug.warpToZombie(14,0);}`)
	auraDriftSleep(page, 1200)
	shot("zombie-close")

	// Real collision: drive at the zombie on its road half.
	result = page.MustEval(`async()=>{
        const d=AuraDriftApp.debug, AD=AuraDriftCore, race=d.race(), car=race.cars[0];
        d.freeze(true);
        const sleep=ms=>new Promise(r=>setTimeout(r,ms));
        if(!d.warpToZombie(100,30))return 'warpToZombie failed';
        race.playerInput.throttle=1;race.playerInput.steer=0;
        window.__events.length=0;
        let prev=car.v.vx,drop=null;
        for(let i=0;i<Math.round(8/AD.STEP)&&!drop;i++){
            /* The test car holds its line on the zombie's road half (the road bends slightly). */
            const at=AD.sampleTrack(race.track,car.v.x,car.v.y),road=AD.pointAt(race.track,at.s),lat=d.zombie().feature.lat;
            car.v.x+=road.nx*(lat-at.offset);car.v.y+=road.ny*(lat-at.offset);car.v.psi=Math.atan2(road.ty,road.tx);car.v.vy=0;car.v.r=0;
            prev=car.v.vx;
            d.fastForward(AD.STEP,{renderEvery:100000});
            if(window.__events.some(e=>e.type==='zombie_hit'))drop={before:prev,after:car.v.vx};
        }
        race.playerInput.throttle=0;
        if(!drop)return 'no zombie_hit while driving into the zombie: '+JSON.stringify(d.zombie().feature);
        if(drop.after>drop.before*0.75)return 'speed only dropped '+JSON.stringify(drop);
        if(!(car.tally.zombieHits>=1))return 'tally missed the hit';
        const hit=window.__events.find(e=>e.type==='zombie_hit').data;
        if(typeof hit.car!=='number'||!Number.isFinite(hit.x)||!Number.isFinite(hit.y)||typeof hit.heavy!=='boolean')return 'zombie_hit payload '+JSON.stringify(hit);
        const f=d.zombie().feature;
        if(f.phase!=='flying'&&f.phase!=='down')return 'zombie was not flung: '+JSON.stringify(f);
        d.fastForward(0.4,{renderEvery:10});
        await sleep(300);
        const z=d.zombie();
        d.freeze(false);
        return 'ok '+JSON.stringify({drop,phase:z.feature.phase,clip:z.render.clip});
    }`).Str()
	if len(result) < 2 || result[:2] != "ok" {
		t.Fatal("zombie collision: ", result)
	}
	t.Log("collision: ", result)
	shot("zombie-hit")
	auraDriftNoErrors(t, page)
	if artifacts != "" {
		if err := os.WriteFile(filepath.Join(artifacts, "checks.txt"), []byte("Live race integration; zombie GLB with seven clips; zombie on one road half; advancing mixer; real collision with zombie_hit, tally, speed drop and flight.\n"), 0644); err != nil {
			t.Fatal(err)
		}
		t.Log("Zombie artifacts: ", artifacts)
	}
}
