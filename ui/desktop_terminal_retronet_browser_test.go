package ui

import (
	_ "embed"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// Real shell bundle, xterm, CRT and Retro-Net modules; fake sockets and a fake API.
//
//go:embed testdata/terminal-retronet-fixture.js
var terminalRetroNetFixture string

func TestDesktopTerminalRetroNetBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	srv := newTerminalDesktopServer(t, terminalRetroNetFixture, nil)
	browser := newTerminalBrowser(t, "1")
	for _, motion := range []string{"full", "reduce"} {
		t.Run(motion, func(t *testing.T) {
			runTerminalRetroNetBrowser(t, browser, srv.URL, motion)
		})
	}
	// DPR 1.25: the block and box glyph readback across spaced rows, then the renderers that must not space rows,
	// because xterm's DOM renderer draws block and box glyphs from the font: a lost WebGL context and the modern
	// style. Their rows stay at line height 1, edge to edge.
	t.Run("dpr-1.25", func(t *testing.T) {
		page := newTerminalBrowser(t, "1.25").MustPage().Timeout(120 * time.Second)
		defer page.Close()
		page.MustSetViewport(1280, 850, 1.25, false)
		page.MustNavigate(srv.URL + "/fixture?motion=reduce").MustWaitLoad()
		page.MustEval(`async()=>{await fixtureReady;}`)
		c := terminalChecks{t: t, page: page}
		c.wait("directory rendered", `async()=>(await fixtureText()).includes('Telehack')`)
		c.run(`()=>{Object.assign(document.querySelector('.vd-window').style,{left:'20px',top:'0px',width:'600px',height:'840px'});}`)
		c.run(`async()=>{fixtureTerm().focus();await fixtureInput('0');await fixtureInput('1');await fixtureInput('\r');}`)
		c.wait("the world session opens on the VT screen", `()=>fixtureSocket().readyState===1&&fixtureRoot().dataset.terminalGeometry==='vt'`)
		c.run(`()=>{fixtureControl({type:'connected',protocol:'telnet',kind:'world',charset:'utf8'});fixtureControl({type:'echo',remote:true,hidden:false});}`)
		c.wait("the session is live", `()=>fixtureRoot().dataset.terminalMode==='retro'`)
		c.wait("the tall glass takes the font from its width and spaces the rows at DPR 1.25", `async()=>(await (`+terminalVTFills+`)())&&(`+terminalVTFillsWidth+`)()`)
		c.run(`()=>fixtureData(` + terminalVTGlyphScreen + `)`)
		c.check("block and box glyphs join across spaced rows at DPR 1.25", terminalVTGlyphGaps)
		c.run(`()=>{const gl=[...fixtureTerm().element.querySelectorAll('.xterm-screen canvas')].find(c=>!c.classList.contains('xterm-link-layer'));
			gl.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();}`)
		c.wait("a lost WebGL context unspaces the rows (DOM renderer)", `async()=>fixtureRoot().dataset.terminalFallback==='css'&&fixtureTerm().options.lineHeight===1&&
			(`+terminalVTDomRows+`)()&&await (`+terminalVTFills+`)()`)
		c.run(`()=>fixtureStyle('modern')`)
		c.wait("the modern style keeps the VT rows at line height 1, edge to edge", `async()=>fixtureRoot().dataset.terminalStyle==='modern'&&fixtureTerm().options.lineHeight===1&&
			(`+terminalVTDomRows+`)()&&await (`+terminalVTFills+`)()`)
		// After the call the geometry puts the static profile theme back; the resolved Modern look (the screen background
		// the app root carries) must follow, with no navy grid on a theme-coloured screen.
		c.run(`async()=>{fixtureRoot().style.setProperty('--vd-mat-well-color','#2a3a52');await fixtureInput('\x1d');await fixtureDismiss('q');}`)
		c.wait("back in the directory the modern theme background equals the screen background", `()=>{const r=fixtureRoot(),bg=r.style.getPropertyValue('--vd-term-screen-bg').trim();
			return r.dataset.terminalMode==='directory'&&r.dataset.terminalStyle==='modern'&&!!bg&&bg!=='#0f172a'&&fixtureTerm().options.theme.background===bg;}`)
		c.check("no browser errors", `()=>fixtureErrors.length===0`)
	})
}

// The VT screen of a Telnet world or SSH session: 80x24 in the style's font at a 0.5 px size with line height 1 to 2,
// inside the per-axis glass border of retro styles (2 % of the glass width left and right, 3 % of its height top and
// bottom, 12px at the least, at most the style's clamp(16px, 3 %, 30px); none in modern), centred in the glass with
// xterm's 14px scrollbar strip taken from the right letterbox (where that is narrower than the strip, the grid sits
// left by the difference). With xterm's WebGL renderer, and unless the line height is clamped at 2, the rows fill the
// height inside the border: less than one device px per row is left over and at least 95 % is covered (cell sizes
// from the drawn grid). The DOM renderer (its rows are elements) keeps line height 1.
const terminalVTFills = `async()=>{await new Promise(r=>setTimeout(r,300));
	const term=fixtureTerm(),root=fixtureRoot(),dpr=devicePixelRatio,g=root.querySelector('.vd-terminal-screen').getBoundingClientRect(),
		s=term.element.querySelector('.xterm-screen').getBoundingClientRect(),own=root.dataset.terminalStyle==='modern'?0:Math.min(30,Math.max(16,0.03*g.width)),
		bx=own&&Math.min(own,Math.max(12,0.02*g.width)),by=own&&Math.min(own,Math.max(12,0.03*g.height)),inner={width:g.width-2*bx-14,height:g.height-2*by},
		lh=term.options.lineHeight,left=s.left-g.left,right=g.right-s.right,top=s.top-g.top,bottom=g.bottom-s.bottom,spare=inner.width-s.width,
		dom=term.element.querySelectorAll('.xterm-rows > div').length>0;
	return root.dataset.terminalGeometry==='vt'&&term.cols===80&&term.rows===24&&Number.isInteger(term.options.fontSize*2)&&lh>=1&&lh<=2&&
		s.width<=inner.width+0.5&&s.height<=inner.height+0.5&&left>=bx-1&&top>=by-1&&Math.abs(top-bottom)<=2&&Math.abs(right-left-Math.max(0,14-spare))<=2&&
		(dom?lh===1:lh===2||(s.height>=0.95*inner.height&&inner.height-s.height<24/dpr+1));}`

// xterm's DOM renderer (modern style, a lost WebGL context) draws block and box glyphs from the font, so its 24 rows
// must sit edge to edge at line height 1: each row one cell high (test-only access to the cell), no gap between.
const terminalVTDomRows = `()=>{const term=fixtureTerm(),rows=[...term.element.querySelectorAll('.xterm-rows > div')],h=term._core._renderService.dimensions.css.cell.height;
	return term.options.lineHeight===1&&rows.length===24&&rows.every((r,i)=>{const b=r.getBoundingClientRect();
		return Math.abs(b.height-h)<0.6&&(i===0||Math.abs(b.top-rows[i-1].getBoundingClientRect().bottom)<0.6);});}`

// A tall glass takes the font from its width (the next 0.5 px step would not fit 80 columns) and spaces the rows.
const terminalVTFillsWidth = `()=>{const term=fixtureTerm(),dpr=devicePixelRatio,g=fixtureRoot().querySelector('.vd-terminal-screen').getBoundingClientRect(),
	s=term.element.querySelector('.xterm-screen').getBoundingClientRect(),own=Math.min(30,Math.max(16,0.03*g.width)),bx=Math.min(own,Math.max(12,0.02*g.width));
	return term.options.lineHeight>1.2&&g.width-2*bx-14-s.width<160/dpr+1;}`

// Full blocks (U+2588) in rows 2-4, lower half blocks (U+2584) in row 6 over upper half blocks (U+2580) in row 7, a
// vertical line (U+2502) in rows 9-11 and a horizontal line (U+2500) in row 13, white on black.
const terminalVTGlyphScreen = `(()=>{const E='\x1b[',at=(r,c)=>E+r+';'+c+'H';
	return E+'2J'+E+'38;2;255;255;255m'+E+'48;2;0;0;0m'+at(2,2)+'\u2588'.repeat(10)+at(3,2)+'\u2588'.repeat(10)+at(4,2)+'\u2588'.repeat(10)+
		at(6,2)+'\u2584'.repeat(10)+at(7,2)+'\u2580'.repeat(10)+at(9,5)+'\u2502'+at(10,5)+'\u2502'+at(11,5)+'\u2502'+
		at(13,2)+'\u2500'.repeat(20)+E+'0m'+at(24,1);})()`

