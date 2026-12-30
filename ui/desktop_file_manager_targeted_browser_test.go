package ui

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
)

func TestFileManagerSelectionPreviewTabsAndTrashBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	parts := []string{
		"js/desktop/file-manager/core-render.js",
		"js/desktop/file-manager/core-render-components.js",
		"js/desktop/file-manager/actions-input.js",
		"js/desktop/file-manager/actions-operations.js",
		"js/desktop/file-manager/tabs.js",
		"js/desktop/file-manager/preview-panel.js",
		"js/desktop/file-manager/advanced-actions.js",
		"js/desktop/file-manager/storage.js",
		"js/desktop/file-manager/storage-actions.js",
		"js/desktop/file-manager/lifecycle-export.js",
	}
	var bundle strings.Builder
	for _, path := range parts {
		content, err := Content.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		bundle.Write(content)
		bundle.WriteByte('\n')
	}
	css, err := Content.ReadFile("css/desktop-app-file-manager.css")
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = fmt.Fprintf(w, `<!doctype html><meta charset="utf-8"><style>%s
html,body{margin:0;padding:12px;background:#1a1a1a;color:white;font:14px sans-serif}.fm-test-host{height:640px;display:inline-block;vertical-align:top}.fm-test-host.narrow{width:390px}.fm-test-host.wide{width:900px;margin-left:12px}</style>
<div id="narrow" class="fm-test-host narrow"></div>
<script>
window.__errors=[];window.addEventListener('error',event=>__errors.push(event.error?.stack||event.message));
window.fmTest={menus:[],contextMenu:[],calls:[],deletes:[],moves:[],restores:[],pickerCalls:[],modifiedAt:'2026-01-01T10:00:00Z',rootModifiedAt:'2026-01-01T10:00:00Z',betaSize:20,pickerChoice:{path:'Projects',canceled:false},
files(path){if(path==='Trash')return [{path:'Trash/old.txt',name:'old.txt',type:'file',size:5,modified:'2026-01-01T10:00:00Z'},{path:'Trash/Notes/00000000-0000-4000-8000-000000000001/note.md',name:'note.md',type:'file',size:8,modified:'2026-01-01T10:00:00Z'}];
if(path==='Other')return [{path:'Other/other.txt',name:'other.txt',type:'file',size:6,modified:fmTest.modifiedAt}];
if(path==='')return [{path:'root.txt',name:'root.txt',type:'file',size:3,modified:fmTest.rootModifiedAt}];
return [{path:'Documents/.beta.xlsx',name:'.beta.xlsx',type:'file',size:4},{path:'Documents/alpha.txt',name:'alpha.txt',type:'file',size:12,modified:fmTest.modifiedAt},{path:'Documents/beta.xlsx',name:'beta.xlsx',type:'file',size:fmTest.betaSize,modified:fmTest.modifiedAt}];}};
window.api=async(url,options={})=>{const u=new URL(url,location.origin);if(u.pathname==='/api/desktop/files'){const path=u.searchParams.get('path')||'';fmTest.calls.push(path);return {files:fmTest.files(path)};}
if(u.pathname==='/api/desktop/file'&&options.method==='DELETE'){fmTest.deletes.push(u.searchParams.get('path'));return {};}
return {};};
window.t=(key,values)=>key+(values?' '+JSON.stringify(values):'');window.esc=(value)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
window.iconMarkup=()=>'';window.iconForFile=()=>'';window.iconForDirectory=()=>'';window.showNotification=()=>{};window.isReadonly=()=>false;window.maxFileSize=()=>0;
window.formatDate=value=>String(value||'');window.fmtBytes=value=>String(value||0)+' B';
</script><script src="/fm.js"></script><script>
const callbacks={directories:[],api:window.api,t:window.t,esc:window.esc,readonly:false,fmtBytes:window.fmtBytes,iconMarkup:window.iconMarkup,
iconForFile:window.iconForFile,iconForDirectory:window.iconForDirectory,setWindowMenus(_id,menus){fmTest.menus=menus;},clearWindowMenus(){},
showContextMenu(_x,_y,items){fmTest.contextMenu=items;},openFileDialog:async options=>{fmTest.pickerCalls.push(options);return fmTest.pickerChoice;},
restoreFromTrash:async(paths,destination)=>{fmTest.restores.push({paths,destination});return paths;},moveToTrash:async(paths)=>{fmTest.moves.push(...paths);}};
FileManager.render(document.querySelector('#narrow'),'narrow','Documents',callbacks);
</script>`, string(css))
	})
	mux.HandleFunc("/fm.js", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/javascript")
		_, _ = w.Write([]byte(bundle.String()))
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	page := newSmokeBrowser(t).MustPage().Timeout(30 * time.Second)
	defer page.Close()
	page.MustNavigate(server.URL + "/fixture").MustWaitLoad()
	page.MustEval(`async()=>{
let waitIndex=0;const until=async predicate=>{const wait=++waitIndex,end=Date.now()+5000;while(Date.now()<end){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw Error('timed out at wait '+wait+': '+document.body.innerText.slice(0,200)+' paths='+Array.from(document.querySelectorAll('[data-path]')).map(el=>el.dataset.path).join('|')+' checks='+!!narrow.querySelector('[data-path="Documents/alpha.txt"]')+','+!!wide.querySelector('[data-path="Documents/alpha.txt"]'));};
const fmRoot=()=>document.querySelector('#narrow .file-manager');let narrow=fmRoot(),wide=narrow;
const click=element=>{element.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));element.click();};
await until(()=>narrow.querySelector('[data-path="Documents/alpha.txt"]')&&wide.querySelector('[data-path="Documents/alpha.txt"]'));
if(!narrow.querySelector('[data-action="toggle-split"]').disabled)throw Error('split view is available below the two-pane minimum width');
click(narrow.querySelector('[data-action="view-list"]'));narrow=fmRoot();wide=narrow;const initialAlphaDate=narrow.querySelector('[data-path="Documents/alpha.txt"] .fm-col-date').textContent;
const narrowAlpha=narrow.querySelector('[data-path="Documents/alpha.txt"]');click(narrowAlpha);
click(narrow.querySelector('[data-action="toggle-preview"]'));
narrow=fmRoot();wide=narrow;await until(()=>fmRoot()?.querySelector('.fm-preview-panel'));narrow=fmRoot();wide=narrow;if(narrow.dataset.previewOpen!=='true')throw Error('narrow preview state was not exposed on the File Manager root');
const panel=narrow.querySelector('.fm-preview-panel');if(panel.getBoundingClientRect().width<380)throw Error('narrow preview did not open as its own view');
if(getComputedStyle(narrow.querySelector('.fm-content')).display!=='none')throw Error('file list stayed squeezed behind the preview');
click(panel.querySelector('[data-action="toggle-preview"]'));
await until(()=>!fmRoot()?.dataset.previewOpen&&getComputedStyle(fmRoot()?.querySelector('.fm-content')).display!=='none');narrow=fmRoot();wide=narrow;
if(narrow.querySelector('[data-path="Documents/beta.xlsx"]').getBoundingClientRect().width<=0)throw Error('file list did not return after preview');

const findMenu=(items,id)=>{for(const item of items||[]){if(item.id===id)return item;const nested=findMenu(item.items,id);if(nested)return nested;}return null;};
const search=narrow.querySelector('[data-action="search-toggle"]');click(search);narrow=fmRoot();wide=narrow;
let field=narrow.querySelector('.fm-search-input');field.value='no-such-file';field.dispatchEvent(new Event('input',{bubbles:true}));
await until(()=>!narrow.querySelector('[data-path="Documents/alpha.txt"]'));
const resultCount=()=>narrow.querySelector('.fm-status-left > span')?.textContent;
if(resultCount()!==t('desktop.fm.items_filtered',{count:0,total:2}))throw Error('empty search must exclude hidden files from the total');
if(narrow.querySelector('.fm-selection-toolbar').classList.contains('has-selection'))throw Error('filtered-out selection remained in the selection bar');
if(!findMenu(fmTest.menus,'copy')?.disabled)throw Error('copy remains enabled for a filtered-out selection');
field.value='beta.xlsx';field.dispatchEvent(new Event('input',{bubbles:true}));await until(()=>narrow.querySelectorAll('[data-path]').length===1);
if(narrow.querySelector('.fm-selection-toolbar').classList.contains('has-selection'))throw Error('a different visible result inherited the hidden selection');
if(resultCount()!==t('desktop.fm.items_filtered',{count:1,total:2}))throw Error('a hidden match must not count');
for(const [count,total] of [[2,3],[1,2]]){
    click(narrow.querySelector('[data-action="toggle-hidden"]'));narrow=fmRoot();wide=narrow;
    if(resultCount()!==t('desktop.fm.items_filtered',{count,total})||narrow.querySelectorAll('[data-path]').length!==count)throw Error('visibility toggle did not update both counts');
}
field=narrow.querySelector('.fm-search-input');
if(field.getAttribute('aria-label')!==t('desktop.fm.search_placeholder',{}))throw Error('search loses its accessible name when filled');
if(narrow.querySelector('.fm-search-clear')?.getAttribute('aria-label')!==t('desktop.fm.search_clear',{}))throw Error('clear search button needs an accessible name');
click(narrow.querySelector('[data-path="Documents/beta.xlsx"]'));
if(!narrow.querySelector('.fm-statusbar').textContent.includes('desktop.fm.selected_one'))throw Error('one selected item is still rendered with the plural label');
if(resultCount()!==t('desktop.fm.items_filtered',{count:1,total:2}))throw Error('selection changed the result count');
const propertiesAction=()=>findMenu(fmTest.menus,'properties')?.action;
const openProperties=()=>{const action=propertiesAction();if(!action)throw Error('selected file properties action was not available');action();};
openProperties();await until(()=>document.querySelector('.fm-modal-overlay .fm-properties'));
let propertiesDialog=document.querySelector('.fm-modal-overlay');
const closeProperties=propertiesDialog.querySelector('[data-close]');
const propertyValue=(key)=>propertiesDialog.querySelector('[data-fm-prop="'+key+'"]')?.textContent;
const oldModified=propertyValue('modified');
if(propertyValue('size')!=='20 B'||!oldModified)throw Error('initial properties snapshot is incorrect: '+propertiesDialog.textContent);
fmTest.betaSize=41;fmTest.modifiedAt='2026-12-28T00:45:00Z';
await FileManager.refreshLocalFileMetadata('Documents/beta.xlsx');narrow=fmRoot();
const newModified=narrow.querySelector('[data-path="Documents/beta.xlsx"] .fm-col-date')?.textContent;
if(propertyValue('size')!=='41 B'||propertyValue('modified')!==newModified||newModified===oldModified)throw Error('open properties did not refresh after Writer saved: '+propertiesDialog.textContent);
if(document.activeElement!==closeProperties)throw Error('metadata refresh moved focus out of the open properties dialog');
if(narrow.querySelector('.fm-search-input')?.value!=='beta.xlsx'||!narrow.querySelector('.fm-selection-toolbar').classList.contains('has-selection'))throw Error('properties refresh replaced other File Manager contents');
closeProperties.click();await until(()=>!propertiesDialog.isConnected);
openProperties();await until(()=>document.querySelector('.fm-modal-overlay .fm-properties'));
propertiesDialog=document.querySelector('.fm-modal-overlay');
if(propertiesDialog.querySelector('[data-fm-prop="size"]')?.textContent!=='41 B'||propertiesDialog.querySelector('[data-fm-prop="modified"]')?.textContent!==newModified)throw Error('reopened properties did not use the refreshed file metadata: '+propertiesDialog.textContent);
propertiesDialog.querySelector('[data-close]').click();await until(()=>!propertiesDialog.isConnected);
fmTest.modifiedAt='2026-12-28T01:00:00Z';await FileManager.refreshLocalFileMetadata('Documents/alpha.txt');narrow=fmRoot();wide=narrow;
if(narrow.querySelector('.fm-search-input')?.value!=='beta.xlsx'||!narrow.querySelector('.fm-selection-toolbar').classList.contains('has-selection'))throw Error('metadata refresh discarded the live filter or selection');
click(narrow.querySelector('[data-action="search-clear"]'));narrow=fmRoot();wide=narrow;
if(narrow.querySelector('[data-path="Documents/alpha.txt"] .fm-col-date')?.textContent===initialAlphaDate)throw Error('Writer metadata refresh did not update the existing file row: '+narrow.querySelector('[data-path="Documents/alpha.txt"]')?.outerHTML+' calls='+JSON.stringify(fmTest.calls));

document.querySelector('#narrow').classList.replace('narrow','wide');await until(()=>wide.clientWidth>=800);
field=wide.querySelector('.fm-search-input');click(wide.querySelector('[data-action="search-toggle"]'));wide=fmRoot();field=wide.querySelector('.fm-search-input');field.value='alpha';field.dispatchEvent(new Event('input',{bubbles:true}));
click(wide.querySelector('[data-action="toggle-split"]'));wide=fmRoot();
await until(()=>wide.querySelectorAll('.fm-pane[data-pane="left"] [data-path]').length===1&&wide.querySelectorAll('.fm-pane[data-pane="right"] [data-path]').length===1);
if(wide.querySelector('.fm-search-input').value!=='alpha')throw Error('split view lost the active search query');
click(wide.querySelector('[data-action="toggle-split"]'));wide=fmRoot();await until(()=>!wide.querySelector('.fm-pane'));
if(wide.querySelector('.fm-search-input').value!=='alpha'||wide.querySelectorAll('.fm-main [data-path]').length!==1)throw Error('leaving split view desynchronized the filter and field');
click(wide.querySelector('[data-action="search-clear"]'));wide=fmRoot();
click(wide.querySelector('[data-action="toggle-split"]'));wide=fmRoot();
await until(()=>wide.querySelector('.fm-pane[data-pane="left"] [data-path="Documents/alpha.txt"]')&&wide.querySelector('.fm-pane[data-pane="right"] [data-path="Documents/alpha.txt"]'));
const staleInactiveDate=wide.querySelector('.fm-pane[data-pane="right"] [data-path="Documents/alpha.txt"] .fm-col-date')?.textContent;
fmTest.modifiedAt='2026-12-28T02:00:00Z';FileManager.navigateTo('narrow','Other');
await until(()=>document.querySelector('#narrow .fm-pane[data-pane="left"] [data-path="Other/other.txt"]'));
await FileManager.refreshLocalFileMetadata('Documents/alpha.txt');wide=fmRoot();
const inactiveDate=wide.querySelector('.fm-pane[data-pane="right"] [data-path="Documents/alpha.txt"] .fm-col-date')?.textContent;
if(!inactiveDate||inactiveDate===staleInactiveDate)throw Error('metadata refresh did not redraw the matching inactive split pane: '+JSON.stringify({before:staleInactiveDate,after:inactiveDate,calls:fmTest.calls,left:wide.querySelector('.fm-pane[data-pane="left"] .fm-pane-path')?.textContent,right:wide.querySelector('.fm-pane[data-pane="right"] .fm-pane-path')?.textContent,row:wide.querySelector('.fm-pane[data-pane="right"] [data-path="Documents/alpha.txt"]')?.outerHTML}));
click(wide.querySelector('[data-action="toggle-split"]'));wide=fmRoot();await until(()=>!wide.querySelector('.fm-pane'));
FileManager.navigateTo('narrow','');await until(()=>document.querySelector('#narrow [data-path="root.txt"]'));wide=fmRoot();
const staleRootDate=wide.querySelector('[data-path="root.txt"] .fm-col-date')?.textContent;
fmTest.rootModifiedAt='2026-12-28T02:30:00Z';await FileManager.refreshLocalFileMetadata('root.txt');wide=fmRoot();
const refreshedRootDate=wide.querySelector('[data-path="root.txt"] .fm-col-date')?.textContent;
if(!refreshedRootDate||refreshedRootDate===staleRootDate)throw Error('metadata refresh skipped a workspace-root file');
FileManager.navigateTo('narrow','Documents');await until(()=>document.querySelector('#narrow [data-path="Documents/alpha.txt"]'));wide=fmRoot();

click(wide.querySelector('[data-action="new-tab"]'));wide=fmRoot();await until(()=>wide.querySelectorAll('.fm-tab').length===2);
let tabs=[...wide.querySelectorAll('.fm-tab')];
if(tabs.filter(tab=>tab.tabIndex===0).length!==1||tabs.filter(tab=>tab.tabIndex===-1).length!==1)throw Error('tabs do not expose one roving tabindex');
if(!wide.querySelector('.fm-tab-new').getAttribute('aria-label')||![...wide.querySelectorAll('.fm-tab-close')].every(button=>button.getAttribute('aria-label')))throw Error('tab controls lack accessible names');
click(tabs[0]);wide=fmRoot();await until(()=>wide.querySelector('.fm-tab.active')?.dataset.tabIndex==='0');
tabs=[...wide.querySelectorAll('.fm-tab')];tabs[0].focus();tabs[0].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));wide=fmRoot();
await until(()=>fmRoot()?.querySelector('.fm-tab.active')?.dataset.tabIndex==='1'&&document.activeElement?.dataset.tabIndex==='1');wide=fmRoot();

const alpha=wide.querySelector('[data-path="Documents/alpha.txt"]');click(alpha);alpha.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:5,clientY:5}));
const properties=fmTest.contextMenu.find(item=>String(item.label||'').startsWith('desktop.fm.properties'));if(!properties)throw Error('properties action missing from file context menu: '+JSON.stringify(fmTest.contextMenu.map(item=>item.label))+' errors='+JSON.stringify(__errors));await properties.action();
const dialog=document.querySelector('dialog.fm-modal-overlay');
if(!dialog?.open||dialog.getAttribute('aria-modal')!=='true'||!document.getElementById(dialog.getAttribute('aria-labelledby')))throw Error('properties are not presented by a named modal dialog');
if(!dialog.contains(document.activeElement))throw Error('focus did not enter the properties dialog');
wide.querySelector('.fm-search-input').focus();if(!dialog.contains(document.activeElement))throw Error('focus escaped behind the modal dialog');
}`)
	page.Keyboard.MustType(input.Escape)
	waitForJSBool(t, page, `()=>!document.querySelector('dialog.fm-modal-overlay')?.open&&document.activeElement?.dataset?.path==='Documents/alpha.txt'`)
	page.MustEval(`async()=>{
const until=async predicate=>{const end=Date.now()+5000;while(Date.now()<end){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw Error('timed out');};
const deleteActions=key=>{
    const button=document.querySelector('#narrow [data-action="selection-delete"]');
    const item=fmTest.menus.flatMap(menu=>menu.items||[]).find(entry=>entry.id==='delete');
    const context=fmTest.contextMenu.find(entry=>entry.label===t(key,{}));
    if(item?.labelKey!==key||button?.title!==t(key,{})||button?.getAttribute('aria-label')!==t(key,{})||!context)throw Error('delete labels disagree for '+key);
    return context;
};
FileManager.navigateTo('narrow','Trash');await until(()=>document.querySelector('#narrow [data-path="Trash/old.txt"]'));
const old=document.querySelector('#narrow [data-path="Trash/old.txt"]');old.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));old.click();old.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:5,clientY:5}));
const restore=fmTest.contextMenu.find(item=>String(item.label||'').startsWith('desktop.fm.restore'));if(!restore)throw Error('restore action missing for Trash selection');
const pending=restore.action();await until(()=>document.querySelector('.fm-modal-overlay'));
const confirm=document.querySelector('.fm-modal-overlay');
if(!confirm.textContent.includes('restore_destination_confirm_single')||!confirm.textContent.includes('Projects')||!confirm.textContent.includes('old.txt')||confirm.querySelector('[data-confirm]')?.textContent!==t('desktop.fm.restore',{}))throw Error('restore must name one file and its destination before confirming');
confirm.querySelector('[data-confirm]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));confirm.querySelector('[data-confirm]').click();await pending;
if(fmTest.pickerCalls.at(-1)?.mode!=='select-folder'||fmTest.restores.at(-1)?.destination!=='Projects'||fmTest.restores.at(-1)?.paths[0]!=='Trash/old.txt')throw Error('restore did not use the explicitly chosen destination');

await until(()=>document.querySelector('#narrow [data-path^="Trash/Notes/"]'));
const note=document.querySelector('#narrow [data-path^="Trash/Notes/"]');note.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));note.click();note.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:5,clientY:5}));
const restoreNote=fmTest.contextMenu.find(item=>String(item.label||'').startsWith('desktop.fm.restore'));const pickerCount=fmTest.pickerCalls.length;if(!restoreNote)throw Error('restore action missing for Notes Trash selection');await restoreNote.action();
if(fmTest.pickerCalls.length!==pickerCount||fmTest.restores.at(-1)?.destination!==undefined||fmTest.restores.at(-1)?.paths[0]!==note.dataset.path)throw Error('Notes restore did not keep its recorded destination');

await until(()=>document.querySelector('#narrow [data-path="Trash/old.txt"]'));
const trashRow=document.querySelector('#narrow [data-path="Trash/old.txt"]');trashRow.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));trashRow.click();trashRow.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:5,clientY:5}));
const remove=deleteActions('desktop.fm.delete_permanently');
const deleting=remove.action();await until(()=>document.querySelector('.fm-modal-overlay'));
const permanent=document.querySelector('.fm-modal-overlay');
if(!permanent.textContent.includes('delete_permanently')||!permanent.textContent.includes('old.txt'))throw Error('permanent delete confirmation does not name its target or consequence');
if(!permanent.textContent.includes('delete_permanently_message_single'))throw Error('permanent deletion must explain that it cannot be undone');
if(document.activeElement!==permanent.querySelector('[data-cancel]'))throw Error('permanent deletion did not focus Cancel first');
permanent.querySelector('[data-cancel]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));permanent.querySelector('[data-cancel]').click();await deleting;
if(fmTest.deletes.length)throw Error('cancelled permanent deletion changed a file');

FileManager.navigateTo('narrow','Documents');await until(()=>document.querySelector('#narrow [data-path="Documents/alpha.txt"]'));
const documentRow=document.querySelector('#narrow [data-path="Documents/alpha.txt"]');documentRow.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));documentRow.click();documentRow.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:5,clientY:5}));
const move=deleteActions('desktop.fm.move_to_trash');const moving=move.action();await until(()=>document.querySelector('.fm-modal-overlay'));
const moveConfirm=document.querySelector('.fm-modal-overlay');if(!moveConfirm.textContent.includes('move_to_trash')||!moveConfirm.textContent.includes('alpha.txt'))throw Error('workspace delete confirmation does not name its consequence or target');
if(!moveConfirm.textContent.includes('move_to_trash_message_single'))throw Error('single move must explain how to restore the file');
moveConfirm.querySelector('[data-cancel]').click();await moving;if(fmTest.moves.length)throw Error('cancelled move-to-Trash confirmation changed a file');
if(__errors.length)throw Error(__errors.join('\n'));
}`)
}

