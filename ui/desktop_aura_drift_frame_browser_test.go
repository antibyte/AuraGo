package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/launcher"
)

// Probe just outside the beam as well as inside it. MSAA can interpolate past
// the last covered sample, and one non-finite pixel can spread through bloom.
func TestDesktopAuraDriftBeamShaderBoundsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowserWith(t, func(l *launcher.Launcher) {
		l.Delete("disable-gpu").Set("enable-unsafe-swiftshader")
	}).MustPage("about:blank")
	requireWebGL2(t, page)
	page.MustEval(`()=>{window.AuraDriftCore={};}`)
	for _, path := range []string{"js/vendor/aura-drift/three-runtime.js", "js/desktop/apps/aura-drift-fx-resources.js"} {
		page.MustEval(`source => (0, eval)(source)`, readDesktopAssetText(t, path))
	}
	page.MustEval(`() => {
		const T = AuraDriftThree, resources = AuraDriftCore.createFxResources(T);
		const renderer = new T.WebGLRenderer(), target = new T.WebGLRenderTarget(1, 1, {type:T.FloatType});
		const scene = new T.Scene(), camera = new T.Camera(), pixel = new Float32Array(4);
		const material = new T.ShaderMaterial({
			vertexShader:'uniform vec2 probe; varying vec2 vUv; void main(){vUv=probe; gl_Position=vec4(position.xy,0.0,1.0);}',
			fragmentShader:resources.BEAM_FS,
			uniforms:{probe:{value:new T.Vector2()}, uKind:{value:0}, uAlpha:{value:0.6},
				uColor:{value:new T.Color(1,1,1)}, uTime:{value:0.7}, uLen:{value:14}}
		});
		const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), material);
		scene.add(mesh);
		renderer.setRenderTarget(target);
		try {
			for (const kind of [3, 0, 1, 2]) {
				material.uniforms.uKind.value = kind;
				const probes = [[0.5, 0], [0.5, -1.001], [0.5, 1.001]];
				if (kind === 3) probes.unshift([1.001, 0]);
				for (const [x, y] of probes) {
					material.uniforms.probe.value.set(x, y);
					renderer.render(scene, camera);
					renderer.readRenderTargetPixels(target, 0, 0, 1, 1, pixel);
					const inside = x < 1 && Math.abs(y) < 1;
					if (!pixel.every(Number.isFinite) || (inside ? pixel[3] <= 0 : pixel[3] !== 0))
						throw Error('Invalid beam HDR pixel '+JSON.stringify({kind,x,y})+' rgba='+pixel);
				}
			}
			if (renderer.getContext().getError()) throw Error('Beam shader WebGL error');
		} finally {
			mesh.geometry.dispose(); material.dispose(); resources.atlas.dispose(); target.dispose(); renderer.dispose();
		}
	}`)
}

// Read the scene in the drawing task so normal canvas compositing cannot clear the test pixels.
func TestDesktopAuraDriftSteeringFrameBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	for _, quality := range []string{"high", "ultra"} {
		t.Run(quality, func(t *testing.T) {
			// Two race starts and framebuffer readbacks share a page on software GL.
			page := auraDriftFixture(t).CancelTimeout().Timeout(6 * time.Minute)
			defer page.CancelTimeout()
			requireWebGL2(t, page)
			page.MustSetViewport(960, 640, 1, false)
			auraDriftReopen(page, map[string]interface{}{"quality": quality}, "")
			for _, key := range []input.Key{input.ArrowRight, input.ArrowLeft} {
				page.MustEval(`async()=>{await AuraDriftApp.debug.start({mode:'time_trial',trackId:'alpenpass'});}`)
				auraDriftSkipCountdown(t, page)
				page.MustEval(`()=>{AuraDriftApp.debug.race().cars[0].v.vx=25;}`)
				auraDriftKeyDown(t, page, input.ArrowUp)
				auraDriftKeyDown(t, page, key)
				page.MustEval(`()=>{
            AuraDriftApp.debug.fastForward(0.5, {renderEvery:15});
            const canvas = document.querySelector('canvas.agdrift-gl'), gl = canvas.getContext('webgl2');
            const pixels = new Uint8Array(canvas.width * canvas.height * 4);
            gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
            let bright = 0;
            for (let i = 0; i < pixels.length; i += 4) if (pixels[i] + pixels[i+1] + pixels[i+2] > 64) bright++;
            const v = AuraDriftApp.debug.race().cars[0].v;
            if (Math.abs(v.steer) < 0.1 || v.slip <= 2 || bright < canvas.width * canvas.height / 8)
                throw new Error('Steering must leave the racing scene visible: '+JSON.stringify({steer:v.steer,slip:v.slip,bright}));
        }`)
				auraDriftKeyUp(t, page, key)
				auraDriftKeyUp(t, page, input.ArrowUp)
			}
			auraDriftCloseWindows(page)
			auraDriftNoErrors(t, page)
		})
	}
}
