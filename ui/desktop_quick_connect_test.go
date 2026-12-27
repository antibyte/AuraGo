package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDesktopQuickConnectUsesProtocolNeutralCopyAndFilters(t *testing.T) {
	t.Parallel()

	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		path := filepath.Join("lang", "desktop", lang+".json")
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		var values map[string]string
		if err := json.Unmarshal(data, &values); err != nil {
			t.Fatalf("parse %s: %v", path, err)
		}
		if strings.Contains(strings.ToLower(values["desktop.qc_no_devices"]), "ssh server") ||
			strings.Contains(strings.ToLower(values["desktop.qc_no_devices"]), "ssh-server") {
			t.Fatalf("%s keeps SSH-only Quick Connect empty state: %q", path, values["desktop.qc_no_devices"])
		}
	}

	mainText := readDesktopAssetText(t, "js/desktop/main.js")
	body := jsFunctionBodyInWindowMenuTest(t, mainText, "function renderQuickConnect(id, context)")
	for _, marker := range []string{
		`data-qc-filter="${value}"`,
		"['all', 'desktop.qc_filter_all'], ['ssh',",
		"['vnc', 'desktop.qc_protocol_vnc']",
		"let activeProtocolFilter = 'all'",
		"function protocolMatchesFilter(device)",
	} {
		if !strings.Contains(body, marker) {
			t.Fatalf("quick connect missing protocol filter marker %q", marker)
		}
	}
}

func TestDesktopQuickConnectOnlyListsRemoteDevicesBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	for _, theme := range []string{"standard", "fruity"} {
		t.Run(theme, func(t *testing.T) {
			page := newQuickConnectShellPage(t, browser, theme, 1200, 800)
			defer page.Close()
			result := page.MustEval(`async()=>{
                serialShell.cleanup();
                const devices=[
                    {id:'ssh-lab',name:'SSH lab',type:'router',protocol:'ssh',quick_connect:true,ip_address:'192.0.2.10',port:2222},
                    {id:'vnc-lab',name:'VNC lab',type:'desktop',protocol:'vnc',quick_connect:true,ip_address:'192.0.2.11',port:5901},
                    ...[5500,1910,8008,8060,8009].map(port=>({id:'legacy-'+port,name:'Legacy discovery '+port,type:'server',protocol:'ssh',quick_connect:false,ip_address:'192.0.2.14',port})),
                    {id:'unchecked',name:'Unchecked SSH flag',type:'server',protocol:'ssh',ip_address:'192.0.2.15',port:22},
                    ...['generic','server','linux','vm',''].map(type=>({id:'cast-'+(type||'untyped'),name:'Cast '+(type||'untyped'),type,protocol:'none',ip_address:'192.0.2.12',port:8009})),
                    {id:'http-server',name:'HTTP server',type:'server',protocol:'http',ip_address:'192.0.2.13',port:80}
                ];
                const api=window.api;
                window.api=(url,options)=>url==='/api/desktop/integrations/devices?quick_connect=1'?Promise.resolve({devices}):api(url,options);
                serialShell.app=window.__renderQuickConnect('qc');
                const ids=()=>Array.from(document.querySelectorAll('[data-device-id]')).map(node=>node.dataset.deviceId).sort().join(',');
                const filter=value=>document.querySelector('[data-qc-filter="'+value+'"]').click();
                await serialShell.wait(()=>document.querySelector('[data-device-id="ssh-lab"]')&&document.querySelector('[data-serial-profile]'));
                const all=ids();
                filter('ssh');const ssh=ids();
                filter('vnc');const vnc=ids();
                filter('all');
                const search=document.querySelector('.vd-qc-search input');
                search.value='Cast';search.dispatchEvent(new Event('input'));
                const searchHidesUnconnectable=ids()==='';
                search.value='';search.dispatchEvent(new Event('input'));
                filter('serial');
                const serialProfiles=!document.querySelector('[data-serial-list]').hidden&&!!document.querySelector('[data-serial-profile]')&&document.querySelector('[data-device-list]').hidden;
                filter('all');
                applyQuickConnectLaunchContext('qc',{device_id:'cast-generic'});
                await serialShell.wait(()=>document.querySelector('[data-qc-target] button'));
                const targeted=ids();
                const targetDisabled=document.querySelector('[data-qc-target] button').disabled;
                document.querySelector('[data-device-id="cast-generic"]').click();
                applyQuickConnectLaunchContext('qc',{device_id:'legacy-8009'});
                await serialShell.wait(()=>document.querySelector('[data-device-id="legacy-8009"]'));
                const legacyTargetDisabled=document.querySelector('[data-qc-target] button').disabled;
                document.querySelector('[data-device-id="legacy-8009"]').click();
                const noConnection=serialShell.sockets.length===0&&serialShell.rfbs.length===0;
                serialShell.cleanup();
                return {all,ssh,vnc,searchHidesUnconnectable,serialProfiles,targeted,targetDisabled,legacyTargetDisabled,noConnection,errors:window.__shellErrors};
            }`)
			for key, want := range map[string]string{
				"all":      "__aurago-host__,ssh-lab,vnc-lab",
				"ssh":      "__aurago-host__,ssh-lab",
				"vnc":      "vnc-lab",
				"targeted": "__aurago-host__,cast-generic,ssh-lab,vnc-lab",
			} {
				if got := result.Get(key).Str(); got != want {
					t.Errorf("%s devices = %q, want %q", key, got, want)
				}
			}
			for _, key := range []string{"searchHidesUnconnectable", "serialProfiles", "targetDisabled", "legacyTargetDisabled", "noConnection"} {
				if !result.Get(key).Bool() {
					t.Errorf("%s failed: %s", key, result.JSON("", ""))
				}
			}
			if len(result.Get("errors").Arr()) != 0 {
				t.Errorf("browser errors: %s", result.Get("errors").JSON("", ""))
			}
		})
	}
}

