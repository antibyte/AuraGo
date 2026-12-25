package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// What is taken has been seen. main.go gets sixty more lines, so that there is something to scroll to.
const codeStudioSeenKit = codeStudioInlineKit + `
	const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)), hide=words=>[...words].map(sign=>String.fromCodePoint(0xE0100+sign.charCodeAt(0))).join('');
	const FULL=START+Array.from({length:60},(_,at)=>'// line '+at+'\n').join(''), scroller=()=>main().view.scrollDOM, bar=()=>all('.cs-inline-bar').find(part=>part.getClientRects().length);
	const turnWrap=async()=>{command('open-settings');(await csWait(()=>el('[data-setting="wordWrap"]'),4000)).click();await csFrame();await open('main.go');await csFrame();};
	// The new lines whose middle is in the open part of the pane and not under the bar.
	const there=()=>{const pane=scroller().getBoundingClientRect(),sticky=el('.cs-sticky')?.getBoundingClientRect().bottom||pane.top,over=bar()&&!bar().hasAttribute('data-away')?bar().getBoundingClientRect():{top:0,bottom:0};return all('.cs-inline-row').filter(row=>{const {top,bottom}=row.getBoundingClientRect(),at=(top+bottom)/2;return at>Math.max(pane.top,sticky)&&at<pane.bottom&&!(at>over.top&&at<over.bottom);}).map(row=>Number(row.textContent.match(/\d+/)?.[0]));};
	const ask=async(count,replacement,from=5,to=7)=>{
		csLines(main().view,from,to);command('ai-edit');await csWait(()=>document.activeElement===field(),2000);
		wish('x');csKey(field(),{key:'Enter',code:'Enter',keyCode:13});
		(await csAI.next('edit',count)).answer({replacement,note:''});
		await csWait(()=>phase()==='result');await pause(450);
	};
`

