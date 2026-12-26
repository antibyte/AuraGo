package ui

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

// TestDesktopAuraDriftFloraPackBrowser drives the live race renderer through the detailed flora pack:
// the models of the pack load (not stand-ins), the race waits for them behind the loading screen
// before the countdown starts, every plant stands beside the road and not on it, the triangle budget
// holds and the layer is drawn around the car. Software GL reports no useful frame rates, so nothing
// here asserts one.
func TestDesktopAuraDriftFloraPackBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := auraDriftFixture(t).CancelTimeout().Timeout(8 * time.Minute)
	t.Cleanup(func() { _ = page.Close() })
	requireWebGL2(t, page)
	auraDriftReopen(page, map[string]interface{}{"quality": "low", "reducedMotion": false}, "")
	page.MustEval(`async()=>{
        const AD=AuraDriftCore, make=AD.createFloraPack;
        AD.createFloraPack=(...args)=>{const api=make(...args);window.__floraPack=api;return api;};
        await AuraDriftApp.debug.start({mode:'quick',trackId:'alpenpass',opponents:0});
        await __floraPack.ready;
    }`)
	auraDriftSkipCountdown(t, page)
	artifacts := auraDriftArtifactDir(t, "drift-flora-pack")
	shot := func(name string) {
		if artifacts != "" {
			page.MustScreenshot(filepath.Join(artifacts, name+".png"))
		}
	}

	// The pack loads, the plants are placed and drawn, and the budget holds.
	result := page.MustEval(`()=>{
        const d=AuraDriftApp.debug, info=d.floraPack(), s=AuraDriftApp.stats()[0].renderer.floraPack;
        if(!info||!s)return 'no flora pack stats: '+JSON.stringify(AuraDriftApp.stats()[0].renderer);
        if(info.placements.length<20)return 'placements: '+info.placements.length;
        if(s.failed!==0||s.loaded<1||s.total<info.placements.length)return 'load state '+JSON.stringify(s);
        /* The race waits for the models behind the loading screen, so the roadside is not empty
           when the countdown starts. */
        const ids=[...new Set(info.placements.map(p=>p.id))];
        if(s.loaded!==ids.length)return 'the race started before the models arrived: '+JSON.stringify(s)+' wants '+ids.length;
        /* The scene of the race is drawn before the countdown starts: the cut of the budget is
           only known after a draw of the pack. */
        if(!(s.cut>0))return 'the race scene was not drawn before the countdown: '+JSON.stringify(s);
        if(s.visible<1)return 'nothing is drawn: '+JSON.stringify(s);
        if(s.triangles>s.budget)return 'over the triangle budget: '+JSON.stringify(s);
        /* Every plant stands beside the road: never on the asphalt, never in the water. */
        const AD=AuraDriftCore, race=d.race();
        for(const p of info.placements){
            const at=AD.sampleTrack(race.track,p.x,p.y);
            if(Math.abs(at.offset)<=at.halfWidth)return 'a plant stands on the road: '+JSON.stringify(p);
            if(race.track.biomeId==='harbour'&&AD.propSide(race.track,race.track.biomeId,p.x,p.y)!=='quay')return 'a plant stands in the water: '+JSON.stringify(p);
        }
        /* The plants are spread over the whole lap, not parked at the start. */
        const L=race.track.length;
        const ss=info.placements.map(p=>p.s).sort((a,b)=>a-b);
        if(ss[0]>L*0.2||ss[ss.length-1]<L*0.8)return 'the plants do not cover the lap: '+ss[0]+'..'+ss[ss.length-1]+' of '+L;
        return 'ok';
    }`).Str()
	if result != "ok" {
		t.Fatal("the detailed flora pack did not load through the live race renderer: ", result)
	}
	shot("flora-pack")

	// Far from the road the layer draws nothing: the plants are streamed, not parked on the track.
	result = page.MustEval(`async()=>{
        const d=AuraDriftApp.debug, race=d.race();
        const before=d.floraPack().render.visible;
        d.warp(0.5);
        await new Promise(resolve=>{let left=2;const next=()=>left--?requestAnimationFrame(next):resolve();next();});
        const after=d.floraPack().render.visible;
        if(after<1)return 'no plant is drawn at the far side of the lap: '+JSON.stringify(d.floraPack().render);
        return 'ok '+before+' -> '+after;
    }`).Str()
	if len(result) < 2 || result[:2] != "ok" {
		t.Fatal("the flora pack is not streamed along the lap: ", result)
	}
	t.Log("flora pack: ", result)
	shot("flora-pack-lap")

	auraDriftNoErrors(t, page)
	if artifacts != "" {
		if err := os.WriteFile(filepath.Join(artifacts, "checks.txt"), []byte("Live race integration; the flora pack models load and the race waits for them; the plants stand beside the road; the triangle budget holds; the layer streams along the lap.\n"), 0644); err != nil {
			t.Fatal(err)
		}
		t.Log("Flora pack artifacts: ", artifacts)
	}
}
