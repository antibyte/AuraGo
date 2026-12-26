package ui

import (
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

func TestDesktopAuraDriftRoadsideBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	for _, tc := range []struct{ renderer, omit string }{{"three", ""}, {"canvas2d", "aura-drift-render3d.js"}} {
		t.Run(tc.renderer, func(t *testing.T) {
			// The many race restarts need more than the shared 3-minute budget on CI.
			page := auraDriftFixtureWithout(t, tc.omit).CancelTimeout().Timeout(6 * time.Minute)
			if tc.renderer == "three" {
				requireWebGL2(t, page)
			}
			reduced := tc.renderer == "canvas2d"
			if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(page); err != nil {
				t.Fatal(err)
			}
			settings := map[string]interface{}{"quality": "low", "voice": false, "reducedMotion": reduced}
			auraDriftReopen(page, settings, "")
			artifacts := auraDriftArtifactDir(t, "trackside-"+tc.renderer)
			const setup = `async () => {
				const d = AuraDriftApp.debug, AD = AuraDriftCore;
				aurora.state.bootstrap.settings['windows.animations'] = true;
				aurora.applyDesktopSettings();
				const pose = AD.roadsidePose;
				window.sawSalute = false;
				AD.roadsidePose = (part, site, time, out, cheerAt, reaction) => {
					pose(part, site, time, out, cheerAt, reaction);
					if (cheerAt !== undefined && out.z > pose(part, site, time, {}, undefined, reaction).z + .2) window.sawSalute = true;
					return out;
				};
				const draw = AD.drawRoadside, paint = AD.paintPuddle;
				window.seenShows = new Set(); window.poolFrames = 0;
				AD.drawRoadside = function(c, show, ...rest) { seenShows.add(show.story); return draw(c, show, ...rest); };
				AD.paintPuddle = function(c) { poolFrames++; return paint(c); };
				await d.start({ mode: 'drift_attack', trackId: 'alpenpass', seed: 42 });
				d.fastForward(10, {renderEvery: 1200}); d.freeze(true);
			}`
			const inspect = `(kind, renderer) => {
				const AD = AuraDriftCore, d = AuraDriftApp.debug, track = d.race().track;
				if (AuraDriftApp.stats()[0].renderer.kind !== renderer) throw Error('Wrong active renderer');
				const show = AD.roadsideScenes(track, AD.readFinishes()).find(o => o.story === kind);
				const pool = track.puddles.find(p => p.permanent), spot = kind === 'water' ? pool : show.site;
				d.warp((spot.s - (kind === 'water' ? 14 : 26)) / track.length);
				seenShows.clear(); window.poolFrames = 0;
				d.fastForward(.25, {renderEvery: 30});
				if (renderer === 'canvas2d') {
					if (kind === 'water' ? !poolFrames : !seenShows.has(kind)) throw Error('Missing Canvas drawing: ' + kind);
					return;
				}
				const {scene, camera, T} = d.three();
				const mesh = scene.getObjectByName(kind === 'water' ? 'standing-water' : 'roadside-' + kind);
				if (!mesh || !mesh.visible) throw Error('Missing live 3D scene: ' + kind);
				if (kind === 'water') {
					if (mesh.position.x !== pool.x || mesh.position.z !== pool.y || !mesh.material.map) throw Error('Water footprint mismatch');
				} else {
					if (mesh.children.length !== show.parts.length) throw Error('Missing members of the cast');
					for (const actor of mesh.children) if (!actor.getObjectByProperty('isMesh', true)) throw Error('Empty actor');
				}
				const p = new T.Box3().setFromObject(mesh).getCenter(new T.Vector3()).project(camera);
				if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || p.z < -1 || p.z > 1) throw Error(kind + ' outside the driving view: ' + p.toArray());
			}`
			capture := func(kind string) {
				t.Helper()
				page.MustEval(inspect, kind, tc.renderer)
				if artifacts != "" {
					page.MustElement(".agdrift-root").MustScreenshot(filepath.Join(artifacts, kind+".png"))
				}
			}
			page.MustEval(setup)
			capture("duck-parade")
			capture("podium")
			auraDriftKeyDown(t, page, input.KeyH)
			auraDriftKeyUp(t, page, input.KeyH)
			page.MustEval(`() => AuraDriftApp.debug.fastForward(.6, {renderEvery:12})`)
			if page.MustEval(`() => window.sawSalute`).Bool() == reduced {
				t.Fatal("Unexpected spectator response to the horn")
			}
			page.MustEval(`() => {
				const AD = AuraDriftCore, d = AuraDriftApp.debug, track = d.race().track;
				const s = 936; // a meadow verge on the left
				d.warp((s - 18) / track.length);
				const car = d.race().cars[0].v, road = AD.pointAt(track, s - 18);
				car.x -= road.nx * 4; car.y -= road.ny * 4;
				d.fastForward(.25, {renderEvery:30});
			}`)
			if artifacts != "" {
				page.MustElement(".agdrift-root").MustScreenshot(filepath.Join(artifacts, "meadow.png"))
			}
			capture("water")
			page.MustEval(`async () => {
				const d = AuraDriftApp.debug;
				const start = () => d.start({mode:'drift_attack', trackId:'alpenpass', seed:42});
				await start();
				if (AuraDriftCore.readFinishes() !== 0) throw Error('Restart counted as a finish');
				d.fastForward(100, {renderEvery:100000});
				if (!d.view().results || AuraDriftCore.readFinishes() !== 1) throw Error('Missing first finish');
				await start(); d.fastForward(10, {renderEvery:1200}); d.freeze(true);
			}`)
			capture("gnome-parade")
			page.MustEval(`() => {
				const d = AuraDriftApp.debug;
				d.fastForward(100, {renderEvery:100000});
				if (!d.view().results || AuraDriftCore.readFinishes() !== 2) throw Error('Missing second finish');
			}`)
			auraDriftReopen(page, settings, "")
			page.MustEval(setup)
			capture("taxi")
			capture("duck-tower")
			page.MustEval(`async () => {
				const d = AuraDriftApp.debug;
				await d.start({mode:'drift_attack', trackId:'neon-hafen', seed:42});
				d.fastForward(10, {renderEvery:1200}); d.freeze(true);
			}`)
			capture("duck-juggler")
			auraDriftNoErrors(t, page)
		})
	}
}

func TestDesktopAuraDriftTracksideReactionsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	for _, tc := range []struct {
		name, omit string
		reduced    bool
	}{{"three", "", false}, {"canvas", "aura-drift-render3d.js", false}, {"still", "aura-drift-render3d.js", true}} {
		t.Run(tc.name, func(t *testing.T) {
			page := auraDriftFixtureWithout(t, tc.omit)
			if tc.omit == "" {
				requireWebGL2(t, page)
			}
			if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(page); err != nil {
				t.Fatal(err)
			}
			auraDriftReopen(page, map[string]interface{}{"quality": "low", "voice": false, "reducedMotion": tc.reduced}, "")
			page.MustEval(`async () => {
				const d = AuraDriftApp.debug, AD = AuraDriftCore;
				aurora.state.bootstrap.settings['windows.animations'] = true; aurora.applyDesktopSettings();
				await d.start({mode:'drift_attack',trackId:'neon-hafen',seed:42});
				d.freeze(true); d.fastForward(9, {renderEvery:1080});
				const race = d.race(), site = AD.roadsideSites(race.track)[0], v = race.cars[0].v;
				const watch = AD.watchRoadside, pulse = AD.roadsidePulse;
				let stands = [];
				AD.watchRoadside = (race, shows, seats) => { stands = seats || []; watch(race, shows, seats); };
				window.seatsMoved = false;
				AD.roadsidePulse = (cue, time, delay) => {
					const amount = pulse(cue, time, delay);
					if (amount > .2 && stands.some(s => s.reaction === cue)) window.seatsMoved = true;
					return amount;
				};
				window.driftByStand = () => {
					const stand = stands.find(s => AD.sampleTrack(race.track, s.x, s.y).s < 160);
					if (!stand) throw Error('No spectator stand on the start straight');
					const s = AD.sampleTrack(race.track, stand.x, stand.y).s;
					d.warp((s-22)/race.track.length); v.vx = 32; v.vy = 12;
					d.fastForward(.4, {renderEvery:4});
					if (!window.seatsMoved) throw Error('Grandstand crowd did not move');
				};
				const pose = AD.roadsidePose;
				window.seenReactions = new Set();
				AD.roadsidePose = function(part, site, time, out, cheer, reaction) {
					pose(part, site, time, out, cheer, reaction);
					if (reaction && part.model === 'crab') {
						const base = pose(part, site, time, {}, cheer);
						if (Math.hypot(out.y-base.y, out.z-base.z, out.lean-base.lean) > .15) seenReactions.add(reaction.kind);
					}
					return out;
				};
				window.drivePastCrowd = kind => {
					const s = site.s - 22, p = AD.pointAt(race.track, s);
					d.warp(s / race.track.length);
					const offset = kind === 'drift' ? 0 : site.side * (p.halfWidth + (kind === 'bump' ? .1 : -2));
					Object.assign(v,{x:p.x+p.nx*offset, y:p.y+p.ny*offset, vx:32, vy:kind==='drift' ? 12 : kind==='bump' ? site.side*7 : 0});
					d.fastForward(.4, {renderEvery:4});
				};
			}`)
			for _, kind := range []string{"pass", "drift", "bump"} {
				page.MustEval(`kind => drivePastCrowd(kind)`, kind)
				if page.MustEval(`kind => seenReactions.has(kind)`, kind).Bool() == tc.reduced {
					t.Fatalf("unexpected %s reaction with reduced motion %v", kind, tc.reduced)
				}
			}
			if dir := auraDriftArtifactDir(t, "harbour-reaction-"+tc.name); dir != "" {
				page.MustElement(".agdrift-root").MustScreenshot(filepath.Join(dir, "bump.png"))
			}
			if !tc.reduced {
				page.MustEval(`() => driftByStand()`)
			}
			auraDriftNoErrors(t, page)
		})
	}
}

func TestDesktopAuraDriftExtrasBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	for _, tc := range []struct{ renderer, omit string }{{"three", ""}, {"canvas2d", "aura-drift-render3d.js"}} {
		t.Run(tc.renderer, func(t *testing.T) {
			page := auraDriftFixtureWithout(t, tc.omit)
			if tc.renderer == "three" {
				requireWebGL2(t, page)
			}
			auraDriftReopen(page, map[string]interface{}{"quality": "low", "voice": false}, "")
			page.MustEval(`async () => {
				const d = AuraDriftApp.debug, AD = AuraDriftCore;
				await d.start({mode:'quick', trackId:'alpenpass', seed:42});
				d.freeze(true); d.fastForward(4, {renderEvery:240}); d.setCamera('chase');
				window.seenDecals = new Set();
				for (const name of ['paintSuperPad', 'paintGift']) {
					const draw = AD[name];
					AD[name] = function(c) { seenDecals.add(name); return draw(c); };
				}
			}`)
			artifacts := auraDriftArtifactDir(t, "extras-"+tc.renderer)
			for _, feature := range []string{"super_pad", "gift"} {
				page.MustEval(`(kind, renderer) => {
					const d = AuraDriftApp.debug, r = d.race(), pad = kind === 'super_pad';
					const f = pad ? r.features.pads.find(p => p.superTurbo) : r.features.crates.find(c => c.gift);
					d.warp((f.s - 18) / r.track.length); r.cars[0].v.vx = 0; seenDecals.clear();
					d.fastForward(.25, {renderEvery:15});
					if (AuraDriftApp.stats()[0].renderer.kind !== renderer) throw Error('Unexpected renderer');
					if (renderer === 'canvas2d') {
						if (!seenDecals.has(pad ? 'paintSuperPad' : 'paintGift')) throw Error('Missing visible decal: ' + kind);
					} else {
						/* aura-drift-pickups.js draws every pad in one instanced mesh; aPad.z marks the super pads. */
						const {scene, camera, T} = d.three(), mesh = scene.getObjectByName('pickups')?.getObjectByName(pad ? 'boost_pad' : 'gift');
						if (!mesh?.isInstancedMesh || !mesh.count) throw Error('Missing model of ' + kind);
						if (pad && mesh.geometry.attributes.aPad.getZ(r.features.pads.indexOf(f)) !== 1) throw Error('The super pad is drawn as a plain pad');
						const pos = new T.Vector3(f.x, pad ? .06 : 1.8, f.y).project(camera);
						if (Math.abs(pos.x) > 1 || Math.abs(pos.y) > 1 || Math.abs(pos.z) > 1) throw Error(kind + ' outside the driving view');
					}
				}`, feature, tc.renderer)
				if artifacts != "" {
					page.MustElement(".agdrift-root").MustScreenshot(filepath.Join(artifacts, feature+".png"))
				}
				page.MustEval(`kind => {
					const d = AuraDriftApp.debug, r = d.race(), car = r.cars[0], pad = kind === 'super_pad';
					const f = pad ? r.features.pads.find(p => p.superTurbo) : r.features.crates.find(c => c.gift);
					d.give('popcorn');
					Object.assign(car.v, {x:f.x, y:f.y, vx:20, vy:0, r:0, damage:60, nitro:.1, shield:0, overdrive:0});
					if (pad) car.v.psi = f.psi;
					d.fastForward(.025, {renderEvery:1});
					if (pad && !(car.v.vx > 32 && car.v.burstPower > 3)) throw Error('No super turbo impulse');
					if (!pad && !(car.v.shield > 3 || car.v.damage < 30 || car.v.nitro > .95)) throw Error('No instant bonus');
					if (car.weapon !== 'popcorn' || car.ammo !== 2) throw Error('Pickup displaced the held weapon');
				}`, feature)
			}
			page.MustEval(`() => {
				const d = AuraDriftApp.debug, r = d.race(), car = r.cars[0], rival = r.cars[1];
				for (const other of r.cars.slice(2)) other.v.x += 300;
				Object.assign(rival.v, {x:car.v.x + 10 * Math.cos(car.v.psi), y:car.v.y + 10 * Math.sin(car.v.psi), airborne:false, shield:0, cloak:0});
				d.fire(); d.fastForward(.1, {renderEvery:3});
				if (!rival.v.airborne || car.ammo !== 1) throw Error('Popcorn missed the rival');
				d.give('bubblegum'); d.fire(); d.fastForward(.1, {renderEvery:3});
				if (!r.hazards.some(h => h.type === 'bubblegum')) throw Error('No bubblegum on the road');
			}`)
			auraDriftNoErrors(t, page)
		})
	}
}

func TestDesktopAuraDriftHandlingReplayBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := auraDriftFixtureWithout(t, "aura-drift-render3d.js")
	settings := map[string]interface{}{"showGhost": true, "voice": false}
	auraDriftReopen(page, settings, "")
	page.MustEval(`() => AuraDriftCore.saveBests({alpenpass:{time:1, carId:'tundra', tape:[0,1]}}, false)`)
	auraDriftReopen(page, settings, "")
	page.MustEval(`async () => {
		const d = AuraDriftApp.debug, AD = AuraDriftCore;
		const start = () => d.start({mode:'time_trial', trackId:'alpenpass', carId:'vektor'});
		await start();
		if (d.race().ghost) throw Error('Legacy input tape played with new handling');
		d.freeze(true); d.autopilot(true, {skill:1, ramps:false});
		d.fastForward(340, {renderEvery:100000});
		const best = AD.loadBests(true).alpenpass;
		if (best.time !== 1 || best.carId !== 'tundra' || best.handling !== AD.GHOST_HANDLING ||
			best.ghostCarId !== 'vektor' || !(best.ghostTime > 1) || !AD.decodeTape(best.tape).length)
			throw Error('Historical record or new ghost missing');
		d.autopilot(false); await start();
		if (!d.race().ghost || d.race().ghost.v.car.id !== 'vektor') throw Error('Compatible ghost did not reload');
	}`)
	auraDriftNoErrors(t, page)
}