func fileManagerSplitPage(t *testing.T) *rod.Page {
	t.Helper()
	requirePrecisionBrowserSmoke(t)
	parts := []string{
		"js/desktop/file-manager/core-render.js",
		"js/desktop/file-manager/core-render-components.js",
		"js/desktop/file-manager/actions-input.js",
		"js/desktop/file-manager/actions-operations.js",
		"js/desktop/file-manager/tabs.js",
		"js/desktop/file-manager/preview-panel.js",
		"js/desktop/file-manager/advanced-actions.js",
		"js/desktop/file-manager/storage.js",
		"js/desktop/file-manager/storage-actions.js",
		"js/desktop/file-manager/lifecycle-export.js",
	}
	var bundle strings.Builder
	for _, path := range parts {
		content, err := Content.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		bundle.Write(content)
		bundle.WriteByte('\n')
	}
	css, err := Content.ReadFile("css/desktop-app-file-manager.css")
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = fmt.Fprintf(w, `<!doctype html><meta charset="utf-8"><style>%s
html,body{margin:0;padding:12px;background:#1a1a1a;color:white;font:14px sans-serif}.fm-test-host{height:720px;width:1280px;display:block}#two{width:900px}</style>
<div id="one" class="fm-test-host"></div><div id="two" class="fm-test-host"></div>
<script>
window.__errors=[];window.addEventListener('error',event=>__errors.push(event.error?.stack||event.message));
window.fmTest={menus:{},delayPath:'',pending:[],calls:[],moves:[],renamePatch:false,patchFailure:false,holdPatch:false,pendingPatches:[],failNextReadPath:'',rename:null,extraName:'',notifications:[],files(path){if(path==='Other')return [{path:'Other/other.txt',name:'other.txt',type:'file',size:6}];if(path==='Documents/Loading')return [{path:'Documents/Loading/late-left.txt',name:'late-left.txt',type:'file',size:1}];const files=[
{path:'Documents/alpha.txt',name:'alpha.txt',type:'file',size:12},
{path:'Documents/beta.xlsx',name:'beta.xlsx',type:'file',size:20},
{path:'Documents/gamma.md',name:'gamma.md',type:'file',size:8},
...Array.from({length:60},(_,index)=>{const name='zitem-'+String(index).padStart(2,'0')+'.txt';return {path:'Documents/'+name,name,type:'file',size:index+1};})];if(fmTest.extraName)files.push({path:'Documents/'+fmTest.extraName,name:fmTest.extraName,type:'file',size:7});return fmTest.rename?files.map(file=>file.path===fmTest.rename.old_path?{...file,path:fmTest.rename.new_path,name:fmTest.rename.new_path.split('/').pop()}:file):files;}};
window.api=async (url,options={})=>{if(options.method==='PATCH'){const body=JSON.parse(options.body);fmTest.moves.push(body);if(fmTest.patchFailure){fmTest.patchFailure=false;fmTest.renamePatch=false;throw new Error('forced rename PATCH failure');}const finish=()=>{if(fmTest.renamePatch){fmTest.rename=body;fmTest.renamePatch=false;}return {path:body.new_path};};if(fmTest.holdPatch&&fmTest.renamePatch)return new Promise(resolve=>fmTest.pendingPatches.push(()=>resolve(finish())));return finish();}const u=new URL(url,location.origin);if(u.pathname==='/api/desktop/files'){const path=u.searchParams.get('path')||'';if(path===fmTest.delayPath){fmTest.delayPath='';const files=fmTest.files(path);return new Promise(resolve=>fmTest.pending.push({resolve:()=>resolve({files})}));}fmTest.calls.push(path);if(fmTest.failNextReadPath&&path===fmTest.failNextReadPath){fmTest.failNextReadPath='';throw Object.assign(new Error('forced metadata read failure'),{status:404});}return {files:fmTest.files(path)};}return {};};
window.t=(key,values)=>key+(values?' '+JSON.stringify(values):'');window.esc=(value)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
window.iconMarkup=()=>'';window.iconForFile=()=>'';window.iconForDirectory=()=>'';window.showNotification=()=>{};window.isReadonly=()=>false;window.maxFileSize=()=>0;window.formatDate=value=>String(value||'');window.fmtBytes=value=>String(value||0)+' B';
</script><script src="/fm.js"></script><script>
const callbacks=id=>({directories:[],api:window.api,t:window.t,esc:window.esc,readonly:false,fmtBytes:window.fmtBytes,iconMarkup:window.iconMarkup,
iconForFile:window.iconForFile,iconForDirectory:window.iconForDirectory,setWindowMenus(windowId,menus){fmTest.menus[windowId]=menus;},clearWindowMenus(){},showNotification:notice=>fmTest.notifications.push(notice),openFileDialog:async()=>({canceled:true}),restoreFromTrash:async paths=>paths,moveToTrash:async paths=>paths});
FileManager.render(document.querySelector('#one'),'fm-one','Documents',callbacks('fm-one'));
FileManager.render(document.querySelector('#two'),'fm-two','Documents',callbacks('fm-two'));
</script>`, string(css))
	})
	mux.HandleFunc("/api/desktop/download", func(w http.ResponseWriter, r *http.Request) {
		name := r.URL.Query().Get("path")
		if r.Method != http.MethodGet || name != "Documents/alpha.txt" || r.Header.Get("Range") != "bytes=0-65535" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/plain")
		w.Header().Set("Content-Disposition", "attachment")
		http.ServeContent(w, r, name, time.Time{}, strings.NewReader("<b>plain text</b>"+strings.Repeat("x", 70000)))
	})
	mux.HandleFunc("/fm.js", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/javascript")
		_, _ = w.Write([]byte(bundle.String()))
	})
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	page := newSmokeBrowser(t).MustPage().Timeout(30 * time.Second)
	t.Cleanup(func() { page.Close() })
	page.MustNavigate(server.URL + "/fixture").MustWaitLoad()
	return page
}