// Reads terminalVTGlyphScreen back from xterm's WebGL canvas in device px (test-only access to the device cell):
// with row spacing, xterm's custom glyphs must still fill the whole spaced cell, so the full blocks are lit through
// all three rows, the half blocks form one band across the row boundary, the vertical line runs through its three
// rows and the horizontal line through its twenty cells, without a single unlit pixel. The grid starts at the
// canvas top, or one row lower when the canvas is a px taller (WebGL anchors at the bottom). Read once the fit
// has settled (font size, line height and letterbox unchanged for 150 ms).
const terminalVTGlyphGaps = `async()=>{
	for(let i=0,last='';i<20;i++){const t=fixtureTerm(),now=[t.options.fontSize,t.options.lineHeight,t.element.style.padding].join();
		if(now===last)break;last=now;await new Promise(r=>setTimeout(r,150));}
	await fixtureFlush();
	await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r,150))));
	const term=fixtureTerm(),dev=term._core._renderService.dimensions.device.cell,w=dev.width,h=dev.height,problems=[];
	const gl=[...term.element.querySelectorAll('.xterm-screen canvas')].find(c=>!c.classList.contains('xterm-link-layer'));
	const copy=document.createElement('canvas');copy.width=gl.width;copy.height=gl.height;
	const ctx=copy.getContext('2d');ctx.drawImage(gl,0,0);
	const data=ctx.getImageData(0,0,gl.width,gl.height).data,lit=(x,y)=>data[(y*gl.width+x)*4+1]>128;
	let top=0;while(top<gl.height&&!lit(Math.floor(3.5*w),top))top++;
	const y0=top-h,row=r=>y0+r*h,col=c=>c*w,unlit=(x,a,b)=>{const out=[];for(let y=a;y<b;y++)if(!lit(x,y))out.push(y-a);return out;};
	if(y0!==0&&y0!==gl.height-24*h)problems.push('grid top at '+y0+' of '+gl.height);
	for(const x of [col(1)+1,Math.floor(6.5*w),col(11)-2]){
		const gaps=unlit(x,row(1),row(4));if(gaps.length)problems.push('full blocks x='+x+' unlit rows '+gaps.slice(0,6));
		let first=-1,last=-1;for(let y=row(5);y<row(7);y++)if(lit(x,y)){if(first<0)first=y;last=y;}
		const band=first<0?['none']:unlit(x,first,last+1);
		if(band.length||last-first+1<h-2)problems.push('half blocks x='+x+' band '+(first-row(5))+'-'+(last-row(5))+' gaps '+band.slice(0,6));}
	let vx=-1;for(let x=col(4);x<col(5)&&vx<0;x++)if(lit(x,row(9)+Math.floor(h/2)))vx=x;
	if(vx<0)problems.push('no vertical line');else{const gaps=unlit(vx,row(8),row(11));if(gaps.length)problems.push('vertical line unlit rows '+gaps.slice(0,6));}
	let hy=-1;for(let y=row(12);y<row(13)&&hy<0;y++)if(lit(col(5)+1,y))hy=y;
	if(hy<0)problems.push('no horizontal line');else{const out=[];for(let x=col(1);x<col(21);x++)if(!lit(x,hy))out.push(x-col(1));
		if(out.length)problems.push('horizontal line unlit columns '+out.slice(0,6));}
	if(problems.length)fixtureErrors.push('VT glyph gaps at line height '+term.options.lineHeight+', '+w+'x'+h+' cells: '+problems.join('; '));
	return problems.length===0;
}`

