// Tiny integer pixel brush for original, palette-shaded game sprites.
// Colour ramps go from the shared ink through the shadow to the specular edge.
export const ink = 0x141329, white = 0xfffcde;
export const ramp = hex => [ink, ...hex.split(' ').map(value => parseInt(value, 16))];
export const steel = ramp('303152 52587a 8194b2 b6d7eb f0ffff');
export const ice = ramp('1a2864 1b51af 2086e9 59dafa dcffff');
export const gold = ramp('743222 c76517 f6a41c ffdf56 fff7b5');
export const ruby = ramp('61203e aa2433 ed3d29 ff8341 ffdfa1');
export const wood = ramp('421d30 793833 ae6241 e49757 ffd986');
export const jade = ramp('103547 106351 179557 56d65b c9ff86');
export const grape = ramp('321855 5925a5 9445dd d986fa fbe8ff');
export const leather = ramp('301e38 592c35 914c35 d28148 f6bb78');
export const night = ramp('201f3c 333357 494c72 7179a3 aabde0');
export const tau = Math.PI * 2;
export const { sin, cos, round, max, min, abs } = Math;

export class Canvas {
    constructor(width = 64, height = 64) {
        this.width = width;
        this.height = height;
        this.pixels = new Uint32Array(width * height);
        this.x = 0;
        this.y = 0;
        this.flip = false;
    }
    dot(x, y, color) {
        x = round(this.x + (this.flip ? -x : x));
        y = round(this.y + y);
        if (x < 0 || y < 0 || x >= this.width || y >= this.height)
            throw Error('Pixel outside sprite: ' + x + ', ' + y);
        this.pixels[y * this.width + x] = color;
    }
    box(x, y, w, h, color) {
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.dot(x+i, y+j, color);
    }
    line(x, y, u, v, color) {
        const n = max(1, round(max(abs(u-x), abs(v-y))));
        for (let i = 0; i <= n; i++) this.dot(x + (u-x)*i/n, y + (v-y)*i/n, color);
    }
    // Scanline polygons, including both endpoints of horizontal edges.
    poly(color, ...points) {
        let low = Infinity, high = -Infinity;
        for (let i = 1; i < points.length; i += 2) {
            low = min(low, round(points[i]));
            high = max(high, round(points[i]));
        }
        for (let y = low; y <= high; y++) {
            const xs = [];
            for (let i = 0; i < points.length; i += 2) {
                const j = (i + 2) % points.length, a = round(points[i+1]), b = round(points[j+1]);
                if ((a <= y && b > y) || (a > y && b <= y))
                    xs.push(round(points[i] + (points[j]-points[i]) * (y-a)/(b-a)));
            }
            xs.sort((a,b) => a-b);
            for (let i = 0; i < xs.length; i += 2) this.line(xs[i], y, xs[i+1], y, color);
        }
        for (let i = 0; i < points.length; i += 2) {
            const j = (i + 2) % points.length;
            this.line(points[i], points[i+1], points[j], points[j+1], color);
        }
    }
    oval(x, y, rx, ry, color) {
        for (let i = -ry; i <= ry; i++) {
            const w = Math.floor(rx * Math.sqrt(1 - (i/(ry+.35))**2) + .25);
            this.line(x-w, y+i, x+w, y+i, color);
        }
    }
    jewel(x, y, rx, ry, p) {
        this.oval(x,y,rx,ry,p[0]);
        this.oval(x,y,rx-1,ry-1,p[1]);
        if (rx > 1 && ry > 1) this.oval(x,y-1,rx-1,ry-2,p[2]);
        if (rx > 2 && ry > 2) this.oval(x-1,y-1,rx-2,ry-2,p[3]);
        if (rx > 3 && ry > 3) this.oval(x-1,y-2,rx-3,ry-3,p[4]);
        this.dot(x-round(rx*.42),y-round(ry*.5),p[5]);
    }
    panel(x, y, w, h, p) {
        this.box(x+1,y,w-2,h,ink);
        this.box(x,y+1,w,h-2,ink);
        this.box(x+1,y+1,w-2,h-2,p[1]);
        this.box(x+1,y+1,w-3,h-3,p[3]);
        this.box(x+1,y+1,w-3,1,p[4]);
        this.dot(x+1,y+1,p[5]);
        this.box(x+2,y+h-3,w-4,1,p[2]);
    }
    bone(x,y,u,v,r,p) {
        const n = max(1,round(max(abs(x-u),abs(y-v))));
        for (let pass = 0; pass <= 1; pass++) {
            for (let i = 0; i <= n; i++) {
                const cx = round(x+(u-x)*i/n), cy = round(y+(v-y)*i/n);
                this.oval(cx,cy,r-pass,r-pass,pass ? p[2] : ink);
            }
        }
        this.line(x-1,y,u-1,v,p[3]);
        this.line(x-1,y-1,round((x+u)/2)-1,round((y+v)/2)-1,p[4]);
    }
    // Apply one ink pixel to the outer contour after all limbs are posed.
    outline() {
        const {pixels:p, width:w} = this;
        for (let j = 0; j < p.length; j++) {
            if (!p[j] || p[j] === ink) continue;
            for (const k of [j-1,j+1,j-w,j+w]) if (!p[k]) p[k] = ink;
        }
    }
    rgba(left=0, top=0) {
        const bytes = Buffer.alloc(64*64*4);
        for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
            const c = this.pixels[(top+y)*this.width+left+x];
            if (c) bytes.writeUInt32BE(c*256+255, (y*64+x)*4);
        }
        return bytes;
    }
}
