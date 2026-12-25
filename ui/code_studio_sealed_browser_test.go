package ui

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

// What Code Studio keeps in the browser is locked with a key that only somebody who is signed in gets: drafts, and every name of
// a file. ks.lies() is what lies there for everybody who opens the browser.

const (
	codeStudioReadmeText  = `ks.text(0,'/workspace/README.md')`
	codeStudioDraftsHint  = `[...ks.root(0).querySelectorAll('.cs-settings-hint')].find(hint=>hint.closest('.cs-settings-row')?.querySelector('[data-setting="draftsStored"]'))`
	codeStudioDraftsClear = `ks.root(0).querySelector('[data-setting="draftsStored"]')`
)

func (lab *codeStudioTextLab) commitMessage(text string) {
	lab.t.Helper()
	lab.do(`ks.command(0,'showView','git')`)
	lab.click(`ks.root(0).querySelector('[data-git-commit-msg]')`)
	lab.keys(text)
}

// secret fails when a word can be read in the browser without the key.
func (lab *codeStudioTextLab) secret(when string, words ...string) {
	lab.t.Helper()
	lies := lab.page.MustEval(`async()=>ks.lies()`).Str()
	for _, word := range words {
		if at := strings.Index(lies, word); at >= 0 {
			lab.fatal("%s: %q can be read: %.200s", when, word, lies[max(0, at-100):])
		}
	}
}

// leaving says whether the browser asks before the page goes. It stays.
func (lab *codeStudioTextLab) leaving() bool {
	lab.t.Helper()
	return lab.page.MustEval(`()=>{const event=new Event('beforeunload',{cancelable:true});return !dispatchEvent(event);}`).Bool()
}

func TestCodeStudioKeptTextIsLockedBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, "/workspace/go.mod")
	lab.open(0, codeStudioReadme)
	lab.keys("orchid ")
	lab.commitMessage("tulip")
	lab.do(`csInner('selectRunEntry')({id:'shell:make rose',kind:'shell',command:'make rose',label:'make rose'});csInner('saveState')()`)
	lab.until("both copies", `(await ks.drafts()).length===2`)
	lab.do(`dispatchEvent(new Event('pagehide'))`)
	names := []string{"orchid", "tulip", "rose", "README", "go.mod", "/workspace"}
	lab.secret("while somebody types", names...)

	// Two copies of the same text have nothing in common.
	lab.do(`window.first=(await ks.draftRecords()).map(([record])=>record)`)
	lab.do(`ks.command(0,'showView','files')`)
	lab.caret(0)
	lab.keys("a")
	lab.press(0, input.Backspace)
	lab.until("another copy", `(await ks.draftRecords()).some(([record])=>first.some(old=>old.key===record.key&&old.id!==record.id&&String(old.iv)!==String(record.iv)))`)

	lab.reload()
	lab.until("everything to be back", codeStudioReadmeText+`==='orchid # Orbit\n'&&ks.windows()[0].openTabs.length===2&&ks.windows()[0].gitCommitMessage==='tulip'`)
	lab.secret("after a reload", names...)

	// Nobody is signed in: there is no key, and nothing to be read.
	lab.fixture.setDraftsKey("out")
	lab.reload()
	lab.is("nothing is there", `!ks.windows()[0].openTabs.some(tab=>tab.modified)&&!ks.windows()[0].gitCommitMessage`)
	lab.do(`ks.command(0,'open-settings')`)
	lab.until("the reason in the settings", codeStudioDraftsHint+`.dataset.draftTrouble==='waiting'`)
	lab.shot("signed-out")
	lab.fixture.setDraftsKey("")
	lab.do(`dispatchEvent(new Event('focus'))`)
	lab.until("everything to be back after signing in", codeStudioReadmeText+`==='orchid # Orbit\n'&&ks.windows()[0].gitCommitMessage==='tulip'`)
	lab.until("no reason any more", `!`+codeStudioDraftsHint+`.dataset.draftTrouble`)
	lab.is("no error", `!window.fixtureErrors.length`)
}

