package sema

// mediaProc reports whether p is declared in the media prelude module
// (@prelude/media.bas): ImagePixels, SetImagePixels, Polygon, FillPolygon,
// MicSamples and SoundSamples. Threads and QB files may not use them.
func (c *checker) mediaProc(p *Proc) bool {
	return p != nil && p.Module.isPrelude() && p.Module.Name == "media"
}
