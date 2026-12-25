import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPlayer, plain } from '../storymaker-test-support.mjs';
import { t } from '../storymaker-test-context.mjs';

const SM = loadPlayer().StorymakerCore;
const dir = join(import.meta.dirname, '../../ui/img/storymaker');
const json = file => JSON.parse(readFileSync(join(dir,file)));
const catalog = json('catalog.json');

t.check('100 layered props have visible time-dependent tracks, bounded atlas cells and repeatable reverse seeks', () => {
    const props = catalog.entries.filter(e => e.animated);
    assert.equal(props.length,100);
    const atlas = new Set();
    for (const entry of props) {
        const part = json(entry.file), file = catalog.files.find(f=>f.path===part.image.file);
        assert.equal(entry.kind,'prop');
        assert.deepEqual(entry.resources,[file.path]);
        atlas.add(file.sha256);
        assert.equal(entry.usage_example.item,entry.id);
        for (const layer of part.motion) {
            const [x,y,w,h] = layer.rect;
            assert.ok(x>=0 && y>=0 && w>0 && h>0 && x+w<=file.width && y+h<=file.height);
        }
        const sample = time => plain(part.motion.map(layer=>SM.raster.sampleLayer(layer,time)));
        const start = sample(0);
        assert.notDeepEqual(sample(.37),start,entry.id);
        sample(20.3);
        assert.deepEqual(sample(0),start,entry.id);
    }
    assert.equal(atlas.size,100);
});

t.check('all 100 new sounds compile from their catalog examples, loops stop at the scene boundary or earlier', () => {
    const sounds = catalog.entries.filter(e=>e.kind==='sfx' && e.takes.length===1);
    assert.equal(sounds.length,100);
    assert.equal(sounds.filter(e=>e.loop).length,20);
    const scenes = sounds.map((entry,i)=>({
        id:'s'+i, silent:true, environment:'env.board', duration:3, transition:'cut',
        beats:[entry.usage_example]
    }));
    const story = {schema:'storymaker/1',cast:[],style:{captions:false},scenes};
    const {report} = SM.compile(story,{},catalog);
    assert.equal(report.audio_events.length,100);
    report.audio_events.forEach((event,i)=>{
        assert.equal(event.ref,sounds[i].id);
        assert.equal(event.take,0);
        if (sounds[i].loop) assert.equal(event.end_ms,event.start_ms+3000);
        else assert.equal(event.end_ms,undefined);
    });
    const scene = {...scenes[0], duration:18, beats:[
        {do:'sfx',sound:'sfx.campsite',duration:12,delay:1},
        {do:'show',id:'light',item:'prop.campfire',at:'center',entry:'fade',with:'prev'}
    ]};
    const compiled = SM.compile({...story,scenes:[scene]}, {}, catalog);
    assert.equal(compiled.report.audio_events[0].start_ms,1000);
    assert.equal(compiled.report.audio_events[0].end_ms,13000);
    assert.equal(compiled.report.issues.filter(i=>i.severity==='error').length,0);
});