// Another vault has another key. What the old one has locked is no error, and no text either.
func TestCodeStudioDraftsOfAnotherKeyBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, codeStudioReadme)
	lab.keys("old ")
	lab.until("a copy", `(await ks.drafts()).length===1`)
	lab.fixture.setDraftsKey("other")
	lab.reload()
	time.Sleep(1500 * time.Millisecond)
	lab.is("nothing came back", `!ks.windows()[0].openTabs.some(tab=>tab.modified)&&!ks.docNotice(0)&&!ks.dialog()`)
	lab.do(`await ks.open(0,'/workspace/go.mod')`)
	lab.caret(0)
	lab.keys("new ")
	lab.until("the new copy beside the old one", `(await ks.draftRecords()).length===2`)
	lab.do(`ks.command(0,'open-settings')`)
	lab.until("both in the settings", fmt.Sprintf(`%s.textContent.includes(csInner('countedText')('codeStudio.draftsClosed',['1 text cannot be read any more, because the key is another one now. It goes after 30 days.','',''],1,1))`, codeStudioDraftsHint))
	lab.do(codeStudioDraftsClear + `.scrollIntoView({block:'center'})`)
	lab.shot("settings")
	lab.click(codeStudioDraftsClear)
	lab.click(`ks.choice('delete')`)
	lab.until("nothing to be left", `!(await ks.draftRecords()).length&&`+codeStudioDraftsClear+`.disabled`)
	lab.is("the text in the tab stays", `ks.text(0,'/workspace/go.mod')==='new module orbit\n'`)

	// The other key again: the old text is gone for good, and that is what was asked for.
	lab.is("no error", `!window.fixtureErrors.length`)
}

// Over plain http there is no WebCrypto, and without a vault no key. The page has the text, and says what that means.
func TestCodeStudioDraftsWithoutKeyBrowser(t *testing.T) {
	for _, one := range []struct{ name, trouble string }{{"http", "insecure"}, {"none", "no-vault"}, {"readonly", "readonly"}} {
		t.Run(one.name, func(t *testing.T) {
			lab := newCodeStudioTextLab(t)
			if one.name == "http" {
				lab.page.MustEvalOnNewDocument(`Object.defineProperty(Crypto.prototype,'subtle',{get:()=>undefined})`)
			} else {
				lab.fixture.setDraftsKey(one.name)
			}
			lab.reload()
			lab.is("nothing to lose, so nothing is asked", `dispatchEvent(new Event('beforeunload',{cancelable:true}))`)
			lab.open(0, codeStudioReadme)
			lab.commitMessage("tulip")
			time.Sleep(1600 * time.Millisecond)
			lab.is("nothing lies in the browser", `!(await ks.draftRecords()).length`)
			lab.secret("without a key", "tulip")
			if one.name == "readonly" { // Here a key may still come.
				lab.secret("while there may be a key", "README", "/workspace")
			}
			lab.do(`ks.command(0,'open-settings')`)
			lab.until("the reason", codeStudioDraftsHint+`.dataset.draftTrouble==='`+one.trouble+`'`)
			lab.do(codeStudioDraftsClear + `.scrollIntoView({block:'center'})`)
			lab.shot(one.name)
			if !lab.leaving() {
				lab.fatal("the page would go without asking, and the message with it")
			}

			// The window is closed and opened again: the page still has the message, and still asks.
			lab.do(`codeStudioTest.closeWindow(ks.windows()[0].windowId);await csWait(()=>!ks.windows().length,8000)`)
			if !lab.leaving() {
				lab.fatal("a closed window takes its message along")
			}
			lab.do(`codeStudioTest.openApp('code-studio');await csWait(()=>ks.windows().length===1&&ks.windows()[0].booted,20000)`)
			lab.until("the message", `ks.windows()[0].gitCommitMessage==='tulip'`)
			lab.is("no error", `!window.fixtureErrors.length`)

			if one.name != "readonly" {
				lab.reload()
				lab.until("the tab to come back after a reload", `!!ks.tab(0,'/workspace/README.md')`)
				lab.commitMessage("tulip")
			}
			if one.name != "http" {
				// The vault is there again, or the desktop may be changed.
				lab.fixture.setDraftsKey("")
				lab.do(`dispatchEvent(new Event('focus'))`)
				lab.until("the copy that waited", `(await ks.drafts()).some(([,text])=>text==='tulip'||text.includes('tulip'))`)
				if lab.leaving() {
					lab.fatal("the browser asks although everything is kept")
				}
				lab.do(`ks.command(0,'save-file');csInner('saveState')()`)
				lab.until("no readable name any more", `!Object.keys({...localStorage,...sessionStorage}).some(key=>key.endsWith('.readable'))`)
				lab.secret("with the key", "README", "/workspace")
				lab.reload()
				lab.until("the tab to come back with the key", `!!ks.tab(0,'/workspace/README.md')`)
			}
		})
	}
}