func TestDesktopQuickConnectVNCSessionToolbarMarkers(t *testing.T) {
	t.Parallel()

	mainText := readDesktopAssetText(t, "js/desktop/main.js")
	body := jsFunctionBodyInWindowMenuTest(t, mainText, "function renderQuickConnect(id, context)")
	for _, marker := range []string{
		"function renderVNCToolbar(",
		"function setVNCStatus(",
		`class="vd-qc-vnc-toolbar"`,
		`data-vnc-scale="fit"`,
		`data-vnc-scale="native"`,
		`data-vnc-action="view-only"`,
		`data-vnc-action="ctrl-alt-del"`,
		"rfb.sendCtrlAltDel",
		"'desktop.qc_status_' + state",
		`data-vnc-action="disconnect"`,
	} {
		if !strings.Contains(body, marker) {
			t.Fatalf("quick connect missing VNC toolbar marker %q", marker)
		}
	}

	css := readAllDesktopAppCSS(t)
	for _, marker := range []string{
		".vd-qc-vnc-toolbar",
		".vd-qc-vnc-status",
		".vd-qc-vnc-toolbar .vd-qc-btn",
		"min-height: 44px",
	} {
		if !strings.Contains(css, marker) {
			t.Fatalf("quick connect css missing VNC toolbar marker %q", marker)
		}
	}
}

func TestDesktopQuickConnectVNCErrorCodeCopyMarkers(t *testing.T) {
	t.Parallel()

	mainText := readDesktopAssetText(t, "js/desktop/main.js")
	body := jsFunctionBodyInWindowMenuTest(t, mainText, "function renderQuickConnect(id, context)")
	for _, marker := range []string{
		"function vncErrorText(",
		"desktop.qc_vnc_error_device_not_found",
		"desktop.qc_vnc_error_protocol_mismatch",
		"desktop.qc_vnc_error_credential_unavailable",
		"desktop.qc_vnc_error_dial_failed",
		"desktop.qc_vnc_error_auth_failed",
		"desktop.qc_vnc_error_init_failed",
	} {
		if !strings.Contains(body, marker) {
			t.Fatalf("quick connect missing VNC error mapping marker %q", marker)
		}
	}
}

func TestDesktopQuickConnectVNCPreservesErrorOnDisconnectMarkers(t *testing.T) {
	t.Parallel()

	mainText := readDesktopAssetText(t, "js/desktop/main.js")
	body := jsFunctionBodyInWindowMenuTest(t, mainText, "function renderQuickConnect(id, context)")
	for _, marker := range []string{
		"let lastVNCError = null",
		"JSON.parse(reason)",
		"parsed.code",
		"parsed.message",
		"lastVNCError = { message: vncErrorText(code), detail: reason",
		"const state = lastVNCError ? 'error' : 'disconnected'",
		"text: lastVNCError ? lastVNCError.message : t('desktop.qc_disconnected')",
		"detail: lastVNCError ? lastVNCError.detail : ''",
	} {
		if !strings.Contains(body, marker) {
			t.Fatalf("quick connect missing VNC persistent error marker %q", marker)
		}
	}
}

