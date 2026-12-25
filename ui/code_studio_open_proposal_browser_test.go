package ui

import "testing"

// A proposal outlives its tab, and a field that was closed leaves nothing in it.
func TestCodeStudioOpenProposalBrowser(t *testing.T) {
	check, _, _ := newCodeStudioInline(t)
	const kit = `
		const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)), told=()=>el('.cs-notice');
		const ask=async(count,replacement,from=5,to=7)=>{
			csLines(main().view,from,to);command('ai-edit');await csWait(()=>document.activeElement===field(),2000);
			wish('Say it in Bavarian');csKey(field(),{key:'Enter',code:'Enter',keyCode:13});
			(await csAI.next('edit',count)).answer({replacement,note:'Still one line.'});await csWait(()=>phase()==='result');
		};
		const closed=async()=>{command('closeTab',csState().openTabs.indexOf(main()));await csWait(()=>!main(),4000);};
	`
	check("closing does not ask, and says what was open", kit+`
		await open('utils.go');await open('main.go');
		await ask(1,NEW);await closed();
		return same('notice',[told().querySelector('.cs-notice-text').textContent.startsWith('main.go is closed.'),!!told().querySelector('[data-notice-action="reopen"]'),all('[role="alertdialog"]').length],[true,true,0]);
	`)
	check("open again: the file, the lines, the proposal and the words", kit+`
		told().querySelector('[data-notice-action="reopen"]').click();
		await csWait(()=>main()&&phase()==='result',4000);await csFrame();
		return same('card',[text(),field().value,green(),red().length,shown('.cs-inline-text'),document.activeElement.textContent.trim()],[START,'Say it in Bavarian',['\tfmt.Println("servus from code studio")'],1,'Still one line.','Take over']);
	`)
	check("it can be taken, and it goes into its lines after others came above them", kit+`
		await closed();
		await editorDisk.write('/workspace/main.go','// one\n// two\n'+START);
		command('reopen-tab');await csWait(()=>main()&&phase()==='result',4000);await pause(450);
		button('Take over').click();await csFrame();
		return same('text',text(),'// one\n// two\n'+START.replace('hello','servus'));
	`)
	check("other lines: it is told and nothing is offered", kit+`
		command('undo');await csFrame();await ask(2,NEW,7,9);await closed();
		await editorDisk.write('/workspace/main.go',START.replace('hello','moin'));
		command('reopen-tab');await csWait(()=>main()&&csState().statusMessage,4000);
		return same('said',[phase(),/^These lines have changed since then/.test(csState().statusMessage)],['',true]);
	`)
	check("thirty fields leave nothing in the tab", kit+`
		const counts=()=>[(main().releases||[]).length,all('.cs-inline').length];
		csLines(main().view,5,7);command('ai-edit');await csWait(()=>document.activeElement===field(),2000);csKey(field(),{key:'Escape',code:'Escape',keyCode:27});await csFrame();
		const before=counts();
		for(let round=0;round<30;round+=1){command('ai-edit');await csWait(()=>document.activeElement===field(),2000);csKey(field(),{key:'Escape',code:'Escape',keyCode:27});await csWait(()=>!box(),2000);}
		return same('what the tab holds',counts(),before);
	`)
	check("a file with an open field is no preview any more", kit+`
		await closed();const row=await csWait(()=>all('[role="treeitem"]').find(item=>item.textContent.trim().startsWith('main.go')),4000);row.click();
		await csWait(()=>main()&&main().view,4000);const before=main().preview;
		csLines(main().view,5,7);command('ai-edit');await csWait(()=>document.activeElement===field(),2000);
		return same('preview',[before,!!main().preview],[true,false]);
	`)
}