// Everything an older build has stored readable comes back once, and then nothing of it can be read any more.
func TestCodeStudioReadableDraftsAreLockedBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.do(`const keyOf=csInner('DRAFTS.keyOf');addEventListener('pagehide',()=>{
		localStorage.clear();sessionStorage.removeItem('aurago.codeStudio.workspaceSessions.v1');sessionStorage.removeItem('aurago.codeStudio.workspaceSessions.names');
		localStorage.setItem('aurago.codeStudio.workspaceSessions.v1',JSON.stringify({local:{openTabs:['/workspace/go.mod','/workspace/README.md'],pinnedTabs:[],activeTabIndex:1,recentFiles:['/workspace/docs/api.md'],updatedAt:Date.now()},'ws-9':{openTabs:['/workspace/lilac.txt'],pinnedTabs:[],activeTabIndex:0,updatedAt:Date.now()}}));
		localStorage.setItem('aurago.codeStudio.state.v2',JSON.stringify({version:2,projectNames:{'ws-9':'marigold'},runEntries:{'ws-9':'shell:make rose'}}));
		localStorage.setItem('aurago.codeStudio.runAgreed',JSON.stringify({local:{'shell:make rose':'abc'}}));
		const draft=(path,id,at)=>({key:keyOf('file','local','oldpage',path),kind:'file',workspace:'local',page:'oldpage',path,id,at,size:9,base:null,eol:'\n',bom:false});
		localStorage.setItem('aurago.codeStudio.draftsLeft.oldpage',JSON.stringify([{draft:draft('/workspace/go.mod','left1',Date.now()),text:'peony left\n'}]));
	});
	const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('aurago.codeStudio.drafts');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
	const key=csInner('draftKey')(ks.windows()[0],'file','/workspace/README.md');
	await new Promise(resolve=>{const work=db.transaction(['drafts','texts'],'readwrite');work.objectStore('drafts').put({key,kind:'file',workspace:'local',page:csInner('draftPage')(),path:'/workspace/README.md',id:'old1',at:Date.now(),size:9});work.objectStore('texts').put('orchid # Orbit\n',key);work.oncomplete=resolve;});db.close();`)
	lab.reload()
	lab.until("the readable text of the database", codeStudioReadmeText+`==='orchid # Orbit\n'&&ks.tab(0,'/workspace/README.md').modified`)
	lab.do(`await ks.open(0,'/workspace/go.mod')`)
	lab.until("the readable text of the last moment", `ks.text(0,'/workspace/go.mod')==='peony left\n'`)
	lab.is("the rest", `ks.windows()[0].projectNames['ws-9']==='marigold'&&ks.windows()[0].runEntries['ws-9']==='shell:make rose'&&csInner('runsAgreed').get().local['shell:make rose']==='abc'&&ks.windows()[0].recentFiles.includes('/workspace/docs/api.md')`)
	lab.until("nothing readable to be left", `!/orchid|peony|marigold|lilac|rose|README|go\.mod|\/workspace/.test(await ks.lies())`)
	lab.is("what belongs to a workspace that nobody has opened", `(await csKept.sessions())['ws-9'].openTabs[0]==='/workspace/lilac.txt'&&(await csKept.value('browser','aurago.codeStudio.projects')).projectNames['ws-9']==='marigold'`)
	lab.is("no error", `!window.fixtureErrors.length`)
}

// A full storage loses nothing that is on screen, and says so.
func TestCodeStudioDraftsWithoutRoomBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, codeStudioReadme)
	lab.do(`const put=IDBObjectStore.prototype.put;window.room=()=>{IDBObjectStore.prototype.put=put;};IDBObjectStore.prototype.put=function(){throw new DOMException('full','QuotaExceededError');};`)
	lab.keys("full ")
	lab.do(`ks.command(0,'open-settings')`)
	lab.until("the reason", codeStudioDraftsHint+`.dataset.draftTrouble==='full'`)
	if !lab.leaving() {
		lab.fatal("the page would go without asking")
	}
	lab.do(`room()`)
	lab.open(0, codeStudioReadme)
	lab.keys("again ")
	lab.until("the copy", `(await ks.drafts()).some(([,text])=>text==='again full # Orbit\n')&&!csInner('draftTrouble')()`)
	lab.is("no error", `!window.fixtureErrors.length`)
}