func TestDesktopQuickConnectConsoleContract(t *testing.T) {
	t.Parallel()

	consoleText := readDesktopAssetText(t, "js/desktop/apps/quickconnect-console.js")
	shellText := readDesktopAssetText(t, "js/desktop/apps/quickconnect-launchpad-chat.js")
	for _, marker := range []string{
		"data-qc-statusbar", "data-qc-status-label", "data-qc-status-proto", "data-qc-status-target",
		"data-qc-status-time", "data-qc-status-size", "data-qc-phosphor-toggle", "data-qc-phosphor-label",
		"'role', 'dialog'", "aria-modal", "aurago.quickConnect.phosphor", "function quickConnectTerminalTheme(",
	} {
		if !strings.Contains(consoleText, marker) {
			t.Errorf("quickconnect-console.js missing marker %q", marker)
		}
	}
	for _, marker := range []string{
		"aria-pressed=", "data-conn=", "data-qc-add-server", "data-qc-clear-search", "data-qc-retry",
		`role="tablist"`, `role="tab"`, "data-qc-session-name", "data-qc-devices-head", "data-qc-device-count",
		"QuickConnectConsole.openDialog", "cursorStyle: 'block'",
		"QuickConnectConsole.cleanTerminalText(t('desktop.qc_connecting')", "QuickConnectConsole.cleanTerminalText(endReason)", "QuickConnectConsole.cleanTerminalText(detail)",
	} {
		if !strings.Contains(shellText, marker) {
			t.Errorf("quickconnect-launchpad-chat.js missing marker %q", marker)
		}
	}
	if strings.Contains(shellText, "data-qc-new-serial") {
		t.Error("the sidebar no longer has a New serial connection button")
	}

	newKeys := []string{
		"section_targets", "status_ready", "status_connecting", "status_connected", "status_disconnected",
		"status_error", "no_results", "clear_search", "hint_navigate", "hint_search", "badge_no_credential",
		"phosphor_label", "phosphor_auto", "phosphor_green", "phosphor_amber", "phosphor_ice",
		"session_time", "terminal_size",
	}
	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		var values map[string]string
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/desktop/"+lang+".json")), &values); err != nil {
			t.Fatalf("parse %s: %v", lang, err)
		}
		for _, key := range newKeys {
			if strings.TrimSpace(values["desktop.qc_"+key]) == "" {
				t.Errorf("%s: desktop.qc_%s is empty", lang, key)
			}
		}
		if !strings.Contains(values["desktop.qc_phosphor_label"], "{{name}}") {
			t.Errorf("%s: phosphor label lost its {{name}} placeholder", lang)
		}
	}
}

