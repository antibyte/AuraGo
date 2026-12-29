package ui

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestDesktopCloudStorageErrorsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, cloudStorageBrowserHTML)
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	browser := newSmokeBrowser(t)
	for _, theme := range []string{"standard", "fruity"} {
		for _, width := range []int{1280, 430} {
			t.Run(fmt.Sprintf("%s_%d", theme, width), func(t *testing.T) {
				page := browser.MustPage().Timeout(25 * time.Second)
				defer page.Close()
				page.MustSetViewport(width, 850, 1, false)
				page.MustNavigate(server.URL + "/fixture?theme=" + theme).MustWaitLoad()
				_, err := page.Eval(`async()=>{
const wait=async(fn,label)=>{const end=Date.now()+3000;while(!fn()){if(Date.now()>end)throw Error(label+' '+JSON.stringify(__errors));await new Promise(resolve=>setTimeout(resolve,10));}};
await wait(()=>document.querySelector('#one [data-path="Documents/same.txt"]')&&test.pathChanges.two,'initial listing');
const originalFetch=window.fetch;let failure=null;
let changes=0;window.AuraDesktopFileHistory={invalidateRedo(){changes++;}};
window.fetch=async(url,options)=>{
 const route=new URL(url,location.origin).pathname;
 if(failure&&route==='/api/desktop/storage/'+failure.endpoint){
  if(failure.hold)return new Response(new ReadableStream({start(controller){
   controller.enqueue(new TextEncoder().encode('data: {"status":"started","total":1}\n\n'));
   options.signal.addEventListener('abort',()=>controller.error(new DOMException('Cancelled','AbortError')),{once:true});
   failure.waiting=true;
  }}));
  if(failure.drop)return new Response('data: {"status":"started","total":1}\n\n');
  if(failure.stream){
   const progress=failure.progress?'data: {"status":"progress","done":1,"total":2}\n\n':'';
   return new Response(progress+'data: '+JSON.stringify({status:'error',error:failure.error,partial:true,local_changed:!!failure.localChanged})+'\n\n',{headers:{'Content-Type':'text/event-stream'}});
  }
  return new Response(JSON.stringify({error:failure.error}),{status:failure.status,headers:{'Content-Type':'application/json'}});
 }
 return originalFetch(url,options);
};
const loc={provider:'koofr',mount_id:'shared',path:''};
for(const [code,status,http] of [['storage_access_denied',403,403],['storage_unavailable',503,500]]){
 test.notifications.length=0;failure={endpoint:'files',error:code+' (HTTP '+http+')',status};
 FileManager.navigateTo('one',loc);
 await wait(()=>test.notifications.length,'listing failure');
 const message=test.notifications.at(-1).message;
 if(!message.includes(strings['desktop.fm.'+code])||!message.includes('(HTTP '+http+')')||message.includes('storage_'))throw Error('untranslated provider failure: '+message);
 if(test.pathChanges.two.provider!=='local')throw Error('sibling window changed');
}
failure=null;FileManager.navigateTo('one',loc);
await wait(()=>document.querySelector('#one [data-path="same.txt"]'),'retry did not restore listing');
test.notifications.length=0;failure={endpoint:'transfer',stream:true,error:'storage_unavailable (HTTP 503)'};
const completed=await FileManager.transferStorage('one',[{...loc,path:'same.txt'}],{provider:'local',path:'Documents'},'copy');
const message=test.notifications.at(-1)?.message||'';
if(completed||!message.includes(strings['desktop.fm.storage_unavailable'])||!message.includes(strings['desktop.fm.storage_partial'])||message.includes('storage_unavailable'))throw Error('transfer failure lost its localized or partial status: '+message);
if(changes!==0)throw Error('refused write cleared local redo');
for(const [localChanged,progress,want] of [[true,false,1],[true,true,2],[false,true,3]]){
 failure.localChanged=localChanged;failure.progress=progress;
 const ok=await FileManager.transferStorage('one',[{...loc,path:'same.txt'}],{provider:'local',path:'Documents'},'copy');
 if(ok||changes!==want)throw Error('wrong local change count '+changes+' expected '+want);
}
failure.localChanged=false;failure.progress=true;
await FileManager.transferStorage('one',[{provider:'local',path:'Documents/same.txt'}],loc,'move');
if(changes!==3)throw Error('remote copy progress cleared local redo');
failure={endpoint:'transfer',hold:true};
const pending=FileManager.transferStorage('one',[{...loc,path:'same.txt'}],{provider:'local',path:'Documents'},'copy');
await wait(()=>failure.waiting,'transfer did not start');
document.querySelector('[data-storage-cancel]').click();
if(await pending||changes!==4)throw Error('cancelled transfer allowed a stale local redo');
failure={endpoint:'transfer',drop:true};
if(await FileManager.transferStorage('one',[{...loc,path:'same.txt'}],{provider:'local',path:'Documents'},'copy')||changes!==5)throw Error('lost final event allowed a stale redo');
if(await FileManager.transferStorage('one',[{...loc,path:'same.txt'}],{provider:'webdav',path:'dest'},'copy')||changes!==5)throw Error('interrupted remote copy changed local history');
if(__errors.length)throw Error(JSON.stringify(__errors));
}`)
				if err != nil {
					t.Fatal(err)
				}
			})
		}
	}
}