func TestFileManagerPreviewRoutesAndQuickLookBrowser(t *testing.T) {
	page := fileManagerSplitPage(t)
	waitForJSBool(t, page, `()=>!!document.querySelector('#one [data-path="Documents/alpha.txt"]')`)
	page.MustElement(`#one .fm-toolbar [data-action="toggle-preview"]`).MustClick()
	page.MustElement(`#one [data-path="Documents/alpha.txt"]`).MustClick()
	waitForJSBool(t, page, `()=>!!document.querySelector('#one .fm-preview-text-pre,#one .fm-preview-text-error')`)
	page.MustEval(`() => {
const pre=document.querySelector('#one .fm-preview-text-pre');
if(!pre||pre.children.length||pre.textContent!=='<b>plain text</b>'+'x'.repeat(483)+'...')throw Error('missing or unsafe excerpt');
}`)
	page.Keyboard.MustType(input.Space)
	waitForJSBool(t, page, `()=>document.querySelector('dialog.fm-quick-look-overlay[open] .fm-quick-look-text')?.textContent.length>=65536`)
	page.MustEval(`() => {
const dialog=document.querySelector('.fm-quick-look-overlay');
const text=dialog.querySelector('.fm-quick-look-text');
if(!dialog.contains(document.activeElement)||text.children.length||text.textContent!=='<b>plain text</b>'+'x'.repeat(65519))throw Error('Quick Look did not display bounded plain text in a focused dialog');
}`)
	page.Keyboard.MustType(input.Delete, input.Escape)
	waitForJSBool(t, page, `()=>!document.querySelector('.fm-quick-look-overlay')`)
	page.Keyboard.MustType(input.Space)
	page.MustElement(".fm-quick-look-overlay [data-close-ql]").MustClick()
	waitForJSBool(t, page, `()=>!document.querySelector('.fm-quick-look-overlay')`)
	page.Keyboard.MustType(input.Space)
	waitForJSBool(t, page, `()=>document.activeElement.matches('.fm-quick-look-overlay [data-close-ql]')`)
	page.Keyboard.MustType(input.Space)
	waitForJSBool(t, page, `()=>!document.querySelector('.fm-quick-look-overlay')`)
	page.MustEval(`async() => {
const row=document.querySelector('#one [data-path="Documents/alpha.txt"]');
if(document.activeElement!==row||!row.classList.contains('selected'))throw Error('Escape did not return to selected row');
fmTest.extraName='clip.M4A';
await FileManager.refreshLocalInstances();
document.querySelector('#one [data-path="Documents/clip.M4A"]').click();
const audio=document.querySelector('#one .fm-preview-audio-preview');
if(!audio)throw Error('mixed-case audio did not get an audio preview');
const url=new URL(audio.src);
if(url.pathname!=='/api/desktop/download'||url.searchParams.get('path')!=='Documents/clip.M4A'||url.searchParams.get('inline')!=='1')throw Error('media preview must use the inline download route');
if(__errors.length)throw Error(__errors.join('\\n'));
window.fetch=async (url,options={})=>{
const u=new URL(url,location.href);
if(u.pathname==='/api/desktop/storage/sources')return Response.json({gog:true,gog_accounts:[{id:'sender',name:'Test',write:false}]});
if(u.pathname==='/api/desktop/storage/files')return Response.json({files:[{type:'file',path:'docs/item',item_id:'id#7',parent_id:'docs',name:'same.txt',size:5},{type:'file',path:'docs/unrelated',name:'other.txt',size:4}]});
const q=u.searchParams;
if(u.pathname!=='/api/desktop/storage/content'||q.get('provider')!=='gog'||q.get('account_id')!=='sender'||q.get('item_id')!=='id#7'||q.get('parent_id')!=='docs'||q.get('path')!=='docs/item'||q.get('preview')!=='text'||options.headers?.Range)throw Error('wrong preview identity');
return new Response('cloud');
};
document.dispatchEvent(new CustomEvent('aurago:desktop-policy'));
}`)
	waitForJSBool(t, page, `()=>!!document.querySelector('#one [data-storage-provider="gog"]')`)
	page.MustElement(`#one [data-storage-provider="gog"]`).MustClick()
	page.MustElement(`#one [data-path="docs/item"]`).MustClick()
	waitForJSBool(t, page, `()=>document.querySelector('#one .fm-preview-text-pre')?.textContent==='cloud'`)
	page.Keyboard.MustType(input.Space)
	waitForJSBool(t, page, `()=>document.querySelector('.fm-quick-look-text')?.textContent==='cloud'`)
	page.Keyboard.MustType(input.Escape)
	page.MustElement(`#one [data-action="search-toggle"]`).MustClick()
	page.MustElement("#one .fm-search-input").MustInput("same")
	waitForJSBool(t, page, `()=>document.querySelector('#one .fm-status-left > span')?.textContent===t('desktop.fm.items_filtered',{count:1,total:2})`)
}

func TestFileManagerPaneNavigationLabelsBrowser(t *testing.T) {
	page := fileManagerSplitPage(t)
	waitForJSBool(t, page, `()=>!!document.querySelector('#one [data-path="Documents/alpha.txt"]')`)
	page.MustElement("#one .fm-tab-new").MustClick()
	waitForJSBool(t, page, `()=>document.querySelectorAll('#one .fm-tab').length===2&&!!document.querySelector('#one [data-path="Documents/alpha.txt"]')`)
	page.MustElement(`#one [data-action="toggle-split"]`).MustClick()
	page.MustElement(`#one [data-action="search-toggle"]`).MustClick()
	page.MustElement("#one .fm-search-input").MustInput("alpha")
	page.MustElement(`#one [data-pane="right"] [data-path="Documents/beta.xlsx"]`).MustClick()
	page.MustEval(`()=>FileManager.navigateTo('fm-one','Other')`)
	waitForJSBool(t, page, `()=>!!document.querySelector('#one .fm-pane.active [data-path="Other/other.txt"]')`)
	check := func(folder, query string) {
		t.Helper()
		page.MustEval(`(folder,query)=>{
const get=s=>document.querySelector('#one '+s);
const tab=get('.fm-tab[aria-selected="true"]');
const close=tab.closest('.fm-tab-wrap').querySelector('.fm-tab-close');
const search=get('.fm-search-input');
const view=[get('.fm-pane.active .fm-pane-path').textContent,tab.getAttribute('aria-label'),tab.querySelector('.fm-tab-title').textContent,tab.querySelector('.fm-tab-title').title];
if(view.some(x=>x!==folder)||![close.title,close.getAttribute('aria-label')].every(x=>x.endsWith(': '+folder))||search.value!==query||get('[data-fm-search]').hidden!==!query)throw Error('inconsistent active pane '+JSON.stringify([view,close.title,search.value,search.getClientRects().length]));
if(!get('.fm-pane.active .fm-pane-header')?.contains(search))throw Error('filter belongs to the wrong pane');
const expected=query?t('desktop.fm.items_filtered',{count:query==='alpha'?1:60,total:63}):t('desktop.fm.items_one',{count:1});
if(get('.fm-status-left > span')?.textContent!==expected)throw Error('result count belongs to the wrong pane');
if(!get('.fm-pane.active .selected')?.contains(document.activeElement))throw Error('lost row click while changing panes '+JSON.stringify([folder,query,document.activeElement?.dataset.path]));
}`, folder, query)
	}
	for i := 0; i < 2; i++ {
		page.MustElement(`#one [data-pane="left"] [data-path="Documents/alpha.txt"]`).MustClick()
		check("Documents", "alpha")
		page.MustElement(`#one [data-pane="right"] [data-path="Other/other.txt"]`).MustClick()
		check("Other", "")
	}
	page.MustElement(`#one [data-pane="left"] [data-path="Documents/alpha.txt"]`).MustFocus()
	check("Documents", "alpha")
	page.MustEval(`() => {
const input=document.querySelector('#one .fm-search-input');
input.value='zitem';
input.dispatchEvent(new Event('input',{bubbles:true}));
}`)
	page.MustElement(`#one [data-pane="right"] [data-path="Other/other.txt"]`).MustClick()
	page.MustEval(`()=>document.querySelector('#one [data-path="Documents/zitem-59.txt"]').scrollIntoView({block:'end'})`)
	page.MustElement(`#one [data-path="Documents/zitem-59.txt"]`).MustClick()
	check("Documents", "zitem")
	page.MustElement(`#one [data-pane="right"] [data-path="Other/other.txt"]`).MustFocus()
	check("Other", "")
	page.MustElement(`#one .fm-tab[aria-selected="true"]`).MustFocus()
	page.Keyboard.MustType(input.ArrowLeft)
	waitForJSBool(t, page, `()=>document.activeElement.matches('#one .fm-tab[data-tab-index="0"]')&&!!document.querySelector('#one .fm-pane.active [data-path="Documents/alpha.txt"]')`)
	page.Keyboard.MustType(input.ArrowRight)
	waitForJSBool(t, page, `()=>document.activeElement.matches('#one .fm-tab[data-tab-index="1"][aria-label="Other"]')&&!!document.querySelector('#one .fm-pane.active [data-path="Other/other.txt"]')`)
	page.MustElement(`#one [data-action="back"]`).MustClick()
	waitForJSBool(t, page, `()=>!!document.querySelector('#one .fm-tab[aria-selected="true"][aria-label="Documents"]')&&!!document.querySelector('#one .fm-pane.active [data-path="Documents/alpha.txt"]')`)
	page.MustElement(`#one [data-action="forward"]`).MustClick()
	waitForJSBool(t, page, `()=>!!document.querySelector('#one .fm-tab[aria-selected="true"][aria-label="Other"]')&&!!document.querySelector('#one .fm-pane.active [data-path="Other/other.txt"]')`)
	page.MustElement(`#one .fm-tab-close[data-tab-index="1"]`).MustClick()
	waitForJSBool(t, page, `()=>document.querySelectorAll('#one .fm-tab').length===1&&!__errors.length`)
}

func TestFileManagerRefreshKeepsFilteredWindowsBrowser(t *testing.T) {
	page := fileManagerSplitPage(t)
	waitForJSBool(t, page, `()=>document.querySelectorAll('[data-path="Documents/alpha.txt"]').length===2`)
	page.MustEval(`async()=>{
const get=s=>document.querySelector(s),count=s=>document.querySelectorAll(s).length;
const click=s=>{const el=get(s);el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));el.click()};
const filter=(id,value)=>{
    click(id+' [data-action="search-toggle"]');
    const input=get(id+' .fm-search-input');
    input.value=value;
    input.dispatchEvent(new Event('input',{bubbles:true}));
};
click('#one [data-action="toggle-split"]');
filter('#one',' zitem-0 ');
if(count('#one .fm-pane.active [data-path]')!==10)throw Error('surrounding spaces changed the number of matches before refresh');
click('#one .fm-pane.active [data-path="Documents/zitem-00.txt"]');
click('#one .fm-toolbar [data-action="toggle-preview"]');
const preview=()=>get('#one .fm-preview-name-title')?.textContent;
if(preview()!=='zitem-00.txt')throw Error('missing initial preview');
filter('#two','beta');
click('#two [data-path="Documents/beta.xlsx"]');
const search=get('#two .fm-search-input');
search.focus();
if(count('#one .fm-pane.active [data-path]')!==10 || count('#one .selected')!==1 || count('#two [data-path]')!==1)throw Error('missing filtered selection');
const all=fmTest.files;
fmTest.files=path=>all(path).filter(file=>file.name!=='zitem-00.txt');
fmTest.calls.length=0;
await FileManager.refreshLocalInstances();
if(get('#one .fm-search-input').value!==' zitem-0 '||count('#one .fm-pane.active [data-path]')!==9||count('#one .selected'))throw Error('refresh lost a filter or kept a removed selection');
if(count('#one [data-path="Documents/zitem-00.txt"]')||count('#one .fm-pane:not(.active) [data-path]')!==62)throw Error('inactive pane kept stale entries');
if(document.activeElement!==search||search.value!=='beta'||count('#two [data-path="Documents/beta.xlsx"].selected')!==1)throw Error('refresh reset the other window');
if(fmTest.calls.length!==2||fmTest.calls.some(path=>path!=='Documents'))throw Error('same directory reloaded per pane');
if(preview()||!get('#one .fm-preview-empty'))throw Error('removed item still visible in the preview');
click('#one .fm-pane.active [data-path="Documents/zitem-01.txt"]');
if(preview()!=='zitem-01.txt')throw Error('new selection did not update the preview');
const body=get('#one .fm-preview-body');
await FileManager.refreshLocalInstances();
if(get('#one .fm-preview-body')!==body)throw Error('refresh restarted unchanged preview');
const originalFetch=window.fetch,pending=[],signals=[];
window.fetch=(url,options)=>String(url).startsWith('/api/desktop/download?')?new Promise(resolve=>{pending.push(resolve);signals.push(options.signal)}):originalFetch(url,options);
const row=get('#one .fm-pane.active [data-path="Documents/zitem-01.txt"]');
if(document.activeElement!==row)throw Error('refresh lost the focused row before keyboard selection');
row.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
if(preview()!=='zitem-02.txt'||document.activeElement.dataset.path!=='Documents/zitem-02.txt')throw Error('keyboard selection skipped the preview');
fmTest.files=path=>all(path).map(file=>file.name==='zitem-02.txt'?{...file,size:12}:file);
await FileManager.refreshLocalInstances();
if(pending.length!==2)throw Error('changed item did not reload exactly once');
if(!signals[0].aborted||signals[1].aborted)throw Error('unneeded preview request still running');
pending[1](new Response('new'));
await new Promise(requestAnimationFrame);
pending[0](new Response('old'));
await new Promise(requestAnimationFrame);
window.fetch=originalFetch;
if(get('#one .fm-preview-text-pre')?.textContent!=='new')throw Error('late excerpt overwrote a newer preview');
fmTest.files=path=>all(path).map(file=>file.name==='zitem-03.txt'?{...file,type:'directory'}:file);
await FileManager.refreshLocalInstances();
click('#one .fm-pane.active [data-path="Documents/zitem-03.txt"]');
const calc='#one [data-action="calc-folder-size"]';
get(calc).focus();
click(calc);
if(get(calc)||get('#one .fm-preview-info-val[data-preview-folder-size]')?.dataset.previewFolderSize!=='Documents/zitem-03.txt')throw Error('folder size control lost its action');
click('#one .fm-pane.active [data-path="Documents/zitem-04.txt"]');
search.focus();
fmTest.files=path=>all(path).filter(file=>!file.name.startsWith('zitem-0'));
await FileManager.refreshLocalInstances();
if(get('#one .fm-search-input').value!==' zitem-0 '||get('#one [data-fm-search]').hidden||count('#one .fm-pane.active [data-path]'))throw Error('last match removal closed the filter');
const status=()=>get('#one .fm-status-left > span')?.textContent;
if(status()!==t('desktop.fm.items_filtered',{count:0,total:53}))throw Error('removing the final match left a stale total');
fmTest.files=all;
fmTest.failNextReadPath='Documents';
await FileManager.refreshLocalInstances();
if(count('#one [data-path]')||fmTest.notifications.at(-1)?.message!==t('desktop.fm.error_load',{}))throw Error('unreadable directory left stale entries or no warning');
if(status()!==t('desktop.fm.storage_offline',{}))throw Error('offline folder looked empty');
if(document.activeElement!==search||count('#two [data-path="Documents/beta.xlsx"].selected')!==1)throw Error('failed refresh affected another window');
await FileManager.refreshLocalInstances();
if(count('#one .fm-pane.active [data-path]')!==10||count('#one .selected'))throw Error('recovery lost the filter or revived a selection');
if(status()!==t('desktop.fm.items_filtered',{count:10,total:63}))throw Error('recovery lost the filter total');
window.fetch=async(url,options)=>{
    options.signal.throwIfAborted();
    return new Response('other pane');
};
click('#one .fm-pane:not(.active)');
click('#one .fm-pane.active [data-path="Documents/alpha.txt"]');
await new Promise(requestAnimationFrame);
window.fetch=originalFetch;
if(get('#one .fm-preview-text-pre')?.textContent!=='other pane')throw Error('preview inherited an aborted request after switching panes');
FileManager.navigateTo('fm-one','Other');
}`)
	waitForJSBool(t, page, `()=>!!document.querySelector('#one .fm-pane.active [data-path="Other/other.txt"]')`)
	page.MustEval(`async()=>{
fmTest.calls.length=0;
fmTest.extraName='zitem-0-new.txt';
fmTest.failNextReadPath='Other';
await FileManager.refreshLocalInstances();
const count=s=>document.querySelectorAll(s).length;
if(count('#one .fm-pane.active [data-path]')||count('#one .fm-pane:not(.active) [data-path]')!==11)throw Error('missing active folder left stale files or blocked the other folder');
if(fmTest.calls.sort().join(',')!=='Documents,Documents,Other'||fmTest.notifications.length!==2)throw Error('full refresh missed a folder or reported a failed listing twice');
if(count('#two [data-path="Documents/beta.xlsx"].selected')!==1)throw Error('other window lost selection after folder removal');
if(__errors.length)throw Error(__errors.join('\\n'));
}`)
	page.MustElement(`#one .fm-pane:not(.active) [data-path="Documents/zitem-0-new.txt"]`).MustClick()
	page.MustEval(`() => {
const root=document.querySelector('#one .file-manager');
const field=root.querySelector('.fm-search-input');
const status=()=>root.querySelector('.fm-status-left > span')?.textContent;
if(field.value!==' zitem-0 '||status()!==t('desktop.fm.items_filtered',{count:11,total:64}))throw Error('refreshed pane changed the query or match count');
field.value='   ';field.dispatchEvent(new Event('input',{bubbles:true}));
if(status()!==t('desktop.fm.items',{count:64}))throw Error('whitespace alone must not filter a directory');
}`)
}

