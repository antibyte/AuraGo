/* Leafy spider mites. One articulated pose, drawn at two levels of detail. */
(function () {
    'use strict';
    const tau=Math.PI*2;
    const shells=[
        ['#fff0a7','#fa943d','#ca3926','#6a1922'],
        ['#ffec92','#ffbf44','#dc5920','#812421'],
        ['#ffd296','#f5734d','#b92635','#561c2a']
    ];
    // Hip, knee and toe locations, in body units, mirrored about the spine.
    const legs=[[.16,-.28,.48,-.64,.72,-.99],[.23,-.16,.65,-.36,1,-.42],
        [.26,-.04,.69,.1,1,.28],[.22,.07,.55,.44,.77,.89]];

    function oval(c,x,y,rx,ry,fill,angle=0) {
        c.fillStyle=fill;c.beginPath();c.ellipse(x,y,rx,ry,angle,0,tau);c.fill();
    }
    function line(c,x,y,u,v,width,color) {
        c.lineWidth=width;c.strokeStyle=color;
        c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
    }
    function lacquer(c,x,y,r,palette) {
        const g=c.createRadialGradient(x-r*.32,y-r*.38,.01,x,y,r);
        g.addColorStop(0,palette[0]);g.addColorStop(.28,palette[1]);
        g.addColorStop(.72,palette[2]);g.addColorStop(1,palette[3]);
        return g;
    }
    function paint(c,bug,close) {
        const {x,y,r,heading,stride,phase,colour}=bug;
        const palette=shells[colour],sway=Math.sin(stride*2);
        c.save();c.translate(x,y);c.rotate(heading);c.scale(r,r);
        c.lineCap='round';
        if(close){
            const shade=c.createRadialGradient(.06,.12,0,.06,.12,.87);
            shade.addColorStop(0,'#1c100dc9');shade.addColorStop(1,'#1f170400');
            oval(c,.06,.12,.9,.95,shade);
        }
        // Opposite pairs alternate, lifting and folding the knees on the return stroke.
        for(const side of [-1,1]){
            for(let i=0;i<legs.length;i++){
                const [hx,hy,kx,ky,tx,ty]=legs[i];
                const gait=stride+i*Math.PI+(side===1?Math.PI:0)+i*.24;
                const lift=Math.max(0,Math.sin(gait)),sweep=Math.cos(gait);
                const ax=side*hx,bx=side*(kx+.08*lift),by=ky+.1*sweep;
                const fx=side*(tx-.13*lift+.04*Math.sin(phase+i)),fy=ty+.19*sweep;
                const mx=bx*.43+fx*.57,my=by*.43+fy*.57-.055*side;
                if(!close){
                    line(c,ax,hy,bx,by,.19,'#421e19');
                    line(c,bx,by,fx,fy,.14,'#48251d');
                    continue;
                }
                line(c,bx+.04,by+.07,fx+.04,fy+.07,.075,'#18120444');
                line(c,ax,hy,bx,by,.115,'#402127');
                line(c,ax,hy-.018,bx,by-.018,.061,'#dd8243');
                line(c,bx,by,mx,my,.083,'#59292a');
                line(c,bx,by-.012,mx,my-.012,.04,'#ffb454');
                line(c,mx,my,fx,fy,.048,'#432127');
                line(c,fx,fy,fx+side*.037,fy-.05,.024,'#351524');
                oval(c,bx,by,.064,.06,'#812f20');
                oval(c,bx-.012,by-.019,.034,.023,'#ffdf95');
                oval(c,mx,my,.034,.035,'#e69647');
                for(let j=0;j<3;j++){
                    const u=j*.23+.22,px=bx+(mx-bx)*u,py=by+(my-by)*u;
                    line(c,px,py,px+side*.065,py-.079,.011,'#3b1a1acc');
                }
            }
        }
        c.translate(.018*sway,.015*Math.cos(stride*2));
        if(!close){
            oval(c,0,.19,.52,.62,palette[3]);
            oval(c,0,.16,.42,.51,palette[1]);
            oval(c,0,-.34,.32,.3,'#562324');
            oval(c,-.12,.02,.15,.16,'#ffe196');
            c.restore();return;
        }

        // Soft abdomen, paired markings, a broken dorsal stripe and fine sensory hairs.
        c.save();c.rotate(.06*Math.sin(stride));c.scale(1,1+.035*Math.sin(phase*3));
        oval(c,0,.21,.465,.585,palette[3]);
        oval(c,0,.2,.447,.565,lacquer(c,0,.2,.55,palette));
        for(const side of [-1,1]){
            oval(c,side*.25,.19,.114,.234,'#581426bc',side*.17);
            for(let i=0;i<4;i++){
                const a=i*.54-.68;
                oval(c,side*(.21+.047*Math.cos(a)),.18+i*.105-.12,.039,.034,'#ffcd76',a);
                oval(c,side*.088,.14+i*.122,.095-i*.012,.029,'#ffde87b5',-side*.34);
            }
            for(let i=0;i<11;i++){
                const a=-.8+i*.23,u=Math.cos(a)*side,v=Math.sin(a);
                const px=.434*u,py=.21+.55*v;
                line(c,px,py,px+u*.077,py+.09*v+.03,.01,'#fce5aabb');
                oval(c,px*.9,py,.014,.014,'#ffbc74');
            }
        }
        oval(c,-.126,-.045,.123,.062,'#fff8c389',-.38);
        c.restore();

        // Palps probe independently of the feet, even in the quiet part of a stride.
        c.rotate(.104*Math.sin(phase*1.7));
        for(const s of [-1,1]){
            const u=s*(.13+.078*Math.sin(phase*5+s)),v=-.78+.04*Math.cos(phase*7+s);
            line(c,s*.14,-.46,u,v,.085,'#552029');
            line(c,s*.14,-.46,u,v,.04,'#ed984a');
            oval(c,u,v,.044,.064,'#622327',s*.29);
            line(c,u,v-.04,u-s*.038,v-.115,.018,'#54212b');
        }
        oval(c,0,-.285,.375,.345,'#4c1a21');
        oval(c,0,-.3,.355,.318,lacquer(c,0,-.3,.36,palette));
        const blink=1-.93*Math.pow(Math.max(0,Math.cos(phase*1.28)),100);
        for(const s of [-1,1]){
            oval(c,s*.265,-.32,.051,.056,'#271528');
            oval(c,s*.258,-.333,.019,.018,'#ffeab7');
            c.save();c.translate(s*.131,-.455);c.scale(1,blink);
            oval(c,0,0,.122,.138,'#ffcf80');
            oval(c,0,-.009,.111,.126,'#211926');
            oval(c,.01,.037,.081,.055,'#503342');
            oval(c,.016*Math.sin(phase*2),-.023,.084,.093,'#11101d');
            oval(c,-.032,-.064,.038,.042,'#fffef2');
            oval(c,.044,-.007,.014,.017,'#adeeff');
            c.restore();
        }
        c.restore();
    }
    window.AuraLeafyMites={paint};
})();
