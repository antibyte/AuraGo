package ui

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestDesktopCloudStorageReviewBrowser(t *testing.T) {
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
	checks := map[string]string{
		"policy_keeps_readable_listing": `
click('[data-storage-provider="webdav"]');await wait(()=>test.pathChanges.one?.provider==='webdav'&&document.querySelector('#one [data-path="same.txt"]'),'WebDAV');
test.policy.webdav_readonly=true;document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{webdav_visible:true,webdav_readonly:true}}));
await wait(()=>root().dataset.readonly==='true','readonly');
await wait(()=>document.querySelector('#one [data-path="same.txt"]'),'readable files disappeared after policy update');`,
		"policy_does_not_cancel_local_listing": `
const apiBefore=api;let resolveListing;window.api=async(url,options)=>url.includes('/api/desktop/files?')?new Promise(resolve=>resolveListing=resolve):apiBefore(url,options);
FileManager.render(document.querySelector('#one'),'one','Documents',callbacks('one'));
await wait(()=>resolveListing,'pending local listing');document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:false}}));
resolveListing({files:makeFiles('Documents')});await wait(()=>document.querySelector('#one [data-path="Documents/same.txt"]'),'local listing lost to cloud policy event');`,
		"unrelated_policy_keeps_transfer": `
click('[data-storage-provider="webdav"]');await wait(()=>document.querySelector('#one [data-path="same.txt"]'),'WebDAV files');test.hold=true;
const pending=FileManager.transferStorage('one',[{provider:'webdav',path:'same.txt'}],{provider:'local',path:'Documents'},'copy');
await wait(()=>test.transfers.length&&document.querySelector('[data-storage-cancel]'),'pending transfer');
const reads=test.calls.filter(url=>url.endsWith('/sources')).length;
document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{serial_browser_enabled:false}}));
await wait(()=>test.calls.filter(url=>url.endsWith('/sources')).length>reads,'policy refresh');await new Promise(resolve=>setTimeout(resolve,50));
if(test.aborted||!document.querySelector('[data-storage-cancel]'))throw Error('unrelated policy cancelled transfer');
document.querySelector('[data-storage-cancel]').click();await pending;`,
		"revoked_policy_cancels_transfer": `
click('[data-storage-provider="webdav"]');await wait(()=>document.querySelector('#one [data-path="same.txt"]'),'WebDAV files');test.hold=true;
const pending=FileManager.transferStorage('one',[{provider:'webdav',path:'same.txt'}],{provider:'local',path:'Documents'},'copy');
await wait(()=>test.transfers.length&&document.querySelector('[data-storage-cancel]'),'pending transfer');
test.policy.webdav=false;document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{webdav_visible:false}}));
await pending;if(!test.aborted)throw Error('revoked transfer remained active');
await wait(()=>test.pathChanges.one?.provider==='local','revoked location cleared');`,
		"mount_permissions_reload": `
const fetchBefore=fetch;window.fetch=async(url,options)=>{const result=await fetchBefore(url,options);if(!String(url).endsWith('/mounts'))return result;const data=await result.json();if(test.policy.koofr_readonly)data.mounts.forEach(m=>m.write=false);return new Response(JSON.stringify(data));};
test.policy.koofr_readonly=true;document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{koofr_readonly:true}}));
click('[data-storage-group]');await wait(()=>document.querySelector('#one [data-storage-mount="shared"]'),'mounts');click('[data-storage-mount="shared"]');
await wait(()=>root().dataset.readonly==='true','read-only mount');const reads=test.mountCalls;
test.policy.koofr_readonly=false;document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{koofr_readonly:false}}));
await wait(()=>test.mountCalls>reads&&root().dataset.readonly!=='true','mount permissions remained stale');`,
		"cloud_split_availability": `
click('[data-storage-provider="webdav"]');await wait(()=>document.querySelector('#one [data-path="same.txt"]'),'WebDAV files');
const toggle=root().querySelector('[data-action="toggle-split"]');
const item=test.menus.one.find(menu=>menu.id==='view').items.find(entry=>entry.id==='toggle-split');
const narrow=innerWidth===430;
if(toggle.disabled!==narrow||item.disabled!==narrow)throw Error('wrong WebDAV split controls');
toggle.click();
if(root().querySelectorAll('.fm-pane').length!==(narrow?0:2))throw Error('wrong WebDAV pane count');`,
		"rename_focus_after_conflict_copy": `
const beforeFetch=fetch;
window.fetch=(url,options)=>{
 const u=new URL(url,location.origin);
 if(u.pathname!=='/api/desktop/storage/files'||!test.transfers.length)return beforeFetch(url,options);
 const files=['taken.txt','taken (1).txt'].map(name=>({name,path:name,type:'file',size:3}));
 return Promise.resolve(new Response(JSON.stringify({files}),{headers:{'Content-Type':'application/json'}}));
};
click('[data-storage-provider="webdav"]');await wait(()=>root().querySelector('[data-path="same.txt"]'),'WebDAV files');
const row=root().querySelector('[data-path="same.txt"]');row.focus();
const key=(el,key)=>el.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
key(row,'F2');const input=root().querySelector('[data-rename-input]');input.value='taken.txt';
test.conflictNext=true;key(input,'Enter');
await wait(()=>root().querySelector('[data-path="taken (1).txt"]'),'WebDAV rename copy');
if(test.transfers.length!==2||test.transfers[1].destination.path!=='taken (1).txt'||test.transfers[1].mode!=='move')throw Error('rename did not use conflict decision');
if(document.activeElement!==root().querySelector('[data-path="taken (1).txt"]'))throw Error('focus did not follow actual rename destination');`,
		"split_rename_preserves_other_pane": `
const beforeFetch=fetch,dir='Documents/long-local',target='taken (1).txt';
const local=Array.from({length:64},(_,i)=>'row-'+i+'.txt').concat('excluded.txt');
const listing=(names,path='')=>new Response(JSON.stringify({files:names.map(name=>({path:path+name,name,type:'file',size:3}))}),{headers:{'Content-Type':'application/json'}});
let release,committed=false;
window.fetch=async(url,options)=>{
 const u=new URL(url,location.origin);
 if(u.pathname==='/api/desktop/files'&&u.searchParams.get('path')===dir)return listing(local,dir+'/');
 if(u.pathname==='/api/desktop/storage/files'&&committed)return listing(['taken.txt',target]);
 const answer=await beforeFetch(url,options);
 if(u.pathname==='/api/desktop/storage/transfer'&&answer.ok){
  await new Promise(resolve=>{release=resolve;});committed=true;
 }
 return answer;
};
click('[data-action="toggle-split"]');
const pane=side=>root().querySelector('.fm-pane[data-pane="'+side+'"]');
const item=()=>pane('right').querySelector('[data-path="'+dir+'/row-63.txt"]');
pane('right').querySelector('[data-path="Documents/same.txt"]').focus();
FileManager.navigateTo('one',dir);await wait(item,'long local pane');
pane('left').querySelector('[data-path="Documents/same.txt"]').focus();
click('[data-storage-provider="webdav"]');
const remote=()=>pane('left').querySelector('[data-path="same.txt"]');
await wait(remote,'WebDAV source');
const key=(el,key)=>el.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
remote().focus();key(remote(),'F2');
const input=root().querySelector('[data-rename-input]');input.value='taken.txt';
test.conflictNext=true;key(input,'Enter');
await wait(()=>release,'held transfer');
if(test.transfers.length!==2||test.transfers[1].destination.path!==target)throw Error('missing conflict copy');
item().focus();click('[data-action="search-toggle"]');
const search=root().querySelector('.fm-search-input');search.value='row-';search.dispatchEvent(new Event('input',{bubbles:true}));
const right=item(),main=right.closest('[data-fm-main]');right.focus();main.scrollTop=main.scrollHeight;
const offset=main.scrollTop;
if(!offset||document.activeElement!==right||!pane('right').classList.contains('active')||main.querySelectorAll('[data-path]').length!==64)throw Error('failed local pane setup');
release();await wait(()=>!document.querySelector('[data-storage-cancel]'),'transfer completion');
if(document.activeElement!==right||!right.isConnected||Math.abs(main.scrollTop-offset)>1||search.value!=='row-')throw Error('background transfer reset local focus, rows or offset');
pane('left').querySelector('[data-path]').focus();
await wait(()=>pane('left').querySelector('[data-path="'+target+'"]')&&!remote(),'stale remote source after rename');`,
		"split_rename_preserves_other_cloud_mount": `
const beforeFetch=fetch,dir='Folder',target='taken (1).txt';
const listing=(names,path)=>new Response(JSON.stringify({files:names.map(name=>({name,path:path+name,type:'file',size:3}))}),{headers:{'Content-Type':'application/json'}});
const locationCalls=(provider,mount,path)=>test.calls.filter(value=>{const u=new URL(value,location.origin);return u.pathname==='/api/desktop/storage/files'&&u.searchParams.get('provider')===provider&&(u.searchParams.get('mount_id')||'')===mount&&u.searchParams.get('path')===path;}).length;
let release,committed=false;
window.fetch=async(url,options)=>{
 const u=new URL(url,location.origin),answer=await beforeFetch(url,options);
 if(u.pathname==='/api/desktop/storage/files'&&u.searchParams.get('provider')==='koofr'&&u.searchParams.get('mount_id')==='shared'&&u.searchParams.get('path')===dir){
  return listing(['same.txt',...Array.from({length:64},(_,i)=>'row-'+i+'.txt')],dir+'/');
 }
 if(u.pathname==='/api/desktop/storage/files'&&u.searchParams.get('provider')==='webdav'&&u.searchParams.get('path')===dir&&committed){
  return listing(['taken.txt',target],dir+'/');
 }
 if(u.pathname==='/api/desktop/storage/transfer'&&answer.ok){await new Promise(resolve=>{release=resolve;});committed=true;}
 return answer;
};
click('[data-action="toggle-split"]');
const pane=side=>root().querySelector('.fm-pane[data-pane="'+side+'"]');
const activate=side=>pane(side).dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
const source=()=>pane('left').querySelector('[data-path="Folder/same.txt"]');
const item=()=>pane('right').querySelector('[data-path="Folder/row-63.txt"]');
activate('left');click('[data-storage-provider="webdav"]');
await wait(()=>test.pathChanges.one?.provider==='webdav','WebDAV source pane');
FileManager.navigateTo('one',{provider:'webdav',path:dir});await wait(source,'WebDAV source folder');
activate('right');click('[data-storage-group]');
await wait(()=>root().querySelector('[data-storage-mount="shared"]'),'Koofr mounts');
click('[data-storage-mount="shared"]');await wait(()=>test.pathChanges.one?.mount_id==='shared','Koofr mount');
FileManager.navigateTo('one',{provider:'koofr',mount_id:'shared',path:dir});await wait(item,'same-path cloud pane');
if(pane('left').querySelector('.fm-pane-path').textContent.trim()!==pane('right').querySelector('.fm-pane-path').textContent.trim())throw Error('cloud panes do not share the visible path name');
const key=(el,key)=>el.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
source().focus();key(source(),'F2');const input=root().querySelector('[data-rename-input]');input.value='taken.txt';
test.conflictNext=true;key(input,'Enter');await wait(()=>release,'held WebDAV rename');
if(test.transfers.length!==2||test.transfers[1].location.provider!=='webdav')throw Error('missing delayed WebDAV conflict rename');
item().focus();click('[data-action="search-toggle"]');
const search=root().querySelector('.fm-search-input');search.value='row-';search.dispatchEvent(new Event('input',{bubbles:true}));
await wait(()=>item()&&pane('right').querySelectorAll('[data-path^="Folder/row-"]').length===64,'filtered Koofr rows');
const right=item(),main=right.closest('[data-fm-main]');right.focus();main.scrollTop=main.scrollHeight;const offset=main.scrollTop;
if(!offset||document.activeElement!==right||search.value!=='row-')throw Error('failed Koofr pane focus/filter/scroll setup');
const mountCallsBefore=locationCalls('koofr','shared',dir);release();
await wait(()=>!document.querySelector('[data-storage-cancel]'),'late rename completion');
if(locationCalls('koofr','shared',dir)!==mountCallsBefore)throw Error('late WebDAV rename reloaded the other Koofr mount');
if(document.activeElement!==right||!right.isConnected||Math.abs(main.scrollTop-offset)>1||search.value!=='row-'||pane('right').querySelectorAll('[data-path^="Folder/row-"]').length!==64)throw Error('late rename changed Koofr focus, scroll or filter');
const webdavCallsBefore=locationCalls('webdav','',dir);pane('left').querySelector('[data-path]').focus();
await wait(()=>pane('left').querySelector('[data-path="Folder/'+target+'"]')&&!source(),'WebDAV pane did not reload on return');
if(locationCalls('webdav','',dir)<=webdavCallsBefore)throw Error('returning to WebDAV did not request a fresh listing');`,
		"split_local_metadata_preserves_cloud": `
const beforeFetch=fetch,failures=[];
let rev=1;
window.fetch=(url,options)=>{
 const u=new URL(url,location.origin);
 if(u.pathname!=='/api/desktop/storage/files'&&u.pathname!=='/api/desktop/files')return beforeFetch(url,options);
 const remote=u.pathname.includes('/storage/'),name=remote?'cloud.txt':'local-'+rev+'.txt';
 const files=makeFiles('Documents');files[0].size=remote?3:900+rev;
 if(!remote)for(let i=0;i<660;i++)files.push({name:'zz-'+i+'.txt',path:'Documents/zz-'+i+'.txt',type:'file',size:1});
 files.push({name,path:'Documents/'+name,type:'file',size:1});
 return Promise.resolve(new Response(JSON.stringify({files}),{headers:{'Content-Type':'application/json'}}));
};
click('[data-action="toggle-split"]');
FileManager.navigateTo('one',{provider:'webdav',path:'Documents'});
const row=(side,name)=>root().querySelector('.fm-pane[data-pane="'+side+'"] [data-path="Documents/'+name+'"]');
await wait(()=>row('left','cloud.txt'),'WebDAV list');
const original=row('left','same.txt');original.focus();
original.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true}));
if(!original.classList.contains('selected'))throw Error('WebDAV file was not selected');
click('[data-action="selection-properties"]');
const size=()=>document.querySelector('dialog[open] [data-fm-prop="size"]')?.textContent;
await wait(()=>size(),'WebDAV properties');
const cloudSize=size();
await FileManager.refreshLocalFileMetadata('Documents/same.txt');
if(!row('right','local-1.txt'))failures.push('inactive local listing missed refresh');
const localMain=()=>row('right','same.txt').closest('[data-fm-main]');
const scrollEnd=async()=>{
 await wait(()=>!localMain().querySelector('[data-fm-incremental]'),'local rows incomplete');
 const area=localMain();area.scrollTop=area.scrollHeight;
 if(!area.scrollTop)throw Error('missing local scroll range');
 return area.scrollTop;
};
const checkPosition=async(top,which)=>{
 await wait(()=>!localMain().querySelector('[data-fm-incremental]'),'refreshed rows incomplete');
 if(Math.abs(localMain().scrollTop-top)>1)failures.push(which+' scroll reset from '+top+' to '+localMain().scrollTop);
};
const before=await scrollEnd();
await FileManager.refreshLocalFileMetadata('Documents/same.txt');
await checkPosition(before,'inactive');
if(size()!==cloudSize)failures.push('local metadata replaced WebDAV properties');
document.querySelector('dialog[open] [data-close]').click();
await wait(()=>!size(),'properties closed');
const local=row('right','same.txt');local.focus();rev++;
const activeBefore=await scrollEnd();
await FileManager.refreshLocalFileMetadata('Documents/same.txt');
if(!row('right','local-2.txt'))failures.push('active local listing missed refresh');
await checkPosition(activeBefore,'active');
if(!row('left','cloud.txt')||row('left','local-2.txt')||!original.isConnected)failures.push('local listing replaced WebDAV contents');
if(failures.length)throw Error(failures.join(', '));`,
		"split_navigation_retains_provider": `
click('[data-action="toggle-split"]');const start=test.calls.length;click('[data-storage-provider="webdav"]');
await wait(()=>test.pathChanges.one?.provider==='webdav','navigation callback');
await new Promise(resolve=>setTimeout(resolve,50));
if(test.calls.slice(start).some(url=>url.startsWith('/api/desktop/files?')))throw Error('cloud navigation reached local file API in split view');
if(!document.querySelector('#one [data-fm-breadcrumb]').textContent.includes('WebDAV'))throw Error('split renderer replaced provider identity');`,
		"split_restarts_aborted_listing": `
click('[data-action="toggle-split"]');const fetchBefore=fetch;let held=false,aborted=false;
window.fetch=(url,options={})=>String(url).includes('/storage/files?')?new Promise((resolve,reject)=>{held=true;options.signal.addEventListener('abort',()=>{aborted=true;reject(new DOMException('Cancelled','AbortError'));});}):fetchBefore(url,options);
click('[data-storage-provider="webdav"]');await wait(()=>held,'pending cloud list');
document.querySelector('#one .fm-pane[data-pane="right"]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
await wait(()=>aborted&&test.pathChanges.one?.provider==='local','switch to loaded local pane');
if(!document.querySelector('#one .fm-pane[data-pane="right"] [data-path="Documents/same.txt"]'))throw Error('local pane inherited remote loading state');
window.fetch=fetchBefore;document.querySelector('#one .fm-pane[data-pane="left"]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
await wait(()=>test.pathChanges.one?.provider==='webdav'&&document.querySelector('#one .fm-pane[data-pane="left"] [data-path="same.txt"]'),'aborted pane did not reload');`,
		"split_drop_targets_inactive_provider": `
click('[data-storage-provider="webdav"]');await wait(()=>document.querySelector('#one [data-path="same.txt"]'),'WebDAV files');click('[data-action="toggle-split"]');
click('[data-storage-group]');await wait(()=>document.querySelector('#one [data-storage-mount="shared"]'),'mounts');click('[data-storage-mount="shared"]');
await wait(()=>test.pathChanges.one?.mount_id==='shared','left Koofr');await new Promise(resolve=>setTimeout(resolve,50));
const transfer=new DataTransfer();transfer.setData('application/x-aurago-storage-files',JSON.stringify({entries:[{provider:'koofr',mount_id:'primary',path:'test.txt'}]}));
document.querySelector('#one .fm-pane[data-pane="right"] [data-fm-main]').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,ctrlKey:true,dataTransfer:transfer}));
await wait(()=>test.transfers.length,'drop transfer');if(test.transfers[0].destination.provider!=='webdav')throw Error('inactive pane drop used active provider');`,
		"split_drop_checks_destination_rights": `
click('[data-storage-provider="webdav"]');await wait(()=>document.querySelector('#one [data-path="same.txt"]'),'WebDAV files');click('[data-action="toggle-split"]');
click('[data-storage-group]');await wait(()=>document.querySelector('#one [data-storage-mount="readonly"]'),'mounts');click('[data-storage-mount="readonly"]');
await wait(()=>root().dataset.readonly==='true','read-only active pane');
const transfer=new DataTransfer();transfer.setData('application/x-aurago-desktop-files',JSON.stringify({paths:['Documents/test.txt']}));
document.querySelector('#one .fm-pane[data-pane="right"] [data-fm-main]').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,ctrlKey:true,dataTransfer:transfer}));
await wait(()=>test.transfers.length&&!document.querySelector('[data-storage-cancel]'),'writable inactive pane drop');
if(test.transfers[0].destination.provider!=='webdav'||test.transfers[0].location.provider!=='local')throw Error('drop identity');
document.querySelector('#one .fm-pane[data-pane="right"]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
await wait(()=>root().dataset.readonly!=='true','pane permissions did not update');
if(test.menus.one.find(m=>m.id==='file').items.find(m=>m.id==='new-file').disabled)throw Error('pane write menu remained disabled');
const denied=new DataTransfer();denied.setData('application/x-aurago-storage-files',JSON.stringify({entries:[{provider:'webdav',path:'same.txt'}]}));
document.querySelector('#one .fm-pane[data-pane="left"] [data-fm-main]').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,ctrlKey:true,dataTransfer:denied}));
await new Promise(resolve=>setTimeout(resolve,50));if(test.transfers.length!==1)throw Error('drop to read-only pane started a transfer');`,
	}
	for _, theme := range []string{"standard", "fruity"} {
		for name, check := range checks {
			compact := 430
			if strings.HasPrefix(name, "split_") {
				compact = 768 // A split needs at least 520 px beside the navigation rail.
			}
			for _, width := range []int{1280, compact} {
				t.Run(fmt.Sprintf("%s_%d_%s", theme, width, name), func(t *testing.T) {
					page := browser.MustPage().Timeout(20 * time.Second)
					defer page.Close()
					page.MustSetViewport(width, 850, 1, false)
					page.MustNavigate(server.URL + "/fixture?theme=" + theme).MustWaitLoad()
					_, err := page.Eval(`async()=>{
const wait=async(fn,label)=>{const end=Date.now()+2500;while(!fn()){if(Date.now()>end)throw Error(label+' '+JSON.stringify(__errors));await new Promise(resolve=>setTimeout(resolve,10));}};
const root=()=>document.querySelector('#one .file-manager');const click=selector=>{root().dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));const node=document.querySelector('#one '+selector);if(!node)throw Error('missing '+selector);node.click();};
await wait(()=>root()&&document.querySelector('#one [data-storage-provider="webdav"]')&&document.querySelector('#one [data-path="Documents/same.txt"]'),'initial listing');
` + check + `
if(__errors.length)throw Error(JSON.stringify(__errors));}`)
					if err != nil {
						t.Fatal(err)
					}
				})
			}
		}
	}
}
