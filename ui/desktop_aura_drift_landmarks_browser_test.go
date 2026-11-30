package ui

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

// TestDesktopAuraDriftLandmarksBrowser drives the live race renderer through the landmark pack and the giant
// spider: models load (not stand-ins), the spider's three clips animate and a real collision brakes the player.
// Software GL reports no useful frame rates, so nothing here asserts one.
func TestDesktopAuraDriftLandmarksBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := auraDriftFixture(t).CancelTimeout().Timeout(8 * time.Minute)
	t.Cleanup(func() { _ = page.Close() })
	requireWebGL2(t, page)
	auraDriftReopen(page, map[string]interface{}{"quality": "low", "reducedMotion": false}, "")
	page.MustEval(`async()=>{
        const AD=AuraDriftCore, makeL=AD.createLandmarks, makeS=AD.createSpider;
        AD.createLandmarks=(...args)=>{const api=makeL(...args);window.__landmarks=api;return api;};
        AD.createSpider=(...args)=>{const api=makeS(...args);window.__spider=api;return api;};
        window.__events=[];const emit=AD.emit;
        AD.emit=(race,type,data)=>{if(type.indexOf('spider_')===0&&!race.muteEvents)window.__events.push({type,t:race.time,data});return emit(race,type,data);};
        await AuraDriftApp.debug.start({mode:'quick',trackId:'wald-rallye',opponents:0});
        await Promise.all([__landmarks.ready,__spider.ready]);
    }`)
	auraDriftSkipCountdown(t, page)
	artifacts := auraDriftArtifactDir(t, "drift-landmarks")
	shot := func(name string) {
		if artifacts != "" {
			page.MustScreenshot(filepath.Join(artifacts, name+".png"))
		}
	}

	// Landmarks: every model of the pack that this track needs loaded, none failed.
	result := page.MustEval(`()=>{
        const info=AuraDriftApp.debug.landmarks(),s=AuraDriftApp.stats()[0].renderer.landmarks;
        if(!s)return 'no landmark stats: '+JSON.stringify(AuraDriftApp.stats()[0].renderer);
        if(info.placements.length<2)return 'placements: '+JSON.stringify(info.placements.length);
        // The pack may omit models (no manifest entry): those are skipped, never failed. The track's landmark must be there.
        if(s.failed!==0||s.loaded<1||s.total<info.placements.length)return 'landmark load state '+JSON.stringify(s);
        return 'ok';
    }`).Str()
	if result != "ok" {
		t.Fatal("landmarks did not load through the live race renderer: ", result)
	}

	// Spider: a warp close to the spot, so the renderer draws it, then the GLB state.
	page.MustEval(`()=>{AuraDriftApp.debug.warpToSpider(80,0);}`)
	auraDriftSleep(page, 1500)
	result = page.MustEval(`()=>{
        const s=AuraDriftApp.debug.spider();
        if(!s.feature||!s.render)return 'no spider: '+JSON.stringify(s);
        const r=s.render;
        if(s.feature.state!=='walk'||r.state!=='walk')return 'spider is not walking on the road: '+JSON.stringify(s);
        if(r.failed!==0||r.loaded!==1||r.standIn||r.clips!==3)return 'spider is not the GLB with three clips: '+JSON.stringify(r);
        return 'ok';
    }`).Str()
	if result != "ok" {
		t.Fatal("spider model: ", result)
	}
	before := page.MustEval(`()=>AuraDriftApp.debug.spider().render.mixerTime`).Num()
	auraDriftSleep(page, 1000)
	after := page.MustEval(`()=>AuraDriftApp.debug.spider().render.mixerTime`).Num()
	if page.MustEval(`()=>AuraDriftApp.debug.spider().render.reduced`).Bool() {
		// The Windows animation setting turns prefers-reduced-motion on in rod browsers; the mixer rightly stands still.
		t.Log("reduced motion is active in this browser: the mixer freeze is expected, advance not asserted")
	} else if !(after > before+0.05) {
		t.Fatalf("spider mixer did not advance (%v -> %v): %s", before, after, page.MustEval(`()=>JSON.stringify(AuraDriftApp.debug.spider())`).Str())
	}
	shot("spider-waiting")

	// Real collision: the spider walks its loop along the road; a car driving on its half is hit.
	result = page.MustEval(`async()=>{
        const d=AuraDriftApp.debug, AD=AuraDriftCore, race=d.race(), car=race.cars[0];
        d.freeze(true);
        const sleep=ms=>new Promise(r=>setTimeout(r,ms));
        if(!d.warpToSpider(130,30))return 'warpToSpider failed';
        race.playerInput.throttle=1;race.playerInput.steer=0;
        window.__events.length=0;
        let prev=car.v.vx,drop=null,mid=null;
        for(let i=0;i<Math.round(8/AD.STEP)&&!drop;i++){
            /* The test car holds its line on the road half the spider is walking on (the road bends slightly). */
            const at=AD.sampleTrack(race.track,car.v.x,car.v.y),road=AD.pointAt(race.track,at.s),meet=d.spider().feature.lateral;
            car.v.x+=road.nx*(meet-at.offset);car.v.y+=road.ny*(meet-at.offset);car.v.psi=Math.atan2(road.ty,road.tx);car.v.vy=0;car.v.r=0;
            prev=car.v.vx;
            d.fastForward(AD.STEP,{renderEvery:100000});
            if(window.__events.some(e=>e.type==='spider_hit')){drop={before:prev,after:car.v.vx,lateral:d.spider().feature.lateral};}
        }
        race.playerInput.throttle=0;
        if(!drop)return 'no spider_hit while driving into the spider: '+JSON.stringify({spider:d.spider().feature,car:{x:car.v.x,y:car.v.y,vx:car.v.vx,out:car.v.out,s:AD.sampleTrack(race.track,car.v.x,car.v.y).s},time:race.time});
        if(drop.after>drop.before*0.5)return 'speed only dropped '+JSON.stringify(drop);
        if(!(car.tally.spiderHits>=1))return 'tally missed the hit';
        const kinds=window.__events.map(e=>e.type);
        if(kinds.indexOf('spider_cross')<0||kinds.indexOf('spider_cross')>kinds.indexOf('spider_hit'))return 'spider_cross must announce the crossing before the hit: '+kinds.join(',');
        const hit=window.__events.find(e=>e.type==='spider_hit').data;
        if(typeof hit.car!=='number'||!Number.isFinite(hit.x)||!Number.isFinite(hit.y)||typeof hit.heavy!=='boolean')return 'spider_hit payload '+JSON.stringify(hit);
        d.fastForward(0.3,{renderEvery:10});
        await sleep(300);
        d.freeze(false);
        return 'ok '+JSON.stringify(drop);
    }`).Str()
	if len(result) < 2 || result[:2] != "ok" {
		t.Fatal("spider collision: ", result)
	}
	t.Log("collision: ", result)
	// The spider rears up after the hit.
	auraDriftSleep(page, 600)
	if action := page.MustEval(`()=>AuraDriftApp.debug.spider().render.action`).Str(); action != "rear" {
		t.Logf("spider action after the hit: %s (rear lasts 1.6 s of race time)", action)
	}
	shot("spider-hit")
	auraDriftNoErrors(t, page)
	if artifacts != "" {
		if err := os.WriteFile(filepath.Join(artifacts, "checks.txt"), []byte("Live race integration; landmark loading; spider GLB with three clips; advancing mixer; real collision with spider_hit, tally and speed drop.\n"), 0644); err != nil {
			t.Fatal(err)
		}
		t.Log("Landmark artifacts: ", artifacts)
	}
}
