/* A light 2D layer over the static plant. Biology comes only from the server. */
(function () {
    'use strict';
    const {random}=window.AuraLeafyGeometry;
    const {paint}=window.AuraLeafyMites;
    const tau=Math.PI*2,zoom=12;
    const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
    const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

    // Blade coordinates have the petiole at (0,0) and the tip at (0,1).
    function project(leaf,u,v){
        const [a,b,c,d,x,y]=leaf.surface;
        return {x:x+u*a+v*c,y:y+u*b+v*d};
    }
    function onBlade(leaf,point){
        const [a,b,c,d,x,y]=leaf.surface,det=a*d-b*c;
        const u=((point.x-x)*d-(point.y-y)*c)/det;
        const v=((point.y-y)*a-(point.x-x)*b)/det;
        return u*u/.092+(v-.45)**2/.26<1;
    }
    function sitesFor(model,seed){
        const sites=[];
        // Prefer exposed, mature blades. The first brood stays put as the
        // server doubles the population, filling nearby leaves first.
        for(const leaf of [...model.leaves].sort((a,b)=>b.z-a.z)){
            const center=project(leaf,0,.44);
            if(center.x<6||center.y<6||center.x>model.width-6||center.y>model.height-6)continue;
            if(sites.some(s=>distance(s,center)<.38*Math.min(s.leaf.size,leaf.size)))continue;
            const key=leaf.branch*97+leaf.node;
            sites.push({...center,leaf,key,rank:random(seed,key)*.63+leaf.maturity*.37});
        }
        if(!sites.length)return sites;
        const origin=sites.reduce((best,s)=>s.rank>best.rank?s:best);
        for(const site of sites)site.order=distance(origin,site)*(1.3-.6*site.rank);
        return sites.sort((a,b)=>a.order-b.order).slice(0,32);
    }

    function populate(sites,pests){
        const bugs=[],marks=[];
        if(!sites.length||!pests)return {bugs,marks};
        const {count,spots,seed}=pests;
        for(let i=0;i<Math.min(count,sites.length*3);i++){
            const {leaf,key}=sites[Math.floor(i/3)],slot=i%3;
            const id=key*17+slot,rand=n=>random(seed,id*61+n);
            bugs.push({leaf,slot,offset:rand(1)*tau,speed:.58+rand(2)*.49,
                colour:Math.floor(rand(3)*3),r:clamp(leaf.size*.075,2.4,5.3)*(.83+rand(4)*.23)});
        }
        for(const site of sites){
            for(let j=0;j<spots;j++){
                const rand=n=>random(seed,site.key*149+j*13+n);
                const p=project(site.leaf,(rand(0)-.5)*.32,.24+rand(1)*.39);
                marks.push({...p,r:site.leaf.size*(.019+.019*rand(2)),angle:rand(3)*tau,shade:rand(4)});
            }
        }
        return {bugs,marks};
    }

    // Follow looping trails on the broad part of each blade. Use the tangent
    // for the heading and ease through occasional pauses to probe the surface.
    function crawl(bug,time){
        const {leaf,slot,offset,speed}=bug;
        const phase=time*speed+offset,t=phase+.43*Math.sin(phase*2);
        const a=t+slot*tau/3,dx=.085*Math.cos(a),dy=.087*Math.sin(a);
        const u=[0,-.086,.086][slot]+dx,v=[.545,.32,.32][slot]+dy;
        const p=project(leaf,u,v),q=project(leaf,u-dy,v+dx);
        bug.x=p.x;bug.y=p.y;bug.phase=phase*1.35;
        bug.stride=t*12;bug.heading=Math.atan2(q.y-p.y,q.x-p.x)+Math.PI/2;
    }
    function lesion(ctx,mark,close){
        const {x,y,r,angle,shade}=mark;
        ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(r,r*.8);
        const edge=ctx.createRadialGradient(0,0,.25,0,0,1.58);
        edge.addColorStop(0,'#6e371cee');edge.addColorStop(.4,'#a56522e8');
        edge.addColorStop(.68,'#edc346bb');edge.addColorStop(1,'#eed92b00');
        ctx.fillStyle=edge;ctx.fillRect(-1.6,-1.6,3.2,3.2);
        ctx.fillStyle=shade>.5?'#5c3221bb':'#975226bb';ctx.beginPath();
        for(let i=0;i<14;i++){
            const a=tau*i/14,s=.64+.17*Math.sin(i*17+angle);
            ctx.lineTo(s*Math.cos(a),s*Math.sin(a));
        }
        ctx.fill();
        if(close){
            ctx.fillStyle='#ffdc7891';
            for(let i=0;i<7;i++){
                ctx.beginPath();ctx.arc(.74*Math.cos(i*13),.71*Math.sin(i*7),.045,.0,tau);ctx.fill();
            }
        }
        ctx.restore();
    }

    function create(root,controls){
        const layer=document.createElement('div');
        layer.className='vd-leafy-pests';layer.setAttribute('aria-hidden','true');
        layer.innerHTML='<canvas class="vd-leafy-colony" hidden></canvas><div class="vd-leafy-target" hidden></div>'+
            '<div class="vd-leafy-glass" hidden><canvas></canvas><i>12×</i></div>';
        root.appendChild(layer);
        const field=layer.querySelector('.vd-leafy-colony'),glass=layer.querySelector('.vd-leafy-glass');
        const target=layer.querySelector('.vd-leafy-target'),lens=glass.querySelector('canvas');
        const ctx=field.getContext('2d'),macro=lens.getContext('2d');
        const backdrop=document.createElement('canvas'),base=backdrop.getContext('2d');
        let renderer=null,model=null,sites=[],bugs=[],marks=[],blades=[],seed=null;
        let mode=false,animate=false,aim=null,tracked=null,cache=null,spray=null;
        let diameter=0,ratio=1,clock=0,previous=0,timer=0,frame=0,toolbar=null;

        function update(next,pests,moving,inspect){
            stop();
            renderer=next;
            if(!moving)clearSpray();
            if(!pests&&!inspect){
                model=null;sites=[];blades=[];bugs=[];marks=[];
                field.hidden=true;field.width=field.height=1;
                closeGlass();return;
            }
            const changed=model!==renderer.layout||seed!==pests?.seed;
            if(changed){
                model=renderer.layout;seed=pests?.seed;
                sites=sitesFor(model,seed||0);
                blades=[...model.leaves].sort((a,b)=>a.z-b.z);
                cache=null;
            }
            const last=bugs.indexOf(tracked);
            ({bugs,marks}=populate(sites,pests));
            animate=moving;
            field.hidden=!bugs.length&&!marks.length;
            if(field.hidden){
                field.width=field.height=1;
            }else{
                const dpr=Math.min(devicePixelRatio||1,1.5,Math.sqrt(4000000/(model.width*model.height)));
                field.width=Math.ceil(model.width*dpr);field.height=Math.ceil(model.height*dpr);
                ctx.setTransform(dpr,0,0,dpr,0,0);
            }
            if(inspect){
                const bar=controls.getBoundingClientRect();
                toolbar={left:bar.left,bottom:bar.bottom-root.getBoundingClientRect().top};
                const size=Math.round(Math.min(272,model.width*.59,model.height*.5));
                const dpr=Math.min(2,devicePixelRatio||1);
                if(size!==diameter||dpr!==ratio){
                    diameter=size;ratio=dpr;
                    glass.style.setProperty('--diameter',diameter+'px');
                    lens.width=lens.height=Math.ceil(diameter*ratio);
                    backdrop.width=backdrop.height=2*lens.width;
                    cache=null;
                }
                if(!mode||changed){
                    tracked=bugs[0];aim=sites[0]||null;
                }else if(last>=0)tracked=bugs[last]||null;
            }else closeGlass();
            mode=inspect;
            previous=performance.now();tick(previous);
        }
        function closeGlass(){
            mode=false;glass.hidden=target.hidden=true;aim=tracked=cache=null;
            diameter=0;lens.width=lens.height=backdrop.width=backdrop.height=1;
        }
        function nearby(item,p){return Math.abs(item.x-p.x)<diameter/zoom && Math.abs(item.y-p.y)<diameter/zoom;}
        function paintField(){
            if(field.hidden)return;
            // Small dirty rectangles keep a mature plant cheap at desktop scale.
            for(const s of sites){
                const d=s.leaf.size*.55+10;
                ctx.clearRect(s.x-d,s.y-d,2*d,2*d);
            }
            for(const mark of marks)lesion(ctx,mark,false);
            for(const bug of bugs)paint(ctx,bug,false);
        }

        function texture(p){
            // Cache a larger optical field, so following a moving mite usually
            // costs just one cropped blit. Reuse the full-resolution blade art.
            const size=backdrop.width,scale=zoom*ratio;
            base.setTransform(1,0,0,1,0,0);base.fillStyle='#193c32';base.fillRect(0,0,size,size);
            base.setTransform(scale,0,0,scale,size/2-p.x*scale,size/2-p.y*scale);
            for(const leaf of blades){
                if(Math.abs(leaf.x-p.x)>leaf.size*1.35+diameter/zoom||Math.abs(model.height-leaf.y-p.y)>leaf.size*1.35+diameter/zoom)continue;
                base.save();base.transform(...leaf.surface);base.scale(1,-1);
                renderer.paintBlade(base,leaf);base.restore();
            }
            cache={x:p.x,y:p.y};
        }
        function inspectAt(p){
            if(!p||(!tracked&&!blades.some(leaf=>onBlade(leaf,p)))){
                target.hidden=glass.hidden=true;return;
            }
            target.hidden=glass.hidden=false;
            target.style.transform='translate('+p.x+'px,'+p.y+'px)';
            // Hold the rim still while tracking a mite. Keep the optical
            // field clear of the tool strip, including in the touch layout.
            const anchor=aim||p;
            const x=clamp(anchor.x>model.width/2?anchor.x-diameter-28:anchor.x+28,13,model.width-diameter-13);
            const bottom=model.height-diameter-68;
            const top=Math.max(13,Math.min(bottom,x+diameter+14>toolbar.left?toolbar.bottom+16:13));
            let y=anchor.y-diameter*.65;
            if(model.width<700)y=anchor.y-diameter-50>=top?anchor.y-diameter-50:anchor.y+50;
            y=clamp(y,top,bottom);
            glass.style.transform='translate('+x+'px,'+y+'px)';
            if(!cache||distance(cache,p)>diameter/zoom*.44)texture(p);
            const size=lens.width,scale=ratio*zoom;
            macro.setTransform(1,0,0,1,0,0);
            macro.drawImage(backdrop,size/2+(p.x-cache.x)*scale,size/2+(p.y-cache.y)*scale,size,size,0,0,size,size);
            macro.setTransform(scale,0,0,scale,size/2-p.x*scale,size/2-p.y*scale);
            for(const mark of marks)if(nearby(mark,p))lesion(macro,mark,true);
            for(const bug of bugs)if(nearby(bug,p))paint(macro,bug,true);
        }

        function tick(now){
            if(animate)clock+=Math.min(.2,(now-previous)/1000);
            previous=now;
            for(const bug of bugs)crawl(bug,clock);
            paintField();
            if(mode)inspectAt(tracked||aim);
            if(animate&&bugs.length){
                timer=setTimeout(()=>{frame=requestAnimationFrame(tick);},mode?20:66);
            }
        }
        function point(x,y){
            if(!mode)return;
            aim={x,y};tracked=null;
            let nearest=7;
            for(const bug of bugs){
                const d=distance(bug,aim);
                if(d<nearest){tracked=bug;nearest=d;}
            }
            inspectAt(tracked||aim);
        }
        function nudge(dx,dy){
            const p=tracked||aim||sites[0];
            if(p)point(p.x+dx,p.y+dy);
        }
        function stop(){
            clearTimeout(timer);cancelAnimationFrame(frame);frame=timer=0;
        }
        function clearSpray(){
            spray?.remove();spray=null;
        }
        function sprayCan(){
            clearSpray();
            const p=tracked||sites[0];
            if(!p)return;
            const can=document.createElement('div');spray=can;
            can.className='vd-leafy-mist';
            can.style.left=clamp(p.x,70,model.width-88)+'px';
            can.style.top=clamp(p.y,55,model.height-95)+'px';
            can.innerHTML='<svg viewBox="0 0 42 78"><path fill="#efe9d2" d="M12 16V4h16v12"/><path fill="#182c2d" d="M10 6h7v5h-7z"/><path stroke="#e1fff4" stroke-width="2" fill="#287569" d="M4 23 12 14h17l9 9v49q-17 6-34 0Z"/><path stroke="#c4ebe2" stroke-width="3" d="M5 24h32M5 69h32"/><path stroke="#9de0c9" stroke-width="4" d="M10 27v39"/><path fill="#e1ee99" d="M18 53Q12 38 31 33Q31 50 18 53M18 53l8-12-10 15Z"/></svg>';
            for(let i=0;i<32;i++){
                const droplet=document.createElement('i');
                droplet.style.setProperty('--dx',(-60-random(i,3)*93)+'px');
                droplet.style.setProperty('--dy',((random(i,17)-.5)*97)+'px');
                droplet.style.animationDelay=(95+i*12)+'ms';can.appendChild(droplet);
            }
            can.addEventListener('animationend',e=>{if(e.target===can&&spray===can)clearSpray();});
            layer.appendChild(can);
        }
        function suspend(){
            stop();clearSpray();layer.style.transform='';
            closeGlass();
        }
        return {update,point,nudge,sprayCan,suspend,stop,
            move:offset=>{layer.style.transform=offset;},
            dispose(){suspend();layer.remove();field.width=field.height=backdrop.width=backdrop.height=lens.width=lens.height=1;},
            metrics:()=>({mites:bugs.length,spots:marks.length,crawling:!!(timer||frame),focus:tracked?{x:tracked.x,y:tracked.y}:null})};
    }

    window.AuraLeafyPests={create};
})();
