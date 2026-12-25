package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// The right dock of Code Studio in a real browser: the conversation with Aura while it streams, the device sizes of the
// preview, and the dialog that connects folders on other computers.

// auraStreamFixture answers the chat route from the page: each request waits in csAura.turns until the test sends its events, and
// the end that the server gives after a stop comes from there as well. The conversation is in the mode Ask, which needs no state of the files.
const auraStreamFixture = `()=>{
	const real=window.fetch.bind(window),turns=[];
	window.fetch=(url,options)=>{
		if(String(url)==='/api/admin/stop'){const turn=turns.find(turn=>'code-studio:local:'+turn.body.context.conversation_id===JSON.parse(options.body).session_id&&!turn.over);if(turn){turn.stopped=true;turn.over=true;turn.send({event:'llm_stream_done',finish_reason:'error',error:'stopped',code:'turn_failed'});turn.finish();}return Promise.resolve(new Response('{}',{status:200,headers:{'Content-Type':'application/json'}}));}
		if(String(url)!=='/api/desktop/chat/stream')return real(url,options);
		const turn={body:JSON.parse(options.body),aborted:false},encoder=new TextEncoder();
		turns.push(turn);
		const stream=new ReadableStream({start(controller){
			turn.send=event=>controller.enqueue(encoder.encode('data: '+JSON.stringify(event)+'\n\n'));
			turn.say=text=>turn.send({event:'llm_stream_delta',content:text});
			turn.finish=()=>{turn.over=true;controller.enqueue(encoder.encode('data: [DONE]\n\n'));controller.close();};
			turn.end=text=>{turn.send({event:'final_response',detail:text});turn.finish();};
			turn.cut=()=>{turn.over=true;controller.close();};
			options.signal.addEventListener('abort',()=>{if(turn.over)return;turn.over=true;turn.aborted=true;controller.error(new DOMException('stopped','AbortError'));});
		}});
		return Promise.resolve(new Response(stream,{status:200,headers:{'Content-Type':'text/event-stream'}}));
	};
	window.csAura={
		turns,log:()=>csView('aura').querySelector('[role="log"]'),box:()=>csView('aura').querySelector('[name="message"]'),
		type(text){const box=csAura.box();box.value=text;box.dispatchEvent(new Event('input',{bubbles:true}));},
		async ask(text){const count=turns.length;csAura.type(text);csView('aura').querySelector('[data-agent-form]').requestSubmit();await csWait(()=>turns.length>count,3000);return turns.at(-1);},
		// A while, and then until nothing in the view changes any more: a busy computer draws later.
		settle:()=>new Promise(resolve=>{
			const start=performance.now();let last=start,frames=0;
			const watch=new MutationObserver(()=>{last=performance.now();frames=0;});
			watch.observe(csView('aura'),{subtree:true,childList:true,characterData:true,attributes:true});
			const look=()=>{const now=performance.now();if((now-start>160&&now-last>100&&++frames>2)||now-start>3000){watch.disconnect();resolve();}else requestAnimationFrame(look);};
			requestAnimationFrame(look);
		}),
		last:()=>[...csView('aura').querySelectorAll('.cs-agent-message.agent')].at(-1)
	};
	CodeStudioApp.command('showView',['aura']);csState().aura.conversation.mode='ask';
	return true;
}`