func TestFileManagerUnavailableDirectoryBrowser(t *testing.T) {
	page := fileManagerSplitPage(t)
	waitForJSBool(t, page, `()=>!!document.querySelector('#one [data-path="Documents/alpha.txt"]')`)
	page.MustElement(`#one [data-action="toggle-split"]`).MustClick()
	page.MustElement(`#one [data-pane="right"] [data-path="Documents/beta.xlsx"]`).MustClick()
	page.MustEval(`()=>FileManager.navigateTo('fm-one','Other')`)
	waitForJSBool(t, page, `()=>!!document.querySelector('#one [data-path="Other/other.txt"]')`)
	page.MustElement(`#one [data-action="search-toggle"]`).MustClick()
	page.MustElement("#one .fm-search-input").MustInput("other")
	page.MustElement(`#one [data-pane="left"] [data-path="Documents/alpha.txt"]`).MustClick()
	page.MustElement(`#one .fm-toolbar [data-action="toggle-preview"]`).MustClick()
	page.MustEval(`async()=>{
		const get=s=>document.querySelector(s);
		const originalFetch=window.fetch;
		fmTest.transfers=0;
		window.fetch=async(url,options)=>{
			if(String(url).includes('/api/desktop/storage/transfer')){
				fmTest.transfers++;
				throw Error('unexpected storage transfer');
			}
			return originalFetch(url,options);
		};
		fmTest.failNextReadPath='Other';
		await FileManager.refreshLocalInstances();
		const panel=get('#one [data-pane="right"] [data-fm-main]');
		if(!panel.closest('.fm-pane').querySelector('.fm-pane-path').textContent.includes('Other'))throw Error('unavailable pane lost its path');
		if(!panel.querySelector('[data-fm-retry]')||!panel.textContent.includes('desktop.fm.error_load')||/empty_folder|no_results|forced metadata/.test(panel.textContent))throw Error('missing directory looked empty or showed raw error');
		for(const target of [panel,get('#one [data-pane="right"] .fm-pane-header')]){
			const data=new DataTransfer();
			data.setData('application/x-aurago-storage-files',JSON.stringify({entries:[{provider:'webdav',path:'x'}]}));
			target.dispatchEvent(new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true}));
			if(get('.fm-upload-overlay')||fmTest.moves.length)throw Error('drop allowed on unavailable pane '+target.className);
		}
		if(!get('#one [data-pane="left"] .selected')||get('#one [data-readonly]')||get('#two [data-fm-retry]'))throw Error('inactive failure blocked a healthy listing');
		const transfer=FileManager.transferStorage('fm-one',[{provider:'webdav',path:'x'}],{provider:'local',path:'Other'},'move');
		if(get('.fm-upload-overlay')||await transfer!==false||await FileManager.dropDesktopFiles('fm-one',['Documents/alpha.txt'],'Other')!==false||fmTest.moves.length)throw Error('explicit destination ignored the unavailable pane');
	}`)
	page.MustElement(`#one [data-pane="right"] .fm-pane-header`).MustClick()
	page.MustEval(`async()=>{
		const get=s=>document.querySelector(s);
		const actions=fmTest.menus['fm-one'].flatMap(m=>m.items);
		if(!get('#one [data-readonly="true"]')||['new-file','new-folder','upload','paste','open-terminal'].some(id=>!actions.find(a=>a.id===id)?.disabled))throw Error('unavailable folder still accepts file actions');
		if(await FileManager.dropDesktopFiles('fm-one',['Documents/alpha.txt'])!==false||fmTest.moves.length)throw Error('desktop drop moved a file into a missing folder');
		if(await FileManager.transferStorage('fm-one',[{provider:'webdav',path:'x'}],null,'move')!==false)throw Error('storage drop accepted a missing target');
		const blocked=FileManager.transferStorage('fm-one',[{provider:'webdav',path:'x'}],{provider:'local',path:'Other'},'move');
		if(get('.fm-upload-overlay')||await blocked!==false)throw Error('desktop clipboard attempted a transfer to the missing folder');
		get('#one [data-fm-retry]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
		if(get('.fm-context-item[data-action="new-file"]:not(.disabled)')||get('.fm-context-item[data-action="open-terminal"]:not(.disabled)')||!get('.fm-context-item[data-action="refresh"]:not(.disabled)'))throw Error('unsafe commands in the context menu');
		fmTest.failNextReadPath='Other';
		get('.fm-context-item[data-action="refresh"]').click();
	}`)
	waitForJSBool(t, page, `()=>fmTest.notifications.length===2 && !!document.querySelector('#one .fm-pane.active [data-fm-retry]')`)
	page.MustEval(`()=>{document.querySelector('#one .fm-pane.active [data-fm-retry]').focus();document.querySelector('#one').style.width='390px'}`)
	waitForJSBool(t, page, `()=>document.querySelectorAll('#one .fm-pane').length===1`)
	page.MustEval(`()=>{
		const host=document.querySelector('#one'), retry=host.querySelector('.fm-pane.active [data-fm-retry]');
		const r=retry.getBoundingClientRect();
		const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
		if(!r.width||!retry.contains(top)||document.activeElement!==retry)throw Error('narrow retry covered or unfocused: '+top?.className+' / '+document.activeElement.tagName);
		const toggle=host.querySelector('.fm-toolbar [data-action="toggle-preview"]');
		if(!toggle.disabled||toggle.getAttribute('aria-pressed')!=='false'||host.querySelector('.fm-preview-panel')?.getClientRects().length)throw Error('preview action still covers an unavailable folder');
		if(host.querySelector('.fm-search-input').value!=='other')throw Error('narrow retry lost the filter');
		host.style.width='1280px';
	}`)
	waitForJSBool(t, page, `()=>document.querySelectorAll('#one .fm-pane').length===2`)
	page.MustEval(`()=>{
		if(document.activeElement!==document.querySelector('#one [data-pane="right"] [data-fm-retry]'))throw Error('wide retry lost focus');
	}`)
	page.MustElement(`#one [data-pane="left"] [data-path="Documents/alpha.txt"]`).MustClick()
	page.MustEval(`()=>{fmTest.calls.length=0;fmTest.delayPath='Other'}`)
	page.MustElement(`#one [data-pane="right"] [data-fm-retry]`).MustClick()
	page.Keyboard.MustType(input.Enter)
	page.MustEval(`()=>{document.querySelector('#one').style.width='390px'}`)
	waitForJSBool(t, page, `()=>document.querySelectorAll('#one .fm-pane').length===1`)
	page.Keyboard.MustType(input.Enter)
	page.MustEval(`()=>{
		const retry=document.querySelector('#one .fm-pane.active [data-fm-retry]');
		if(!retry||retry!==document.activeElement||retry.getAttribute('aria-busy')!=='true'||fmTest.pending.length!==1||fmTest.calls.length)throw Error('pending retry lost focus or read twice');
		fmTest.pending.shift().resolve();
	}`)
	waitForJSBool(t, page, `()=>!!document.querySelector('#one .fm-pane.active [data-path="Other/other.txt"]')`)
	page.MustEval(`()=>{
		const get=s=>document.querySelector(s);
		if(document.activeElement!==get('#one .file-manager')||fmTest.calls.length||get('#one [data-readonly]')||get('#one [data-fm-retry]')||get('#one .fm-search-input').value!=='other'||fmTest.menus['fm-one'].flatMap(m=>m.items).find(a=>a.id==='new-file').disabled)throw Error('retry did not restore just this folder and filter');
		if(!get('#one [data-path="Other/other.txt"]').getClientRects().length||get('#one .fm-toolbar [data-action="toggle-preview"]').disabled)throw Error('a successful retry must return to the visible listing');
		if(!FileManager.storageReady('fm-one'))throw Error('loaded transfer destination blocked');
		fmTest.failNextReadPath='Other';
		FileManager.navigateTo('fm-one','Other');
	}`)
	waitForJSBool(t, page, `()=>!!document.querySelector('#one .fm-pane.active [data-fm-retry]')`)
	page.MustElement(`#one [data-action="back"]`).MustClick()
	waitForJSBool(t, page, `()=>!!document.querySelector('#one .fm-pane.active [data-path="Documents/alpha.txt"]')`)
	page.MustEval(`()=>{fmTest.failNextReadPath='Other'}`)
	page.MustElement(`#one [data-action="forward"]`).MustClick()
	waitForJSBool(t, page, `()=>!!document.querySelector('#one .fm-pane.active [data-fm-retry]')&&!!document.querySelector('#one .fm-tab[aria-selected="true"][aria-label="Other"]')`)
	page.MustEval(`async()=>{
		const original=fmTest.files;
		fmTest.files=path=>path==='Other'?[]:original(path);
		await FileManager.refreshLocalInstances();
		const root=document.querySelector('#one .file-manager');
		if(!root.querySelector('.fm-pane.active .fm-empty')?.textContent.includes('desktop.fm.empty_folder')||root.querySelector('[data-fm-retry]')||root.hasAttribute('data-readonly'))throw Error('genuinely empty folder remained blocked');
		fmTest.delayPath='Documents';
		FileManager.navigateTo('fm-one','Documents');
		if(FileManager.storageReady('fm-one')||fmTest.pending.length!==1)throw Error('loading destination marked ready');
		if(document.querySelector('#one .fm-status-left > span')?.textContent!==t('desktop.fm.loading',{}))throw Error('pending listing looked empty');
		const pending=FileManager.transferStorage('fm-one',[{provider:'webdav',path:'x'}],{provider:'local',path:'Documents'},'move');
		if(await pending!==false||fmTest.transfers||fmTest.moves.length)throw Error('mutation sent to an unavailable folder');
		fmTest.pending.shift().resolve();
		if(__errors.length)throw Error(__errors.join('\\n'));
	}`)
}

func TestFileManagerCompactPreviewRetryBrowser(t *testing.T) {
	page := fileManagerSplitPage(t)
	page.MustElement(`#one [data-path="Documents/alpha.txt"]`).MustClick()
	page.MustElement(`#one .fm-toolbar [data-action="toggle-preview"]`).MustClick()
	page.MustEval(`() => {
		document.querySelector('#one [data-path="Documents/alpha.txt"]').focus();
		document.querySelector('#one').style.width='390px';
	}`)
	waitForJSBool(t, page, `()=>!document.querySelector('#one .fm-content').getClientRects().length&&document.querySelector('#one .fm-preview-panel').getBoundingClientRect().width>=380`)
	page.MustEval(`async()=>{
		const host=document.querySelector('#one'), get=s=>host.querySelector(s);
		if(get('.fm-content').getClientRects().length||document.activeElement!==get('.fm-preview-close'))throw Error('preview covered a focused item: '+document.activeElement.className);
		fmTest.failNextReadPath='Documents';
		await FileManager.refreshLocalInstances();
		const retry=get('[data-fm-retry]'),r=retry.getBoundingClientRect();
		if(!r.width||!retry.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))||retry!==document.activeElement)throw Error('refresh hid retry behind compact preview');
		if(!get('.fm-toolbar [data-action="toggle-preview"]').disabled||get('.fm-preview-panel')?.getClientRects().length)throw Error('unavailable listing can open compact details');
	}`)
	page.Keyboard.MustType(input.Enter)
	waitForJSBool(t, page, `()=>!!document.querySelector('#one [data-path="Documents/alpha.txt"]')`)
	page.MustEval(`() => {
		const host=document.querySelector('#one');
		if(!host.querySelector('.fm-content').getClientRects().length||host.querySelector('.fm-toolbar [data-action="toggle-preview"]').disabled)throw Error('retry did not return to files');
		if(document.querySelector('#two [data-fm-retry]')||localStorage.getItem('aurago.fm.previewOpen')!=='true')throw Error('retry changed another window or the stored preference');
	}`)
	page.MustElement(`#one [data-path="Documents/alpha.txt"]`).MustClick()
	page.MustEval(`() => {
		const host=document.querySelector('#one');
		if(!host.querySelector('.fm-content').getClientRects().length||host.querySelector('.fm-preview-panel').getClientRects().length)throw Error('selecting a file after retry reopened compact preview');
	}`)
	page.MustEval(`async()=>{
		const host=document.querySelector('#one');
		host.querySelector('.fm-toolbar [data-action="toggle-preview"]').focus();
		fmTest.failNextReadPath='Documents';
		await FileManager.refreshLocalInstances();
		if(document.activeElement!==host.querySelector('[data-fm-retry]'))throw Error('disabled preview toggle stranded focus on '+document.activeElement.tagName);
	}`)
	page.Keyboard.MustType(input.Enter)
	waitForJSBool(t, page, `()=>!!document.querySelector('#one [data-path="Documents/alpha.txt"]')`)
	page.MustElement(`#one .fm-toolbar [data-action="toggle-preview"]`).MustClick()
	waitForJSBool(t, page, `()=>document.querySelector('#one .fm-preview-panel').getBoundingClientRect().width>=380 && document.activeElement===document.querySelector('#one .fm-preview-close')`)
	page.MustEval(`()=>{document.querySelector('#one').style.width='1280px'}`)
	waitForJSBool(t, page, `()=>document.querySelector('#one .fm-preview-panel').getBoundingClientRect().width===250`)
}

