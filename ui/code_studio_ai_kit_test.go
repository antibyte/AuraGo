package ui

import (
	"testing"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
)

// codeStudioAIKit stands in for the language model of the server. Every question waits in csAI.asked until the test answers it:
// { route, body, aborted, answer(body), fail(status, body, headers) }. csAI.auto answers at once instead, when it returns something.
// Without a translator the window shows the English texts of the code, so the tests do not depend on the locale files.
const codeStudioAIKit = `()=>{
	const real=window.fetch.bind(window), asked=[];
	window.t=key=>key;
	window.csAI={
		asked, auto:null, of:route=>asked.filter(ask=>ask.route===route),
		async next(route,count){return (await csWait(()=>csAI.of(route).length>=count&&csAI.of(route)[count-1],4000));}
	};
	window.fetch=(resource,options={})=>{
		const url=new URL(typeof resource==='string'?resource:resource.url,location.href), hit=url.pathname.match(/^\/api\/code-studio\/ai\/(complete|edit)$/);
		if(!hit)return real(resource,options);
		return new Promise((resolve,reject)=>{
			const send=(status,body,headers={})=>resolve(new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json',...headers}}));
			const ask={route:hit[1],body:JSON.parse(options.body),at:performance.now(),aborted:false,answer:body=>send(200,body),fail:send};
			options.signal?.addEventListener('abort',()=>{ask.aborted=true;reject(new DOMException('stopped','AbortError'));});
			asked.push(ask);
			const own=csAI.auto&&csAI.auto(ask);
			if(own)send(200,own);
		});
	};
	// A selection by the lines of a file, counted from one.
	window.csLines=(view,from,to=from)=>{const doc=view.state.doc;view.focus();view.dispatch({selection:{anchor:doc.line(from).from,head:doc.line(to).to},scrollIntoView:true});};
	return true;
}`

// newCodeStudioAI is the editor kit with the model, and a real keyboard.
func newCodeStudioAI(t *testing.T) (page *rod.Page, check func(name, js string), keys func(text string), press func(keys ...input.Key)) {
	t.Helper()
	page, _, check = newCodeStudioEditor(t)
	page.MustEval(codeStudioAIKit)
	keys = func(text string) {
		t.Helper()
		if err := page.InsertText(text); err != nil {
			t.Fatal(err)
		}
	}
	// The last one is pressed while the others are held.
	press = func(chord ...input.Key) {
		t.Helper()
		actions, last := page.KeyActions(), len(chord)-1
		for _, key := range chord[:last] {
			actions = actions.Press(key)
		}
		if err := actions.Type(chord[last]).Do(); err != nil {
			t.Fatal(err)
		}
	}
	return page, check, keys, press
}
