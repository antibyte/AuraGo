package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

func TestMailReceiptsConfigBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := browser.Timeout(30 * time.Second).MustPage(configRefreshFixtureOrigin(t, "de", false) + "/config#overview").Timeout(30 * time.Second)
	defer func() { _ = page.Timeout(5 * time.Second).Close() }()
	waitForJSBool(t, page, `() => !!document.querySelector('.pw-overview-card')`)
	page.MustEval(`() => {
 const original = window.fetch.bind(window);
 const id = 'a'.repeat(64), rev = 'b'.repeat(64);
 window.receiptFixture = {reads:0,writes:[],confirmations:[],channels:[],state:'unknown',revision:rev};
 window.showConfirm = async text => {receiptFixture.confirmations.push(text);return true;};
 window.fetch = async (input, options={}) => {
  const url = new URL(String(input), location.origin), f=receiptFixture;
  if (!url.pathname.startsWith('/api/mail-notifications/receipts')) return original(input,options);
  if (options.method==='POST') {
   f.writes.push(JSON.parse(options.body));
   if (f.conflict) return new Response('{}',{status:409});
   f.state='sent';f.revision='c'.repeat(64);
   throw new Error('synthetic lost acknowledgement');
  }
  f.reads++;
  const selectedChannel=url.searchParams.get('channel') || '';
  f.channels.push(selectedChannel);
  if (selectedChannel) await new Promise(resolve => setTimeout(resolve, 30));
  const more=url.searchParams.has('cursor');
  const rows=more ? [{id:'d'.repeat(64),revision:rev,channel:'ntfy',status:'unknown',attempted_at:'2026-11-13T12:00:00Z'}] : selectedChannel ? [
   {id,revision:f.revision,channel:selectedChannel,status:f.state,attempted_at:'2026-11-13T12:00:00Z'}
  ] : [
   {id,revision:f.revision,channel:'telegram',status:f.state,attempted_at:'2026-11-13T12:00:00Z',expires_at:f.state==='sent'?'2026-12-13T12:00:00Z':undefined,subject:'MUST_NOT_RENDER',recipient:'MUST_NOT_RENDER'},
   {id:'e'.repeat(64),revision:rev,channel:'discord',status:'active',attempted_at:'2026-11-13T12:00:00Z'}];
  return new Response(JSON.stringify({receipts:rows,channels:[{channel:'telegram',count:2,limit:2000}],next_cursor:more?'':'fixture-cursor'}),{headers:{'Content-Type':'application/json'}});
 };
}`)
	page.MustEval(`async () => {await selectSection('notifications');}`)
	waitForJSBool(t, page, `() => document.querySelectorAll('#config-mail-receipts tbody tr').length===2`)
	if !page.MustEval(`() => {
 const root=document.getElementById('config-mail-receipts'), rows=root.querySelectorAll('tbody tr');
 const help=document.getElementById(root.querySelector('select').getAttribute('aria-describedby'));
 return root.innerText.includes(t('config.mail_receipts.title')) && root.innerText.includes('2/2000') &&
 !!help?.textContent.trim() && root.contains(help) &&
  rows[0].innerText.includes('Zustellung unklar') && rows[0].querySelectorAll('button').length===2 &&
  Array.from(rows[0].querySelectorAll('button')).every(b=>!b.disabled) &&
 rows[1].innerText.includes(t('config.mail_receipts.active')) && rows[1].querySelectorAll('button').length===0 &&
 !root.innerText.includes('MUST_NOT_RENDER') && receiptFixture.writes.length===0;
}`).Bool() {
		t.Fatal("receipt metadata, active guards or privacy boundary failed")
	}
	page.MustEval(`() => {
 const filter=document.querySelector('#config-mail-receipts select');
	 filter.focus();
}`)
	page.Keyboard.MustType(input.ArrowDown)
	waitForJSBool(t, page, `() => {
 const root=document.getElementById('config-mail-receipts'), filter=root.querySelector('select');
 return !root.matches('[aria-busy="true"]') && document.activeElement===filter && receiptFixture.channels.at(-1)==='ntfy' && root.querySelector('tbody tr:first-child td').textContent==='ntfy';
}`)
	page.MustEval(`() => {
	 document.querySelector('#config-mail-receipts select').focus();
	}`)
	page.Keyboard.MustType(input.ArrowDown)
	waitForJSBool(t, page, `() => {
 const root=document.getElementById('config-mail-receipts'), filter=root.querySelector('select');
 return !root.matches('[aria-busy="true"]') && document.activeElement===filter && receiptFixture.channels.at(-1)==='pushover' && root.querySelector('tbody tr:first-child td').textContent==='Pushover';
}`)
	page.Keyboard.MustType(input.Home)
	waitForJSBool(t, page, `() => !document.getElementById('config-mail-receipts').matches('[aria-busy="true"]') && document.querySelector('#config-mail-receipts tbody tr').innerText.includes('Zustellung unklar')`)
	page.MustElement("#config-mail-receipts tbody tr:first-child button:first-child").Timeout(5 * time.Second).MustClick()
	waitForJSBool(t, page, `() => receiptFixture.reads>=2 && document.querySelector('#config-mail-receipts tbody tr').innerText.includes('Zugestellt')`)
	if !page.MustEval(`() => receiptFixture.writes.length===1 && receiptFixture.confirmations.length===1 &&
 Object.keys(receiptFixture.writes[0]).sort().join(',')==='resolution,revision' && receiptFixture.writes[0].resolution==='sent' &&
 receiptFixture.confirmations[0].includes('Telegram') && receiptFixture.confirmations[0].includes('a'.repeat(12)) &&
 receiptFixture.confirmations[0].includes(document.querySelector('#config-mail-receipts tbody tr:first-child td:nth-child(2)').textContent) &&
 document.querySelector('#config-mail-receipts tbody tr:first-child button')?.textContent.includes('korrigieren') &&
 document.querySelectorAll('#config-mail-receipts tbody tr:first-child button').length===1 &&
 document.getElementById('config-mail-receipts').innerText.includes('erneut gelesen')`).Bool() {
		t.Fatal("lost response was replayed or sent receipt did not get a targeted correction")
	}
	page.MustEval(`() => {receiptFixture.conflict=true;}`)
	page.MustEval(`() => document.querySelector('#config-mail-receipts tbody tr:first-child button').click()`)
	waitForJSBool(t, page, `() => receiptFixture.reads>=3 && !document.getElementById('config-mail-receipts').matches('[aria-busy=true]')`)
	if !page.MustEval(`() => receiptFixture.writes.length===2 && receiptFixture.writes[1].resolution==='not_sent' && receiptFixture.writes[1].revision==='c'.repeat(64) &&
 receiptFixture.confirmations[1].includes('a'.repeat(12)) && receiptFixture.confirmations[1].includes('erneut senden')`).Bool() {
		t.Fatal("sent correction did not bind the exact refreshed receipt and warn about a possible duplicate")
	}
	page.MustEval(`() => document.getElementById('config-mail-receipts-more').click()`)
	waitForJSBool(t, page, `() => document.querySelectorAll('#config-mail-receipts tbody tr').length===3`)
	if !page.MustEval(`() => document.getElementById('config-mail-receipts-more').hidden && receiptFixture.writes.length===2`).Bool() {
		t.Fatal("paging triggered a mutation or retained a finished cursor")
	}
	page.MustEval(`async () => {await selectSection('overview');}`)
	if page.MustHas("#config-mail-receipts") {
		t.Fatal("receipt card survived section navigation")
	}
}
