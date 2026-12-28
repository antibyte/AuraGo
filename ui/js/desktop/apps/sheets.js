(function () {
    'use strict';
    const instances=new Map();
    let enginePromise;
    const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const basename=path=>String(path).split('/').pop();
    const newPath=()=> 'Documents/untitled-'+SheetsData.uuid().slice(0,8)+'.xlsx';
    const endpoint=path=>'/api/desktop/office/workbook?representation=editor-v2&path='+encodeURIComponent(path);
    async function responseOK(response) {
        if(response.ok)return response;
        const body=await response.json().catch(()=>({})),error=new Error(body.error||body.message||('HTTP '+response.status));
        error.status=response.status;throw error;
    }
    function render(host, windowId, context) {
        dispose(windowId);
        const ctx=context||{},esc=ctx.esc||escapeHTML;
        const tr=(key,params)=>{
            for(const prefix of ['sheets_','writer_','']){const id='desktop.'+prefix+key,value=ctx.t?.(id,params);if(value&&value!==id)return value;}
            return key;
        };
        const icons={new:'file-plus',open:'folder-open',save:'save',saveAs:'copy',navigation:'list',search:'search',format:'sliders',data:'grid',chart:'analytics',assist:'star',undo:'undo',redo:'redo',print:'printer',addSheet:'plus',sheetMenu:'more-horizontal',borders:'grid',fill:'palette',color:'palette',merge:'columns',zoomIn:'zoom-in',zoomOut:'zoom-out',zoomReset:'search',more:'menu',closeLeft:'x',closeRight:'x',cancelFormula:'x',commitFormula:'check',expandFormula:'chevron-down'};
        const button=(action,label,symbol,markup)=>'<button type="button" data-action="'+action+'" title="'+esc(tr(label||action))+'" aria-label="'+esc(tr(label||action))+'">'+(markup||ctx.iconMarkup?.(icons[action]||action,symbol,'sheets-icon',18,'action')||esc(symbol))+'</button>';
        // The view switcher remembers which panel it opened, so the open panel stays visible in the chrome.
        const viewButton=(action,label,symbol,panel)=>'<button type="button" data-action="'+action+'" data-panel="'+panel+'" aria-pressed="false" title="'+esc(tr(label))+'" aria-label="'+esc(tr(label))+'">'+(ctx.iconMarkup?.(icons[action]||action,symbol,'sheets-icon',18,'action')||esc(symbol))+'</button>';
        // Left, center and right share one glyph in every icon set, so they carry their own artwork.
        const alignIcon=mode=>'<svg class="sheets-align-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="'+({left:'M1.5 3.5h13M1.5 8h8M1.5 12.5h13',center:'M1.5 3.5h13M3.5 8h9M1.5 12.5h13',right:'M1.5 3.5h13M6.5 8h8M1.5 12.5h13'}[mode]||'')+'" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
        // The overflow menu carries the actions that stay out of the toolbar: printing, exports and sheet options.
        const moreItem=(action,label,icon)=>'<button type="button" data-action="'+action+'">'+(ctx.iconMarkup?.(icon,'','sheets-icon',16,'action')||'')+'<span>'+esc(tr(label))+'</span></button>';
        host.innerHTML='<div class="sheets-app"><header class="sheets-documentbar"><div class="sheets-document"><button class="sheets-document-name" data-action="document"><span data-name></span><span aria-hidden="true">⌄</span></button><span data-save-state role="status" aria-live="polite">'+esc(tr('loading'))+'</span></div><nav class="sheets-views">'+viewButton('navigation','navigation','☷','navigation')+viewButton('search','find','⌕','search')+'<span class="sheets-divider"></span>'+viewButton('format','format','A','format')+viewButton('data','data','▦','data')+viewButton('chart','chart','▥','chart')+viewButton('assist','assist','✦','assist')+'</nav></header>'+
            '<div class="sheets-document-menu" data-document-menu hidden><strong data-location></strong><button data-action="saveAs">'+esc(tr('save_as'))+'</button><button data-action="save">'+esc(tr('save'))+'</button></div>'+
            '<div class="sheets-toolbar" role="toolbar" aria-label="'+esc(tr('format'))+'"><div class="sheets-toolgroup">'+button('undo','undo','↶')+button('redo','redo','↷')+'</div><div class="sheets-toolgroup sheets-fonts"><select data-format="font" aria-label="'+esc(tr('font'))+'">'+['Arial','Calibri','Carlito','Geist','Georgia','Times New Roman','Courier New'].map(name=>'<option>'+name+'</option>').join('')+'</select><input data-format="size" type="number" min="1" max="200" step=".5" value="11" aria-label="'+esc(tr('size'))+'"></div><div class="sheets-toolgroup">'+button('bold','bold','B')+button('italic','italic','I')+button('underline','underline','U')+'</div><div class="sheets-toolgroup"><select data-format="number" aria-label="'+esc(tr('number_format'))+'">'+[['General','general'],['0.00','format_number'],['0.00%','format_percent'],['#,##0.00 "€"','format_currency'],['yyyy-mm-dd','format_date'],['@','format_text']].map(([v,k])=>'<option value="'+esc(v)+'">'+esc(tr(k))+'</option>').join('')+'</select></div><div class="sheets-toolgroup">'+button('left','align_left','≡',alignIcon('left'))+button('center','align_center','≡',alignIcon('center'))+button('right','align_right','≡',alignIcon('right'))+'</div><div class="sheets-toolgroup">'+button('borders','format_borders','▦')+button('fill','fill_color','▰')+button('merge','merge_cells','↔')+'</div>'+button('more','more','•••')+'</div>'+
            '<div class="sheets-more-menu" data-more-menu hidden>'+moreItem('print','printNow','printer')+moreItem('xlsx','download_xlsx','download')+moreItem('csv','export_csv','download')+moreItem('sheetMenu','sheet_options','list')+'</div>'+
            '<div class="sheets-formula-line"><input data-address aria-label="'+esc(tr('address'))+'" value="A1" spellcheck="false"><button data-action="function" class="sheets-fx" title="'+esc(tr('function_assistant'))+'">ƒx</button><div class="sheets-formula-wrap"><textarea data-formula rows="1" spellcheck="false" aria-label="'+esc(tr('formula'))+'"></textarea>'+button('expandFormula','expand_formula','⌄')+'<div data-formula-hints class="sheets-formula-hints" hidden></div></div><span data-formula-actions hidden>'+button('cancelFormula','cancel','×')+button('commitFormula','apply','✓')+'</span></div>'+
            '<div class="sheets-notice" data-notice role="alert" hidden><span data-notice-text></span><button data-action="retry">'+esc(tr('retry'))+'</button><button data-action="saveAs">'+esc(tr('save_as'))+'</button><button data-action="dismiss" aria-label="'+esc(tr('close'))+'">×</button></div>'+
            '<div class="sheets-workspace"><aside class="sheets-left" data-left hidden></aside><main class="sheets-canvas"><div class="sheets-engine" data-engine></div><div class="sheets-charts" data-charts></div><div class="sheets-loading" data-loading data-state="loading"><div class="sheets-load-message"><span class="sheets-spinner" aria-hidden="true"></span><p data-load-status>'+esc(tr('loading'))+'</p><div class="sheets-buttonrow" data-load-actions hidden><button type="button" data-action="new"'+(ctx.readonly?' disabled':'')+'>'+esc(tr('new'))+'</button><button type="button" data-action="open">'+esc(tr('open'))+'</button></div></div></div></main><aside class="sheets-right" data-right hidden></aside></div>'+
            '<div class="sheets-tabsbar"><div data-tabs class="sheets-tabs" role="tablist" aria-label="'+esc(tr('navigation'))+'"></div>'+button('addSheet','add_sheet','+')+button('sheetMenu','sheet_options','•••')+'</div><footer class="sheets-statusbar"><span data-selection></span><span class="sheets-status-spacer"></span><span data-stats></span><span class="sheets-zoom">'+button('zoomOut','zoom_out','−')+'<button type="button" data-action="zoomReset" data-zoom title="'+esc(tr('zoom'))+'" aria-label="'+esc(tr('zoom'))+'">100%</button>'+button('zoomIn','zoom_in','+')+'</span></footer></div>';
        const root=host.firstElementChild,find=selector=>root.querySelector(selector),mount=find('[data-engine]');
        const lifecycle=new AbortController();
        let documentLife=new AbortController(),engine,api,book,lib,queue,bridge,panels,chartView,imageView;
        let pendingGridFocus=null;
        let path=ctx.path||newPath(),etag=null,loading=true,disposed=false,generation=0,leftPanel='',rightPanel='',refreshTimer;
        let aux={charts:[],images:[],print:{}},operations=[],loadingFailed=false,structuralLocked=false,conditionsLocked=false,formulaTarget=null,formulaChanged=false,pin=null,lastDraft=null,recoveredKey=null,recoveredId=null,backupTimer,backupDeadline,sourceData=null,recoveryConflict=false,nativeEdit=null,sessionEditRevision=0,dataRevision=0,sessionSaving=false,sessionCommitDepth=0,nativeEditCommitPending=false,formulaCommitPending=false;
        const disposables=[],locale=document.documentElement.lang||'en';
        const state={ctx,esc,tr,root,find,locale,act,notice,fail,refresh,run,selected,selection,commitFormula,snapshot,prepareOutput,
            get api(){return api;},get book(){return book;},get charts(){return chartView;},get images(){return imageView;},get lib(){return lib;},get readonly(){return !!ctx.readonly;},
            get conditionsLocked(){return conditionsLocked;},
            get revision(){return queue?.revision||0;},get dataRevision(){return dataRevision;},get signal(){return documentLife.signal;},get aux(){return aux;},
            setAux(value){if(!ctx.readonly)bridge.commit(value,book.getId());},
            format(type,value){return api.executeCommand('sheet.command.set-style',{unitId:book.getId(),subUnitId:sheet().getSheetId(),style:{type,value}});},
            get clipboard(){return bridge.clipboard();},
            get path(){return path;},get etag(){return etag;},
            prompt:(key,value)=>ctx.promptDialog(tr(key),value??''),
            confirmKey:key=>ctx.confirmDialog(tr(key)),
            download,save,load
        };
        const instance={act,dispose:cleanup,get api(){return api;},get book(){return book;},get session(){return queue;},get path(){return path;},get state(){return state;}};
        instances.set(windowId,instance);
        const sessionRevision=()=>JSON.stringify([generation,sessionEditRevision]);
        const sessionDirty=()=>!!(queue?.dirty||queue?.pending||formulaChanged||nativeEdit||book?.isCellEditing?.()||notePending());
        function blockSessionEdit(event){
            if(!sessionSaving)return;
            event.preventDefault();event.stopImmediatePropagation();
        }
        for(const type of ['beforeinput','keydown','keyup','click','pointerdown','change'])root.addEventListener(type,blockSessionEdit,true);
        root.addEventListener('input',event=>{
            if(sessionSaving){blockSessionEdit(event);return;}
            const target=event.target;
            if(target===find('[data-formula]')||mount.contains(target)&&target.matches?.('input,textarea,[contenteditable="true"],[contenteditable=""]'))sessionEditRevision++;
        },true);
        window.AuraDesktopEmail?.attach(windowId, '.sheets-documentbar', () => ({
            key: documentLife.signal, signal: documentLife.signal, subject: basename(path),
            disabled: !book || loading || loadingFailed || disposed,
            formats: [/\.xlsm$/i.test(path)?'xlsm':'xlsx','csv'],
            createFiles: (format,signal) => download(format,true,signal)
        }));
        ctx.wireContextMenuBoundary?.(host);ctx.setWindowBeforeClose?.(windowId,guard);ctx.registerWindowCleanup?.(windowId,cleanup);
        ctx.registerSessionAction?.(windowId,{
            inspect:()=>({dirty:sessionDirty(),revision:sessionRevision(),label:basename(path)}),
            decide:snapshot=>ctx.decideSessionAction?.({title:snapshot.title,label:snapshot.label,dirty:snapshot.dirty}),
            save:async expected=>{
                if(disposed||loading||!book||!queue||sessionRevision()!==expected)return false;
                sessionSaving=true;root.setAttribute('aria-busy','true');
                try{
                    sessionCommitDepth++;
                    try{await book.endEditingAsync(true);commitFormula();commitNote();}
                    finally{sessionCommitDepth--;}
                    if(sessionRevision()!==expected)return false;
                    await save();
                    return !sessionDirty()&&sessionRevision()===expected?{revision:expected}:false;
                }finally{sessionSaving=false;root.removeAttribute('aria-busy');}
            }
        });
        function notice(text,error=false,actions=true){if(disposed)return;const bar=find('[data-notice]');bar.hidden=!text;bar.dataset.error=String(error);find('[data-notice-text]').textContent=text||'';find('[data-notice] [data-action="retry"]').hidden=!actions;find('[data-notice] [data-action="saveAs"]').hidden=!actions||loadingFailed;}
        function fail(error){if(error?.name!=='AbortError'&&!disposed)notice(error?.status===412?tr('conflict'):(error?.message||String(error)),true);}
        function sheet(){return book?.getActiveSheet();}
        function selection(){return sheet()?.getActiveRange()?.getRange()||(pin&&pin.sheet===sheet()?.getSheetId()?pin.range:null)||{startRow:0,endRow:0,startColumn:0,endColumn:0};}
        function selected(){return sheet()?.getRange(selection());}
        function pinSelection(){if(book)pin={sheet:sheet().getSheetId(),range:sheet().getActiveRange()?.getRange()||selection()};}
        function run(fn){if(!book||loading||ctx.readonly)return;try{const result=fn();if(result?.catch)result.catch(fail);refreshSoon();return result;}catch(error){fail(error);}}
        // One draft per window: two windows on the same file must not overwrite each other.
        function draftKey(){return location.origin+':'+path+'#'+windowId;}
        async function backup(value,revision){
            // The original package bytes only matter for macro workbooks and files with
            // unsupported parts; plain workbooks rebuild from the snapshot.
            const keepSource=/\.xlsm$/i.test(path)||structuralLocked||(value.workbook?.resources||[]).some(resource=>resource.name==='SHEET_HYPERLINK_PLUGIN'||resource.name==='SHEET_TABLE_PLUGIN');
            const entry={id:SheetsData.uuid(),snapshot:value,revision,etag,path,sourceData:keepSource?sourceData:null,updated:Date.now()};
            try{await OfficeSession.draft('put',draftKey(),entry,'sheets');lastDraft=entry;return true;}catch(_){notice(tr('draft_unavailable'),true);return false;}
        }
        function scheduleBackup(){
            clearTimeout(backupTimer);
            const store=()=>{clearTimeout(backupTimer);clearTimeout(backupDeadline);backupTimer=backupDeadline=null;if(book&&queue?.dirty)backup(snapshot(),queue.revision);};
            backupTimer=setTimeout(store,600);if(!backupDeadline)backupDeadline=setTimeout(store,4000);
        }
        function snapshot(){
            commitFormula();
            const workbook=structuredClone(book.save());
            for(const id of workbook.sheetOrder){const active=book.getSheetBySheetId(id);for(const [row,columns]of Object.entries(workbook.sheets[id].cellData||{}))for(const [col,cell]of Object.entries(columns))if(cell?.si){cell.f=active.getRange(+row,+col).getFormula();delete cell.si;}}

            workbook.custom={...(workbook.custom||{}),auragoPrint:aux.print};
            return {schema_version:2,workbook,charts:structuredClone(aux.charts),images:structuredClone(aux.images),operations:structuredClone(operations)};
        }
        async function write(value,target=path,expected=etag){
            if(recoveryConflict&&(target===path||!sourceData)){const e=new Error(tr('draft_conflict'));e.status=412;throw e;}
            const source=target!==path&&sourceData?{source_data:sourceData}:target!==path&&etag?{source_path:path,source_etag:etag}:{};
            const response=await responseOK(await fetch(endpoint(target),{method:'PATCH',credentials:'same-origin',signal:documentLife.signal,
                headers:{'Content-Type':'application/json',...(expected?{'If-Match':expected}:{'If-None-Match':'*'})},body:JSON.stringify({...value,...source})}));
            const result=await response.json(),version=response.headers.get('ETag');
            if(target===path){etag=version;sourceData=result.source_data||sourceData;operations.splice(0,value.operations.length);ctx.updateWindowContext?.(windowId,{path});}
            return {etag:version,sourceData:result.source_data};
        }
        function makeQueue(){
            queue=OfficeSession.create({readonly:ctx.readonly,serialize:()=>snapshot(),backup,write,
                clearBackup:async()=>{
                    const key=draftKey(),draft=await OfficeSession.draft('get',key,undefined,'sheets').catch(()=>null);
                    if(draft?.id===lastDraft?.id)await OfficeSession.draft('delete',key,undefined,'sheets').catch(()=>{});
                    if(recoveredKey&&recoveredId){const old=await OfficeSession.draft('get',recoveredKey,undefined,'sheets').catch(()=>null);if(old?.id===recoveredId)await OfficeSession.draft('delete',recoveredKey,undefined,'sheets').catch(()=>{});recoveredKey=recoveredId=null;}
                },
                onState:value=>{find('[data-save-state]').textContent=tr(value.error?'save_failed':value.saving?'saving':value.dirty?'unsaved':'saved');find('[data-save-state]').dataset.state=value.error?'error':value.dirty?'dirty':'saved';if(value.error)fail(value.error);}
            });
        }
        async function load(target,template){
            const token=++generation;
            const newDocument=!!template;
            // Import a CSV before releasing the open document: cancelling the dialog must leave
            // the current workbook untouched instead of showing a load failure. A failed previous
            // load leaves its controller aborted; the dialog needs a live signal for its fetch.
            if(documentLife.signal.aborted)documentLife=new AbortController();
            let preloaded=null,preloadedPath=null;
            if(!template&&/\.csv$/i.test(target)){
                preloaded=await window.SheetsData.importCSV(state,target);
                if(!preloaded||disposed||token!==generation)return;
                preloadedPath=target.replace(/\.csv$/i,'')+'-import-'+SheetsData.uuid().slice(0,6)+'.xlsx';
            }
            releaseDocument();documentLife=new AbortController();path=preloadedPath||target;etag=null;sourceData=null;recoveryConflict=false;nativeEdit=null;loading=true;loadingFailed=false;operations=[];lastDraft=null;recoveredKey=null;recoveredId=null;pin=null;formulaTarget=null;formulaChanged=false;structuralLocked=false;conditionsLocked=false;dataRevision=0;
            aux={charts:[],images:[],print:{}};mount.replaceChildren();find('[data-charts]').replaceChildren();
            find('[data-name]').textContent=basename(path);find('[data-location]').textContent=path;find('[data-loading]').hidden=false;find('[data-loading]').dataset.state='loading';find('[data-load-status]').textContent=tr('loading');find('[data-load-actions]').hidden=true;notice('');
            find('[data-save-state]').textContent=tr('loading');find('[data-save-state]').dataset.state='loading';find('[data-notice] [data-action="saveAs"]').hidden=true;
            if(!newDocument)ctx.updateWindowContext?.(windowId,{path});
            try{
                enginePromise ||= import(window.AuraLazyAssets.versionedURL('/js/vendor/sheets/engine.js')).catch(error=>{enginePromise=null;throw error;});lib=await enginePromise;
                let doc;
                if(template)doc=window.SheetsData.template(template,tr);
                else if(preloaded)doc=preloaded;
                else if(/\.csv$/i.test(target)){doc=await window.SheetsData.importCSV(state,target);if(!doc)throw new DOMException('Cancelled','AbortError');path=target.replace(/\.csv$/i,'')+'-import-'+SheetsData.uuid().slice(0,6)+'.xlsx';}
                else {const response=await responseOK(await fetch(endpoint(target),{signal:documentLife.signal,cache:'no-store'}));etag=response.headers.get('ETag');doc=await response.json();sourceData=doc.source_data||null;}
                if(disposed||token!==generation)return;
                if(doc?.schema_version!==2||!doc.workbook?.sheetOrder?.length)throw Error(tr('import_failed'));
                let recovery=null,recoveryKey=null;
                const draftEntries=await OfficeSession.drafts('sheets',path).catch(()=>[]);
                for(const candidate of draftEntries.filter(entry=>entry.path===path).sort((a,b)=>(b.updated||0)-(a.updated||0))){
                    const entry=await OfficeSession.draft('get',candidate.key,undefined,'sheets').catch(()=>null);
                    if(entry&&entry.path===path){recovery=entry;recoveryKey=candidate.key;break;}
                }
                let restored=false;
                if(recovery&&!ctx.readonly&&await ctx.confirmDialog(tr('restore_draft'))){
                    restored=true;
                    doc.workbook=recovery.snapshot.workbook;doc.charts=recovery.snapshot.charts;doc.images=recovery.snapshot.images??doc.images;operations=recovery.snapshot.operations||[];recoveredKey=recoveryKey;recoveredId=recovery.id;
                    if(recovery.etag!==etag&&recovery.etag){recoveryConflict=true;sourceData=recovery.sourceData||null;notice(tr('draft_conflict'),true);}
                    else sourceData=recovery.sourceData||sourceData;
                }
                if(disposed||token!==generation)return;
                aux={charts:doc.charts||[],images:doc.images||[],print:doc.workbook.custom?.auragoPrint||{}};
                // Preserved charts and images cannot follow structural edits; the server rejects every
                // change to them. Lock structure up front instead of failing the next save.
                structuralLocked=!!doc.structural_locked||aux.charts.some(chart=>chart.readonly)||aux.images.some(image=>image.readonly);
                conditionsLocked=(doc.limitations||[]).includes('conditions_preserved');
                if(conditionsLocked)structuralLocked=true;
                const limitations=[...(doc.limitations||[])];
                if(structuralLocked&&!limitations.includes('structure_locked'))limitations.push('structure_locked');
                const localeName=({de:'de-DE',es:'es-ES',fr:'fr-FR',it:'it-IT',ja:'ja-JP',pl:'pl-PL',pt:'pt-BR',zh:'zh-CN'})[locale.split('-')[0]]||'en-US';
                const created=lib.createUniver({locale:localeName,locales:{[localeName]:localeName==='en-US'&&!locale.startsWith('en')?SheetsData.nativeLocale(lib.locales[localeName],tr,locale):lib.locales[localeName]},logLevel:4,presets:[
                    lib.UniverSheetsCorePreset({container:mount,header:false,toolbar:false,formulaBar:false,footer:false,contextMenu:!ctx.showContextMenu,disableAutoFocus:true,workerURL:window.AuraLazyAssets.versionedURL('/js/vendor/sheets/worker.js'),customFontFamily:['Geist','Carlito'],formula:{initialFormulaComputing:0,function:[lib.averageAlias]}}),
                    lib.UniverSheetsFilterPreset(),lib.UniverSheetsSortPreset(),lib.UniverSheetsDataValidationPreset(),lib.UniverSheetsConditionalFormattingPreset(),lib.UniverSheetsFindReplacePreset(),lib.UniverSheetsNotePreset(),lib.UniverSheetsHyperLinkPreset(),lib.UniverSheetsTablePreset()
                ]});
                engine=created.univer;api=created.univerAPI;api.toggleDarkMode(false);api.getFormula().setFormulaReturnDependencyTree(true);
                await Promise.all(['11px Arial','bold 11px Arial','italic 11px Arial','11px Calibri','11px Carlito','11px "Times New Roman"','11px "Courier New"'].map(font=>document.fonts.load(font)));
                if(disposed||token!==generation)return;
                bridge=lib.installSheetActions(engine,{book:()=>book,get:()=>aux,set:value=>{aux=value;chartView?.refresh();imageView?.refresh();},parse:(cell,context)=>{
                    if(!nativeEdit||nativeEdit.row!==context.row||nativeEdit.column!==context.col)return cell;
                    const value=SheetsData.parseInput(nativeEdit.text,locale);if(value.t===1)value.t=4;nativeEdit=null;
                    return {...cell,...value,...(value.s?{s:{...book.getSheetBySheetId(context.subUnitId).getRange(context.row,context.col).getCellStyleData(),...value.s}}:{}),...(!value.f?{f:null,si:null}:{}),p:null};
                }});
                doc.workbook.id='sheets-'+windowId;doc.workbook.locale=localeName;
                book=api.createWorkbook(doc.workbook);book.setEditable(!ctx.readonly);book.setNumfmtLocal(locale.split('-')[0]==='zh'?'zh-CN':locale);
                panels=window.SheetsPanels.create(state);chartView=window.SheetsCharts.create(state);imageView=window.SheetsImages.create(state);
                // A new document starts with closed panels; stale panel DOM from the previous document
                // would stay visible but inert and invert the view toggles.
                leftPanel='';rightPanel='';panels.showLeft('');panels.showRight('');syncViewState();
                loading=false;makeQueue();
                if((!template||template==='blank')&&!restored&&!/\.csv$/i.test(target)){find('[data-save-state]').textContent=tr('saved');find('[data-save-state]').dataset.state='saved';}
                disposables.push(api.addEvent(api.Event.BeforeSheetEditEnd,event=>{nativeEditCommitPending=!!event.isConfirm;nativeEdit=event.isConfirm?{row:event.row,column:event.column,text:event.value.toPlainText().replace(/\r?\n$/,'')}:null;}));
                const structureTypes={'sheet.mutation.insert-row':'insertRows','sheet.mutation.remove-rows':'deleteRows','sheet.mutation.insert-col':'insertColumns','sheet.mutation.remove-col':'deleteColumns'};
                disposables.push(api.addEvent(api.Event.BeforeCommandExecute,event=>{
                    if(structuralLocked&&(/sheet\.(command|mutation)\.(insert-row|insert-col|remove-row|remove-col|set-worksheet-name|remove-sheet|insert-sheet|copy-sheet|move-range|move-rows|move-cols|delete-range-move-left|delete-range-move-up|insert-range-move-down|insert-range-move-right|reorder-range|set-worksheet-order)/.test(event.id))){event.cancel=true;notice(tr('structure_locked'),true,false);}
                    if(event.id==='sheet.command.copy-sheet'){
                        const images=aux.images||[],copies=images.filter(image=>image.sheet===(event.params?.subUnitId||sheet().getSheetId()));
                        if(images.length+copies.length>256||[...images,...copies].reduce((total,image)=>total+(image.data?.length||0)*.75,0)>16*1024*1024){event.cancel=true;notice(ctx.t('desktop.qr_image_copy_limit'),true);}
                    }
                }));
                disposables.push(api.addEvent(api.Event.CommandExecuted,event=>{
                    if(loading||disposed)return;
                    if(event.type===2&&!event.id.startsWith('doc.')&&event.id!=='aurago.mutation.sheets-state')dataRevision++;
                    if(event.type===2&&!event.options?.applyFormulaCalculationResult&&!event.options?.onlyLocal&&!/^(formula|doc)\.|sheet\.mutation\.(set-formula|set-array-formula)/.test(event.id)){
                        const kind=structureTypes[event.id],p=event.params;
                        if(kind&&p?.range){const rows=/Rows$/.test(kind);operations.push({type:kind,sheet:p.subUnitId,index:rows?p.range.startRow:p.range.startColumn,count:rows?p.range.endRow-p.range.startRow+1:p.range.endColumn-p.range.startColumn+1});}
                        if(!sessionCommitDepth&&!nativeEditCommitPending&&!formulaCommitPending)sessionEditRevision++;
                        nativeEditCommitPending=false;
                        queue.changed();scheduleBackup();
                    }
                    refreshSoon();
                }));
                disposables.push(api.addEvent(api.Event.SelectionChanged,()=>{pin=null;if(!formulaChanged)formulaTarget=null;refreshSoon();}));
                disposables.push(api.addEvent(api.Event.Scroll,()=>{chartView?.position();imageView?.position();}));
                disposables.push(api.addEvent(api.Event.LifeCycleChanged,()=>refreshSoon()));
                disposables.push(api.getFormula().calculationEnd(()=>{refreshSoon();chartView.refresh();}));
                if((template&&template!=='blank')||restored||/\.csv$/i.test(target)){queue.changed();scheduleBackup();}
                find('[data-name]').textContent=basename(path);find('[data-location]').textContent=path;find('[data-loading]').hidden=true;
                find('[data-notice] [data-action="saveAs"]').hidden=false;
                if(!newDocument)ctx.updateWindowContext?.(windowId,{path});refresh();renderMenus();
                if(limitations.length&&(find('[data-notice]').hidden||find('[data-notice]').dataset.error!=='true'))notice(limitations.map(key=>tr(key)).join(' · '),false,false);
            }catch(error){
                if(token!==generation||disposed)return;
                releaseDocument();loading=false;loadingFailed=true;
                find('[data-loading]').hidden=false;find('[data-loading]').dataset.state='error';find('[data-load-status]').textContent=tr('load_failed');find('[data-load-actions]').hidden=false;
                find('[data-notice] [data-action="saveAs"]').hidden=true;
                find('[data-save-state]').textContent=tr('load_failed');find('[data-save-state]').dataset.state='error';
                if(error.status===404)ctx.updateWindowContext?.(windowId,{path:''});
                fail(error);
            }
        }
        function refreshSoon(){clearTimeout(refreshTimer);refreshTimer=setTimeout(refresh,40);}
        // The open panel stays visible in the chrome: every view button mirrors the panel it opened.
        function syncViewState(){
            for(const view of root.querySelectorAll('.sheets-views [data-panel]')){
                const key=view.dataset.panel,open=(key==='navigation'||key==='search')?leftPanel===key:rightPanel===key;
                view.setAttribute('aria-pressed',String(open));
            }
        }
        // The overflow menu sits under its button, wherever the toolbar scrolls to.
        function positionMoreMenu(){
            const menu=find('[data-more-menu]'),trigger=find('[data-action="more"]');
            if(!menu||!trigger||menu.hidden)return;
            const box=trigger.getBoundingClientRect(),base=root.getBoundingClientRect();
            menu.style.top=Math.round(box.bottom-base.top+6)+'px';
            menu.style.left=Math.round(Math.max(8,Math.min(base.width-menu.offsetWidth-8,box.right-base.left-menu.offsetWidth)))+'px';
        }
        function refresh(){
            if(!book||disposed||loading)return;
            const active=sheet(),r=selection(),range=active.getRange(r);
            if(document.activeElement!==find('[data-address]'))find('[data-address]').value=range.getA1Notation();
            if(!formulaChanged&&document.activeElement!==find('[data-formula]'))find('[data-formula]').value=range.getFormula()||String(range.getRawValue()??'');
            const style=range.getCellStyleData();
            for(const [key,val]of Object.entries({bold:style?.bl===1,italic:style?.it===1,underline:style?.ul?.s===1,left:style?.ht===1,center:style?.ht===2,right:style?.ht===3}))find('[data-action="'+key+'"]').setAttribute('aria-pressed',String(val));
            syncViewState();
            for(const [key,value]of Object.entries({font:style?.ff||'Arial',size:style?.fs||11,number:style?.n?.pattern||'General'})){const input=find('[data-format="'+key+'"]');if(document.activeElement!==input)input.value=value;}
            const rows=r.endRow-r.startRow+1,cols=r.endColumn-r.startColumn+1,area=rows*cols;
            find('[data-selection]').textContent=tr('selection_size',{rows,columns:cols});
            // Above 50k cells the status bar only repeats the selection size; summing a huge
            // range on every 40 ms refresh would stall the editor during drag selection.
            let stats=tr('selection_size',{rows,columns:cols});
            if(area<=50000){const values=range.getRawValues().flat(),numbers=values.filter(v=>typeof v==='number'&&Number.isFinite(v)),nf=new Intl.NumberFormat(locale,{maximumFractionDigits:6});stats=(numbers.length?tr('status_sum')+' '+nf.format(numbers.reduce((a,b)=>a+b,0))+'   '+tr('status_avg')+' '+nf.format(numbers.reduce((a,b)=>a+b,0)/numbers.length)+'   ':'')+tr('status_count')+' '+nf.format(values.filter(v=>v!==null&&v!==undefined&&v!=='').length);}
            find('[data-stats]').textContent=stats;
            find('[data-zoom]').textContent=Math.round(active.getZoom()*100)+'%';
            const tabs=book.getSheets().map(s=>({id:s.getSheetId(),name:s.getSheetName()})),signature=JSON.stringify([tabs,active.getSheetId()]);
            if(find('[data-tabs]').dataset.signature!==signature){find('[data-tabs]').dataset.signature=signature;find('[data-tabs]').innerHTML=tabs.map(s=>'<button type="button" role="tab" data-sheet="'+esc(s.id)+'" aria-selected="'+(s.id===active.getSheetId())+'">'+esc(s.name)+'</button>').join('');}
            panels?.refresh();chartView?.refresh();imageView?.refresh();
        }
        function cancelGridFocus(expected){
            if(!pendingGridFocus||(expected&&pendingGridFocus!==expected))return;
            const pending=pendingGridFocus;pendingGridFocus=null;
            pending.observer.disconnect();pending.address.removeEventListener('blur',pending.cancel);
            pending.life.signal.removeEventListener('abort',pending.cancel);
        }
        function focusGridWhenMounted(address,targetSheet,row,column){
            cancelGridFocus();
            const life=documentLife,expectedBook=book,sheetId=targetSheet.getSheetId();
            const focus=()=>{
                if(disposed||life!==documentLife||life.signal.aborted||book!==expectedBook||sheet()!==targetSheet||document.activeElement!==address)return 'cancel';
                const grids=[...mount.querySelectorAll('[id^="univer-sheet-main-canvas"]')];
                const hasUnitIds=grids.some(item=>Object.hasOwn(item.dataset,'uUnitId'));
                const grid=hasUnitIds?grids.find(item=>item.dataset.uUnitId===sheetId&&item.getClientRects().length>0):grids.find(item=>item.getClientRects().length>0);
                if(!grid)return 'wait';
                targetSheet.scrollToCell(row,column);
                if(grid.tabIndex<0)grid.tabIndex=0;
                grid.focus({preventScroll:true});
                return document.activeElement===grid?'done':'cancel';
            };
            if(focus()!=='wait')return;
            const pending={address,life,observer:null,cancel:null};
            pending.cancel=()=>cancelGridFocus(pending);
            pending.observer=new MutationObserver(()=>{if(focus()!=='wait')pending.cancel();});
            pendingGridFocus=pending;
            address.addEventListener('blur',pending.cancel);
            life.signal.addEventListener('abort',pending.cancel,{once:true});
            pending.observer.observe(mount,{childList:true,subtree:true,attributes:true,attributeFilter:['id','data-u-unit-id']});
            if(focus()!=='wait')pending.cancel();
        }
        function commitFormula(){
            if(!formulaChanged||!book||ctx.readonly)return;
            const target=formulaTarget||{sheet:sheet().getSheetId(),range:selection()},active=book.getSheetBySheetId(target.sheet);
            if(!active)return;
            formulaCommitPending=true;
            try{active.getRange(target.range.startRow,target.range.startColumn).setValue(window.SheetsData.parseInput(find('[data-formula]').value,locale));}
            finally{formulaCommitPending=false;}
            formulaChanged=false;formulaTarget=null;find('[data-formula-actions]').hidden=true;find('[data-formula-hints]').hidden=true;
        }
        function cancelFormula(){formulaChanged=false;formulaTarget=null;find('[data-formula-actions]').hidden=true;find('[data-formula-hints]').hidden=true;find('[data-formula]').blur();refresh();}
        function noteField(){return find('[data-field="note"]');}
        function noteTarget(){const field=noteField();if(!field||!book)return null;try{return book.getSheetBySheetId(field.dataset.noteSheet)?.getRange(field.dataset.noteCell)||null;}catch(_){return null;}}
        function notePending(){const field=noteField(),target=noteTarget();if(!field||!target)return false;try{return field.value!==(target.getNote()?.note||'');}catch(_){return false;}}
        function commitNote(){if(ctx.readonly)return;const field=noteField(),target=noteTarget();if(!field||!target)return;try{if(field.value!==(target.getNote()?.note||''))target.createOrUpdateNote({note:field.value,width:220,height:140,show:false});}catch(_){}}
        async function save(){if(book)await book.endEditingAsync(true);commitFormula();commitNote();if(queue)await queue.save();}
        async function saveAs(){
            if(!book||ctx.readonly)return;
            await book.endEditingAsync(true);commitFormula();queue.suspend();
            try{
                if(queue.pending)await queue.pending.catch(()=>{});
                const picked=await ctx.saveFileDialog({title:tr('save_as'),initialPath:path.includes('/')?path.slice(0,path.lastIndexOf('/')):'',defaultName:basename(path),filters:[{label:'Excel',extensions:/\.xlsm$/i.test(path)?['.xlsm']:['.xlsx']}]});if(!picked)return;
                const target=typeof picked==='string'?picked:picked.path;if(!target)return;
                // Overwriting an existing copy needs its version, otherwise the server treats the
                // save as a create and answers 412 even after the dialog confirmed the overwrite.
                let expected=target===path?etag:null;
                if(target!==path){
                    const probe=await fetch(endpoint(target),{method:'HEAD',credentials:'same-origin',cache:'no-store',signal:documentLife.signal});
                    if(probe.ok){
                        expected=probe.headers.get('ETag');
                        if(!expected){const error=new Error(tr('conflict'));error.status=412;throw error;}
                    }else if(probe.status!==404)await responseOK(probe);
                }
                const value=snapshot(),revision=queue.revision,saved=await write(value,target,expected);
                if(queue.revision!==revision){notice(tr('copy_saved_new_changes'),false,false);return;}
                path=target;etag=saved.etag;sourceData=saved.sourceData||sourceData;recoveryConflict=false;operations=[];queue.dispose();makeQueue();find('[data-name]').textContent=basename(path);find('[data-location]').textContent=path;ctx.updateWindowContext?.(windowId,{path});notice('');
            }finally{queue.resume();}
        }
        async function guard(){
            if(!queue||ctx.readonly)return true;await book.endEditingAsync(true);commitFormula();commitNote();if(!queue.dirty&&!queue.pending)return true;
            try{await save();return !queue.dirty;}catch(error){fail(error);return !!await ctx.confirmDialog(tr('discard_changes'));}
        }
        async function prepareOutput(){
            await book.endEditingAsync(true);commitFormula();commitNote();const revision=queue.revision;
            await new Promise((resolve,reject)=>{let done=false;const finish=error=>{if(done)return;done=true;clearTimeout(timer);event.dispose();error?reject(error):resolve();};const event=api.getFormula().calculationEnd(()=>finish());const timer=setTimeout(()=>finish(new Error(tr('calculation_timeout'))),10000);api.getFormula().executeCalculation();});
            if(queue.revision!==revision)throw Error(tr('snapshot_changed'));
            return snapshot();
        }
        async function download(format,asFile=false,signal=documentLife.signal){
            if(!book)return;await book.endEditingAsync(true);commitFormula();
            if(format==='csv'&&!await ctx.confirmDialog(tr('csv_loss_warning')))return false;
            const value=await prepareOutput(),response=await responseOK(await fetch('/api/desktop/office/export?kind=workbook&format='+format+'&sheet='+encodeURIComponent(sheet().getSheetName()),{method:'POST',headers:{'Content-Type':'application/json'},signal,body:JSON.stringify({...value,...(sourceData?{source_data:sourceData}:etag?{source_path:path,source_etag:etag}:{})})}));
            const blob=await response.blob(),name=basename(path).replace(/\.[^.]+$/,'.'+format);
            if(asFile)return [new File([blob],name,{type:blob.type})];
            const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        }
        async function act(action){
            try{
                // One popover at a time: an action that did not open a menu closes the open ones.
                if(action!=='document')find('[data-document-menu]').hidden=true;
                if(action!=='more')find('[data-more-menu]').hidden=true;
                if(action==='dismiss'){notice('');return;}
                if(action==='document'){find('[data-document-menu]').hidden=!find('[data-document-menu]').hidden;return;}
                if(action==='more'){const menu=find('[data-more-menu]');menu.hidden=!menu.hidden;positionMoreMenu();return;}
                if(action==='retry'){if(loadingFailed)await load(path);else await save();return;}
                if(action==='save'){if(queue&&!etag&&!queue.dirty)queue.changed();await save();return;}if(action==='saveAs'){await saveAs();return;}
                if(action==='new'){if(await guard())await load(newPath(),'blank');return;}
                if(action==='open'){if(!await guard())return;const result=await ctx.openFileDialog({title:tr('open'),filters:[{label:'Excel / CSV',extensions:['.xlsx','.xlsm','.csv']}]});if(result&&!result.canceled)await load(typeof result==='string'?result:result.path);return;}
                if(!book||loading)return;
                if(action==='qr'){await insertQR();return;}
                if(action==='chartSelected'){rightPanel='chart';panels.showRight('chart');syncViewState();return;}
                // Borders and fill open the format panel even when it is already visible; the
                // toolbar buttons are not view toggles.
                if(action==='borders'||action==='fill'){pinSelection();rightPanel='format';panels.showRight('format');syncViewState();return;}
                if(action==='pasteSpecial'){rightPanel='data';panels.showRight('data');syncViewState();return;}
                if(['navigation','search','format','data','chart','assist','function','sheetMenu'].includes(action)){
                    pinSelection();const left=['navigation','search'].includes(action),key=({function:'function',sheetMenu:'sheets'})[action]||action;
                    if(left){leftPanel=leftPanel===key?'':key;panels.showLeft(leftPanel);}else{rightPanel=rightPanel===key?'':key;panels.showRight(rightPanel);}syncViewState();return;
                }
                if(action==='closeLeft'){leftPanel='';panels.showLeft('');syncViewState();return;}if(action==='closeRight'){rightPanel='';panels.showRight('');syncViewState();return;}
                if(action==='commitFormula'){commitFormula();refresh();return;}if(action==='cancelFormula'){cancelFormula();return;}
                if(action==='expandFormula'){find('[data-formula]').rows=find('[data-formula]').rows===1?4:1;return;}
                if(action==='xlsx'||action==='csv'){await download(action==='xlsx'&&/\.xlsm$/i.test(path)?'xlsm':action);return;}
                if(action==='print'){panels.showRight('print');rightPanel='print';syncViewState();return;}
                if(action.startsWith('zoom')){const zoom=action==='zoomReset'?1:Math.max(.25,Math.min(3,sheet().getZoom()+(action==='zoomIn'?.1:-.1)));sheet().zoom(zoom);refresh();return;}
                if(action==='copy')return await panels.action('copy');
                return await run(()=>{
                    const r=selected(),style=r.getCellStyleData();
                    if(action==='undo')return api.undo();if(action==='redo')return api.redo();
                    if(action==='bold')return state.format('bl',style?.bl===1?0:1);if(action==='italic')return state.format('it',style?.it===1?0:1);if(action==='underline')return state.format('ul',{s:style?.ul?.s===1?0:1});
                    if(['left','center','right'].includes(action))return state.format('ht',{left:1,center:2,right:3}[action]);
                    if(action==='merge')return r.merge({isForceMerge:true});
                    if(action==='addSheet'){const added=book.insertSheet();book.setActiveSheet(added);return;}
                    return panels.action(action);
                });
            }catch(error){fail(error);}
        }
        async function gogOffice(mode) {
            if(disposed||loading)return;
            try {
                if(mode==='import'&&!await guard())return;
                if(mode==='export'){await save();if(queue?.dirty)throw Error(tr('unsaved'));}
                const result=await window.AuraGogDesktop.office(ctx,'sheets',mode,path,lifecycle.signal);
                if(result?.file?.path&&!disposed)await load(result.file.path);
            }catch(error){fail(error);}
        }
        async function insertQR(){
            if(ctx.readonly||!book||loading||!imageView)return;
            await book.endEditingAsync(true);commitFormula();
            const signal=documentLife.signal,revision=state.revision,selectedSheet=sheet().getSheetId(),range=JSON.stringify(selection());
            const current=()=>!signal.aborted&&!disposed&&documentLife.signal===signal&&state.revision===revision&&sheet()?.getSheetId()===selectedSheet&&JSON.stringify(selection())===range&&!ctx.readonly;
            await window.AuraDesktopModules.loadAppAssets('qr');if(!current())return;
            window.AuraQRDialog.open({host:root,windowId,t:ctx.t,signal,isCurrent:current,insertion:{unit:'mm',width:50},onInsert:async value=>{
                if(!current())throw Error(ctx.t('desktop.qr_stale'));
                await imageView.add(value.file,{width:value.physicalWidthMM*96/25.4,height:value.physicalHeightMM*96/25.4});
            }});
        }
        function renderMenus(){
            const item=(label,action,icon,shortcut)=>({id:action,label:tr(label),icon:icons[icon||action]||icon||action,shortcut,action:()=>act(action)});
            ctx.setWindowMenus?.(windowId,[
                {id:'file',labelKey:'desktop.menu_file',items:[item('new','new','new','Ctrl+N'),item('open','open','open','Ctrl+O'),item('save','save','save','Ctrl+S'),item('save_as','saveAs','saveAs'),{id:'gog-import',label:ctx.t('desktop.gog.import'),disabled:ctx.readonly,action:()=>gogOffice('import')},{id:'gog-export',label:ctx.t('desktop.gog.export'),disabled:ctx.readonly||!book,action:()=>gogOffice('export')},{type:'separator'},item('download_xlsx','xlsx','file'),item('export_csv','csv','file-text'),item('print','print','print','Ctrl+P')]},
                {id:'edit',labelKey:'desktop.menu_edit',items:[item('undo','undo','undo','Ctrl+Z'),item('redo','redo','redo','Ctrl+Y'),{type:'separator'},item('find','search','search','Ctrl+F'),item('copy','copy','copy'),item('cut','cut','scissors'),item('paste','paste','clipboard'),item('paste_special','pasteSpecial','clipboard')]},
                {id:'insert',labelKey:'desktop.menu_insert',items:[{id:'qr',label:ctx.t('desktop.qr_insert'),icon:'image',disabled:ctx.readonly||!book,action:()=>act('qr')}]},
                {id:'agent',labelKey:'desktop.menu_agent',items:[item('assist','assist')]},
                {id:'view',label:tr('view'),items:[item('navigation','navigation'),item('format','format'),item('data','data'),item('chart','chart'),item('assist','assist')]}
            ]);
        }
        root.addEventListener('pointerdown',event=>{if(!event.target.closest('.sheets-engine,.sheets-charts'))pinSelection();const btn=event.target.closest('.sheets-toolbar button,.sheets-views button');if(btn)event.preventDefault();},{signal:lifecycle.signal});
        root.addEventListener('click',event=>{const tab=event.target.closest('[data-sheet]');if(tab&&book){commitFormula();pin=null;book.setActiveSheet(tab.dataset.sheet);refresh();return;}const target=event.target.closest('[data-action]');if(target)act(target.dataset.action);
            // A click outside a popover closes it.
            if(!event.target.closest('.sheets-document-menu,.sheets-document-name'))find('[data-document-menu]').hidden=true;
            if(!event.target.closest('.sheets-more-menu,[data-action="more"]'))find('[data-more-menu]').hidden=true;},{signal:lifecycle.signal});
        mount.addEventListener('contextmenu',event=>{
            if(!book||!ctx.showContextMenu)return;
            event.preventDefault();event.stopPropagation();pinSelection();
            const item=(key,icon)=>({label:tr(key),icon,disabled:!!ctx.readonly&&key!=='copy',action:()=>act(key)});
            ctx.showContextMenu(event.clientX,event.clientY,[item('copy','copy'),item('cut','scissors'),item('paste','clipboard'),{label:tr('paste_special'),icon:'clipboard',items:['pasteValues','pasteFormulas','pasteFormat','pasteTranspose'].map(key=>item(key,'clipboard'))},{separator:true},item('insertRow','plus'),item('insertColumn','plus'),item('deleteRow','trash'),item('deleteColumn','trash'),{separator:true},item('format','sliders'),item('data','grid'),item('chart','analytics')]);
        },{signal:lifecycle.signal});
        root.addEventListener('change',event=>{const key=event.target.dataset.format;if(key)run(()=>{const value=event.target.value,r=selected();if(key==='font')return state.format('ff',value);if(key==='size'){const size=Number(value);if(size>=1&&size<=200)return state.format('fs',size);}if(key==='number')return state.format('n',{pattern:value});});},{signal:lifecycle.signal});
        find('[data-address]').addEventListener('keydown',event=>{if(event.key==='Enter'&&book){event.preventDefault();try{const activeSheet=sheet(),r=activeSheet.getRange(event.target.value.trim().toUpperCase()),range=r.getRange();pin=null;r.activate();refresh();focusGridWhenMounted(event.target,activeSheet,range.startRow,range.startColumn);}catch(_){notice(tr('invalid_range'),true);}}},{signal:lifecycle.signal});
        find('[data-formula]').addEventListener('input',()=>{if(!book||ctx.readonly)return;if(!formulaTarget)formulaTarget={sheet:sheet().getSheetId(),range:selection()};formulaChanged=true;find('[data-formula-actions]').hidden=false;panels.formulaHints(find('[data-formula]').value);},{signal:lifecycle.signal});
        find('[data-formula]').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();commitFormula();event.target.blur();refresh();}if(event.key==='Escape'){event.preventDefault();cancelFormula();}},{signal:lifecycle.signal});
        root.addEventListener('keydown',event=>{
            if(event.key==='Escape'){
                const menu=find('[data-document-menu]'),more=find('[data-more-menu]');
                if(!menu.hidden||!more.hidden){menu.hidden=true;more.hidden=true;event.stopPropagation();}
                return;
            }
            if(!(event.ctrlKey||event.metaKey)||event.altKey)return;
            const key=event.key.toLowerCase();
            // A text field keeps its own undo and its own text shortcuts; the sheet owns the rest.
            const typing=event.target instanceof HTMLInputElement||event.target instanceof HTMLTextAreaElement||event.target.isContentEditable;
            if(typing&&(key==='z'||key==='y'))return;
            if(event.shiftKey&&key==='z'){if(typing)return;event.preventDefault();event.stopPropagation();act('redo');return;}
            const action={s:event.shiftKey?'saveAs':'save',o:'open',n:'new',p:'print',f:'search',z:'undo',y:'redo'}[key];
            if(action){event.preventDefault();event.stopPropagation();act(action);return;}
            if(typing)return;
            const format={b:'bold',i:'italic',u:'underline'}[key];
            if(format){event.preventDefault();event.stopPropagation();act(format);}
        },{signal:lifecycle.signal,capture:true});
        if(ctx.readonly){find('[data-formula]').readOnly=true;root.querySelectorAll('.sheets-toolbar button:not([data-action="more"]),.sheets-toolbar input,.sheets-toolbar select,[data-action="addSheet"]').forEach(control=>control.disabled=true);}
        const resize=new ResizeObserver(()=>{root.dataset.narrow=String(root.clientWidth<900);chartView?.position();imageView?.position();positionMoreMenu();});resize.observe(root);
        window.addEventListener('beforeunload',event=>{if(queue?.dirty){event.preventDefault();event.returnValue='';}},{signal:lifecycle.signal});
        function releaseDocument(){
            cancelGridFocus();documentLife.abort();queue?.dispose();queue=null;panels?.dispose();chartView?.dispose();imageView?.dispose();panels=chartView=imageView=null;
            for(const item of disposables.splice(0))item?.dispose();engine?.dispose();engine=api=book=null;
            clearTimeout(refreshTimer);clearTimeout(backupTimer);clearTimeout(backupDeadline);backupTimer=backupDeadline=null;
        }
        function cleanup(){if(disposed)return;disposed=true;generation++;releaseDocument();lifecycle.abort();resize.disconnect();instances.delete(windowId);}
        renderMenus();load(path,ctx.path?null:'blank');
    }
    function dispose(id){instances.get(id)?.dispose();}
    window.SheetsApp={render,dispose,instances};
})();
