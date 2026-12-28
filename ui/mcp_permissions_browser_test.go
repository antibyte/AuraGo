package ui

import "testing"

func TestMCPPermissionsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOrigin(t, "de", false) + "/config#overview")
	defer page.MustClose()
	waitForJSBool(t, page, `()=>!!document.querySelector('.pw-overview-card')`)
	page.MustEval(`()=>{const original=window.fetch;window.fetch=async(url,opts)=>{
 if(url==='/api/mcp-server/tools')return new Response(JSON.stringify(['query_memory','execute_shell']));
 if(url==='/api/mcp-server/vscode-bridge')return new Response(JSON.stringify({recommended_tools:['ask_aurago','execute_shell'],clients:{
  vscode:{label:'VS Code',config:'{"fixture":"vscode"}'},
  cursor:{label:'Cursor',config:'{"fixture":"cursor"}'},
  claude_desktop:{label:'Claude Desktop',config:'{"fixture":"claude"}'}}}));
 return original(url,opts);};}`)
	for _, bridge := range []bool{false, true} {
		page.MustEval(`async bridge=>{configData.mcp_server={enabled:true,require_auth:true,vscode_debug_bridge:bridge,allowed_tools:['query_memory']};AuraConfigState.init(configData);await selectSection('mcp_server',{scrollBehavior:'auto'});}`, bridge)
		waitForJSBool(t, page, `()=>document.querySelectorAll('.mcp-tool-cb').length>=2`)
		if !page.MustEval(`()=>document.getElementById('mcp-allowed-tools-state').value==='["query_memory"]' && !document.querySelector('.mcp-tool-cb[value="execute_shell"]').checked`).Bool() {
			t.Fatal("render expanded saved scope")
		}
		page.MustEval(`()=>{document.querySelectorAll('.mcp-tool-cb').forEach(cb=>cb.checked=true);mcpUpdateAllowedTools();}`)
		if !page.MustEval(`()=>JSON.parse(document.getElementById('mcp-allowed-tools-state').value).length===document.querySelectorAll('.mcp-tool-cb').length`).Bool() {
			t.Fatal("select-all encoded as empty")
		}
		page.MustEval(`async()=>{const saved=JSON.parse(document.getElementById('mcp-allowed-tools-state').value);configData.mcp_server.allowed_tools=saved;await selectSection('mcp_server',{scrollBehavior:'auto'});}`)
		waitForJSBool(t, page, `()=>document.querySelectorAll('.mcp-tool-cb').length>=2`)
		if !page.MustEval(`()=>[...document.querySelectorAll('.mcp-tool-cb')].every(cb=>cb.checked)`).Bool() {
			t.Fatal("reload lost selection")
		}
	}
	page.MustEval(`async()=>{configData.mcp_server.allowed_tools=[];await selectSection('mcp_server',{scrollBehavior:'auto'});}`)
	waitForJSBool(t, page, `()=>document.querySelectorAll('.mcp-tool-cb').length>=2`)
	for i := 0; i < 2; i++ {
		page.MustEval(`()=>{const toggle=document.querySelector('[data-path="mcp_server.vscode_debug_bridge"]');toggle.checked=!toggle.checked;mcpToggleVSCodeBridge(toggle);}`)
		waitForJSBool(t, page, `()=>document.querySelectorAll('.mcp-tool-cb').length>=2`)
	}
	if !page.MustEval(`()=>document.getElementById('mcp-allowed-tools-state').value==='[]'`).Bool() {
		t.Fatal("toggle granted tools")
	}
	page.MustEval(`async()=>await mcpApplyBridgePreset(document.getElementById('mcp-apply-preset'))`)
	if !page.MustEval(`()=>JSON.stringify(configData.mcp_server.allowed_tools)==='["ask_aurago","execute_shell"]'`).Bool() {
		t.Fatal("explicit preset not applied")
	}
	page.MustEval(`async()=>await selectSection('mcp',{scrollBehavior:'auto'})`)
	if !page.MustEval(`()=>document.querySelector('.section-header')?.textContent.includes('Externe MCP-Server')`).Bool() {
		t.Fatal("external MCP client section is not distinguished from AuraGo's server")
	}
	if !page.MustEval(`()=>mcpValidateServerEntry({name:'fixture',transport:'stdio',runtime:'docker',command:'',docker_command:'server'}) && !mcpValidateServerEntry({name:'fixture',transport:'stdio',runtime:'local',command:''})`).Bool() {
		t.Fatal("Docker-only command validation differs from runtime")
	}
	page.MustEval(`async()=>await selectSection('mcp_server',{scrollBehavior:'auto'})`)
	waitForJSBool(t, page, `()=>document.querySelector('.section-header')?.textContent.includes('AuraGo-MCP-Server')&&!!document.querySelector('#mcp-vscode-config')`)
	if !page.MustEval(`()=>{
 const buttons=[...document.querySelectorAll('.mcp-client-btn')];
 const output=document.getElementById('mcp-vscode-config');
 const label=document.querySelector('label[for="mcp-vscode-config"]');
 return buttons.length===3&&buttons.every(button=>button.getAttribute('aria-label')===button.textContent.trim())&&
  buttons.filter(button=>button.getAttribute('aria-pressed')==='true').length===1&&
  buttons.find(button=>button.dataset.client==='vscode')?.getAttribute('aria-pressed')==='true'&&
  !!label&&label.textContent.trim()!==''&&output.labels?.length===1&&output.readOnly;
}`).Bool() {
		t.Fatal("MCP client controls do not expose distinct names and selected state")
	}
	page.MustEval(`()=>document.querySelector('.mcp-client-btn[data-client="cursor"]').click()`)
	if !page.MustEval(`()=>document.querySelector('.mcp-client-btn[data-client="cursor"]').getAttribute('aria-pressed')==='true'&&document.querySelector('.mcp-client-btn[data-client="vscode"]').getAttribute('aria-pressed')==='false'&&document.getElementById('mcp-vscode-config').value.includes('cursor')`).Bool() {
		t.Fatal("MCP client selection did not synchronize the template and pressed state")
	}
	page.MustEval(`async()=>{configData.browser_automation={enabled:true};configData.tools.browser_automation={enabled:true};await selectSection('browser_automation',{scrollBehavior:'auto'});}`)
	waitForJSBool(t, page, `()=>document.querySelector('.toggle[role="switch"][aria-labelledby="ba-integration-enabled-label"]')?.getAttribute('aria-checked')==='true'`)
	if !page.MustEval(`()=>{
 const toggle=document.querySelector('.toggle[role="switch"][aria-labelledby="ba-integration-enabled-label"]');
 const label=document.getElementById('ba-integration-enabled-label');
 return !!toggle&&toggle.tabIndex===0&&label.textContent.includes('Browserautomatisierung');
}`).Bool() {
		t.Fatal("Browser Automation integration switch has no service-specific accessible label")
	}
	page.MustEval(`()=>{const toggle=document.querySelector('.toggle[role="switch"][aria-labelledby="ba-integration-enabled-label"]');toggle.focus();toggle.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true}));}`)
	waitForJSBool(t, page, `()=>document.querySelector('.toggle[role="switch"][aria-labelledby="ba-integration-enabled-label"]')?.getAttribute('aria-checked')==='false'`)
}