func runTerminalRetroNetBrowser(t *testing.T, browser *rod.Browser, base, motion string) {
	page := browser.MustPage().Timeout(240 * time.Second)
	defer page.Close()
	preference := "no-preference"
	if motion == "reduce" {
		preference = "reduce"
	}
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: preference}}}).Call(page); err != nil {
		t.Fatal(err)
	}
	page.MustSetViewport(1280, 850, 1, false)
	page.MustNavigate(base + "/fixture?motion=" + motion).MustWaitLoad()
	page.MustEval(`async()=>{await fixtureReady;}`)
	full := motion == "full"

	evalBool := func(js string) (bool, error) {
		res, err := page.Eval(js)
		if err != nil {
			return false, err
		}
		return res.Value.Bool(), nil
	}
	fail := func(name string, err error) {
		t.Helper()
		screen, errs := "", ""
		if res, evalErr := page.Eval(`()=>fixtureLines().join('\n')`); evalErr == nil {
			screen = res.Value.Str()
		}
		if res, evalErr := page.Eval(`()=>JSON.stringify(fixtureErrors)`); evalErr == nil {
			errs = res.Value.Str()
		}
		t.Fatalf("%s (%v)\nscreen:\n%s\nbrowser errors: %s", name, err, screen, errs)
	}
	check := func(name, js string) {
		t.Helper()
		if ok, err := evalBool(js); err != nil || !ok {
			fail(name, err)
		}
	}
	wait := func(name, js string) {
		t.Helper()
		var lastErr error
		for deadline := time.Now().Add(8 * time.Second); time.Now().Before(deadline); time.Sleep(40 * time.Millisecond) {
			ok, err := evalBool(js)
			if err == nil && ok {
				return
			}
			lastErr = err
		}
		fail(name, lastErr)
	}
	run := func(js string) {
		t.Helper()
		if _, err := page.Eval(js); err != nil {
			fail("run "+js, err)
		}
	}
	// Loaded directory: entry rows carry reachability markers (the last entry is preselected, so the visible
	// part of the list depends on it).
	backInDirectory := `async()=>{const text=await fixtureText();return fixtureRoot().dataset.terminalMode==='directory'&&text.includes(t('desktop.terminal_retronet_title'))&&/\[[* ?]\]/.test(text)&&fixtureLive().length===0;}`

	// 1. Directory: chrome, numbering, reachability, preselection, aria-live.
	wait("directory rendered and stale status refreshed", `async()=>(await fixtureText()).includes(t('desktop.terminal_retronet_title'))&&(await fixtureText()).includes('Telehack')&&fixtureCalls.some(c=>c.path==='/api/desktop/retronet/status'&&c.method==='POST')`)
	check("directory chrome and reachability markers", `async()=>{const text=await fixtureText(),root=fixtureRoot();return root.dataset.terminalMode==='directory'&&root.dataset.terminalState==='desktop.terminal_directory'&&
		text.includes(t('desktop.terminal_retronet_local_shell'))&&text.includes(t('desktop.terminal_retronet_cat_classics').toLocaleUpperCase())&&
		text.includes('Telehack')&&text.includes(t('desktop.terminal_retronet_entry_telehack').slice(0,20))&&text.includes('[*]')&&
		text.includes('[ ]')&&text.includes('[?]')&&text.includes(t('desktop.terminal_retronet_last_seen',{when:''}).trim())&&
		fixtureSockets.length===0&&root.querySelector('[data-terminal-retronet-action]').hidden&&!root.querySelector('[data-terminal-baud-label]').hidden;}`)
	check("last entry preselected and announced", `async()=>{const line=await fixtureSelectedLine(),live=fixtureRoot().querySelector('[data-terminal-announce]');
		return line.startsWith('>03')&&line.includes('Vertrauen')&&live.getAttribute('aria-live')==='polite'&&live.textContent.includes('Vertrauen')&&
		live.textContent.includes(t('desktop.terminal_retronet_status_online'));}`)
	check("admin help is shown", `async()=>(await fixtureText()).includes(t('desktop.terminal_retronet_help_admin').slice(0,12))`)

	// 2. Keyboard selection.
	run(`()=>fixtureTerm().focus()`)
	page.Keyboard.MustType(input.ArrowDown)
	wait("arrow key moves and announces the selection", `async()=>(await fixtureSelectedLine()).includes('Discworld MUD')&&fixtureRoot().querySelector('[data-terminal-announce]').textContent.includes('Discworld MUD')`)
	run(`async()=>{await fixtureInput('0');await fixtureInput('1');}`)
	check("two typed digits jump to the entry", `async()=>(await fixtureSelectedLine()).startsWith('>01')`)
	run(`async()=>{await fixtureInput('\x1b[F');}`)
	check("End scrolls to the last entry", `async()=>{const text=await fixtureText();return (await fixtureSelectedLine()).includes('Fresh SSH')&&text.includes('▲')&&!text.includes(t('desktop.terminal_retronet_local_shell'));}`)
	run(`async()=>{await fixtureInput('\x1b[H');}`)
	check("Home returns to the local shell", `async()=>{const text=await fixtureText();return (await fixtureSelectedLine()).startsWith('>00')&&text.includes('▼');}`)
	run(`async()=>{await fixtureInput('\x1b[6~');}`)
	check("PgDn moves by a page", `async()=>Number((await fixtureSelectedLine()).slice(1,3))>=10`)
	run(`async()=>{await fixtureInput('\x1b[H');}`)

	// 3. Mouse: click selects, a quick second tap dials.
	point := page.MustEval(`async()=>{await fixtureFlush();const term=fixtureTerm(),row=fixtureLines().findIndex(l=>l.includes('Telehack')),r=term.element.querySelector('.xterm-screen').getBoundingClientRect();return {x:r.left+r.width*0.4,y:r.top+(row+0.5)*r.height/term.rows};}`)
	page.Mouse.MustMoveTo(point.Get("x").Num(), point.Get("y").Num()).MustClick(proto.InputMouseButtonLeft)
	wait("a click selects without dialing", `async()=>(await fixtureSelectedLine()).includes('Telehack')&&fixtureSockets.length===0`)
	time.Sleep(650 * time.Millisecond)
	page.Mouse.MustClick(proto.InputMouseButtonLeft)
	check("a slow second click does not dial", `()=>fixtureSockets.length===0`)
	page.Mouse.MustClick(proto.InputMouseButtonLeft)
	wait("a quick second tap dials", `()=>fixtureSockets.length===1`)

	// 4. Dialing: modem transcript, buffering, CONNECT.
	check("dial opens one Retro-Net socket keyed by entry ID, with the 80x24 VT screen", `()=>{const s=fixtureSocket(),u=new URL(s.url),term=fixtureTerm(),root=fixtureRoot(),btn=root.querySelector('[data-terminal-retronet-action]');
		return u.pathname==='/api/desktop/retronet/connect'&&u.searchParams.get('entry')==='telehack'&&u.searchParams.get('cols')==='80'&&
		u.searchParams.get('rows')==='24'&&term.cols===80&&term.rows===24&&root.dataset.terminalGeometry==='vt'&&[...u.searchParams.keys()].sort().join(',')==='cols,entry,rows'&&
		s.binaryType==='arraybuffer'&&root.dataset.terminalMode==='dialing'&&root.dataset.terminalState==='desktop.terminal_dialing'&&
		fixtureLive().length===1&&localStorage.getItem('aurago.desktop.terminal.retronet.last')==='telehack'&&!btn.hidden&&
		btn.textContent===t('desktop.terminal_retronet_hangup');}`)
	if full {
		check("the dial line is not printed at once", `async()=>!(await fixtureText()).includes('ATDT telehack.com')`)
	} else {
		check("reduced motion prints the dial lines at once", `async()=>{const text=await fixtureText();return text.includes('ATZ')&&text.includes('OK')&&text.includes('ATDT telehack.com');}`)
	}
	wait("socket open", `()=>fixtureSocket().readyState===1`)
	run(`()=>{fixtureData('EARLY BANNER\r\n');fixtureControl({type:'connected',protocol:'telnet',kind:'world',charset:'utf8'});fixtureControl({type:'echo',remote:false,hidden:false});}`)
	if full {
		check("CONNECT waits for the dial animation", `async()=>{const text=await fixtureText();return !text.includes('CONNECT')&&!text.includes('EARLY BANNER')&&fixtureRoot().dataset.terminalMode==='dialing';}`)
		run(`async()=>{await fixtureInput('x');}`)
	}
	wait("CONNECT, Telnet notice, then the buffered data", `async()=>{const text=await fixtureText(),c=text.indexOf('CONNECT 14400'),n=text.indexOf(t('desktop.terminal_retronet_telnet_notice')),b=text.indexOf('EARLY BANNER');
		return text.includes('ATZ')&&text.includes('ATDT telehack.com')&&c>=0&&n>c&&b>n;}`)
	check("connected; the skip key stays local", `()=>{const root=fixtureRoot();return fixtureSent(fixtureSocket()).length===0&&root.dataset.terminalMode==='retro'&&root.dataset.terminalState==='desktop.terminal_connected'&&fixtureTerm().options.convertEol===false;}`)
	check("a Telnet CONNECT announces the notice, then the hang-up hint", `()=>{const live=fixtureRoot().querySelector('[data-terminal-announce]').textContent;
		return live.startsWith(t('desktop.terminal_retronet_telnet_notice'))&&live.endsWith(t('desktop.terminal_retronet_hangup_hint'));}`)
	check("a muted modem plays no tones", `()=>fixtureOscillators===0`)

	// 5. Local line editing for a world entry, hidden echo (password prompt), then character mode.
	run(`async()=>{await fixtureInput('look');}`)
	check("line mode echoes locally without sending", `async()=>(await fixtureText()).includes('look')&&fixtureSent(fixtureSocket()).length===0`)
	run(`async()=>{await fixtureInput('\x7f');await fixtureInput('k\r');}`)
	check("Enter sends the edited line with CR", `()=>{const s=fixtureSent(fixtureSocket());return s.length===1&&s[0]==='bin:look\r';}`)
	run(`async()=>{await fixtureInput('\x1b[A');}`)
	check("Up recalls the previous line", `()=>{const b=fixtureTerm().buffer.active;return b.getLine(b.baseY+b.cursorY).translateToString(true).includes('look');}`)
	run(`async()=>{await fixtureInput('\r');await fixtureInput('say one\r\nsay two\r\n');await fixtureInput('\x03');}`)
	check("history line, line-by-line paste and raw Ctrl+C", `()=>fixtureSent(fixtureSocket()).join('|')==='bin:look\r|bin:look\r|bin:say one\r|bin:say two\r|bin:\x03'`)
	run(`async()=>{fixtureControl({type:'echo',remote:false,hidden:true});await fixtureInput('s3crex');await fixtureInput('\x7f');await fixtureInput('\x1b[A');}`)
	check("hidden echo buffers the line invisibly and sends nothing yet", `async()=>!(await fixtureText()).includes('s3cr')&&fixtureSent(fixtureSocket()).length===5`)
	run(`async()=>{await fixtureInput('t\r');}`)
	check("Enter sends the hidden line, which never appears in xterm", `async()=>!(await fixtureText()).includes('s3cr')&&fixtureSent(fixtureSocket()).at(-1)==='bin:s3cret\r'&&fixtureSent(fixtureSocket()).length===6`)
	run(`async()=>{fixtureControl({type:'echo',remote:false,hidden:false});await fixtureInput('\x1b[A');}`)
	check("the hidden line is not recalled by ArrowUp", `async()=>{const b=fixtureTerm().buffer.active,current=b.getLine(b.baseY+b.cursorY).translateToString(true);return current.includes('say two')&&!(await fixtureText()).includes('s3cr');}`)
	run(`async()=>{await fixtureInput('\x15');fixtureControl({type:'echo',remote:true,hidden:false});await fixtureInput('Q');await fixtureInput('Z');}`)
	check("remote:true is character mode: keys go out at once without local echo", `async()=>{const s=fixtureSent(fixtureSocket());return s.length===8&&s[6]==='bin:Q'&&s[7]==='bin:Z'&&!(await fixtureText()).includes('QZ');}`)
	run(`async()=>{await fixtureInput('A'.repeat(40000));}`)
	check("a large paste goes out in binary frames of at most 16 KiB", `()=>{const frames=fixtureSocket().sent.slice(8);return frames.length===3&&frames.every(f=>f instanceof Uint8Array&&
		f.byteLength<=16384)&&frames.reduce((n,f)=>n+f.byteLength,0)===40000&&fixtureSent(fixtureSocket()).slice(8).join('')==='bin:'+'A'.repeat(16384)+'bin:'+'A'.repeat(16384)+'bin:'+'A'.repeat(40000-32768);}`)
	run(`()=>fixtureControl({type:'echo',remote:false,hidden:false})`)

	// 6. Service data; a resize refits the VT font and keeps 80x24 (the 960x720 window is limited by its height).
	run(`()=>fixtureData('\r\nWillkommen in Überwald\r\n')`)
	wait("service output reaches xterm", `async()=>(await fixtureText()).includes('Willkommen in Überwald')`)
	wait("the VT screen fills the glass", terminalVTFills)
	run(`()=>{window.fixtureWorldFont=fixtureTerm().options.fontSize;document.querySelector('.vd-window').style.height='560px';}`)
	wait("a lower window gets a smaller VT font, still 80x24, and sends no resize", `async()=>{await new Promise(r=>setTimeout(r,200));const term=fixtureTerm();
		return term.options.fontSize<fixtureWorldFont&&term.cols===80&&term.rows===24&&!fixtureSent(fixtureSocket()).some(f=>f.startsWith('txt:'));}`)
	run(`()=>{document.querySelector('.vd-window').style.height='720px';}`)
	wait("the 720px window gets the earlier VT font back", `()=>fixtureTerm().options.fontSize===fixtureWorldFont`)

	// 7. Baud throttle.
	run(`()=>{const s=fixtureRoot().querySelector('select[data-terminal-baud]');s.value='300';s.dispatchEvent(new Event('change'));fixtureData('\r\n'+'#'.repeat(600)+'\r\nEND-OF-BLOCK\r\n');}`)
	wait("300 baud releases output a few bytes at a time", `async()=>(await fixtureText()).includes('#')&&localStorage.getItem('aurago.desktop.terminal.baud')==='300'`)
	check("300 baud holds the rest back", `async()=>{const text=await fixtureText();return !text.includes('END-OF-BLOCK')&&(text.match(/#/g)||[]).length<600;}`)
	run(`()=>{const s=fixtureRoot().querySelector('select[data-terminal-baud]');s.value='0';s.dispatchEvent(new Event('change'));}`)
	wait("switching the throttle off flushes the queue", `async()=>(await fixtureText()).includes('END-OF-BLOCK')`)

	// 8. Style switch keeps xterm and the socket.
	run(`()=>{window.fixtureKeep=fixtureSocket();fixtureStyle('green');}`)
	wait("the green style is applied", `()=>{const root=fixtureRoot(),theme=fixtureTerm().options.theme;
		return root.dataset.terminalStyle==='green'&&theme.foreground===TerminalStyles.profile('green').theme.foreground;}`)
	check("a style switch keeps xterm and the socket", `()=>fixtureSocket()===fixtureKeep&&fixtureKeep.readyState===1&&
		fixtureTerms.length===1&&fixtureLive().length===1&&fixtureRoot().dataset.terminalMode==='retro'`)

	// 9. Ctrl+] hangs up; any key returns to the directory with the last entry selected.
	run(`async()=>{await fixtureInput('\x1d');}`)
	wait("Ctrl+] hangs up with NO CARRIER", `async()=>{const text=await fixtureText(),root=fixtureRoot();return fixtureKeep.readyState===3&&fixtureKeep.closedBy==='client'&&
		text.includes('NO CARRIER')&&text.includes(t('desktop.terminal_retronet_result_local_hangup'))&&root.dataset.terminalMode==='result'&&
		root.dataset.terminalState==='desktop.terminal_stopped';}`)
	check("the escape key never reaches the service", `()=>!fixtureSent(fixtureKeep).some(f=>f.includes('\x1d'))`)
	run(`async()=>{await fixtureDismiss('q');}`)
	wait("any key returns to the directory", `async()=>fixtureRoot().dataset.terminalMode==='directory'&&(await fixtureSelectedLine()).includes('Telehack')&&fixtureLive().length===0`)

	// 10. A result frame from the server; a key typed while it hangs up does not dismiss the result.
	run(`async()=>{await fixtureInput('0');await fixtureInput('2');await fixtureInput('\r');}`)
	wait("second session opens", `()=>fixtureSockets.length===2&&fixtureSocket().readyState===1&&new URL(fixtureSocket().url).searchParams.get('entry')==='towel'`)
	run(`async()=>{fixtureControl({type:'result',code:'BUSY',reason:'refused'});fixtureSocket().serverClose(1000);await fixtureInput('x');}`)
	check("the result shows the Hayes code and its explanation", `async()=>{const text=await fixtureText();return text.includes('BUSY')&&text.includes(t('desktop.terminal_retronet_result_refused'))&&
		text.includes(t('desktop.terminal_retronet_press_key'))&&fixtureRoot().dataset.terminalMode==='result'&&fixtureLive().length===0;}`)
	run(`async()=>{await fixtureDismiss(' ');}`)
	wait("back in the directory after BUSY", backInDirectory)

	// 10b. A service that answers and hangs up during the dial: its banner shows before the result.
	run(`async()=>{await fixtureInput('0');await fixtureInput('2');await fixtureInput('\r');}`)
	wait("third session opens", `()=>fixtureSockets.length===3&&fixtureSocket().readyState===1&&new URL(fixtureSocket().url).searchParams.get('entry')==='towel'`)
	if full {
		check("the dial animation is still running", `async()=>fixtureRoot().dataset.terminalMode==='dialing'&&!(await fixtureText()).includes('CONNECT')`)
	}
	run(`()=>{fixtureControl({type:'connected',protocol:'telnet',kind:'world',charset:'utf8'});fixtureData('ALL NODES BUSY\r\n');fixtureControl({type:'result',code:'BUSY',reason:'limit'});fixtureSocket().serverClose(1000);}`)
	wait("the banner appears before the result lines", `async()=>{await fixtureFlush();const lines=fixtureLines(),find=f=>lines.findIndex(f),connect=find(l=>l.startsWith('CONNECT ')),banner=find(l=>l.includes('ALL NODES BUSY')),code=find(l=>l.trim()==='BUSY'),why=find(l=>l.includes(t('desktop.terminal_retronet_result_limit').slice(0,20)));
		return fixtureRoot().dataset.terminalMode==='result'&&connect>=0&&banner>connect&&code>banner&&why>code&&fixtureLive().length===0;}`)
	run(`async()=>{await fixtureDismiss('q');}`)
	wait("back in the directory after the busy banner", backInDirectory)

	// 10c. A flood during the dial: the buffer before CONNECT is capped at the throttle's queue limit, so the dial
	// animation is cut short and everything is shown after CONNECT instead of piling up unbounded.
	// Every xterm write of this session: strings as text, data as its byte count (reduced motion prints the dial at once).
	run(`()=>{const term=fixtureTerm(),write=term.write.bind(term);window.fixtureWrites=[];
		term.write=(data,cb)=>{fixtureWrites.push(typeof data==='string'?data:data.byteLength);return write(data,cb);};}`)
	run(`async()=>{await fixtureInput('0');await fixtureInput('2');await fixtureInput('\r');}`)
	wait("fourth session opens", `()=>fixtureSockets.length===4&&fixtureSocket().readyState===1&&new URL(fixtureSocket().url).searchParams.get('entry')==='towel'`)
	check("a flood over the queue limit connects at once", `()=>{const cap=TerminalModem.MAX_QUEUE_BYTES,chunk='F'.repeat(1<<16);
		fixtureControl({type:'connected',protocol:'telnet',kind:'world',charset:'utf8'});
		for(let n=0;n<=cap;n+=chunk.length)fixtureData(chunk);
		fixtureData('\r\nFLOOD-END\r\n');
		return cap===1<<20&&fixtureRoot().dataset.terminalMode==='retro';}`)
	wait("CONNECT, then all of the flood", `async()=>{const text=await fixtureText(),first=fixtureWrites.findIndex(w=>typeof w==='number'),
		before=fixtureWrites.slice(0,first).join(''),bytes=fixtureWrites.filter(w=>typeof w==='number').reduce((a,b)=>a+b,0);
		return text.includes('FLOOD-END')&&first>0&&before.includes('ATDT towel.blinkenlights.nl')&&before.includes('CONNECT 14400')&&
			bytes===17*65536+'\r\nFLOOD-END\r\n'.length;}`)
	run(`async()=>{delete fixtureTerm().write;await fixtureInput('\x1d');await fixtureDismiss('q');}`)
	wait("back in the directory after the flood", backInDirectory)

	// 10d. Telnet worlds and SSH run on the 80x24 VT screen (towel.blinkenlights.nl draws 19-row frames for a VT100,
	// which a shorter screen would scroll into stale rows): the style's font at the largest size whose grid fits, so
	// a larger window gets larger characters, not more of them. The session opens with 80x24 and never resizes.
	run(`()=>{const w=document.querySelector('.vd-window'),term=fixtureTerm();window.fixtureWindowBox=[w.style.left,w.style.top,w.style.width,w.style.height];
		window.fixtureDirectoryGrid=[term.cols,term.rows];window.fixtureStyleSize=TerminalStyles.profile(fixtureRoot().dataset.terminalStyle).fontSize;
		Object.assign(w.style,{left:'20px',top:'0px',width:'600px',height:'840px'});}`)
	wait("a small window in the directory keeps the style font", `async()=>{await new Promise(r=>requestAnimationFrame(r));
		return fixtureRoot().dataset.terminalMode==='directory'&&fixtureTerm().options.fontSize===fixtureStyleSize&&(await fixtureText()).includes('Telehack');}`)
	run(`async()=>{await fixtureInput('0');await fixtureInput('2');await fixtureInput('\r');}`)
	wait("the Star Wars session opens", `()=>fixtureSockets.length===5&&fixtureSocket().readyState===1&&new URL(fixtureSocket().url).searchParams.get('entry')==='towel'`)
	check("the world session opens with the pinned 80x24 VT screen in the style font (its own line height)", `()=>{const term=fixtureTerm(),root=fixtureRoot(),u=new URL(fixtureSocket().url),style=TerminalStyles.profile(root.dataset.terminalStyle);
		return root.dataset.terminalGeometry==='vt'&&term.cols===80&&term.rows===24&&u.searchParams.get('cols')==='80'&&u.searchParams.get('rows')==='24'&&
			term.options.scrollback===1000&&term.options.fontFamily===style.fontFamily&&term.options.lineHeight>=1&&term.options.lineHeight<=2;}`)
	wait("the VT screen fills the small, tall window's glass", terminalVTFills)
	check("the tall glass takes the font from its width and spaces the rows", terminalVTFillsWidth)
	run(`()=>{window.fixtureSmallFont=fixtureTerm().options.fontSize;fixtureControl({type:'connected',protocol:'telnet',kind:'world',charset:'utf8'});fixtureControl({type:'echo',remote:true,hidden:false});}`)
	if full {
		run(`async()=>{await fixtureInput('x');}`)
	}
	wait("the Star Wars session is live", `async()=>fixtureRoot().dataset.terminalMode==='retro'&&(await fixtureText()).includes('CONNECT')`)
	run(`()=>fixtureData(` + terminalVTGlyphScreen + `)`)
	check("block and box glyphs join across spaced rows without gaps", terminalVTGlyphGaps)
	// Two frames as the service sends them: ESC[H, six bare CR LF rows, 13 rows of 73 padded cells, the last one
	// without a newline (19 rows); the second frame moves the first frame's top text one row down.
	run(`async()=>{await fixtureFlush();window.fixtureBaseY=fixtureTerm().buffer.active.baseY;
		const frame=top=>'\x1b[H'+'\r\n'.repeat(6)+Array.from({length:13},(_,i)=>(i===top?'      A LONG TIME AGO IN A GALAXY FAR, FAR AWAY':'').padEnd(73,' ')).join('\r\n');
		fixtureData('\x1b[H\x1b[J'+frame(0));fixtureData(frame(1));await fixtureFlush();}`)
	wait("the frames never scroll: no stale text above them", `async()=>{await fixtureFlush();const term=fixtureTerm(),lines=fixtureLines();
		return term.buffer.active.baseY===fixtureBaseY&&lines.slice(0,7).every(l=>!l.trim())&&lines[7].includes('A LONG TIME AGO')&&
			lines.filter(l=>l.includes('A LONG TIME AGO')).length===1;}`)
	// Scrollback across a refit: xterm 6 syncs its viewport only on buffer resize and scroll, so the geometry
	// re-syncs it when the cell changes. One wheel tick back then moves as far as before the refit (the same
	// pixels in the new cell height), not by hundreds of pixels of stale scroll position.
	run(`async()=>{fixtureData('\r\n'+Array.from({length:300},(_,i)=>'scrollback line '+i).join('\r\n'));await fixtureFlush();}`)
	wheel := func() {
		t.Helper()
		at := page.MustEval(`()=>{const r=fixtureTerm().element.querySelector('.xterm-screen').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};}`)
		page.Mouse.MustMoveTo(at.Get("x").Num(), at.Get("y").Num())
		page.Mouse.MustScroll(0, -120)
		time.Sleep(700 * time.Millisecond)
	}
	run(`()=>{window.fixtureScroll={y0:fixtureTerm().buffer.active.viewportY,h0:fixtureTerm()._core._renderService.dimensions.css.cell.height};}`)
	wheel()
	check("a wheel tick scrolls back into the scrollback", `()=>{const b=fixtureTerm().buffer.active;fixtureScroll.tick=fixtureScroll.y0-b.viewportY;return fixtureScroll.tick>=1&&b.viewportY<b.baseY;}`)
	run(`()=>{const w=document.querySelector('.vd-window');Object.assign(w.style,{left:'0px',top:'0px',width:'1600px',height:'994px'});}`)
	wait("a large window gets larger characters on the same 80x24 screen", `async()=>{await new Promise(r=>setTimeout(r,300));const term=fixtureTerm();
		return term.options.fontSize>fixtureSmallFont&&term.cols===80&&term.rows===24;}`)
	wait("the VT screen fills the large window's glass", terminalVTFills)
	run(`()=>{Object.assign(fixtureScroll,{y1:fixtureTerm().buffer.active.viewportY,h1:fixtureTerm()._core._renderService.dimensions.css.cell.height});}`)
	wheel()
	check("after the refit one wheel tick moves about as far as before, without a jump", `()=>{const s=fixtureScroll,moved=s.y1-fixtureTerm().buffer.active.viewportY;
		return s.h1!==s.h0&&moved>=1&&Math.abs(moved-s.tick*s.h0/s.h1)<=2;}`)
	run(`()=>fixtureTerm().scrollToBottom()`)
	// A style change re-pins the screen with the new style's font (its fit sets the line height); the select stays enabled.
	run(`()=>{window.fixtureVTStyle=fixtureRoot().dataset.terminalStyle;window.fixtureLargeFont=fixtureTerm().options.fontSize;fixtureStyle('apple2');}`)
	wait("the apple2 style re-pins the VT screen in its pixel font", `async()=>{const term=fixtureTerm(),root=fixtureRoot(),apple=TerminalStyles.profile('apple2');
		return root.dataset.terminalStyle==='apple2'&&term.options.fontFamily===apple.fontFamily&&
			!root.querySelector('select[data-terminal-style]').disabled&&await (`+terminalVTFills+`)();}`)
	run(`()=>fixtureStyle(fixtureVTStyle)`)
	wait("the previous style comes back with its font size on the VT screen", `async()=>{const term=fixtureTerm();
		return fixtureRoot().dataset.terminalStyle===fixtureVTStyle&&term.options.fontFamily===TerminalStyles.profile(fixtureVTStyle).fontFamily&&
			term.options.fontSize===fixtureLargeFont&&await (`+terminalVTFills+`)();}`)
	check("the VT screen never sends a resize", `()=>!fixtureSent(fixtureSocket()).some(f=>f.startsWith('txt:'))`)
	run(`async()=>{await fixtureInput('\x1d');}`)
	wait("the result keeps the VT screen", `async()=>{const term=fixtureTerm();return fixtureRoot().dataset.terminalMode==='result'&&(await fixtureText()).includes('NO CARRIER')&&
		fixtureRoot().dataset.terminalGeometry==='vt'&&term.options.fontSize===fixtureLargeFont&&term.cols===80&&term.rows===24;}`)
	run(`async()=>{await fixtureDismiss('q');}`)
	wait("the directory restores the style font and today's fit", `async()=>{const term=fixtureTerm(),root=fixtureRoot(),style=TerminalStyles.profile(root.dataset.terminalStyle);
		await new Promise(r=>requestAnimationFrame(r));
		return root.dataset.terminalMode==='directory'&&!root.hasAttribute('data-terminal-geometry')&&term.options.fontSize===fixtureStyleSize&&
			term.options.fontFamily===style.fontFamily&&!term.element.style.paddingLeft&&term.cols>80&&fixtureLive().length===0&&(await fixtureText()).includes('Telehack');}`)
	run(`()=>{const w=document.querySelector('.vd-window');[w.style.left,w.style.top,w.style.width,w.style.height]=fixtureWindowBox;}`)
	wait("back at the earlier window size", `async()=>{await new Promise(r=>requestAnimationFrame(r));const term=fixtureTerm();
		return term.cols===fixtureDirectoryGrid[0]&&term.rows===fixtureDirectoryGrid[1]&&fixtureRoot().dataset.terminalMode==='directory';}`)

	// 11. BBS: fixed 80x25 grid with the VGA font.
	run(`async()=>{await fixtureInput('0');await fixtureInput('3');await fixtureInput('\r');}`)
	wait("a BBS dials with a fixed 80x25 grid", `()=>{const s=fixtureSocket(),u=new URL(s.url),term=fixtureTerm();return u.searchParams.get('entry')==='vertrauen'&&
		u.searchParams.get('cols')==='80'&&u.searchParams.get('rows')==='25'&&term.cols===80&&term.rows===25&&fixtureRoot().dataset.terminalGeometry==='bbs'&&
		term.options.fontFamily.includes('Aura VGA');}`)
	// The fit settles over two or three frames after the font has loaded.
	wait("the VGA font fills and fits the glass, centered", `async()=>{
		const loaded=(await document.fonts.load('16px "Aura VGA"')).some(f=>f.status==='loaded');
		await new Promise(r=>setTimeout(r,300));
		const term=fixtureTerm(),scr=term.element.querySelector('.xterm-screen').getBoundingClientRect(),
			glass=fixtureRoot().querySelector('.vd-terminal-screen').getBoundingClientRect();
		return loaded&&Number.isInteger(term.options.fontSize*2)&&
			scr.width<=glass.width+0.5&&scr.height<=glass.height+0.5&&
			Math.max(scr.width/glass.width,scr.height/glass.height)>0.75&&
			Math.abs((scr.left-glass.left)-(glass.right-scr.right))<=2&&
			Math.abs((scr.top-glass.top)-(glass.bottom-scr.bottom))<=2;
	}`)
	wait("BBS socket open", `()=>fixtureSocket().readyState===1`)
	run(`()=>{fixtureControl({type:'connected',protocol:'telnet',kind:'bbs',charset:'cp437'});fixtureControl({type:'echo',remote:false,hidden:false});fixtureData('\x1b[2J\x1b[HVERTRAUEN LOGIN: ');}`)
	if full {
		run(`async()=>{await fixtureInput('x');}`)
	}
	wait("BBS output arrives", `async()=>(await fixtureText()).includes('VERTRAUEN LOGIN:')`)
	run(`async()=>{await fixtureInput('guest\r');}`)
	check("BBS input stays in character mode even without remote echo", `async()=>{const s=fixtureSent(fixtureSocket());return s.length===1&&s[0]==='bin:guest\r'&&!(await fixtureText()).includes('LOGIN: guest');}`)
	run(`async()=>{window.fixtureBbsFont=fixtureTerm().options.fontSize;const w=document.querySelector('.vd-window');w.style.width='640px';w.style.height='520px';}`)
	wait("a resize refits the VGA grid", `()=>{const term=fixtureTerm(),scr=term.element.querySelector('.xterm-screen').getBoundingClientRect(),glass=fixtureRoot().querySelector('.vd-terminal-screen').getBoundingClientRect();
		return term.cols===80&&term.rows===25&&term.options.fontSize<fixtureBbsFont&&scr.width<=glass.width+0.5&&scr.height<=glass.height+0.5;}`)
	check("80x25 mode never sends resize frames", `()=>!fixtureSent(fixtureSocket()).some(f=>f.startsWith('txt:'))`)
	run(`()=>{window.fixtureKeep=fixtureSocket();fixtureStyle('amber');}`)
	wait("the amber style is applied in 80x25 mode", `()=>{const root=fixtureRoot(),term=fixtureTerm();
		return root.dataset.terminalStyle==='amber'&&term.options.theme.foreground===TerminalStyles.profile('amber').theme.foreground&&
			term.cols===80&&term.rows===25&&term.options.fontFamily.includes('Aura VGA');}`)
	check("a style switch keeps 80x25 and the socket", `()=>fixtureSocket()===fixtureKeep&&fixtureKeep.readyState===1&&
		fixtureLive().length===1&&fixtureTerms.length===1&&fixtureRoot().dataset.terminalGeometry==='bbs'`)
	run(`()=>fixtureRoot().querySelector('[data-terminal-retronet-action]').click()`)
	wait("the toolbar button hangs up", `async()=>(await fixtureText()).includes('NO CARRIER')&&fixtureRoot().dataset.terminalMode==='result'&&fixtureLive().length===0`)
	run(`async()=>{const w=document.querySelector('.vd-window');w.style.width='960px';w.style.height='720px';await fixtureDismiss('q');}`)
	wait("leaving 80x25 restores the style font and fit", `async()=>{const term=fixtureTerm(),root=fixtureRoot();return root.dataset.terminalMode==='directory'&&(await fixtureText()).includes('Telehack')&&
		!root.hasAttribute('data-terminal-geometry')&&term.options.fontFamily===TerminalStyles.profile(root.dataset.terminalStyle).fontFamily&&
		!term.element.style.paddingLeft&&!(term.cols===80&&term.rows===25);}`)

	// 12. SSH first contact for an own entry.
	run(`async()=>{await fixtureInput('3');await fixtureInput('7');await fixtureInput('\r');}`)
	wait("an own SSH entry dials by ID on the 80x24 VT screen", `()=>{const u=new URL(fixtureSocket().url);return u.searchParams.get('entry')==='own-fresh0000001'&&fixtureSocket().readyState===1&&
		fixtureRoot().dataset.terminalGeometry==='vt'&&u.searchParams.get('cols')==='80'&&u.searchParams.get('rows')==='24';}`)
	run(`()=>fixtureControl({type:'hostkey_prompt',key_type:'ssh-ed25519',fingerprint:'SHA256:'+'C'.repeat(43)})`)
	wait("first contact shows the fingerprint and a localized question", `async()=>{const flat=await fixtureFlat();return flat.includes(t('desktop.terminal_retronet_hostkey_title'))&&flat.includes('ssh-ed25519')&&
		flat.includes('SHA256:'+'C'.repeat(43))&&flat.includes('('+t('desktop.terminal_retronet_hostkey_yes')+'/'+t('desktop.terminal_retronet_hostkey_no')+')')&&
		fixtureRoot().dataset.terminalMode==='dialing';}`)
	// ASCII y in one run, the localized letter (upper case) in the other; both are accepted case-insensitively.
	answer := `t('desktop.terminal_retronet_hostkey_yes').toUpperCase()`
	if full {
		answer = `'y'`
	}
	run(`async()=>{await fixtureInput('x');await fixtureInput(` + answer + `);}`)
	check("the answer goes out as hostkey_decision and echoes the localized letter", `async()=>{const s=fixtureSent(fixtureSocket());await fixtureFlush();const lines=fixtureLines(),question=lines.findIndex(l=>l.includes('('+t('desktop.terminal_retronet_hostkey_yes')+'/'));
		return s.length===1&&s[0]==='txt:{"type":"hostkey_decision","accept":true}'&&question>=0&&lines[question].trimEnd().endsWith(' '+t('desktop.terminal_retronet_hostkey_yes'));}`)
	run(`()=>fixtureControl({type:'connected',protocol:'ssh'})`)
	wait("SSH connects without the Telnet notice", `async()=>{const text=await fixtureText();return text.includes('CONNECT 14400')&&!text.includes(t('desktop.terminal_retronet_telnet_notice'))&&fixtureRoot().dataset.terminalMode==='retro';}`)
	check("an SSH CONNECT announces only the hang-up hint", `()=>fixtureRoot().querySelector('[data-terminal-announce]').textContent===t('desktop.terminal_retronet_hangup_hint')`)
	run(`async()=>{await fixtureInput('\x1d');await fixtureDismiss('q');}`)
	wait("back in the directory after SSH", backInDirectory)
	check("the dialed own entry stays selected", `async()=>(await fixtureSelectedLine()).includes('Fresh SSH')`)

	// 13. Own entries (admin): validation, create, edit, server error, delete, catalog guard.
	run(`async()=>{await fixtureInput('n');}`)
	wait("N opens the new-entry dialog", `()=>!!document.querySelector('dialog[data-terminal-retronet-dialog="new"][open]')`)
	run(`()=>fixtureForm('new',{name:'New Board',host:'10.0.0.5',port:'23'},true)`)
	check("private addresses are rejected before saving", `()=>fixtureDialogError('new')===t('desktop.terminal_retronet_error_private_host')&&fixturePuts().length===0`)
	run(`()=>fixtureForm('new',{host:'bbs.example.net',port:'25'},true)`)
	check("mail ports are rejected", `()=>fixtureDialogError('new')===t('desktop.terminal_retronet_error_mail_port')&&fixturePuts().length===0`)
	run(`()=>fixtureForm('new',{port:'2323',kind:'bbs'},true)`)
	wait("the new entry is saved and selected", `async()=>!fixtureDialog('new')&&(await fixtureSelectedLine()).includes('New Board')`)
	check("the save re-read the directory, then stored the complete own-entry document", `()=>{const doc=fixturePuts().at(-1),added=doc.entries.find(e=>e.name==='New Board'),home=doc.entries.find(e=>e.id==='own-homeboard001'),put=fixtureCalls.findIndex(c=>c.method==='PUT'&&
		c.path==='/api/desktop/settings'),read=fixtureCalls.slice(0,put).map(c=>c.path).lastIndexOf('/api/desktop/retronet/directory');
		return read>=0&&doc.version===1&&doc.entries.length===3&&/^own-[a-z0-9]{12}$/.test(added.id)&&added.protocol==='telnet'&&
		added.kind==='bbs'&&added.charset==='cp437'&&added.host==='bbs.example.net'&&added.port===2323&&!('user' in added)&&
		!('own' in added)&&!('category' in added)&&home.host_key==='SHA256:'+'A'.repeat(43)&&home.user==='guest';}`)
	run(`async()=>{await fixtureInput('3');await fixtureInput('6');await fixtureInput('e');}`)
	wait("E opens the editor with the stored values", `()=>{const d=document.querySelector('dialog[data-terminal-retronet-dialog="edit"][open]');return !!d&&d.querySelector('[name="name"]').value==='Home Board'&&
		d.querySelector('[name="protocol"]').value==='ssh'&&d.querySelector('[name="user"]').value==='guest'&&!d.querySelector('[name="user"]').closest('label').hidden&&
		d.querySelector('[name="kind"]').closest('label').hidden;}`)
	run(`()=>fixtureForm('edit',{name:'Home Board II'},true)`)
	wait("a rename keeps the pinned host key", `()=>{const doc=fixturePuts().at(-1),home=doc.entries.find(e=>e.id==='own-homeboard001');return !fixtureDialog('edit')&&doc.entries.length===3&&home.name==='Home Board II'&&home.host_key==='SHA256:'+'A'.repeat(43);}`)
	run(`async()=>{await fixtureInput('3');await fixtureInput('6');await fixtureInput('e');}`)
	wait("the editor opens again", `()=>!!document.querySelector('dialog[data-terminal-retronet-dialog="edit"][open]')`)
	run(`()=>fixtureForm('edit',{port:'2223'},true)`)
	wait("changing the port clears the host key", `()=>{const home=fixturePuts().at(-1).entries.find(e=>e.id==='own-homeboard001');return !fixtureDialog('edit')&&home.port===2223&&!('host_key' in home);}`)
	run(`async()=>{window.fixtureSettingsError='invalid desktop setting value for retronet.entries';await fixtureInput('3');await fixtureInput('6');await fixtureInput('e');}`)
	wait("the editor opens for the failing save", `()=>!!document.querySelector('dialog[data-terminal-retronet-dialog="edit"][open]')`)
	run(`()=>fixtureForm('edit',{name:'Broken'},true)`)
	wait("server errors stay in the dialog", `()=>fixtureDialogError('edit')===t('desktop.terminal_retronet_error_save',{message:fixtureSettingsError})&&!!document.querySelector('dialog[data-terminal-retronet-dialog="edit"][open]')`)
	run(`()=>{window.fixtureSettingsError='';fixtureDialog('edit').querySelector('[data-retronet-cancel]').click();}`)
	check("cancel asks before discarding unsaved edits", `()=>{const d=fixtureDialog('edit');return !!d&&d.open&&!d.querySelector('[data-retronet-confirm]').hidden;}`)
	run(`()=>fixtureDialog('edit').querySelector('[data-retronet-discard]').click()`)
	wait("discard closes without saving", `()=>!fixtureDialog('edit')&&fixtureOwn.some(e=>e.name==='Home Board II')&&!fixtureOwn.some(e=>e.name==='Broken')`)
	run(`async()=>{await fixtureInput('3');await fixtureInput('8');await fixtureInput('\x1b[3~');}`)
	wait("Del asks for confirmation", `()=>{const d=document.querySelector('dialog[data-terminal-retronet-dialog="delete"][open]');return !!d&&d.textContent.includes('New Board');}`)
	run(`()=>fixtureDialog('delete').querySelector('button[type="submit"]').click()`)
	wait("delete stores the remaining entries", `async()=>{const doc=fixturePuts().at(-1);return !fixtureDialog('delete')&&doc.entries.length===2&&!doc.entries.some(e=>e.name==='New Board')&&!(await fixtureText()).includes('New Board');}`)
	run(`async()=>{await fixtureInput('0');await fixtureInput('1');await fixtureInput('e');}`)
	wait("E on a catalog entry explains why", `async()=>(await fixtureSelectedLine()).startsWith('>01')&&(await fixtureText()).includes(t('desktop.terminal_retronet_not_own'))`)
	check("catalog entries cannot be edited", `()=>!fixtureDialog('edit')&&!document.querySelector('dialog[data-terminal-retronet-dialog]')`)

	// 14. Local shell 00 (Code Studio socket), Ctrl+] back, non-admin directory.
	run(`async()=>{window.fixtureCanEdit=false;await fixtureInput('0');await fixtureInput('0');await fixtureInput('\r');}`)
	wait("00 opens today's shell socket", `()=>{const s=fixtureSocket(),root=fixtureRoot(),btn=root.querySelector('[data-terminal-retronet-action]');return new URL(s.url).pathname==='/api/code-studio/terminal'&&
		s.binaryType==='arraybuffer'&&s.readyState===1&&root.dataset.terminalMode==='shell'&&root.dataset.terminalState==='desktop.terminal_running'&&
		fixtureTerm().options.convertEol===true&&fixtureLive().length===1&&!btn.hidden&&btn.textContent===t('desktop.terminal_retronet_directory');}`)
	run(`async()=>{await fixtureInput('ls');}`)
	check("shell keystrokes leave as binary frames", `()=>{const s=fixtureSocket();
		return s.sent.some(f=>f instanceof Uint8Array&&new TextDecoder().decode(f)==='ls')&&!fixtureSent(s).includes('txt:ls');}`)
	check("the shell socket takes the xterm grid", `()=>{const s=fixtureSocket(),term=fixtureTerm(),frames=fixtureSent(s).filter(f=>f.startsWith('txt:{"type":"resize"'));
		if(!frames.length)return false;const grid=JSON.parse(frames.at(-1).slice(4));return grid.cols===term.cols&&grid.rows===term.rows;}`)
	run(`async()=>{window.fixtureShell=fixtureSocket();await fixtureInput('\x1d');}`)
	wait("Ctrl+] leaves the shell for the directory", `async()=>fixtureShell.readyState===3&&!fixtureSent(fixtureShell).includes('bin:\x1d')&&fixtureRoot().dataset.terminalMode==='directory'&&(await fixtureText()).includes('Telehack')&&fixtureLive().length===0`)
	// Keys are handled in order: once the later jump to 02 shows, N has been processed.
	run(`async()=>{await fixtureInput('n');await fixtureInput('0');await fixtureInput('2');}`)
	wait("the keys after N are handled", `async()=>(await fixtureSelectedLine()).startsWith('>02')`)
	check("non-admins get no entry editor", `async()=>!fixtureDialog('new')&&!document.querySelector('dialog[data-terminal-retronet-dialog]')&&
		!(await fixtureText()).includes(t('desktop.terminal_retronet_help_admin').slice(0,12))`)

	// 15. Modem sounds follow the key-click rules.
	run(`async()=>{localStorage.setItem('aurago.desktop.terminal.audioMuted','0');await fixtureInput('0');await fixtureInput('1');await fixtureInput('\r');}`)
	if full {
		wait("an unmuted retro dial synthesizes tones", `()=>fixtureOscillators>0`)
	} else {
		// Reduced motion prints the whole transcript at once and finishes the dial: no tone can follow.
		wait("reduced motion prints the dial at once", `async()=>(await fixtureText()).includes('ATDT telehack.com')`)
		check("reduced motion never plays modem tones", `()=>fixtureOscillators===0`)
	}
	run(`async()=>{localStorage.setItem('aurago.desktop.terminal.audioMuted','1');await fixtureInput('\x1d');}`)
	wait("hang-up while dialing", `async()=>(await fixtureText()).includes('NO CARRIER')&&fixtureLive().length===0&&fixtureRoot().dataset.terminalMode==='result'`)
	run(`async()=>{await fixtureDismiss('q');}`)
	wait("back in the directory after the audio check", backInDirectory)

	// 16. Policy: unrelated events change nothing; switching the toggle off falls back to the shell.
	run(`()=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{serial_browser_enabled:false,serial_host_enabled:false}}))`)
	check("a policy event without retronet_enabled changes nothing", `()=>fixtureRoot().dataset.terminalMode==='directory'&&fixtureLive().length===0`)
	run(`()=>{terminalTest.state.bootstrap.retronet_enabled=false;document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{retronet_enabled:false}}));}`)
	wait("toggle off switches the directory to the shell", `()=>{const root=fixtureRoot(),s=fixtureSocket();return root.dataset.terminalMode==='shell'&&new URL(s.url).pathname==='/api/code-studio/terminal'&&
		s.readyState===1&&root.querySelector('[data-terminal-retronet-action]').hidden&&root.querySelector('[data-terminal-baud-label]').hidden&&
		fixtureLive().length===1;}`)
	run(`async()=>{await fixtureInput('\x1d');}`)
	check("with Retro-Net off Ctrl+] reaches the shell", `()=>fixtureSent(fixtureSocket()).includes('bin:\x1d')&&fixtureRoot().dataset.terminalMode==='shell'`)

	// 17. A new window with the toggle off behaves exactly as today.
	run(`async()=>{window.fixtureMark=fixtureSockets.length;window.fixtureCallMark=fixtureCalls.length;await fixtureBoot(false);}`)
	wait("toggle off opens the Code Studio shell", `()=>{const created=fixtureSockets.slice(fixtureMark);
		return created.length>=1&&created[0].readyState===1&&new URL(created[0].url).pathname==='/api/code-studio/terminal'&&
			fixtureRoot().dataset.terminalMode==='shell'&&fixtureRoot().dataset.terminalState==='desktop.terminal_running';}`)
	check("toggle off opens nothing else", `()=>{const root=fixtureRoot();
		return fixtureSockets.length===fixtureMark+1&&fixtureLive().length===1&&
			!fixtureCalls.slice(fixtureCallMark).some(c=>c.path.startsWith('/api/desktop/retronet'))&&
			root.querySelector('[data-terminal-retronet-action]').hidden&&root.querySelector('[data-terminal-baud-label]').hidden;}`)

	// 18. "Open Terminal Here" goes straight to the shell; the toolbar opens the directory; double-click dials.
	// The workspace root is the empty path: a present path key of any value means "shell here".
	run(`async()=>{window.fixtureMark=fixtureSockets.length;window.fixtureCallMark=fixtureCalls.length;await fixtureBoot(true,{path:''});}`)
	wait("the workspace root (empty path) opens the shell directly", `()=>{const created=fixtureSockets.slice(fixtureMark),root=fixtureRoot();
		return created.length>=1&&created[0].readyState===1&&new URL(created[0].url).pathname==='/api/code-studio/terminal'&&
			root.dataset.terminalMode==='shell'&&root.dataset.terminalState==='desktop.terminal_running';}`)
	check("the workspace root makes no Retro-Net calls", `()=>fixtureSockets.length===fixtureMark+1&&fixtureLive().length===1&&
		!fixtureCalls.slice(fixtureCallMark).some(c=>c.path.startsWith('/api/desktop/retronet'))`)
	run(`async()=>{window.fixtureMark=fixtureSockets.length;window.fixtureCallMark=fixtureCalls.length;await fixtureBoot(true,{path:'/workspace/projects'});}`)
	wait("path context opens the shell directly", `()=>{const created=fixtureSockets.slice(fixtureMark),root=fixtureRoot();
		return created.length>=1&&created[0].readyState===1&&new URL(created[0].url).pathname==='/api/code-studio/terminal'&&
			root.dataset.terminalMode==='shell'&&root.dataset.terminalState==='desktop.terminal_running';}`)
	check("path context opens no directory", `()=>{const btn=fixtureRoot().querySelector('[data-terminal-retronet-action]');
		return fixtureSockets.length===fixtureMark+1&&fixtureLive().length===1&&
			!fixtureCalls.slice(fixtureCallMark).some(c=>c.path==='/api/desktop/retronet/directory')&&
			!btn.hidden&&btn.textContent===t('desktop.terminal_retronet_directory');}`)
	run(`()=>fixtureRoot().querySelector('[data-terminal-retronet-action]').click()`)
	wait("the toolbar opens the directory", backInDirectory)
	run(`async()=>{await fixtureFlush();const term=fixtureTerm(),row=fixtureLines().findIndex(l=>l.includes('Telehack')),screen=term.element.querySelector('.xterm-screen'),r=screen.getBoundingClientRect();
		screen.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,clientX:r.left+20,clientY:r.top+(row+0.5)*r.height/term.rows}));}`)
	wait("a double-click dials", `()=>new URL(fixtureSocket().url).searchParams.get('entry')==='telehack'&&fixtureLive().length===1&&fixtureRoot().dataset.terminalMode==='dialing'`)
	run(`async()=>{await fixtureInput('\x1d');await fixtureDismiss('q');}`)
	wait("back in the directory after the double-click dial", backInDirectory)

	// 18b. The directory answers HTTP 403 (Retro-Net switched off server-side): today's shell, nothing of the
	// directory left on the fresh screen, the cursor visible again, exactly one socket.
	run(`async()=>{window.fixtureDirectoryStatus=403;window.fixtureMark=fixtureSockets.length;window.fixtureCallMark=fixtureCalls.length;await fixtureBoot(true);}`)
	wait("HTTP 403 falls back to today's shell", `async()=>{const created=fixtureSockets.slice(fixtureMark),root=fixtureRoot(),term=fixtureTerm(),text=await fixtureText();
		return fixtureCalls.slice(fixtureCallMark).some(c=>c.path==='/api/desktop/retronet/directory'&&c.failed)&&created.length===1&&
		new URL(created[0].url).pathname==='/api/code-studio/terminal'&&created[0].readyState===1&&fixtureLive().length===1&&
		root.dataset.terminalMode==='shell'&&root.dataset.terminalState==='desktop.terminal_running'&&term.options.convertEol===true&&
		!text.trim()&&root.querySelector('[data-terminal-retronet-action]').hidden&&root.querySelector('[data-terminal-baud-label]').hidden;}`)
	check("the shell screen is the normal buffer with a visible cursor and auto-wrap", `()=>{const term=fixtureTerm();return term.buffer.active.type==='normal'&&term._core.coreService.isCursorHidden===false&&term.modes.wraparoundMode===true&&!fixtureLines().join('').trim();}`)
	run(`async()=>{window.fixtureDirectoryStatus=0;await fixtureInput('ls');}`)
	check("the fallback shell takes keys and Ctrl+] stays with it", `async()=>{await fixtureInput('\x1d');const s=fixtureSent(fixtureSocket());return s.includes('bin:ls')&&s.includes('bin:\x1d')&&fixtureRoot().dataset.terminalMode==='shell'&&fixtureLive().length===1;}`)

	// 18c. The server ends a call with NO CARRIER / disabled before the policy change reaches the page (the
	// bootstrap still says on): the result already offers the shell and the next key opens it, not the directory.
	run(`async()=>{window.fixtureMark=fixtureSockets.length;await fixtureBoot(true);}`)
	wait("a fresh window shows the directory again", backInDirectory)
	run(`async()=>{await fixtureInput('0');await fixtureInput('1');await fixtureInput('\r');}`)
	wait("a call to Telehack opens", `()=>fixtureSockets.length===fixtureMark+1&&fixtureSocket().readyState===1&&new URL(fixtureSocket().url).searchParams.get('entry')==='telehack'`)
	run(`()=>{fixtureControl({type:'result',code:'NO CARRIER',reason:'disabled'});fixtureSocket().serverClose(1000);}`)
	check("a disabled result offers the shell, not the directory", `async()=>{const text=await fixtureText(),root=fixtureRoot();return text.includes('NO CARRIER')&&text.includes(t('desktop.terminal_retronet_result_disabled'))&&
		text.includes(t('desktop.terminal_retronet_press_key_shell'))&&!text.includes(t('desktop.terminal_retronet_press_key'))&&root.dataset.terminalMode==='result'&&
		root.querySelector('[data-terminal-retronet-action]').hidden&&fixtureLive().length===0;}`)
	run(`async()=>{window.fixtureCallMark=fixtureCalls.length;window.fixtureMark=fixtureSockets.length;await fixtureDismiss('q');}`)
	wait("the next key opens the local shell", `()=>{const created=fixtureSockets.slice(fixtureMark),root=fixtureRoot();
		return created.length===1&&created[0].readyState===1&&new URL(created[0].url).pathname==='/api/code-studio/terminal'&&fixtureLive().length===1&&
			root.dataset.terminalMode==='shell'&&root.dataset.terminalState==='desktop.terminal_running'&&!fixtureCalls.slice(fixtureCallMark).some(c=>c.path==='/api/desktop/retronet/directory');}`)

	// 19. Dispose closes everything; the one-socket invariant held throughout.
	run(`()=>TerminalApp.dispose()`)
	check("dispose closes every socket", `()=>fixtureLive().length===0`)
	check("no browser errors and never two live sockets", `()=>fixtureErrors.length===0`)
}