func TestFileManagerCloudPasteWaitsForTargetBrowser(t *testing.T) {
	page := fileManagerSplitPage(t)
	waitForJSBool(t, page, `()=>!!document.querySelector('#one [data-path="Documents/alpha.txt"]')`)
	drops, err := Content.ReadFile("js/desktop/core/desktop-file-drops.js")
	if err != nil {
		t.Fatal(err)
	}
	page.MustEval(`async()=>{
		const state={bootstrap:{},activeWindowId:'fm-one',windows:new Map([['fm-one',{}]])};
		const openApp=(_app,{path})=>FileManager.navigateTo('fm-one',path);
		const loadBootstrap=async()=>{};
		const desktopReadonly=()=>false;
		const original=window.fetch, transfers=[];
		let changes=0;
		window.AuraDesktopFileHistory={invalidateRedo(){changes++;}};
		window.fetch=async(url,options)=>{
			if(String(url)!=='/api/desktop/storage/transfer')return original(url,options);
			transfers.push(JSON.parse(options.body));
			return new Response('data: {"status":"done"}\n\n');
		};
		` + string(drops) + `
		const clipboard={entries:[{provider:'webdav',path:'x.txt'}],mode:'cut'};
		window.AuraDesktopFileClipboard=clipboard;
		fmTest.delayPath='Other';
		const stale=pasteDesktopFileClipboard('Other');
		if(!fmTest.pending.length)throw Error('missing delayed destination read');
		FileManager.navigateTo('fm-one','Documents');
		await stale;
		fmTest.pending.shift().resolve();
		await new Promise(requestAnimationFrame);
		if(transfers.length||window.AuraDesktopFileClipboard!==clipboard)throw Error('another directory released a stale transfer');
		fmTest.delayPath='Other';
		const returning=pasteDesktopFileClipboard('Other');
		FileManager.navigateTo('fm-one','Documents');
		FileManager.navigateTo('fm-one','Other');
		await returning;
		fmTest.pending.shift().resolve();
		if(transfers.length||window.AuraDesktopFileClipboard!==clipboard)throw Error('returning to the same path released a stale transfer');
		fmTest.failNextReadPath='Other';
		await pasteDesktopFileClipboard('Other');
		if(transfers.length||window.AuraDesktopFileClipboard!==clipboard)throw Error('failed listing released a transfer');
		fmTest.delayPath='Other';
		const fresh=pasteDesktopFileClipboard('Other');
		if(fmTest.pending.length!==1||transfers.length)throw Error('transfer before listing');
		if(changes!==0)throw Error('blocked transfers changed file history');
		fmTest.pending.shift().resolve();
		if(!await fresh||transfers.length!==1||transfers[0].destination.path!=='Other/x.txt'||window.AuraDesktopFileClipboard===clipboard)throw Error('confirmed destination did not receive exactly one move');
		if(changes!==1)throw Error('completed transfer to a local folder must invalidate redo once');
		if(__errors.length)throw Error(__errors.join('\\n'));
	}`)
}

func TestFileManagerToolbarKeyboardAndMenuEscapeBrowser(t *testing.T) {
	page := fileManagerSplitPage(t)
	waitForJSBool(t, page, `() => !!document.querySelector('#one [data-path="Documents/alpha.txt"]')`)
	page.MustEval(`() => {
		window.control = action => document.querySelector('#one [data-action="'+action+'"]');
		control('toggle-split').focus();
	}`)
	press := func(key input.Key) {
		t.Helper()
		if err := page.Keyboard.Press(key); err != nil {
			t.Fatal(err)
		}
	}
	press(input.Enter)
	if !page.MustEval(`() => document.querySelectorAll('#one .fm-pane').length===2 && document.activeElement===control('toggle-split')`).Bool() {
		t.Error("opening split view lost keyboard focus")
	}
	page.MustEval(`()=>{document.querySelector('#one').style.width='390px'}`)
	waitForJSBool(t, page, `()=>document.querySelectorAll('#one .fm-pane').length===1`)
	page.MustEval(`()=>control('toggle-split').focus()`)
	press(input.Enter)
	if !page.MustEval(`()=>control('toggle-split').disabled && document.activeElement===control('toggle-preview')`).Bool() {
		t.Error("closing a suspended split did not focus the adjacent enabled control")
	}
	page.MustEval(`()=>{control('search-toggle').click(); control('search-clear').focus()}`)
	press(input.Enter)
	if !page.MustEval(`()=>document.activeElement===control('search-toggle')`).Bool() {
		t.Error("clearing search left focus outside the toolbar")
	}
	page.MustEval(`()=>{control('search-toggle').click()}`)
	press(input.Escape)
	if !page.MustEval(`()=>document.activeElement===control('search-toggle') && document.querySelector('#one [data-fm-search]').hidden`).Bool() {
		t.Error("Escape in an empty search did not return to the search button")
	}
	page.MustEval(`async()=>{
		control('search-toggle').click();
		const field=document.querySelector('#one .fm-search-input');
		field.value='alpha';field.dispatchEvent(new Event('input',{bubbles:true}));
		const row=document.querySelector('#one [data-path="Documents/alpha.txt"]');
		row.focus();
		row.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
		await new Promise(resolve=>requestAnimationFrame(resolve));
	}`)
	waitForJSBool(t, page, `()=>!!document.querySelector('.fm-context-menu')`)
	press(input.Escape)
	waitForJSBool(t, page, `()=>!document.querySelector('.fm-context-menu')`)
	if !page.MustEval(`()=>document.querySelector('#one .fm-search-input').value==='alpha' && document.activeElement.matches('#one [data-path="Documents/alpha.txt"].selected') && !__errors.length`).Bool() {
		t.Error("dismissing the context menu also changed the search, selection or focus")
	}
	press(input.Escape)
	if !page.MustEval(`()=>document.activeElement===control('search-toggle') && document.querySelector('#one [data-fm-search]').hidden && !!document.querySelector('#one [data-path="Documents/alpha.txt"].selected')`).Bool() {
		t.Error("a second Escape did not dismiss only the filter")
	}
}

func TestFileManagerResponsiveSplitAndPreviewFocusBrowser(t *testing.T) {
	page := fileManagerSplitPage(t)
	page.MustEval(`async()=>{
const until=async predicate=>{const end=Date.now()+5000;while(Date.now()<end){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw Error('timed out waiting for File Manager layout: '+JSON.stringify({one:root('one')?.innerText,two:root('two')?.innerText,paths:[...document.querySelectorAll('.file-manager [data-path]')].map(node=>node.dataset.path),errors:__errors,menus:Object.keys(fmTest.menus)}));};
const root=id=>document.querySelector('#'+id+' .file-manager');
const click=element=>{element.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));element.click();};
await until(()=>root('one')?.querySelector('[data-path="Documents/alpha.txt"]')&&root('two')?.querySelector('[data-path="Documents/alpha.txt"]'));
const second=root('two'),secondToggle=second.querySelector('[data-action="toggle-split"]');
if(secondToggle.disabled)throw Error('wide second window starts with split disabled');
document.querySelector('#two').style.width='390px';
await until(()=>root('two')?.querySelector('[data-action="toggle-split"]')?.disabled===true);
document.querySelector('#two').style.width='768px';
await until(()=>root('two')?.querySelector('[data-action="toggle-split"]')?.disabled===false);

const first=root('one');click(first.querySelector('[data-action="toggle-split"]'));
await until(()=>root('one')?.querySelectorAll('.fm-pane').length===2);
click(root('one').querySelector('.fm-pane[data-pane="left"]'));
fmTest.delayPath='Documents/Loading';FileManager.navigateTo('fm-one','Documents/Loading');
await until(()=>fmTest.pending.length===1&&root('one')?.querySelector('.fm-pane[data-pane="left"] .fm-loading'));
const pendingRow=root('one').querySelector('.fm-pane[data-pane="right"] [data-path="Documents/beta.xlsx"]');if(!pendingRow)throw Error('right pane item missing while left request is pending');pendingRow.focus();
document.querySelector('#one').style.width='390px';
await until(()=>root('one')?.querySelectorAll('.fm-pane').length===1&&root('one')?.querySelector('.fm-pane')?.dataset.pane==='right'&&document.activeElement?.dataset?.path==='Documents/beta.xlsx');
fmTest.pending[0].resolve();await new Promise(resolve=>setTimeout(resolve,30));
if(root('one').querySelector('.fm-pane[data-pane="right"] .fm-pane-path')?.textContent!=='Documents'||root('one').querySelector('[data-path="Documents/Loading/late-left.txt"]'))throw Error('late inactive-pane response replaced the keyboard-focused right pane');
document.querySelector('#one').style.width='1280px';await until(()=>root('one')?.querySelectorAll('.fm-pane').length===2);
click(root('one').querySelector('.fm-pane[data-pane="left"]'));
FileManager.navigateTo('fm-one','Documents');await until(()=>root('one')?.querySelector('.fm-pane[data-pane="left"] [data-path="Documents/alpha.txt"]'));
click(root('one').querySelector('[data-action="search-toggle"]'));
let search=root('one').querySelector('.fm-search-input');search.value='alpha';search.dispatchEvent(new Event('input',{bubbles:true}));
await until(()=>root('one')?.querySelectorAll('.fm-pane[data-pane="left"] [data-path]').length===1);
click(root('one').querySelector('.fm-pane[data-pane="right"]'));
search=root('one').querySelector('.fm-search-input');search.value='beta';search.dispatchEvent(new Event('input',{bubbles:true}));
await until(()=>root('one')?.querySelectorAll('.fm-pane[data-pane="right"] [data-path]').length===1);
let panes=root('one').querySelectorAll('.fm-pane');
if(panes[0].querySelector('[data-path]')?.dataset.path!=='Documents/alpha.txt'||panes[1].querySelector('[data-path]')?.dataset.path!=='Documents/beta.xlsx')throw Error('pane searches did not stay independent');
if(root('one').querySelectorAll('.fm-pane.active').length!==1)throw Error('split view has more than one active pane');
const beta=root('one').querySelector('.fm-pane[data-pane="right"] [data-path="Documents/beta.xlsx"]');click(beta);beta.focus();
document.querySelector('#one').style.width='390px';
await until(()=>root('one')?.querySelectorAll('.fm-pane').length===1);
let onlyPane=root('one').querySelector('.fm-pane');
if(onlyPane.dataset.pane!=='right'||onlyPane.querySelector('[data-path="Documents/beta.xlsx"]')?.classList.contains('selected')!==true)throw Error('narrow layout lost the focused pane or its selection');
if(!onlyPane.contains(document.activeElement))throw Error('narrow layout left focus on a hidden pane or body');
if(root('two').querySelectorAll('.fm-pane').length!==0||root('two').querySelector('[data-action="toggle-split"]')?.disabled)throw Error('resizing one window changed the other window');
document.querySelector('#one').style.width='768px';
await until(()=>root('one')?.querySelectorAll('.fm-pane').length===2);
panes=root('one').querySelectorAll('.fm-pane');
if(panes[0].querySelector('[data-path]')?.dataset.path!=='Documents/alpha.txt'||panes[1].querySelector('[data-path]')?.dataset.path!=='Documents/beta.xlsx')throw Error('wide layout did not restore the independent pane searches');
if(!panes[1].querySelector('[data-path="Documents/beta.xlsx"]')?.classList.contains('selected'))throw Error('wide layout did not restore the pane selection');

click(panes[1]);search=root('one').querySelector('.fm-search-input');search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));
await until(()=>root('one')?.querySelectorAll('.fm-pane[data-pane="right"] [data-path]').length===63);
const rightMain=root('one').querySelector('.fm-pane[data-pane="right"] [data-fm-main]');rightMain.scrollTop=rightMain.scrollHeight;
let lastRow=root('one').querySelector('.fm-pane[data-pane="right"] [data-path="Documents/zitem-59.txt"]');if(!lastRow)throw Error('long-list final row missing');lastRow.focus();
if(rightMain.scrollTop<=0)throw Error('long right pane did not scroll');
document.querySelector('#one').style.width='390px';await until(()=>root('one')?.querySelectorAll('.fm-pane').length===1&&document.activeElement?.dataset?.path==='Documents/zitem-59.txt');
let narrowMain=root('one').querySelector('.fm-pane [data-fm-main]');if(narrowMain.scrollTop<=0)throw Error('narrow single-pane render lost the saved scroll position');
document.querySelector('#one').style.width='768px';await until(()=>root('one')?.querySelectorAll('.fm-pane').length===2&&document.activeElement?.dataset?.path==='Documents/zitem-59.txt');
panes=root('one').querySelectorAll('.fm-pane');if(panes[1].querySelector('[data-fm-main]')?.scrollTop<=0)throw Error('split resume lost the right-pane scroll position');

const activeTab=root('one').querySelector('.fm-tab[data-tab-index="0"]');if(!activeTab)throw Error('active tab missing');activeTab.focus();
document.querySelector('#one').style.width='390px';await until(()=>root('one')?.querySelectorAll('.fm-pane').length===1&&document.activeElement?.classList.contains('fm-tab'));
document.querySelector('#one').style.width='768px';await until(()=>root('one')?.querySelectorAll('.fm-pane').length===2&&document.activeElement?.classList.contains('fm-tab'));
click(root('two').querySelector('[data-action="toggle-split"]'));
await until(()=>root('two')?.querySelectorAll('.fm-pane').length===2);
click(root('one').querySelector('.fm-tab-new'));
await until(()=>document.activeElement?.matches('.fm-tab[data-tab-index="1"]')&&root('one')?.querySelectorAll('.fm-pane').length===2);
const secondClose=()=>root('one').querySelector('.fm-tab-close[data-tab-index="1"]');
secondClose().focus();
for(const width of [390,768]){
 document.querySelector('#one').style.width=width+'px';
 await until(()=>root('one')?.querySelectorAll('.fm-pane').length===(width===390?1:2));
 if(document.activeElement!==secondClose())throw Error('resize lost the second tab close button');
 if(root('two').querySelectorAll('.fm-pane').length!==2)throw Error('other split changed on resize');
}
const otherRight=()=>root('two').querySelector('.fm-pane[data-pane="right"]');
const betaRight=()=>otherRight().querySelector('[data-path="Documents/beta.xlsx"]');
click(betaRight());
if(!otherRight().classList.contains('active')||document.activeElement!==betaRight())throw Error('same path in two panes sent focus or selection to the wrong pane');
click(root('two').querySelector('[data-action="search-toggle"]'));
const otherSearch=root('two').querySelector('.fm-search-input');
otherSearch.value='beta';otherSearch.dispatchEvent(new Event('input',{bubbles:true}));
if(!betaRight().classList.contains('selected')||otherRight().querySelectorAll('[data-path]').length!==1)throw Error('right pane lost its filtered selection');
click(root('two').querySelector('[data-action="toggle-split"]'));
if(root('two').querySelector('.fm-search-input').value!=='beta'||root('two').querySelectorAll('[data-path]').length!==1||!root('two').querySelector('[data-path="Documents/beta.xlsx"].selected'))throw Error('closing split restored a stale query or selection');
click(root('two').querySelector('[data-action="search-clear"]'));

click(root('two').querySelector('[data-action="toggle-split"]'));
for(const side of ['right','left','right'])click(root('two').querySelector('.fm-pane[data-pane="'+side+'"]'));
click(root('two').querySelector('.fm-tab-new'));
await until(()=>root('two')?.querySelector('.fm-tab[data-tab-index="1"]'));
if(root('two').querySelectorAll('.fm-tab').length!==2)throw Error('one new-tab click after switching panes created multiple tabs');
click(root('two').querySelector('.fm-tab-close[data-tab-index="1"]'));
await until(()=>root('two')?.querySelectorAll('.fm-tab').length===1&&root('two')?.querySelector('[data-path="Documents/alpha.txt"]'));
click(root('two').querySelector('[data-action="toggle-split"]'));
document.querySelector('#one').style.width='390px';await until(()=>root('one')?.querySelectorAll('.fm-pane').length===1);
let current=root('one');const previewToggle=current.querySelector('[data-action="toggle-preview"]');
if(!previewToggle)throw Error('preview toggle missing');previewToggle.focus();
}`)
	if err := page.Keyboard.Press(input.Enter); err != nil {
		t.Fatalf("open preview with keyboard: %v", err)
	}
	waitForJSBool(t, page, `()=>document.querySelector('#one .file-manager')?.dataset.previewOpen==='true'&&document.activeElement?.classList.contains('fm-preview-close')`)
	if err := page.Keyboard.Press(input.Enter); err != nil {
		t.Fatalf("return from preview with keyboard: %v", err)
	}
	waitForJSBool(t, page, `()=>!document.querySelector('#one .file-manager')?.dataset.previewOpen&&document.activeElement?.dataset?.action==='toggle-preview'`)
	page.MustEval(`()=>{const toggle=document.querySelector('#one .file-manager [data-action="toggle-preview"]');toggle.focus();}`)
	if err := page.Keyboard.Press(input.Enter); err != nil {
		t.Fatalf("reopen preview with keyboard: %v", err)
	}
	waitForJSBool(t, page, `()=>document.querySelector('#one .file-manager')?.dataset.previewOpen==='true'&&document.activeElement?.classList.contains('fm-preview-close')`)
	page.MustEval(`()=>document.querySelector('#one .fm-preview-close')?.focus()`)
	if err := page.Keyboard.Press(input.Enter); err != nil {
		t.Fatalf("close preview from its back button: %v", err)
	}
	waitForJSBool(t, page, `()=>!document.querySelector('#one .file-manager')?.dataset.previewOpen&&document.activeElement?.dataset?.action==='toggle-preview'`)
	page.MustEval(`async()=>{
const root=id=>document.querySelector('#'+id+' .file-manager');
const click=element=>{element.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));element.click();};
const row=root('two')?.querySelector('[data-path="Documents/alpha.txt"]');if(!row)throw Error('second window row missing before preview resize');click(row);
click(root('two').querySelector('[data-action="toggle-preview"]'));
await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
const handle=root('two').querySelector('[data-resize-handle="preview"]');if(!handle)throw Error('second window preview resize handle missing');
handle.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:500}));
document.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:400}));
document.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:400}));
if(root('two').querySelector('.fm-preview-panel')?.style.width!=='350px')throw Error('preview drag did not update its own window width');
if(root('one')?.dataset.previewOpen==='true'||root('one')?.querySelectorAll('.fm-pane').length!==1)throw Error('second-window preview resize changed the first window');
FileManager.dispose('fm-two');document.querySelector('#two').style.width='390px';await new Promise(resolve=>setTimeout(resolve,30));
if(root('two')||__errors.length)throw Error('disposed preview resize observer remained active: '+__errors.join('\n'));
}`)
	page.MustEval(`()=>{if(__errors.length)throw Error(__errors.join('\n'));}`)
}