func TestCodeStudioAuraBrowser(t *testing.T) {
	page, check, _, _ := newCodeStudioSurface(t, 1400, 840)
	page.MustEval(auraStreamFixture)

	check("a draft survives views, docks, layouts and a workspace that is read again", `async()=>{
		csAura.type('halb getippt');
		csAura.box().focus();csAura.box().setSelectionRange(4,4);
		const box=csAura.box();
		csTab('preview').click();csTab('aura').click();
		csDeck().querySelector('[data-command="right-dock"]').click();csDeck().querySelector('[data-command="right-dock"]').click();
		csDeck().querySelector('[data-deck-layout="review"]').click();csDeck().querySelector('[data-deck-layout="code"]').click();
		await CodeStudioApp.refreshFiles('/workspace',csState().windowId);
		CodeStudioApp.command('showView',['aura']);await csSurface.frame();
		return csAura.box()===box&&box.value==='halb getippt'&&box.selectionStart===4?'':'field '+(csAura.box()===box)+' "'+box.value+'" at '+box.selectionStart;
	}`)
	check("the text of the model stays text", `async()=>{
		const turn=await csAura.ask('Zeig mir etwas');
		turn.say('Ein <img src=x onerror="window.auraHit=1"> und <script>window.auraHit=2<\/script>\n\n');
		turn.say('![Bild](https://evil.example/pixel.png) [Klick](javascript:alert(1)) [Daten](data:text/html,x) [gut](https://example.org/) [Datei](main.go:3)\n\n');
		await csAura.settle();
		const view=csView('aura'),links=[...view.querySelectorAll('.cs-md a')].map(link=>link.getAttribute('href')),problems=[];
		if(view.querySelector('.cs-md :is(img,script,iframe,svg)'))problems.push('an element of the model came to life');
		if(window.auraHit)problems.push('a script of the model ran');
		if(links.join(' ')!=='https://example.org/ #')problems.push('links '+links.join(' '));
		if(!view.textContent.includes('<img src=x'))problems.push('the text is missing');
		if(view.querySelector('.cs-md a[href^="https"]').rel!=='noopener noreferrer')problems.push('the link keeps its opener');
		if(turn.body.message!=='Zeig mir etwas'||!turn.body.context)problems.push('request '+JSON.stringify(turn.body).slice(0,200));
		if(csAura.box().value)problems.push('the field still holds the sent text');
		window.csTurn=turn;
		return problems.join('; ');
	}`)
	check("the log follows the end, but never a reader who has scrolled up", `async()=>{
		const lines=(from,count)=>Array.from({length:count},(_,i)=>'Absatz '+(from+i)+' über Bahnen und Zeiten.\n\n').join('');
		const log=csAura.log(),end=()=>log.scrollHeight-log.clientHeight-log.scrollTop,jump=csView('aura').querySelector('.cs-aura-jump'),problems=[];
		csTurn.say(lines(1,40));await csAura.settle();
		if(end()>2)problems.push('does not follow: '+end());
		log.scrollTop=200;await csAura.settle();
		const text=[...log.querySelectorAll('.cs-md p')].find(item=>item.textContent.startsWith('Absatz 6 ')),place=text.getBoundingClientRect().top;
		getSelection().selectAllChildren(text);
		csTurn.say(lines(41,40));await csAura.settle();
		if(Math.abs(text.getBoundingClientRect().top-place)>1||log.scrollTop!==200)problems.push('the page moved under the reader to '+log.scrollTop);
		if(!text.isConnected||!getSelection().toString().startsWith('Absatz 6 '))problems.push('the selection was lost');
		if(jump.hidden)problems.push('no way back to the end');
		csTab('preview').click();await csSurface.frame();csTurn.say(lines(81,5));await csAura.settle();csTab('aura').click();await csAura.settle();
		if(log.scrollTop!==200)problems.push('switching the view moved the page to '+log.scrollTop);
		jump.click();csTurn.say(lines(86,10));await csAura.settle();
		if(end()>2||!jump.hidden)problems.push('after the jump it does not follow: '+end());
		return problems.join('; ');
	}`)
	check("steps are short lines, and stop keeps what is there and what was typed meanwhile", `async()=>{
		const step=(state)=>csTurn.send({type:'agent_action',payload:{id:'a1',correlation_id:'a1',tool_name:'execute_shell',operation:'',subject:'go test ./...',state,status:state,duration_ms:900}});
		step('started');await csAura.settle();
		const row=csAura.last().querySelector('.cs-step'),problems=[];
		if(row?.dataset.state!=='running')problems.push('no running step');
		step('succeeded');await csAura.settle();
		if(csAura.last().querySelector('.cs-step')!==row||row.dataset.state!=='done'||row.querySelector('code')?.textContent!=='go test ./...')problems.push('step '+row.outerHTML.slice(0,200));
		csAura.type('das Nächste');
		csView('aura').querySelector('[data-agent-stop]').click();await csAura.settle();
		if(!csTurn.stopped||csTurn.aborted||csState().aura.running)problems.push('the task still runs');
		if(!csAura.last().querySelector('.cs-aura-end')||!csAura.last().textContent.includes('Absatz 95 '))problems.push('the answer so far is gone');
		if(csAura.box().value!=='das Nächste'||document.activeElement!==csAura.box())problems.push('the text typed meanwhile is gone');
		return problems.join('; ');
	}`)
	check("a connection that breaks says so and the task can be sent again", `async()=>{
		const turn=await csAura.ask('Bau es um');turn.say('Ich fange an');await csAura.settle();turn.cut();await csAura.settle();
		const again=csAura.last().querySelector('[data-agent-again]');
		if(!again||again.hidden||!csAura.last().textContent.includes('Ich fange an'))return 'no way on: '+csAura.last().textContent;
		const count=csAura.turns.length;again.click();await csWait(()=>csAura.turns.length>count,3000);
		const next=csAura.turns.at(-1);next.end('Fertig');await csAura.settle();
		return next.body.message==='Bau es um'&&csAura.last().textContent.includes('Fertig')?'':'sent '+next.body.message;
	}`)
	check("nothing is cut in a dock of 280 px", `async()=>{
		const turn=await csAura.ask('Ein_sehr_langes_Wort_das_nirgends_umbricht_und_trotzdem_ganz_zu_lesen_sein_muss_ohne_Ende');
		turn.say('Lauf `+"`/workspace/ein/sehr/langer/pfad/der/kein/ende/nimmt/datei_mit_langem_namen.go`"+` an:\n\n`+"```go\\nfunc langerName(ersterWert, zweiterWert, dritterWert string) (ergebnis map[string]string, err error)\\n```"+`\n\n| Name | Wert | Bemerkung |\n| - | - | - |\n| eins | zwei | drei vier fünf sechs |\n');
		turn.end('');await csAura.settle();
		const app=csRoot();app.style.setProperty('--cs-right','280px');csSurface.dock('right').style.width='280px';await csSurface.frame();
		const view=csView('aura'),right=view.getBoundingClientRect().right,wide=view.offsetWidth;
		const cut=[...view.querySelectorAll('*')].filter(el=>el.getClientRects().length&&el.getBoundingClientRect().right>right+1&&!el.closest('pre,.cs-md-table')).map(el=>el.tagName+'.'+el.className);
		csSurface.dock('right').style.width='';app.style.removeProperty('--cs-right');
		return wide>281?'the view is '+wide+' px wide':csAura.log().scrollWidth>csAura.log().clientWidth?'the log scrolls sideways':[...new Set(cut)].slice(0,5).join(', ');
	}`)
	check("a read-only desktop names the reason", `async()=>{
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}));await csSurface.frame();
		csAura.type('Hallo');
		const view=csView('aura'),send=view.querySelector('.cs-agent-send'),note=view.querySelector('.cs-aura-gate'),kept=csAura.box().value,count=csAura.turns.length;
		view.querySelector('[data-agent-form]').requestSubmit();
		if(!csShown(note)||!note.textContent||!send.disabled||csAura.turns.length!==count)return 'read-only: "'+note.textContent+'" '+send.disabled;
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:false}}));await csSurface.frame();
		return kept==='Hallo'&&!csShown(note)&&!send.disabled?'':'after the switch: '+note.textContent+' '+send.disabled+' '+kept;
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}

// The frame of the preview keeps its page through every device size, and a file that is missing gets a way out.
func TestCodeStudioPreviewDevicesBrowser(t *testing.T) {
	_, check, _, backend := newCodeStudioSurface(t, 1400, 840)
	backend.mu.Lock()
	backend.files["/workspace/index.html"] = "<!doctype html><html><head><title>Fixture</title></head><body><h1>Vorschau</h1><script>for(let i=0;i<3;i++)console.error('boom')</script></body></html>"
	backend.mu.Unlock()
	check("device sizes change the frame, not the page", `async()=>{
		await CodeStudioApp.openFile('/workspace/index.html',true,csState().windowId);
		csRoot().querySelector('[data-hp-eye]').click();
		const view=csView('preview'),frame=view.querySelector('[data-hp-frame]'),problems=[];let loads=0;
		frame.addEventListener('load',()=>loads++);
		await csWait(()=>csState().htmlPreview?.status==='ready'&&loads===1,15000);
		loads=0;
		for(const [index,width] of [[1,375],[2,768],[3,1280],[0,frame.clientWidth]]){
			view.querySelector('[data-hp-action="device"]').click();
			const items=await csWait(()=>{const list=[...document.querySelectorAll('.cs-menu-item[role="menuitemradio"]')];return list.length===4&&list;},3000);
			items[index].click();await csSurface.frame();await new Promise(resolve=>setTimeout(resolve,120));
			if(frame.clientWidth!==width)problems.push('size '+index+' is '+frame.clientWidth+' px wide, want '+width);
		}
		if(view.querySelector('[data-hp-frame]')!==frame||loads)problems.push('the page was loaded again '+loads+' times');
		return problems.join('; ');
	}`)
	check("messages that repeat are one line, and Aura gets them as data beside a draft", `async()=>{
		const view=csView('preview');
		await csWait(()=>view.querySelector('[data-hp-console-count]').textContent==='3',5000);
		view.querySelector('[data-hp-action="console"]').click();await csSurface.frame();
		const entries=view.querySelectorAll('.cs-hp-console-entry');
		if(entries.length!==1||!entries[0].textContent.includes('boom'))return entries.length+' lines';
		view.querySelector('[data-hp-action="ask"]').click();
		await csWait(()=>csShown(csView('aura')),3000);
		const box=csView('aura').querySelector('[name="message"]'), {attachments,running}=csState().aura;
		return box.value.includes('`+"`index.html`"+`')&&!box.value.includes('boom')&&attachments.some(({kind,text})=>kind==='output'&&text.includes('boom'))&&!running?'':'draft '+box.value+' '+JSON.stringify(attachments);
	}`)
	check("a file that is missing names its path and lets the reader choose another", `async()=>{
		CodeStudioApp.command('openPreview',['/workspace/gibtsnicht.html']);
		await csWait(()=>csState().htmlPreview.status==='error',9000);
		const card=csView('preview').querySelector('[data-hp-card]');
		return csShown(card)&&csView('preview').querySelector('[data-hp-address]').value.includes('gibtsnicht.html')&&card.querySelectorAll('button').length?'':card.textContent;
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}

// remoteComputersFixture stands for the routes of other computers: "neu" has an unknown key, "anders" another key than
// before, "stumm" does not answer, and "alpha" holds the saved folder. Its messages carry words that must not be shown.
const remoteComputersFixture = `()=>{
	const real=window.fetch.bind(window),calls=[],print='SHA256:pQ0f7m2sX8Lk1vZr4TnB9wYcE6uHd3JgKa5NqRo+PiM',trusted=new Set();
	const devices=['alpha','neu','anders','stumm'].map((name,i)=>({id:name,name,host:'10.0.0.'+(i+1),port:22,username:'pi'}));
	const saved={id:'ws-alpha',kind:'ssh',device_id:'alpha',device_name:'alpha',host:'10.0.0.1',port:22,user:'pi',root:'/home/pi/orbit',label:'',last_used_at:'2026-12-20T10:00:00Z',connected:false};
	const say=(status,body)=>Promise.resolve(new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}}));
	const key=code=>say(409,{code,error:'INTERN key trouble',host:'10.0.0.2:22',key_type:'ssh-ed25519',fingerprint:print});
	window.csRemote={calls,print,answer:null};
	window.fetch=(input,options)=>{
		const url=new URL(String(input),location.href),path=url.pathname,method=options?.method||'GET',body=options?.body?JSON.parse(options.body):null;
		if(!path.startsWith('/api/code-studio/workspaces')&&!path.startsWith('/api/code-studio/remote/'))return real(input,options);
		calls.push({path,method,body});
		if(path.endsWith('/remote/devices')&&method==='POST'){const answer=csRemote.answer;return answer?say(answer[0],answer[1]):say(201,{status:'ok',device:{id:'frisch',name:body.name,host:body.host,port:body.port,username:body.username}});}
		if(path.endsWith('/remote/devices'))return say(200,{devices});
		if(path.endsWith('/remote/trust')){trusted.add(body.device_id);return say(200,{status:'ok'});}
		if(path.endsWith('/remote/browse')){
			const id=url.searchParams.get('device_id'),at=url.searchParams.get('path')||'/home/pi';
			if(id==='neu'&&!trusted.has(id))return key('unknown_host_key');
			if(id==='anders')return key('host_key_mismatch');
			if(id==='stumm')return say(502,{code:'ssh_unreachable',error:'INTERN dial tcp 10.0.0.4:22'});
			return say(200,{path:at,entries:[{name:'src',type:'directory'}]});
		}
		if(path.endsWith('/connect'))return say(200,{workspace:{...saved,connected:true}});
		return say(200,{workspaces:[{id:'local',kind:'local'},saved]});
	};
	window.csDialog=async()=>{if(!document.querySelector('.cs-wsd'))CodeStudioApp.command('openConnectDialog');return csWait(()=>document.querySelector('[data-wsd-host="stumm"]')&&document.querySelector('.cs-wsd'),5000);};
	return true;
}`

func TestCodeStudioConnectDialogBrowser(t *testing.T) {
	page, check, _, _ := newCodeStudioSurface(t, 1400, 840)
	page.MustEval(remoteComputersFixture)

	check("the fingerprint can be compared, and a different one blocks the button", `async()=>{
		const dialog=await csDialog();dialog.querySelector('[data-wsd-host="neu"]').click();
		const trust=await csWait(()=>dialog.querySelector('[data-wsd-trust]'),5000),field=dialog.querySelector('[data-wsd-compare]'),result=dialog.querySelector('[data-wsd-compare-result]'),problems=[];
		const paste=text=>{field.value=text;field.dispatchEvent(new Event('input',{bubbles:true}));return result.dataset.csTone+(trust.disabled?' blocked':' free');};
		const groups=[...dialog.querySelectorAll('.cs-wsd-fingerprint code span')].map(part=>part.textContent);
		if(groups.length!==12||groups.join('')!==csRemote.print)problems.push('fingerprint '+groups.join('|'));
		if(paste('256 '+csRemote.print+' root@neu (ED25519)')!=='success free')problems.push('the same key: '+result.textContent);
		if(paste(csRemote.print.replace('pQ0f','pQ0F'))!=='danger blocked')problems.push('another key: '+result.textContent);
		if(paste('')!=='muted free')problems.push('an empty field: '+result.textContent);
		paste(csRemote.print);csKey(field,{key:'Enter'});
		await csWait(()=>dialog.querySelector('[data-wsd-embed]:not([hidden]) .vd-file-dialog-row'),5000);
		const calls=csRemote.calls.filter(call=>call.path.endsWith('/trust'));
		if(calls.length!==1||calls[0].body.fingerprint!==csRemote.print)problems.push('trust calls '+JSON.stringify(calls));
		return problems.join('; ');
	}`)
	check("a changed key and a silent computer name cause and remedy, without the words of the server", `async()=>{
		const dialog=await csDialog(),problems=[];
		dialog.querySelector('[data-wsd-host="anders"]').click();
		const changed=await csWait(()=>dialog.querySelector('[data-wsd-trouble="host_key_mismatch"]'),5000);
		if(dialog.querySelector('[data-wsd-trust]'))problems.push('a changed key can be trusted with one click');
		if(!changed.textContent.includes('ssh-keygen -R 10.0.0.3'))problems.push('no way out: '+changed.textContent);
		dialog.querySelector('[data-wsd-host="stumm"]').click();
		const silent=await csWait(()=>dialog.querySelector('[data-wsd-trouble="unreachable"]'),5000);
		if(!silent.querySelector('h3').textContent.includes('stumm')||!silent.querySelector('p').textContent||!silent.querySelector('[data-wsd-retry]'))problems.push('card '+silent.textContent);
		if(dialog.textContent.includes('INTERN'))problems.push('the text of the server is on the page');
		return problems.join('; ');
	}`)
	check("a password stays in its field and nowhere else", `async()=>{
		const dialog=await csDialog(),secret='geheim-4711',logged=[],problems=[];
		const loud=['log','warn','error','info'].map(name=>[name,console[name]]);loud.forEach(([name])=>{console[name]=(...args)=>logged.push(args.map(String).join(' '));});
		try{
			dialog.querySelector('[data-wsd-new-host]').click();
			const form=await csWait(()=>dialog.querySelector('[data-wsd-form]'),3000),field=form.elements;
			field.host.value='pi@10.0.0.9:2222';field.host.dispatchEvent(new Event('change',{bubbles:true}));field.password.value=secret;
			if([field.host.value,field.port.value,field.username.value].join(' ')!=='10.0.0.9 2222 pi')problems.push('address '+field.host.value);
			csRemote.answer=[409,{error:'INTERN name taken '+secret}];form.requestSubmit();
			await csWait(()=>field.name.getAttribute('aria-invalid')==='true',5000);
			const seen=new WeakSet(),holds=(value,depth)=>{
				if(typeof value==='string')return value.includes(secret);
				if(!value||typeof value!=='object'||value instanceof Node||value===window||depth>6||seen.has(value))return false;
				seen.add(value);return Object.values(value).some(item=>holds(item,depth+1));
			};
			if(holds(csState(),0))problems.push('the state holds the password');
			if(dialog.outerHTML.includes(secret)||dialog.textContent.includes('INTERN'))problems.push('the page shows the password or the text of the server');
			csRemote.answer=null;field.name.value='Garage';form.requestSubmit();
			await csWait(()=>!dialog.querySelector('[data-wsd-form]'),5000);
			const sent=csRemote.calls.filter(call=>call.method==='POST'&&call.path.endsWith('/devices')).at(-1).body;
			if(sent.secret!==secret||sent.name!=='Garage'||sent.auth!=='password')problems.push('request '+JSON.stringify({...sent,secret:'…'}));
			if([...dialog.querySelectorAll('input')].some(item=>item.value.includes(secret)))problems.push('a field still holds the password');
			if([localStorage,sessionStorage].some(store=>JSON.stringify({...store}).includes(secret)))problems.push('the browser stored the password');
			if(logged.some(line=>line.includes(secret)||line.includes('INTERN')))problems.push('the log holds it');
		}finally{loud.forEach(([name,run])=>{console[name]=run;});}
		return problems.join('; ');
	}`)
	page.MustEval(`async()=>{const dialog=await csDialog();dialog.querySelector('[data-wsd-search]').focus();}`)
	page.Keyboard.MustType(input.ArrowDown, input.Enter)
	check("the keyboard opens a saved folder", `async()=>{
		await csWait(()=>!document.querySelector('.cs-wsd')&&csState().workspaceId==='ws-alpha',8000);
		const calls=csRemote.calls.filter(call=>call.method==='POST'&&call.path==='/api/code-studio/workspaces');
		return calls.length?'the saved folder was created again':'';
	}`)
	check("the menu names the state of each connection, also while it is open", `async()=>{
		const status=csRoot().querySelector('[data-status-remote]');status.click();
		const row=()=>[...document.querySelectorAll('.cs-ws-menu [role="menuitemradio"]')].find(item=>item.textContent.includes('orbit'));
		await csWait(()=>row()?.dataset.tone==='connected',3000);
		const words=row().querySelector('.cs-menu-detail').textContent;
		CodeStudioApp.command('switchWorkspace',['local']);
		await csWait(()=>csState().workspaceId==='local',8000);status.click();
		await csWait(()=>row()?.dataset.tone==='disconnected',3000);
		return words&&row().querySelector('.cs-menu-detail').textContent!==words?'':'the state is not named: '+words;
	}`)
	page.MustSetViewport(390, 844, 1, false)
	check("a narrow window shows the actions of one step only, and Escape goes one step back", `async()=>{
		const dialog=await csDialog(),footer=()=>csShown(dialog.querySelector('[data-wsd-footer]')),step=()=>dialog.dataset.step,problems=[];
		if(footer())problems.push('footer under the list');
		dialog.querySelector('[data-wsd-new-host]').click();await csWait(()=>dialog.querySelector('[data-wsd-form]'),3000);
		if(footer())problems.push('footer under the form');
		csKey(document.activeElement,{key:'Escape'});await csSurface.frame();
		if(dialog.querySelector('[data-wsd-form]')||!dialog.isConnected)problems.push('Escape does not lead back from the form');
		dialog.querySelector('[data-wsd-host="anders"]').click();await csWait(()=>dialog.querySelector('[data-wsd-trouble]'),5000);
		if(footer()||step()!=='folder')problems.push('footer under a trouble card in step '+step());
		if(!csShown(dialog.querySelector('[data-wsd-close]')))problems.push('no close button');
		dialog.querySelector('[data-wsd-back]').click();await csSurface.frame();
		if(step()!=='list')problems.push('back leads to '+step());
		dialog.querySelector('[data-wsd-host="alpha"]').click();await csWait(()=>dialog.querySelector('.vd-file-dialog-row')&&!dialog.querySelector('[data-wsd-open]').disabled,5000);
		if(!footer())problems.push('no way to open the folder');
		csKey(document.activeElement,{key:'Escape'});await csSurface.frame();
		if(document.querySelector('.cs-wsd'))problems.push('Escape does not close the dialog');
		return problems.join('; ');
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}
