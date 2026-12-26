package ui

import "testing"

// The way from "no network" over the settings to a container that has it, in a real browser: container-network.js.

const codeStudioNetworkLab = `()=>{
	Object.assign(lab,{
		item:()=>document.querySelector('.cs-status-item[data-network="none"]'),
		question:()=>document.querySelector('.cs-ask [data-choice="replace"]')?.closest('.cs-ask'),
		answer:async choice=>{const ask=await lab.wait('the question',lab.question);ask.querySelector('[data-choice="'+choice+'"]').click();await lab.wait('its end',()=>!lab.question());return ask;},
		back:async()=>{window.dispatchEvent(new Event('focus'));await lab.pause(250);},
		away:()=>!lab.one('[data-ws-banner]').hidden
	});
	window.opened=[];
	window.open=url=>{opened.push(url);return null;};
	return true;
}`

func TestCodeStudioNetworkBrowser(t *testing.T) {
	d := newCsToolsTest(t, map[string]string{"shop/package.json": `{"name":"shop","scripts":{"dev":"vite"},"dependencies":{"vite":"^7.0.0"}}`})
	d.projectLab()
	d.page.MustEval(codeStudioNetworkLab)
	d.runs.program("git clone", csProgram{Steps: []csStep{{Out: "Receiving objects:  45% (415/921)\r"}}})
	replaced := func(want int) {
		t.Helper()
		d.box.set(func() {
			if d.box.replaced != want {
				t.Fatalf("replaced %d times, want %d", d.box.replaced, want)
			}
		})
	}
	d.box.tools(func(projects *csProjects) { projects.noNetwork = true })
	const setting = `'/config#virtual_desktop?virtual_desktop.code_studio.allow_network'`

	d.step("the status bar says it and leads to the switch", `async()=>{
		await csInner('readContainerStatus')();
		const item=await lab.wait('the item',lab.item),title=item.title;
		item.click();
		await lab.back();
		return {ok:item.tagName==='BUTTON'&&title.includes(kit.tr('missingOffline','The workspace has no network access.'))&&opened.join()===`+setting+`&&!lab.question(),title,opened,tag:item.tagName};
	}`)
	d.step("what needs packages says it as well", `async()=>{
		await kit.start('npm run dev');
		const bar=await lab.wait('the bar',kit.bar);
		return {ok:kit.keys(bar)==='settings,anyway'&&kit.command(bar)==='npm install',keys:kit.keys(bar)};
	}`)
	d.step("a clone is refused, and its button leads there too", `async()=>{
		await lab.open({clone:true});
		lab.paste('address','https://git.example.org/acme/orbit.git');
		lab.press('clone');
		await lab.wait('the refusal',()=>lab.one('[data-project-action="settings"]'));
		const said=lab.trouble();opened.length=0;
		lab.act('settings');
		await lab.back();
		return {ok:said.includes(lab.error('clone','network_disabled'))&&opened.join()===`+setting+`&&!lab.question(),said,opened};
	}`)

	d.box.tools(func(projects *csProjects) { projects.networkWaits = true })
	d.step("whoever comes back from the settings is asked, and not now changes nothing", `async()=>{
		window.dispatchEvent(new Event('focus'));
		const ask=await lab.wait('the question',lab.question),text=lab.said(ask),focus=document.activeElement.dataset.choice;
		const note=kit.tr('networkNotYet','Network access is allowed now. The container gets it when it is replaced.');
		await lab.answer('cancel');
		await lab.back();
		const files=await CodeStudioApp.api.files('/workspace').then(()=>true,()=>false);
		return {ok:text.includes(note)&&focus==='cancel'&&!lab.question()&&!lab.away()&&files&&lab.trouble().includes(lab.error('clone','network_not_yet'))&&!!lab.one('[data-project-action="replace"]')&&lab.item().title.includes(note)&&kit.keys(kit.bar())==='replace,anyway',text,focus,files,away:lab.away(),trouble:lab.trouble(),title:lab.item().title,keys:kit.keys(kit.bar())};
	}`)
	replaced(0)
	d.box.set(func() { d.box.refuse = 403 })
	d.step("who may not do it hears why, and the workspace goes on", `async()=>{
		lab.act('replace');
		await lab.answer('replace');
		const notice=await lab.wait('the notice',kit.notice);kit.quiet();
		return {ok:notice.includes(kit.tr('containerAskAdmin','Only an administrator of AuraGo may do that.'))&&!lab.away()&&!!lab.item(),notice,away:lab.away()};
	}`)
	replaced(0)
	d.step("after a yes the container gets its network, and the clone goes on by itself", `async()=>{
		lab.act('replace');lab.one('[data-project-action="replace"]')?.click();
		const seen=new Set(),watch=setInterval(()=>seen.add(lab.trouble()+' '+!!lab.one('.cs-project-buttons [data-key="clone"][disabled]')),15);
		await lab.answer('replace');
		await lab.wait('the clone',()=>lab.share()==='45');
		clearInterval(watch);
		const said=[...seen],starts=kit.tr('starting','Starting container…');
		return {ok:!lab.item()&&!lab.away()&&lab.clones().length===1&&said.includes(starts+' true')&&!said.some(s=>s.includes(starts)&&s.includes('…')&&s.endsWith('false')),clones:lab.clones(),away:lab.away(),said};
	}`)
	replaced(1)
	d.step("and packages can be installed", `async()=>{
		lab.press('background');await lab.gone();
		return {ok:kit.keys(kit.bar())==='install,anyway',keys:kit.keys(kit.bar())};
	}`)

	d.box.tools(func(projects *csProjects) { projects.noNetwork, projects.networkWaits = true, true })
	d.step("the settings already allow it: the status bar asks at once", `async()=>{
		await csInner('readContainerStatus')();
		opened.length=0;
		(await lab.wait('the item',lab.item)).click();
		await lab.answer('cancel');
		return {ok:!opened.length};
	}`)
	d.step("a clone that was refused hears that the network has come by another way", `async()=>{
		await lab.open({clone:true});
		lab.paste('address','https://git.example.org/acme/comet.git');
		lab.press('clone');
		await lab.wait('the refusal',()=>lab.one('[data-project-action="replace"]'));
		lab.item().click();
		await lab.answer('replace');
		await lab.wait('the end of the refusal',()=>!lab.trouble());
		const ready=!lab.one('.cs-project-buttons [data-key="clone"]').disabled,clones=lab.clones().length;
		lab.press('cancel');await lab.gone();
		return {ok:ready&&clones===1&&!lab.item(),ready,clones};
	}`)
	replaced(2)

	d.box.tools(func(projects *csProjects) { projects.noNetwork, projects.networkWaits = true, true })
	d.step("the item is back", `async()=>{await csInner('readContainerStatus')();return {ok:!!lab.item()};}`)
	d.step("a read-only desktop replaces nothing and says why", `async()=>{
		const readonly=csInner('tr')('codeStudio.readOnlyReason','The desktop is read-only.'),before=kit.bar();
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}));
		await lab.wait('the status bar',()=>lab.item()&&lab.item().tagName!=='BUTTON');
		lab.item().click();await lab.pause(150);
		return {ok:!!before&&!lab.question()&&lab.item().title.includes(readonly),title:lab.item().title};
	}`)
	replaced(2)
	d.step("no errors in the browser", `()=>({ok:!fixtureErrors.length})`)
}