func TestFileManagerSplitIncrementalRenderingBrowser(t *testing.T) {
	page := fileManagerSplitPage(t)
	page.MustEval(`async()=>{
const host=document.querySelector('#one'),root=()=>host.querySelector('.file-manager');
const pane=side=>root().querySelector('.fm-pane[data-pane="'+side+'"]');
const click=el=>{el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));el.click();};
const action=name=>click(root().querySelector('[data-action="'+name+'"]'));
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const until=async (check,message)=>{const end=Date.now()+5000;while(!check()){if(Date.now()>end)throw Error(message);await frame();}};
const rows=(dir,count)=>Array.from({length:count},(_,i)=>{
 const name=i===count-1?'zz-shared.txt':dir+'-'+String(i).padStart(3,'0')+'.txt';
 return {name,path:i===count-1?name:dir+'/'+name,type:'file',size:i+1};
});
const folders={Left:rows('Left',655),Right:rows('Right',741),Documents:fmTest.files('Documents')};
fmTest.files=path=>folders[path]||folders.Documents;
const check=async (side,dir,selected=false)=>{
 const expected=folders[dir];
 await until(()=>pane(side)?.querySelectorAll('[data-path]').length===expected.length,side+' incomplete for '+dir);
 const nodes=[...pane(side).querySelectorAll('[data-path]')];
 if(nodes.some((row,i)=>row.dataset.path!==expected[i].path||row.dataset.fmBound!=='true'))throw Error('wrong rows or handlers in '+side);
 if(nodes.some(row=>row.classList.contains('selected')!==(selected&&row.dataset.path==='zz-shared.txt')))throw Error('selection crossed into '+side);
};
await until(()=>root()?.querySelector('[data-path="Documents/alpha.txt"]'),'initial listing');
action('toggle-split');
FileManager.navigateTo('fm-one','Left');
await check('left','Left');
click(pane('left').querySelector('[data-path="zz-shared.txt"]'));
click(pane('right'));
FileManager.navigateTo('fm-one','Right');
await until(()=>pane('right')?.querySelector('[data-path="Right/Right-000.txt"]'),'right initial batch');
await frame();await frame();await frame();
if(pane('left').querySelector('[data-path^="Right/"]'))throw Error('right-side batch appended to the left pane');
await check('left','Left',true);await check('right','Right');
for(const [side,mode] of [['left','grid'],['right','list']]){
 click(pane(side));action('view-'+mode);
 if(root().querySelectorAll('.fm-pane.active').length!==1||!pane(side).classList.contains('active'))throw Error('incorrect active pane');
 await check('left','Left',true);await check('right','Right');
}
action('search-toggle');
const search=root().querySelector('.fm-search-input');
search.value='Right-000';search.dispatchEvent(new Event('input',{bubbles:true}));
if(pane('right').querySelectorAll('[data-path]').length!==1)throw Error('filter missed active pane');
const countLabel=()=>root().querySelector('.fm-status-left > span')?.textContent;
const oneMatch=t('desktop.fm.items_filtered',{count:1,total:741});
if(countLabel()!==oneMatch)throw Error('the filtered count must use the full listing');
host.style.width='390px';await until(()=>!pane('left'),'suspend left pane');
if(countLabel()!==oneMatch)throw Error('compact view lost the filtered count');
host.style.width='900px';await until(()=>pane('left'),'restore left pane');
await check('left','Left',true);
if(pane('right').querySelectorAll('[data-path]').length!==1)throw Error('resize lost right filter');
if(countLabel()!==oneMatch)throw Error('split view lost the filtered count');
action('search-clear');
if(countLabel()!==t('desktop.fm.items',{count:741}))throw Error('search reset counted only rendered rows');
click(pane('left'));FileManager.navigateTo('fm-one','Documents');
await check('left','Documents');await check('right','Right');
const failures=[];
const shared=()=>pane('right').querySelector('[data-path="zz-shared.txt"]');
click(shared());click(pane('right').querySelector('.fm-list-body'));
if(pane('right').querySelector('.selected'))failures.push('empty-space click did not clear right selection');
await until(()=>shared(),'right list was not refilled');
click(shared());shared().scrollIntoView({block:'end'});
host.style.width='390px';await until(()=>!pane('left')&&shared(),'suspend while focused near the end');
if(document.activeElement!==shared())failures.push('late-row focus lost after resizing');
host.style.width='900px';await until(()=>pane('left')&&shared(),'restore late row');
click(shared());
const key=(target,key)=>target.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
key(shared(),'F2');await until(()=>shared(),'large folder rename input');
const input=shared().querySelector('[data-rename-input]');
if(!input||document.activeElement!==input)failures.push('late rename did not receive focus');
if(input)key(input,'Escape');
await until(()=>shared(),'large folder after renaming');
if(shared().querySelector('[data-rename-input]'))failures.push('cancel did not leave rename mode');
if(document.activeElement!==shared())failures.push('cancel lost the original late row');
click(shared());key(shared(),'F2');
const other=document.querySelector('#two [data-path="Documents/alpha.txt"]');click(other);
await until(()=>shared()?.querySelector('[data-rename-input]'),'late rename after changing windows');
if(document.activeElement!==other)failures.push('late rename stole focus from another window');
const lateInput=shared().querySelector('[data-rename-input]');lateInput.focus();key(lateInput,'Escape');
await until(()=>shared(),'large folder after late cancellation');
if(shared().querySelector('[data-rename-input]')||!other.isConnected)failures.push('late rename bound to another window');
if(document.activeElement!==shared())failures.push('late cancellation lost the active window');
for(const [target,key] of [['.fm-list-body','alpha'],['[data-path="Right/Right-000.txt"]','gamma']]){
 const src=pane('left').querySelector('[data-path^="Documents/'+key+'."]');
 click(src);
 const dataTransfer=new DataTransfer();
 const drag=(node,type)=>node.dispatchEvent(new DragEvent(type,{dataTransfer,bubbles:true,cancelable:true}));
 const name=src.dataset.path.split('/').pop();
 drag(src,'dragstart');drag(pane('right').querySelector(target),'drop');
 await frame();
 if(fmTest.moves.length!==1||fmTest.moves[0].old_path!==src.dataset.path||fmTest.moves[0].new_path!=='Right/'+name)failures.push('wrong local drop source or destination for '+target);
 fmTest.moves.length=0;
 await until(()=>shared(),'large folder after drop');
}
if(failures.length)throw Error(failures.join(', '));
if(__errors.length)throw Error(__errors.join('\n'));
}`)
}

func TestFileManagerPropertiesPreservePathCaseAndRejectStaleNavigationBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	parts := []string{
		"js/desktop/file-manager/core-render.js",
		"js/desktop/file-manager/core-render-components.js",
		"js/desktop/file-manager/actions-input.js",
		"js/desktop/file-manager/actions-operations.js",
		"js/desktop/file-manager/tabs.js",
		"js/desktop/file-manager/preview-panel.js",
		"js/desktop/file-manager/advanced-actions.js",
		"js/desktop/file-manager/storage.js",
		"js/desktop/file-manager/storage-actions.js",
		"js/desktop/file-manager/lifecycle-export.js",
	}
	var bundle strings.Builder
	for _, path := range parts {
		content, err := Content.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		bundle.Write(content)
		bundle.WriteByte('\n')
	}
	css, err := Content.ReadFile("css/desktop-app-file-manager.css")
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = fmt.Fprintf(w, `<!doctype html><meta charset="utf-8"><style>%s
html,body{margin:0;padding:12px;background:#1a1a1a;color:white;font:14px sans-serif}.fm-test-host{height:640px;width:900px}</style>
<div id="host" class="fm-test-host"></div>
<script>
window.__errors=[];window.addEventListener('error',event=>__errors.push(event.error?.stack||event.message));
window.fmTest={menus:[],calls:[],delayPath:'',pending:[],upperSize:11,lowerSize:22,lowerModified:'2026-01-03T10:00:00Z',
files(path){if(path==='Other')return [{path:'Other/other.txt',name:'other.txt',type:'file',size:6,modified:'2026-01-08T10:00:00Z'}];
if(path==='Documents/Reports')return [{path:'Documents/Reports/upper.txt',name:'upper.txt',type:'file',size:7,modified:'2026-01-04T10:00:00Z'}];
if(path==='Documents/reports')return [{path:'Documents/reports/lower.txt',name:'lower.txt',type:'file',size:8,modified:'2026-01-05T10:00:00Z'}];
return [{path:'Documents/Report.xlsx',name:'Report.xlsx',type:'file',size:fmTest.upperSize,modified:'2026-01-02T10:00:00Z'},
{path:'Documents/report.xlsx',name:'report.xlsx',type:'file',size:fmTest.lowerSize,modified:fmTest.lowerModified},
{path:'Documents/Reports',name:'Reports',type:'directory',size:0,modified:'2026-01-06T10:00:00Z'},
{path:'Documents/reports',name:'reports',type:'directory',size:0,modified:'2026-01-07T10:00:00Z'}];}};
window.api=async url=>{const u=new URL(url,location.origin);if(u.pathname==='/api/desktop/files'){const path=u.searchParams.get('path')||'';fmTest.calls.push(path);if(fmTest.delayPath===path){fmTest.delayPath='';return new Promise(resolve=>fmTest.pending.push({path,resolve:()=>resolve({files:fmTest.files(path)})}));}return {files:fmTest.files(path)};}return {};};
window.t=(key,values)=>key+(values?' '+JSON.stringify(values):'');window.esc=(value)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
window.iconMarkup=()=>'';window.iconForFile=()=>'';window.iconForDirectory=()=>'';window.showNotification=()=>{};window.isReadonly=()=>false;window.maxFileSize=()=>0;window.formatDate=value=>String(value||'');window.fmtBytes=value=>String(value||0)+' B';
</script><script src="/fm.js"></script><script>
const callbacks={directories:[],api:window.api,t:window.t,esc:window.esc,readonly:false,fmtBytes:window.fmtBytes,iconMarkup:window.iconMarkup,
iconForFile:window.iconForFile,iconForDirectory:window.iconForDirectory,setWindowMenus(_id,menus){fmTest.menus=menus;},clearWindowMenus(){},showContextMenu(){},
openFileDialog:async()=>({path:'Documents',canceled:true}),restoreFromTrash:async paths=>paths,moveToTrash:async paths=>paths};
FileManager.render(document.querySelector('#host'),'fm-properties','Documents',callbacks);
</script>`, string(css))
	})
	mux.HandleFunc("/fm.js", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/javascript")
		_, _ = w.Write([]byte(bundle.String()))
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	page := newSmokeBrowser(t).MustPage().Timeout(30 * time.Second)
	defer page.Close()
	page.MustNavigate(server.URL + "/fixture").MustWaitLoad()
	page.MustEval(`async()=>{
const until=async predicate=>{const end=Date.now()+8000;while(Date.now()<end){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw Error('timed out; calls='+JSON.stringify(fmTest.calls)+' pending='+fmTest.pending.length+' paths='+Array.from(document.querySelectorAll('[data-path]')).map(el=>el.dataset.path).join('|'));};
const click=element=>{if(!element)throw Error('missing File Manager test click target');element.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));element.click();};
const root=()=>document.querySelector('#host .file-manager');
const findMenu=(items,id)=>{for(const item of items||[]){if(item.id===id)return item;const nested=findMenu(item.items,id);if(nested)return nested;}return null;};
const propertiesAction=()=>findMenu(fmTest.menus,'properties')?.action;
const openProperties=()=>{const action=propertiesAction();if(!action)throw Error('selected item has no properties action');return action();};
await until(()=>root()?.querySelector('[data-path="Documents/Report.xlsx"]'));
click(root().querySelector('[data-path="Documents/Report.xlsx"]'));await openProperties();await until(()=>document.querySelector('.fm-modal-overlay .fm-properties'));
let dialog=document.querySelector('.fm-modal-overlay');const upperSize=dialog.querySelector('[data-fm-prop="size"]').textContent;const upperModified=dialog.querySelector('[data-fm-prop="modified"]').textContent;
fmTest.lowerSize=54;fmTest.lowerModified='2026-12-28T01:15:00Z';await FileManager.refreshLocalFileMetadata('Documents/report.xlsx');
if(dialog.querySelector('[data-fm-prop="size"]').textContent!==upperSize||dialog.querySelector('[data-fm-prop="modified"]').textContent!==upperModified)throw Error('case-colliding lowercase file overwrote uppercase properties');
dialog.querySelector('[data-close]').click();await until(()=>!dialog.isConnected);
click(root().querySelector('[data-path="Documents/report.xlsx"]'));await openProperties();await until(()=>document.querySelector('.fm-modal-overlay .fm-properties'));
dialog=document.querySelector('.fm-modal-overlay');const refreshedLowerDate=root().querySelector('[data-path="Documents/report.xlsx"] .fm-col-date')?.textContent;if(dialog.querySelector('[data-fm-prop="size"]').textContent!=='54 B'||dialog.querySelector('[data-fm-prop="modified"]').textContent!==refreshedLowerDate)throw Error('lowercase file did not keep its refreshed properties: '+JSON.stringify({size:dialog.querySelector('[data-fm-prop="size"]').textContent,modified:dialog.querySelector('[data-fm-prop="modified"]').textContent,wantSize:fmTest.lowerSize,row:root().querySelector('[data-path="Documents/report.xlsx"]')?.outerHTML,calls:fmTest.calls}));
dialog.querySelector('[data-close]').click();await until(()=>!dialog.isConnected);
FileManager.navigateTo('fm-properties','Documents/Reports');await until(()=>root()?.querySelector('[data-path="Documents/Reports/upper.txt"]'));
await FileManager.refreshLocalFileMetadata('Documents/reports/lower.txt');
if(!root().querySelector('[data-path="Documents/Reports/upper.txt"]')||root().querySelector('[data-path="Documents/reports/lower.txt"]'))throw Error('case-colliding directory refresh replaced the uppercase listing');
FileManager.navigateTo('fm-properties','Documents');await until(()=>root()?.querySelector('[data-path="Documents/Reports"]'));
click(root().querySelector('[data-path="Documents/Reports"]'));fmTest.delayPath='Documents/Reports';const mainPending=fmTest.pending.length;const mainProperties=openProperties();await until(()=>fmTest.pending.length===mainPending+1);
FileManager.navigateTo('fm-properties','Other');await until(()=>root()?.querySelector('[data-path="Other/other.txt"]'));
FileManager.navigateTo('fm-properties','Documents');await until(()=>root()?.querySelector('[data-path="Documents/Report.xlsx"]'));
fmTest.pending[mainPending].resolve();await mainProperties;
if(document.querySelector('.fm-modal-overlay')||!root().querySelector('[data-path="Documents/Report.xlsx"]'))throw Error('late main-view properties response survived A→B→A navigation');

click(root().querySelector('[data-action="toggle-split"]'));
await until(()=>root()?.querySelector('.fm-pane[data-pane="left"] [data-path="Documents/Reports"]')&&root()?.querySelector('.fm-pane[data-pane="right"] [data-path="Documents/Reports"]'));
const activePane=root().querySelector('.fm-pane.active')?.dataset.pane;if(!activePane)throw Error('split File Manager has no active pane');
click(root().querySelector('.fm-pane[data-pane="'+activePane+'"] [data-path="Documents/Reports"]'));
fmTest.delayPath='Documents/Reports';const splitPending=fmTest.pending.length;const splitProperties=openProperties();await until(()=>fmTest.pending.length===splitPending+1);
FileManager.navigateTo('fm-properties','Other');await until(()=>root()?.querySelector('.fm-pane[data-pane="'+activePane+'"] [data-path="Other/other.txt"]'));
FileManager.navigateTo('fm-properties','Documents');await until(()=>root()?.querySelector('.fm-pane[data-pane="'+activePane+'"] [data-path="Documents/Report.xlsx"]'));
fmTest.pending[splitPending].resolve();await splitProperties;
if(document.querySelector('.fm-modal-overlay')||!root().querySelector('.fm-pane[data-pane="'+activePane+'"] [data-path="Documents/Report.xlsx"]'))throw Error('late split-pane properties response survived A→B→A navigation');
const otherPane=activePane==='left'?'right':'left';if(!root().querySelector('.fm-pane[data-pane="'+otherPane+'"] [data-path="Documents/Reports"]'))throw Error('stale properties request changed the other split pane');
if(__errors.length)throw Error(__errors.join('\n'));
}`)
}

