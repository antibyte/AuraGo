package ui

import "testing"

// Two windows of Code Studio can stand on two workspaces. A request belongs to the window that started it, also when
// that window first waited for an answer or for a dialog: otherwise a file is deleted on the wrong computer.
func TestCodeStudioRequestsStayWithTheirWindowBrowser(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	check := func(name, js string) {
		t.Helper()
		result, err := page.Eval(js)
		if err != nil {
			t.Errorf("%s: %v; browser errors: %s", name, err, page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
			return
		}
		if result.Value.Str() != "" {
			t.Errorf("%s: %s", name, result.Value.Str())
		}
	}

	check("open two windows on two workspaces", `async()=>{
		const ready=count=>CodeStudioApp.instances.size===count&&[...CodeStudioApp.instances.values()].every(s=>s.root&&s.root.querySelector('.cs-tree-item')&&s.terminalSessions[0]);
		await csWait(()=>ready(1),20000);
		window.windowA=[...CodeStudioApp.instances.values()][0];
		codeStudioTest.openApp('code-studio',{path:'/workspace/src',forceNew:true});
		await csWait(()=>ready(2),20000);
		// The second window was opened last. It is the one a request without a window used to end up in.
		window.windowB=[...CodeStudioApp.instances.values()].find(s=>s!==windowA);
		windowB.workspaceId='ws-other';
		window.sent=[];
		const real=window.fetch.bind(window);
		window.fetch=(input,init)=>{
			const url=String(input),options=init||{};
			if(url.startsWith('/api/code-studio/'))sent.push({url,method:options.method||'GET',workspace:(options.headers||{})['X-Code-Studio-Workspace']||'local'});
			return real(input,init);
		};
		// What went to the workspace of the other window since the last look.
		window.astray=(method,part)=>{
			const mine=sent.splice(0).filter(r=>r.url.includes(part)&&r.method===method);
			if(!mine.length)return 'no '+method+' '+part+' was sent';
			return mine.filter(r=>r.workspace!=='local').map(r=>r.method+' '+r.url+' went to '+r.workspace).join('; ');
		};
		window.rowA=path=>windowA.root.querySelector('.cs-tree-item[data-file-path="'+path+'"]');
		// A key goes to the window that has the focus, so the row takes it first, as with a click.
		window.pressA=(path,init)=>{const row=rowA(path);row.focus();csKey(row,init);};
		window.answer=async value=>{
			const field=await csWait(()=>windowA.root.querySelector('[data-tree-name]'),3000);
			field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));csKey(field,{key:'Enter'});
		};
		return '';
	}`)
	// Everything here is done with the mouse and the keys of the window: a call of CodeStudioApp with a window id would
	// make that window the last used one and hide the fault.
	check("open a file", `async()=>{
		sent.length=0;
		rowA('/workspace/main.go').click();
		await csWait(()=>windowA.openTabs.length===1,4000);
		return astray('GET','/file?');
	}`)
	check("save", `async()=>{
		const tab=windowA.openTabs[0],text='// written in the first window\n';
		await csWait(()=>tab.view,8000);
		tab.view.dispatch({changes:{from:0,insert:text}});
		await csWait(()=>tab.modified,2000);
		sent.length=0;
		const editor=windowA.root.querySelector('.cm-content');
		editor.focus();csKey(editor,{key:'s',code:'KeyS',ctrlKey:true});
		await csWait(()=>sent.some(r=>r.method==='PUT'),4000);
		return astray('PUT','/file');
	}`)
	check("new file", `async()=>{
		sent.length=0;
		pressA('/workspace/README.md',{key:'n',code:'KeyN',ctrlKey:true});
		await answer('fresh.txt');
		await csWait(()=>sent.some(r=>r.method==='PUT'),4000);
		return astray('PUT','/file');
	}`)
	check("rename", `async()=>{
		await csWait(()=>rowA('/workspace/fresh.txt'),4000);
		sent.length=0;
		pressA('/workspace/fresh.txt',{key:'F2'});
		await answer('renamed.txt');
		await csWait(()=>sent.some(r=>r.method==='PATCH'),4000);
		return astray('PATCH','/file');
	}`)
	check("delete", `async()=>{
		await csWait(()=>rowA('/workspace/styles.css'),4000);
		sent.length=0;
		pressA('/workspace/styles.css',{key:'Delete'});
		(await csWait(()=>document.querySelector('.cs-modal-backdrop [data-choice="delete"]'),3000)).click();
		await csWait(()=>sent.some(r=>r.method==='DELETE'),4000);
		return astray('DELETE','/file');
	}`)
}
