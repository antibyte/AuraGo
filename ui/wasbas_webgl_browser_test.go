package ui

import (
	"os"
	"testing"
)

// The runner waits for an animation frame between RenderWorld and Flip. A pending
// text or shape batch used to hide a black canvas when the last overlay disappeared.
func TestWasBasWebGLPresentBrowser(t *testing.T) {
	page := newWebGLSmokeBrowser(t).MustPage("about:blank")
	requireWebGL2(t, page)
	// gfx2d.js comes first: it holds the particle masks the WebGL device builds its textures from.
	for _, name := range []string{"gfx2d.js", "gfx-webgl.js"} {
		src, err := os.ReadFile("js/wasbas/runtime/" + name)
		if err != nil {
			t.Fatal(err)
		}
		page.MustEval("() => {\n" + string(src) + "\n}")
	}
	page.MustEval(`async () => {
		const canvas = document.body.appendChild(document.createElement('canvas'));
		const device = WasBasRuntime.createWebGLDevice(canvas);
		device.resize(160, 90);
		const gl = device.context();
		const sample = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
		const flip = async (label, channel) => {
			await new Promise(requestAnimationFrame);
			device.present();
			sample.drawImage(canvas, 0, 0);
			const pixel = sample.getImageData(80, 45, 1, 1).data;
			const error = gl.getError();
			if (error || pixel[channel] < 240 || pixel[1 - channel] > 15) {
				throw new Error(label + ' pixel ' + pixel + ' GL error ' + error);
			}
		};
		device.beginExternal();
		const tex = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, Uint8Array.of(255, 0, 0, 255));
		device.endExternal();
		device.drawLayer(tex, 1, 1);
		device.rect(0, 0, 160, 90, 0x00ff00, true);
		await flip('overlay', 1);
		device.drawLayer(tex, 1, 1);
		await flip('layer alone', 0);
		await flip('unchanged back buffer', 0);
		device.clear(0x00ff00);
		await flip('clear alone', 1);
	}`)
}
