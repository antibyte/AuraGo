package host

// DownscaleRGB converts packed 0xRRGGBB pixels (a negative value is transparent and counts as black) to
// 8-bit RGB triples. A side above max is reduced by an integer area average. It is identical to the other
// host, R.downscaleRGB in runtime/core.js (plan V4). It returns the bytes and the target size.
func DownscaleRGB(w, h int, pix []int32, max int) ([]byte, int, int) {
	if w < 1 || h < 1 || len(pix) < w*h || max < 1 {
		return nil, 0, 0
	}
	colour := func(p int32) (int, int, int) {
		if p < 0 {
			return 0, 0, 0
		}
		return int(p>>16) & 255, int(p>>8) & 255, int(p) & 255
	}
	long := w
	if h > long {
		long = h
	}
	if long <= max {
		out := make([]byte, 0, 3*w*h)
		for _, p := range pix[:w*h] {
			r, g, b := colour(p)
			out = append(out, byte(r), byte(g), byte(b))
		}
		return out, w, h
	}
	side := func(n int) int {
		if n == long {
			return max
		}
		if t := (n*max + long/2) / long; t > 1 {
			return t
		}
		return 1
	}
	tw, th := side(w), side(h)
	out := make([]byte, 0, 3*tw*th)
	for oy := 0; oy < th; oy++ {
		y0, y1 := oy*h/th, (oy+1)*h/th
		for ox := 0; ox < tw; ox++ {
			x0, x1 := ox*w/tw, (ox+1)*w/tw
			var sr, sg, sb int
			for y := y0; y < y1; y++ {
				for x := x0; x < x1; x++ {
					r, g, b := colour(pix[y*w+x])
					sr, sg, sb = sr+r, sg+g, sb+b
				}
			}
			n := (x1 - x0) * (y1 - y0)
			out = append(out, byte((sr+n/2)/n), byte((sg+n/2)/n), byte((sb+n/2)/n))
		}
	}
	return out, tw, th
}
