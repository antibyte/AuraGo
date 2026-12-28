package ui

import (
	"fmt"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

func TestConfigCoAgentsCheatsheetKeyboardBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOrigin(t, "en", false) + "/config#overview").Timeout(60 * time.Second)
	defer page.MustClose()
	waitForJSBool(t, page, `()=>!!document.querySelector('.pw-overview-card')`)
	page.MustEval(`async()=>{
 const original=window.fetch.bind(window);
 window.fetch=async(input,options={})=>{
  const url=new URL(typeof input==='string'?input:input.url,location.origin);
  if(url.pathname==='/api/cheatsheets'&&url.searchParams.get('active')==='true')
   return Response.json([{id:'synthetic-guide',name:'Synthetic guide',content:'Synthetic keyboard fixture content.'}]);
  return original(input,options);
 };
 const keys=['researcher','coder','designer','security','writer'];
 const specialists={};for(const key of keys)specialists[key]={enabled:true};
 configData.co_agents={enabled:true,max_concurrent:5,specialists};
 await selectSection('co_agents',{scrollBehavior:'auto'});
 }`)
	waitForJSBool(t, page, `()=>document.querySelectorAll('.ca-card [data-ca-cheatsheet-action="pick"]').length===5`)
	if !page.MustEval(`()=>['researcher','coder','designer','security','writer'].every(key=>{
 const card=document.querySelector('.ca-role-'+key),role=card?.querySelector('.ca-card-name')?.textContent.trim();
 const button=card?.querySelector('[data-ca-cheatsheet-action="pick"]');
 return button?.tagName==='BUTTON'&&button.getAttribute('aria-label').includes(role);
 })`).Bool() {
		t.Fatal("each specialist cheat-sheet trigger must include its role in the accessible name")
	}
	page.MustElement(".ca-role-researcher [data-ca-cheatsheet-action='pick']").MustFocus()
	page.Keyboard.MustType(input.Enter)
	waitForJSBool(t, page, `()=>!!document.querySelector('#ca-cs-picker .ca-cs-item')`)
	if !page.MustEval(`()=>document.querySelector('#ca-cs-picker .modal-title').textContent.includes('Researcher')`).Bool() {
		t.Fatal("the picker title must identify the specialist role")
	}
	page.Keyboard.MustType(input.Escape)
	waitForJSBool(t, page, `()=>!document.querySelector('#ca-cs-picker')`)
	if !page.MustEval(`()=>document.activeElement.matches('.ca-role-researcher [data-ca-cheatsheet-action="pick"]')&&!configData.co_agents.specialists.researcher.cheatsheet_id`).Bool() {
		t.Fatal("Escape must cancel without saving and return focus to the role trigger")
	}

	for _, role := range []string{"researcher", "coder", "designer", "security", "writer"} {
		page.MustElement("#ca-cs-" + role + " [data-ca-cheatsheet-action='pick']").MustFocus()
		page.Keyboard.MustType(input.Enter)
		waitForJSBool(t, page, `()=>!!document.querySelector('#ca-cs-picker .ca-cs-item')`)
		page.Keyboard.MustType(input.Tab)
		if !page.MustEval(`()=>document.activeElement.matches('#ca-cs-picker .ca-cs-item')&&getComputedStyle(document.activeElement).outlineStyle!=='none'`).Bool() {
			t.Fatalf("%s picker item is not reachable with visible keyboard focus", role)
		}
		page.Keyboard.MustType(input.Enter)
		waitForJSBool(t, page, fmt.Sprintf(`()=>document.querySelector('#ca-cs-name-%s')?.textContent==='Synthetic guide'`, role))
		if !page.MustEval(`role=>{
 const card=document.querySelector('.ca-role-'+role),name=card.querySelector('.ca-card-name').textContent.trim();
 const remove=card.querySelector('[data-ca-cheatsheet-action="remove"]');
 return configData.co_agents.specialists[role].cheatsheet_id==='synthetic-guide'&&remove===document.activeElement&&remove.getAttribute('aria-label').includes(name);
 }`, role).Bool() {
			t.Fatalf("%s selection did not save or return focus to its named remove control", role)
		}
		page.Keyboard.MustType(input.Enter)
		waitForJSBool(t, page, fmt.Sprintf(`()=>configData.co_agents.specialists.%s.cheatsheet_id===''`, role))
		if !page.MustEval(`role=>{
 const card=document.querySelector('.ca-role-'+role),name=card.querySelector('.ca-card-name').textContent.trim();
 const pick=card.querySelector('[data-ca-cheatsheet-action="pick"]');
 return pick===document.activeElement&&pick.getAttribute('aria-label').includes(name);
 }`, role).Bool() {
			t.Fatalf("%s removal did not return focus to its named picker control", role)
		}
	}
}
