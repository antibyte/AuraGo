package ui

import "testing"

// TestCodeStudioTasksBrowser works through the view of the tasks in the code: one search for the view and the start page,
// chips, filter, keyboard, a save that asks for the saved file only, a workspace without Git, the setting and a long list.
func TestCodeStudioTasksBrowser(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	step := func(name, js string) {
		t.Helper()
		result, err := page.Eval(js)
		if err != nil {
			t.Fatalf("%s: %v; browser errors: %s", name, err, page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str())
		}
		if !result.Value.Get("ok").Bool() {
			t.Fatalf("%s: %s; browser errors: %s", name, result.Value.JSON("", ""), page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str())
		}
	}

	step("a server that knows what Git ignores", `async()=>{
		await csWait(()=>csState()?.phase==='ready'&&csState().terminalSessions.length,20000);
		const before=window.fetch, json=(value,status)=>new Response(JSON.stringify(value),{status:status||200,headers:{'Content-Type':'application/json'}});
		window.lab={
			git:true, fail:false, asked:[],
			files:{
				'/workspace/main.go':['package main','','// TODO(mia): answer with 304 when nothing has changed','func main() {','\tserve() // FIXME: log the errors','\tprintln("TODO: only a text")','}'],
				'/workspace/web/app.ts':['// HACK(andi): the map draws twice without this','export const later = 1; // TODO'],
				'/workspace/node_modules/dep/index.js':['// TODO: nobody wants to read this'],
				'/workspace/dist/app.js':['// XXX: built']
			},
			rows:()=>[...csView('tasks').querySelectorAll('.cs-tasks-list > .cs-row')],
			texts:()=>lab.rows().map(row=>row.textContent),
			sum:()=>csView('tasks').querySelector('.cs-tasks-summary').textContent,
			hint:()=>{const hint=csView('tasks').querySelector('[data-tasks-hint]');return hint.hidden?'':hint.textContent;},
			chip:tag=>csView('tasks').querySelector('[data-task-tag="'+tag+'"]'),
			view:()=>csState().openTabs[csState().activeTabIndex]?.view,
			filter:text=>{const input=csView('tasks').querySelector('[data-tasks-filter]');input.value=text;input.dispatchEvent(new Event('input',{bubbles:true}));},
			// While a search runs the button is off, and the answer of that search is the one of before.
			async refresh(){const button=await csWait(()=>csRoot().querySelector('.cs-dock[data-dock="left"] [data-view-action="refresh"]:not(:disabled)'));lab.take();button.click();},
			take:()=>{const all=lab.asked;lab.asked=[];return all;}
		};
		window.fetch=async(url,options)=>{
			const target=new URL(String(url),location.origin), route=target.pathname.replace('/api/code-studio/',''), query=target.searchParams;
			if(route==='git/repositories')return json({status:'ok',repositories:lab.git?[{path:'',branch:'main',head:'1'.repeat(40)}]:[],truncated:false});
			if(route!=='search'||!query.get('q').includes('TODO'))return before(url,options);
			lab.asked.push(Object.fromEntries(query));
			if(lab.fail)return json({error:'grep: exploded'},500);
			const pattern=new RegExp('\\b(?:'+query.get('q')+')\\b'), results=[], limit=Number(query.get('limit'))||200;
			for(const [path,lines] of Object.entries(lab.files)){
				if(query.get('path')&&path!==query.get('path')&&!path.startsWith(query.get('path')+'/'))continue;
				if(query.get('source')==='git'?/\/(node_modules|dist)\//.test(path):(query.get('exclude')||'').split(',').some(name=>name&&path.includes('/'+name+'/')))continue;
				lines.forEach((line,index)=>{if(pattern.test(line))results.push({path,line:index+1,preview:line.trim()});});
			}
			return json({status:'ok',results:results.slice(0,limit),...(results.length>limit?{truncated:true}:{})});
		};
		return {ok:true};
	}`)

	step("the view shows the tasks by file, without texts and ignored folders", `async()=>{
		CodeStudioApp.command('tasks-panel');
		await csWait(()=>csView('tasks'));
		await lab.refresh();
		await csWait(()=>lab.rows().length===6);
		const [asked]=lab.take(), texts=lab.texts(), chips=[...csView('tasks').querySelectorAll('[data-task-tag]')].map(chip=>chip.textContent);
		const start=[...csRoot().querySelectorAll('.cs-start-row.is-task')].map(row=>row.textContent);
		return {ok:asked.source==='git'&&asked.regex==='true'&&asked.case==='true'&&asked.limit==='2000'&&asked.q==='TODO|FIXME|HACK|XXX'
			&&texts[0].includes('main.go')&&texts[1]==='TODOmia: answer with 304 when nothing has changed3'&&texts[2]==='FIXMElog the errors5'
			&&texts[4]==='HACKandi: the map draws twice without this1'&&!texts.join().includes('only a text')&&!texts.join().includes('nobody')
			&&chips.join()==='TODO2,FIXME1,HACK1,XXX0'&&!lab.hint()&&start.length===3,asked,texts,chips,start};
	}`)

	step("chips, filter and the keyboard", `async()=>{
		lab.chip('TODO').click();
		const without=lab.texts(), pressed=lab.chip('TODO').getAttribute('aria-pressed');
		lab.chip('TODO').click();
		lab.filter('MIA answ');
		const filtered=lab.texts(), marks=[...csView('tasks').querySelectorAll('mark')].map(mark=>mark.textContent);
		lab.filter('');
		const all=lab.rows().length;
		CodeStudioApp.command('task-next');
		await csWait(()=>lab.view()?.state.selection.main.from>0);
		const first=lab.view().state, one=first.sliceDoc(first.selection.main.from,first.selection.main.to), lineOne=first.doc.lineAt(first.selection.main.from).number;
		CodeStudioApp.command('task-next');
		await csWait(()=>lab.view().state.doc.lineAt(lab.view().state.selection.main.from).number!==lineOne);
		const second=lab.view().state, lineTwo=second.doc.lineAt(second.selection.main.from).number;
		const active=[...csView('tasks').querySelectorAll('.cs-task.is-active')].map(row=>row.textContent);
		return {ok:without.length===4&&pressed==='false'&&filtered.length===2&&marks.join()==='mia,answ'&&all===6&&active.length===1,without,filtered,marks,one,lineOne,lineTwo,active};
	}`)

	step("a save asks for the saved file and nothing else", `async()=>{
		lab.take();
		await CodeStudioApp.openFile('/workspace/main.go');
		await csWait(()=>csState().openTabs[csState().activeTabIndex]?.path==='/workspace/main.go'&&lab.view());
		lab.files['/workspace/main.go']=['package main','// TODO: only one is left'];
		lab.view().dispatch({changes:{from:0,to:lab.view().state.doc.length,insert:'package main\n// TODO: only one is left'}});
		CodeStudioApp.command('save');
		await csWait(()=>lab.rows().length===5,9000);
		await new Promise(done=>setTimeout(done,500));
		const asked=lab.take();
		return {ok:asked.length===1&&asked[0].path==='/workspace/main.go'&&asked[0].source==='git'&&lab.texts()[1]==='TODOonly one is left2',asked,texts:lab.texts()};
	}`)

	step("a refusal keeps the list and says that it is old", `async()=>{
		lab.fail=true;await lab.refresh();
		await csWait(()=>lab.hint());
		const hint=lab.hint(), rows=lab.rows().length;
		lab.fail=false;await lab.refresh();
		await csWait(()=>!lab.hint());
		return {ok:rows===5&&!hint.includes('exploded'),hint,rows};
	}`)

	step("without Git ignored folders can be in it, and the view says so", `async()=>{
		lab.git=false;await lab.refresh();
		await csWait(()=>lab.hint()&&lab.texts().join().includes('built'));
		const asked=lab.take(), hint=lab.hint(), texts=lab.texts().join();
		lab.git=true;await lab.refresh();
		await csWait(()=>!lab.hint());
		return {ok:asked.every(q=>!q.source&&q.exclude==='node_modules')&&!texts.includes('nobody'),asked,hint,texts};
	}`)

	step("other tags are a setting", `async()=>{
		lab.files['/workspace/web/app.ts']=['// HACK: old','// IDEA: a second map'];lab.take();
		csRoot().querySelector('.cs-dock[data-dock="left"] [data-view-action="tags"]').click();
		const input=await csWait(()=>csRoot().querySelector('[data-setting="taskTags"]'));
		input.value='IDEA, TODO, 1st';
		input.dispatchEvent(new Event('change',{bubbles:true}));
		await csWait(()=>lab.texts().join().includes('a second map'));
		const chips=[...csView('tasks').querySelectorAll('[data-task-tag]')].map(chip=>chip.dataset.taskTag), said=input.closest('.cs-task-tags-field').textContent, value=input.value;
		input.value='';
		input.dispatchEvent(new Event('change',{bubbles:true}));
		await csWait(()=>lab.chip('XXX'));
		return {ok:chips.join()==='IDEA,TODO'&&value==='IDEA, TODO'&&said.includes('1st')&&input.value==='TODO, FIXME, HACK, XXX',chips,said,value,after:input.value};
	}`)

	step("two thousand tasks in four hundred files draw few rows and filter at once", `async()=>{
		lab.files={};
		for(let f=0;f<400;f++)lab.files['/workspace/src/file'+String(f).padStart(3,'0')+'.go']=Array.from({length:5},(_,i)=>'// TODO: number '+(f*5+i));
		await lab.refresh();
		await csWait(()=>lab.rows().length>20&&lab.texts().join().includes('file000.go'));
		const rows=[lab.rows().length], scroller=csView('tasks').querySelector('.cs-tasks-scroll'), list=scroller.firstElementChild;
		// In the same step as the key, before the browser draws: that is one frame.
		lab.filter('number 1999');
		const found=lab.texts();
		lab.filter('');
		// The keyboard goes to the end, and the list ends with its last row.
		lab.rows()[1].focus();
		csKey(document.activeElement,{key:'End'});
		await csFrame();
		rows.push(lab.rows().length);
		const last=document.activeElement.textContent;
		scroller.scrollTop=0;
		await csFrame();await csFrame();
		rows.push(lab.rows().length);
		const outside=list.querySelector('[data-outside="focus"]'), position=outside&&getComputedStyle(outside).position;
		return {ok:rows.every(count=>count<150)&&found.length===2&&found[1].includes('number 1999')&&last.includes('number 1999')&&position==='absolute'&&scroller.scrollHeight-list.offsetHeight<40,rows,found,last,position,heights:[scroller.scrollHeight,list.offsetHeight]};
	}`)

	if errs := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str(); errs != "[]" {
		t.Fatalf("browser errors: %s", errs)
	}
}