func TestDesktopQuickConnectConsoleBehaviourBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := newQuickConnectShellPage(t, browser, "standard", 1200, 800)
	defer page.Close()
	result := page.MustEval(`async()=>{
        const key=(target,value)=>target.dispatchEvent(new KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true}));
        const search=()=>document.querySelector('.vd-qc-search input');
        const root=()=>document.querySelector('.vd-quick-connect');
        await serialShell.wait(()=>document.querySelector('[data-device-id="ssh-lab"]'));
        const out={};
        const logo=document.querySelector('.vd-qc-boot-logo');
        out.bootLogo=logo?.getAttribute('src')==='/img/quick-connect-home.webp' && logo.alt==='' &&
            getComputedStyle(logo).pointerEvents==='none' && getComputedStyle(logo).position==='absolute';
        // (a) slash focuses the search, ArrowDown reaches the first row
        document.querySelector('[data-device-id]').focus();
        key(document.activeElement,'/');
        out.slashFocusesSearch=document.activeElement===search();
        key(search(),'ArrowDown');
        out.arrowReachesRow=document.activeElement===document.querySelector('[data-device-id]');
        // (b) no results and the clear button
        search().value='zzz-none';search().dispatchEvent(new Event('input'));
        out.noResults=!!document.querySelector('[data-device-list] .vd-empty')&&document.querySelector('[data-qc-device-count]').textContent==='00';
        document.querySelector('[data-qc-clear-search]').click();
        out.clearWorks=search().value===''&&document.activeElement===search()&&!!document.querySelector('[data-device-id="ssh-lab"]');
        // (c) server dialog
        const add=document.querySelector('[data-qc-add-server]');
        add.focus();add.click();
        const dialog=document.querySelector('.vd-qc-modal-overlay .vd-qc-modal');
        out.dialogRole=!!dialog&&dialog.getAttribute('role')==='dialog'&&dialog.getAttribute('aria-modal')==='true'&&!!document.getElementById(dialog.getAttribute('aria-labelledby'))&&dialog.contains(document.activeElement);
        dialog.querySelector('[data-action="cancel"]').focus();
        key(document.activeElement,'/');
        out.slashStaysInDialog=dialog.contains(document.activeElement);
        key(document.activeElement,'Escape');
        out.escapeClosesAndRestoresFocus=!document.querySelector('.vd-qc-modal-overlay')&&document.activeElement===add;
        // (d) phosphor cycle survives a re-render
        const toggle=()=>document.querySelector('[data-qc-phosphor-toggle]');
        const seen=[root().dataset.qcPhosphor];
        toggle().click();seen.push(root().dataset.qcPhosphor);
        toggle().click();seen.push(root().dataset.qcPhosphor);
        serialShell.cleanup();
        serialShell.app=window.__renderQuickConnect('qc');
        await serialShell.wait(()=>document.querySelector('[data-device-id="ssh-lab"]'));
        out.phosphorCycle=seen.join(',')==='auto,green,amber';
        out.phosphorSurvives=root().dataset.qcPhosphor==='amber';
        toggle().click();toggle().click();
        out.phosphorBackToAuto=root().dataset.qcPhosphor==='auto';
        // (e) SSH row marking survives typing into the search field
        document.querySelector('[data-device-id="ssh-lab"]').click();
        await serialShell.wait(()=>serialShell.sockets.length===1);
        const row=()=>document.querySelector('[data-device-id="ssh-lab"]');
        out.connecting=row().classList.contains('active')&&row().dataset.conn==='connecting'&&document.querySelector('[data-qc-statusbar]').dataset.state==='connecting';
        await serialShell.sockets[0].onmessage({data:new Uint8Array([65]).buffer});
        out.logoLeavesWithBoot=!document.querySelector('.vd-qc-boot-logo');
        search().value='ssh';search().dispatchEvent(new Event('input'));
        out.markSurvivesSearch=row().classList.contains('active')&&row().dataset.conn==='connected'&&document.querySelector('[data-qc-statusbar]').dataset.state==='connected';
        serialShell.cleanup();
        const dirty=['A',String.fromCharCode(27),'[2Jb',String.fromCharCode(7),String.fromCharCode(252),String.fromCharCode(0x9b),'X',String.fromCharCode(13,10)].join('');
        out.cleanText=QuickConnectConsole.cleanTerminalText(dirty)==='A[2Jb'+String.fromCharCode(252)+'X';
        out.errors=window.__shellErrors;
        return out;
    }`)
	for _, key := range []string{"bootLogo", "logoLeavesWithBoot", "slashFocusesSearch", "arrowReachesRow", "noResults", "clearWorks", "dialogRole", "slashStaysInDialog", "escapeClosesAndRestoresFocus", "phosphorCycle", "cleanText", "phosphorSurvives", "phosphorBackToAuto", "connecting", "markSurvivesSearch"} {
		if !result.Get(key).Bool() {
			t.Errorf("%s failed: %s", key, result.JSON("", ""))
		}
	}
	if len(result.Get("errors").Arr()) != 0 {
		t.Errorf("browser errors: %s", result.Get("errors").JSON("", ""))
	}
}

