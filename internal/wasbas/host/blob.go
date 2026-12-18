package host

import "math"

// Media blobs (plan C5). A blob is a String whose UTF-16 units carry a
// serialized array. An i32 is 2 units, low first; an f64 is 4 units, low first;
// an f32 travels as its i32 bit pattern.
//
//	pixels Integer(,)  rank 2, (0,h), (0,w), then h*w i32 row-major
//	samples Single()   rank 1, (0,n), then n f32 bits
//	points Vec2()      rank 1, (lb,n), then per point X f64 and Y f64

// maxBlobCount is the largest element count a reader accepts.
const maxBlobCount = 1 << 24

func putI32(u []uint16, v int32) []uint16 {
	x := uint32(v)
	return append(u, uint16(x), uint16(x>>16))
}

func getI32(u []uint16, at int) int32 {
	return int32(uint32(u[at]) | uint32(u[at+1])<<16)
}

func getF64(u []uint16, at int) float64 {
	b := uint64(u[at]) | uint64(u[at+1])<<16 | uint64(u[at+2])<<32 | uint64(u[at+3])<<48
	return math.Float64frombits(b)
}

// PixelsBlob serializes h rows of w pixels. pix must hold w*h values.
func PixelsBlob(w, h int, pix []int32) []uint16 {
	u := make([]uint16, 0, 10+2*len(pix))
	u = putI32(u, 2)
	u = putI32(u, 0)
	u = putI32(u, int32(h))
	u = putI32(u, 0)
	u = putI32(u, int32(w))
	for _, v := range pix {
		u = putI32(u, v)
	}
	return u
}

// SamplesBlob serializes a Single() array with lower bound 0.
func SamplesBlob(s []float32) []uint16 {
	u := make([]uint16, 0, 6+2*len(s))
	u = putI32(u, 1)
	u = putI32(u, 0)
	u = putI32(u, int32(len(s)))
	for _, v := range s {
		u = putI32(u, int32(math.Float32bits(v)))
	}
	return u
}

// ReadPixels parses a pixels blob. It rejects a wrong rank, a negative length,
// a lower bound other than 0, a total length that differs from the header and
// more than 2^24 pixels. With wantW and wantH both non-negative the header must
// also match that size; the check runs before the pixels are allocated.
func ReadPixels(u []uint16, wantW, wantH int) (w, h int, pix []int32, ok bool) {
	if len(u) < 10 || getI32(u, 0) != 2 || getI32(u, 2) != 0 || getI32(u, 6) != 0 {
		return 0, 0, nil, false
	}
	hh, ww := int64(getI32(u, 4)), int64(getI32(u, 8))
	if hh < 0 || ww < 0 || hh*ww > maxBlobCount || int64(len(u)) != 10+2*hh*ww {
		return 0, 0, nil, false
	}
	if wantW >= 0 && (ww != int64(wantW) || hh != int64(wantH)) {
		return 0, 0, nil, false
	}
	pix = make([]int32, hh*ww)
	for i := range pix {
		pix[i] = getI32(u, 10+2*i)
	}
	return int(ww), int(hh), pix, true
}

// ReadPoints parses a points blob into x0, y0, x1, y1, ... The lower bound may
// be anything. A blob with more than maxPoints points is rejected before
// anything is allocated (maxPoints below 0 means no limit beyond maxBlobCount).
func ReadPoints(u []uint16, maxPoints int) (xy []float64, ok bool) {
	if len(u) < 6 || getI32(u, 0) != 1 {
		return nil, false
	}
	n := int64(getI32(u, 4))
	if n < 0 || n > maxBlobCount || int64(len(u)) != 6+8*n {
		return nil, false
	}
	if maxPoints >= 0 && n > int64(maxPoints) {
		return nil, false
	}
	xy = make([]float64, 2*n)
	for i := range xy {
		xy[i] = getF64(u, 6+4*i)
	}
	return xy, true
}

// BlobCount returns the element count of a well-formed blob (n for a rank 1
// blob, h*w for a rank 2 blob), or -1 when it is malformed. A rank 1 blob is
// checked against the samples layout (2 units per element) or the points layout
// (8 units per element), whichever matches its length.
func BlobCount(u []uint16) int {
	if len(u) < 2 {
		return -1
	}
	switch getI32(u, 0) {
	case 1:
		if len(u) < 6 {
			return -1
		}
		n := int64(getI32(u, 4))
		if n < 0 || n > maxBlobCount {
			return -1
		}
		if int64(len(u)) == 6+2*n || int64(len(u)) == 6+8*n {
			return int(n)
		}
	case 2:
		// From the header alone: nothing is decoded or allocated.
		if len(u) < 10 || getI32(u, 2) != 0 || getI32(u, 6) != 0 {
			return -1
		}
		hh, ww := int64(getI32(u, 4)), int64(getI32(u, 8))
		if hh < 0 || ww < 0 || hh*ww > maxBlobCount || int64(len(u)) != 10+2*hh*ww {
			return -1
		}
		return int(hh * ww)
	}
	return -1
}