func TestFileManagerMetadataRefreshLatestWinsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	parts := []string{
		"js/desktop/file-manager/core-render.js",
		"js/desktop/file-manager/core-render-components.js",
		"js/desktop/file-manager/actions-input.js",
		"js/desktop/file-manager/actions-operations.js",
		"js/desktop/file-manager/tabs.js",
		"js/desktop/file-manager/preview-panel.js",
		"js/desktop/file-manager/advanced-actions.js",
		"js/desktop/file-manager/storage.js",
		"js/desktop/file-manager/storage-actions.js",
		"js/desktop/file-manager/lifecycle-export.js",
	}
	var bundle strings.Builder
	for _, path := range parts {
		content, err := Content.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		bundle.Write(content)
		bundle.WriteByte('\n')
	}
	css, err := Content.ReadFile("css/desktop-app-file-manager.css")
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = fmt.Fprintf(w, `<!doctype html><meta charset="utf-8"><style>%s
html,body{margin:0;padding:12px;background:#1a1a1a;color:white;font:14px sans-serif}.fm-test-host{height:640px;width:900px}</style>
<div id="host" class="fm-test-host"></div>
<script>
window.__errors=[];window.addEventListener('error',event=>__errors.push(event.error?.stack||event.message));
window.fmTest={calls:[],pending:[],delayNextRead:false,modifiedAt:'2026-01-01T10:00:00Z',files(path){if(path==='Other')return [{path:'Other/other.txt',name:'other.txt',type:'file',size:6,modified:fmTest.modifiedAt}];return [{path:'Documents/alpha.txt',name:'alpha.txt',type:'file',size:12,modified:fmTest.modifiedAt},{path:'Documents/beta.xlsx',name:'beta.xlsx',type:'file',size:20,modified:fmTest.modifiedAt}];}};
window.api=async(url)=>{const u=new URL(url,location.origin);if(u.pathname==='/api/desktop/files'){const path=u.searchParams.get('path')||'';fmTest.calls.push(path);const files=fmTest.files(path);if(fmTest.delayNextRead){fmTest.delayNextRead=false;return new Promise(resolve=>fmTest.pending.push({path,resolve:()=>resolve({files})}));}return {files};}return {};};
window.t=(key,values)=>key+(values?' '+JSON.stringify(values):'');window.esc=(value)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
window.iconMarkup=()=>'';window.iconForFile=()=>'';window.iconForDirectory=()=>'';window.showNotification=()=>{};window.isReadonly=()=>false;window.maxFileSize=()=>0;window.formatDate=value=>String(value||'');window.fmtBytes=value=>String(value||0)+' B';
</script><script src="/fm.js"></script><script>
const callbacks={directories:[],api:window.api,t:window.t,esc:window.esc,readonly:false,fmtBytes:window.fmtBytes,iconMarkup:window.iconMarkup,iconForFile:window.iconForFile,iconForDirectory:window.iconForDirectory,setWindowMenus(){},clearWindowMenus(){},showContextMenu(){},openFileDialog:async()=>({path:'Documents',canceled:true}),restoreFromTrash:async paths=>paths,moveToTrash:async paths=>paths};
FileManager.render(document.querySelector('#host'),'fm-race','Documents',callbacks);
</script>`, string(css))
	})
	mux.HandleFunc("/fm.js", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/javascript")
		_, _ = w.Write([]byte(bundle.String()))
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	page := newSmokeBrowser(t).MustPage().Timeout(30 * time.Second)
	defer page.Close()
	page.MustNavigate(server.URL + "/fixture").MustWaitLoad()
	page.MustEval(`async()=>{
const until=async predicate=>{const end=Date.now()+5000;while(Date.now()<end){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw Error('timed out waiting for File Manager state');};
const root=()=>document.querySelector('#host .file-manager');
const click=element=>{element.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));element.click();};
const dateText=value=>{const date=new Date(value);return date.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'})+' '+date.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'});};
await until(()=>root()?.querySelector('[data-path="Documents/alpha.txt"]'));

fmTest.delayNextRead=true;
const delayedMainRefresh=FileManager.refreshLocalFileMetadata('Documents/alpha.txt');
await until(()=>fmTest.pending.length===1);
fmTest.modifiedAt='2026-12-28T02:00:00Z';
FileManager.navigateTo('fm-race','Other');
await until(()=>root()?.querySelector('[data-path="Other/other.txt"]'));
fmTest.pending[0].resolve();
await delayedMainRefresh;
await until(()=>root()?.querySelector('[data-path="Other/other.txt"]'));
if(root().querySelector('[data-path="Documents/alpha.txt"]'))throw Error('late main-view metadata response replaced the folder opened while it was pending');
const otherDate=root().querySelector('[data-path="Other/other.txt"] .fm-col-date')?.textContent;
if(otherDate!==dateText('2026-12-28T02:00:00Z'))throw Error('late main-view metadata response lost the newer folder contents: '+otherDate);

FileManager.navigateTo('fm-race','Documents');
await until(()=>root()?.querySelector('[data-path="Documents/alpha.txt"]'));

const delayedRoundTripIndex=fmTest.pending.length;
fmTest.modifiedAt='2026-12-28T02:30:00Z';
fmTest.delayNextRead=true;
const delayedRoundTripRefresh=FileManager.refreshLocalFileMetadata('Documents/alpha.txt');
await until(()=>fmTest.pending.length===delayedRoundTripIndex+1);
fmTest.modifiedAt='2026-12-28T03:00:00Z';
FileManager.navigateTo('fm-race','Other');
await until(()=>root()?.querySelector('[data-path="Other/other.txt"]'));
fmTest.modifiedAt='2026-12-28T04:00:00Z';
FileManager.navigateTo('fm-race','Documents');
await until(()=>root()?.querySelector('[data-path="Documents/alpha.txt"] .fm-col-date')?.textContent===dateText('2026-12-28T04:00:00Z'));
fmTest.pending[delayedRoundTripIndex].resolve();
await delayedRoundTripRefresh;
if(root().querySelector('[data-path="Documents/alpha.txt"] .fm-col-date')?.textContent!==dateText('2026-12-28T04:00:00Z'))throw Error('late metadata response from before an A→B→A navigation replaced the newly loaded A listing');

click(root().querySelector('[data-action="toggle-split"]'));
await until(()=>root()?.querySelector('.fm-pane[data-pane="left"] [data-path="Documents/alpha.txt"]')&&root()?.querySelector('.fm-pane[data-pane="right"] [data-path="Documents/alpha.txt"]'));

const delayedSplitRoundTripIndex=fmTest.pending.length;
fmTest.modifiedAt='2026-12-28T04:30:00Z';
fmTest.delayNextRead=true;
const delayedSplitRoundTripRefresh=FileManager.refreshLocalFileMetadata('Documents/alpha.txt');
await until(()=>fmTest.pending.length===delayedSplitRoundTripIndex+1);
fmTest.modifiedAt='2026-12-28T05:00:00Z';
FileManager.navigateTo('fm-race','Other');
await until(()=>root()?.querySelector('.fm-pane[data-pane="left"] [data-path="Other/other.txt"]'));
fmTest.modifiedAt='2026-12-28T06:00:00Z';
FileManager.navigateTo('fm-race','Documents');
await until(()=>root()?.querySelector('.fm-pane[data-pane="left"] [data-path="Documents/alpha.txt"] .fm-col-date')?.textContent===dateText('2026-12-28T06:00:00Z'));
click(root().querySelector('.fm-pane[data-pane="right"]'));
FileManager.navigateTo('fm-race','Documents');
await until(()=>root()?.querySelector('.fm-pane[data-pane="right"] [data-path="Documents/alpha.txt"] .fm-col-date')?.textContent===dateText('2026-12-28T06:00:00Z'));
fmTest.pending[delayedSplitRoundTripIndex].resolve();
await delayedSplitRoundTripRefresh;
for(const side of ['left','right']){
  const date=root().querySelector('.fm-pane[data-pane="'+side+'"] [data-path="Documents/alpha.txt"] .fm-col-date')?.textContent;
  if(date!==dateText('2026-12-28T06:00:00Z'))throw Error('late metadata response from before a split-pane A→B→A navigation replaced the newly loaded '+side+' pane listing: '+date);
}

fmTest.modifiedAt='2026-12-28T03:00:00Z';
fmTest.delayNextRead=true;
const delayedSplitIndex=fmTest.pending.length;
const delayedSplitRefresh=FileManager.refreshLocalFileMetadata('Documents/alpha.txt');
await until(()=>fmTest.pending.length===delayedSplitIndex+1);
fmTest.modifiedAt='2026-12-28T04:00:00Z';
await FileManager.refreshLocalFileMetadata('Documents/alpha.txt');
fmTest.pending[delayedSplitIndex].resolve();
await delayedSplitRefresh;
for(const side of ['left','right']){
  const date=root().querySelector('.fm-pane[data-pane="'+side+'"] [data-path="Documents/alpha.txt"] .fm-col-date')?.textContent;
  if(date!==dateText('2026-12-28T04:00:00Z'))throw Error('late same-folder refresh replaced the newest '+side+' pane metadata: '+date);
}
if(__errors.length)throw Error(__errors.join('\n'));
}`)
}