// A running session must survive a second click, a click elsewhere needs an
// answer, and the server must learn the real size and give its reason.
func TestDesktopQuickConnectSessionGuardBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := newQuickConnectShellPage(t, browser, "standard", 1200, 800)
	defer page.Close()
	result := page.MustEval(`async()=>{
        const q=selector=>document.querySelector(selector);
        const wait=serialShell.wait,out={};
        const row=id=>q('[data-device-id="'+id+'"]');
        const dialog=()=>q('.vd-qc-confirm');
        const answer=action=>dialog().querySelector('[data-action="'+action+'"]').click();
        const settle=()=>new Promise(r=>setTimeout(r,20));
        const server=(socket,message)=>socket.onmessage({data:JSON.stringify(message)});
        const connect=async socket=>{socket.readyState=1;await server(socket,{type:'connected'});};
        const inTerminal=()=>document.activeElement===serialShell.terminals[serialShell.terminals.length-1].input;
        await wait(()=>row('ssh-lab')&&q('[data-serial-connect="browser"]'));

        serialShell.fitSize={cols:120,rows:37};
        row('ssh-lab').focus();row('ssh-lab').click();row('ssh-lab').click();
        await wait(()=>serialShell.sockets.length===1);await settle();
        const first=serialShell.sockets[0];
        out.sizeInURL=first.url.endsWith('&cols=120&rows=37');
        out.focusAtStart=inTerminal();
        serialShell.fitSize={cols:100,rows:30};
        first.readyState=1;
        await new Promise(r=>setTimeout(r,80));
        out.nothingBeforeConnected=first.sent.length===0;
        await connect(first);await server(first,{type:'connected'});await first.onmessage({data:new Uint8Array([65]).buffer});
        out.sizeOnConnected=JSON.stringify(first.sent)===JSON.stringify(['{"type":"resize","cols":100,"rows":30}']);
        out.connected=q('[data-qc-statusbar]').dataset.state==='connected';

        row('ssh-lab').focus();row('ssh-lab').click();await settle();
        out.sameRowKeepsSocket=serialShell.sockets.length===1&&first.closeCount===0&&!dialog()&&inTerminal();
        const search=q('.vd-qc-search input');
        search.value='SSH lab';search.dispatchEvent(new Event('input'));search.focus();
        search.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));await settle();
        out.enterKeepsSocket=serialShell.sockets.length===1&&first.closeCount===0&&inTerminal();
        search.value='';search.dispatchEvent(new Event('input'));

        row('vnc-lab').focus();row('vnc-lab').click();row('vnc-lab').click();await settle();
        out.oneQuestion=document.querySelectorAll('.vd-qc-confirm').length===1;
        out.questionText=dialog().querySelector('.vd-qc-confirm-msg').textContent;
        out.cancelFocused=document.activeElement===dialog().querySelector('[data-action="cancel"]');
        out.primaryNotDanger=!!dialog().querySelector('[data-action="ok"].vd-qc-btn-primary')&&!dialog().querySelector('.vd-qc-btn-danger');
        answer('cancel');await settle();
        out.cancelKeepsSocket=!dialog()&&serialShell.rfbs.length===0&&first.closeCount===0&&serialShell.sockets.length===1;
        row('vnc-lab').click();await settle();answer('ok');
        await wait(()=>serialShell.rfbs.length===1);
        out.okSwitches=first.closeCount===1;
        serialShell.rfbs[0].dispatchEvent(new Event('connect'));await settle();
        out.vncFocused=serialShell.rfbs[0].focusCount===1;

        row('ssh-lab').click();await settle();answer('ok');
        await wait(()=>serialShell.sockets.length===2);
        const second=serialShell.sockets[1];await connect(second);

        q('[data-serial-connect="browser"]').click();await settle();
        out.serialAsks=!!dialog()&&q('[data-serial-content]').hidden&&serialShell.ports.length===0;
        answer('cancel');await settle();
        out.serialCancel=second.closeCount===0&&serialShell.ports.length===0&&q('[data-serial-content]').hidden;
        q('[data-serial-profile="browser"]').click();await settle();
        row('ssh-lab').click();await settle();
        out.rowBringsViewBack=q('[data-serial-content]').hidden&&!q('[data-tab-content]').hidden&&!dialog()&&serialShell.sockets.length===2&&inTerminal();

        await server(second,{type:'disconnected',code:'idle_timeout',limit_minutes:5,message:'raw server text'});
        second.close();await settle();
        out.idleBanner=q('.vd-qc-disconnected .vd-qc-placeholder-text').textContent;
        out.idleTerminal=serialShell.terminals.at(-1).writes.join('').includes('after 5 minutes')&&!serialShell.terminals.at(-1).writes.join('').includes('raw server text');

        q('[data-action="reconnect"]').click();
        await wait(()=>serialShell.sockets.length===3);
        out.reconnectWithoutQuestion=!dialog();
        const third=serialShell.sockets[2];
        await server(third,{type:'error',code:'ssh_key_unusable',message:'ssh: this private key is passphrase protected'});
        third.close();await settle();
        out.keyBanner=q('.vd-qc-disconnected .vd-qc-placeholder-text').textContent;
        // The server's own words only as the dim detail line.
        const esc=String.fromCharCode(27),written=serialShell.terminals.at(-1).writes.join('');
        out.keyRawHidden=written.includes(esc+'[2mTechnical detail: ssh: this private key is passphrase protected')&&written.split('passphrase protected').length===2;

        q('[data-serial-connect="browser"]').click();
        await wait(()=>serialShell.ports.length===1&&q('[data-serial-status]').dataset.state==='connected');
        out.deadSessionNoQuestion=!dialog();
        q('[data-serial-connect="browser"]').click();await settle();
        out.sameProfileKept=!dialog()&&serialShell.ports.length===1&&serialShell.ports[0].closeCount===0;
        row('vnc-lab').click();await settle();
        out.serialLiveAsks=!!dialog()&&dialog().textContent.includes('USB adapter');
        answer('cancel');await settle();
        out.serialSurvives=serialShell.ports[0].closeCount===0&&serialShell.rfbs.length===1;

        const writes=()=>serialShell.requests.filter(([url,options])=>url.startsWith('/api/desktop/integrations/')&&options.method&&options.method!=='GET').length;
        q('[data-qc-add-server]').click();
        const field=(name,value)=>{const input=q('.vd-qc-modal [name="'+name+'"]');input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));};
        field('protocol','rdp');field('name','Desk');field('host','192.0.2.20');
        q('.vd-qc-modal [data-action="save"]').click();await settle();
        out.rdpNeedsUsername=writes()===0&&!!q('.vd-qc-modal')&&q('[data-qc-error="username"]').textContent==='Enter a user name.'&&document.activeElement===q('.vd-qc-modal [name="username"]');
        field('protocol','vnc');
        q('.vd-qc-modal [data-action="save"]').click();await settle();
        out.vncSavesWithoutUsername=writes()>0;
        serialShell.cleanup();
        out.errors=window.__shellErrors;
        return out;
    }`)
	for _, key := range []string{
		"sizeInURL", "focusAtStart", "nothingBeforeConnected", "sizeOnConnected", "connected", "sameRowKeepsSocket", "enterKeepsSocket",
		"oneQuestion", "cancelFocused", "primaryNotDanger", "cancelKeepsSocket", "okSwitches", "vncFocused",
		"serialAsks", "serialCancel", "rowBringsViewBack", "idleTerminal", "reconnectWithoutQuestion", "keyRawHidden",
		"deadSessionNoQuestion", "sameProfileKept", "serialLiveAsks", "serialSurvives",
		"rdpNeedsUsername", "vncSavesWithoutUsername",
	} {
		if !result.Get(key).Bool() {
			t.Errorf("%s failed: %s", key, result.JSON("", ""))
		}
	}
	for key, want := range map[string]string{
		"questionText": `The session with "SSH lab" is still running. Connecting to "VNC lab" will end it.`,
		"idleBanner":   "Disconnected after 5 minutes without activity.",
		"keyBanner":    "The stored private key cannot be used. It is protected by a passphrase or has an unsupported format. Store a key without a passphrase, or a password.",
	} {
		if got := result.Get(key).Str(); got != want {
			t.Errorf("%s = %q, want %q", key, got, want)
		}
	}
	if len(result.Get("errors").Arr()) != 0 {
		t.Errorf("browser errors: %s", result.Get("errors").JSON("", ""))
	}
}

