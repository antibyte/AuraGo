package ui

import "testing"

// The Gallery lightbox keeps its close button in the header action row. The chat
// image viewer styles `.vd-lightbox-close` with an absolute offset, so that rule
// must stay scoped to its own content box: otherwise the Gallery close button
// leaves the bar and is clipped at the viewport edge.
func TestDesktopGalleryLightboxCloseButtonStaysInTheHeaderRowBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(galleryMetadataBrowserOrigin(t))
	defer page.MustClose()
	page.MustSetViewport(1400, 960, 1, false)
	page.MustWaitLoad()
	page.MustEval(`()=>GalleryLightbox.open({items:[{path:'Photos/row.png',name:'row.png',web_path:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="teal"/></svg>'),media_kind:'image'}],context:{animationsEnabled:false}})`)

	for _, width := range []int{1400, 1000, 600} {
		page.MustSetViewport(width, 900, 1, false)
		waitForJSBool(t, page, `()=>{const bar=document.querySelector('.vd-lightbox-bar');if(!bar)return false;return bar.getBoundingClientRect().height>0}`)
		result := page.MustEval(`()=>{
 const bar=document.querySelector('.vd-lightbox-bar'),close=document.querySelector('[data-lb-close]'),actions=close.parentElement;
 const rect=close.getBoundingClientRect(),barRect=bar.getBoundingClientRect();
 return {position:getComputedStyle(close).position,
   insideRow:rect.top>=barRect.top-0.5&&rect.bottom<=barRect.bottom+0.5&&rect.left>=barRect.left-0.5&&rect.right<=barRect.right+0.5,
   inViewport:rect.top>=-0.5&&rect.right<=window.innerWidth+0.5&&rect.width>0,
   lastAction:actions.lastElementChild===close,
   rect:{top:rect.top,right:rect.right,bottom:rect.bottom},bar:{top:barRect.top,right:barRect.right,bottom:barRect.bottom}};
}`)
		if result.Get("position").Str() != "static" {
			t.Fatalf("at %dx900 the Gallery close button must stay in the header flow, got position %s (%s)", width, result.Get("position").Str(), result.JSON("", ""))
		}
		if !result.Get("insideRow").Bool() {
			t.Fatalf("at %dx900 the Gallery close button left the header row: %s", width, result.JSON("", ""))
		}
		if !result.Get("inViewport").Bool() {
			t.Fatalf("at %dx900 the Gallery close button is clipped by the viewport: %s", width, result.JSON("", ""))
		}
		if !result.Get("lastAction").Bool() {
			t.Fatalf("at %dx900 the Gallery close button must stay the last header action", width)
		}
	}
}