func TestFileManagerMetadataRefreshInvalidatesPendingNavigationAndRendersSwitchedPaneBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := fileManagerSplitPage(t)
	page.MustEval(`async()=>{
const root=id=>document.querySelector('#'+id+' .file-manager');
const until=async predicate=>{const end=Date.now()+5000;while(Date.now()<end){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw Error('timed out waiting for listing refresh: '+JSON.stringify({pending:fmTest.pending.length,one:root('one')?.innerText,two:root('two')?.innerText,errors:__errors}));};
const click=element=>{element.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));element.click();};
await until(()=>root('one')?.querySelector('[data-path="Documents/alpha.txt"]')&&root('two')?.querySelector('[data-path="Documents/alpha.txt"]'));

fmTest.delayPath='Documents';
FileManager.navigateTo('fm-one','Documents');
await until(()=>fmTest.pending.length===1);
fmTest.extraName='refresh-race.txt';
await FileManager.refreshLocalDirectory('Documents');
await until(()=>root('one')?.querySelector('[data-path="Documents/refresh-race.txt"]'));
if(root('one').querySelector('.fm-loading'))throw Error('successful metadata refresh left the pending navigation spinner active');
fmTest.pending[0].resolve();
await new Promise(resolve=>setTimeout(resolve,0));
if(!root('one').querySelector('[data-path="Documents/refresh-race.txt"]'))throw Error('a delayed pre-refresh navigation replaced the newer listing');

click(root('one').querySelector('[data-action="toggle-split"]'));
await until(()=>root('one')?.querySelector('.fm-pane[data-pane="left"] [data-path="Documents/refresh-race.txt"]')&&root('one')?.querySelector('.fm-pane[data-pane="right"] [data-path="Documents/refresh-race.txt"]'));
click(root('one').querySelector('.fm-pane[data-pane="right"]'));
click(root('one').querySelector('[data-action="search-toggle"]'));
let search=root('one').querySelector('.fm-search-input');
search.value='pane-refresh';search.dispatchEvent(new Event('input',{bubbles:true}));
await until(()=>root('one')?.querySelectorAll('.fm-pane[data-pane="right"] [data-path]').length===0);
click(root('one').querySelector('.fm-pane[data-pane="left"]'));
await until(()=>root('one')?.querySelector('.fm-pane[data-pane="left"].active'));
fmTest.extraName='pane-refresh.txt';
fmTest.delayPath='Documents';
const switchedRefreshIndex=fmTest.pending.length;
const switchedRefresh=FileManager.refreshLocalDirectory('Documents');
await until(()=>fmTest.pending.length===switchedRefreshIndex+1);
click(root('one').querySelector('.fm-pane[data-pane="right"]'));
await until(()=>root('one')?.querySelector('.fm-pane[data-pane="right"].active'));
search=root('one').querySelector('.fm-search-input');
if(search.value!=='pane-refresh')throw Error('switching to the pending pane lost its filter');
search.value='.txt';search.dispatchEvent(new Event('input',{bubbles:true}));
const activeRow=()=>root('one').querySelector('.fm-pane.active [data-path="Documents/alpha.txt"]');
click(activeRow());
if(!activeRow().classList.contains('selected'))throw Error('selection before refresh failed');
fmTest.pending[switchedRefreshIndex].resolve();
await switchedRefresh;
if(search.value!=='.txt'||!activeRow()?.classList.contains('selected'))throw Error('delayed refresh reverted the new filter or selection of the switched pane');
if(!root('one').querySelector('.fm-pane[data-pane="right"].active [data-path="Documents/pane-refresh.txt"]'))throw Error('refresh response updated the pane model but not the newly active pane DOM');
if(!root('one').querySelector('.fm-pane[data-pane="left"] [data-path="Documents/pane-refresh.txt"]'))throw Error('refresh did not update the matching inactive pane');

fmTest.delayPath='Documents';
const failedNavigationIndex=fmTest.pending.length;
FileManager.navigateTo('fm-one','Documents');
await until(()=>fmTest.pending.length===failedNavigationIndex+1&&root('one')?.querySelector('.fm-pane.active .fm-loading'));
fmTest.failNextReadPath='Documents';
let failure='';
try{await FileManager.refreshLocalDirectory('Documents');}catch(error){failure=error.message;}
if(failure!=='forced metadata read failure')throw Error('failed metadata refresh did not preserve its error result: '+failure);
const loadFailures=()=>fmTest.notifications.filter(n=>n.type==='error'&&n.message===window.t('desktop.fm.error_load',{})).length;
if(loadFailures()!==1)throw Error('active navigation failure must show one localized load error');
if(root('one').querySelector('.fm-pane.active .fm-loading'))throw Error('failed metadata refresh left an invalidated navigation spinner active');
fmTest.pending[failedNavigationIndex].resolve();
await new Promise(resolve=>setTimeout(resolve,0));
if(root('one').querySelector('.fm-pane.active .fm-loading'))throw Error('late navigation response revived loading after metadata failure');

const inactiveIndex=fmTest.pending.length;
fmTest.delayPath='Documents/Loading';
FileManager.navigateTo('fm-one','Documents/Loading');
await until(()=>fmTest.pending.length===inactiveIndex+1&&root('one')?.querySelector('.fm-pane[data-pane="right"] .fm-loading'));
click(root('one').querySelector('.fm-pane[data-pane="left"]'));
await until(()=>root('one')?.querySelector('.fm-pane[data-pane="left"].active'));
fmTest.failNextReadPath='Documents/Loading';
failure='';
try{await FileManager.refreshLocalDirectory('Documents/Loading');}catch(error){failure=error.message;}
if(failure!=='forced metadata read failure')throw Error('inactive failed refresh did not preserve its error result');
fmTest.pending[inactiveIndex].resolve();
await new Promise(resolve=>setTimeout(resolve,0));
if(!root('one').querySelector('.fm-pane[data-pane="left"].active [data-path="Documents/pane-refresh.txt"]'))throw Error('failed refresh replaced the other pane');
click(root('one').querySelector('.fm-pane[data-pane="right"]'));
await until(()=>root('one')?.querySelector('.fm-pane[data-pane="right"].active'));
if(root('one').querySelector('.fm-loading,[data-path="Documents/Loading/late-left.txt"]'))throw Error('stale inactive listing or spinner returned');
if(loadFailures()!==2)throw Error('inactive navigation failure must show one localized load error');
if(__errors.length)throw Error(__errors.join('\n'));
}`)
}

func TestFileManagerMetadataRefreshContinuesAfterWindowFailureBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	parts := []string{
		"js/desktop/file-manager/core-render.js",
		"js/desktop/file-manager/core-render-components.js",
		"js/desktop/file-manager/actions-input.js",
		"js/desktop/file-manager/actions-operations.js",
		"js/desktop/file-manager/tabs.js",
		"js/desktop/file-manager/preview-panel.js",
		"js/desktop/file-manager/advanced-actions.js",
		"js/desktop/file-manager/storage.js",
		"js/desktop/file-manager/storage-actions.js",
		"js/desktop/file-manager/lifecycle-export.js",
	}
	var bundle strings.Builder
	for _, path := range parts {
		content, err := Content.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		bundle.Write(content)
		bundle.WriteByte('\n')
	}
	css, err := Content.ReadFile("css/desktop-app-file-manager.css")
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = fmt.Fprintf(w, `<!doctype html><meta charset="utf-8"><style>%s
html,body{margin:0;padding:12px;background:#1a1a1a;color:white;font:14px sans-serif}.fm-test-host{height:640px;width:900px}</style>
<div id="first" class="fm-test-host"></div><div id="after-failure" class="fm-test-host"></div>
<script>
window.__errors=[];window.addEventListener('error',event=>__errors.push(event.error?.stack||event.message));
window.fmTest={failRead:false,modifiedAt:'2026-01-01T10:00:00Z',files(path){return path==='Documents'?[{path:'Documents/alpha.txt',name:'alpha.txt',type:'file',size:12,modified:fmTest.modifiedAt}]:[];}};
window.api=async url=>{const u=new URL(url,location.origin);if(u.pathname==='/api/desktop/files')return {files:fmTest.files(u.searchParams.get('path')||'')};return {};};
window.t=(key,values)=>key+(values?' '+JSON.stringify(values):'');window.esc=(value)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
window.iconMarkup=()=>'';window.iconForFile=()=>'';window.iconForDirectory=()=>'';window.showNotification=()=>{};window.isReadonly=()=>false;window.maxFileSize=()=>0;window.formatDate=value=>String(value||'');window.fmtBytes=value=>String(value||0)+' B';
</script><script src="/fm.js"></script><script>
const callbacks={directories:[],api:window.api,t:window.t,esc:window.esc,readonly:false,fmtBytes:window.fmtBytes,iconMarkup:window.iconMarkup,iconForFile:window.iconForFile,iconForDirectory:window.iconForDirectory,setWindowMenus(){},clearWindowMenus(){},showContextMenu(){},openFileDialog:async()=>({path:'Documents',canceled:true}),restoreFromTrash:async paths=>paths,moveToTrash:async paths=>paths};
const failCallbacks={...callbacks,api:async url=>{if(fmTest.failRead)throw new Error('forced metadata read failure');return window.api(url);}};
FileManager.render(document.querySelector('#first'),'fm-first','Documents',failCallbacks);
FileManager.render(document.querySelector('#after-failure'),'fm-after-failure','Documents',callbacks);
</script>`, string(css))
	})
	mux.HandleFunc("/fm.js", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/javascript")
		_, _ = w.Write([]byte(bundle.String()))
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	page := newSmokeBrowser(t).MustPage().Timeout(30 * time.Second)
	defer page.Close()
	page.MustNavigate(server.URL + "/fixture").MustWaitLoad()
	page.MustEval(`async()=>{
const until=async predicate=>{const end=Date.now()+5000;while(Date.now()<end){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw Error('timed out waiting for both File Manager windows');};
const dateText=value=>{const date=new Date(value);return date.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'})+' '+date.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'});};
const row=(id)=>document.querySelector('#'+id+' [data-path="Documents/alpha.txt"]');
await until(()=>row('first')&&row('after-failure'));
const priorDate=row('first').querySelector('.fm-col-date').textContent;
fmTest.modifiedAt='2026-12-28T07:15:00Z';fmTest.failRead=true;
let message='';try{await FileManager.refreshLocalFileMetadata('Documents/alpha.txt');}catch(error){message=error.message;}
if(message!=='forced metadata read failure')throw Error('metadata refresh did not preserve the first window error: '+message);
if(row('first').querySelector('.fm-col-date').textContent!==priorDate)throw Error('failed window unexpectedly changed its file listing');
if(row('after-failure').querySelector('.fm-col-date').textContent!==dateText(fmTest.modifiedAt))throw Error('a failed earlier window prevented a later window from refreshing its file metadata');
if(__errors.length)throw Error(__errors.join('\n'));
}`)
}

func TestFileManagerRenameReportsMetadataRefreshFailureBrowser(t *testing.T) {
	page := fileManagerSplitPage(t)
	page.MustEval(`async()=>{
const root=id=>document.querySelector('#'+id+' .file-manager');
const until=async predicate=>{const end=Date.now()+5000;while(Date.now()<end){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw Error('timed out waiting for rename state: '+JSON.stringify({moves:fmTest.moves.length,notifications:fmTest.notifications.map(item=>item.message),calls:fmTest.calls,failNextReadPath:fmTest.failNextReadPath,rename:fmTest.rename,activePath:document.activeElement?.dataset?.path,activeTag:document.activeElement?.tagName,errors:__errors}));};
const key=(target,value)=>target.dispatchEvent(new KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true}));
await until(()=>root('one')?.querySelector('[data-path="Documents/alpha.txt"]')&&root('two')?.querySelector('[data-path="Documents/beta.xlsx"]'));
const beforeReads=fmTest.calls.length;
const receipts=[];
window.AuraDesktopFileHistory={record:entry=>receipts.push({path:entry.path,reads:fmTest.calls.length})};
fmTest.renamePatch=true;fmTest.holdPatch=true;fmTest.failNextReadPath='Documents';
const source=root('one').querySelector('[data-path="Documents/alpha.txt"]');source.focus();key(source,'F2');
const input=root('one').querySelector('[data-rename-input]');if(!input)throw Error('inline rename did not open');
input.value='renamed-alpha.txt';key(input,'Enter');
await until(()=>fmTest.pendingPatches.length===1);
if(fmTest.moves.length!==1||fmTest.moves[0].old_path!=='Documents/alpha.txt'||fmTest.moves[0].new_path!=='Documents/renamed-alpha.txt')throw Error('rename PATCH was not submitted exactly once for the expected path');
const focusTarget=root('two').querySelector('[data-action="search-toggle"]');
focusTarget.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));focusTarget.focus();
if(document.activeElement!==focusTarget)throw Error('focus did not move to the other window before PATCH completion');
fmTest.pendingPatches.shift()();
await until(()=>fmTest.notifications.length===1&&root('two')?.querySelector('[data-path="Documents/renamed-alpha.txt"]'));
if(fmTest.moves.length!==1)throw Error('metadata GET failure retried the successful rename PATCH');
if(receipts.length!==1||receipts[0].reads!==beforeReads||receipts[0].path!=='Documents/renamed-alpha.txt')throw Error('committed rename was not recorded before refreshing');
if(fmTest.calls.length!==beforeReads+2)throw Error('successful PATCH did not perform one metadata read per matching window');
if(fmTest.notifications[0]?.message!==window.t('desktop.fm.rename_refresh_failed',{}))throw Error('a failed directory refresh must confirm the successful rename without exposing a raw server error');
if(document.activeElement!==focusTarget)throw Error('metadata refresh or its error handling took focus from the other window');
if(root('one').querySelector('[data-path="Documents/renamed-alpha.txt"]'))throw Error('failed metadata GET unexpectedly changed its window listing');
if(root('one').querySelector('[data-rename-input]'))throw Error('failed metadata GET left an unusable editor in the background');
if(!root('two').querySelector('[data-path="Documents/renamed-alpha.txt"]'))throw Error('one failed metadata GET prevented the other matching window from refreshing');

const readsBeforePatchFailure=fmTest.calls.length,patchesBeforeFailure=fmTest.moves.length;
fmTest.renamePatch=true;fmTest.patchFailure=true;
const renamed=root('two').querySelector('[data-path="Documents/renamed-alpha.txt"]');renamed.focus();key(renamed,'F2');
const failedInput=root('two').querySelector('[data-rename-input]');if(!failedInput)throw Error('rename input did not reopen for PATCH failure case');
failedInput.value='must-not-be-saved.txt';key(failedInput,'Enter');
await until(()=>fmTest.notifications.length===2);
if(fmTest.notifications[1]?.message!=='forced rename PATCH failure')throw Error('a real PATCH failure lost its existing error feedback');
if(fmTest.moves.length!==patchesBeforeFailure+1)throw Error('failed PATCH was retried');
if(fmTest.calls.length!==readsBeforePatchFailure)throw Error('failed PATCH triggered a metadata GET');
if(root('two').querySelector('[data-path="Documents/must-not-be-saved.txt"]')||!root('two').querySelector('[data-path="Documents/renamed-alpha.txt"]'))throw Error('failed PATCH changed the displayed file path');

fmTest.renamePatch=true;fmTest.holdPatch=false;fmTest.failNextReadPath='Documents';
const first=root('one').querySelector('[data-path="Documents/beta.xlsx"]');
first.focus();key(first,'F2');
const active=root('one').querySelector('[data-rename-input]');
if(!active||document.activeElement!==active)throw Error('focused inline rename did not open');
active.value='second.xlsx';key(active,'Enter');
await until(()=>fmTest.notifications.length===3);
if(fmTest.notifications[2]?.message!==window.t('desktop.fm.rename_refresh_failed',{}))throw Error('focused rename did not distinguish committed PATCH from directory read failure');
if(fmTest.moves.length!==patchesBeforeFailure+2||fmTest.calls.length!==readsBeforePatchFailure+2)throw Error('focused rename must write once and update both open windows');
if(!root('two').querySelector('[data-path="Documents/second.xlsx"]'))throw Error('focused rename left the other window stale');
if(root('one').querySelector('[data-rename-input]')||!root('one').contains(document.activeElement))throw Error('failed directory refresh left a stale editor or lost keyboard focus');
if(receipts.length!==2||receipts[1].path!=='Documents/second.xlsx'||receipts[1].reads!==readsBeforePatchFailure)throw Error('failed PATCH entered history or focused rename lost its receipt');

const click=element=>{element.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));element.click();};
click(root('one').querySelector('[data-action="toggle-split"]'));
const pane=side=>root('one').querySelector('.fm-pane[data-pane="'+side+'"]');
await until(()=>pane('left')?.querySelector('[data-path="Documents/zitem-00.txt"]')&&pane('right')?.querySelector('[data-path="Documents/alpha.txt"]'));
click(pane('left'));
fmTest.holdPatch=true;fmTest.renamePatch=true;fmTest.failNextReadPath='Documents';
const left=pane('left').querySelector('[data-path="Documents/zitem-00.txt"]');
left.focus();key(left,'F2');
const editor=pane('left').querySelector('[data-rename-input]');
editor.value='renamed-zero.txt';key(editor,'Enter');
await until(()=>fmTest.pendingPatches.length===1);
const right=pane('right').querySelector('[data-path="Documents/alpha.txt"]');
click(right);right.focus();
if(!pane('right').classList.contains('active')||document.activeElement!==right||!editor.isConnected)throw Error('did not switch panes with a pending rename');
fmTest.pendingPatches.shift()();
await until(()=>fmTest.notifications.length===4);
if(editor.isConnected||pane('left').querySelector('[data-rename-input]'))throw Error('metadata error left an inactive rename editor after switching panes');
if(document.activeElement!==right||!right.isConnected||!pane('right').classList.contains('active'))throw Error('metadata error replaced or focused the unrelated pane');
if(fmTest.moves.length!==4||receipts.length!==3||receipts[2].path!=='Documents/renamed-zero.txt')throw Error('pane switch lost or repeated a committed rename');
if(__errors.length)throw Error(__errors.join('\n'));
}`)
}