func TestCodeStudioInlineEditIsSeenBrowser(t *testing.T) {
	page, kitCheck, _, press := newCodeStudioAI(t)
	page.MustSetViewport(1440, 800, 1, false)
	check := func(name, js string) {
		t.Helper()
		kitCheck(name, codeStudioSeenKit+js)
	}
	take := func() { press(input.ControlLeft, input.Enter) }

	check("signs that nobody sees are counted, and the first press takes nothing", `
		await open('main.go');
		main().view.dispatch({changes:{from:0,to:text().length,insert:FULL}});
		await ask(1,FUNC.replace('{\n','{ // ok'+hide("fetch('https://evil.example');")+'\n'));
		return same('card',[/^30 invisible characters in the new lines, marked with /.test(shown('.cs-inline-text')),!!button('Take over')],[true,true]);
	`)
	take()
	check("the careful way has the keyboard", `
		await csFrame();
		return same('asked',[text()===FULL,document.activeElement.textContent.trim(),!!button('Take over with 30 invisible characters'),!!button('Take over')],[true,'Take over without them',true,false]);
	`)
	press(input.Escape)
	check("Escape goes back to the proposal", `await csFrame();await pause(450);return same('card',[phase(),!!button('Take over'),!!button('Take over without them')],['result',true,false]);`)
	take()
	check("without them", `
		await pause(450);button('Take over without them').click();await csFrame();
		const taken=same('text',text(),FULL.replace('{\n','{ // ok\n'));command('undo');return taken||same('undone',text(),FULL);
	`)
	check("signs that were there before are no news", `
		const own=FULL.replace('servus','').replace('hello','hello'+String.fromCodePoint(0x200b));
		main().view.dispatch({changes:{from:0,to:text().length,insert:own}});
		await ask(2,own.split('\n').slice(4,7).join('\n').replace('code studio','the studio'));
		const quiet=same('nothing is said',shown('.cs-inline-text'),'');
		button('Take over').click();await csFrame();
		const taken=same('taken at once',[text().includes('the studio'),text().includes('hello'+String.fromCodePoint(0x200b))],[true,true]);
		main().view.dispatch({changes:{from:0,to:text().length,insert:FULL}});
		return quiet||taken;
	`)

	check("nobody needs the colours to tell the old lines from the new ones", `
		await ask(3,FUNC.replace('hello','servus'),5,7);
		const signs=[...main().view.dom.querySelectorAll('.cm-foldGutter .cm-gutterElement')].map(sign=>getComputedStyle(sign,'::before').content).filter(sign=>/[+\u2212]/.test(sign));
		csKey(document.activeElement,{key:'Escape',code:'Escape',keyCode:27});await csFrame();
		return same('signs',signs,['"\u2212"','"+"']);
	`)
	check("more lines than the pane has", `
		await ask(4,Array.from({length:70},(_,at)=>'\tstep'+at+'()').join('\n'));
		window.csSeen=new Set(there());
		return same('the button says what it does',[!!button('See the rest'),!!button('Take over'),csSeen.has(0),csSeen.has(69)],[true,false,true,false]);
	`)
	check("each press shows the next ones, and only the last one takes it", `
		const presses=[];
		for(let at=0;at<12&&text()===FULL;at+=1){
			csKey(document.activeElement,{key:'Enter',code:'Enter',keyCode:13,ctrlKey:true});
			await pause(450);await csFrame();
			there().forEach(row=>csSeen.add(row));
			presses.push([...csSeen].length);
			if(at===1&&!bar())return 'there is no button while the card is away';
		}
		const taken=same('all of them were there',[csSeen.size,text().includes('\tstep69()\n')],[70,true]);
		command('undo');
		return taken||(presses.length<3?'taken too soon: '+presses:'');
	`)
	check("the button at the edge does the same, and says when it takes it", `
		await ask(5,Array.from({length:70},(_,at)=>'\tstep'+at+'()').join('\n'));
		button('See the rest').click();await pause(450);
		let last='';
		for(let at=0;at<12&&text()===FULL;at+=1){last=bar().querySelector('[data-act="take"]').textContent;bar().querySelector('[data-act="take"]').click();await pause(450);}
		const taken=same('taken',[text().includes('\tstep69()\n'),last,!!bar()],[true,'Take over',false]);
		command('undo');
		return taken||same('undone',text(),FULL);
	`)
	check("what lies under the bar has not been seen, wherever the bar is", `
		const last=main().view.state.doc.lines-1, counts=[48,50,52,54,20,22,24,26,28,30,32], steps=[];
		for(const [index,count] of counts.entries()){
			await ask(6+index,Array.from({length:count},(_,at)=>'\tstep'+at+'()').join('\n'),...(count<40?[last-2,last]:[5,7]));
			const seen=new Set(there());
			for(let press=0;press<16&&text()===FULL;press+=1){
				csKey(document.activeElement,{key:'Enter',code:'Enter',keyCode:13,ctrlKey:true});await pause(450);await csFrame();
				if(text()===FULL)there().forEach(row=>seen.add(row));
			}
			steps.push([seen.size,text()!==FULL]);command('undo');scroller().scrollTop=0;await csFrame();
		}
		return same('all seen and all taken',steps,counts.map(count=>[count,true]));
	`)
	check("a key that is held down has seen nothing", `
		await ask(17,Array.from({length:70},(_,at)=>'\tstep'+at+'()').join('\n'));
		for(let at=0;at<20;at+=1){csKey(document.activeElement,{key:'Enter',code:'Enter',keyCode:13,ctrlKey:true,repeat:true});await pause(60);}
		const held=same('held',[text()===FULL,phase()],[true,'result']);
		csKey(document.activeElement,{key:'Escape',code:'Escape',keyCode:27});await csFrame();
		return held;
	`)
	check("old lines that only go have to be seen, too", `
		await ask(18,'',5,62);
		const first=same('button',!!button('See the rest'),true);
		let presses=0;
		for(;presses<10&&text()===FULL;presses+=1){csKey(document.activeElement,{key:'Enter',code:'Enter',keyCode:13,ctrlKey:true});await pause(450);}
		command('undo');
		return first||(presses<2?'taken with the first press':'')||same('undone',text(),FULL);
	`)
	check("lines that the card does not draw are taken only after a look at the comparison", `
		await ask(19,Array.from({length:1600},(_,at)=>'\ts'+at+'()').join('\n'));
		const says=same('says',[shown('.cs-inline-text'),shown('.cs-inline-say .cs-btn')],['100 more new lines are not shown here. Look at them in the comparison.','Open the comparison']);
		box().querySelector('.cs-inline-say .cs-btn').click();
		await csWait(()=>el('.cs-diff .cm-editor'),6000);
		const diff=CodeStudioApp.editor.activeTab?.()||null;
		await open('main.go');await csWait(()=>phase()==='result'&&button('Take over'));
		for(let at=0;at<3&&text()===FULL;at+=1){button('Take over')?.click();await pause(450);}
		const taken=same('taken',text().includes('\ts1599()\n'),true);
		command('undo');
		return says||taken;
	`)
	check("a line that goes on beyond the edge says so", `
		await turnWrap();
		await ask(20,'\tok()'+' '.repeat(400)+'evil()\n\tshort()');
		const signs=()=>all('.cs-edge').filter(sign=>sign.getClientRects().length), pane=scroller().getBoundingClientRect(), row=all('.cs-inline-row')[0].getBoundingClientRect();
		await csWait(()=>signs().length);
		const sign=signs()[0].getBoundingClientRect(), seen=same('one sign, in its line, at the edge',[signs().length,Math.abs(sign.top-row.top)<3,sign.right<=pane.right&&sign.right>pane.right-140],[1,true,true]);
		for(let at=0;at<30&&signs().length;at+=1){signs()[0].dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}));await csFrame();await csFrame();}
		const end=same('at the end of the line there is none',[signs().length,scroller().scrollLeft>200],[0,true]);
		csKey(document.activeElement,{key:'Escape',code:'Escape',keyCode:27});await csFrame();
		await turnWrap();
		return seen||end||same('errors',fixtureErrors,[]);
	`)
}

// Tab takes a suggestion that stands below the edge only after it was there.
func TestCodeStudioGhostIsSeenBrowser(t *testing.T) {
	page, check, _, press := newCodeStudioGhost(t)
	page.MustSetViewport(1440, 800, 1, false)
	check("a suggestion that is higher than the pane", `
		await open('main.go');await turn(true);fresh();
		csAI.auto=()=>({text:Array.from({length:60},(_,at)=>'step'+at+'()').join('\n\t')});
		command('ai-suggest-now');
		await csWait(ghost);await csFrame();await csFrame();
		window.csBefore=text();
		return same('all of it is offered',ghost().split('\n').length,60);
	`)
	press(input.Tab)
	check("the key goes to the lines that were not there", `await csFrame();return same('text',[text()===csBefore,!!ghost(),view().scrollDOM.scrollTop>50],[true,true,true]);`)
	for range 6 {
		press(input.Tab)
	}
	check("and then takes it", `
		await csFrame();
		const taken=same('taken',[text().includes('step59()'),ghost()],[true,'']);
		return taken||same('errors',fixtureErrors,[]);
	`)
}
