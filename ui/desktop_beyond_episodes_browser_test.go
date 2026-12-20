package ui

import (
	"encoding/base64"
	"testing"
	"time"

	"aurago/internal/beyond/incognito"
	"aurago/internal/beyond/oracle"
	"aurago/internal/voice"

	"github.com/go-rod/rod/lib/proto"
)

// The two stages use the same event feed as the other experiments. Use real
// simulator frames, with polling gated so each composition can be inspected.
func TestDesktopBeyondEpisodesBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	b := newBeyondBrowser(t, 1366, 860)
	p := b.page
	wav, err := voice.EncodeWAVPCM16(make([]int16, 72000), 24000)
	if err != nil {
		t.Fatal(err)
	}
	b.fx.with(func(f *beyondBrowserFixtures) { f.speechWAV = wav })
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(p); err != nil {
		t.Fatal(err)
	}
	p.MustEval(`()=>{window.SYSTEM_LANG='de';document.documentElement.lang='de';}`)
	b.open()
	b.wait(20*time.Second, "poster art", `()=>document.querySelectorAll('.by-poster-art img').length===4&&[...document.querySelectorAll('.by-poster-art img')].every(i=>i.naturalWidth>0)`)
	b.shot("programme")
	v := oracle.New(0)
	day := v.Dawn()
	first := *day
	day.Step("rain", 14)
	rainy := *day
	for _, move := range []string{"knock", "lure", "sign"} {
		day.Step(move, 12)
	}
	if !day.Decide("approve") {
		t.Fatal("unreachable prophecy")
	}
	for day.Turn < oracle.Turns {
		day.Step("wait", 12)
	}
	saved, ok := day.Dusk(v)
	if !ok {
		t.Fatal("dusk")
	}
	saved.Revision = 1
	day.Village = saved

	s := incognito.New("restaurant", 0)
	opening := *s
	for _, beat := range incognito.Find("restaurant").Beats {
		var choices [3]incognito.Decision
		for i, move := range beat.Need {
			choices[i] = incognito.Decision{Move: move, Signal: "tap"}
		}
		choices[0].Text = "Einmal Forelle, bitte."
		if !s.Resolve(choices) {
			t.Fatal("invalid fixture")
		}
	}
	p.MustEval(`(first,rainy,end,next,opening,won)=>{
        const ok=value=>({ok:true,status:200,value});
        window.episodeTest={poll:0,finish:false,resets:0,cast:0,first};
        const f=window.episodeTest;
        Beyond.POLL_MS=100;
        Beyond.net.scene=async(ctx,path,body)=>{
            if(path==='oracle/village')return ok(f.first);
            if(path==='oracle/chronicle')return ok({entries:[end.goal]});
            if(path==='oracle/new'&&body.confirm===true&&body.revision===1){
                f.resets++;f.first=first;return ok(first);
            }
            if(path==='incognito/cast')return ok({cast_id:String(++f.cast),seats:['Professor','Ninja','Punk'].map(name=>({name}))});
            if(path.endsWith('/start')){
                f.finish=false;f.poll=0;
                f.kind=path.split('/')[0];f.body=body;
                return ok({run_id:f.kind});
            }
            throw new Error('unexpected request '+path);
        };
        Beyond.net.run=async(ctx,id,since)=>{
            const village=id==='oracle';
            if(!f.poll++)return ok({seq:1,status:'running',snapshot:{scene:village?first:opening},events:[{seq:1,type:'status'}]});
            if(since===1)return ok({status:'running',events:[
                {seq:2,type:'frame',data:village?rainy:{...opening,round:1,pose:'trip',surprise:true}},
                {seq:3,type:'dialogue',data:{speaker:village?'oracle':'head',text:village?'Nasse Federn bringen Glück!':'Einmal Forelle, bitte.'}}
            ]});
            if(f.finish){if(village)f.first=next;return ok({status:'finished',events:[{seq:4,type:'frame',data:village?end:won}]});}
            return ok({status:'running',events:[]});
        };
        Beyond.net.stop=async()=>ok({});
    }`, first, rainy, day, saved.Dawn(), opening, s)
	ready := func() {
		b.wait(20*time.Second, "visible painting and enabled start", `()=>{
            const c=document.querySelector('.by-film');
            if(!c||c.width<200||!document.querySelector('.by-wait').hidden||document.querySelector('.by-ep-start').disabled)return false;
            const pixel=c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data;
            return pixel[0]+pixel[1]+pixel[2]>0;
        }`)
	}
	b.card("Inkognito")
	ready()
	p.MustEval(`data=>{
        const f=episodeTest, NativeAudio=window.Audio;
        f.audio=[];f.voices=[];f.played=[];
        window.Audio=function(url){const audio=url?new NativeAudio(url):new NativeAudio();f.audio.push(audio);
            audio.addEventListener('playing',()=>f.played.push(audio.src.split('/').pop()),{once:true});return audio;};
        Beyond.net.speech=async(id,seq)=>{
            f.voices.push([id,seq]);
            return new Blob([Uint8Array.from(atob(data),s=>s.charCodeAt(0))],{type:'audio/wav'});
        };
    }`, base64.StdEncoding.EncodeToString(wav))
	b.shot("restaurant")
	for _, m := range incognito.Missions[1:] {
		p.MustEval(`id=>{const el=document.querySelector('.by-mission');el.value=id;el.dispatchEvent(new Event('change'));}`, m.ID)
		b.shot(m.ID)
	}
	p.MustEval(`()=>{const el=document.querySelector('.by-mission');el.value='restaurant';el.dispatchEvent(new Event('change'));}`)
	p.MustElement(".by-ep-voice").MustClick()
	p.MustElement(".by-ep-start").MustClick()
	b.wait(10*time.Second, "raccoon dialogue", `()=>episodeTest.body.mission==='restaurant'&&document.querySelector('.by-caption')?.textContent.includes('Forelle')`)
	b.wait(10*time.Second, "loop, speech and ducking", `()=>{
        const bed=episodeTest.audio.find(a=>a.loop&&a.src.endsWith('/restaurant.ogg'));
        const voice=episodeTest.audio.find(a=>a.src.startsWith('blob:'));
        const score=episodeTest.audio.find(a=>a.loop&&a.src.endsWith('/incognito.ogg'));
        return bed&&voice&&score&&!bed.paused&&bed.volume<.05&&!score.paused&&score.volume>0&&score.volume<.05&&
            !voice.paused&&voice.currentTime>0&&episodeTest.played.includes('trip.ogg');
    }`)
	b.same("accepted speech sequence", `()=>JSON.stringify(episodeTest.voices)`, [][]any{{"incognito", 3}})
	b.click(".by-open-coat")
	b.wait(5*time.Second, "coat movement", `()=>episodeTest.played.includes('coat.ogg')`)
	b.wait(5*time.Second, "complete subtitle inside the stage", `()=>{const s=document.querySelector('.by-screen').getBoundingClientRect(),c=document.querySelector('.by-caption').getBoundingClientRect();return c.width>0&&c.left>=s.left&&c.right<=s.right;}`)
	b.wait(5*time.Second, "cutaway", `()=>document.querySelector('.by-open-coat').getAttribute('aria-pressed')==='true' && document.querySelector('.by-mission').disabled`)
	b.shot("inside")
	b.click(".by-ep-voice")
	b.wait(5*time.Second, "stop voice and restore ambience and music", `()=>episodeTest.audio.find(a=>a.loop).volume>.1&&
        episodeTest.audio.find(a=>a.src.endsWith('/incognito.ogg')).volume>.1&&episodeTest.audio.find(a=>a.src.startsWith('blob:')).paused`)
	p.MustEval(`()=>{episodeTest.finish=true;}`)
	b.wait(10*time.Second, "raccoon finale", `()=>document.querySelector('.by-finale').textContent.includes('Mission geschafft')&&!document.querySelector('.by-ep-start').disabled`)
	b.check("five scenes and cutaway")
	p.MustElement(".by-ep-start").MustClick()
	b.wait(5*time.Second, "one-use cast replaced on restart", `()=>episodeTest.cast===2&&episodeTest.body.cast_id==='2'`)
	b.click(".by-header .by-btn-ghost")
	b.wait(10*time.Second, "back to home", `()=>!!document.querySelector('.by-card')`)
	b.wait(5*time.Second, "disposed sound", `()=>episodeTest.audio.every(a=>a.paused)`)
	p.MustEval(`()=>{const a=auditTest;a.state.bootstrap.settings['appearance.theme']='fruity';a.state.bootstrap.settings['appearance.fruity_mode']='light';document.documentElement.dataset.theme='light';a.applyDesktopSettings();}`)
	b.card("Das Orakel von Hintertupfingen")
	ready()
	b.shot("village")
	b.click(".by-ep-start")
	b.wait(10*time.Second, "oracle speaks", `()=>episodeTest.body.revision===0&&document.querySelector('.by-new').disabled&&document.querySelector('.by-caption').textContent.includes('Federn')`)
	b.wait(5*time.Second, "village music and brief shower", `()=>['oracle.ogg','shower.ogg'].every(name=>episodeTest.played.includes(name))`)
	b.shot("rain")
	p.MustEval(`()=>{document.querySelector('.by-film').dispatchEvent(new WheelEvent('wheel',{deltaY:-100}));episodeTest.finish=true;}`)
	b.wait(10*time.Second, "dusk", `()=>document.querySelector('.by-finale').textContent.includes('erfüllt')&&document.querySelector('.by-director').getAttribute('aria-pressed')==='false'&&!document.querySelector('.by-new').disabled`)
	b.click(".by-book")
	b.wait(10*time.Second, "village paper", `()=>document.querySelector('dialog[open] h3')?.textContent.includes('Hilda')`)
	b.shot("chronicle")
	b.click(".by-paper-x")
	b.click(".by-new")
	b.click(".by-paper-x")
	b.same("reset dismissed", `()=>JSON.stringify(episodeTest.resets)`, 0)
	b.click(".by-new")
	b.click(".by-reset-confirm")
	b.wait(10*time.Second, "new village", `()=>episodeTest.resets===1&&document.querySelector('.by-ep-stat').textContent.includes('07:00')`)
	p.MustSetViewport(390, 844, 1, true)
	p.MustEval(`()=>{const a=auditTest;a.refreshSpacesForViewport();a.applyWindowSnap(a.state.windows.get(a.state.activeWindowId).element,'maximize');}`)
	b.wait(10*time.Second, "portrait layout", `()=>{const c=document.querySelector('.by-film'),body=document.querySelector('.by-body');return c.clientWidth<=390&&c.clientWidth>200&&body.scrollWidth<=body.clientWidth+1;}`)
	b.shot("portrait")
	b.check("village, chronicle, confirmation and narrow screen")
}
