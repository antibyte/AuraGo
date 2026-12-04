package ui

import (
	"testing"
	"time"
)

// The desktop reveals a focused control above the on-screen keyboard
// (ensureFocusedControlVisible). Autor's document surface is a contenteditable
// that spans every page, so revealing it by its own bottom scrolled the document
// viewport to the end of the page: the window opened on the lower half and every
// re-focus jumped there again. The real boot path is required here, because the
// fixture shell never registers the document focusin listener.
func TestDesktopFocusedControlRevealKeepsDocumentTop(t *testing.T) {
	page := desktopAuditBrowser(t)
	page.MustEval(`()=>auditTest.openApp('writer')`)
	page.Timeout(60 * time.Second).MustWait(`()=>typeof WriterApp !== 'undefined'`)
	page.Timeout(60 * time.Second).MustWait(`()=>{
        const win=[...auditTest.state.windows.values()].find(item=>item.appId==='writer');
        if(!win)return false;
        const app=WriterApp.instances.get(win.id),loading=win.element.querySelector('[data-loading]');
        return !!app && !!app.editor && !!loading && loading.hidden;
    }`)
	instanceID := page.MustEval(`()=>[...auditTest.state.windows.values()].find(item=>item.appId==='writer').id`).Str()
	verifyWriterDocumentStart(t, page, instanceID)

	// Leaving the window and entering the document again focuses the same surface:
	// the caret stays in the first paragraph and the viewport must not move.
	page.MustEval(`async()=>{
        const win=[...auditTest.state.windows.values()].find(item=>item.appId==='writer');
        const scroll=win.element.querySelector('[data-scroll]'),pages=win.element.querySelector('.docx-pages');
        if(!pages||!pages.isContentEditable)throw Error('the document surface is not the editable element any more');
        if(pages.getBoundingClientRect().height<scroll.clientHeight)throw Error('the document surface must be taller than its viewport for this check');
        pages.blur();pages.focus();
        await new Promise(resolve=>setTimeout(resolve,400));
        if(scroll.scrollTop>1)throw Error('re-focusing the document jumped to its end: '+JSON.stringify({scrollTop:scroll.scrollTop,max:scroll.scrollHeight-scroll.clientHeight}));
    }`)
	verifyWriterDocumentStart(t, page, instanceID)
}
