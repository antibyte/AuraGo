(function () {
    'use strict';
    function create(app) {
        const {root,find,tr,esc}=app, life=new AbortController();
        // Lengths carry the unit of the user's locale; the papers are the layout module's.
        const L=window.WriterLayout, u=app.units, unitName=tr(u.unit==='in'?'unit_in':'unit_cm');
        let matches=[], matchIndex=-1, searchSignature='', reviewSignature='', outlineSignature='', outlineActive='';
        const collapsed=new Set(), resultsPerPage=25;
        const arrow=(id,label,symbol)=>'<button type="button" data-panel-command="'+id+'" title="'+esc(label)+'" aria-label="'+esc(label)+'">'+symbol+'</button>';
        let aiRequest, suggestion, printFrame;
        const dictate=target=>window.AuraDictation?window.AuraDictation.buttonMarkup({target,scope:'.writer-panel-content',className:'writer-ai-dictate',disabled:app.readonly}):'';
        const textButton=(id,label=id)=>'<button type="button" data-panel-command="'+id+'">'+esc(tr(label))+'</button>';
        const commandButton=(command,label)=>'<button type="button" data-command="'+esc(JSON.stringify(command))+'">'+esc(tr(label))+'</button>';
        const field=(label,input)=>'<label class="writer-field"><span>'+esc(tr(label))+'</span>'+input+'</label>';
        const input=(key,value,type='number',extra='')=>'<input data-field="'+key+'" type="'+type+'" value="'+esc(value)+'" '+extra+'>';
        const select=(key,items,extra='')=>'<select data-field="'+key+'">'+items.map(([value,label])=>'<option value="'+esc(value)+'">'+esc(tr(label))+'</option>').join('')+extra+'</select>';
        const section=(label,body)=>'<section class="writer-panel-section"><h3>'+esc(tr(label))+'</h3>'+body+'</section>';
        const length=(label,key)=>'<label class="writer-field"><span>'+esc(tr(label)+' · '+unitName)+'</span>'+input(key,'','text','inputmode="decimal" maxlength="8"')+'</label>';
        // Opens the dialog that holds everything a section's quick fields leave out.
        const more=action=>'<div class="writer-buttonrow"><button type="button" data-action="'+action+'">'+esc(tr('more'))+'</button></div>';
        // Tables and pictures: the pen draws every border until it is changed; lock keeps a picture's proportions.
        const O=window.WriterObjects;
        let pen=O.pen(), lock=true;
        const percent=(label,key)=>'<label class="writer-field"><span>'+esc(tr(label)+' · %')+'</span>'+input(key,0,'number','min="0" max="99" step="1"')+'</label>';
        const options=(key,items)=>'<select data-field="'+key+'">'+items.map(([value,text])=>'<option value="'+esc(value)+'">'+esc(text)+'</option>').join('')+'</select>';
        function show(which,name) {
            const node=find('[data-'+which+']');
            if(which==='left' && node.querySelector('[data-matches]'))clearSearch();
            node.hidden=!name;
            if(!name){node.replaceChildren();return;}
            const title=tr(name==='search'?'find':name);
            node.setAttribute('aria-label',title);
            node.innerHTML='<div class="writer-panel-heading"><h2>'+esc(title)+'</h2><button type="button" data-action="'+name+'" aria-label="'+esc(tr('close'))+'"><span aria-hidden="true">×</span></button></div><div class="writer-panel-content">'+content(name)+'</div>';
            if(name==='review')reviewSignature='';
            if(name==='outline')outlineSignature='';
            if(name==='search'){
                const editor=app.editor;
                const text=editor && !editor.snapshot().selectionCollapsed && editor.query({type:'selectedText'});
                const query=node.querySelector('[data-field="query"]');
                if(text && text.trim() && text.length<=256 && !/[\n\r]/.test(text))query.value=text;
                if(editor)search(false,true);
                focusSearch(false);
            }
            if(name==='assist')renderSuggestion();
        }
        function content(name) {
            switch(name) {
                case 'outline': return input('outlineFilter','','search','aria-label="'+esc(tr('outline_filter'))+'" placeholder="'+esc(tr('outline_filter'))+'"')+
                    '<button type="button" data-outline-toggle hidden></button><nav data-outline aria-label="'+esc(tr('outline'))+'"></nav>';
                case 'search': return input('query','','search','aria-label="'+esc(tr('find'))+'" placeholder="'+esc(tr('search_placeholder'))+'"')+
                    '<div class="writer-checks"><label><input type="checkbox" data-field="matchCase">'+esc(tr('match_case'))+'</label><label><input type="checkbox" data-field="wholeWord">'+esc(tr('whole_word'))+'</label></div>'+
                    (app.readonly?'':'<details data-replace><summary>'+esc(tr('replace'))+'</summary>'+
                        input('replacement','','text','maxlength="2048" aria-label="'+esc(tr('replace'))+'" placeholder="'+esc(tr('replace_placeholder'))+'"')+
                        '<div class="writer-buttonrow">'+textButton('replace_one','replace')+textButton('replace_all')+'</div><span role="status" data-replaced></span></details>')+
                    '<div class="writer-result-bar"><span data-matches role="status"></span>'+arrow('previous',tr('previous'),'↑')+arrow('next',tr('next'),'↓')+'</div>'+
                    '<nav data-results aria-label="'+esc(tr('search_results'))+'"></nav><div class="writer-result-pages" hidden>'+
                    arrow('prev_results',tr('previous'),'‹')+'<span data-result-range></span>'+arrow('next_results',tr('next'),'›')+'</div>';
                case 'format': return section('text',field('color',input('text.color','#172033','color'))+field('highlight',input('text.highlight','#ffff00','color'))+
                    '<div class="writer-buttonrow">'+commandButton({type:'setAlignment',align:'justify'},'justify')+commandButton({type:'clearFormatting'},'clear_format')+'</div>')+
                    section('paragraph',field('line_spacing',input('lineSpacing',1.15,'number','min=".5" max="10" step=".05"'))+
                    field('before_spacing',input('beforePt',0,'number','min="0" max="200"'))+field('after_spacing',input('afterPt',8,'number','min="0" max="200"'))+
                    length('left_indent','leftIndent')+length('first_indent','firstIndent')+more('paragraphFormat'))+
                    section('page_setup',field('paper','<select data-field="paper">'+L.papers.map(paper=>'<option value="'+paper.id+'">'+esc(paper.name)+'</option>').join('')+'<option value="custom" disabled>'+esc(tr('paper_custom'))+'</option></select>')+
                    field('orientation',select('orientation',[['portrait','portrait'],['landscape','landscape']]))+
                    ['Top','Bottom','Left','Right'].map(x=>length('margin_'+x.toLowerCase(),'margin'+x)).join('')+more('pageSetup'))+
                    section('table','<p class="writer-hint">'+esc(tr('table_resize_hint'))+'</p>'+
                    field('cell_fill',input('cellFill','#ffffff','color'))+
                    '<p class="writer-hint">'+esc(tr('border_hint'))+'</p>'+
                    field('border_line',options('borderStyle',O.styles.map(style=>[style,tr('border_'+style)])))+
                    field('border_width',options('borderWidth',O.widths.map(size=>[size,O.widthLabel(size,app.commands.format)])))+
                    field('border_color',input('borderColor','#'+pen.color.toLowerCase(),'color'))+
                    '<div class="writer-buttonrow">'+O.edges.map(edge=>'<button type="button" data-border="'+edge+'">'+esc(tr(O.edgeLabel(edge)))+'</button>').join('')+'</div>'+
                    '<div class="writer-buttonrow">'+commandButton({type:'insertRow',where:'below'},'row_add')+commandButton({type:'deleteRow'},'row_delete')+
                    commandButton({type:'insertColumn',where:'right'},'column_add')+commandButton({type:'deleteColumn'},'column_delete')+
                    commandButton({type:'mergeCells'},'merge_cells')+commandButton({type:'splitCell',rows:1,cols:2},'split_cell')+'</div>')+
                    section('image',length('image_width','imageWidth')+length('image_height','imageHeight')+
                    '<div class="writer-checks"><label><input type="checkbox" data-field="imageLock"'+(lock?' checked':'')+'>'+esc(tr('image_lock'))+'</label></div>'+
                    field('alt_text',input('imageAlt','','text'))+
                    field('image_wrap',select('imageWrap',[['inline','inline'],['squareLeft','wrap_left'],['squareRight','wrap_right'],['topAndBottom','wrap_top']]))+
                    '<div class="writer-buttonrow"><button type="button" data-action="imageReplace">'+esc(tr('image_replace'))+'</button></div>')+
                    section('crop',percent('margin_left','cropLeft')+percent('margin_top','cropTop')+percent('margin_right','cropRight')+percent('margin_bottom','cropBottom')+
                    '<div class="writer-buttonrow">'+commandButton({type:'setImageProperties',crop:{left:0,top:0,right:0,bottom:0}},'crop_reset')+'</div>');
                case 'insert':return section('content','<div class="writer-buttonrow">'+textButton('table_insert','table')+'<button data-action="image">'+esc(tr('image'))+'</button>'+
                    commandButton({type:'insertBreak',kind:'page'},'page_break')+commandButton({type:'insertNote',noteKind:'footnote'},'footnote')+
                    commandButton({type:'insertToc'},'toc')+textButton('hyperlink')+'</div>')+
                    section('headers','<div class="writer-buttonrow">'+commandButton({type:'editHeaderFooter',position:'header'},'header')+
                    commandButton({type:'editHeaderFooter',position:'footer'},'footer')+commandButton({type:'insertPageField',field:'PAGE_X_OF_Y'},'page_numbers')+
                    commandButton({type:'exitHeaderFooter'},'back_document')+'</div>')+
                    section('templates','<div class="writer-template-grid">'+['blank'].concat(window.WriterTemplates.ids).map(x=>'<button data-action="'+x+'"><span class="writer-template-paper" aria-hidden="true"><i></i><i></i><i></i></span>'+esc(x==='blank'?tr('blank'):window.WriterTemplates.label(x,tr))+'</button>').join('')+'</div>'+more('newFromTemplate'));
                case 'review':return '<div class="writer-review-mode">'+field('tracking',select('tracking',[['editing','editing'],['suggesting','tracking']]))+
                    field('author',input('author',app.author,'text','maxlength="100"'))+'</div>'+
                    '<p class="writer-hint">'+esc(tr('tracking_hint'))+'</p><div class="writer-buttonrow">'+textButton('comment_add','comment')+textButton('accept_all')+textButton('reject_all')+'</div><div data-review></div>';
                case 'assist':return '<p class="writer-hint">'+esc(tr('assist_hint'))+'</p>'+textButton('paragraph_select','select_paragraph')+
                    field('ai_action',select('aiAction',['rewrite','shorten','expand','correct','translate','custom'].map(x=>[x,x])))+
                    field('language',input('aiLanguage','','text','placeholder="Deutsch"'))+
                    field('instruction','<textarea data-field="aiInstruction" rows="3" maxlength="2048"></textarea>')+
                    '<div class="writer-buttonrow">'+textButton('ai_generate','generate')+textButton('ai_cancel','cancel')+dictate('[data-field="aiInstruction"]')+'</div><div data-suggestion aria-live="polite"></div>';
            }
            return '';
        }
        function value(key){return find('[data-field="'+key+'"]')?.value;}
        function checked(key){return !!find('[data-field="'+key+'"]')?.checked;}
        // The heading that owns the caret is the section the reader is in.
        function activeOutline(editor,outline) {
            const id=editor.surface.state().selection?.head.paragraphId;
            if(!id || !outline.length)return '';
            const ids=editor.surface.session.paragraphIds(), headings=new Set(outline.map(entry=>entry.blockId));
            for(let i=ids.indexOf(id);i>=0;i--)if(headings.has(ids[i]))return ids[i];
            return '';
        }
        function updateOutline(editor) {
            const outline=editor.getOutline(), nav=find('[data-outline]'), toggle=find('[data-outline-toggle]');
            const filter=value('outlineFilter').trim().toLocaleLowerCase();
            const signature=JSON.stringify([outline,filter]);
            if(signature!==outlineSignature){
                outlineSignature=signature;
                // Use the nearest shallower heading as the parent, including documents that skip levels.
                const stack=[], rows=outline.map(entry=>{
                    while(stack.length && stack.at(-1).level>=entry.level)stack.pop();
                    const parent=stack.at(-1);
                    const row={...entry,parent,depth:stack.length,match:entry.text.toLocaleLowerCase().includes(filter)};
                    if(parent)parent.branch=true;
                    if(filter && row.match)for(const ancestor of stack)ancestor.context=true;
                    stack.push(row);
                    return row;
                });
                const branches=new Set(rows.filter(row=>row.branch).map(row=>row.blockId));
                for(const id of collapsed)if(!branches.has(id))collapsed.delete(id);
                toggle.hidden=!!filter || !branches.size;
                toggle.textContent=collapsed.size?tr('outline_expand_all'):tr('outline_collapse_all');
                const html=[];
                for(const row of rows){
                    const {blockId,text,parent,depth,branch}=row;
                    row.hidden=filter?!row.match&&!row.context:parent && (parent.hidden || collapsed.has(parent.blockId));
                    if(row.hidden)continue;
                    const fold=branch && !filter?'<button type="button" data-fold="'+esc(blockId)+'" aria-expanded="'+!collapsed.has(blockId)+'" aria-label="'+esc(text)+'"></button>':'';
                    html.push('<div class="writer-outline-row" style="--writer-depth:'+Math.min(6,depth)+'">'+fold+
                        '<button type="button" data-block="'+esc(blockId)+'" title="'+esc(text)+'"'+(filter && !row.match?' class="is-parent"':'')+'>'+esc(text)+'</button></div>');
                }
                nav.innerHTML=html.join('') || '<p class="writer-hint" role="status">'+esc(outline.length?tr('no_results'):tr('outline_empty'))+'</p>';
                outlineActive='';
            }
            const active=activeOutline(editor,outline);
            if(active===outlineActive)return;
            outlineActive=active;
            for(const el of nav.querySelectorAll('[data-block]')){
                const current=el.dataset.block===active;
                el.classList.toggle('is-active',current);
                if(current)el.setAttribute('aria-current','true');else el.removeAttribute('aria-current');
            }
        }
        function foldOutline(id) {
            const focused=document.activeElement, key=focused.dataset.block || focused.dataset.fold;
            if(id){
                if(collapsed.has(id))collapsed.delete(id);else collapsed.add(id);
            }else if(collapsed.size)collapsed.clear();
            else for(const button of root.querySelectorAll('[data-fold]'))collapsed.add(button.dataset.fold);
            outlineSignature='';
            updateOutline(app.editor);
            if(key)find('['+(focused.hasAttribute('data-fold')?'data-fold':'data-block')+'="'+CSS.escape(key)+'"]')?.focus({preventScroll:true});
        }
        function goToHeading(id) {
            const editor=app.editor;
            if(!editor)return;
            const pos={paragraphId:id,offset:0};
            if(!app.readonly)app.run({type:'setSelection',range:{anchor:pos,head:pos}});
            if(root.clientWidth<=900)app.act('outline');
            editor.scrollToBlock(id);
            if(!app.readonly)editor.focus();
        }
        function update(left,right) {
            const editor=app.editor;if(!editor)return;
            for(const button of root.querySelectorAll('[data-command]')) {
                const command=JSON.parse(button.dataset.command);
                const allowed=app.can(command);
                button.disabled=!allowed.ok;
                button.title=allowed.ok?'':tr('command_unavailable')+(allowed.reason?' · '+allowed.reason:'');
            }
            for(const [selector,type] of [['[data-panel-command="table_insert"]','insertTable'],['[data-panel-command="hyperlink"]','insertHyperlink'],['.writer-right [data-action="image"]','insertImage']]) {
                const reason=app.blocked(type);
                for(const el of root.querySelectorAll(selector)){el.disabled=app.readonly || !!reason;el.title=reason;}
            }
            if(left==='outline')updateOutline(editor);
            if(left==='search')search(false);
            const snapshot=editor.snapshot(),fmt=snapshot.formatting || {};
            if(right==='format') {
                const setup=snapshot.pageSetup, image=snapshot.image;
                const indent=fmt.indent;
                const fields={lineSpacing:fmt.lineSpacing?.value || 1.15,beforePt:fmt.spaceBeforePt || 0,afterPt:fmt.spaceAfterPt || 0,
                    orientation:setup.orientation,paper:L.paperOf(setup.pageWidthTwips,setup.pageHeightTwips),
                    leftIndent:indent && !indent.mixed?.left ? u.show(indent.left) : '',
                    firstIndent:indent && !indent.mixed?.firstLine ? u.show(indent.firstLine) : ''};
                const color=app.colorHex(fmt.color), highlight=app.highlightHex(fmt.highlight);
                if(color)fields['text.color']=color;
                if(highlight)fields['text.highlight']=highlight;
                fields.borderStyle=pen.style;fields.borderWidth=pen.size;fields.borderColor='#'+pen.color.toLowerCase();
                if(image) {
                    const selected=editor.getSelectedImage();
                    if(selected) {
                        if(Number.isFinite(selected.widthEmu) && selected.widthEmu>0)fields.imageWidth=u.show(selected.widthEmu/635);
                        if(Number.isFinite(selected.heightEmu) && selected.heightEmu>0)fields.imageHeight=u.show(selected.heightEmu/635);
                        for(const side of ['Left','Top','Right','Bottom'])fields['crop'+side]=Math.round((selected.crop?.[side.toLowerCase()] || 0)*10)/10;
                        fields.imageAlt=selected.description || '';
                        if(['inline','squareLeft','squareRight','topAndBottom'].includes(selected.wrap))fields.imageWrap=selected.wrap;
                    }
                }
                for(const direction of ['Top','Bottom','Left','Right'])fields['margin'+direction]=u.show(setup.marginsTwips[direction.toLowerCase()]);
                for(const [key,v] of Object.entries(fields)) {
                    const el=find('[data-field="'+key+'"]');if(el && el!==document.activeElement)el.value=v;
                }
                // The engine command each field sends decides whether tracking refuses it.
                const fieldCommands={paper:'setPageSetup',orientation:'setPageSetup',marginTop:'setPageSetup',marginBottom:'setPageSetup',marginLeft:'setPageSetup',marginRight:'setPageSetup',
                    cellFill:'setCellFill',borderStyle:'setTableBorders',borderWidth:'setTableBorders',borderColor:'setTableBorders',
                    imageWidth:'setImageProperties',imageHeight:'setImageProperties',imageAlt:'setImageProperties',imageWrap:'setImageWrapType',
                    cropLeft:'setImageProperties',cropTop:'setImageProperties',cropRight:'setImageProperties',cropBottom:'setImageProperties'};
                for(const el of root.querySelectorAll('.writer-right input,.writer-right select')){
                    const key=el.dataset.field,type=fieldCommands[key];
                    el.disabled=app.readonly || !!(type && app.blocked(type)) || (key==='cellFill' && !editor.getSelectedTable()) || (/^(image|crop)/.test(key || '') && !image) || (key==='imageWrap' && !image?.canChangeWrap);
                    el.title=el.disabled?tr('command_unavailable'):'';
                }
                for(const el of root.querySelectorAll('.writer-right [data-border]'))el.disabled=app.readonly || !!app.blocked('setTableBorders') || !snapshot.table;
                for(const el of root.querySelectorAll('.writer-right [data-action="imageReplace"]'))el.disabled=!app.commands.state('imageReplace').enabled;
            }
            if(right==='format')for(const id of ['pageSetup','paragraphFormat']) {
                const el=root.querySelector('.writer-right [data-action="'+id+'"]'),state=app.commands.state(id);
                if(el){el.disabled=!state.enabled;el.title=state.reason || '';}
            }
            if(right==='review') {
                const mode=find('[data-field="tracking"]');if(mode)mode.value=snapshot.editingMode;
                const items=editor.getReviewItems({placement:false}),signature=JSON.stringify(items.map(x=>[x.key,x.text,x.resolved,x.isActive,x.replyIds]));
                if(signature!==reviewSignature){reviewSignature=signature;renderReview(items);}
            }
            if(right==='assist' && suggestion && suggestion.revision!==app.revision)renderSuggestion();
            for(const el of root.querySelectorAll('[data-panel-command="comment_add"],[data-panel-command="accept_all"],[data-panel-command="reject_all"],[data-field="tracking"],[data-panel-command="ai_generate"],.writer-ai-dictate'))el.disabled=app.readonly;
        }
        function focusSearch(replace) {
            const query=find('[data-field="query"]'), details=find('[data-replace]');
            if(!query)return;
            if(replace && details)details.open=true;
            const target=replace && details && query.value?find('[data-field="replacement"]'):query;
            target.focus();target.select();
        }
        function clearSearch() {
            if(matches.length)app.editor?.clearHighlights('writer-find');
            searchSignature='';matches=[];matchIndex=-1;
        }
        function searchOptions() {
            return {matchCase:checked('matchCase'),wholeWord:checked('wholeWord')};
        }
        let truncated=false;
        function search(navigate,fromSelection=false) {
            const editor=app.editor, query=value('query');
            if(!editor?.surface || query===undefined)return;
            const options=searchOptions(),signature=JSON.stringify([query,options,editor.surface.session.packageRevision(),editor.snapshot().editingMode]);
            if(signature===searchSignature)return;
            searchSignature=signature;
            matches=query?editor.findMatches(query,options):[];
            truncated=!!query && editor.surface.session.findText(query,{...options,stories:app.readonly?'body':'all'}).truncated;
            matchIndex=matches.length?(navigate?0:Math.min(Math.max(0,matchIndex),matches.length-1)):-1;
            if(fromSelection && matches.length){
                const range=editor.surface.state().selection;
                if(range){
                    const start=Math.min(range.anchor.offset,range.head.offset);
                    const index=matches.findIndex(m=>m.blockId===range.head.paragraphId && m.start===start);
                    if(index>=0)matchIndex=index;
                }
            }
            const replaced=find('[data-replaced]');
            if(replaced)replaced.textContent='';
            for(const button of root.querySelectorAll('.writer-left [data-panel-command]'))button.disabled=!matches.length;
            showMatch(navigate,true);
        }
        function showMatch(navigate,rebuild=false) {
            const editor=app.editor, current=matches[matchIndex], list=find('[data-results]');
            const first=Math.max(0,Math.floor(matchIndex/resultsPerPage)*resultsPerPage);
            const last=Math.min(matches.length,first+resultsPerPage);
            const status=find('[data-matches]');
            status.textContent=current?tr('match_count',{current:matchIndex+1,total:matches.length+(truncated?'+':'')}):value('query')?tr('no_results'):'';
            if(!app.readonly && current){
                const hint=find('[data-replaced]');
                for(const all of [false,true]){
                    const button=find(all?'[data-panel-command="replace_all"]':'[data-panel-command="replace_one"]');
                    const allowed=app.can(replacementCommand(all));
                    button.disabled=!allowed.ok;
                    button.title=allowed.ok?'':allowed.reason || tr('command_unavailable');
                    if(all && !allowed.ok)hint.textContent=button.title;
                }
            }
            const pages=find('.writer-result-pages');
            pages.hidden=matches.length<=resultsPerPage;
            if(!pages.hidden){
                find('[data-result-range]').textContent=app.commands.format(first+1)+'–'+app.commands.format(last);
                find('[data-panel-command="prev_results"]').disabled=!first;
                find('[data-panel-command="next_results"]').disabled=last===matches.length;
            }
            if(rebuild || list.dataset.first!==String(first)){
                list.dataset.first=first;
                list.innerHTML=matches.slice(first,last).map((match,i)=>
                    '<button type="button" data-result="'+(first+i)+'"><span>'+app.commands.format(first+i+1)+'</span><span>'+
                    esc(match.contextBefore || '')+'<mark>'+esc(match.text)+'</mark>'+esc(match.contextAfter || '')+'</span></button>').join('');
                list.scrollTop=0;
            }
            list.querySelector('[aria-current]')?.removeAttribute('aria-current');
            if(!current){editor.clearHighlights('writer-find');return;}
            const row=list.children[matchIndex-first];
            row.setAttribute('aria-current','true');
            // Scroll the list only. The DOCX surface owns its own viewport.
            const box=list.getBoundingClientRect(), item=row.getBoundingClientRect();
            if(item.top<box.top)list.scrollTop+=item.top-box.top;
            else if(item.bottom>box.bottom)list.scrollTop+=item.bottom-box.bottom;
            editor.setHighlights('writer-find',matches,{activeIndex:matchIndex});
            if(navigate){
                const focused=document.activeElement;
                const result=editor.selectMatch(current);
                if(!result.ok)app.notice(tr('command_unavailable'),true);
                if(focused?.closest('.writer-left') && focused!==document.activeElement)focused.focus({preventScroll:true});
            }
        }
        function stepMatch(id) {
            search(false);
            if(!matches.length)return;
            const first=Math.floor(matchIndex/resultsPerPage)*resultsPerPage;
            if(id==='prev_results')matchIndex=Math.max(0,first-resultsPerPage);
            else if(id==='next_results')matchIndex=Math.min(matches.length-1,first+resultsPerPage);
            else matchIndex=(matchIndex+(id==='next'?1:-1)+matches.length)%matches.length;
            showMatch(true);
        }
        function replacementCommand(all) {
            return {type:all?'replaceAllMatches':'replaceMatch',index:matchIndex,query:value('query'),text:value('replacement') || '',...searchOptions()};
        }
        function replaceMatches(all) {
            if(app.readonly)return;
            search(false);
            const count=matches.length, index=matchIndex;
            if(!count)return;
            if(!app.run(replacementCommand(all)))return;
            search(false);
            if(all)find('[data-replaced]').textContent=tr('replaced_count',{count:app.commands.format(count)});
            else if(matches.length){
                // Skip occurrences introduced by the replacement itself, then wrap to the start.
                matchIndex=(index+Math.max(0,matches.length-count+1))%matches.length;
                showMatch(true);
            }
        }
        function renderReview(items) {
            const node=find('[data-review]');if(!node)return;
            if(!items.length){node.innerHTML='<div class="writer-empty">'+esc(tr('review_empty'))+'</div>';return;}
            const card=(item,reply=false)=>'<article class="writer-review-card '+(reply?'writer-reply':'')+'" data-review-key="'+esc(item.key)+'"><header><button data-review-op="activate" '+(!item.activatable?'disabled':'')+'><span class="writer-avatar">'+esc(item.initials || '?')+'</span><strong>'+esc(item.author)+'</strong></button><time>'+esc(item.date?new Date(item.date).toLocaleDateString():'')+'</time></header>'+
                '<small>'+esc(tr(item.kind==='revision'?'change_'+item.revisionKind:item.resolved?'resolved':'comment'))+'</small>'+
                (item.replacedText?'<del>'+esc(item.replacedText)+'</del>':'')+'<p>'+esc(item.text)+'</p>'+
                (item.readOnly?'<p class="writer-hint">'+esc(tr('review_readonly'))+'</p>':'<div class="writer-buttonrow">'+
                (item.kind==='revision'?'<button data-review-op="accept">'+esc(tr('accept'))+'</button><button data-review-op="reject">'+esc(tr('reject'))+'</button>':'<button data-review-op="resolve">'+esc(tr(item.resolved?'reopen':'resolve'))+'</button>')+
                '<button data-review-op="reply">'+esc(tr('reply'))+'</button><button data-review-op="delete">'+esc(tr('delete'))+'</button></div>')+
                (!reply?items.filter(x=>item.replyIds?.includes(x.id)).map(x=>card(x,true)).join(''):'')+'</article>';
            node.innerHTML=items.filter(x=>!x.parentId && !x.parentRevisionId).map(x=>card(x)).join('');
            if(app.readonly)for(const el of node.querySelectorAll('[data-review-op]:not([data-review-op="activate"])'))el.disabled=true;
        }
        async function reviewAction(button) {
            const key=button.closest('[data-review-key]').dataset.reviewKey,editor=app.editor,operation=button.dataset.reviewOp;
            const item=editor.getReviewItems({placement:false}).find(x=>x.key===key);
            if(!item)return;
            let result;
            if(operation==='activate')result=editor.setActiveReviewItem(key);
            if(operation==='accept')result=editor.acceptReviewItem(key);
            if(operation==='reject')result=editor.rejectReviewItem(key);
            if(operation==='resolve')result=editor.setCommentResolved(key,!item.resolved);
            if(operation==='delete' && await app.ctx.confirmDialog(tr('delete'),tr('delete_comment')))result=editor.deleteReviewItem(key);
            if(operation==='reply'){const text=await app.prompt('reply');if(text?.trim())result=editor.replyToReviewItem(key,text,app.author);}
            if(result?.ok===false)app.notice(result.reason || tr('command_unavailable'),true);
            reviewSignature='';app.refresh();
        }
        async function generate() {
            if(app.readonly)return;
            aiRequest?.abort();suggestion=null;
            const editor=app.editor, text=editor.query({type:'selectedText'});
            if(!text?.trim()){app.notice(tr('select_text'),true);return;}
            const selection=structuredClone(editor.surface.state().selection),revision=app.revision;
            aiRequest=new AbortController();const request=aiRequest;
            find('[data-suggestion]').textContent=tr('generating');
            try {
                const response=await fetch('/api/desktop/office/assist',{method:'POST',headers:{'Content-Type':'application/json'},signal:request.signal,
                    body:JSON.stringify({action:value('aiAction'),text,context:'',instruction:value('aiInstruction') || '',language:value('aiLanguage') || '',source_revision:revision})});
                const result=await response.json();
                if(!response.ok)throw new Error(result.error || tr('assist_failed'));
                if(request!==aiRequest || editor!==app.editor)return;
                if(result.source_revision!==revision)throw new Error(tr('stale_suggestion'));
                suggestion={revision,selection,original:text,text:result.replacement};renderSuggestion();
            } catch(error) {
                if(error.name!=='AbortError'){app.notice(error.message,true);if(find('[data-suggestion]'))find('[data-suggestion]').textContent=tr('assist_failed');}
            }
        }
        function renderSuggestion() {
            const node=find('[data-suggestion]');if(!node)return;
            if(!suggestion){node.replaceChildren();return;}
            const stale=suggestion.revision!==app.revision;
            node.innerHTML=section('original','<div class="writer-suggestion-original">'+esc(suggestion.original)+'</div>')+
                section('suggestion','<div class="writer-suggestion-text">'+esc(suggestion.text)+'</div>')+
                (stale?'<p class="writer-hint">'+esc(tr('stale_suggestion'))+'</p>':'')+
                '<button class="writer-primary" data-panel-command="ai_apply" '+(stale || app.readonly?'disabled':'')+'>'+esc(tr('apply'))+'</button>';
        }
        async function command(id) {
            const editor=app.editor;if(!editor)return;
            switch(id) {
                case 'previous':case 'next':case 'prev_results':case 'next_results':stepMatch(id);break;
                case 'replace_one':case 'replace_all':replaceMatches(id==='replace_all');break;
                case 'table_insert':await app.act('table');break;
                case 'comment_add':await app.act('comment');break;
                case 'accept_all':case 'reject_all':{
                    const items=editor.getReviewItems({placement:false}).filter(x=>x.kind==='revision');
                    if(items.some(x=>x.readOnly)){app.notice(tr('review_readonly'),true);break;}
                    for(const item of items){
                        const result=id==='accept_all'?editor.acceptReviewItem(item.key):editor.rejectReviewItem(item.key);
                        if(!result.ok){app.notice(result.reason || tr('command_unavailable'),true);break;}
                    }
                    break;
                }
                case 'hyperlink':await app.act('link');break;
                case 'paragraph_select':{
                    const selection=editor.surface.state().selection;if(!selection)return;
                    const id=selection.head.paragraphId, ids=editor.surface.session.paragraphIds();
                    const paragraph=editor.query({type:'paragraphs'})[ids.indexOf(id)];
                    if(!paragraph){app.notice(tr('select_text'),true);return;}
                    app.run({type:'setSelection',range:{anchor:{paragraphId:id,offset:0},head:{paragraphId:id,offset:paragraph.text.length}}});
                    app.pinSelection();break;
                }
                case 'ai_generate':await generate();break;
                case 'ai_cancel':aiRequest?.abort();suggestion=null;renderSuggestion();break;
                case 'ai_apply':
                    if(!app.readonly && suggestion && suggestion.revision===app.revision) {
                        if(app.run({type:'setSelection',range:suggestion.selection}))app.run({type:'paste',text:suggestion.text});
                        suggestion=null;renderSuggestion();
                    } else app.notice(tr('stale_suggestion'),true);
                    break;
            }
            app.refresh();
        }
        function change(el) {
            const key=el.dataset.field,editor=app.editor,v=el.value,n=Number(v);
            if(!editor)return;
            if(['query','matchCase','wholeWord'].includes(key)){search(true);return;}
            if(key==='tracking'){app.run({type:'setEditingMode',mode:v});return;}
            if(key==='author'){if(v.trim())app.author=v.trim().slice(0,100);return;}
            if(key==='text.color' || key==='text.highlight'){app.run(app.markCommand(key,v));return;}
            // The pen is a setting of the window, not a change to the document.
            if(key==='borderStyle' || key==='borderWidth' || key==='borderColor'){pen=O.pen({...pen,[key==='borderStyle'?'style':key==='borderWidth'?'size':'color']:v});return;}
            if(key==='imageLock'){lock=el.checked;return;}
            if(key==='lineSpacing')app.run({type:'setLineSpacing',rule:'multiple',value:n});
            if(key==='beforePt' || key==='afterPt')app.run({type:'setParagraphSpacing',[key]:n});
            const twips=u.read(v);
            if((['leftIndent','firstIndent','imageWidth','imageHeight'].includes(key) || key?.startsWith('margin')) && !Number.isFinite(twips)){app.notice(tr('length_invalid'),true);return;}
            if(key==='leftIndent' || key==='firstIndent')app.run({type:'setIndent',[key==='leftIndent'?'left':'firstLine']:twips});
            if(key?.startsWith('margin'))app.run({type:'setPageSetup',[key]:twips,scope:'document'});
            if(key==='orientation')app.run({type:'setPageSetup',orientation:v});
            if(key==='paper') {
                const paper=L.papers.find(candidate=>candidate.id===v);
                if(!paper)return;
                let pageWidth=paper.width,pageHeight=paper.height;
                if(editor.snapshot().pageSetup.orientation==='landscape')[pageWidth,pageHeight]=[pageHeight,pageWidth];
                app.run({type:'setPageSetup',pageWidth,pageHeight});
            }
            if(key==='cellFill')app.run({type:'setCellFill',color:{kind:'hex',value:v.replace('#','')}});
            if(key==='imageWrap')app.run({type:'setImageWrapType',target:v});
            if(key==='imageAlt')app.run({type:'setImageProperties',alt:v,description:v});
            if(key==='imageWidth' || key==='imageHeight') {
                const image=editor.getSelectedImage(),size=image && O.sizeCommand(image,key==='imageWidth'?'width':'height',twips*635,lock);
                if(size)app.run(size);
            }
            if(key?.startsWith('crop')) {
                const crop=O.crop(Object.fromEntries(['Left','Top','Right','Bottom'].map(side=>[side.toLowerCase(),Number(find('[data-field="crop'+side+'"]').value)])));
                if(crop.error){app.notice(tr('crop_invalid'),true);return;}
                app.run(crop.command);
            }
        }
        root.addEventListener('click',event=>{
            const target=event.target.closest('[data-command],[data-panel-command],[data-review-op],[data-block],[data-fold],[data-outline-toggle],[data-result],[data-border]');if(!target || target.disabled)return;
            if(target.dataset.command)app.run(JSON.parse(target.dataset.command));
            if(target.dataset.border)app.run(O.borderCommand(target.dataset.border,pen));
            if(target.dataset.block)goToHeading(target.dataset.block);
            if(app.editor && (target.dataset.fold || target.hasAttribute('data-outline-toggle')))foldOutline(target.dataset.fold);
            if(app.editor && target.hasAttribute('data-result')){
                search(false);
                if(!target.isConnected)return;
                matchIndex=Number(target.dataset.result);
                showMatch(true);
                if(root.clientWidth<=900){app.act('search');app.editor.focus();}
            }
            if(target.dataset.panelCommand)command(target.dataset.panelCommand).catch(error=>app.notice(error.message,true));
            if(target.dataset.reviewOp)reviewAction(target).catch(error=>app.notice(error.message,true));
        },{signal:life.signal});
        root.addEventListener('change',event=>change(event.target),{signal:life.signal});
        root.addEventListener('input',event=>{
            if(event.target.dataset.field==='query' && !event.isComposing)search(true);
            if(event.target.dataset.field==='outlineFilter' && app.editor)updateOutline(app.editor);
        },{signal:life.signal});
        root.addEventListener('keydown',event=>{
            if(event.isComposing || !app.editor)return;
            const field=event.target.dataset.field;
            if((event.key==='Enter' && field==='query') || (event.key==='F3' && find('[data-matches]'))){
                event.preventDefault();event.stopPropagation();stepMatch(event.shiftKey?'previous':'next');
            }
            if(event.key==='Enter' && field==='replacement'){
                event.preventDefault();
                find('[data-panel-command="replace_one"]').click();
            }
            if(field==='outlineFilter' && (event.key==='Enter' || event.key==='ArrowDown')){
                const first=find('[data-outline] [data-block]:not(.is-parent)');
                event.preventDefault();
                if(event.key==='Enter')first?.click();else first?.focus();
            }
            const block=event.target.dataset.block;
            if(!block)return;
            const fold=event.target.parentElement.querySelector('[data-fold]');
            if(fold && (event.key==='ArrowLeft' || event.key==='ArrowRight')){
                event.preventDefault();
                if(collapsed.has(block)===(event.key==='ArrowRight'))foldOutline(block);
            }
            if(event.key==='ArrowUp' || event.key==='ArrowDown'){
                event.preventDefault();
                const row=event.target.parentElement;
                (event.key==='ArrowUp'?row.previousElementSibling:row.nextElementSibling)?.querySelector('[data-block]')?.focus();
            }
        },{signal:life.signal});
        // paint renders the document into a hidden print frame and returns the job: every page with its own size
        // and its pictures. title names the document, so that the print dialog can propose it as a PDF's file name.
        async function paint(bytes,lib,fonts,title) {
            // A separate snapshot keeps edits and review state out of the print transaction.
            printFrame?.dispose();
            const job=await window.AuraDesktopPrint.create({html:'<!doctype html><html><head><link rel="stylesheet" href="/js/vendor/writer/engine.css"></head><body><div class="docx-editor" id="source"></div><div class="docx-editor" id="pages"></div></body></html>',title:tr('print'),documentTitle:title || '',className:'writer-print-frame',signal:life.signal});
            printFrame=job;
            const doc=job.document,P=window.WriterPdf;
            // The scratch editor lives in #source and decodes the pictures there. A page painted on its own (#pages)
            // only gets placeholders for them, so the decoded ones are copied over and freed from the editor.
            const printEditor=lib.createDocxEditor({container:doc.getElementById('source'),document:bytes,fonts,mode:'view',zoom:1,modules:[lib.reviewModule]});
            try {
                await printEditor.save();
                for (const face of document.fonts) doc.fonts.add(face);
                await doc.fonts.ready;
                await P.pictures(printEditor);
                lib.paintSemanticLayout(doc.getElementById('pages'), printEditor.surface.layout(), {scale:96/72,ariaHidden:false,defaultFontFamily:'Calibri'});
                P.graft(doc.getElementById('source'),doc.getElementById('pages'));
                await P.inline(doc.getElementById('pages'));
                // Every painted page carries its own size. A named page per size lets a landscape section inside a
                // portrait document print as landscape; the section at the caret no longer decides for all pages.
                const setup=printEditor.snapshot().pageSetup,fallback=setup.pageWidthTwips/20+'pt '+setup.pageHeightTwips/20+'pt';
                const sheetPages=[...doc.querySelectorAll('#pages .docx-page')];
                const sheets=L.sheets(sheetPages.map(page=>page.style.width && page.style.height?page.style.width+' '+page.style.height:fallback));
                sheetPages.forEach((page,index)=>page.style.setProperty('page',sheets.names[index]));
                const style=doc.createElement('style');
                style.textContent=sheets.css+'#source{display:none!important}html,body,#pages{margin:0!important;padding:0!important;height:auto!important;overflow:visible!important;background:white!important}.docx-page{position:relative!important;top:auto!important;left:auto!important;transform:none!important;break-after:page!important;break-inside:avoid!important;margin:0!important;box-shadow:none!important}.docx-page:last-child{break-after:auto!important}';
                doc.head.appendChild(style);
                return job;
            } catch(error) {job.dispose();throw error;}
            finally {printEditor.destroy();}
        }
        async function print(bytes,lib,fonts,title) {
            const job=await paint(bytes,lib,fonts,title);
            try {await job.print();} catch(error) {job.dispose();throw error;}
        }
        // pdf returns the painted pages as one self-contained HTML page for the server's PDF renderer.
        async function pdf(bytes,lib,fonts,title) {
            const job=await paint(bytes,lib,fonts,title);
            try {return await window.WriterPdf.pack(job.document,fonts,title);} finally {job.dispose();}
        }
        function reset(){
            aiRequest?.abort();suggestion=null;renderSuggestion();
            clearSearch();collapsed.clear();reviewSignature=outlineSignature=outlineActive='';
            const left=find('[data-left] .writer-panel-content');
            if(left)left.innerHTML=content(left.querySelector('[data-outline]')?'outline':'search');
        }
        return {show,focusSearch,update,print,pdf,pen:()=>O.spec(pen),reset,dispose(){life.abort();reset();printFrame?.dispose();}};
    }
    window.WriterPanels={create};
})();
