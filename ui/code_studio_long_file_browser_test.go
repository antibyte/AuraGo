package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// The parts of a long file: it is read once and in pieces, and somebody who types pays for the line that is changed.
func TestCodeStudioPartsOfALongFileBrowser(t *testing.T) {
	_, check, keys, press := newCodeStudioAI(t)
	const kit = `
		const long=()=>tab('long.go'), scan=()=>long().symbolScan, rows=()=>all('[data-outline] [data-outline-line]').map(row=>row.textContent.slice(1)+' '+row.dataset.outlineLine), lens=ms=>new Promise(resolve=>setTimeout(resolve,ms));
		const known=()=>csState().outline.rows.length;
	`
	check("the outline of twenty thousand lines", kit+`
		await editorDisk.write('/workspace/long.go','package long\n\n'+Array.from({length:2500},(_,at)=>'// Run'+at+' runs.\nfunc Run'+at+'() int {\n\tsum := 0\n\tif sum > '+at+' {\n\t\tsum++\n\t}\n\treturn sum\n}\n').join(''));
		if(el('[data-section="outline"]').getAttribute('aria-expanded')!=='true')el('[data-section="outline"]').click();
		await open('long.go');
		await csWait(()=>known()===2500,6000);
		return same('rows',rows().slice(0,2),['Run0 4','Run1 12']);
	`)
	check("a caret in an ordinary line", kit+`
		const {view}=long();view.focus();view.dispatch({selection:{anchor:view.state.doc.line(29).to},scrollIntoView:true});await lens(600);
		window.csLong={symbols:scan().symbols,rows:csState().outline.rows,read:0};
		const {readLine}=scan();scan().readLine=text=>{csLong.read+=1;return readLine(text);};
		return same('line',view.state.doc.line(29).text,'\tsum := 0');
	`)
	keys(" + 1")
	check("a key reads its line, and nothing is listed anew", kit+`
		await lens(900);
		return same('kept',[scan().symbols===csLong.symbols,csState().outline.rows===csLong.rows,csLong.read<=4,csLong.read>0],[true,true,true,true]);
	`)
	press(input.Enter)
	check("a new line moves what is below it", kit+`
		await csWait(()=>rows().some(row=>row==='Run4 37'),3000);
		return same('the ones above and below',[rows().slice(2,5),csLong.read<=8],[['Run2 20','Run3 28','Run4 37'],true]);
	`)
	check("a long paste is read in pieces and the list stays until then", kit+`
		const {view}=long(), end=view.state.doc.length;
		view.dispatch({changes:{from:end,insert:Array.from({length:3000},(_,at)=>'func More'+at+'() {}\n').join('')}});
		const least=[];for(let look=0;look<30&&known()!==5500;look+=1){least.push(known());await lens(50);}
		return same('rows',[known(),Math.min(...least,2500)],[5500,2500]);
	`)
}
