// A shared Three.js drawing surface feeds persistent Pixi layers in preview, thumbnails and export.
(function(root){
    'use strict';
    var SM=root.StorymakerCore||(root.StorymakerCore={});
    var SIZE = 768, fittedProps = new WeakMap();
    function fitProp(model) {
        var existing = fittedProps.get(model);
        if (existing) return existing;
        var T = root.StorymakerVendor.THREE, box = new T.Box3().setFromObject(model, true);
        var center = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3());
        var span = Math.max(size.x, size.y, size.z), scale = 1 / span;
        if (!(span > 0) || !Number.isFinite(Math.fround(scale))) throw new Error('Invalid Forma model bounds');
        var camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
        // Show the long side with a little of the front and top also visible.
        camera.position.set(size.x >= size.z ? 0.48 : 1, 0.43, size.x >= size.z ? 1 : 0.48).normalize().multiplyScalar(3);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld(true);
        var view = new T.Box3(), corner = new T.Vector3();
        [box.min.x, box.max.x].forEach(function (x) {
            [box.min.y, box.max.y].forEach(function (y) {
                [box.min.z, box.max.z].forEach(function (z) {
                    view.expandByPoint(corner.set(x, y, z).sub(center).multiplyScalar(scale).applyMatrix4(camera.matrixWorldInverse));
                });
            });
        });
        var middle = view.getCenter(new T.Vector3()), range = view.getSize(new T.Vector3());
        var w = range.x * 1.1, h = range.y * 1.1;
        if (!(w > 0 && h > 0) || !Number.isFinite(w + h)) throw new Error('Invalid Forma model view');
        var pixel = Math.max(w, h) / SIZE;
        var width = Math.min(SIZE, Math.max(1, Math.ceil(w / pixel)));
        var height = Math.min(SIZE, Math.max(1, Math.ceil(h / pixel)));
        camera.left = middle.x - width * pixel / 2;
        camera.right = middle.x + width * pixel / 2;
        camera.top = middle.y + height * pixel / 2;
        camera.bottom = middle.y - height * pixel / 2;
        camera.updateProjectionMatrix();
        var fit = { viewbox: [0, 0, width, height], camera: camera, center: center, scale: scale };
        fittedProps.set(model, fit);
        return fit;
    }
    function Renderer(owner){
        var T=root.StorymakerVendor.THREE;this.owner=owner;this.canvas=owner.env.makeCanvas(768,768);
        this.renderer=new T.WebGLRenderer({canvas:this.canvas,alpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
        this.renderer.setSize(768,768,false);this.renderer.setClearColor(0,0);this.renderer.outputColorSpace=T.SRGBColorSpace;
        this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.1;
        this.scene=new T.Scene();this.camera=new T.OrthographicCamera(-1.1,1.1,2.1,-.1,.1,20);this.camera.position.set(0,0,5);
        this.scene.add(new T.HemisphereLight(0xffffff,0x7b8395,2.6));
        var key=new T.DirectionalLight(0xfff3e8,3);key.position.set(-2,3,4);this.scene.add(key);
        var rim=new T.DirectionalLight(0xdbe6ff,1.6);rim.position.set(2,3,-2);this.scene.add(rim);
        this.instances=new Map();
        this.stills=new Map();
    }
    Renderer.prototype.instance=function(key,descriptor){
        var existing=this.instances.get(key);if(existing&&existing.path===descriptor.model)return existing;
        if(existing)this.drop(key);
        var V=root.StorymakerVendor,T=V.THREE,model=V.cloneSkeleton(this.owner.modelAssets[descriptor.model]);
        var rig=SM.modelRig.create(model,this.owner.files[descriptor.motions]),group=new T.Group();group.add(model);this.scene.add(group);
        var canvas=this.owner.env.makeCanvas(768,768),texture=new V.Texture({source:new V.CanvasSource({resource:canvas,autoGarbageCollect:false})});
        var result={path:descriptor.model,group:group,model:model,rig:rig,canvas:canvas,ctx:canvas.getContext('2d'),texture:texture,sprite:new V.Sprite(texture)};
        this.instances.set(key,result);return result;
    };
    Renderer.prototype.draw=function(key,descriptor,state,presentation,time,entity){
        var instance=this.instance(key,descriptor);
        this.instances.forEach(function(v){v.group.visible=v===instance;});
        instance.group.position.set(0,0,0);instance.group.rotation.set(0,0,0);instance.group.scale.setScalar(2/1.75);
        this.scene.updateMatrixWorld(true);
        var floor=SM.modelRig.apply(instance.rig,state,time,presentation,entity);instance.group.position.y=-floor;
        var turn=function(view){return view==='front'?0:view==='profile'?Math.PI/2:.5;};
        // v3: the turn into and out of profile follows the walk weight; before, the view switches at once
        var yaw=presentation.walkWeight===undefined?turn(presentation.view):turn(presentation.idleView)+(Math.PI/2-turn(presentation.idleView))*presentation.walkWeight;
        instance.group.rotation.y=yaw*(state.facing<0?-1:1);
        this.renderer.render(this.scene,this.camera);
        instance.ctx.clearRect(0,0,768,768);instance.ctx.drawImage(this.canvas,0,0);instance.texture.source.update();
        return instance;
    };
    Renderer.prototype.still = function (path) {
        var still = this.stills.get(path);
        if (still) return still;
        var V = root.StorymakerVendor, model = this.owner.modelAssets[path], fit = fitProp(model);
        var w = fit.viewbox[2], h = fit.viewbox[3], canvas = this.owner.env.makeCanvas(w, h);
        var group = new V.THREE.Group();
        group.scale.setScalar(fit.scale);
        group.position.copy(fit.center).multiplyScalar(-fit.scale);
        group.add(model);
        this.scene.add(group);
        this.instances.forEach(function (instance) { instance.group.visible = false; });
        try {
            this.renderer.setSize(w, h, false);
            this.renderer.render(this.scene, fit.camera);
            canvas.getContext('2d').drawImage(this.canvas, 0, 0);
        } finally {
            group.remove(model);
            this.scene.remove(group);
            this.renderer.setSize(SIZE, SIZE, false);
        }
        var texture = new V.Texture({ source: new V.CanvasSource({ resource: canvas, autoGarbageCollect: false }) });
        still = { canvas: canvas, texture: texture, viewbox: fit.viewbox };
        this.stills.set(path, still);
        return still;
    };
    Renderer.prototype.drop=function(key){
        var v=this.instances.get(key);if(!v)return;
        v.model.traverse(function(o){if(o.skeleton)o.skeleton.dispose();});this.scene.remove(v.group);
        v.sprite.destroy();v.texture.destroy(true);v.canvas.width=v.canvas.height=1;this.instances.delete(key);
    };
    Renderer.prototype.prune=function(active){var self=this;this.instances.forEach(function(v,key){if(!active.has(key.split(':')[0]))self.drop(key);});};
    Renderer.prototype.dropModel=function(path){
        var self=this;this.instances.forEach(function(v,key){if(v.path===path)self.drop(key);});
        var still=this.stills.get(path);
        if(still){still.texture.destroy(true);still.canvas.width=still.canvas.height=1;this.stills.delete(path);}
    };
    Renderer.prototype.dispose=function(){var self=this;Array.from(this.instances.keys()).forEach(function(k){self.drop(k);});this.stills.forEach(function(v,p){self.dropModel(p);});this.renderer.dispose();this.renderer.forceContextLoss();this.canvas.width=this.canvas.height=1;};
    SM.modelRender={Renderer:Renderer,fitProp:fitProp};
})(typeof globalThis!=='undefined'?globalThis:self);
