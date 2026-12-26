package ui

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// TestDesktopAuraDriftAnimalsBrowser drives the live race renderer through the rigged animal pack
// (ui/3d/aura-drift/animals-v1): the pack loads, the animals that cross the road are skinned models
// with their own clips instead of the node models of animals.glb, their feet stay on the road, a hit
// animal flails, the cow projectile and its trot-off are rigged too, and a stage that was built
// before the pack arrived swaps the node models for the rigged ones. A probe renderer shows every
// kind up close. Software GL reports no useful frame rates, so nothing here asserts one.
func TestDesktopAuraDriftAnimalsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := auraDriftFixture(t).CancelTimeout().Timeout(12 * time.Minute)
	t.Cleanup(func() { _ = page.Close() })
	requireWebGL2(t, page)
	// This test measures bones and world coordinates. Keep the full resolution
	// for requested screenshots, and bound raster work on software GL in CI.
	artifacts := auraDriftArtifactDir(t, "drift-animals")
	if artifacts == "" {
		page.MustSetViewport(640, 400, 1, false)
	}
	auraDriftReopen(page, map[string]interface{}{"quality": "low", "reducedMotion": false, "weapons": true}, "")
	ok := func(label, result string) {
		t.Helper()
		if !strings.HasPrefix(result, "ok") {
			t.Fatal(label + ": " + result)
		}
		t.Log(label + ": " + result)
	}
	pageShot := func(name string) {
		if artifacts != "" {
			page.MustScreenshot(filepath.Join(artifacts, name+".png"))
		}
	}
	probeShot := func(name string) {
		if artifacts != "" {
			page.MustElement("#animal-probe").MustScreenshot(filepath.Join(artifacts, name+".png"))
		}
	}

	/* Every rig the renderer builds is kept, so the test can look at the bones and the skinned
	   vertices. A late model swaps a stand-in and rebuilds the stage, so only the rigs that are
	   still in the scene count; `phase` tells the rigs of the stage from the pooled ones. */
	page.MustEval(`async capture=>{
        const AD=AuraDriftCore,T=AuraDriftThree,makeR=AD.createAnimalRig;
        // Keep all 120 Hz physics ticks. Present at the mixer's 50 ms frame cap.
        window.__probeSize=capture?[960,640,1]:[360,240,1];
        window.__sink=[];window.__phase='stage';
        AD.createAnimalRig=(...args)=>{const rig=makeR(...args);if(rig){rig.pooled=window.__phase==='pool';window.__sink.push(rig);}return rig;};
        window.__animals={
            live(){return window.__sink.filter(r=>r.group&&r.group.parent);},
            feature(kind,id){return this.live().find(r=>!r.pooled&&r.kind===kind&&r.seed===id)||null;},
            pool(){return this.live().filter(r=>r.pooled);},
            mesh(rig){let m=null;rig.model.traverse(o=>{if(o.isSkinnedMesh&&!m)m=o;});return m;},
            points(rig){
                const m=this.mesh(rig);m.updateWorldMatrix(true,false);m.skeleton.update();
                const p=new T.Vector3(),pos=m.geometry.attributes.position,out=[];
                for(let i=0;i<pos.count;i++){p.fromBufferAttribute(pos,i);m.applyBoneTransform(i,p).applyMatrix4(m.matrixWorld);out.push([p.x,p.y,p.z]);}
                return out;
            },
            bounds(rig){
                const pts=this.points(rig);let low=Infinity,high=-Infinity;
                for(const p of pts){if(p[1]<low)low=p[1];if(p[1]>high)high=p[1];}
                return {low:low,high:high,ground:rig.group.position.y,points:pts};
            },
            signature(rig){return this.mesh(rig).skeleton.bones.flatMap(b=>b.quaternion.toArray());},
            moved(a,b){if(a.length!==b.length)return true;for(let i=0;i<a.length;i++)if(Math.abs(a[i]-b[i])>1e-5)return true;return false;}
        };
        await AuraDriftApp.debug.start({mode:'quick',trackId:'alpenpass',opponents:0});
    }`, artifacts != "")
	auraDriftSkipCountdown(t, page)

	/* ---- the live race: the herd of the alpine track ------------------------------------------------ */
	ok("pack and rigs", page.MustEval(`()=>{
        const AD=AuraDriftCore,d=AuraDriftApp.debug,race=d.race(),rigs=window.__animals.live();
        const culled=rigs.filter(r=>{let bad=false;r.model.traverse(o=>{if(o.isMesh&&o.frustumCulled)bad=true;});return bad;}).length;
        const kinds=[...new Set(rigs.map(r=>r.kind))].join(',');
        const out={rigged:AD.assets.stats().rigged,animals:race.features.animals.length,rigs:rigs.length,kinds:kinds,skinned:rigs.filter(r=>r.mixer&&r.model).length,culled:culled};
        if(out.rigged!==5)return 'the pack did not load: '+JSON.stringify(out);
        if(out.rigs!==out.animals||out.skinned!==out.rigs||kinds!=='cow'||culled)return 'the crossing animals are not the rigged models: '+JSON.stringify(out);
        return 'ok '+JSON.stringify(out);
    }`).Str())

	ok("walking herd", page.MustEval(`()=>{
        const d=AuraDriftApp.debug,race=d.race(),c=race.features.crossings[0];
        d.warp((c.s-40)/race.track.length);
        let guard=0;
        while(guard++<Math.ceil(c.period*8)+8&&!race.features.animals.some(a=>a.crossing===c.id&&a.state==='walk'))d.fastForward(0.25,{renderEvery:100000});
        d.fastForward(1.5,{renderEvery:6});
        const walkers=race.features.animals.filter(a=>a.crossing===c.id&&a.state==='walk');
        if(!walkers.length)return 'the herd never walks: '+JSON.stringify(race.features.animals.map(a=>a.state));
        const expected=2*c.half/c.walk,rows=[];let checked=0;
        for(const a of walkers){
            const rig=window.__animals.feature(a.kind,a.id);
            if(!rig)return 'no rig for animal '+a.id;
            rows.push({visible:rig.group.visible,mode:rig.mode,speed:+rig.speed.toFixed(3),expected:+expected.toFixed(3)});
            if(!rig.group.visible)continue;
            if(rig.mode!=='walk')return 'a walking animal is not drawn with its walk clip: '+JSON.stringify(rows);
            if(Math.abs(rig.speed-expected)>expected*0.2)return 'the gait rate does not follow the ground speed: '+JSON.stringify(rows);
            checked++;window.__walk={kind:a.kind,id:a.id};
        }
        if(!checked)return 'no walking animal is drawn near the car: '+JSON.stringify(rows);
        return 'ok '+JSON.stringify(rows);
    }`).Str())
	pageShot("live-walk")

	ok("walk clip and feet", page.MustEval(`()=>{
        const d=AuraDriftApp.debug,A=window.__animals,rig=A.feature(window.__walk.kind,window.__walk.id);
        if(!rig)return 'the walking animal lost its rig';
        const before=A.signature(rig),b=A.bounds(rig);
        d.fastForward(0.5,{renderEvery:6});
        const moved=A.moved(before,A.signature(rig)),feet=b.low-b.ground,top=b.high-b.ground;
        const out={moved:moved,feet:+feet.toFixed(3),top:+top.toFixed(3),height:rig.meta.height};
        if(!moved)return 'the walk clip did not move the bones: '+JSON.stringify(out);
        if(feet<-0.2||feet>0.35)return 'the feet are not on the road: '+JSON.stringify(out);
        if(Math.abs(top-rig.meta.height)>rig.meta.height*0.25)return 'the model height does not match the manifest: '+JSON.stringify(out);
        return 'ok '+JSON.stringify(out);
    }`).Str())

	ok("pause", page.MustEval(`async()=>{
        const d=AuraDriftApp.debug,A=window.__animals,rig=A.feature(window.__walk.kind,window.__walk.id),frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        if(!rig)return 'the walking animal lost its rig';
        d.pause(true);
        await frame();
        const a=A.signature(rig);
        await frame();
        const b=A.signature(rig);
        d.pause(false);
        if(A.moved(a,b))return 'a paused frame advanced the mixer';
        return 'ok';
    }`).Str())

	ok("hit animal", page.MustEval(`()=>{
        const AD=AuraDriftCore,d=AuraDriftApp.debug,race=d.race(),car=race.cars[0],A=window.__animals;
        const a=race.features.animals.find(x=>x.crossing===race.features.crossings[0].id&&(x.state==='walk'||x.state==='idle'));
        const rig=A.feature(a.kind,a.id);
        if(!rig)return 'no rig for animal '+a.id;
        const before=A.signature(rig);
        car.v.x=a.x-0.4;car.v.y=a.y;car.v.z=0;car.v.airborne=false;car.v.vx=14;car.v.vy=0;car.v.psi=0;
        d.fastForward(AD.STEP*2,{renderEvery:1});
        if(a.state!=='flying')return 'driving into the animal did not hit it: '+a.state;
        d.fastForward(0.2,{renderEvery:6});
        const hit={mode:rig.mode,visible:rig.group.visible,moved:A.moved(before,A.signature(rig))};
        if(rig.mode!=='flail'||!rig.group.visible||!hit.moved)return 'a hit animal does not flail: '+JSON.stringify(hit);
        /* Hold the picture while the animal is in the air. */
        d.freeze(true);
        return 'ok '+JSON.stringify(hit);
    }`).Str())
	pageShot("live-hit")

	ok("trot back", page.MustEval(`()=>{
        const AD=AuraDriftCore,d=AuraDriftApp.debug,race=d.race(),A=window.__animals;
        d.freeze(false);
        const a=race.features.animals.find(x=>x.state==='trot'||x.state==='flying');
        const rig=a?A.feature(a.kind,a.id):null;
        if(!rig)return 'the hit animal is gone: '+JSON.stringify(race.features.animals.map(x=>x.state));
        const modes=[rig.mode];let guard=0;
        while(guard++<300&&a.state!=='idle'&&a.state!=='walk'){d.fastForward(AD.STEP*6,{renderEvery:6});if(modes[modes.length-1]!==rig.mode)modes.push(rig.mode);}
        if(modes.join('>')!=='flail>trot>idle'&&modes.join('>')!=='flail>trot>walk')return 'the animal did not trot back: '+modes.join('>');
        return 'ok '+JSON.stringify({modes:modes.join('>')});
    }`).Str())

	ok("cow projectile", page.MustEval(`()=>{
        const d=AuraDriftApp.debug;
        window.__phase='pool';
        d.give('cow');d.fire();
        d.fastForward(0.35,{renderEvery:6});
        const fly=window.__animals.pool().find(r=>r.kind==='cow'&&r.seed===3);
        if(!fly)return 'the cow projectile has no rig: '+window.__animals.pool().length;
        if(fly.mode!=='flail'||!fly.group.visible)return 'the cow projectile does not flail: '+fly.mode+' visible '+fly.group.visible;
        /* Hold the picture while the cow is in the air. */
        d.freeze(true);
        return 'ok '+JSON.stringify({projectiles:d.race().projectiles.filter(p=>p.type==='cow').length,mode:fly.mode});
    }`).Str())
	pageShot("live-cow-flight")

	ok("cow trot-off", page.MustEval(`()=>{
        const AD=AuraDriftCore,d=AuraDriftApp.debug;
        d.freeze(false);
        let trot=false,idle=false,guard=0;
        while(guard++<200&&!idle){
            d.fastForward(AD.STEP*6,{renderEvery:6});
            const b=window.__animals.pool().find(r=>r.kind==='cow'&&r.seed===9);
            if(!b)continue;
            if(b.mode==='trot')trot=true;
            if(trot&&b.mode==='idle')idle=true;
        }
        if(!trot)return 'the landed cow does not trot off';
        if(!idle)return 'the cow does not come to rest';
        d.freeze(true);
        return 'ok '+JSON.stringify({trot:trot,idle:idle});
    }`).Str())

	/* ---- every kind up close, through a probe renderer on its own canvas ---------------------------- */
	for _, item := range []struct{ track, kind string }{
		{"alpenpass", "cow"}, {"wald-rallye", "sheep"}, {"wuesten-canyon", "llama"}, {"gletscherpass", "penguin"}, {"neon-hafen", "crab"},
	} {
		result := page.MustEval(`async (id)=>{
            const AD=AuraDriftCore,A=window.__animals;
            const track=AD.buildTrack(AD.trackById(id));
            const race=AD.createRace({track:track,mode:'quick',opponents:0,weapons:false});
            const fs=race.features,c=fs.crossings[0],car=race.cars[0];
            if(!c||!fs.animals.length)return 'no animal crossing on '+id;
            const at=AD.pointAt(track,c.s-25);
            car.v.x=at.x;car.v.y=at.y;car.v.psi=Math.atan2(at.ty,at.tx);
            window.__phase='stage';window.__sink=[];
            if(AD.assets&&typeof AD.assets.loadBiome==='function')await AD.assets.loadBiome(track.biomeId).catch(()=>null);
            const canvas=document.createElement('canvas');canvas.id='animal-probe';
            canvas.style.cssText='position:fixed;inset:0;width:960px;height:640px;z-index:999999';document.body.append(canvas);
            const r=AD.createRenderer3D(canvas,{quality:'low'},window.t);
            r.setQuality('low');r.resize(...window.__probeSize);
            r.setTrack(track,race);
            if(typeof r.sceneReady==='function')await Promise.resolve(r.sceneReady()).catch(()=>null);
            /* The first quarter of the first walk of the herd. */
            race.time=((c.walk*0.25-c.phase)%c.period+c.period)%c.period;
            AD.updateFeatures(race,fs,AD.STEP);
            const a=fs.animals.find(x=>x.crossing===c.id&&x.state==='walk')||fs.animals[0];
            const pose={eye:[at.x,3,at.y],target:[c.x,1,c.y],fov:40,roll:0};
            let rig=null;
            /* The camera walks with the animal, so every frame keeps it in the middle of the picture. */
            const follow=()=>{
                if(!rig)return;
                const h=rig.meta.height,fwd=[Math.cos(a.psi),Math.sin(a.psi)],side=[-fwd[1],fwd[0]],g=rig.group.position.y;
                pose.eye=[a.x+fwd[0]*h*1.5+side[0]*h*2.4,g+h*1.05,a.y+fwd[1]*h*1.5+side[1]*h*2.4];
                pose.target=[a.x,g+h*0.45,a.y];
            };
            const frame=dt=>{race.time+=dt;AD.updateFeatures(race,fs,dt);follow();r.render(race,pose,dt,false);};
            /* Late models swap stand-ins and rebuild the stage: let that pass before the walk is measured. */
            for(let i=0;i<23;i++)frame(1/20);
            frame(1/60);
            rig=A.feature(a.kind,a.id);
            if(!rig)return 'no rig for the herd of '+id+': '+JSON.stringify(A.live().map(x=>x.kind+':'+x.seed));
            const before=A.signature(rig);
            for(let i=0;i<15;i++)frame(1/20);
            rig=A.feature(a.kind,a.id)||rig;
            window.__probe={r:r,race:race,fs:fs,c:c,a:a,pose:pose,frame:frame,follow:follow,canvas:canvas};
            const expected=2*c.half/c.walk,b=A.bounds(rig),feet=b.low-b.ground,top=b.high-b.ground;
            const herd=A.live().filter(x=>x.kind===a.kind),m0=A.mesh(herd[0]),m1=herd[1]?A.mesh(herd[1]):null;
            /* The head of a quadruped leads the body in the direction the simulation walks it. */
            const cut=b.high-(b.high-b.low)*0.12,fwd=[Math.cos(a.psi),Math.sin(a.psi)];let hx=0,hz=0,hn=0;
            for(const p of b.points)if(p[1]>cut){hx+=p[0];hz+=p[2];hn++;}
            const ahead=hn?((hx/hn-a.x)*fwd[0]+(hz/hn-a.y)*fwd[1]):0;
            const out={kind:a.kind,herd:herd.length,animals:fs.animals.length,mode:rig.mode,visible:rig.group.visible,speed:+rig.speed.toFixed(3),expected:+expected.toFixed(3),feet:+feet.toFixed(3),top:+top.toFixed(3),height:rig.meta.height,moved:A.moved(before,A.signature(rig)),ahead:+ahead.toFixed(3),culled:A.mesh(rig).frustumCulled};
            if(herd.length!==fs.animals.length)return 'the herd is not fully rigged: '+JSON.stringify(out);
            if(m1&&(m0.skeleton===m1.skeleton||m0.skeleton.bones[0]===m1.skeleton.bones[0]||m0.geometry!==m1.geometry))return 'the herd must share geometry and own independent skeletons: '+JSON.stringify(out);
            if(!rig.group.visible||rig.mode!=='walk')return 'the walking animal is not drawn with its walk clip: '+JSON.stringify(out);
            if(!out.moved)return 'the walk clip did not move the bones: '+JSON.stringify(out);
            if(Math.abs(rig.speed-expected)>expected*0.2)return 'the gait rate does not follow the ground speed: '+JSON.stringify(out);
            if(feet<-0.2||feet>0.35)return 'the feet are not on the road: '+JSON.stringify(out);
            if(Math.abs(top-rig.meta.height)>rig.meta.height*0.25)return 'the model height does not match the manifest: '+JSON.stringify(out);
            if(out.culled)return 'the skinned mesh is culled by its rest box: '+JSON.stringify(out);
            return 'ok '+JSON.stringify(out);
        }`, item.track).Str()
		if !strings.Contains(result, "\"kind\":\""+item.kind+"\"") {
			t.Fatal(item.track + " herd: " + result)
		}
		ok(item.kind+" walk", result)
		probeShot(item.kind + "-walk")

		ok(item.kind+" idle", page.MustEval(`()=>{
            const AD=AuraDriftCore,A=window.__animals,P=window.__probe,c=P.c,a=P.a;
            /* The start of the first waiting phase. The simulation time stands still while the idle clip plays. */
            P.race.time=((c.walk+0.15-c.phase-a.index*0.3)%c.period+c.period)%c.period;
            AD.updateFeatures(P.race,P.fs,AD.STEP);
            let rig=A.feature(a.kind,a.id);
            if(!rig)return 'the waiting animal lost its rig';
            rig.speed=0;
            for(let i=0;i<15;i++){P.follow();P.r.render(P.race,P.pose,1/20,false);}
            rig=A.feature(a.kind,a.id);
            const b=A.bounds(rig),feet=b.low-b.ground;
            const out={mode:rig.mode,visible:rig.group.visible,feet:+feet.toFixed(3),top:+(b.high-b.ground).toFixed(3)};
            if(rig.mode!=='idle')return 'the waiting animal is not drawn with its idle clip: '+JSON.stringify(out);
            if(feet<-0.2||feet>0.35)return 'the feet are not on the road: '+JSON.stringify(out);
            return 'ok '+JSON.stringify(out);
        }`).Str())
		probeShot(item.kind + "-idle")

		ok(item.kind+" shadows", page.MustEval(`()=>{
            const A=window.__animals,P=window.__probe;
            P.r.setQuality('high');
            P.frame(1/60);P.frame(1/60);
            const rig=A.feature(P.a.kind,P.a.id);
            if(!rig)return 'the animal lost its rig';
            const m=A.mesh(rig),vis=P.fs.animals.filter(a=>{const r=A.feature(a.kind,a.id);return r&&r.group.visible;}).length;
            const out={cast:m.castShadow,receive:m.receiveShadow,visible:vis,animals:P.fs.animals.length};
            if(!m.castShadow)return 'the high tier does not cast the animal shadow: '+JSON.stringify(out);
            return 'ok '+JSON.stringify(out);
        }`).Str())
		probeShot(item.kind + "-shadows")

		if result := page.MustEval(`()=>{const P=window.__probe;P.r.dispose();P.canvas.remove();window.__probe=null;return 'ok';}`).Str(); result != "ok" {
			t.Fatal(item.track + " probe teardown: " + result)
		}
	}

	/* ---- the cow projectile and its trot-off up close -------------------------------------------------- */
	ok("cow in flight", page.MustEval(`async()=>{
        const AD=AuraDriftCore;
        const track=AD.buildTrack(AD.trackById('alpenpass'));
        const race=AD.createRace({track:track,mode:'quick',opponents:0,weapons:true});
        const c=race.features.crossings[0],car=race.cars[0],at=AD.pointAt(track,c.s-140);
        car.v.x=at.x;car.v.y=at.y;car.v.psi=Math.atan2(at.ty,at.tx);
        for(let i=0;i<Math.round(4/AD.STEP);i++)AD.stepRace(race,AD.STEP);
        race.events.length=0;
        window.__phase='stage';window.__sink=[];
        const canvas=document.createElement('canvas');canvas.id='animal-probe';
        canvas.style.cssText='position:fixed;inset:0;width:960px;height:640px;z-index:999999';document.body.append(canvas);
        const r=AD.createRenderer3D(canvas,{quality:'low'},window.t);
        r.setQuality('low');r.resize(...window.__probeSize);
        r.setTrack(track,race);
        if(typeof r.sceneReady==='function')await Promise.resolve(r.sceneReady()).catch(()=>null);
        const pose={eye:[at.x,3,at.y],target:[c.x,1,c.y],fov:40,roll:0};
        const step=()=>{AD.stepRace(race,AD.STEP);for(const e of race.events)r.event(e,race);race.events.length=0;};
        const shoot=()=>{
            const p=race.projectiles.find(x=>x.type==='cow');
            if(!p)return false;
            const y=(AD.roadHeight?AD.roadHeight(track,p.x,p.y):0)+(p.z||0),side=[-Math.sin(p.psi),Math.cos(p.psi)];
            pose.eye=[p.x+side[0]*10,y+0.4,p.y+side[1]*10];pose.target=[p.x,y+1.3,p.y];
            return true;
        };
        for(let i=0;i<10;i++){step();r.render(race,pose,AD.STEP,false);}
        window.__phase='pool';
        AD.giveWeapon(race,car,'cow');car.weaponLock=0;AD.fireWeapon(race,car);
        let flying=true;
        for(let i=0;i<Math.round(0.6/AD.STEP)&&flying;i++){
            step();flying=shoot();
            if((i+1)%6===0)r.render(race,pose,6*AD.STEP,false);
        }
        const fly=window.__animals.pool().find(x=>x.kind==='cow'&&x.seed===3);
        window.__probe={r:r,race:race,canvas:canvas,pose:pose,step:step};
        const out={state:race.state,projectiles:race.projectiles.filter(p=>p.type==='cow').length,mode:fly&&fly.mode,visible:fly&&fly.group.visible};
        if(!fly||fly.mode!=='flail'||!fly.group.visible)return 'the flying cow is not the rigged model: '+JSON.stringify(out);
        return 'ok '+JSON.stringify(out);
    }`).Str())
	probeShot("cow-projectile")

	ok("cow trot-off up close", page.MustEval(`()=>{
        const AD=AuraDriftCore,P=window.__probe,race=P.race;
        /* The cow lands; half a second later it trots to the road edge. */
        let guard=0;
        while(guard++<400&&race.projectiles.some(p=>p.type==='cow'))P.step();
        let cow=null;
        for(let i=0;i<Math.round(0.9/AD.STEP);i++){
            P.step();
            if(!cow)cow=window.__animals.pool().find(x=>x.kind==='cow'&&x.seed===9);
            if(cow){const g=cow.group.position;P.pose.eye=[g.x+6,g.y+2.4,g.z+6];P.pose.target=[g.x,g.y+1.2,g.z];}
            if((i+1)%6===0)P.r.render(race,P.pose,6*AD.STEP,false);
        }
        if(!cow)return 'the landed cow has no rig: '+JSON.stringify(window.__animals.pool().map(x=>x.kind+':'+x.seed));
        const out={mode:cow.mode,visible:cow.group.visible,scale:+cow.group.scale.x.toFixed(2)};
        if(cow.mode!=='trot'||!cow.group.visible)return 'the landed cow does not trot: '+JSON.stringify(out);
        return 'ok '+JSON.stringify(out);
    }`).Str())
	probeShot("cow-trot-off")
	if result := page.MustEval(`()=>{const P=window.__probe;P.r.dispose();P.canvas.remove();window.__probe=null;return 'ok';}`).Str(); result != "ok" {
		t.Fatal("projectile probe teardown: " + result)
	}

	/* ---- a stage built before the pack arrived keeps the node models, then swaps -------------------- */
	ok("late pack", page.MustEval(`async (id)=>{
        const AD=AuraDriftCore,stats=AD.assets.stats,rigOf=AD.assets.animalRig;
        const track=AD.buildTrack(AD.trackById(id));
        const race=AD.createRace({track:track,mode:'quick',opponents:0,weapons:false});
        const fs=race.features,c=fs.crossings[0],car=race.cars[0],at=AD.pointAt(track,c.s-25);
        car.v.x=at.x;car.v.y=at.y;car.v.psi=Math.atan2(at.ty,at.tx);
        race.time=((c.walk*0.5-c.phase)%c.period+c.period)%c.period;AD.updateFeatures(race,fs,AD.STEP);
        const canvas=document.createElement('canvas');canvas.id='animal-probe';
        canvas.style.cssText='position:fixed;inset:0;width:960px;height:640px;z-index:999999';document.body.append(canvas);
        const r=AD.createRenderer3D(canvas,{quality:'low'},window.t);
        r.setQuality('low');r.resize(...window.__probeSize);
        const pose={eye:[at.x,3,at.y],target:[c.x,1,c.y],fov:45,roll:0};
        window.__phase='stage';window.__sink=[];
        let before=-1,skinned=-1;
        try{
            /* Without the pack the stage is built with the node models of animals.glb. */
            AD.assets.stats=()=>Object.assign(stats(),{rigged:0});
            AD.assets.animalRig=()=>null;
            r.setTrack(track,race);
            if(typeof r.sceneReady==='function')await Promise.resolve(r.sceneReady()).catch(()=>null);
            for(let i=0;i<10;i++)r.render(race,pose,1/60,false);
            before=window.__sink.length;
            /* The pack arrives: the next check of the stage replaces the node models. */
            AD.assets.stats=stats;AD.assets.animalRig=rigOf;
            for(let i=0;i<45;i++)r.render(race,pose,1/60,false);
            skinned=window.__animals.live().filter(x=>x.mixer).length;
        }finally{AD.assets.stats=stats;AD.assets.animalRig=rigOf;r.dispose();canvas.remove();}
        const out={nodeModels:before,rigged:skinned,animals:fs.animals.length};
        if(before!==0)return 'the node models were not used while the pack was missing: '+JSON.stringify(out);
        if(skinned!==fs.animals.length)return 'the late pack did not replace the node models: '+JSON.stringify(out);
        return 'ok '+JSON.stringify(out);
    }`, "wald-rallye").Str())

	auraDriftNoErrors(t, page)
	if artifacts != "" {
		if err := os.WriteFile(filepath.Join(artifacts, "checks.txt"), []byte("Live race integration on alpenpass (cow); five kinds up close through a probe renderer; skinned models with their own clips; feet on the road; hit animal flails and trots back; cow projectile and trot-off; pause; high-tier shadows; node models until the pack arrives.\n"), 0644); err != nil {
			t.Fatal(err)
		}
		t.Log("Animal render artifacts: ", artifacts)
	}
}