func TestDesktopQuickConnectRDPContract(t *testing.T) {
	t.Parallel()

	mainText := readDesktopAssetText(t, "js/desktop/main.js")
	body := jsFunctionBodyInWindowMenuTest(t, mainText, "function renderQuickConnect(id, context)")
	for _, marker := range []string{
		"['rdp', 'desktop.qc_protocol_rdp']",
		`<option value="rdp"`,
		"function connectRDP(",
		"connectRDP(deviceId)",
		"device.protocol === 'rdp'",
		"/api/desktop/rdp/ticket?device_id=",
		"QuickConnectRDP.promptPassword(",
		"QuickConnectRDP.connect(",
		"defaultPortFor(",
		"desktop.qc_protocol_rdp",
		"QuickConnectRDP.addTrustAction(",
		"QuickConnectRDP.addPasswordRetryAction(",
		"connectRDP(deviceId, retry)",
		"QuickConnectRDP.updatePassword(",
		"onTrusted: () => connectRDP(deviceId, retryOpts)",
		"desktop.qc_rdp_error_cert_changed",
		"desktop.qc_rdp_error_rate_limited",
		"err.retryAfter",
	} {
		if !strings.Contains(body, marker) {
			t.Fatalf("quick connect missing RDP marker %q", marker)
		}
	}
	// The helper is bundled into the shell and loads the vendored IronRDP modules from same-origin paths.
	for _, marker := range []string{
		"window.QuickConnectRDP = (() => {",
		"'/js/vendor/ironrdp/iron-remote-desktop.js'",
		"'/js/vendor/ironrdp/iron-remote-desktop-rdp.js'",
		"'/api/desktop/rdp?device_id='",
		"displayControl(true)",
		"withAuthToken(ticket)",
		"'desktop.qc_rdp_error_remote_closed'",
		"CERT_CHANGED_CODE = 16384",
		"/api/desktop/rdp/pin/reset?device_id=",
		"desktop.qc_rdp_trust_new_cert",
		"function errorDetail(error)",
		"function addPasswordRetryAction(",
		"desktop.qc_rdp_use_other_password",
	} {
		if !strings.Contains(mainText, marker) {
			t.Fatalf("desktop bundle missing RDP helper marker %q", marker)
		}
	}
	source, err := os.ReadFile(filepath.Join("js", "desktop", "apps", "quickconnect-rdp.js"))
	if err != nil {
		t.Fatalf("read quickconnect-rdp.js: %v", err)
	}
	for _, forbidden := range []string{"console.log", "console.debug", "console.info", "console.error", "localStorage", "sessionStorage", "innerHTML = password", "https://"} {
		if strings.Contains(string(source), forbidden) {
			t.Fatalf("quickconnect-rdp.js must not contain %q", forbidden)
		}
	}
	builder, err := os.ReadFile(filepath.Join("..", "scripts", "build-ui-bundles.js"))
	if err != nil {
		t.Fatalf("read build-ui-bundles.js: %v", err)
	}
	if !strings.Contains(string(builder), "'ui/js/desktop/apps/quickconnect-rdp.js'") {
		t.Fatal("quickconnect-rdp.js is not registered in scripts/build-ui-bundles.js")
	}
	for _, key := range []string{
		"desktop.qc_rdp_error_cert_changed", "desktop.qc_rdp_error_remote_closed", "desktop.qc_rdp_error_rate_limited",
		"desktop.qc_rdp_trust_new_cert", "desktop.qc_rdp_use_other_password",
		"desktop.qc_rdp_update_password", "desktop.qc_rdp_update_scope", "desktop.qc_rdp_update_failed",
	} {
		english := ""
		for _, lang := range []string{"en", "cs", "da", "de", "el", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
			data, err := os.ReadFile(filepath.Join("lang", "desktop", lang+".json"))
			if err != nil {
				t.Fatalf("read %s.json: %v", lang, err)
			}
			var table map[string]string
			if err := json.Unmarshal(data, &table); err != nil {
				t.Fatalf("parse %s.json: %v", lang, err)
			}
			value := strings.TrimSpace(table[key])
			if value == "" {
				t.Fatalf("%s.json is missing %s", lang, key)
			}
			if lang == "en" {
				english = value
			} else if value == english {
				t.Fatalf("%s.json leaves %s untranslated", lang, key)
			}
		}
	}
	css := readAllDesktopAppCSS(t)
	if !strings.Contains(css, ".vd-quick-connect .vd-qc-rdp-container") {
		t.Fatal("quick connect css missing RDP container rule")
	}
}

func TestDesktopQuickConnectRDPFilesContract(t *testing.T) {
	t.Parallel()

	mainText := readDesktopAssetText(t, "js/desktop/main.js")
	for _, marker := range []string{
		"window.QuickConnectFiles = (() => {",
		"/api/desktop/sftp/hostkey?device_id=",
		"file_access",
		"desktop.qc_tab_desktop",
		"setVisibility(",
		"setVisible(on)",
		"data-qc-file-access",
		"QuickConnectFiles.handleListError(",
		"QuickConnectFiles.sectionMarkup(",
		"QuickConnectFiles.read(overlay)",
		"container.clientWidth === 0 || container.clientHeight === 0",
		"tags: existingDevice.tags || []",
		"mac_address: existingDevice.mac_address || ''",
		"vd-qc-sftp-smb",
	} {
		if !strings.Contains(mainText, marker) {
			t.Fatalf("desktop bundle missing RDP files marker %q", marker)
		}
	}
	source, err := os.ReadFile(filepath.Join("js", "desktop", "apps", "quickconnect-files.js"))
	if err != nil {
		t.Fatalf("read quickconnect-files.js: %v", err)
	}
	for _, forbidden := range []string{"console.", "localStorage", "sessionStorage", "https://"} {
		if strings.Contains(string(source), forbidden) {
			t.Fatalf("quickconnect-files.js must not contain %q", forbidden)
		}
	}
	if lines := strings.Count(string(source), "\n"); lines >= 1100 {
		t.Fatalf("quickconnect-files.js has %d lines, budget is 1100", lines)
	}
	builder, err := os.ReadFile(filepath.Join("..", "scripts", "build-ui-bundles.js"))
	if err != nil {
		t.Fatalf("read build-ui-bundles.js: %v", err)
	}
	files := strings.Index(string(builder), "'ui/js/desktop/apps/quickconnect-files.js'")
	launchpad := strings.Index(string(builder), "'ui/js/desktop/apps/quickconnect-launchpad-chat.js'")
	if files < 0 || launchpad < 0 || files > launchpad {
		t.Fatal("quickconnect-files.js must be registered in scripts/build-ui-bundles.js before quickconnect-launchpad-chat.js")
	}
	keys := []string{
		"desktop.qc_tab_desktop", "desktop.qc_file_access", "desktop.qc_file_access_off", "desktop.qc_file_access_auto",
		"desktop.qc_file_access_sftp", "desktop.qc_file_access_smb", "desktop.qc_file_access_sftp_port", "desktop.qc_file_access_smb_share",
		"desktop.qc_file_access_credential", "desktop.qc_file_access_same_credential", "desktop.qc_file_access_hint",
		"desktop.qc_files_off", "desktop.qc_files_edit_device", "desktop.qc_files_admin_required", "desktop.qc_files_unavailable",
		"desktop.qc_files_host_key_changed", "desktop.qc_files_host_key_mismatch", "desktop.qc_files_host_key_not_pending", "desktop.qc_files_auth_backoff",
	}
	// Loanwords that legitimately read the same as English.
	sameAsEnglish := map[string]bool{"de/desktop.qc_tab_desktop": true, "it/desktop.qc_tab_desktop": true}
	for _, key := range keys {
		english := ""
		for _, lang := range []string{"en", "cs", "da", "de", "el", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
			data, err := os.ReadFile(filepath.Join("lang", "desktop", lang+".json"))
			if err != nil {
				t.Fatalf("read %s.json: %v", lang, err)
			}
			var table map[string]string
			if err := json.Unmarshal(data, &table); err != nil {
				t.Fatalf("parse %s.json: %v", lang, err)
			}
			value := strings.TrimSpace(table[key])
			if value == "" {
				t.Fatalf("%s.json is missing %s", lang, key)
			}
			if key == "desktop.qc_files_auth_backoff" && !strings.Contains(value, "{seconds}") {
				t.Fatalf("%s.json: %s lost its {seconds} placeholder", lang, key)
			}
			if lang == "en" {
				english = value
			} else if value == english && !sameAsEnglish[lang+"/"+key] {
				t.Fatalf("%s.json leaves %s untranslated", lang, key)
			}
		}
	}
	css := readAllDesktopAppCSS(t)
	for _, marker := range []string{".vd-qc-file-access", ".vd-qc-sftp-smb"} {
		if !strings.Contains(css, marker) {
			t.Fatalf("quick connect css missing %s", marker)
		}
	}
}
