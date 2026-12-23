var AuraThreeDeeStage=(()=>{var xr=Object.defineProperty;var _a=Object.getOwnPropertyDescriptor;var La=Object.getOwnPropertyNames;var Ba=Object.prototype.hasOwnProperty;var Ia=(t,s)=>{for(var r in s)xr(t,r,{get:s[r],enumerable:!0})},Ga=(t,s,r,c)=>{if(s&&typeof s=="object"||typeof s=="function")for(let e of La(s))!Ba.call(t,e)&&e!==r&&xr(t,e,{get:()=>s[e],enumerable:!(c=_a(s,e))||c.enumerable});return t};var Na=t=>Ga(xr({},"__esModule",{value:!0}),t);var Ds={};Ia(Ds,{ARM_CHANNELS:()=>Vr,BODY_CHANNELS:()=>Ho,BONE_LIMITS:()=>Mo,CHANNELS:()=>Gt,DAMAGE_MARKS:()=>Xe,FACES:()=>Ii,FIRE:()=>Do,GESTURES:()=>So,GESTURE_TABLE:()=>ea,LADDER:()=>ft,LEG_CHANNELS:()=>Or,LIMITS:()=>_e,POSES:()=>or,RIG_BONES:()=>Gr,STAGE:()=>Ae,TIMING:()=>Le,WATER_HEIGHT_GLSL:()=>io,applyWaterDisplacement:()=>Ei,createAnimator:()=>Qr,createBolts:()=>As,createCameraRig:()=>Fi,createCrystals:()=>Pr,createDamage:()=>Yr,createDirector:()=>as,createFire:()=>Fs,createGhostPool:()=>jr,createGovernor:()=>_r,createGpuTimer:()=>Lr,createJets:()=>Hs,createNoiseTexture:()=>Qo,createPost:()=>Br,createReflection:()=>Dr,createRig:()=>Nr,createRobotParts:()=>os,createSceneEvents:()=>ss,createShield:()=>ws,createSky:()=>br,createSparks:()=>ks,createStage:()=>zi,createTracers:()=>Ps,createVisor:()=>Wr,createWater:()=>Cr,createWaterField:()=>kr,patchDissolve:()=>$n,seededRandom:()=>qo});var Is=window.THREE.ACESFilmicToneMapping,Gs=window.THREE.AddEquation,Ns=window.THREE.AddOperation,Vs=window.THREE.AdditiveAnimationBlendMode,Go=window.THREE.AdditiveBlending,Os=window.THREE.AgXToneMapping,Ws=window.THREE.AlphaFormat,Us=window.THREE.AlwaysCompare,qs=window.THREE.AlwaysDepth,Qs=window.THREE.AlwaysStencilFunc,Ys=window.THREE.AmbientLight,js=window.THREE.AnimationAction,Ks=window.THREE.AnimationClip,Xs=window.THREE.AnimationLoader,$s=window.THREE.AnimationMixer,Zs=window.THREE.AnimationObjectGroup,Js=window.THREE.AnimationUtils,e0=window.THREE.ArcCurve,t0=window.THREE.ArrayCamera,o0=window.THREE.ArrowHelper,r0=window.THREE.AttachedBindMode,n0=window.THREE.Audio,a0=window.THREE.AudioAnalyser,i0=window.THREE.AudioContext,s0=window.THREE.AudioListener,l0=window.THREE.AudioLoader,c0=window.THREE.AxesHelper,d0=window.THREE.BackSide,p0=window.THREE.BasicDepthPacking,u0=window.THREE.BasicShadowMap,h0=window.THREE.BatchedMesh,f0=window.THREE.BezierInterpolant,m0=window.THREE.Bone,w0=window.THREE.BooleanKeyframeTrack,v0=window.THREE.Box2,vo=window.THREE.Box3,x0=window.THREE.Box3Helper,E0=window.THREE.BoxGeometry,g0=window.THREE.BoxHelper,Ue=window.THREE.BufferAttribute,tt=window.THREE.BufferGeometry,y0=window.THREE.BufferGeometryLoader,T0=window.THREE.ByteType,R0=window.THREE.Cache,mn=window.THREE.Camera,b0=window.THREE.CameraHelper,H0=window.THREE.CanvasTexture,M0=window.THREE.CapsuleGeometry,S0=window.THREE.CatmullRomCurve3,A0=window.THREE.CineonToneMapping,P0=window.THREE.CircleGeometry,Er=window.THREE.ClampToEdgeWrapping,k0=window.THREE.Clock,Pe=window.THREE.Color,z0=window.THREE.ColorKeyframeTrack,C0=window.THREE.ColorManagement,F0=window.THREE.Compatibility,D0=window.THREE.CompressedArrayTexture,_0=window.THREE.CompressedCubeTexture,L0=window.THREE.CompressedTexture,B0=window.THREE.CompressedTextureLoader,I0=window.THREE.ConeGeometry,G0=window.THREE.ConstantAlphaFactor,N0=window.THREE.ConstantColorFactor,V0=window.THREE.Controls,O0=window.THREE.CubeCamera,W0=window.THREE.CubeDepthTexture,U0=window.THREE.CubeReflectionMapping,q0=window.THREE.CubeRefractionMapping,Q0=window.THREE.CubeTexture,Y0=window.THREE.CubeTextureLoader,j0=window.THREE.CubicBezierCurve,K0=window.THREE.CubicBezierCurve3,X0=window.THREE.CubicInterpolant,$0=window.THREE.CullFaceBack,Z0=window.THREE.CullFaceFront,J0=window.THREE.CullFaceFrontBack,el=window.THREE.CullFaceNone,tl=window.THREE.Curve,ol=window.THREE.CurvePath,Mt=window.THREE.CustomBlending,rl=window.THREE.CustomToneMapping,nl=window.THREE.CylinderGeometry,al=window.THREE.Cylindrical,il=window.THREE.Data3DTexture,sl=window.THREE.DataArrayTexture,dt=window.THREE.DataTexture,ll=window.THREE.DataTextureLoader,Yt=window.THREE.DataUtils,cl=window.THREE.DecrementStencilOp,dl=window.THREE.DecrementWrapStencilOp,pl=window.THREE.DefaultLoadingManager,ul=window.THREE.DepthFormat,hl=window.THREE.DepthStencilFormat,wn=window.THREE.DepthTexture,fl=window.THREE.DetachedBindMode,ml=window.THREE.DirectionalLight,wl=window.THREE.DirectionalLightHelper,vl=window.THREE.DiscreteInterpolant,xl=window.THREE.DodecahedronGeometry,Dt=window.THREE.DoubleSide,El=window.THREE.DstAlphaFactor,gl=window.THREE.DstColorFactor,yl=window.THREE.DynamicCopyUsage,oo=window.THREE.DynamicDrawUsage,Tl=window.THREE.DynamicReadUsage,Rl=window.THREE.EdgesGeometry,bl=window.THREE.EllipseCurve,Hl=window.THREE.EqualCompare,Ml=window.THREE.EqualDepth,Sl=window.THREE.EqualStencilFunc,Al=window.THREE.EquirectangularReflectionMapping,Pl=window.THREE.EquirectangularRefractionMapping,kl=window.THREE.Euler,zl=window.THREE.EventDispatcher,Cl=window.THREE.ExternalTexture,Fl=window.THREE.ExtrudeGeometry,Dl=window.THREE.FileLoader,_l=window.THREE.Float16BufferAttribute,at=window.THREE.Float32BufferAttribute,Ll=window.THREE.FloatType,Bl=window.THREE.Fog,vn=window.THREE.FogExp2,Il=window.THREE.FramebufferTexture,Gl=window.THREE.FrontSide,Nl=window.THREE.Frustum,Vl=window.THREE.FrustumArray,Ol=window.THREE.GLBufferAttribute,Wl=window.THREE.GLSL1,xn=window.THREE.GLSL3,Ul=window.THREE.GreaterCompare,ql=window.THREE.GreaterDepth,Ql=window.THREE.GreaterEqualCompare,Yl=window.THREE.GreaterEqualDepth,jl=window.THREE.GreaterEqualStencilFunc,Kl=window.THREE.GreaterStencilFunc,Xl=window.THREE.GridHelper,_t=window.THREE.Group,$l=window.THREE.HTMLTexture,pt=window.THREE.HalfFloatType,Zl=window.THREE.HemisphereLight,Jl=window.THREE.HemisphereLightHelper,ec=window.THREE.IcosahedronGeometry,tc=window.THREE.ImageBitmapLoader,oc=window.THREE.ImageLoader,rc=window.THREE.ImageUtils,nc=window.THREE.IncrementStencilOp,ac=window.THREE.IncrementWrapStencilOp,No=window.THREE.InstancedBufferAttribute,ro=window.THREE.InstancedBufferGeometry,En=window.THREE.InstancedInterleavedBuffer,ic=window.THREE.InstancedMesh,sc=window.THREE.Int16BufferAttribute,lc=window.THREE.Int32BufferAttribute,cc=window.THREE.Int8BufferAttribute,dc=window.THREE.IntType,pc=window.THREE.InterleavedBuffer,gn=window.THREE.InterleavedBufferAttribute,uc=window.THREE.Interpolant,hc=window.THREE.InterpolateBezier,fc=window.THREE.InterpolateDiscrete,mc=window.THREE.InterpolateLinear,wc=window.THREE.InterpolateSmooth,vc=window.THREE.InterpolationSamplingMode,xc=window.THREE.InterpolationSamplingType,Ec=window.THREE.InvertStencilOp,gc=window.THREE.KeepStencilOp,yc=window.THREE.KeyframeTrack,Tc=window.THREE.LOD,Rc=window.THREE.LatheGeometry,bc=window.THREE.Layers,Hc=window.THREE.LessCompare,Mc=window.THREE.LessDepth,Sc=window.THREE.LessEqualCompare,Ac=window.THREE.LessEqualDepth,Pc=window.THREE.LessEqualStencilFunc,kc=window.THREE.LessStencilFunc,zc=window.THREE.Light,Cc=window.THREE.LightProbe,Fc=window.THREE.LightShadow,Dc=window.THREE.Line,_c=window.THREE.Line3,Lc=window.THREE.LineBasicMaterial,Bc=window.THREE.LineCurve,Ic=window.THREE.LineCurve3,Gc=window.THREE.LineDashedMaterial,Nc=window.THREE.LineLoop,Vc=window.THREE.LineSegments,ot=window.THREE.LinearFilter,Oc=window.THREE.LinearInterpolant,Wc=window.THREE.LinearMipMapLinearFilter,Uc=window.THREE.LinearMipMapNearestFilter,Lt=window.THREE.LinearMipmapLinearFilter,qc=window.THREE.LinearMipmapNearestFilter,Qc=window.THREE.LinearSRGBColorSpace,Yc=window.THREE.LinearToneMapping,jc=window.THREE.LinearTransfer,Kc=window.THREE.Loader,Xc=window.THREE.LoaderUtils,$c=window.THREE.LoadingManager,Zc=window.THREE.LoopOnce,Jc=window.THREE.LoopPingPong,ed=window.THREE.LoopRepeat,td=window.THREE.MOUSE,od=window.THREE.Material,rd=window.THREE.MaterialBlending,nd=window.THREE.MaterialLoader,Ne=window.THREE.MathUtils,ad=window.THREE.Matrix2,yn=window.THREE.Matrix3,qe=window.THREE.Matrix4,id=window.THREE.MaxEquation,Fe=window.THREE.Mesh,sd=window.THREE.MeshBasicMaterial,Tn=window.THREE.MeshDepthMaterial,ld=window.THREE.MeshDistanceMaterial,cd=window.THREE.MeshLambertMaterial,dd=window.THREE.MeshMatcapMaterial,pd=window.THREE.MeshNormalMaterial,ud=window.THREE.MeshPhongMaterial,Vo=window.THREE.MeshPhysicalMaterial,Oo=window.THREE.MeshStandardMaterial,hd=window.THREE.MeshToonMaterial,fd=window.THREE.MinEquation,md=window.THREE.MirroredRepeatWrapping,wd=window.THREE.MixOperation,vd=window.THREE.MultiplyBlending,xd=window.THREE.MultiplyOperation,xo=window.THREE.NearestFilter,Ed=window.THREE.NearestMipMapLinearFilter,gd=window.THREE.NearestMipMapNearestFilter,yd=window.THREE.NearestMipmapLinearFilter,Td=window.THREE.NearestMipmapNearestFilter,Rd=window.THREE.NeutralToneMapping,bd=window.THREE.NeverCompare,Hd=window.THREE.NeverDepth,Md=window.THREE.NeverStencilFunc,Sd=window.THREE.NoBlending,Ad=window.THREE.NoColorSpace,Pd=window.THREE.NoNormalPacking,kd=window.THREE.NoToneMapping,zd=window.THREE.NormalAnimationBlendMode,Cd=window.THREE.NormalBlending,Fd=window.THREE.NormalGAPacking,Dd=window.THREE.NormalRGPacking,_d=window.THREE.NotEqualCompare,Ld=window.THREE.NotEqualDepth,Bd=window.THREE.NotEqualStencilFunc,Id=window.THREE.NumberKeyframeTrack,Gd=window.THREE.Object3D,Nd=window.THREE.ObjectLoader,Vd=window.THREE.ObjectSpaceNormalMap,Od=window.THREE.OctahedronGeometry,ht=window.THREE.OneFactor,Wd=window.THREE.OneMinusConstantAlphaFactor,Ud=window.THREE.OneMinusConstantColorFactor,qd=window.THREE.OneMinusDstAlphaFactor,Qd=window.THREE.OneMinusDstColorFactor,no=window.THREE.OneMinusSrcAlphaFactor,Yd=window.THREE.OneMinusSrcColorFactor,Rn=window.THREE.OrthographicCamera,jd=window.THREE.PCFShadowMap,Kd=window.THREE.PCFSoftShadowMap,Xd=window.THREE.PMREMGenerator,$d=window.THREE.Path,Wo=window.THREE.PerspectiveCamera,bn=window.THREE.Plane,Hn=window.THREE.PlaneGeometry,Zd=window.THREE.PlaneHelper,Jd=window.THREE.PointLight,ep=window.THREE.PointLightHelper,Mn=window.THREE.Points,tp=window.THREE.PointsMaterial,op=window.THREE.PolarGridHelper,rp=window.THREE.PolyhedronGeometry,np=window.THREE.PositionalAudio,ap=window.THREE.PropertyBinding,ip=window.THREE.PropertyMixer,sp=window.THREE.QuadraticBezierCurve,lp=window.THREE.QuadraticBezierCurve3,ke=window.THREE.Quaternion,cp=window.THREE.QuaternionKeyframeTrack,dp=window.THREE.QuaternionLinearInterpolant,pp=window.THREE.R11_EAC_Format,up=window.THREE.RED_GREEN_RGTC2_Format,hp=window.THREE.RED_RGTC1_Format,fp=window.THREE.REVISION,mp=window.THREE.RG11_EAC_Format,Sn=window.THREE.RGBADepthPacking,xt=window.THREE.RGBAFormat,wp=window.THREE.RGBAIntegerFormat,vp=window.THREE.RGBA_ASTC_10x10_Format,xp=window.THREE.RGBA_ASTC_10x5_Format,Ep=window.THREE.RGBA_ASTC_10x6_Format,gp=window.THREE.RGBA_ASTC_10x8_Format,yp=window.THREE.RGBA_ASTC_12x10_Format,Tp=window.THREE.RGBA_ASTC_12x12_Format,Rp=window.THREE.RGBA_ASTC_4x4_Format,bp=window.THREE.RGBA_ASTC_5x4_Format,Hp=window.THREE.RGBA_ASTC_5x5_Format,Mp=window.THREE.RGBA_ASTC_6x5_Format,Sp=window.THREE.RGBA_ASTC_6x6_Format,Ap=window.THREE.RGBA_ASTC_8x5_Format,Pp=window.THREE.RGBA_ASTC_8x6_Format,kp=window.THREE.RGBA_ASTC_8x8_Format,zp=window.THREE.RGBA_BPTC_Format,Cp=window.THREE.RGBA_ETC2_EAC_Format,Fp=window.THREE.RGBA_PVRTC_2BPPV1_Format,Dp=window.THREE.RGBA_PVRTC_4BPPV1_Format,_p=window.THREE.RGBA_S3TC_DXT1_Format,Lp=window.THREE.RGBA_S3TC_DXT3_Format,Bp=window.THREE.RGBA_S3TC_DXT5_Format,Ip=window.THREE.RGBDepthPacking,Gp=window.THREE.RGBFormat,Np=window.THREE.RGBIntegerFormat,Vp=window.THREE.RGB_BPTC_SIGNED_Format,Op=window.THREE.RGB_BPTC_UNSIGNED_Format,Wp=window.THREE.RGB_ETC1_Format,Up=window.THREE.RGB_ETC2_Format,qp=window.THREE.RGB_PVRTC_2BPPV1_Format,Qp=window.THREE.RGB_PVRTC_4BPPV1_Format,Yp=window.THREE.RGB_S3TC_DXT1_Format,jp=window.THREE.RGDepthPacking,gr=window.THREE.RGFormat,Kp=window.THREE.RGIntegerFormat,Xp=window.THREE.RawShaderMaterial,$p=window.THREE.Ray,Zp=window.THREE.Raycaster,Jp=window.THREE.RectAreaLight,Eo=window.THREE.RedFormat,eu=window.THREE.RedIntegerFormat,tu=window.THREE.ReinhardToneMapping,ou=window.THREE.RenderObjectRefreshType,ru=window.THREE.RenderTarget,nu=window.THREE.RenderTarget3D,ao=window.THREE.RepeatWrapping,au=window.THREE.ReplaceStencilOp,iu=window.THREE.ReverseSubtractEquation,su=window.THREE.RingGeometry,lu=window.THREE.SIGNED_R11_EAC_Format,cu=window.THREE.SIGNED_RED_GREEN_RGTC2_Format,du=window.THREE.SIGNED_RED_RGTC1_Format,pu=window.THREE.SIGNED_RG11_EAC_Format,An=window.THREE.SRGBColorSpace,uu=window.THREE.SRGBTransfer,Pn=window.THREE.Scene,hu=window.THREE.ShaderChunk,fu=window.THREE.ShaderLib,rt=window.THREE.ShaderMaterial,mu=window.THREE.ShadowMaterial,wu=window.THREE.Shape,vu=window.THREE.ShapeGeometry,xu=window.THREE.ShapePath,Eu=window.THREE.ShapeUtils,gu=window.THREE.ShortType,kn=window.THREE.Skeleton,yu=window.THREE.SkeletonHelper,zn=window.THREE.SkinnedMesh,Tu=window.THREE.Source,Ru=window.THREE.Sphere,Cn=window.THREE.SphereGeometry,bu=window.THREE.Spherical,Hu=window.THREE.SphericalHarmonics3,Mu=window.THREE.SplineCurve,Su=window.THREE.SpotLight,Au=window.THREE.SpotLightHelper,Pu=window.THREE.Sprite,ku=window.THREE.SpriteMaterial,zu=window.THREE.SrcAlphaFactor,Cu=window.THREE.SrcAlphaSaturateFactor,Fu=window.THREE.SrcColorFactor,Du=window.THREE.StaticCopyUsage,_u=window.THREE.StaticDrawUsage,Lu=window.THREE.StaticReadUsage,Bu=window.THREE.StereoCamera,Iu=window.THREE.StreamCopyUsage,Gu=window.THREE.StreamDrawUsage,Nu=window.THREE.StreamReadUsage,Vu=window.THREE.StringKeyframeTrack,Ou=window.THREE.SubtractEquation,Wu=window.THREE.SubtractiveBlending,Uu=window.THREE.TOUCH,qu=window.THREE.TangentSpaceNormalMap,Qu=window.THREE.TetrahedronGeometry,Yu=window.THREE.Texture,ju=window.THREE.TextureLoader,Ku=window.THREE.TextureSource,Xu=window.THREE.TextureUtils,$u=window.THREE.Timer,Zu=window.THREE.TimestampQuery,Ju=window.THREE.TorusGeometry,eh=window.THREE.TorusKnotGeometry,th=window.THREE.Triangle,oh=window.THREE.TriangleFanDrawMode,rh=window.THREE.TriangleStripDrawMode,nh=window.THREE.TrianglesDrawMode,ah=window.THREE.TubeGeometry,ih=window.THREE.UVMapping,sh=window.THREE.Uint16BufferAttribute,lh=window.THREE.Uint32BufferAttribute,ch=window.THREE.Uint8BufferAttribute,dh=window.THREE.Uint8ClampedBufferAttribute,ph=window.THREE.Uniform,uh=window.THREE.UniformsGroup,hh=window.THREE.UniformsLib,fh=window.THREE.UniformsUtils,Bt=window.THREE.UnsignedByteType,mh=window.THREE.UnsignedInt101111Type,wh=window.THREE.UnsignedInt248Type,vh=window.THREE.UnsignedInt5999Type,Fn=window.THREE.UnsignedIntType,xh=window.THREE.UnsignedShort4444Type,Eh=window.THREE.UnsignedShort5551Type,gh=window.THREE.UnsignedShortType,yh=window.THREE.VSMShadowMap,Ke=window.THREE.Vector2,Q=window.THREE.Vector3,Se=window.THREE.Vector4,Th=window.THREE.VectorKeyframeTrack,Rh=window.THREE.VideoFrameTexture,bh=window.THREE.VideoTexture,Hh=window.THREE.WebGL3DRenderTarget,Mh=window.THREE.WebGLArrayRenderTarget,Sh=window.THREE.WebGLCoordinateSystem,Ah=window.THREE.WebGLCubeRenderTarget,It=window.THREE.WebGLRenderTarget,Dn=window.THREE.WebGLRenderer,Ph=window.THREE.WebGLUtils,kh=window.THREE.WebGPUCoordinateSystem,zh=window.THREE.WebXRController,Ch=window.THREE.WireframeGeometry,Fh=window.THREE.WrapAroundEnding,Dh=window.THREE.ZeroCurvatureEnding,_h=window.THREE.ZeroFactor,Lh=window.THREE.ZeroSlopeEnding,Bh=window.THREE.ZeroStencilOp,Ih=window.THREE.createCanvasElement,Gh=window.THREE.error,Nh=window.THREE.getConsoleFunction,Vh=window.THREE.log,Oh=window.THREE.setConsoleFunction,Wh=window.THREE.warn,Uh=window.THREE.warnOnce;var Uo=`
vec4 skyPosition(vec3 dir) {
    vec4 p = projectionMatrix * viewMatrix * vec4(cameraPosition + dir * 100.0, 1.0);
    p.z = p.w * 0.999999;     // behind everything, also past the oblique clip plane of the mirror
    return p;
}
`,Bn=`
// Inside the column the brightness is held under a ceiling; dim structures stay as they are.
vec3 calm(vec3 light, float x, float ceiling) {
    float inside = 1.0 - smoothstep(0.43, 0.49, abs(x));
    float lum = dot(light, vec3(0.2126, 0.7152, 0.0722));
    return light * mix(1.0, 1.0 / (1.0 + lum / ceiling), inside);
}
`,Va=`
${Uo}
varying vec3 vDir;
void main() {
    vDir = position;
    gl_Position = skyPosition(position);
}
`,Oa=`
uniform sampler2D uNoise;
varying vec3 vDir;

void main() {
    vec3 d = normalize(vDir);
    float h = max(d.y, 0.0);
    vec2 sky = vec2(atan(d.x, -d.z), asin(clamp(d.y, -1.0, 1.0)));

    vec3 zenith = vec3(0.0013, 0.0032, 0.0125);
    vec3 middle = vec3(0.0021, 0.0105, 0.0380);
    vec3 haze = vec3(0.0058, 0.0290, 0.0640);
    vec3 color = mix(middle, zenith, smoothstep(0.08, 0.55, h));
    color = mix(color, haze, exp(-h * 17.0));
    // a breath of teal to the left and violet to the right above the horizon
    float low = exp(-h * 9.0);
    color += low * (vec3(0.000, 0.010, 0.010) * smoothstep(0.1, -0.7, sky.x) + vec3(0.007, 0.001, 0.015) * smoothstep(0.0, 0.7, sky.x));

    // nebula: two domain-warped layers, and a dusty band that runs up to the right
    vec2 warp = texture2D(uNoise, sky * vec2(0.29, 0.53) + 0.11).rg - 0.5;
    float wide = texture2D(uNoise, sky * vec2(0.47, 0.81) + warp * 0.34).r;
    float fine = texture2D(uNoise, sky * vec2(2.3, 3.1) + warp * 0.55).g;
    float lift = smoothstep(0.015, 0.14, h);
    float cloud = smoothstep(0.46, 0.82, wide) * (0.35 + 1.3 * fine * fine);
    color += lift * cloud * mix(vec3(0.0016, 0.0105, 0.0190), vec3(0.0130, 0.0040, 0.0260), smoothstep(0.38, 0.66, warp.x + 0.5));

    float soft = texture2D(uNoise, sky * vec2(0.83, 1.55) - warp * 0.6 + 0.37).r;
    color += lift * smoothstep(0.40, 0.95, soft) * (0.5 + fine) * vec3(0.0010, 0.0066, 0.0240);

    float across = (sky.y - 0.075 - (sky.x - 0.04) * 0.36) + warp.y * 0.09;
    float band = exp(-across * across * 520.0) * smoothstep(-0.16, 0.06, sky.x) * smoothstep(0.62, 0.28, sky.x);
    float grain = texture2D(uNoise, sky * vec2(6.1, 6.1) + warp).b;
    float lanes = smoothstep(0.30, 0.62, texture2D(uNoise, sky * vec2(3.7, 5.3) - warp * 0.8).g);
    color += lift * band * lanes * (0.25 + 1.9 * grain * grain) * vec3(0.0075, 0.0170, 0.0370);
    color += lift * band * band * smoothstep(0.55, 0.8, fine) * vec3(0.030, 0.008, 0.036);

    gl_FragColor = vec4(color, 1.0);
}
`,Wa=`
${Uo}
uniform float uTime, uScale;
attribute vec3 color;
attribute vec3 shape;       // size in pixels of a 1080p picture, twinkle depth, twinkle phase
varying vec3 vColor;
varying float vHalo;
void main() {
    float wanted = shape.x * uScale;
    float size = max(wanted, 2.0);
    float twinkle = 1.0 + shape.y * sin(uTime * (1.1 + fract(shape.z * 7.3) * 1.7) + shape.z * 40.0);
    vColor = color * twinkle * min(1.0, wanted * wanted / 4.0 + 0.25);
    vHalo = step(4.5, shape.x);
    gl_PointSize = mix(size, 13.0 * uScale + 3.0, vHalo);
    gl_Position = skyPosition(position);
    // the few big stars stay small points behind the chat text
    vColor *= 1.0 - 0.6 * vHalo * (1.0 - smoothstep(0.43, 0.49, abs(gl_Position.x / gl_Position.w)));
}
`,Ua=`
varying vec3 vColor;
varying float vHalo;
void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = dot(p, p);
    float core = exp(-r * mix(3.2, 30.0, vHalo));
    float light = core + vHalo * (0.030 * exp(-r * 7.0) + 0.012 * exp(-r * 2.2));
    gl_FragColor = vec4(vColor * light * (1.0 - smoothstep(0.7, 1.0, r)), 0.0);
}
`,qa=`
${Uo}
uniform vec3 uCentre, uRight, uUp;
uniform float uRadius;
varying vec3 vDir, vClip;
void main() {
    vDir = uCentre + (uRight * position.x * 2.18 + uUp * position.y * 1.25) * uRadius;
    gl_Position = skyPosition(vDir);
    vClip = gl_Position.xyw;
}
`,Qa=`
uniform sampler2D uNoise, uBands, uRing;
uniform vec3 uCentre, uAxis, uEast, uSouth, uLight, uRingNormal;
uniform float uRadius, uTime, uLod;
varying vec3 vDir, vClip;
${Bn}
const float INNER = 1.28;
const float OUTER = 2.12;

vec4 noiseAt(vec2 uv, float detail, float bias) { return textureLod(uNoise, uv, max(uLod + detail + bias, 0.0)); }

vec3 surfaceAt(vec3 n, vec3 d) {
    float mu = clamp(dot(n, -d), 0.0, 1.0);
    float ndl = dot(n, uLight);
    float blur = -0.5 * log2(max(mu, 0.06));
    float lat = asin(clamp(dot(n, uAxis), -1.0, 1.0));
    float lon = atan(dot(n, uEast), dot(n, uSouth)) + uTime * 0.0035;
    vec2 flow = vec2(lon * 0.318309886, lat * 1.1);
    vec2 w1 = noiseAt(flow * vec2(1.0, 1.7), 0.8, blur).rg - 0.5;
    vec2 w2 = noiseAt(flow * vec2(3.0, 5.0) + w1 * 0.45, 2.3, blur).rg - 0.5;
    float streak = noiseAt(flow * vec2(2.0, 11.0) + w2 * 0.35, 3.0, blur).g;
    float thread = noiseAt(flow * vec2(6.0, 23.0) + w2 * 0.7 + w1, 4.0, blur).b;
    vec2 w3 = noiseAt(flow * vec2(9.0, 17.0) + w2 * 0.9, 3.8, blur).rg - 0.5;
    float lace = noiseAt(flow * vec2(13.0, 41.0) + w3 * 0.8 + w2, 4.8, blur).b;
    float v = lat * 0.318309886 + 0.5 + w1.y * 0.055 + w2.y * 0.042 + (streak - 0.5) * 0.028 + (thread - 0.5) * 0.012
        + w3.x * 0.016 + (lace - 0.5) * 0.010;
    vec3 albedo = textureLod(uBands, vec2(v, 0.5), 0.0).rgb;
    albedo *= albedo;
    albedo *= 0.46 + 0.82 * streak + 0.50 * (thread - 0.5) + 0.34 * (lace - 0.5);
    float eddy = smoothstep(0.64, 0.82, noiseAt(flow * vec2(4.0, 7.0) + w2 * 1.6, 2.5, blur).r);
    albedo = mix(albedo, vec3(0.62, 0.50, 0.66), eddy * 0.34);

    float day = smoothstep(-0.34, 0.95, ndl);
    vec3 surface = albedo * (pow(day, 1.25) * 0.98 + 0.011);
    surface += albedo * vec3(0.004, 0.040, 0.055) * pow(1.0 - day, 3.0) * smoothstep(0.2, -0.6, ndl);  // aurora light on the night side
    surface += vec3(0.055, 0.014, 0.085) * exp(-pow((ndl - 0.02) * 4.5, 2.0));                        // violet terminator
    surface *= 0.30 + 0.70 * pow(mu, 0.55);
    float limb = pow(1.0 - mu, 2.6);
    float sunny = smoothstep(-0.25, 0.75, ndl);
    surface += vec3(0.20, 0.52, 0.95) * limb * sunny * 1.05 + vec3(0.9, 1.1, 1.35) * pow(1.0 - mu, 8.0) * sunny * sunny * 1.5;
    surface += vec3(0.003, 0.016, 0.034) * limb;

    // shadow of the ring on the surface
    float s = -dot(n, uRingNormal) / dot(uLight, uRingNormal);
    float u = (length(n + uLight * s) - INNER) / (OUTER - INNER);
    float shade = textureLod(uRing, vec2(u, 0.5), 2.0).a * step(0.0, s) * step(0.0, u) * step(u, 1.0);
    return surface * (1.0 - 0.72 * shade);
}

void main() {
    vec3 d = normalize(vDir);
    float r = uRadius;
    float b = dot(d, uCentre);
    float off = length(d - uCentre * b) / r;          // 1.0 at the edge of the disc
    float aa = max(fwidth(off), 1e-4);
    float cover = clamp((1.0 - off) / aa + 0.5, 0.0, 1.0);

    // where the view ray meets the ring plane
    float t = dot(uCentre, uRingNormal) / dot(d, uRingNormal);
    vec3 p = (d * t - uCentre) / r;
    float ru = (length(p) - INNER) / (OUTER - INNER);
    vec4 ring = texture2D(uRing, vec2(ru, 0.5));
    ring.a *= step(0.0, ru) * step(ru, 1.0) * step(0.0, t);

    // surface point (planet radius = 1)
    float tHit = b - sqrt(max(b * b - 1.0 + r * r, 0.0));
    vec3 surface = vec3(0.0);
    if (cover > 0.0) surface = surfaceAt(normalize(d * tHit - uCentre), d);

    float along = dot(p, uLight);
    float eclipse = (1.0 - smoothstep(0.93, 1.06, length(p - uLight * along))) * step(along, 0.0);
    vec3 ringColor = ring.rgb * ring.rgb * (0.86 - 0.80 * eclipse);
    ringColor *= 0.8 + 0.55 * smoothstep(-0.2, 1.0, dot(normalize(p), uLight));
    float front = off > 1.0 ? 1.0 : step(t, tHit);

    // atmosphere glow outside the disc
    vec3 edge = normalize(d - uCentre * b);
    float halo = exp(-max(off - 1.0, 0.0) * 24.0) * smoothstep(-0.35, 0.8, dot(edge, uLight)) * (1.0 - cover);

    // premultiplied: ring behind, planet, ring in front
    float behind = ring.a * (1.0 - front);
    vec3 color = vec3(0.10, 0.34, 0.75) * halo * 0.55 * (1.0 - behind) + ringColor * behind;
    color = surface * cover + color * (1.0 - cover);
    float alpha = cover + behind * (1.0 - cover);
    float near = ring.a * front;
    color = ringColor * near + color * (1.0 - near);
    alpha = near + alpha * (1.0 - near);

    // the lower part sinks into the haze above the horizon
    float air = 0.10 + 0.90 * smoothstep(0.004, 0.125, d.y);
    gl_FragColor = vec4(calm(color, vClip.x / vClip.z, 0.14), alpha) * air;
}
`,Ya=`
${Uo}
uniform vec2 uTan;
uniform mat3 uBasis;
attribute vec4 curtain;     // row in the curve texture, lean of the rays, seed, strength
attribute vec3 low;
attribute vec3 high;
varying vec2 vPic;
varying vec4 vCurtain;
varying vec3 vLow, vHigh;
void main() {
    vPic = position.xy;
    vCurtain = curtain;
    vLow = low;
    vHigh = high;
    gl_Position = skyPosition(uBasis * vec3(position.xy * uTan, -1.0));
}
`,ja=`
uniform sampler2D uNoise, uCurve;
uniform float uTime;
varying vec2 vPic;
varying vec4 vCurtain;
varying vec3 vLow, vHigh;
${Bn}
void main() {
    float t = uTime, seed = vCurtain.z;
    float u = vPic.x - vCurtain.y * (vPic.y - 0.75);    // constant along a ray
    u += (texture2D(uNoise, vec2(u * 0.7 + seed * 3.0, vPic.y * 0.35 - t * 0.0021)).g - 0.5) * 0.055;
    vec4 curve = texture2D(uCurve, vec2(u / 3.0 + 0.5, vCurtain.x));
    vec2 warp = texture2D(uNoise, vec2(u * 0.55 + seed * 5.0 + t * 0.0011, 0.17 + seed + t * 0.0021)).rg - 0.5;
    float wave = texture2D(uNoise, vec2(u * 0.9 + seed * 2.0 - t * 0.0016, 0.61 + t * 0.0018)).r - 0.5;
    float e = vPic.y - curve.r - wave * 0.085;
    if (e < -0.06 || curve.a <= 0.0) discard;

    float s = u + warp.x * 0.24 + warp.y * 0.09;
    float fold = smoothstep(0.30, 0.74, texture2D(uNoise, vec2(s * 1.55 + seed * 3.0, 0.31 + seed + t * 0.0039)).r);
    float reach = smoothstep(0.30, 0.72, texture2D(uNoise, vec2(s * 1.9 + seed * 7.0, 0.83 - t * 0.0029)).g);
    float fine = smoothstep(0.28, 0.72, texture2D(uNoise, vec2(s * 1.25 + seed, 0.47 + t * 0.0031)).b);

    float tall = curve.g * (0.52 + 1.12 * reach);
    float up = max(e, 0.0) / tall;
    float body = smoothstep(-0.018, 0.055, e) * exp(-up * (0.85 + 0.40 * up));
    float bright = (0.22 + 1.02 * fold * fold + 0.12 * fold) * (0.86 + 0.26 * fine);
    float hem = exp(-pow((e - 0.038) / 0.040, 2.0)) * (0.10 + 0.55 * fold);
    float glow = exp(-pow((e - 0.08) / 0.17, 2.0)) * smoothstep(-0.06, 0.08, e);

    vec3 color = mix(vLow, vHigh, smoothstep(0.10, 1.25, up + 0.16 * (1.0 - fold)));
    vec3 light = color * body * bright + (vLow * 0.9 + vec3(0.010, 0.05, 0.06)) * hem * body + vLow * glow * 0.07;
    float power = vCurtain.w * curve.a * smoothstep(1.55, 0.85, vPic.y);
    gl_FragColor = vec4(calm(light * power, vPic.x, 0.035), 0.0);     // low: veils overlap and add up
}
`,yr=[.012,.66,.47],Tr=[.075,.05,.42],_n=[.34,.085,.74],Ln=[.095,.022,.4],go=[{low:yr,high:Tr,strength:.8,seed:.13,lean:-.09,path:[[-1.34,1.14,.24],[-1.13,1.02,.26],[-1,.86,.27],[-.9,.74,.27],[-.8,.69,.25],[-.7,.71,.23],[-.58,.81,.21]]},{low:yr,high:Tr,strength:.5,seed:.57,lean:-.05,path:[[-1.14,.9,.18],[-1,.95,.21],[-.9,.88,.22],[-.82,.8,.2],[-.73,.77,.18],[-.62,.82,.16]]},{low:[.03,.3,.4],high:[.1,.03,.34],strength:.5,seed:.91,lean:.07,path:[[-.5,.55,.09],[-.3,.53,.11],[-.12,.57,.12],[.05,.65,.11],[.2,.64,.1],[.36,.56,.09],[.5,.54,.08]]},{low:_n,high:Ln,strength:.88,seed:.71,lean:.09,path:[[.24,.66,.2],[.36,.71,.25],[.45,.65,.27],[.53,.66,.28],[.62,.74,.27],[.72,.83,.25],[.87,.8,.22]]},{low:_n,high:Ln,strength:.46,seed:.35,lean:.11,path:[[.34,.82,.18],[.46,.77,.22],[.54,.83,.23],[.63,.98,.22],[.76,1.08,.2]]},{low:yr,high:Tr,strength:.76,seed:.29,lean:.1,path:[[.58,.55,.15],[.7,.54,.19],[.8,.62,.22],[.9,.71,.22],[1.01,.7,.2],[1.14,.64,.18],[1.28,.7,.16]]}];function qo(t){let s=t>>>0;return function(){s=s+1831565813>>>0;let r=s;return r=Math.imul(r^r>>>15,r|1),r^=r+Math.imul(r^r>>>7,r|61),((r^r>>>14)>>>0)/4294967296}}function Rr(t,s,r,c){let e=new dt(t,s,r);return e.wrapS=e.wrapT=c,e.magFilter=ot,e.minFilter=Lt,e.generateMipmaps=!0,e.needsUpdate=!0,e}function Qo(t){let r=new Uint8Array(262144),c=new Float32Array(256*256),e=new Float32Array(256*256);function u(d,n,x){for(let p=0;p<c.length;p++)c[p]=t();e.fill(0);let y=1;for(let p=0;p<x;p++){let H=n<<p;for(let I=0;I<256;I++){let F=I*H/256,N=F|0,M=F-N;M=M*M*(3-2*M);let P=(N+p*37)%H*256,E=(N+1+p*37)%H*256;for(let f=0;f<256;f++){let l=f*H/256,h=l|0,_=l-h;_=_*_*(3-2*_);let w=(h+1)%H,k=c[P+h]+(c[P+w]-c[P+h])*_,z=c[E+h]+(c[E+w]-c[E+h])*_;e[I*256+f]+=(k+(z-k)*M)*y}}y*=.55}let a=1/0,b=-1/0;for(let p=0;p<e.length;p++)e[p]<a&&(a=e[p]),e[p]>b&&(b=e[p]);for(let p=0;p<e.length;p++)r[p*4+d]=Math.round((e[p]-a)/(b-a)*255)}u(0,4,5),u(1,6,5),u(2,24,3);let R=12,T=[];for(let d=0;d<R*R;d++)T.push(t(),t(),t());for(let d=0;d<256;d++)for(let n=0;n<256;n++){let x=n*R/256,y=d*R/256,a=x|0,b=y|0,p=9,H=0;for(let I=-1;I<=1;I++)for(let F=-1;F<=1;F++){let N=((b+I+R)%R*R+(a+F+R)%R)*3,M=a+F+T[N]-x,P=b+I+T[N+1]-y,E=M*M+P*P;E<p&&(p=E,H=T[N+2])}r[(d*256+n)*4+3]=Math.round(H*255)}return Rr(r,256,256,ao)}function Ka(t){let r=[[.012,.018,.075],[.06,.032,.165],[.245,.085,.23],[.02,.17,.245],[.52,.3,.43],[.075,.075,.27],[.006,.085,.135],[.37,.13,.27],[.11,.34,.43],[.56,.43,.61]],c=[0,1,5,6,3,1,2,7,5,8,3,6,1,7,4,2,5,9,4,1,3,8,6,5,2,4,7,1,5,0],e=new Uint8Array(512*4*4),u=[],R=0;for(let d=0;d<c.length;d++)u.push({at:R,color:r[c[d]],soft:.15+t()*.85}),R+=.4+t()*1.2;let T=0;for(let d=0;d<512;d++){let n=d/511*R;for(;T+1<u.length&&u[T+1].at<=n;)T++;let x=u[T],y=u[Math.min(T+1,u.length-1)],a=Math.max(.001,y.at-x.at),b=Ne.smoothstep((n-x.at)/a,1-x.soft,1),p=1+(t()-.5)*.14;for(let H=0;H<3;H++)e[d*4+H]=Math.round(Math.sqrt(Math.min(1,(x.color[H]+(y.color[H]-x.color[H])*b)*p))*255);e[d*4+3]=255}for(let d=1;d<4;d++)e.copyWithin(d*512*4,0,512*4);return Rr(e,512,4,Er)}function Xa(t){let r=new Uint8Array(16384),c=[];for(let u=0;u<9;u++)c.push(9+t()*190,t()*6.283,.3+t()*.7);let e=Ne.smoothstep;for(let u=0;u<1024;u++){let R=u/1023,T=0;for(let a=0;a<c.length;a+=3)T+=Math.sin(R*c[a]+c[a+1])*c[a+2];T=Ne.clamp(.5+T*.22,0,1);let d=.16*e(R,0,.1)*(1-e(R,.22,.26))+.95*e(R,.21,.27)*(1-e(R,.57,.6))+.7*e(R,.66,.68)*(1-e(R,.88,.91))+.55*e(R,.955,.965)*(1-e(R,.975,.99));d*=1-.9*e(R,.775,.785)*(1-e(R,.8,.81)),d*=.3+.95*T;let n=.55+.55*T,x=e(R,.3,.5)*(1-e(R,.55,.75)),y=[.27+.16*x,.4+.02*x,.7];for(let a=0;a<3;a++)r[u*4+a]=Math.round(Math.sqrt(Math.min(1,y[a]*n))*255);r[u*4+3]=Math.round(Math.min(1,d)*235)}for(let u=1;u<4;u++)r.copyWithin(u*1024*4,0,1024*4);return Rr(r,1024,4,Er)}function $a(t,s){let r=new Float32Array(s*3),c=new Float32Array(s*3),e=new Float32Array(s*3),u=[[.62,.74,1],[.82,.9,1],[1,.98,.95],[1,.86,.66],[1,.7,.55],[.66,1,.96]],R=Math.round(s*.004);for(let d=0;d<s;d++){let n=(t()-.5)*3.9,x=Math.pow(t(),1.35)*.82+.004;d%4===0&&(n=-.1+t()*.66,x=Math.max(.01,.075+(n-.04)*.36+(t()+t()+t()-1.5)*.04)),r[d*3]=Math.sin(n)*Math.cos(x),r[d*3+1]=Math.sin(x),r[d*3+2]=-Math.cos(n)*Math.cos(x);let y=t(),a=u[y<.3?0:y<.55?1:y<.72?2:y<.85?3:y<.91?4:5],b=Math.pow(t(),6),p=1.3+b*2.2,H=.035+.11*Math.pow(t(),3)+b*.75;d<R&&(p=4.6+t()*2.4,H=2.6+t()*3);let I=Ne.smoothstep(x,0,.09);for(let F=0;F<3;F++)c[d*3+F]=a[F]*H*I;e[d*3]=p,e[d*3+1]=t()<.07?.25+t()*.35:0,e[d*3+2]=t()}let T=new tt;return T.setAttribute("position",new Ue(r,3)),T.setAttribute("color",new Ue(c,3)),T.setAttribute("shape",new Ue(e,3)),T}function yo(t,s,r){let c=t.length-1,e=Math.min(c-1,Math.floor(s*c)),u=s*c-e,R=t[Math.max(0,e-1)][r],T=t[e][r],d=t[e+1][r],n=t[Math.min(c,e+2)][r];return .5*(2*T+(d-R)*u+(2*R-5*T+4*d-n)*u*u+(3*T-R-3*d+n)*u*u*u)}function Za(){let r=new Uint16Array(256*go.length*4),c=new Float32Array(401),e=new Float32Array(401),u=new Float32Array(401);go.forEach(({path:T},d)=>{for(let a=0;a<=400;a++)c[a]=yo(T,a/400,0),e[a]=yo(T,a/400,1),u[a]=yo(T,a/400,2);let n=c[0],x=c[400],y=0;for(let a=0;a<256;a++){let b=(a+.5)/256*3-1.5,p=Math.min(x,Math.max(n,b));for(;y<399&&c[y+1]<p;)y++;let H=(p-c[y])/Math.max(1e-5,c[y+1]-c[y]),I=Ne.smoothstep(b,n,n+(x-n)*.3)*(1-Ne.smoothstep(b,x-(x-n)*.34,x)),F=[e[y]+(e[y+1]-e[y])*H,u[y]+(u[y+1]-u[y])*H,0,I];for(let N=0;N<4;N++)r[(d*256+a)*4+N]=Yt.toHalfFloat(F[N])}});let R=new dt(r,256,go.length,xt,pt);return R.magFilter=R.minFilter=ot,R.needsUpdate=!0,R}function Ja(){let s=[],r=[],c=[],e=[],u=[];go.forEach((T,d)=>{let n=T.path.map(p=>p[0]),x=n[0]-.05,y=n[n.length-1]+.05,a=p=>T.lean*(p-.75),b=p=>{let H=1/0;for(let I=0;I<=120;I++){let F=yo(T.path,I/120,0);Math.abs(F-p)<.24&&(H=Math.min(H,yo(T.path,I/120,1)))}return Number.isFinite(H)?H:T.path[p<.5*(x+y)?0:T.path.length-1][1]};for(let p=0;p<=28;p++){let H=x+(y-x)*p/28,I=Math.max(.3,b(H)-.14);for(let F of[I,1.5])s.push(H+a(F),F,0),r.push((d+.5)/go.length,T.lean,T.seed,T.strength),c.push(...T.low),e.push(...T.high);if(p>0){let F=s.length/3-4;u.push(F,F+2,F+1,F+1,F+2,F+3)}}});let R=new tt;return R.setAttribute("position",new at(s,3)),R.setAttribute("curtain",new at(r,4)),R.setAttribute("low",new at(c,3)),R.setAttribute("high",new at(e,3)),R.setIndex(u),R}function br(t,s=qo(20903)){let r=new _t;r.name="threedee-sky";let c=Qo(s),e=Ka(s),u=Xa(s),R={value:0},T={value:c};function d(k,z,V,se){return new rt(Object.assign({vertexShader:k,fragmentShader:z,uniforms:V,depthWrite:!1,side:Dt},se))}let n={transparent:!0,blending:Mt,blendSrc:ht,blendDst:ht},x=new Fe(new Cn(1,32,16),d(Va,Oa,{uNoise:T}));x.renderOrder=900;let y={value:1},a=new Se,b=new Mn($a(s,t>=2?3600:7e3),d(Wa,Ua,{uTime:R,uScale:y},n));b.renderOrder=-30,b.onBeforeRender=function(k){k.getCurrentViewport(a),y.value=a.w/1080,b.material.uniformsNeedUpdate=!0};let p={uNoise:T,uTime:R,uBands:{value:e},uRing:{value:u},uCentre:{value:new Q(0,0,-1)},uRight:{value:new Q(1,0,0)},uUp:{value:new Q(0,1,0)},uRadius:{value:.1},uAxis:{value:new Q(0,1,0)},uEast:{value:new Q(1,0,0)},uSouth:{value:new Q(0,0,1)},uLod:{value:0},uLight:{value:new Q(1,0,0)},uRingNormal:{value:new Q(0,1,0)}},H=new Fe(new Hn(2,2,6,4),d(qa,Qa,p,{transparent:!0,blending:Mt,blendSrc:ht,blendDst:no}));H.renderOrder=-20;let I=.1;H.onBeforeRender=function(k){k.getCurrentViewport(a),p.uLod.value=Math.log2(256*.318/Math.max(1,I*a.w)),H.material.uniformsNeedUpdate=!0};let F=Za(),N={uNoise:T,uCurve:{value:F},uTime:R,uTan:{value:new Ke(.72,.4)},uBasis:{value:new yn}},M=new Fe(Ja(),d(Ya,ja,N,n));M.renderOrder=-10;let P=[x,b,H,M];for(let k of P)k.frustumCulled=!1,r.add(k);let E=N.uBasis.value,f=0,l=!1;function h(k){f=k.aspect,E.setFromMatrix4(k.camera.matrixWorld),N.uTan.value.set(k.tanH,k.tanV);let z=p,V=.345*k.tanV*Ne.clamp(k.aspect/1.6,.62,1),se=z.uCentre.value.set(-.668*k.tanH,.725*k.tanV,-1).applyMatrix3(E).normalize();z.uRadius.value=V/Math.sqrt(1+V*V),I=V/(2*k.tanV);let Z=z.uRight.value.set(1,0,0).applyMatrix3(E);Z.addScaledVector(se,-Z.dot(se)).normalize(),z.uUp.value.crossVectors(Z,se).normalize(),z.uLight.value.copy(z.uRight.value).multiplyScalar(.9).addScaledVector(z.uUp.value,.3).addScaledVector(se,.2).normalize(),z.uRingNormal.value.copy(z.uRight.value).multiplyScalar(-.225).addScaledVector(z.uUp.value,.95).addScaledVector(se,-.215).normalize(),z.uAxis.value.copy(z.uRingNormal.value),z.uSouth.value.copy(se).negate(),z.uSouth.value.addScaledVector(z.uAxis.value,-z.uSouth.value.dot(z.uAxis.value)).normalize(),z.uEast.value.crossVectors(z.uAxis.value,z.uSouth.value).normalize()}function _(k,z){l||(R.value=k,z&&z.camera&&z.aspect>0&&z.aspect!==f&&h(z))}function w(){if(!l){l=!0,r.parent&&r.parent.remove(r);for(let k of P)k.geometry.dispose(),k.material.dispose();c.dispose(),e.dispose(),u.dispose(),F.dispose()}}return{object:r,update:_,dispose:w}}var Hr=92,ei=2.5,In=.718*Hr,Mr=`
uniform float uHalf, uScale, uWater;
attribute vec2 anchor;      // share of the half picture width, depth offset
vec3 place(vec3 p) {
    return vec3(anchor.x * uHalf + p.x * uScale, uWater + p.y * uScale, ${(ei-Hr).toFixed(1)} + anchor.y + p.z * uScale);
}
`,ti=`
${Mr}
attribute vec4 data;        // facet random, height 0..1, violet, prism random
attribute vec3 bary;
attribute float haze;       // how far back the crystal stands
attribute float grade;
varying vec3 vNormal, vWorld, vLocal, vBary;
varying vec4 vData;
varying float vHaze, vGrade, vCalm;
void main() {
    vec3 world = place(position);
    vNormal = normal;
    vWorld = world;
    vLocal = position;
    vBary = bary;
    vData = data;
    vHaze = haze;
    vGrade = grade;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
    // the inner tips reach into the column where the chat text stands
    vCalm = 1.0 - 0.34 * (1.0 - smoothstep(0.38, 0.50, abs(gl_Position.x / gl_Position.w)));
}
`,oi=`
uniform sampler2D uNoise;
uniform float uTime, uWater;
varying vec3 vNormal, vWorld, vLocal, vBary;
varying vec4 vData;
varying float vHaze, vGrade, vCalm;

// A plane of the crystal's inside: three families of cuts give irregular polygons, each with one flat tone.
// x is the tone, y the fall of light across the plane.
vec2 plane(vec2 g, float key) {
    vec3 cut = vec3(dot(g, vec2(1.0, 0.31)) + key, dot(g, vec2(-0.45, 0.89)) * 0.83, dot(g, vec2(0.62, -0.78)) * 0.71 + key * 0.5);
    vec3 cell = floor(cut);
    return vec2(fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719)) + key) * 43758.5453), fract(cut.x));
}

void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(cameraPosition - vWorld);
    float facet = vData.x, violet = step(0.5, vData.z), seed = vData.w;
    float height = max(vWorld.y - uWater, 0.0);

    vec3 deep = mix(vec3(0.0008, 0.0110, 0.0290), vec3(0.0075, 0.0024, 0.0340), violet);
    vec3 mid = mix(vec3(0.004, 0.135, 0.215), vec3(0.082, 0.024, 0.295), violet);
    vec3 bright = mix(vec3(0.018, 0.72, 0.70), vec3(0.50, 0.17, 1.15), violet);
    vec3 glint = mix(vec3(0.42, 0.92, 0.95), vec3(0.78, 0.56, 1.08), violet);

    // flat planes inside, two depths: they shift against the outline when seen from elsewhere
    vec3 p = vLocal + refract(-v, n, 0.72) * 2.4;
    vec3 q = vLocal + refract(-v, n, 0.55) * 5.5;
    float turn = seed * 6.283;
    mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
    vec2 first = plane(spin * vec2(p.x + p.z * 0.5, p.y * 0.62) * 0.27, seed * 17.0);
    vec2 second = plane(mat2(0.47, 0.88, -0.88, 0.47) * (spin * vec2(q.x - q.z * 0.4, q.y * 0.55)) * 0.40, seed * 31.0);
    float a = first.x, b = second.x;
    float planes = smoothstep(0.08, 0.95, a * 0.64 + b * 0.36) * (0.82 + 0.36 * first.y);

    // facets catch light from above and from the middle of the picture
    float side = vWorld.x < 0.0 ? 1.0 : -1.0;
    float key = dot(n, normalize(vec3(0.66 * side, 0.55, 0.50)));
    float lit = smoothstep(-0.30, 0.95, key);
    float slant = vGrade;
    float facing = clamp(dot(n, v), 0.0, 1.0);
    float tone = clamp(facet * 0.80 + lit * 0.34 - 0.08, 0.0, 1.0);
    vec3 color = mix(deep, mid, tone * tone * 1.4) * (0.55 + 0.90 * planes) * (0.55 + 0.90 * slant);

    // light from deep inside, strongest just above the rock
    float breathe = 0.90 + 0.10 * sin(uTime * (0.35 + seed * 0.4) + seed * 30.0);
    float glow = exp(-max(height - 3.0, 0.0) * (0.15 + 0.18 * seed)) * (0.55 + 0.85 * smoothstep(0.15, 0.85, seed)) * breathe;
    color += bright * glow * (0.14 + 0.82 * planes * planes) * (0.35 + 0.65 * facing) * (0.50 + 0.80 * facet);
    color += mix(bright, glint, 0.55) * glow * glow * smoothstep(0.42, 0.95, a * 0.4 + b * 0.3 + slant * 0.4) * 0.75;
    color += bright * smoothstep(0.80, 0.82, b) * 0.13 * facet * (0.4 + second.y);

    // one facet of each crystal mirrors the sky: coloured, never white
    float hot = smoothstep(0.90, 0.95, facet);
    color = mix(color, mix(bright, glint, 0.55) * (0.20 + 0.75 * slant * slant) * (0.55 + 0.65 * planes), hot * (0.35 + 0.60 * lit));

    // thin edges, bright only where a facet catches light
    float edge = min(min(vBary.x, vBary.y), vBary.z);
    float line = 1.0 - smoothstep(0.0, fwidth(edge) * 0.9 + 1e-4, edge);
    float along = smoothstep(0.52, 0.86, texture2D(uNoise, vLocal.xy * 0.055 + seed * 5.0).g);
    color += mix(bright, glint, 0.6) * line * along * (0.02 + 0.55 * lit * lit * slant + 0.20 * glow);
    color += mix(vec3(0.028, 0.17, 0.38), vec3(0.16, 0.075, 0.48), violet) * pow(1.0 - facing, 3.0) * (0.25 + 0.75 * smoothstep(0.0, 0.6, n.y));

    color *= 0.45 + 0.55 * smoothstep(0.2, 3.0, height);
    // air in between
    color = mix(color, vec3(0.006, 0.025, 0.060), clamp(0.03 + 0.30 * exp(-height * 0.55) + vHaze, 0.0, 0.85));
    gl_FragColor = vec4(color * vCalm, 1.0);
}
`,ri=`
${Mr}
attribute vec2 data;        // violet, 1 on the ridge
varying vec3 vNormal, vWorld;
varying vec2 vData;
void main() {
    vec3 world = place(position);
    vNormal = normal;
    vWorld = world;
    vData = data;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`,ni=`
uniform sampler2D uNoise;
varying vec3 vNormal, vWorld;
varying vec2 vData;
void main() {
    vec3 n = normalize(vNormal);
    float violet = vData.x, ridge = vData.y;
    vec2 uv = vec2(vWorld.x + vWorld.z * 0.6, vWorld.y * 1.9);
    float grain = texture2D(uNoise, uv * 0.045).g;
    float fine = texture2D(uNoise, uv * 0.19).b;
    // gullies running down from the ridge
    float gully = texture2D(uNoise, vec2(vWorld.x * 0.11 + vWorld.y * 0.035, vWorld.y * 0.018 + grain * 0.2)).b;
    float snow = smoothstep(0.74, 1.04, ridge * 0.60 + gully * 0.62 + fine * 0.22 + n.y * 0.10 - 0.12);
    float lit = smoothstep(-0.1, 0.9, dot(n, normalize(vec3(vWorld.x < 0.0 ? 0.7 : -0.7, 0.6, 0.35))));
    vec3 rock = vec3(0.0018, 0.0042, 0.0125) * (0.55 + 0.9 * fine) * (0.7 + 0.9 * lit);
    vec3 white = mix(vec3(0.030, 0.105, 0.195), vec3(0.072, 0.068, 0.200), violet) * (0.30 + 0.90 * lit) * (0.5 + 0.9 * grain);
    vec3 color = mix(rock, white, snow);
    // light of the crystals on the crest
    color += mix(vec3(0.0, 0.030, 0.034), vec3(0.026, 0.006, 0.050), violet) * pow(ridge, 4.0) * (0.3 + grain);
    float height = max(vWorld.y + 2.55, 0.0);
    color = mix(color, vec3(0.006, 0.024, 0.056), 0.04 + 0.34 * exp(-height * 1.6));
    gl_FragColor = vec4(color, 1.0);
}
`,ai=`
${Mr}
attribute vec4 data;        // u along the bank, v from the water up, violet, strength
varying vec4 vData;
varying vec2 vPos;
void main() {
    vec3 world = place(position);
    vData = data;
    vPos = world.xy;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`,ii=`
uniform sampler2D uNoise;
uniform float uTime;
varying vec4 vData;
varying vec2 vPos;
void main() {
    float u = vData.x, v = vData.y;
    float drift = uTime * 0.0022 * (vData.z > 0.5 ? -1.0 : 1.0);
    float a = texture2D(uNoise, vec2(vPos.x * 0.011 + drift, v * 0.22 + vData.w)).r;
    float b = texture2D(uNoise, vec2(vPos.x * 0.034 - drift * 1.7, v * 0.55 + a * 0.3)).g;
    float top = 0.26 + 0.64 * smoothstep(0.3, 0.8, a * 0.6 + b * 0.55);
    float body = smoothstep(top + 0.26, top - 0.30, v) * smoothstep(0.0, 0.10, v);
    float ends = smoothstep(0.0, 0.22, u) * smoothstep(1.0, 0.78, u);
    float alpha = body * ends * (0.35 + 0.75 * b) * vData.w;
    vec3 color = mix(vec3(0.014, 0.058, 0.108), vec3(0.042, 0.048, 0.128), step(0.5, vData.z));
    color *= 0.75 + 0.8 * smoothstep(0.35, 0.8, b) * smoothstep(0.1, 0.5, v);
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.92));
}
`,Sr=[{anchor:-1,violet:0,depth:0,satellites:12,peaks:[[-12,10,4,-3],[-5,13.5,4.2,-1],[1.5,17,4.3,-2],[6,12,3.4,1.5],[10.5,15,4,-3],[15,9.5,3.2,1],[19.5,8.5,2.9,-1],[23,5.5,2.3,1],[27,3.4,1.7,0]],rock:[-18,38,3.4],mist:[-20,46]},{anchor:-.67,violet:1,depth:-12,satellites:9,peaks:[[-10,7,3,0],[-4,11.5,3.8,-1],[1,8,2.9,1.5],[5.5,8.5,2.8,-1],[9.5,5.2,2.2,1],[13.5,3.6,1.8,0]],rock:[-16,23,2.3],mist:[-18,32]},{anchor:1,violet:1,depth:0,satellites:12,peaks:[[12,12,4.8,-3],[4.5,14,4.4,0],[-3,20.5,5.2,-3],[-8,13,3.6,2],[-12.5,15,4.2,-1],[-15.5,10.5,3.2,1],[-17,9,3,2],[-21,6.2,2.5,-1],[-24.5,3.6,1.8,2]],rock:[-32,18,4.3],mist:[-40,20]}];function Ar(t){let s=new tt;for(let r in t){let[c,e]=t[r];s.setAttribute(r,new Ue(new Float32Array(c),e))}return s}function Gn(t,s,r,c,e,u){let R=new Q(c[0]-r[0],c[1]-r[1],c[2]-r[2]).cross(new Q(e[0]-r[0],e[1]-r[1],e[2]-r[2])).normalize(),T=R.x*((r[0]+c[0]+e[0])/3-u[0])+R.y*((r[1]+c[1]+e[1])/3-u[1])+R.z*((r[2]+c[2]+e[2])/3-u[2]),d=T<0?[r,e,c]:[r,c,e];T<0&&R.negate();for(let n of d)t.push(n[0],n[1],n[2]),s.push(R.x,R.y,R.z);return T<0}function si(t){let s=[],r=[],c=[],e=[],u=[],R=[],T=[],d=[];for(let x of Sr){let y=x.anchor<0?1:-1;for(let[I,F,N,M]of x.peaks){d.push({range:x,x:I,height:F,radius:N*.98,z:M,lean:(t()-.5)*.3,tilt:(t()-.5)*.12});for(let P=0;P<x.satellites;P++){let E=P%2?1:-1,f=.15+t()*.85,l=P%5===4,h=l?.42+t()*.34:.12+Math.pow(t(),1.8)*.55*(1.15-.45*f);d.push({range:x,x:I+E*f*N*1.7,height:F*h,radius:N*(.12+h*.46),z:M+(l?-1.5-t()*2:.8+t()*4.2),lean:E*f*(.2+t()*.5),tilt:(t()-.35)*.3})}}let a=x.peaks[0][0],b=x.peaks[x.peaks.length-1][0],p=Math.min(a,b)-2,H=Math.max(a,b)+3;for(let I=p;I<H;I+=1.6){let F=x.anchor<0?(I-p)/(H-p):(H-I)/(H-p),N=(3.2+t()*4.2)*(1-.6*Ne.smoothstep(F,.5,1));d.push({range:x,x:I+t()*y,height:N,radius:.45+t()*.75,z:3.5+t()*3,lean:(t()-.5)*.9,tilt:t()*.2})}}d.sort((x,y)=>y.z+y.range.depth-(x.z+x.range.depth));function n({range:x,x:y,height:a,radius:b,z:p,lean:H,tilt:I}){let F=t()<.7?6:5,N=t()*6.283,M=t(),P=x.anchor<0?y:-y,E=Ne.clamp(-(p+x.depth)*.028,0,.36)+.45*Ne.smoothstep(P,8,28)*(1-Ne.smoothstep(a,6,12)),f=a>7.5,l=.56+t()*.2,h=f?[-.12,l*.55,l]:[-.12,l],_=f?[1,.86+t()*.16,.6+t()*.22]:[1,.62+t()*.26],w=[];for(let K=0;K<F;K++)w.push(N+(K+(t()-.5)*.55)/F*6.283);let k=h.map((K,Y)=>w.map(j=>{let J=b*_[Y]*(.8+t()*.38),X=a*(K+(t()-.5)*(Y===h.length-1?.24:Y?.1:0)),U=j+(t()-.5)*.16;return[y+Math.cos(U)*J+H*X,X,p+Math.sin(U)*J*.8+I*X,t()]})),z=[y+H*a+(t()-.5)*b*.9,a,p+I*a+(t()-.5)*b*.6,.4+t()*.6],V=[y+H*a*.4,a*.4,p+I*a*.4],se=Math.floor(t()*F),Z=w.map((K,Y)=>Y%2?.05+t()*.28:.46+t()*.34);for(let K=0;K<F;K++)if(Math.sin((w[(se+K)%F]+w[(se+K+1)%F])/2)>.35){Z[(se+K)%F]=.98;break}function ie(K,Y,j,J,X){let U=s.length,q=Gn(s,r,K,Y,j,V),ce=q?[K,j,Y]:[K,Y,j],D=q&&X>0?3-X:X;for(let C=0;C<3;C++)c.push(x.anchor,x.depth),R.push(E),e.push(J,Ne.clamp(s[U+C*3+1]/a,0,1),x.violet,M),T.push(ce[C][3]),u.push(C===0||D===0?1:0,C===1||D===1?1:0,C===2||D===2?1:0)}for(let K=0;K<k.length-1;K++)for(let Y=0;Y<F;Y++){let j=(Y+1)%F,J=K&&Z[Y]>.9?.6:Z[Y];ie(k[K][Y],k[K][j],k[K+1][Y],J,0),ie(k[K][j],k[K+1][j],k[K+1][Y],J,1)}let re=k[k.length-1];for(let K=0;K<F;K++){let Y=Z[K]>.9?t()<.5?.96:.6:t()*.82;ie(re[K],re[(K+1)%F],z,Y,-1)}}return d.forEach(n),Ar({position:[s,3],normal:[r,3],anchor:[c,2],data:[e,4],bary:[u,3],haze:[R,1],grade:[T,1]})}function li(t){let s=[],r=[],c=[],e=[];for(let R of Sr){let p=function(H,I,F){let N=s.length;Gn(s,r,H,I,F,[(H[0]+I[0]+F[0])/3,-8,3]);for(let M=0;M<3;M++){c.push(R.anchor,R.depth);let P=[H,I,F].find(E=>E[0]===s[N+M*3]&&E[1]===s[N+M*3+1]);e.push(R.violet,P?P[3]:0)}},[T,d,n]=R.rock,x=Math.ceil((d-T)/1.5),y=[[],[],[],[]],a=.6,b=.6;for(let H=0;H<=x;H++){let I=T+H*(d-T)/x,F=R.anchor<0?H/x:1-H/x,N=1-Ne.smoothstep(F,.58,1);b=Ne.clamp(b+(t()-.5)*.55,0,1),a+=(b-a)*.6;let M=n*N*(.45+.7*a)*(H%2?1:.86)-.25*(1-N),P=()=>I+(t()-.5)*1.5*.7;y[0].push([P(),-.6,12.4+t(),0]),y[1].push([P(),M*(.3+t()*.3),10.2+t()*1.2,t()*.6]),y[2].push([P(),M,7.8+t()*1.2,1]),y[3].push([P(),-.6,4+t(),0])}for(let H=0;H<3;H++)for(let I=0;I<x;I++)p(y[H][I],y[H][I+1],y[H+1][I]),p(y[H][I+1],y[H+1][I+1],y[H+1][I])}return Ar({position:[s,3],normal:[r,3],anchor:[c,2],data:[e,2]})}function ci(){let t=[],s=[],r=[],c=[[6.6,-.3,5,.34],[11.4,-.5,2.8,.62],[14,-.6,2,.88]];for(let[e,u,R,T]of c)for(let d of Sr){let[n,x]=d.mist,y=d.depth<0?.75:1,a=e>12?7:e>9?3:0,b=n-a,p=x+a,H=[[b,u,0,0],[p,u,1,0],[p,R*y,1,1],[b,R*y,0,1]];for(let I of[0,1,2,0,2,3]){let[F,N,M,P]=H[I];t.push(F,N,e),s.push(d.anchor,d.depth),r.push(M,P,d.violet,T)}}return Ar({position:[t,3],anchor:[s,2],data:[r,4]})}function Pr(t,s=qo(11387)){let r=new _t;r.name="threedee-crystals";let c=Qo(s),e={uNoise:{value:c},uTime:{value:0},uHalf:{value:In},uScale:{value:1},uWater:{value:-2.55}};function u(b,p,H){return new rt(Object.assign({vertexShader:b,fragmentShader:p,uniforms:e},H))}let R=new Fe(si(s),u(ti,oi)),T=new Fe(li(s),u(ri,ni)),d=new Fe(ci(),u(ai,ii,{transparent:!0,depthWrite:!1,side:Dt}));d.renderOrder=-5;let n=[R,T,d];for(let b of n)b.frustumCulled=!1,r.add(b);let x=!1;function y(b,p){if(x||(e.uTime.value=b,!p||!(p.aspect>0)))return;let H=p.tanH*Hr;e.uHalf.value=H,e.uScale.value=Ne.clamp(H/In,.55,1.08),e.uWater.value=p.waterY}function a(){if(!x){x=!0,r.parent&&r.parent.remove(r);for(let b of n)b.geometry.dispose(),b.material.dispose();c.dispose()}}return{object:r,update:y,dispose:a}}var To=Math.PI*2,Ko=48,Xo=6,$o=4,jo=8,Nn=3.6,di=.005,Wn=2.8,Vn=`
void main() {
    gl_Position = vec4(position.xy, 0.0, 1.0);
}`,pi=`
precision highp float;
precision highp int;

uniform vec4 uArea;                 // half width, half depth, step x, step z
uniform vec3 uBase;                 // phases of the three base waves
uniform float uSwell;
uniform float uRingScale;
uniform float uMouseRound;
uniform vec4 uImpulses[${Ko}];       // x, z, radius, fade * strength
uniform int uImpulseCount;
uniform vec4 uRipples[${Xo}];         // x, z, age, strength
uniform int uRippleCount;
uniform vec4 uRobots[${$o}];           // x, z, wave influence, unused
uniform int uRobotCount;
uniform sampler2D uTextData;        // r mask alpha, g letter index
uniform float uLetterLift[${jo}];
uniform float uTextWeight;
uniform vec4 uMouse;                // x, z, weight, pressed
uniform vec2 uModePhase;            // mouse ring, vortex swirl
uniform float uVortex;

float softClip(float v, float limit) { return tanh(v / limit) * limit; }

void main() {
    ivec2 texel = ivec2(gl_FragCoord.xy);
    float x = -uArea.x + float(texel.x) * uArea.z;
    float z = -uArea.y + float(texel.y) * uArea.w;

    float height = sin(x * 0.46 + uBase.x) * 0.22 + sin(z * 0.68 - uBase.y) * 0.18
        + sin((x + z) * 0.32 + uBase.z) * 0.12;
    float energy = 0.0;
    float rings = 0.0;

    for (int i = 0; i < ${Ko}; i++) {
        if (i >= uImpulseCount) break;
        vec4 impulse = uImpulses[i];
        float d = length(vec2(x, z) - impulse.xy) - impulse.z;
        rings += softClip(sin(d * 3.65) * exp(-abs(d) * 0.78) * impulse.w, 0.72);
        energy += exp(-d * d * 3.2) * impulse.w;
    }
    height = (height + rings * uRingScale) * uSwell;

    if (uTextWeight > 0.001) {
        vec2 data = texelFetch(uTextData, texel, 0).rg;
        if (data.r > 0.02) {
            int letter = int(data.g * 255.0 + 0.5);
            height += smoothstep(0.04, 0.6, data.r) * uLetterLift[letter];
        }
    }

    if (uMouse.z > 0.001) {
        vec2 d = vec2(x, z) - uMouse.xy;
        float distSq = dot(d, d);
        float dist = sqrt(distSq);
        float push = exp(-distSq / (uMouse.w > 0.5 ? 3.4 : 2.5)) * (uMouse.w > 0.5 ? 1.15 : 0.7);
        float ring = sin(dist * 5.2 - uModePhase.x) * exp(-dist * 0.72) * 0.26;
        // without the pointed tip in the middle
        ring *= mix(1.0, 1.0 - exp(-distSq * 0.45), uMouseRound);
        height += (push + ring) * uMouse.z;
    }

    if (uVortex > 0.001) {
        float distSq = x * x + z * z;
        float dist = sqrt(distSq);
        float angle = distSq > 0.0 ? atan(z, x) : 0.0;
        float swirl = sin(dist * 1.6 - angle * 2.0 - uModePhase.y) * 0.36;
        float funnel = -0.9 * exp(-distSq / 1.4) + 0.45 * exp(-((dist - 3.2) * (dist - 3.2)) / 2.5);
        height += (swirl + funnel) * uVortex;
    }

    for (int i = 0; i < ${$o}; i++) {
        if (i >= uRobotCount) break;
        vec2 d = vec2(x, z) - uRobots[i].xy;
        float distSq = dot(d, d);
        if (distSq <= 6.25) height += -0.2 * exp(-distSq / 0.72) * uRobots[i].z;
    }

    float wake = 0.0;
    for (int i = 0; i < ${Xo}; i++) {
        if (i >= uRippleCount) break;
        vec4 ripple = uRipples[i];
        vec2 d = vec2(x, z) - ripple.xy;
        float distSq = dot(d, d);
        if (distSq > 3.24) continue;
        float delta = sqrt(distSq) - (0.18 + ripple.z * 1.25);
        float ridge = exp(-(delta * delta) / 0.72);
        float trail = exp(-((delta + 0.66) * (delta + 0.66)) / (0.72 * 1.8));
        float release = 1.0 - smoothstep(0.58, 1.0, ripple.z / ${Wn.toFixed(2)});
        float fade = smoothstep(0.0, 0.18, ripple.z) * release * release;
        wake += (ridge - trail * 0.32) * fade * ripple.w;
        energy += exp(-delta * delta * 9.0) * fade * ripple.w * 4.0 * (1.0 - smoothstep(2.0, 3.24, distSq));
    }
    height += softClip(wake, 0.18);

    gl_FragColor = vec4(height, 0.0, 0.0, min(energy, 2.0));
}`,ui=`
precision highp float;
uniform sampler2D uHeights;
uniform vec2 uStep;
void main() {
    ivec2 size = textureSize(uHeights, 0);
    ivec2 t = ivec2(gl_FragCoord.xy);
    ivec2 lo = max(t - 1, ivec2(0));
    ivec2 hi = min(t + 1, size - 1);
    vec4 centre = texelFetch(uHeights, t, 0);
    float dx = (texelFetch(uHeights, ivec2(hi.x, t.y), 0).r - texelFetch(uHeights, ivec2(lo.x, t.y), 0).r)
        / (float(hi.x - lo.x) * uStep.x);
    float dz = (texelFetch(uHeights, ivec2(t.x, hi.y), 0).r - texelFetch(uHeights, ivec2(t.x, lo.y), 0).r)
        / (float(hi.y - lo.y) * uStep.y);
    gl_FragColor = vec4(centre.r, dx, dz, centre.a);
}`,io=`
uniform sampler2D waterFieldMap;
uniform vec4 waterFieldInfo;        // half width, half depth, cols, rows
uniform float waterFieldSub;
float waterFieldHeight(vec2 p) {
    vec2 cell = clamp((p + waterFieldInfo.xy) / (2.0 * waterFieldInfo.xy) * waterFieldInfo.zw, vec2(0.0), waterFieldInfo.zw);
    vec2 base = min(floor(cell), waterFieldInfo.zw - 1.0);
    vec2 f = cell - base;
    int sub = int(waterFieldSub);
    ivec2 t = ivec2(base) * sub;
    float h10 = texelFetch(waterFieldMap, t + ivec2(sub, 0), 0).r;
    float h01 = texelFetch(waterFieldMap, t + ivec2(0, sub), 0).r;
    // the corner off the diagonal: the near one for the first triangle, the far one for the second
    bool far = f.x + f.y > 1.0;
    float corner = texelFetch(waterFieldMap, t + (far ? ivec2(sub, sub) : ivec2(0)), 0).r;
    vec2 g = far ? 1.0 - f : f;
    return corner + ((far ? h01 : h10) - corner) * g.x + ((far ? h10 : h01) - corner) * g.y;
}
`;function Ro(t,s,r){return t<s?s:t>r?r:t}function On(t,s,r){let c=Ro((r-t)/(s-t),0,1);return c*c*(3-2*c)}function Yo(t,s,r,c,e){let u=new dt(t,s,r,c,Bt);return u.unpackAlignment=1,u.magFilter=e?ot:xo,u.minFilter=e?Lt:xo,u.generateMipmaps=!!e,e&&(u.anisotropy=4),u.needsUpdate=!0,u}function kr(t,s,r){let c=t.extensions,e=c.has("EXT_color_buffer_float")||c.has("EXT_color_buffer_half_float"),u=e&&!(r>=2)?2:1,R=s.cols*u,T=s.rows*u,d=e?2:1,n=R*d+1,x=T*d+1,y=s.width/(n-1),a=s.depth/(x-1),b=Yo(new Uint8Array(n*x*2),n,x,gr),p=Yo(new Uint8Array(1),1,1,Eo),H=null,I=null,F=null,N=0,M=0,P=[],E=[],f=[];for(let m=0;m<Ko;m++)P.push(new Se);for(let m=0;m<Xo;m++)E.push(new Se);for(let m=0;m<$o;m++)f.push(new Se);let l={uArea:{value:new Se(s.width/2,s.depth/2,y,a)},uBase:{value:new Q},uSwell:{value:.5},uRingScale:{value:1},uMouseRound:{value:0},uImpulses:{value:P},uImpulseCount:{value:0},uRipples:{value:E},uRippleCount:{value:0},uRobots:{value:f},uRobotCount:{value:0},uTextData:{value:b},uLetterLift:{value:new Float32Array(jo)},uTextWeight:{value:0},uMouse:{value:new Se},uModePhase:{value:new Ke},uVortex:{value:0}},h={waterFieldMap:{value:null},waterFieldInfo:{value:new Se(s.width/2,s.depth/2,R,T)},waterFieldSub:{value:d},waterBase:l.uBase,waterSwell:l.uSwell,waterTime:{value:0},waterTextGlow:{value:p},waterTextArea:{value:new Se(11.2,24,-2.6,0)},waterJets:{value:[new Se,new Se]},waterModes:{value:new Se},waterMouse:l.uMouse},_=null,w=null,k=null,z=null,V=null,se=null,Z=null,ie=null,re=null,K=null;if(e){let m={type:pt,format:xt,depthBuffer:!1,stencilBuffer:!1,minFilter:xo,magFilter:xo};_=new It(n,x,m),w=new It(n,x,{...m,minFilter:ot,magFilter:ot}),k=new rt({uniforms:l,vertexShader:Vn,fragmentShader:pi,depthTest:!1,depthWrite:!1}),z=new rt({uniforms:{uHeights:{value:_.texture},uStep:{value:new Ke(y,a)}},vertexShader:Vn,fragmentShader:ui,depthTest:!1,depthWrite:!1}),se=new tt,se.setAttribute("position",new at([-1,-1,0,3,-1,0,-1,3,0],3)),V=new Fe(se,k),V.frustumCulled=!1,Z=new Rn(-1,1,1,-1,0,1),h.waterFieldMap.value=w.texture}else ie=new Float32Array(n*x*2),re=new Uint16Array(n*x*4),K=new dt(re,n,x,xt,pt),K.minFilter=K.magFilter=ot,K.needsUpdate=!0,h.waterFieldMap.value=K;let Y=!1;function j(m){let L=m.textMask;F=L.data,N=m.textArea?m.textArea.width:0,M=m.textArea?m.textArea.depth:0,H&&H.dispose(),I&&I.dispose();let S=new Uint8Array(n*x*2);for(let le=0;le<x;le++){let ve=-s.depth/2+le*a;for(let ne=0;ne<n;ne++){let ae=m.textSample(-s.width/2+ne*y,ve),A=(le*n+ne)*2;S[A]=Math.round(ae.alpha*255),S[A+1]=Ro(ae.letterIndex,0,jo-1)}}H=Yo(S,n,x,gr);let G=m.glowMask||L,te=new Uint8Array(G.width*G.height);for(let le=0;le<te.length;le++)te[le]=G.data[le*4+3];I=Yo(te,G.width,G.height,Eo,!0),l.uTextData.value=H,h.waterTextGlow.value=I}function J(m){let L=m.time||0;l.uBase.value.set(L*.72%To,L*.58%To,L*.42%To),l.uSwell.value=m.swell===void 0?.5:m.swell,h.waterTime.value=L;let S=0,G=m.impulses;if(G)for(let Te=0;Te<G.length&&S<Ko;Te++){let me=G[Te],xe=L-me.start;if(xe<0||xe>Nn)continue;let ze=Math.pow(1-xe/Nn,1.4);if(ze<di)continue;let Me=Math.tanh(me.strength/1.08)*1.08;P[S++].set(me.x,me.z,xe*3.05,ze*Me)}l.uImpulseCount.value=S,S=0;let te=m.ripples;if(te)for(let Te=0;Te<te.length&&S<Xo;Te++){let me=te[Te],xe=L-me.start;xe<0||xe>Wn||E[S++].set(me.x,me.z,xe,me.strength)}l.uRippleCount.value=S,S=0;let le=h.waterJets.value;le[0].z=le[1].z=0;let ve=m.bots;if(ve)for(let Te=0;Te<ve.length&&S<$o;Te++){let me=ve[Te]&&ve[Te].state;if(!me)continue;let xe=me.px||me.x,ze=me.pz||me.z,Me=Math.max(0,me.flightLift||0),Be=m.waveInfluence?m.waveInfluence(Me):1-On(.18,1.35,Me)*.86;f[S].set(xe,ze,Be,0),S<2&&ve[Te].loaded!==!1&&le[S].set(xe,ze,Ro((Be-.14)/.86,0,1),ve[Te].id==="red"?1:0),S++}l.uRobotCount.value=S;let ne=m.weights,ae=m.mouse,A=ne?Math.max(0,ne.text):0,W=ne?Math.max(0,ne.vortex):0,we=ne&&ae&&ae.active?Math.max(0,ne.mouse):0;h.waterModes.value.set(A,we,ne?Math.max(0,ne.colour):0,W);let he=ne?Ro(1-A-Math.max(0,ne.mouse)-Math.max(0,ne.colour)-W,0,1):0,Re=m.ringScale===void 0?1:m.ringScale,He=m.stormScale===void 0?1:m.stormScale;if(l.uRingScale.value=Re+(He-Re)*he,l.uMouseRound.value=m.mouseRound?1:0,l.uVortex.value=W,l.uMouse.value.set(ae?ae.x:0,ae?ae.z:0,we,ae&&ae.down?1:0),l.uModePhase.value.set(L*8.4%To,L*5.5%To),l.uTextWeight.value=0,h.waterTextArea.value.w=0,A<=.001||!m.textMask||!m.textSample)return;let ye=m.textArea;(F!==m.textMask.data||ye&&(ye.width!==N||ye.depth!==M))&&j(m),l.uTextWeight.value=A,ye?h.waterTextArea.value.set(ye.width,ye.depth,ye.centreZ,A):h.waterTextArea.value.w=A;let Ye=l.uLetterLift.value,De=m.textRelief===void 0?.07:m.textRelief,ct=m.letters;for(let Te=0;Te<jo;Te++){if(!ct||Te>=ct.length){Ye[Te]=0;continue}let me=Math.max(0,(m.textElapsed||0)-ct[Te].delay),xe=On(0,1.4,me),ze=Math.sin(Ro(me/1.45,0,1)*Math.PI)*Math.exp(-me*.9)*.34,Me=.9+Math.sin(L*.9+Te*.7)*.08;Ye[Te]=(xe*De+ze*.2)*Me*A}}function X(m,L){let S=l.uBase.value;return(Math.sin(m*.46+S.x)*.22+Math.sin(L*.68-S.y)*.18+Math.sin((m+L)*.32+S.z)*.12)*l.uSwell.value}function U(m){let L=l.uImpulseCount.value;for(let G=0;G<x;G++){let te=-s.depth/2+G*a;for(let le=0;le<n;le++){let ve=-s.width/2+le*y,ne=G*n+le;ie[ne*2]=m.heightAt?m.heightAt(ve,te):X(ve,te);let ae=0;for(let A=0;A<L;A++){let W=ve-P[A].x,we=te-P[A].y,he=Math.sqrt(W*W+we*we)-P[A].z;he<1.5&&he>-1.5&&(ae+=Math.exp(-he*he*3.2)*P[A].w)}ie[ne*2+1]=Math.min(ae,2)}}let S=Yt.toHalfFloat;for(let G=0;G<x;G++){let te=Math.max(0,G-1),le=Math.min(x-1,G+1);for(let ve=0;ve<n;ve++){let ne=Math.max(0,ve-1),ae=Math.min(n-1,ve+1),A=G*n+ve;re[A*4]=S(ie[A*2]),re[A*4+1]=S((ie[(G*n+ae)*2]-ie[(G*n+ne)*2])/((ae-ne)*y)),re[A*4+2]=S((ie[(le*n+ve)*2]-ie[(te*n+ve)*2])/((le-te)*a)),re[A*4+3]=S(ie[A*2+1])}}K.needsUpdate=!0}function q(m){if(Y||!m)return;if(J(m),!e){U(m);return}let L=t.getRenderTarget();V.material=k,t.setRenderTarget(_),t.render(V,Z),V.material=z,t.setRenderTarget(w),t.render(V,Z),t.setRenderTarget(L)}function ce(){if(Y||!e)return[];let m=t.getRenderTarget();t.setRenderTarget(_);let L=[k,z].map(function(S){return V.material=S,t.compileAsync(V,Z)});return t.setRenderTarget(m),L}function D(){if(Y)return null;let m=e?new Uint16Array(n*x*4):re;e&&t.readRenderTargetPixels(w,0,0,n,x,m);let L=new Float32Array(m.length);for(let S=0;S<m.length;S++)L[S]=Yt.fromHalfFloat(m[S]);return{data:L,width:n,height:x,sub:d,cols:R,rows:T}}function C(){if(!Y){Y=!0;for(let m of[_,w,k,z,se,K,H,I,b,p])m&&m.dispose()}}return{get texture(){return Y?null:h.waterFieldMap.value},uniforms:h,cols:R,rows:T,sub:d,width:s.width,depth:s.depth,mode:e?"gpu":"cpu",update:q,compile:ce,readback:D,dispose:C}}var qn=-5.3,zr=-2.55,Zo=49,Jo=29,jt=[.15,.35,.65,1.1,1.8,2.7,4,6,9,14,21,32,50,80,130,220,400,700,1e3],hi=[.15,.35,.65,1.1,1.8,2.7,4,6,9,16,30],Qn=`
vec2 swellTrain(vec2 p, vec2 dir, float length_, float speed, float steep, float warp) {
    float k = 6.2831853 / length_;
    float a = dot(p, dir) * k - waterTime * speed + warp;
    return dir * exp(1.8 * (sin(a) - 1.0)) * cos(a) * 1.8 * steep;
}
vec3 waterSwellAt(vec2 p) {
    vec4 weather = textureLod(waterRipples, p * 0.061 + waterDrift[1].zw, 1.0);
    float warp = weather.a * 7.0;
    return vec3(swellTrain(p, vec2(0.309, 0.951), 2.30, 1.5, 0.082, warp)
        + swellTrain(p, vec2(-0.574, 0.819), 1.45, 1.9, 0.048, -warp * 1.3)
        + swellTrain(p, vec2(0.819, 0.574), 3.40, 1.2, 0.058, warp * 0.7), weather.b);
}
`,fi=`
${io}
uniform sampler2D waterRipples;
uniform vec4 waterDrift[2];
uniform float waterTime;
#ifndef WATER_SKIRT
varying vec3 vSwell;
#endif
uniform mat4 waterMirrorMatrix;
varying vec4 vMirror;
${Qn}
uniform vec3 waterBase;
uniform float waterSwell;
varying vec2 vGrid;
varying vec3 vWaterWorld;
varying vec4 vWaterClip;
#ifdef WATER_SKIRT
varying vec3 vSkirt;            // slope x, slope z, ring energy
#endif
float waterHeight;
vec2 waterSlope;

void waterSurface(vec2 p) {
#ifdef WATER_SKIRT
    vec2 q = clamp(p, -waterFieldInfo.xy, waterFieldInfo.xy);
    float outside = length(p - q);
    float fade = 1.0 - smoothstep(6.0, 34.0, outside);
    float blend = smoothstep(0.0, 2.5, outside);
    vec3 phase = vec3(p.x * 0.46 + waterBase.x, p.y * 0.68 - waterBase.y, (p.x + p.y) * 0.32 + waterBase.z);
    float base = (sin(phase.x) * 0.22 + sin(phase.y) * 0.18 + sin(phase.z) * 0.12) * waterSwell * fade;
    vec2 baseSlope = vec2(cos(phase.x) * 0.1012 + cos(phase.z) * 0.0384,
        cos(phase.y) * 0.1224 + cos(phase.z) * 0.0384) * waterSwell * fade;
    vec2 size = vec2(textureSize(waterFieldMap, 0));
    vec4 edge = textureLod(waterFieldMap, ((q + waterFieldInfo.xy) / (2.0 * waterFieldInfo.xy) * (size - 1.0) + 0.5) / size, 0.0);
    waterHeight = mix(waterFieldHeight(q), base, blend);
    waterSlope = mix(edge.gb, baseSlope, blend);
    vSkirt = vec3(waterSlope, edge.a * (1.0 - blend));
#else
    ivec2 cell = ivec2(floor((p + waterFieldInfo.xy) / (2.0 * waterFieldInfo.xy) * waterFieldInfo.zw + 0.5));
    vec4 field = texelFetch(waterFieldMap, cell * int(waterFieldSub), 0);
    waterHeight = field.r;
    waterSlope = field.gb;
    vSwell = waterSwellAt(p);
#endif
}
`,mi=`
uniform sampler2D waterFieldMap;
uniform vec4 waterFieldInfo;
uniform vec4 waterModes;            // text, mouse, colour, vortex
uniform vec4 waterMouse;
uniform vec4 waterJets[2];          // x, z, strength, red
uniform float waterTime, waterFlicker;
uniform sampler2D waterRipples;     // rg slope, b height, a noise (tiles)
uniform vec4 waterDrift[2];         // scroll offsets of the three ripple layers and the gusts
uniform sampler2D waterTextGlow;
uniform vec4 waterTextArea;         // width, depth, centre z, weight
uniform sampler2D waterTintMap;
uniform sampler2D waterMirror, waterMirrorDepth;
uniform mat4 waterMirrorInverse;
varying vec4 vMirror;
uniform float waterMirrorOn;
varying vec2 vGrid;
varying vec3 vWaterWorld;
varying vec4 vWaterClip;
#ifdef WATER_SKIRT
varying vec3 vSkirt;
${Qn}
#else
varying vec3 vSwell;
#endif

vec3 waterN;                        // world normal of this pixel
vec2 waterRipple;                   // fine slopes alone
vec2 waterSwellSlope;
vec2 waterBroad;                    // the slopes that may move the mirror picture
float waterSteep;
vec2 waterLie;                      // slope of the drawn surface
float waterEnergy;
float waterHeightHere;

const mat2 RIPPLE_A = mat2(0.940, 0.342, -0.342, 0.940);
const mat2 RIPPLE_B = mat2(-0.500, 0.866, -0.866, -0.500);
const mat2 RIPPLE_C = mat2(0.309, -0.951, 0.951, 0.309);

// slopes in world axes of one rotated and scrolling layer of the ripple tile
vec2 rippleLayer(mat2 turn, vec2 p, float size, vec2 drift) {
    vec2 s = texture2D(waterRipples, turn * p / size + drift).rg * 2.0 - 1.0;
    return s * turn;
}

void waterNormalSetup() {
    vec2 p = vGrid;
#ifdef WATER_SKIRT
    vec2 slope = vSkirt.xy;
    waterEnergy = vSkirt.z;
#else
    vec2 size = vec2(textureSize(waterFieldMap, 0));
    vec4 field = texture2D(waterFieldMap, ((p + waterFieldInfo.xy) / (2.0 * waterFieldInfo.xy) * (size - 1.0) + 0.5) / size);
    vec2 slope = field.gb;
    waterEnergy = field.a;
#endif
    waterLie = slope;
    waterHeightHere = vWaterWorld.y - (${zr.toFixed(2)});
    // steep faces show no fine grain: it only reads as specks there
    waterSteep = dot(slope, slope);
    float grain = 1.0 / (1.0 + 2.5 * waterSteep);
#ifdef WATER_SKIRT
    vec3 swell = waterSwellAt(p);
#else
    vec3 swell = vSwell;
#endif
    float wind = (0.45 + 1.1 * smoothstep(0.3, 0.72, swell.z)) * grain;
    // the swell fades out before its shortest wave gets close to a pixel
    waterSwellSlope = swell.xy * (1.0 - smoothstep(0.12, 0.40, fwidth(p.y)));
    vec2 broad = rippleLayer(RIPPLE_A, p, 8.3, waterDrift[0].xy) * 0.085 * grain
        + rippleLayer(RIPPLE_B, p, 3.1, waterDrift[0].zw) * 0.052 * wind;
    vec2 r = broad + rippleLayer(RIPPLE_C, p, 1.13, waterDrift[1].xy) * 0.028 * wind + waterSwellSlope;
    waterBroad = slope + waterSwellSlope + broad;
    // rings ruffle the surface, jets blow it up
    float churn = waterEnergy * 0.5;
    for (int i = 0; i < 2; i++) {
        vec2 d = p - waterJets[i].xy;
        churn += exp(-dot(d, d) * 2.6) * waterJets[i].z;
    }
    if (churn > 0.03) {
        vec2 s = textureLod(waterRipples, RIPPLE_A * p / 1.1 + waterDrift[1].xy * 7.0, 1.0).rg * 2.0 - 1.0;
        r += s * RIPPLE_A * 0.055 * min(churn, 1.0) * grain;
    }
    waterRipple = r;
    // steep faces are lit as if a little flatter
    slope = slope / (1.0 + 0.25 * waterSteep) + r;
    waterN = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 view = normalize(cameraPosition - vWaterWorld);
    // fine waves may not turn a pixel away from the eye
    waterN = normalize(waterN + view * max(0.0, 0.045 - dot(waterN, view)) * 1.5);
}

// 1 where the mirror camera sees something close to the water: a robot, a mine, not the sky or the far ranges.
float mirrorNear(vec2 uv) {
    float depth = textureLod(waterMirrorDepth, uv, 0.0).x;
    if (depth >= 0.99999) return 0.0;
    vec4 hit = waterMirrorInverse * vec4(uv, depth, 1.0);
    return 1.0 - smoothstep(12.0, 30.0, distance(vWaterWorld, hit.xyz / hit.w));
}

// What the mirror shows along the reflected ray; \`near\` goes to 1 where that is something close by.
vec3 mirrorColour(vec3 view, out float near) {
    near = 0.0;
    vec3 fallback = vec3(0.0034, 0.0100, 0.0300);
    if (waterMirrorOn < 0.5) return fallback;
    vec2 flat0 = vMirror.xy / vMirror.w;
    float dist = distance(cameraPosition, vWaterWorld);
    float closeBy = 1.0 - smoothstep(12.0, 26.0, dist);
    // waves throw the picture mostly up and down; far water is calm again, so that the horizon closes like a mirror
    float calm = (1.0 - smoothstep(14.0, 90.0, dist)) * (1.0 - 0.55 * closeBy);
    vec2 uv = flat0 + clamp(waterBroad * vec2(0.055, 0.34) * calm, vec2(-0.012, -0.070), vec2(0.012, 0.070));
    // the picture of close things breaks into horizontal ribbons: slices pushed sideways, dark water between
    float phase = vWaterWorld.z * 15.0 + waterSwellSlope.x * 14.0 + sin(vWaterWorld.x * 2.3) * 1.4 - waterTime * 2.2;
    float sharp = closeBy * (1.0 - smoothstep(0.7, 2.0, fwidth(phase)));
    uv.x += sin(phase) * 0.0045 * sharp;
    float ribbon = 1.0 - 0.72 * sharp * smoothstep(0.15, 0.85, sin(phase * 0.63 + 1.7));
    float lod = clamp(0.5 + log2(1.0 + dist * 0.12), 0.0, 3.5);
    vec3 colour = textureLod(waterMirror, uv, lod).rgb;
    if (closeBy > 0.0) near = mirrorNear(uv);
    // rays that leave the mirrored picture see the open sky, without a smeared last row
    float outside = max(smoothstep(0.955, 1.0, uv.y), 1.0 - smoothstep(0.0, 0.045, uv.y));
    colour = mix(colour, fallback, outside);
    // bright far things are compressed, so that the crystals do not turn the sea into a lamp; glows that write
    // no depth (flames) are held back harder
    float peak = max(colour.r, max(colour.g, colour.b));
    colour /= 1.0 + (1.1 - 0.75 * near) * peak + (1.0 - near) * 2.0 * max(0.0, peak - 0.35) * closeBy;
    return min(colour * ribbon, vec3(6.0));
}

float gridAxis(float coord, out float halo) {
    float width = max(fwidth(coord), 1e-4);
    float px = abs(fract(coord - 0.5) - 0.5) / width;
    float visible = 1.0 - smoothstep(0.11, 0.36, width);
    float soft = max(0.0, 1.0 - px * px * 0.05);
    halo = soft * soft * visible;
    return clamp(1.12 - px, 0.0, 1.0) * visible;
}

vec3 waterShade(vec3 lightSpecular, vec3 lightDiffuse, float shadow) {
    vec2 p = vGrid;
    vec3 view = normalize(cameraPosition - vWaterWorld);
    float dist = distance(cameraPosition, vWaterWorld);
    float ndv = clamp(dot(waterN, view), 0.0, 1.0);
    float across = vWaterClip.x / vWaterClip.w;
    // the middle stays calm: chat text stands there
    float side = smoothstep(0.16, 0.74, abs(across));
    float violet = smoothstep(-2.6, 3.4, vWaterWorld.x);

    float near;
    vec3 mirror = mirrorColour(view, near);
    float fresnel = 0.035 + 0.965 * pow(1.0 - ndv, 4.2);
    // things close by keep a readable reflection also where the eye looks steeply down
    fresnel = max(fresnel, 0.56 * near);

    // deep body with light scattered in the crests
    vec3 deep = vec3(0.0010, 0.0036, 0.0105);
    vec3 scatter = mix(vec3(0.0000, 0.0150, 0.0240), vec3(0.0085, 0.0045, 0.0300), violet);
    float crest = smoothstep(-0.12, 0.34, waterHeightHere);
    float facing = clamp(dot(waterRipple, view.xz) * -3.5 + 0.45, 0.0, 1.0);
    vec3 body = deep + scatter * crest * (0.25 + 0.75 * facing);
    body *= 0.45 + 0.55 * shadow;
    // the bright crystals would turn the sea into a lamp: the far mirror is held back, near things are not
    vec3 colour = mix(body, mirror * (0.72 + 0.28 * shadow) * vec3(0.90, 0.97, 1.06) * mix(0.62, 1.2, near), fresnel);
    // thin cold light on the faces of the small waves, so that the dark water keeps its drawing
    float edge = smoothstep(0.030, 0.105, -waterRipple.y + waterRipple.x * 0.35);
    float soft = 1.0 - smoothstep(9.0, 34.0, dist);
    colour += mix(vec3(0.0040, 0.0300, 0.0520), vec3(0.0210, 0.0110, 0.0660), violet) * edge * edge
        * soft * (0.55 + 0.75 * crest) * (0.7 + 0.5 * side) / (1.0 + 2.0 * waterSteep);

    // glitter of the two crystal ranges
    if (side > 0.0 && dist < 70.0) {
        vec3 ray = reflect(-view, waterN);
        vec3 off = ray - vec3(across < 0.0 ? -0.565 : 0.565, 0.150, -0.811);
        float sparkle = (1.0 - smoothstep(18.0, 70.0, dist)) / (1.0 + 8.0 * waterSteep);
        colour += (across < 0.0 ? vec3(0.03, 0.55, 0.60) : vec3(0.34, 0.12, 0.70))
            * exp(-dot(off, off * vec3(40.0, 420.0, 20.0))) * sparkle * side;
    }

    // flashes and jets glint on the small waves; compressed, or the glints draw contour lines around the lamp
    colour += lightSpecular * 0.22 / (1.0 + 1.6 * max(lightSpecular.r, max(lightSpecular.g, lightSpecular.b))) + lightDiffuse;

    // mode colours lie in the water and take over the grid
    vec4 tint = vec4(0.0);
    if (waterModes.z + waterModes.w > 0.001) {
        vec2 tintSize = vec2(${Zo}.0, ${Jo}.0);
        vec2 uv = ((p + waterFieldInfo.xy) / (2.0 * waterFieldInfo.xy) * (tintSize - 1.0) + 0.5) / tintSize;
        tint = textureLod(waterTintMap, uv, 0.0);
        colour = mix(colour, colour * 0.5 + tint.rgb * (0.016 + 0.040 * side) * (0.45 + 0.55 * facing), tint.a);
    }

    // grid lines on the surface, bent a little by the fine waves
    vec2 coord = p * 2.0 + waterRipple * 0.16 + waterSwellSlope * 1.5;
    float haloX, haloZ;
    float lineX = gridAxis(coord.x, haloX);
    float lineZ = gridAxis(coord.y, haloZ);
    float line = max(lineX, lineZ * 0.85);
    float halo = max(haloX, haloZ * 0.8);
    vec3 gridColour = mix(vec3(0.010, 0.500, 0.720), vec3(0.330, 0.110, 0.860), violet);
    gridColour = mix(gridColour, tint.rgb, tint.a * 0.9);
    gridColour = mix(gridColour, vec3(1.0, 0.03, 0.09), waterFlicker);
    // the lines glint unevenly, like something lying in moving water
    float glint = textureLod(waterRipples, p * 0.23 + waterDrift[1].zw * 3.0, 1.0).a;
    // waves and passing rings light the lines, but never far above their calm brightness
    float ring = min(waterEnergy, 1.0) * exp(-max(dist - 8.0, 0.0) * 0.08);
    float lift = min((0.80 + 0.35 * crest) * (1.0 + 0.40 * ring), 1.30);
    float strength = (0.065 + 0.45 * side) * lift * (0.45 + 1.1 * glint * glint)
        * mix(0.55, 1.0, smoothstep(3.5, 9.5, dist)) * exp(-max(dist - 5.0, 0.0) * 0.085)
        * (1.0 + 0.9 * tint.a + 0.8 * waterFlicker);
    float grid = (line * 0.82 + halo * 0.07) * strength * (0.5 + 0.5 * shadow);
    colour += gridColour * grid;
    colour += gridColour * ring * 0.0045;

    // a soft pale crest where several rings meet, on the tops alone: rings can lift the energy over a whole
    // stretch of sea, and noise patches there read as camouflage
    float foam = smoothstep(1.4, 2.6, waterEnergy) * smoothstep(0.05, 0.22, waterHeightHere) * 0.14;
    // jets: the light of the nozzle on the water, its broken streak towards the eye and the white dent
    for (int i = 0; i < 2; i++) {
        float power = waterJets[i].z;
        vec2 d = p - waterJets[i].xy;
        if (power <= 0.0 || abs(d.x) > 1.0 || d.y < -0.9 || d.y > 2.8) continue;
        vec3 jet = mix(vec3(0.02, 0.50, 0.78), vec3(1.10, 0.28, 0.030), waterJets[i].w);
        float r2 = dot(d, d);
        float rough = waterRipple.x * 3.0 - waterRipple.y * 9.0;
        float boil = max(0.0, 1.0 - r2 * 9.0) * clamp(0.6 + rough, 0.0, 1.0);
        float run = d.y > 0.0 ? d.y * d.y * 0.45 : d.y * d.y * 6.0;
        float streak = exp(-d.x * d.x * 13.0 - run) * smoothstep(-0.35, 0.75, 0.2 + rough);
        foam = max(foam, boil * power * 0.6);
        colour += jet * (streak * 0.36 + max(0.0, 1.0 - r2) * 0.05 + boil * 0.28) * power;
    }
    colour = mix(colour, vec3(0.17, 0.33, 0.46) * (0.55 + 0.45 * shadow), clamp(foam, 0.0, 1.0) * 0.6);

    if (waterMouse.z > 0.001) {
        vec2 d = p - waterMouse.xy;
        colour += vec3(0.02, 0.20, 0.34) * exp(-dot(d, d) * 1.4) * waterMouse.z * (0.35 + 0.65 * line);
    }

    // the AURA GO letters: a block of water that stands up, lit on its edges. No derivative and no implicit mip
    // level inside the branch, or D3D runs it for every pixel of every mode.
    vec2 footprint = fwidth(p) / waterTextArea.xy;
    if (waterTextArea.w > 0.001) {
        // partly pinned to the calm level, so that passing waves bend the word without tearing it
        float level = ${(zr+.11).toFixed(2)};
        vec3 ray = vWaterWorld - cameraPosition;
        vec3 pinned = cameraPosition + ray * ((level - cameraPosition.y) / min(ray.y, -0.01));
        // only a little: on a high crest the eye would otherwise see far rows of the word smeared into a bar
        vec2 slip = pinned.xz - vec2(0.0, ${qn.toFixed(2)}) - p;
        vec2 q = p + clamp(slip * 0.7, vec2(-0.25, -0.40), vec2(0.25, 0.40));
        vec2 uv = vec2(q.x / waterTextArea.x + 0.5, (q.y - waterTextArea.z) / waterTextArea.y + 0.5);
        if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
            // mask texels per pixel pick the level, the same number is the width of the anti-aliased edge
            vec2 size = vec2(textureSize(waterTextGlow, 0));
            float texels = max(footprint.x * size.x, footprint.y * size.y);
            float level0 = clamp(log2(max(texels, 1.0)) - 0.5, 0.0, 3.0);
            float a = textureLod(waterTextGlow, uv, level0).r;
            float w = clamp(texels * 0.09, 0.02, 0.22);   // 2w stays under 0.5: no rim where the mask is empty
            float fill = smoothstep(0.5 - w, 0.5 + w, a);
            // towards the far left, in the units of the letters
            vec2 away = vec2(-0.030, -0.115) * (waterTextArea.x / 9.0) / waterTextArea.xy;
            float farSide = textureLod(waterTextGlow, uv + away, level0).r;
            float nearSide = textureLod(waterTextGlow, uv - away, level0).r;
            float lit = fill * (1.0 - smoothstep(0.35, 0.65, farSide));
            float shaded = fill * (1.0 - smoothstep(0.35, 0.65, nearSide));
            // the front wall below the near edges makes the block
            float wall = (1.0 - fill) * smoothstep(0.35, 0.65, textureLod(waterTextGlow, uv + away * 1.9, level0).r);
            float rim = 1.0 - smoothstep(w * 0.6, w * 2.0, abs(a - 0.5));
            float aura = textureLod(waterTextGlow, uv, 4.5).r;
            vec3 glow = mix(vec3(0.012, 0.50, 0.70), vec3(0.28, 0.17, 0.86), smoothstep(0.34, 0.70, uv.x));
            float swim = 0.8 + 0.4 * facing;
            vec3 face = glow * (0.100 + 0.070 * smoothstep(-0.5, 0.5, -waterRipple.y * 9.0)) + colour * 0.25;
            face += glow * (lit * 0.45 * swim) + vec3(0.05, 0.09, 0.11) * lit;
            face *= 1.0 - 0.45 * shaded;
            vec3 letters = mix(colour, glow * 0.022 + colour * 0.3, wall);
            letters = mix(letters, face, fill) + glow * (rim * 0.40 * swim + aura * aura * 0.035 * (1.0 - fill));
            colour = mix(colour, letters, waterTextArea.w);
        }
    }

    // far away everything sinks into the haze of the horizon
    vec3 haze = vec3(0.0075, 0.0235, 0.0520) + mix(vec3(0.0, 0.0055, 0.0055), vec3(0.0038, 0.0005, 0.0083), violet);
    return mix(colour, haze, smoothstep(45.0, 420.0, dist));
}
`,wi=`
vec3 waterGlint = vec3(0.0);
vec3 waterWash = vec3(0.0);
#if NUM_POINT_LIGHTS > 0
    vec3 waterEye = normalize(vViewPosition);
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
        if ( pointLights[ i ].color.r + pointLights[ i ].color.g + pointLights[ i ].color.b > 0.001 ) {
            vec3 toLight = pointLights[ i ].position + vViewPosition;
            float range = length( toLight );
            vec3 l = toLight / range;
            vec3 radiance = pointLights[ i ].color * getDistanceAttenuation( range, pointLights[ i ].distance, pointLights[ i ].decay );
            waterGlint += radiance * pow( saturate( dot( normal, normalize( l + waterEye ) ) ), 90.0 );
            waterWash += radiance * saturate( dot( normal, l ) );
        }
    }
    #pragma unroll_loop_end
#endif
`,vi=`
vec2 waterToA = vGrid - waterJets[ 0 ].xy - vec2( 0.25, -0.1 ), waterToB = vGrid - waterJets[ 1 ].xy - vec2( 0.25, -0.1 );
float waterLit = 1.0 - 0.45 * ( max( 0.0, 1.0 - dot( waterToA, waterToA ) * 1.6 ) + max( 0.0, 1.0 - dot( waterToB, waterToB ) * 1.6 ) );
vec3 outgoingLight = waterShade( waterGlint, waterWash * vec3( 0.0008, 0.0020, 0.0042 ), waterLit );
#include <opaque_fragment>
`;function xi(){let s=31281,r=()=>(s=Math.imul(s,1664525)+1013904223|0,(s>>>0)/4294967296),c=new Float32Array(256*256),e=new Float32Array(256*256),u=new Float32Array(256),R=new Float32Array(256),T=new Float32Array(256),d=new Float32Array(256);function n(E,f,l,h,_,w){for(let k=0;k<f;k++){let z=l*Math.pow(h/l,r()),V=r()*Math.PI*2,se=Math.round(Math.cos(V)*z),Z=Math.round(Math.sin(V)*z);if(!se&&!Z)continue;let ie=Math.pow(Math.hypot(se,Z),-_),re=r()*Math.PI*2;for(let K=0;K<256;K++){let Y=Math.PI*2*K/256;u[K]=Math.cos(Y*se),R[K]=Math.sin(Y*se),T[K]=Math.cos(Y*Z+re),d[K]=Math.sin(Y*Z+re)}for(let K=0;K<256;K++)for(let Y=0;Y<256;Y++){let j=R[Y]*T[K]+u[Y]*d[K];E[K*256+Y]+=ie*(w?1-Math.sqrt(j*j*.96+.04)*1.35:j)}}}n(c,26,3,11,1.35,!0),n(c,40,11,34,1.55,!1),n(e,48,3,18,.9,!1);let x=new Float32Array(256*256),y=new Float32Array(256*256),a=0,b=1/0,p=-1/0,H=1/0,I=-1/0;for(let E=0;E<256;E++)for(let f=0;f<256;f++){let l=E*256+f;x[l]=c[E*256+(f+1)%256]-c[E*256+(f+256-1)%256],y[l]=c[(E+1)%256*256+f]-c[(E+256-1)%256*256+f],a+=x[l]*x[l]+y[l]*y[l],b=Math.min(b,c[l]),p=Math.max(p,c[l]),H=Math.min(H,e[l]),I=Math.max(I,e[l])}let F=.42/Math.sqrt(a/(256*256*2)),N=new Uint8Array(256*256*4),M=E=>Math.max(0,Math.min(255,Math.round(E*255)));for(let E=0;E<256*256;E++)N[E*4]=M(x[E]*F*.5+.5),N[E*4+1]=M(y[E]*F*.5+.5),N[E*4+2]=M((c[E]-b)/(p-b)),N[E*4+3]=M((e[E]-H)/(I-H));let P=new dt(N,256,256,xt,Bt);return P.wrapS=P.wrapT=ao,P.magFilter=ot,P.minFilter=Lt,P.generateMipmaps=!0,P.anisotropy=2,P.needsUpdate=!0,P}function Un(t,s,r){let c=new Float32Array(t.length*s.length*3);for(let T=0;T<s.length;T++)for(let d=0;d<t.length;d++){let n=(T*t.length+d)*3;c[n]=t[d],c[n+2]=s[T]}let e=[];for(let T=s.length-2;T>=0;T--)for(let d=0;d<t.length-1;d++){if(r&&!r(d,T))continue;let n=T*t.length+d,x=n+t.length;e.push(n,x,n+1,x,x+1,n+1)}let u=new tt;u.setAttribute("position",new Ue(c,3));let R=new Float32Array(c.length);for(let T=1;T<R.length;T+=3)R[T]=1;return u.setAttribute("normal",new Ue(R,3)),u.setIndex(e),u}function Cr(t,s){let r=t.width/2,c=t.depth/2,e=s.cols,u=s.rows,R=[],T=[];for(let w=0;w<=e;w++)R.push(-r+t.width*w/e);for(let w=0;w<=u;w++)T.push(-c+t.depth*w/u);let d=[...jt.map(w=>-r-w).reverse(),...R,...jt.map(w=>r+w)],n=[...jt.map(w=>-c-w).reverse(),...T,...hi.map(w=>c+w)],x=Un(R,T),y=Un(d,n,(w,k)=>w<jt.length||w>=jt.length+e||k<jt.length||k>=jt.length+u),a=xi(),b=new Uint16Array(Zo*Jo*4),p=new dt(b,Zo,Jo,xt,pt);p.magFilter=p.minFilter=ot,p.needsUpdate=!0;let H=new dt(new Uint8Array(4),1,1);H.needsUpdate=!0;let I=new qe,F=null,N=Object.assign({},s.uniforms,{waterRipples:{value:a},waterDrift:{value:[new Se,new Se]},waterFlicker:{value:0},waterTintMap:{value:p},waterMirror:{value:H},waterMirrorDepth:{value:H},waterMirrorMatrix:{value:new qe},waterMirrorInverse:{value:I},waterMirrorOn:{value:0}});function M(w){let k=new Oo;return k.fog=!1,k.defines=w?{STANDARD:"",WATER_SKIRT:""}:{STANDARD:""},k.onBeforeCompile=z=>{Object.assign(z.uniforms,N),z.vertexShader=fi+z.vertexShader.replace("#include <beginnormal_vertex>",`waterSurface(position.xz);
vec3 objectNormal = normalize(vec3(-waterSlope.x, 1.0, -waterSlope.y));`).replace("#include <begin_vertex>",`vec3 transformed = vec3(position.x, waterHeight, position.z);
vGrid = position.xz;
vWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
vMirror = waterMirrorMatrix * vec4(vWaterWorld, 1.0);`).replace("#include <fog_vertex>",`#include <fog_vertex>
vWaterClip = gl_Position;`),z.fragmentShader=z.fragmentShader.replace("#include <clipping_planes_pars_fragment>",`#include <clipping_planes_pars_fragment>
`+mi).replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
waterNormalSetup();
normal = normalize((viewMatrix * vec4(waterN, 0.0)).xyz);`).replace("#include <opaque_fragment>","");let V=z.fragmentShader.indexOf("#include <lights_physical_fragment>"),se=z.fragmentShader.indexOf("#include <tonemapping_fragment>");z.fragmentShader=z.fragmentShader.slice(0,V)+wi+vi+z.fragmentShader.slice(se)},k.customProgramCacheKey=()=>w?"threedee-water-skirt":"threedee-water",k}let P=M(!1),E=M(!0),f=new Fe(x,P);f.name="threedee-water";let l=new Fe(y,E);l.name="threedee-water-skirt";for(let w of[f,l])w.position.set(0,zr,qn),w.frustumCulled=!1,w.renderOrder=1;f.onBeforeRender=h;function h(){let w=s.uniforms.waterTime.value,[k,z]=N.waterDrift.value;k.set(w*.011%1,w*.017%1,w*-.029%1,w*.022%1),z.set(w*.041%1,w*-.053%1,w*.0045%1,w*.0031%1),F&&I.copy(F).invert()}let _=!1;return{mesh:f,skirt:l,uniforms:N,setTint(w){if(_)return;let k=Yt.toHalfFloat;for(let z=0;z<b.length;z++)b[z]=w?k(w[z]):0;p.needsUpdate=!0},tintCols:Zo,tintRows:Jo,setFlicker(w){N.waterFlicker.value=w>0?Math.min(1,w):0},setReflection(w,k,z){F=k||null,N.waterMirrorOn.value=w&&k&&z?1:0,N.waterMirror.value=w||H,N.waterMirrorDepth.value=z||H,k&&(N.waterMirrorMatrix.value=k)},dispose(){if(!_){_=!0,f.parent&&f.parent.remove(f),l.parent&&l.parent.remove(l);for(let w of[x,y,P,E,a,p,H])w.dispose()}}}}function Ei(t,s){let r=t.onBeforeCompile;t.onBeforeCompile=(c,e)=>{r&&r.call(t,c,e),c.uniforms.waterFieldMap=s.uniforms.waterFieldMap,c.uniforms.waterFieldInfo=s.uniforms.waterFieldInfo,c.uniforms.waterFieldSub=s.uniforms.waterFieldSub;let u=c.vertexShader;u.includes("#include <begin_vertex>")?u=u.replace("#include <begin_vertex>",`#include <begin_vertex>
transformed.y += waterFieldHeight(position.xz);`):(u=u.replace(/\bposition\b/g,"liftedPosition").replace(/void\s+main\s*\(\s*\)\s*\{/,`void main() {
liftedPosition = position;
liftedPosition.y += waterFieldHeight(position.xz);`),u=`vec3 liftedPosition;
`+u),c.vertexShader=io+u},t.customProgramCacheKey=()=>"threedee-on-water",t.needsUpdate=!0}var Fr=[.5,.33,.25],Yn=[4,0,0],gi=5e-4;function Dr(t){let s=N(t),r=new wn(16,16,Fn),c=new It(16,16,{type:pt,format:xt,minFilter:Lt,magFilter:ot,generateMipmaps:!0,samples:Yn[s],depthTexture:r}),e=new Wo,u=new qe,R=new qe,T=new Ke,d=new Q,n=new Q,x=new Q,y=new Q(0,1,0),a=new qe,b=new bn,p=new Se,H=new Se,I=!1,F=!1;function N(l){return Math.max(0,Math.min(Fr.length-1,l|0))}function M(l){let h=N(l);I||h===s||(s=h,c.samples=Yn[s],c.dispose())}function P(l,h){d.setFromMatrixPosition(l.matrixWorld),a.extractRotation(l.matrixWorld),n.copy(d),n.y=2*h-d.y,x.set(0,0,-1).applyMatrix4(a).add(d),x.y=2*h-x.y,e.position.copy(n),e.up.set(0,1,0).applyMatrix4(a),e.up.y=-e.up.y,e.lookAt(x),e.near=l.near,e.far=l.far,e.updateMatrixWorld(),e.projectionMatrix.copy(l.projectionMatrix),b.setFromNormalAndCoplanarPoint(y,x.set(0,h,0)),b.applyMatrix4(e.matrixWorldInverse),p.set(b.normal.x,b.normal.y,b.normal.z,b.constant);let _=e.projectionMatrix.elements;H.x=(Math.sign(p.x)+_[8])/_[0],H.y=(Math.sign(p.y)+_[9])/_[5],H.z=-1,H.w=(1+_[10])/_[14],p.multiplyScalar(2/p.dot(H)),_[2]=p.x,_[6]=p.y,_[10]=p.z+1-gi,_[14]=p.w,e.projectionMatrixInverse.copy(e.projectionMatrix).invert()}function E(l,h,_,w){if(I)return;if(!F){F=!0;let Z=l.extensions;!Z.has("EXT_color_buffer_float")&&!Z.has("EXT_color_buffer_half_float")&&(c.texture.type=Bt,c.dispose())}if(_.updateMatrixWorld(),_.matrixWorld.elements[13]<=w)return;l.getDrawingBufferSize(T);let k=Math.max(2,Math.round(T.x*Fr[s])),z=Math.max(2,Math.round(T.y*Fr[s]));(c.width!==k||c.height!==z)&&c.setSize(k,z),P(_,w),u.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),u.multiply(e.projectionMatrix).multiply(e.matrixWorldInverse),R.copy(u).invert();let V=l.getRenderTarget(),se=l.shadowMap.autoUpdate;l.shadowMap.autoUpdate=!1,l.setRenderTarget(c),l.render(h,e),l.setRenderTarget(V),l.shadowMap.autoUpdate=se}function f(){I||(I=!0,c.dispose(),r.dispose())}return{texture:c.texture,depth:r,matrix:u,inverse:R,target:c,camera:e,setTier:M,render:E,dispose:f}}var ft=Object.freeze([Object.freeze({name:"high",dpr:1.5,msaa:4,reflection:.5,bloom:5,bloomStep:2}),Object.freeze({name:"medium",dpr:1,msaa:2,reflection:.33,bloom:3,bloomStep:4}),Object.freeze({name:"low",dpr:.75,msaa:0,reflection:.25,bloom:3,bloomStep:4})]),Et=[[0,1.5],[0,1.25],[0,1],[1,1],[1,.85],[2,.75]],yi=4e3,jn=1500,Ti=16.7,Ri=33.4;function _r(t=0,s=0){let r=Math.max(0,Et.findIndex(F=>F[0]===s)),c=Math.max(r,Et.findIndex(F=>F[0]===t)),e=2,u=-jn,R=0,T=0,d=0,n=0,x=0,y=!1,a=!1,b=!1;function p(F){u=-F,R=0,T=0,d=0,n=0}function H(F){let[N,M]=Et[c];for(let P=c+F;P>=r&&P<Et.length;P+=F)if(!(Et[P][0]===N&&Math.min(e,Et[P][1])===Math.min(e,M)))return F>0&&y&&(a=!0),y=F<0,c=P,x=0,Et[P][0];return null}function I(F,N,M){if(b)return null;if(M)return p(500),null;if(!(N>0)||N>250||(u+=N,u<0)||(R++,T+=N,F>0&&(d+=F,n++),u<yi||R<20))return null;let P=Et[c][0]===2?Ri:Ti,E=T/R,f=n>R/4?d/n:null,l=f===null?E>P*1.3:f>P*.9||E>P*1.3&&f>P*.35;x=(f===null?E<P*1.04:f<P*.45&&E<P*1.1)?x+1:0,p(0);let _=null;return l?_=H(1):!a&&x>=(f===null?8:3)&&(_=H(-1)),_!==null&&p(jn),_}return{sample:I,setDeviceRatio(F){e=F>0?F:1},get tier(){return Et[c][0]},get dpr(){return Et[c][1]},dispose(){b=!0}}}function Lr(t){let s=t&&t.getExtension("EXT_disjoint_timer_query_webgl2"),r=[],c=[],e=null,u=!1;if(s)for(let R=0;R<4;R++)r.push(t.createQuery());return{begin(){u||e||!r.length||(e=r.pop(),t.beginQuery(s.TIME_ELAPSED_EXT,e))},end(){u||!e||(t.endQuery(s.TIME_ELAPSED_EXT),c.push(e),e=null)},read(){let R=null;for(;!u&&c.length&&t.getQueryParameter(c[0],t.QUERY_RESULT_AVAILABLE);){let T=c.shift();t.getParameter(s.GPU_DISJOINT_EXT)||(R=t.getQueryParameter(T,t.QUERY_RESULT)/1e6),r.push(T)}return R},dispose(){if(!u){u=!0,e&&(t.endQuery(s.TIME_ELAPSED_EXT),r.push(e),e=null);for(let R of r.concat(c))t.deleteQuery(R);r.length=c.length=0}}}}var bi=`
out vec2 vUv;
void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`,Hi=`
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uSpread;
in vec2 vUv;
out vec4 outColor;
vec3 sum = vec3(0.0);
float total = 0.0;
void tap(float x, float y) {
    vec3 c = clamp(texture(uMap, vUv + uTexel * vec2(x, y) * uSpread).rgb, 0.0, 24.0);
    float w = 1.0 / (1.0 + max(c.r, max(c.g, c.b)));
    sum += c * w;
    total += w;
}
void main() {
    tap(-1.0, -1.0); tap(1.0, -1.0); tap(-1.0, 1.0); tap(1.0, 1.0);
    vec3 color = sum / total;
    float peak = max(color.r, max(color.g, color.b));
    float knee = clamp(peak - 0.82, 0.0, 0.36);
    color *= max(knee * knee / 0.72, peak - 1.0) / max(peak, 1e-4);
    outColor = vec4(color, 1.0);
}
`,Mi=`
uniform sampler2D uMap;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;

vec3 tap(float x, float y) { return texture(uMap, vUv + uTexel * vec2(x, y)).rgb; }

void main() {
    vec3 a = tap(-2.0, 2.0), b = tap(0.0, 2.0), c = tap(2.0, 2.0);
    vec3 d = tap(-2.0, 0.0), e = tap(0.0, 0.0), f = tap(2.0, 0.0);
    vec3 g = tap(-2.0, -2.0), h = tap(0.0, -2.0), i = tap(2.0, -2.0);
    vec3 j = tap(-1.0, 1.0), k = tap(1.0, 1.0), l = tap(-1.0, -1.0), m = tap(1.0, -1.0);
    vec3 color = (j + k + l + m) * 0.125;
    color += ((a + b + d + e) + (b + c + e + f) + (d + e + g + h) + (e + f + h + i)) * 0.03125;
    outColor = vec4(color, 1.0);
}
`,Si=`
uniform sampler2D uMap;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
vec3 tap(float x, float y) { return texture(uMap, vUv + uTexel * vec2(x, y)).rgb; }
void main() {
    vec3 c = tap(0.0, 0.0) * 4.0;
    c += (tap(1.0, 0.0) + tap(-1.0, 0.0) + tap(0.0, 1.0) + tap(0.0, -1.0)) * 2.0;
    c += tap(1.0, 1.0) + tap(-1.0, 1.0) + tap(1.0, -1.0) + tap(-1.0, -1.0);
    outColor = vec4(c / 16.0 * 0.86, 1.0);
}
`,Ai=`
uniform sampler2D uScene, uBloom;
uniform float uStrength;
in vec2 vUv;
out vec4 outColor;

// Linear up to the shoulder, so dark and mid colours stay as authored; above it the brightest channel is
// compressed and the hue is kept. Only far above 1.0 a colour drifts towards white.
vec3 shoulder(vec3 c) {
    const float START = 0.74;
    float peak = max(c.r, max(c.g, c.b));
    if (peak <= START) return c;
    float d = 1.0 - START;
    float mapped = 1.0 - d * d / (peak + d - START);
    c *= mapped / peak;
    float white = 1.0 - 1.0 / (0.16 * (peak - mapped) + 1.0);
    return mix(c, vec3(mapped), white);
}
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

void main() {
    vec3 color = texture(uScene, vUv).rgb + texture(uBloom, vUv).rgb * uStrength;

    // the middle, where the chat text stands, is calmer and darker; bright things keep more of their light
    float across = 1.0 - smoothstep(0.21, 0.40, abs(vUv.x - 0.5));
    float upright = smoothstep(0.02, 0.22, vUv.y) * (1.0 - smoothstep(0.84, 1.0, vUv.y));
    float peak = max(color.r, max(color.g, color.b));
    color *= 1.0 - 0.30 * across * upright * (1.0 - 0.6 * smoothstep(0.5, 1.6, peak));
    vec2 v = (vUv - 0.5) * vec2(0.92, 1.0);
    color *= 1.0 - 0.26 * smoothstep(0.38, 0.78, length(v));

    color = toSrgb(clamp(shoulder(max(color, 0.0)), 0.0, 1.0));
    // triangular dither of one output step against banding in the dark gradients
    float noise = hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 71.7) - 1.0;
    outColor = vec4(color + noise / 255.0, 1.0);
}
`,Kn=.2;function Br(t,s){let r=ft[s]||ft[0],c=new Ke,e=new It(1,1,{type:pt,samples:r.msaa,depthBuffer:!0,stencilBuffer:!1,resolveDepthBuffer:!1}),u=[];for(let h=0;h<6;h++)u.push(new It(1,1,{type:pt,depthBuffer:!1}));let R=new tt;R.setAttribute("position",new Ue(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3));function T(h,_,w){return new rt(Object.assign({glslVersion:xn,vertexShader:bi,fragmentShader:h,uniforms:_,depthTest:!1,depthWrite:!1},w))}let d=T(Hi,{uMap:{value:null},uTexel:{value:new Ke},uSpread:{value:1}}),n=T(Mi,{uMap:{value:null},uTexel:{value:new Ke}}),x=T(Si,{uMap:{value:null},uTexel:{value:new Ke}},{transparent:!0,blending:Mt,blendSrc:ht,blendDst:ht}),y=T(Ai,{uScene:{value:e.texture},uBloom:{value:u[0].texture},uStrength:{value:Kn}}),a=new Fe(R,y);a.frustumCulled=!1;let b=new mn,p=0,H=0,I=!1;function F(){if(I)return;t.getDrawingBufferSize(c);let h=Math.max(1,c.x),_=Math.max(1,c.y);h===p&&_===H||(p=h,H=_,e.setSize(h,_),N())}function N(){let h=p/r.bloomStep,_=H/r.bloomStep;for(let w=0;w<u.length;w++)u[w].setSize(Math.max(1,Math.floor(h)),Math.max(1,Math.floor(_))),h/=2,_/=2}function M(h,_){a.material=h,t.setRenderTarget(_),t.render(a,b)}function P(h){let _=ft[h]||ft[0];if(!(I||_===r)){_.msaa!==r.msaa&&(e.samples=_.msaa,e.dispose());for(let w=_.bloom;w<u.length;w++)u[w].dispose();r=_,N()}}function E(){let h=t.getRenderTarget(),_=[d,n,x,y].map(function(w){return a.material=w,t.setRenderTarget(w===y?null:u[0]),t.compileAsync(a,b)});return t.setRenderTarget(h),_}function f(){if(I)return;let h=t.autoClear,_=t.getRenderTarget(),w=r.bloom;t.autoClear=!1,d.uniforms.uMap.value=e.texture,d.uniforms.uTexel.value.set(1/p,1/H),d.uniforms.uSpread.value=r.bloomStep===2?.75:1,M(d,u[0]);for(let k=1;k<w;k++)n.uniforms.uMap.value=u[k-1].texture,n.uniforms.uTexel.value.set(1/u[k-1].width,1/u[k-1].height),M(n,u[k]);for(let k=w-1;k>0;k--)x.uniforms.uMap.value=u[k].texture,x.uniforms.uTexel.value.set(1/u[k].width,1/u[k].height),M(x,u[k-1]);y.uniforms.uStrength.value=Kn*4/(w+.5),M(y,null),t.setRenderTarget(_),t.autoClear=h}function l(){if(!I){I=!0,e.dispose();for(let h of u)h.dispose();R.dispose(),d.dispose(),n.dispose(),x.dispose(),y.dispose()}}return F(),{target:e,setSize:F,setTier:P,compile:E,render:f,dispose:l}}var Xn=329750,Pi=6,ki=1126216;function zi(t){let s=t.canvas,r=t.grid,c=Math.max(0,Math.min(ft.length-1,t.tier===void 0?1:t.tier)),e=t.tier!==void 0,u=Math.max(1,t.width),R=Math.max(1,t.height),T=t.dpr||1,d=new Dn({canvas:s,alpha:!1,antialias:!1,powerPreference:"high-performance",failIfMajorPerformanceCaveat:!t.allowSoftware}),n=ft[c].dpr;d.setPixelRatio(Math.min(T,n)),d.setSize(u,R,!1),d.setClearColor(Xn,1),"outputColorSpace"in d&&(d.outputColorSpace=An),d.info.autoReset=!1;let x=new Pn;x.background=new Pe(Xn),x.fog=new vn(ki,.022);let y=new Wo(44,u/R,.1,1e3),a=br(c),b=Pr(c),p=kr(d,r,c),H=Cr(r,p),I=Dr(c),F=Br(d,c),N=_r(c),M=Lr(d.getContext());N.setDeviceRatio(T);for(let j of[a.object,b.object,H.skirt,H.mesh])j&&x.add(j);H.setReflection(I.texture,I.matrix,I.depth);let P=[H.mesh,H.skirt],E={calls:0,triangles:0,geometries:0,textures:0,programs:0,frameMs:0,gpuMs:null,tier:c},f=new Set,l=new WeakSet,h=!1;function _(j,J,X){u=Math.max(1,j),R=Math.max(1,J),T=X||T,N.setDeviceRatio(T),d.setPixelRatio(Math.min(T,n)),d.setSize(u,R,!1),F.setSize(u,R,d.getPixelRatio())}function w(j,J){let X=Math.max(0,Math.min(ft.length-1,j|0)),U=J>0?J:ft[X].dpr;X===c&&U===n||(n=U,X!==c&&(c=X,E.tier=c,F.setTier(c),I.setTier(c)),_(u,R,T))}function k(j,J){if(j)for(let X=0;X<j.length;X++)j[X]&&(j[X].visible=J)}function z(j){if(h)return;let J=performance.now();d.info.reset(),M.begin(),a.update(j.t,j.mood),b.update(j.t,j.mood),j.water&&p.update(j.water),k(j.reflectionHidden,!1),k(P,!1),I.render(d,x,y,j.planeY),k(P,!0),k(j.reflectionHidden,!0),F.target?(d.setRenderTarget(F.target),d.render(x,y),d.setRenderTarget(null),F.render(j.mood)):d.render(x,y),M.end(),E.calls=d.info.render.calls,E.triangles=d.info.render.triangles,E.frameMs+=(performance.now()-J-E.frameMs)*.05;let X=M.read();if(X!==null&&(E.gpuMs=X),e)return;let U=N.sample(X,j.frameMs,j.hold);U!=null&&w(U,N.dpr)}function V(){if(h||!d.compileAsync)return Promise.resolve();let j=p.compile().concat(F.compile());return F.target&&d.setRenderTarget(F.target),j.push(d.compileAsync(x,y)),d.setRenderTarget(null),x.traverse(se),Promise.all(j)}function se(j){if(j.material)for(let J of[].concat(j.material)){for(let X of Object.values(J))Z(X);for(let X of Object.values(J.uniforms||{}))Z(X&&X.value)}}function Z(j){j&&j.isTexture&&j.image&&!j.isRenderTargetTexture&&!j.isDepthTexture&&f.add(j)}function ie(){let j=performance.now()+Pi;for(;!h;){if(!re())return!1;if(performance.now()>=j)return!0}return!1}function re(){for(let J of f)return f.delete(J),d.initTexture(J),!0;let j=d.info.programs||[];if(!j.every(J=>J.isReady()))return!1;for(let J of j)if(!l.has(J))return l.add(J),J.getUniforms(),!0;return!1}function K(){return E.geometries=d.info.memory.geometries,E.textures=d.info.memory.textures,E.programs=d.info.programs?d.info.programs.length:0,E}function Y(j){if(!h){h=!0,f.clear(),M.dispose(j),N.dispose();for(let J of[a,b,H,p,I,F])J.dispose(j);d.renderLists&&d.renderLists.dispose()}}return{renderer:d,scene:x,camera:y,water:H,field:p,reflection:I,post:F,setSize:_,setTier:w,render:z,compile:V,prepare:ie,stats:K,dispose:Y,get tier(){return c}}}var Ae=Object.freeze({fov:44,horizon:.35,waterY:-2.55,height:2.05,z:2.5,nearDepth:4.1,farDepth:10.5,whiteDepth:6.8,redDepth:5.1,whiteNdc:.69,redNdc:.75,whiteMaxX:3.5,redMaxX:3.1,maxRaise:1.7,maxBack:5}),er=Math.tan(Ne.degToRad(Ae.fov)/2),tr=Math.atan((1-2*Ae.horizon)*er),df=Math.tan(tr),Ir=Math.tan(Ne.degToRad(Ae.fov)/2-tr);function Ci(t,s,r){return t<s?s:t>r?r:t}function Fi(t){let s=new Q,r={x:0,y:0,visible:!1},c=new Q,e={white:{x:-3.3,z:Ae.z-Ae.whiteDepth},red:{x:2.3,z:Ae.z-Ae.redDepth}},u={aspect:16/9,tanH:er*16/9,tanV:er,pitch:tr},R=0,T=0,d=0,n=!1;t.fov=Ae.fov;function x(F){u.aspect=F>0?F:16/9,u.tanH=er*u.aspect,t.aspect=u.aspect,t.updateProjectionMatrix();let N=Ci((1.5-u.aspect)/.75,0,1),M=Ae.whiteDepth+3.2*N,P=Ae.redDepth+3.4*N,E=Ae.whiteNdc+.07*N,f=Ae.redNdc+.01*N;e.white.x=-Math.min(E*u.tanH*M,Ae.whiteMaxX),e.white.z=Ae.z-M,e.red.x=Math.min(f*u.tanH*P,Ae.redMaxX),e.red.z=Ae.z-P}function y(F,N){d+=F;let M=N?(Math.random()-.5)*N:0,P=N?(Math.random()-.5)*N*.6:0,E=Math.sin(d*.2)*.12+M,f=Ae.waterY+Ae.height+R+Math.sin(d*.17)*.05+P,l=Ae.z+T;t.position.set(E,f,l),t.rotation.set(-tr,0,0),t.updateMatrixWorld()}function a(F,N,M){if(n)return;let P=0,E=0,f=Ae.waterY+Ae.height;if(N)for(let l=0;l<N.length;l++){let h=N[l];if(!h||!h.active)continue;let _=Math.max(1,Ae.z-h.z),w=h.y+h.height*.9-f-_*Ir;w>0&&(P=Math.max(P,w*.45),E=Math.max(E,w*.55/Ir));let k=(Math.abs(h.x)+h.radius*.6)/(u.tanH*.98)-_;E=Math.max(E,k)}P=Math.min(Ae.maxRaise,P),E=Math.min(Ae.maxBack,E),F>0&&(R+=(P-R)*(1-Math.exp(-F*(P>R?3.6:1.1))),T+=(E-T)*(1-Math.exp(-F*(E>T?3.6:1.1)))),y(F,M||0)}function b(F){return s.copy(F).project(t),r.x=s.x,r.y=s.y,r.visible=s.z<1&&Math.abs(s.x)<=1.1&&Math.abs(s.y)<=1.1,r}function p(F){return t.position.y+Math.max(1,t.position.z-F)*Ir*.82}function H(){return c.set(t.position.x,t.position.y-1.1,t.position.z-1.6)}function I(F,N){return u.tanH*Math.max(1,Ae.z-F)*(N===void 0?.88:N)}return x(t.aspect),y(0,0),{update:a,toScreen:b,ceiling:p,chatPoint:H,setAspect:x,halfWidth:I,layout:e,view:u,nearZ:Ae.z-Ae.nearDepth,farZ:Ae.z-Ae.farDepth,get raise(){return R},get back(){return T},dispose(){n=!0}}}var Di=1.1,Gr={white:["root","torso","head","antenna1","antenna2","upper_arm_l","forearm_l","hand_l","upper_arm_r","forearm_r","hand_r"],red:["root","pelvis","torso","head","antenna1","shoulder_l","upper_arm_l","forearm_l","hand_l","shoulder_r","upper_arm_r","forearm_r","hand_r","thigh_l","shin_l","foot_l","thigh_r","shin_r","foot_r"]},_i=`
uniform float uDissolve;
uniform vec3 uDissolveColor;
varying vec3 vDissolvePos;
float tdDissolveNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n = dot(i, vec3(1.0, 57.0, 113.0));
    vec4 a = fract(sin(vec4(n, n + 1.0, n + 57.0, n + 58.0)) * 43758.5453);
    vec4 b = fract(sin(vec4(n + 113.0, n + 114.0, n + 170.0, n + 171.0)) * 43758.5453);
    vec4 m = mix(a, b, f.z);
    vec2 k = mix(m.xz, m.yw, f.x);
    return mix(k.x, k.y, f.y);
}
`;function $n(t,s){let r=t.onBeforeCompile,c=t.customProgramCacheKey;t.onBeforeCompile=function(e,u){r&&r.call(this,e,u),e.uniforms.uDissolve=s.uDissolve,e.uniforms.uDissolveColor=s.uDissolveColor,e.vertexShader=e.vertexShader.replace("#include <common>",`#include <common>
varying vec3 vDissolvePos;`).replace("#include <begin_vertex>",`#include <begin_vertex>
vDissolvePos = position;`),e.fragmentShader=e.fragmentShader.replace("#include <common>",`#include <common>
`+_i).replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
if (uDissolve > 0.001) {
    float tdN = tdDissolveNoise(vDissolvePos * 21.0) * 0.72 + tdDissolveNoise(vDissolvePos * 67.0) * 0.28;
    float tdEdge = tdN - uDissolve * 1.08 + 0.04;
    if (tdEdge < 0.0) discard;
    totalEmissiveRadiance += uDissolveColor * (1.0 - smoothstep(0.0, 0.09, tdEdge)) * 4.0;
}`)},t.customProgramCacheKey=function(){return(c?c.call(this):"")+"|tdDissolve"}}function Li(t){let s=new Vo;return Oo.prototype.copy.call(s,t),s.defines={STANDARD:"",PHYSICAL:""},s.clearcoat=.7,s.clearcoatRoughness=.14,s.envMapIntensity=1,s}function Bi(t){return!!(t.emissiveMap||t.emissive&&t.emissive.r+t.emissive.g+t.emissive.b>.01)}function Nr(t,s={}){let r=s.id||"white",c=r==="red"?"red":"white",e=s.size||1,u=t&&(t.scene||t.scenes&&t.scenes[0]);if(!u)throw new Error("[ThreeDee robots] "+r+": the GLB holds no scene");let R=new Map,T=[],d=null;if(u.traverse(A=>{let W=R.get(A.name);A.name&&(!W||A.isBone&&!W.isBone)&&R.set(A.name,A),A.isSkinnedMesh&&T.push(A)}),d=R.get("visor")||null,d&&!d.isMesh){let A=d;d=null,A.traverse(W=>{!d&&W.isMesh&&(d=W)})}let n=[];for(let A of Gr[c])R.has(A)||n.push("bone "+A);for(let A of["muzzle_l","muzzle_r","chest_lamp"])R.has(A)||n.push("empty "+A);let x=[];for(let[A,W]of R)A.startsWith("jet_")&&!W.isMesh&&x.push(W);x.length||n.push("empty jet_*"),d||n.push("mesh visor");let y=T.filter(A=>A!==d);if(y.length||n.push("a skinned mesh"),n.length)throw new Error("[ThreeDee robots] "+r+": the model does not meet the rig contract, missing: "+n.join(", "));let a=y[0];for(let A of y)A.geometry.attributes.position.count>a.geometry.attributes.position.count&&(a=A);u.updateWorldMatrix(!0,!0);let b=new qe().copy(u.matrixWorld).invert(),p=new ke,H=new Q,I=new Q,F=new qe;u.matrixWorld.decompose(H,p,I);let N=p.clone().invert();function M(A,W,we){F.multiplyMatrices(b,A.matrixWorld),W.setFromMatrixPosition(F),A.getWorldQuaternion(we).premultiply(N)}let P=[],E=new Map,f=new Set(Gr[c].map(A=>R.get(A)));u.traverse(A=>{if(!f.has(A))return;let W=A.parent;for(;W&&W!==u&&!f.has(W);)W=W.parent;let we=new Q,he=new ke;M(A,we,he);let Re=new ke,He=new Q;M(A.parent,He,Re);let ye={name:A.name,bone:A,index:P.length,parent:f.has(W)?E.get(W.name).index:-1,rest:we,restQ:he,invParentRest:Re.invert(),restLocalQ:A.quaternion.clone(),restLocalPos:A.position.clone(),points:null,normals:null,sources:null,box:new vo,modelBox:new vo};P.push(ye),E.set(A.name,ye)});let l=E.get("root"),h=new qe().multiplyMatrices(b,l.bone.parent.matrixWorld).invert(),_=P.map(()=>({p:[],n:[],s:[]})),w=new Q,k=new Q,z=new qe;for(let A=0;A<y.length;A++){let W=y[A],we=W.geometry,he=we.attributes.position,Re=we.attributes.normal,He=we.attributes.skinIndex,ye=we.attributes.skinWeight,Ye=W.skeleton.bones,De=Ye.map((me,xe)=>new qe().multiplyMatrices(W.skeleton.boneInverses[xe],W.bindMatrix)),ct=Ye.map(me=>{let xe=me;for(;xe&&!E.has(xe.name);)xe=xe.parent;return xe?E.get(xe.name).index:l.index}),Te=new Uint16Array(he.count);for(let me=0;me<he.count;me++){let xe=He.getX(me),ze=ye.getX(me);ye.getY(me)>ze&&(xe=He.getY(me),ze=ye.getY(me)),ye.getZ(me)>ze&&(xe=He.getZ(me),ze=ye.getZ(me)),ye.getW(me)>ze&&(xe=He.getW(me)),Te[me]=xe;let Me=ct[xe],Be=P[Me];z.copy(De[xe]),w.fromBufferAttribute(he,me).applyMatrix4(z),_[Me].p.push(w.x,w.y,w.z),Be.box.expandByPoint(w),Re&&(k.fromBufferAttribute(Re,me).transformDirection(z),_[Me].n.push(k.x,k.y,k.z)),_[Me].s.push(A,me),F.multiplyMatrices(b,Be.bone.matrixWorld),w.applyMatrix4(F),Be.modelBox.expandByPoint(w)}W.userData.dominantBone=Te,W.frustumCulled=!1,W.castShadow=!0,W.receiveShadow=!0}for(let A=0;A<P.length;A++)P[A].points=new Float32Array(_[A].p),P[A].normals=new Float32Array(_[A].n),P[A].sources=new Uint32Array(_[A].s);let V={uDissolve:{value:0},uDissolveColor:{value:new Pe(c==="red"?16726861:3663615)}},se=[],Z=[],ie=new Map,re=A=>{let W=ie.get(A);if(W)return W;if(W=Li(A),Bi(W)){W.emissiveMap&&W.emissive.setRGB(1,1,1);let we=Di*(A.emissiveIntensity>0?A.emissiveIntensity:1);W.emissiveIntensity=we,Z.push({material:W,base:we})}return $n(W,V),ie.set(A,W),se.push(W),A.dispose(),W};for(let A of y)A.material=Array.isArray(A.material)?A.material.map(re):re(A.material);d.frustumCulled=!1;let K=new ke;M(d,H,K),d.userData.toModel=K,d.userData.dissolve=V;let Y={l:R.get("muzzle_l"),r:R.get("muzzle_r")},j={l:new Q,r:new Q},J={l:new Q,r:new Q},X={l:new Q,r:new Q},U={l:0,r:0};for(let A of["l","r"]){let W=new ke;M(Y[A],J[A],W);let we=J[A].clone().sub(E.get("forearm_"+A).rest).normalize();X[A].set(0,0,1).applyQuaternion(W),U[A]=X[A].angleTo(we)*180/Math.PI,U[A]>12&&X[A].copy(we),j[A].copy(X[A]).applyQuaternion(W.invert())}let q=R.get("chest_lamp"),ce={};for(let A of P)ce[A.name]=A.bone;let D=new qe,C=new Q,m=new Q,L=new qe;function S(A,W,we){let he=-1/0,Re=1/0;for(let He=0;He<3;He++){let ye=W.getComponent(He),Ye=we.getComponent(He),De=A.min.getComponent(He),ct=A.max.getComponent(He);if(Math.abs(Ye)<1e-9){if(ye<De||ye>ct)return-1;continue}let Te=(De-ye)/Ye,me=(ct-ye)/Ye;if(Te>me){let xe=Te;Te=me,me=xe}Te>he&&(he=Te),me<Re&&(Re=me)}return he>Re||Re<0?-1:Math.max(he,0)}function G(A,W){u.updateWorldMatrix(!0,!0);let we=1/0,he=null;for(let Me=0;Me<P.length;Me++){let Be=P[Me];if(!Be.points.length||Be.name.startsWith("antenna"))continue;D.copy(Be.bone.matrixWorld).invert(),C.copy(A).applyMatrix4(D),m.copy(A).add(W).applyMatrix4(D).sub(C);let Je=S(Be.box,C,m);Je>=0&&Je<we&&(we=Je,he=Be)}if(!he)return null;L.copy(he.bone.matrixWorld).invert(),C.copy(A).applyMatrix4(L),m.copy(A).add(W).applyMatrix4(L).sub(C);let Re=m.length();m.divideScalar(Re);let He=he.points,ye=he.normals,Ye=.035*.035,De=-1,ct=1/0,Te=-1,me=1/0;for(let Me=0;Me<He.length;Me+=3){let Be=He[Me]-C.x,Je=He[Me+1]-C.y,Nt=He[Me+2]-C.z;if((ye.length?ye[Me]*m.x+ye[Me+1]*m.y+ye[Me+2]*m.z:-1)>-.05)continue;let vt=Be*m.x+Je*m.y+Nt*m.z,yt=Be*Be+Je*Je+Nt*Nt-vt*vt;yt<Ye&&vt<ct&&(ct=vt,De=Me),yt<me&&(me=yt,Te=Me)}De<0&&(De=Te);let xe={position:new Q,normal:new Q,bone:he.bone,bindPoint:new Q,mesh:null};if(De<0){xe.position.copy(W).multiplyScalar(we).add(A),xe.normal.copy(W).normalize().negate(),xe.mesh=a,xe.bindPoint.copy(xe.position).applyMatrix4(L);let Me=a.skeleton.bones.indexOf(he.bone);return Me>=0&&(F.multiplyMatrices(a.skeleton.boneInverses[Me],a.bindMatrix).invert(),xe.bindPoint.applyMatrix4(F)),xe}xe.position.set(He[De],He[De+1],He[De+2]).applyMatrix4(he.bone.matrixWorld),ye.length?xe.normal.set(ye[De],ye[De+1],ye[De+2]).transformDirection(he.bone.matrixWorld):xe.normal.copy(W).normalize().negate();let ze=De/3*2;return xe.mesh=y[he.sources[ze]],xe.bindPoint.fromBufferAttribute(xe.mesh.geometry.attributes.position,he.sources[ze+1]),xe}function te(A,W,we){let he=A==="l"?"l":"r",Re=Y[he];return Re.updateWorldMatrix(!0,!1),W&&W.setFromMatrixPosition(Re.matrixWorld),we&&we.copy(j[he]).transformDirection(Re.matrixWorld),W}let le=1;function ve(A){le=A;for(let W=0;W<Z.length;W++)Z[W].material.emissiveIntensity=Z[W].base*A}let ne=!1;function ae(){if(ne)return;ne=!0,d.userData.visorController&&d.userData.visorController.dispose();let A=new Set,W=se.slice();W.push(...Array.isArray(d.material)?d.material:[d.material]);for(let we of W){for(let he in we){let Re=we[he];Re&&Re.isTexture&&A.add(Re)}we.dispose()}for(let we of A)we.dispose();for(let we of y)we.geometry.dispose(),we.skeleton.dispose();d.geometry.dispose(),d.isSkinnedMesh&&d.skeleton.dispose()}return{id:r,kind:c,size:e,model:u,mesh:a,meshes:y,visor:d,bones:ce,muzzle:te,jets:x,lamp:q,setLamp:ve,get lampLevel(){return le},setDissolve(A){V.uDissolve.value=A},dissolve:V,hitTest:G,dispose:ae,skeleton:{records:P,byName:E,rootParentInverse:h,muzzleRest:J,muzzleDirRest:X,muzzleSkew:U}}}var Vr=["Raise","Spread","Twist","Elbow","Hand","Shrug","Prot"],Or=["Hip","HipOut","Knee","Foot"],Ho=["x","y","z","pitch","yaw","roll","pelvisPitch","pelvisYaw","pelvisRoll","torsoPitch","torsoYaw","torsoRoll","headPitch","headYaw","headRoll","look"],_e={x:[-.3,.3],y:[-.3,.35],z:[-.3,.3],pitch:[-45,55],yaw:[-180,180],roll:[-45,45],look:[0,1],pelvisPitch:[-15,15],pelvisYaw:[-15,15],pelvisRoll:[-14,14],torsoPitch:[-10,20],torsoYaw:[-30,30],torsoRoll:[-10,10],headPitch:[-15,25],headYaw:[-45,45],headRoll:[-12,12],headTotal:[0,45],Raise:[-35,85],Spread:[-8,80],Twist:[-90,90],Elbow:[0,90],Hand:[-35,35],Shrug:[0,20],Prot:[-10,20],armSwing:[0,80],armTwist:[-90,90],Hip:[-25,70],HipOut:[-4,15],Knee:[0,90],Foot:[-30,25],antenna:[-35,35]},Mo={torso:[-10,20,-30,30,-10,10],head:[-15,25,-45,45,-12,12],antenna:{white:[-20,20,-5,5,-20,20],red:[-30,30,-5,5,-30,30]},shoulder_l:[-10,20,-28,28,0,30],shoulder_r:[-10,20,-28,28,-30,0],upper_arm_l:[-35,85,-180,180,-8,80],upper_arm_r:[-35,85,-180,180,-80,8],forearm:[-15,95,-30,30,-10,10],hand:[-35,45,-60,60,-20,20],pelvis:[-15,15,-15,15,-15,15],thigh_l:[-25,70,-20,20,-5,15],thigh_r:[-25,70,-20,20,-15,5],shin:[0,95,-10,10,-10,10],foot:[-25,30,-10,10,-12,12]},or={hover:{white:{spread:8,raise:-2,elbow:14,twist:4,torsoPitch:2},red:{spread:7,raise:2,elbow:22,twist:12,torsoPitch:5,headPitch:4,hip:16,knee:30,foot:10,hipOut:3,shrug:3}},cruise:{white:{pitch:30,torsoPitch:6,headPitch:-16,raise:-34,spread:24,elbow:24,twist:0,lHand:-12,rHand:-12},red:{pitch:24,torsoPitch:8,headPitch:-14,raise:-28,spread:18,elbow:34,twist:8,lHip:-12,rHip:8,lKnee:40,rKnee:64,foot:26,pelvisPitch:6}},dash:{white:{pitch:34,torsoPitch:-2,headPitch:-22,raise:-52,spread:26,elbow:10},red:{pitch:30,torsoPitch:0,headPitch:-18,raise:-46,spread:24,elbow:34,hip:-20,knee:56,foot:34}},punch:{white:{Raise:84,Spread:4,Twist:4,Elbow:14,Hand:0},red:{Raise:84,Spread:6,Twist:8,Elbow:26,Hand:6,Prot:26,Shrug:12}},takeoffCrouch:{white:{y:-.085,torsoPitch:22,headPitch:10,raise:-42,spread:38,elbow:70},red:{y:-.075,torsoPitch:22,pelvisPitch:10,headPitch:-6,raise:-28,spread:26,elbow:70,hip:62,knee:90,foot:-24,hipOut:10,shrug:10}},takeoffBurst:{white:{y:.065,torsoPitch:-11,headPitch:-22,raise:-12,spread:74,elbow:4,look:.4},red:{y:.05,torsoPitch:-10,headPitch:-22,raise:-26,spread:40,elbow:24,hip:-4,knee:6,foot:36,hipOut:8,shrug:2,look:.4}},descend:{white:{pitch:-6,torsoPitch:-4,headPitch:18,raise:8,spread:62,elbow:30},red:{pitch:-8,torsoPitch:-2,headPitch:16,raise:14,spread:46,elbow:46,hip:26,knee:20,foot:-20,hipOut:14}},absorb:{white:{y:-.065,torsoPitch:18,headPitch:14,raise:12,spread:34,elbow:62},red:{y:-.085,torsoPitch:24,pelvisPitch:10,headPitch:12,raise:18,spread:34,elbow:74,hip:66,knee:90,foot:-24,hipOut:14,shrug:8}},rest:{white:{pitch:-18,torsoPitch:-8,torsoRoll:5,headPitch:6,headRoll:16,raise:36,spread:-2,twist:34,elbow:74,y:-.02,lHand:14,rHand:14},red:{pitch:-16,torsoPitch:-4,headPitch:12,headRoll:-10,raise:24,spread:12,twist:24,elbow:56,lHip:78,rHip:62,lKnee:88,rKnee:70,hipOut:16,foot:4,y:-.01}},tuck:{white:{torsoPitch:18,headPitch:22,raise:34,spread:-4,elbow:90,twist:38},red:{torsoPitch:22,headPitch:20,pelvisPitch:8,raise:38,spread:0,elbow:90,twist:42,hip:70,knee:90,hipOut:4,foot:20}},blink:{white:{y:.03,torsoPitch:26,headPitch:34,raise:40,spread:-2,elbow:90,twist:45,look:0},red:{y:.02,torsoPitch:28,headPitch:30,raise:44,spread:2,elbow:90,twist:45,hip:74,knee:90,foot:30,look:0}},shield:{white:{torsoPitch:6,headPitch:6,spread:18,elbow:46,raise:-8},red:{torsoPitch:10,headPitch:8,spread:20,elbow:60,raise:-6,hip:34,knee:46,hipOut:14}},block:{white:{Raise:74,Spread:12,Twist:30,Elbow:90,Hand:14},red:{Raise:76,Spread:14,Twist:34,Elbow:90,Hand:16,Shrug:18,Prot:24}},heavy:{white:{pitch:-5,torsoPitch:7,headPitch:6},red:{pitch:-5,torsoPitch:11,headPitch:6,lHip:46,rHip:4,lKnee:58,rKnee:36,hipOut:14,pelvisPitch:6,shrug:6}},stunned:{white:{pitch:-10,torsoPitch:10,torsoRoll:9,headPitch:30,headRoll:16,raise:4,spread:4,elbow:8,lHand:24,rHand:24,look:0,y:-.045},red:{pitch:-10,torsoPitch:16,torsoRoll:-8,headPitch:32,headRoll:-15,raise:8,spread:3,elbow:10,hand:22,lHip:24,rHip:8,lKnee:32,rKnee:14,foot:30,look:0,y:-.055}},burning:{white:{torsoPitch:-8,headPitch:-16,raise:70,spread:62,elbow:62,twist:-55,look:0},red:{torsoPitch:-10,headPitch:-18,raise:62,spread:66,elbow:66,twist:-55,hip:30,knee:50,hipOut:14,look:0,shrug:14}}},bo={hip:30,knee:44,hipOut:12,foot:6},So={salute:{length:2.1,white:[{t:.26,torsoPitch:8,headPitch:8,rRaise:-28,rSpread:26,rElbow:40,y:-.025,face:"neutral"},{t:.62,torsoPitch:-5,headPitch:-5,headRoll:-9,R:["head",1.05,.34,.85],lSpread:16,y:.02,face:"happy"},{t:1.34,torsoPitch:-5,headPitch:-5,headRoll:-9,R:["head",1.05,.34,.85],lSpread:16,y:.012,face:"happy"},{t:1.62,torsoPitch:-2,headRoll:6,rRaise:52,rSpread:66,rElbow:34,face:"happy"},{t:2.1}],red:[{t:.3,torsoPitch:10,headPitch:10,rRaise:-26,rSpread:28,rElbow:56,face:"neutral"},{t:.68,torsoPitch:-8,headPitch:-4,R:["head",1.2,.2,.9],lSpread:14,lElbow:34,face:"neutral"},{t:1.36,torsoPitch:-8,headPitch:-4,R:["head",1.2,.2,.9],lSpread:14,lElbow:34,face:"neutral"},{t:1.64,torsoPitch:0,rRaise:24,rSpread:62,rElbow:20,face:"angry"},{t:2.1}]},wave:{length:2.5,white:[{t:.28,torsoRoll:7,headRoll:6,rRaise:-20,rSpread:18,rElbow:45,y:-.03,face:"neutral"},{t:.66,torsoRoll:-10,headRoll:-13,headPitch:-6,rRaise:14,rSpread:76,rTwist:-84,rElbow:74,lSpread:20,y:.035,face:"happy"},{t:1.9,torsoRoll:-10,headRoll:-13,headPitch:-6,rRaise:14,rSpread:76,rTwist:-84,rElbow:74,lSpread:20,y:.02,face:"happy",osc:{rElbow:[30,2.1],rSpread:[8,2.1],rHand:[16,2.1],torsoRoll:[3,2.1],y:[.014,2.1]}},{t:2.5}],red:[{t:.32,torsoRoll:6,rRaise:-16,rSpread:16,rElbow:60,face:"neutral"},{t:.74,torsoRoll:-7,headRoll:-8,rRaise:12,rSpread:72,rTwist:-84,rElbow:80,rShrug:14,lSpread:14,face:"neutral"},{t:1.9,torsoRoll:-7,headRoll:-8,rRaise:12,rSpread:72,rTwist:-84,rElbow:80,rShrug:14,lSpread:14,face:"happy",osc:{rElbow:[18,1.5],rSpread:[6,1.5],rHand:[12,1.5]}},{t:2.5}]},cheer:{length:2.7,white:[{t:.32,y:-.07,torsoPitch:16,headPitch:14,raise:-26,spread:20,elbow:80,face:"neutral"},{t:.64,look:.3,y:.13,torsoPitch:-12,headPitch:-20,raise:56,spread:72,twist:-80,elbow:62,face:"laugh",roll:-4},{t:.96,look:.3,y:.03,torsoPitch:-2,headPitch:-8,raise:34,spread:62,twist:-60,elbow:90,face:"laugh"},{t:1.28,look:.3,y:.12,torsoPitch:-12,headPitch:-18,raise:58,spread:73,twist:-80,elbow:52,face:"laugh",roll:6,headRoll:-8},{t:1.6,look:.3,y:.03,torsoPitch:-2,headPitch:-6,raise:34,spread:62,twist:-60,elbow:90,face:"happy",roll:0},{t:1.98,look:.3,y:.11,torsoPitch:-10,headPitch:-16,raise:56,spread:72,twist:-80,elbow:56,face:"happy",roll:-6,headRoll:8},{t:2.7}],red:[{t:.4,y:-.07,torsoPitch:20,headPitch:14,raise:-10,spread:24,elbow:84,hip:52,knee:86,face:"angry"},{t:.82,y:.07,torsoPitch:-14,headPitch:-20,raise:62,spread:74,twist:-84,elbow:76,shrug:18,hip:0,knee:12,foot:30,face:"laugh"},{t:1.16,y:0,torsoPitch:-4,headPitch:-6,raise:26,spread:54,twist:-64,elbow:90,shrug:4,hip:34,knee:56,face:"angry"},{t:1.5,y:.075,torsoPitch:-14,headPitch:-20,raise:64,spread:76,twist:-84,elbow:68,shrug:18,hip:0,knee:14,foot:30,face:"laugh"},{t:2,y:.055,torsoPitch:-14,headPitch:-18,raise:62,spread:74,twist:-84,elbow:76,shrug:16,face:"laugh",osc:{torsoYaw:[6,2]}},{t:2.7}]},nod:{length:1.7,white:[{t:.2,headPitch:-13,torsoPitch:-3,face:"neutral",look:.6},{t:.45,headPitch:27,torsoPitch:8,y:-.018,face:"happy",look:.6},{t:.72,headPitch:-5,torsoPitch:-1,face:"happy",look:.6},{t:.98,headPitch:20,torsoPitch:6,y:-.012,face:"happy",look:.6},{t:1.7}],red:[{t:.26,headPitch:-15,torsoPitch:-8,spread:18,elbow:40,face:"neutral",look:.6},{t:.6,headPitch:26,torsoPitch:11,spread:20,elbow:52,shrug:8,y:-.022,face:"neutral",look:.6},{t:.92,headPitch:-3,torsoPitch:-3,spread:18,elbow:42,face:"neutral",look:.6},{t:1.2,headPitch:15,torsoPitch:5,spread:16,elbow:40,face:"happy",look:.6},{t:1.7}]},crossArms:{length:3.5,white:[{t:.3,spread:58,raise:6,elbow:30,torsoPitch:6,face:"neutral"},{t:.74,L:["chest",-.75,.5,1.8],R:["chest",-.7,-.35,1.55],torsoPitch:-9,headPitch:-12,headYaw:20,headRoll:10,look:0,face:"happy"},{t:2.7,L:["chest",-.75,.5,1.8],R:["chest",-.7,-.35,1.55],torsoPitch:-9,headPitch:-12,headYaw:20,headRoll:10,look:0,face:"happy",osc:{headRoll:[3,.7]}},{t:3.5}],red:[{t:.36,spread:56,raise:8,elbow:40,shrug:12,torsoPitch:8,hipOut:8,face:"neutral"},{t:.86,L:["chest",-.75,.55,1.8],R:["chest",-.7,-.3,1.55],prot:22,shrug:6,torsoPitch:-11,torsoYaw:14,headPitch:-15,headYaw:24,headRoll:9,look:0,hipOut:14,hip:6,knee:14,face:"lock"},{t:2.7,L:["chest",-.75,.55,1.8],R:["chest",-.7,-.3,1.55],prot:22,shrug:6,torsoPitch:-11,torsoYaw:14,headPitch:-15,headYaw:24,headRoll:9,look:0,hipOut:14,hip:6,knee:14,face:"neutral",osc:{headPitch:[2.5,.6]}},{t:3.5}]},crackFists:{length:2.7,white:[{t:.34,spread:60,raise:10,elbow:70,torsoPitch:-8,headPitch:-8,face:"angry"},{t:.62,L:["chest",-.55,.15,2],R:["chest",-.55,-.05,2],torsoPitch:12,headPitch:8,face:"angry"},{t:1,L:["chest",-.6,.3,2],R:["chest",-.6,-.2,2],torsoPitch:8,torsoYaw:12,headRoll:12,face:"angry"},{t:1.4,L:["chest",-.6,-.2,2],R:["chest",-.6,.3,2],torsoPitch:8,torsoYaw:-12,headRoll:-12,face:"angry"},{t:1.72,spread:44,raise:8,elbow:60,torsoPitch:-6,face:"angry"},{t:1.98,L:["chest",-.6,.05,2],R:["chest",-.6,.05,2],torsoPitch:10,headPitch:6,face:"lock"},{t:2.7}],red:[{t:.42,spread:66,raise:6,elbow:76,shrug:14,torsoPitch:-12,headPitch:-12,hipOut:16,hip:24,knee:36,face:"angry"},{t:.7,L:["chest",-.62,.1,1.7],R:["chest",-.62,-.05,1.7],prot:28,torsoPitch:15,headPitch:6,hipOut:16,hip:40,knee:56,y:-.035,face:"angry"},{t:1.08,L:["chest",-.66,.42,1.7],R:["chest",-.66,-.3,1.7],prot:28,torsoPitch:11,torsoYaw:14,headRoll:13,hipOut:16,hip:36,knee:50,y:-.03,face:"lock"},{t:1.52,L:["chest",-.66,-.3,1.7],R:["chest",-.66,.42,1.7],prot:28,torsoPitch:11,torsoYaw:-14,headRoll:-13,hipOut:16,hip:36,knee:50,y:-.03,face:"lock"},{t:1.86,spread:46,raise:8,elbow:70,shrug:8,torsoPitch:-8,hipOut:14,hip:20,knee:30,face:"angry"},{t:2.1,L:["chest",-.66,.05,1.7],R:["chest",-.66,.05,1.7],prot:28,torsoPitch:16,headPitch:4,hipOut:16,hip:42,knee:60,y:-.045,face:"lock"},{t:2.7}]},laugh:{length:2.9,white:[{t:.26,torsoPitch:12,headPitch:14,spread:14,elbow:50,face:"neutral",look:.5},{t:.6,torsoPitch:-13,headPitch:-22,L:["chest",-.25,-.5,1.45],rSpread:50,rRaise:8,rElbow:60,face:"laugh",look:.3},{t:2.2,torsoPitch:-10,headPitch:-18,L:["chest",-.25,-.5,1.45],rSpread:44,rRaise:8,rElbow:66,face:"laugh",look:.3,osc:{torsoPitch:[6,3.4],headPitch:[7,3.4],y:[.018,3.4],rElbow:[8,3.4]}},{t:2.9}],red:[{t:.3,torsoPitch:16,headPitch:16,spread:20,elbow:70,face:"angry",look:.5},{t:.72,torsoPitch:-18,headPitch:-26,L:["chest",-.3,-.55,1.4],rSpread:62,rRaise:14,rElbow:74,rShrug:14,hipOut:14,hip:8,knee:22,face:"laugh",look:.2},{t:2.2,torsoPitch:-15,headPitch:-22,L:["chest",-.3,-.55,1.4],rSpread:58,rRaise:14,rElbow:78,rShrug:14,hipOut:14,hip:12,knee:28,face:"laugh",look:.2,osc:{torsoPitch:[7,2.6],headPitch:[8,2.6],y:[.016,2.6],shrug:[6,2.6]}},{t:2.9}]},facepalm:{length:3,white:[{t:.3,headPitch:-13,torsoPitch:-8,raise:8,spread:36,elbow:40,y:.035,face:"surprised",look:.6},{t:.78,headPitch:19,torsoPitch:9,pitch:0,raise:-4,spread:0,elbow:12,hand:20,y:-.075,face:"sad",look:0},{t:1.15,headPitch:19,headYaw:-24,torsoPitch:9,torsoYaw:-6,pitch:0,raise:-4,spread:0,elbow:12,hand:20,y:-.08,face:"sad",look:0},{t:1.55,headPitch:19,headYaw:24,torsoPitch:9,torsoYaw:6,pitch:0,raise:-4,spread:0,elbow:12,hand:20,y:-.08,face:"sad",look:0},{t:1.95,headPitch:19,headYaw:-20,torsoPitch:9,torsoYaw:-5,pitch:0,raise:-4,spread:0,elbow:12,hand:20,y:-.085,face:"sleepy",look:0},{t:2.35,headPitch:18,headYaw:8,headRoll:10,torsoPitch:8,pitch:0,raise:-2,spread:2,elbow:14,hand:16,y:-.085,face:"sleepy",look:0},{t:3}],red:[{t:.34,headPitch:-16,torsoPitch:-9,raise:-4,spread:20,elbow:44,face:"surprised",look:.6},{t:.9,R:["head",.68,-.26,1.16],headPitch:21,torsoPitch:10,headRoll:14,rProt:26,lSpread:6,lElbow:18,y:-.04,face:"sad",look:0},{t:2.3,R:["head",.68,-.26,1.16],headPitch:21,torsoPitch:10,headRoll:14,rProt:26,lSpread:6,lElbow:18,y:-.05,face:"sleepy",look:0,osc:{headYaw:[7,.9]}},{t:3}]},shrug:{length:2,white:[{t:.25,torsoPitch:8,raise:6,spread:4,elbow:30,headPitch:6,face:"neutral"},{t:.62,torsoPitch:-7,headRoll:16,headPitch:-4,raise:18,spread:58,twist:-75,elbow:72,hand:-20,y:.035,face:"surprised"},{t:1.3,torsoPitch:-6,headRoll:17,raise:16,spread:56,twist:-75,elbow:74,hand:-20,y:.022,face:"sad"},{t:2}],red:[{t:.3,torsoPitch:10,raise:4,spread:6,elbow:44,headPitch:8,face:"neutral"},{t:.7,torsoPitch:-9,headRoll:-14,raise:16,spread:52,twist:-70,elbow:78,hand:-22,shrug:20,face:"neutral"},{t:1.36,torsoPitch:-8,headRoll:-15,raise:14,spread:50,twist:-70,elbow:80,hand:-22,shrug:18,face:"sleepy"},{t:2}]},lookAround:{length:3.8,white:[{t:.3,headYaw:12,torsoPitch:8,headPitch:8,look:0,face:"neutral"},{t:.82,headYaw:-40,torsoYaw:-24,headPitch:-8,torsoRoll:5,R:["head",.85,.42,1],look:0,face:"surprised"},{t:1.6,headYaw:-32,torsoYaw:-28,headPitch:-10,R:["head",.85,.42,1],look:0,face:"neutral"},{t:2.3,headYaw:40,torsoYaw:26,headPitch:-12,torsoRoll:-5,R:["head",.85,.42,1],look:0,face:"neutral"},{t:3,headYaw:30,torsoYaw:22,headPitch:-20,headRoll:12,look:0,face:"happy"},{t:3.8}],red:[{t:.36,headYaw:14,torsoPitch:10,headPitch:8,look:0,face:"neutral"},{t:.96,headYaw:-38,torsoYaw:-28,headPitch:-6,R:["head",1,.36,1.05],rProt:16,look:0,face:"lock"},{t:1.7,headYaw:-30,torsoYaw:-32,headPitch:-8,R:["head",1,.36,1.05],rProt:16,look:0,face:"neutral"},{t:2.55,headYaw:42,torsoYaw:30,headPitch:-8,L:["head",1,.36,1.05],lProt:16,look:0,face:"lock"},{t:3.05,headYaw:40,torsoYaw:30,headPitch:-8,L:["head",1,.36,1.05],lProt:16,look:0,face:"neutral"},{t:3.8}]},rest:{length:4,white:[{t:.35,torsoPitch:10,headPitch:10,raise:20,spread:12,elbow:50,face:"sleepy",look:.3},{t:1.15,pitch:-4,torsoPitch:-9,headPitch:-13,raise:58,spread:84,twist:-70,elbow:60,y:.05,face:"blink",look:0},{t:1.9,pitch:-5,torsoPitch:-10,headPitch:-15,raise:62,spread:88,twist:-70,elbow:36,y:.065,face:"sleepy",look:0,osc:{torsoRoll:[3,1.3]}},{t:2.7,pitch:-8,torsoPitch:-2,headPitch:22,headRoll:16,raise:6,spread:10,elbow:18,y:-.04,face:"sleepy",look:0},{t:3.3,pitch:-6,torsoPitch:4,headPitch:28,headRoll:18,raise:6,spread:10,elbow:18,y:-.05,face:"blink",look:0},{t:4}],red:[{t:.45,torsoPitch:12,headPitch:10,elbow:50,face:"sleepy",look:.3},{t:1.3,pitch:-20,torsoPitch:-10,headPitch:-6,L:["head",.9,0,-.75],R:["head",.9,0,-.75],shrug:18,lHip:68,rHip:46,lKnee:66,rKnee:90,hipOut:8,y:.02,face:"sleepy",look:0},{t:3.2,pitch:-20,torsoPitch:-10,headPitch:-4,L:["head",.9,0,-.75],R:["head",.9,0,-.75],shrug:18,lHip:68,rHip:46,lKnee:66,rKnee:90,hipOut:8,y:.02,face:"blink",look:0,osc:{rFoot:[14,1.2],y:[.012,.5]}},{t:4}]},dance:{length:4,white:[{t:.3,y:-.05,torsoPitch:8,spread:24,elbow:70,face:"happy",look:.2},{t:.7,roll:-13,headRoll:14,torsoYaw:20,lRaise:30,lSpread:80,lTwist:-80,lElbow:70,rRaise:-10,rSpread:30,rElbow:80,y:.05,face:"happy",look:0},{t:1.2,roll:13,headRoll:-14,torsoYaw:-20,rRaise:30,rSpread:80,rTwist:-80,rElbow:70,lRaise:-10,lSpread:30,lElbow:80,y:.05,face:"laugh",look:0},{t:1.7,roll:-13,headRoll:14,torsoYaw:20,lRaise:30,lSpread:80,lTwist:-80,lElbow:70,rRaise:-10,rSpread:30,rElbow:80,y:.05,face:"happy",look:0},{t:2.15,yaw:-35,roll:0,raise:46,spread:76,twist:-70,elbow:40,y:.09,face:"happy",look:0},{t:2.85,yaw:35,roll:0,raise:46,spread:76,twist:-70,elbow:40,y:.09,face:"laugh",look:0},{t:3.35,yaw:0,roll:-8,headRoll:-12,lRaise:62,lSpread:80,lTwist:-80,lElbow:40,rRaise:0,rSpread:30,rElbow:90,y:.04,face:"happy",look:0},{t:4}],red:[{t:.36,y:-.05,torsoPitch:10,spread:30,elbow:80,hip:40,knee:60,face:"neutral",look:.2},{t:.85,roll:-9,torsoYaw:22,headRoll:10,lRaise:50,lSpread:30,lElbow:90,rRaise:-14,rSpread:30,rElbow:90,lHip:62,lKnee:86,rHip:4,rKnee:16,face:"happy",look:0},{t:1.4,roll:9,torsoYaw:-22,headRoll:-10,rRaise:50,rSpread:30,rElbow:90,lRaise:-14,lSpread:30,lElbow:90,rHip:62,rKnee:86,lHip:4,lKnee:16,face:"happy",look:0},{t:1.95,roll:-9,torsoYaw:22,headRoll:10,lRaise:50,lSpread:30,lElbow:90,rRaise:-14,rSpread:30,rElbow:90,lHip:62,lKnee:86,rHip:4,rKnee:16,face:"happy",look:0},{t:2.55,yaw:-28,roll:0,raise:44,spread:70,twist:-75,elbow:80,shrug:14,hipOut:18,hip:20,knee:36,y:.05,face:"laugh",look:0},{t:3.25,yaw:28,roll:0,raise:44,spread:70,twist:-75,elbow:80,shrug:14,hipOut:18,hip:20,knee:36,y:.05,face:"laugh",look:0},{t:4}]},taunt:{length:2.8,white:[{t:.28,torsoPitch:-6,lRaise:-24,lSpread:30,lElbow:70,face:"happy"},{t:.66,torsoPitch:12,headRoll:-15,headPitch:4,lRaise:8,lSpread:80,lTwist:-10,lElbow:8,lHand:-18,R:["chest",1,-.6,.7],face:"happy"},{t:2.15,torsoPitch:12,headRoll:-15,headPitch:4,lRaise:8,lSpread:74,lTwist:-10,lElbow:46,lHand:-10,R:["chest",1,-.6,.7],face:"laugh",osc:{lElbow:[42,1.8],lHand:[26,1.8],lRaise:[12,1.8],torsoRoll:[7,.9],y:[.016,1.8]}},{t:2.8}],red:[{t:.36,torsoPitch:-12,headPitch:-10,spread:50,raise:20,elbow:80,shrug:12,hipOut:14,face:"angry"},{t:.62,torsoPitch:4,R:["chest",-.1,.2,1.3],L:["chest",.1,-.1,1.45],rProt:22,headPitch:4,...bo,face:"angry"},{t:.86,torsoPitch:-8,R:["chest",.6,.5,2.1],L:["chest",.1,-.1,1.45],headPitch:-6,...bo,face:"angry"},{t:1.1,torsoPitch:4,R:["chest",-.1,.2,1.3],L:["chest",.1,-.1,1.45],rProt:22,...bo,face:"angry"},{t:1.6,torsoPitch:12,headPitch:-4,rRaise:36,rSpread:76,rElbow:4,rProt:24,L:["chest",1.1,-.6,.8],...bo,face:"lock"},{t:2.15,torsoPitch:12,headPitch:-4,rRaise:36,rSpread:76,rElbow:10,rProt:24,L:["chest",1.1,-.6,.8],...bo,face:"lock",osc:{rHand:[16,2.4]}},{t:2.8}]}};var Ii=["neutral","blink","happy","angry","surprised","hurt","thinking","sleepy","lock","laugh","sad"],Gi=11,Ni={white:{neutral:[.12,.185,0,0,0,0,0,0,0,0,1],blink:[.135,.016,-.01,0,0,0,0,0,0,0,1],happy:[.15,.13,.01,0,0,0,1,0,0,0,1],angry:[.14,.14,-.01,.42,.34,0,0,0,0,0,.96],surprised:[.155,.215,.01,0,0,0,0,0,0,0,1.06],hurt:[.14,.14,0,0,0,0,0,1,0,0,1],thinking:[.11,.11,.02,0,0,0,0,0,1,0,1],sleepy:[.13,.17,-.045,-.1,.62,0,0,0,0,0,1],lock:[.105,.105,0,.14,.16,.12,0,0,0,1,1],laugh:[.198,.175,0,0,0,0,1,0,0,0,1.02],sad:[.125,.16,-.04,-.34,.32,0,0,0,0,0,1]},red:{neutral:[.17,.135,0,.44,.34,0,0,0,0,0,1],blink:[.17,.016,-.02,.3,0,0,0,0,0,0,1],happy:[.16,.12,.01,.22,0,0,1,0,0,0,1],angry:[.18,.135,-.01,.66,.46,0,0,0,0,0,.94],surprised:[.16,.17,.01,.12,.06,0,0,0,0,0,1.04],hurt:[.145,.145,0,0,0,0,0,1,0,0,1],thinking:[.11,.11,.02,0,0,0,0,0,1,0,1],sleepy:[.165,.15,-.045,.08,.66,0,0,0,0,0,1],lock:[.14,.095,0,.52,.34,.14,0,0,0,1,1],laugh:[.205,.165,0,.2,0,0,1,0,0,0,1.02],sad:[.16,.14,-.04,-.3,.36,0,0,0,0,0,1]}},Vi=`
uniform float uShape[11];
uniform vec3 uEyeColor;
uniform vec3 uCoreColor;
uniform float uAspect;
uniform vec2 uFlip;
uniform vec2 uGaze;
uniform float uTime;
uniform float uGlow;
uniform float uLid;
uniform float uDissolve;
varying vec2 vVisorUv;

float tdBox(vec2 p, vec2 b) {
    vec2 d = abs(p) - b;
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
// Iterative distance: stays correct for the very flat ellipses of closed eyes, where the usual estimate
// collapses and would smear the glow across the whole visor.
float tdEllipse(vec2 p, vec2 ab) {
    vec2 q = abs(p);
    vec2 t = vec2(0.7071);
    for (int i = 0; i < 3; i++) {
        vec2 e = vec2((ab.x * ab.x - ab.y * ab.y) * t.x * t.x * t.x / ab.x, (ab.y * ab.y - ab.x * ab.x) * t.y * t.y * t.y / ab.y);
        vec2 w = q - e;
        t = clamp((w * (length(ab * t - e) / max(length(w), 1e-6)) + e) / ab, 0.0, 1.0);
        t /= max(length(t), 1e-6);
    }
    float d = length(q - ab * t);
    return length(p / ab) > 1.0 ? d : -d;
}
// intersection of two shapes with a distance that stays true at the corners, so that the glow has no wedges
float tdCut(float a, float b) {
    return length(max(vec2(a, b), 0.0)) + min(max(a, b), 0.0);
}
// one eye, p in visor heights around the eye centre, side +1 right of the picture
float tdEye(vec2 p, float side) {
    float w = uShape[0];
    float h = max(uShape[1] * uLid, 0.012);
    float d = tdEllipse(p, vec2(w, h));
    // top lid: a slanted cut, lower at the inner corner for positive slant
    float slant = uShape[3];
    vec2 n = normalize(vec2(side * -slant, 1.0));
    float lid = dot(p, n) - h * (1.0 - 2.0 * uShape[4]);
    if (uShape[4] > 0.001 || abs(slant) > 0.001) d = tdCut(d, lid);
    if (uShape[5] > 0.001) d = tdCut(d, -(p.y + h * (1.0 - 2.0 * uShape[5])));
    // happy arc with round ends
    if (uShape[6] > 0.001) {
        float r = w * 0.76;
        vec2 q = vec2(abs(p.x), p.y / max(uLid, 0.3) + r * 0.55);
        vec2 sc = vec2(0.978, 0.208);
        float arc = (sc.y * q.x > sc.x * q.y ? length(q - sc * r) : abs(length(q) - r)) - 0.033;
        d = mix(d, arc, uShape[6]);
    }
    if (uShape[7] > 0.001) {
        vec2 q = abs(mat2(0.7071, -0.7071, 0.7071, 0.7071) * p);
        float cross1 = min(tdBox(q, vec2(w * 1.05, 0.022)), tdBox(q, vec2(0.022, w * 1.05))) - 0.008;
        d = mix(d, cross1, uShape[7]);
    }
    return d;
}
vec3 tdFace(vec2 uv) {
    vec2 p = (uv - 0.5) * vec2(uAspect, 1.0);
    vec2 gaze = uGaze * vec2(0.09, 0.07);
    float spacing = 0.245 * min(uAspect, 1.75) * 0.78 * uShape[10];
    vec2 c = vec2(0.0, uShape[2]) + gaze;
    float side = p.x - c.x < 0.0 ? -1.0 : 1.0;
    vec2 e = p - c - vec2(side * spacing, 0.0);
    float d = tdEye(e, side);
    float dots = uShape[8];
    if (dots > 0.001) {
        float dd = 1e3;
        float amp = 0.0;
        for (int i = 0; i < 3; i++) {
            float k = float(i);
            float wave = pow(0.5 + 0.5 * sin(uTime * 6.5 - k * 1.25), 2.0);
            float di = length(p - vec2((k - 1.0) * 0.27, -0.01 + wave * 0.11)) - (0.052 + wave * 0.022);
            dd = min(dd, di);
            amp = max(amp, wave);
        }
        d = mix(d, dd, dots);
    }
    float reticle = uShape[9];
    float extra = 0.0;
    if (reticle > 0.001) {
        vec2 q = p - c - vec2(side * spacing, 0.0);
        float rr = max(uShape[0], uShape[1]) * 1.42 + 0.022;
        float ang = atan(q.y, q.x) + uTime * 1.8 * side;
        float ring = abs(length(q) - rr) - 0.008;
        ring = max(ring, -(abs(sin(ang * 2.0)) - 0.35) * 0.1);
        float tick = min(tdBox(vec2(abs(q.x) - rr - 0.018, q.y), vec2(0.018, 0.007)),
            tdBox(vec2(q.x, abs(q.y) - rr - 0.028), vec2(0.007, 0.028)));
        extra = min(ring, tick);
    }
    float aa = max(fwidth(p.y), 1e-4);
    float core = 1.0 - smoothstep(-aa, aa, d);
    float inner = smoothstep(0.0, -0.075, d);
    float halo = exp(-max(d, 0.0) * 24.0) * 0.20 + exp(-max(d, 0.0) * 7.0) * 0.045;
    vec3 col = mix(uEyeColor, uCoreColor, inner * 0.6) * core * 1.0 + uEyeColor * halo * (1.0 - core * 0.9);
    if (reticle > 0.001) {
        float line = 1.0 - smoothstep(-aa, aa, extra);
        col += uEyeColor * (line * 0.8 + exp(-max(extra, 0.0) * 55.0) * 0.12) * reticle * (1.0 - core);
    }
    // scan lines fade out before they could alias on a small visor
    float lines = 46.0;
    float fade = 1.0 - smoothstep(0.18, 0.42, aa * lines);
    col *= 1.0 - fade * 0.20 * (0.5 + 0.5 * cos((uv.y + uTime * 0.012) * lines * 6.2831853));
    // dim screen glow and the pixel rows of the display behind the glass
    col += uEyeColor * 0.006 * (1.0 + fade * 0.6 * cos(uv.y * lines * 6.2831853)) * exp(-dot(p, p) * 2.2);
    return col * uGlow;
}
`;function Oi(t){let s=t.geometry,r=s.attributes.position,c=s.attributes.uv,e={aspect:1.7,flipU:0,flipV:0};if(!c)return e;let u=s.index,R=u?u.count:r.count,T=t.userData.toModel||new ke,d=new Q,n=new Q,x=new Q,y=new Q,a=new Q,b=new Q,p=new Q,H=0,I=0,F=0,N=0,M=0;for(let P=0;P+2<R;P+=3){let E=u?u.getX(P):P,f=u?u.getX(P+1):P+1,l=u?u.getX(P+2):P+2;d.fromBufferAttribute(r,E),n.fromBufferAttribute(r,f),x.fromBufferAttribute(r,l),y.subVectors(n,d),a.subVectors(x,d);let h=c.getX(f)-c.getX(E),_=c.getY(f)-c.getY(E),w=c.getX(l)-c.getX(E),k=c.getY(l)-c.getY(E),z=h*k-w*_;if(Math.abs(z)<1e-10)continue;let V=b.crossVectors(y,a).length();b.set((y.x*k-a.x*_)/z,(y.y*k-a.y*_)/z,(y.z*k-a.z*_)/z).applyQuaternion(T),p.set((a.x*h-y.x*w)/z,(a.y*h-y.y*w)/z,(a.z*h-y.z*w)/z).applyQuaternion(T),H+=b.length()*V,I+=p.length()*V,F+=Math.sign(b.x)*V,N+=Math.sign(p.y)*V,M+=V}return M>0&&I>0&&(e.aspect=H/I,e.flipU=F<0?1:0,e.flipV=N<0?1:0),e}function Wr(t,s={}){if(t.userData.visorController)return t.userData.visorController;let r=s.id==="red"?"red":"white",c=s.random||Math.random,e=Ni[r],u=Oi(t),R=t.userData.dissolve,T=new Float64Array(e.neutral),d={uShape:{value:new Float32Array(e.neutral)},uEyeColor:{value:new Pe(s.color!==void 0?s.color:r==="red"?16722460:2351871)},uCoreColor:{value:new Pe(s.core!==void 0?s.core:r==="red"?16756848:14220799)},uAspect:{value:u.aspect},uFlip:{value:new Ke(u.flipU,u.flipV)},uGaze:{value:new Ke},uTime:{value:0},uGlow:{value:1.9},uLid:{value:1},uDissolve:R?R.uDissolve:{value:0}},n=new Vo({color:131845,roughness:.07,metalness:0,clearcoat:1,clearcoatRoughness:.03,envMapIntensity:1.25});n.onBeforeCompile=E=>{Object.assign(E.uniforms,d),E.vertexShader=E.vertexShader.replace("#include <common>",`#include <common>
varying vec2 vVisorUv;`).replace("#include <begin_vertex>",`#include <begin_vertex>
vVisorUv = uv;`),E.fragmentShader=E.fragmentShader.replace("#include <common>",`#include <common>
`+Vi).replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
{
    vec2 tdUv = mix(vVisorUv, 1.0 - vVisorUv, uFlip);
    // parallax: the display sits a little behind the glass
    vec3 tdQ0 = dFdx(vViewPosition), tdQ1 = dFdy(vViewPosition);
    vec2 tdS0 = dFdx(tdUv), tdS1 = dFdy(tdUv);
    float tdDet = tdS0.x * tdS1.y - tdS1.x * tdS0.y;
    if (abs(tdDet) > 1e-12) {
        vec3 tdT = normalize((-tdQ0 * tdS1.y + tdQ1 * tdS0.y) * sign(tdDet));
        vec3 tdB = normalize((-tdQ1 * tdS0.x + tdQ0 * tdS1.x) * sign(tdDet));
        vec3 tdV = normalize(vViewPosition);
        float tdFacing = max(abs(dot(tdV, normal)), 0.45);
        tdUv -= vec2(dot(tdV, tdT) / uAspect, dot(tdV, tdB)) * (0.035 / tdFacing);
    }
    float tdOn = 1.0 - smoothstep(0.2, 0.55, uDissolve);
    if (uDissolve > 0.55) discard;
    totalEmissiveRadiance += tdFace(tdUv) * tdOn;
}`)},n.customProgramCacheKey=()=>"tdVisor2";let x=t.material;t.material=n;let y="neutral",a=e.neutral,b=0,p=-10,H=1.2+c()*3,I=-10,F=0,N=0,M=!1,P={material:n,get face(){return y},set(E){if(E===y||!e[E])return;let f=e[E];(f[6]!==a[6]||f[7]!==a[7]||f[8]!==a[8])&&(p=b),y=E,a=f},update(E,f){let l=Math.min(Math.max(E,0),.25);b+=l,d.uTime.value=b%3600;let h=1-Math.exp(-l*18);for(let V=0;V<Gi;V++)T[V]+=(a[V]-T[V])*h,d.uShape.value[V]=T[V];let _=1-Math.exp(-l*12);F+=((f?f.x:0)-F)*_,N+=((f?f.y:0)-N)*_,d.uGaze.value.set(F,N),b>=H&&(I=H,H+=c()<.18?.28:2+c()*4.2);let w=1,k=b-I;k<.15&&y!=="hurt"&&y!=="thinking"&&y!=="blink"&&(w=Math.min(1,Math.abs(k-.07)/.07));let z=b-p;z<.16&&(w=Math.min(w,Math.abs(z-.05)/.11)),d.uLid.value=Math.max(.05,w)},dispose(){M||(M=!0,n.dispose(),t.material=x,delete t.userData.visorController)}};return t.userData.visorController=P,P}var Ee=Math.PI/180,rr=Math.PI*2,Wi=1/120,Ui=.26,qi=.4,Zn=.3,Qi=22,Yi=80,ji=75,Gt=Ho.slice();for(let t of["l","r"]){for(let s of Vr)Gt.push(t+s);for(let s of Or)Gt.push(t+s);for(let s of["ReachW","ReachX","ReachY","ReachZ"])Gt.push(t+s)}var st=Gt.length,$={};Gt.forEach((t,s)=>{$[t]=s});var Ao=["l","r"],pe=Ao.map(t=>({Raise:$[t+"Raise"],Spread:$[t+"Spread"],Twist:$[t+"Twist"],Elbow:$[t+"Elbow"],Hand:$[t+"Hand"],Shrug:$[t+"Shrug"],Prot:$[t+"Prot"],Hip:$[t+"Hip"],HipOut:$[t+"HipOut"],Knee:$[t+"Knee"],Foot:$[t+"Foot"],W:$[t+"ReachW"],X:$[t+"ReachX"],Y:$[t+"ReachY"],Z:$[t+"ReachZ"]}));function be(t,s,r){return t<s?s:t>r?r:t}function mt(t,s){return typeof t=="number"&&Number.isFinite(t)?t:s}function it(t,s,r){let c=be((r-t)/(s-t),0,1);return c*c*(3-2*c)}function Ur(t){return t*t*t*(t*(t*6-15)+10)}function St(t,s,r,c,e){return t+(s-t)*(1-Math.exp(-(s>t?r:c)*e))}function Kt(t,s,r,c){let e=c!==void 0?c:Math.min(7,(r-s)*.12);return t>r-e?r-e*Math.exp(-(t-(r-e))/e):t<s+e?s+e*Math.exp((t-(s+e))/e):t}function qr(t){let s=new Float64Array(st).fill(NaN);for(let r in t){if(r==="t"||r==="face"||r==="osc"||r==="L"||r==="R")continue;if(r in $){s[$[r]]=t[r];continue}let c=r.charAt(0).toUpperCase()+r.slice(1);if(!("l"+c in $))throw new Error("[ThreeDee robots] unknown pose channel "+r);s[$["l"+c]]=t[r],s[$["r"+c]]=t[r]}return s}function Jn(t){let s=[];for(let r in t.osc||{}){let c=qr({[r]:1});for(let e=0;e<st;e++)c[e]===1&&s.push(e,t.osc[r][0],t.osc[r][1])}return{t:t.t||0,v:qr(t),reach:[t.L||null,t.R||null],osc:s,face:t.face||null}}function Qr(t,s,r={}){let c=r.random||Math.random,e=(s||t.id)==="red"?"red":"white",u=e==="red",R=t.skeleton,T=R.records,d=o=>{let i=R.byName.get(o);return i?i.index:-1},n=Wr(t.visor,{id:e,random:c}),x={};for(let o in or)x[o]=qr(or[o][e]);let y={};for(let o in So){let i=So[o][e].map(Jn);i.unshift(Jn({t:0})),y[o]={length:So[o].length,keys:i}}let a={root:d("root"),pelvis:d("pelvis"),torso:d("torso"),head:d("head"),ant1:d("antenna1"),ant2:d("antenna2"),shoulder:[d("shoulder_l"),d("shoulder_r")],upper:[d("upper_arm_l"),d("upper_arm_r")],fore:[d("forearm_l"),d("forearm_r")],hand:[d("hand_l"),d("hand_r")],thigh:[d("thigh_l"),d("thigh_r")],shin:[d("shin_l"),d("shin_r")],foot:[d("foot_l"),d("foot_r")]},b=T.map(()=>new ke),p=T.map(()=>new ke),H=T.map(o=>o.rest.clone()),I=[0,1].map(o=>{let i=o===0?1:-1,v=T[a.upper[o]],g=T[a.fore[o]],B=Ao[o],O=g.rest.clone().sub(v.rest),ee=R.muzzleRest[B].clone().sub(g.rest),ue=R.muzzleDirRest[B].clone().normalize(),oe=be((Math.atan2(ee.z,-ee.y)-Math.atan2(O.z,-O.y))/Ee,-20,45);return{s:o,side:i,E:O,F:ee,D:ue,restBend:oe,upDir:O.clone().normalize(),length:O.length()+ee.length(),radius:Math.max(.02,Math.min(.09,F(T[a.hand[o]].modelBox))),fk:new ke,q:new ke,ik:new ke,elbow:20,hand:0,aim:0,recoil:0,recoilV:0,coneYaw:0,clear:new Float64Array(6).fill(1)}});function F(o){if(o.isEmpty())return .04;let i=o.max.x-o.min.x,v=o.max.y-o.min.y,g=o.max.z-o.min.z;return(i+v+g-Math.max(i,v,g))*.25}function N(o,i){let v=T[o],g=v.modelBox.isEmpty()?new vo(v.rest.clone().addScalar(-.08),v.rest.clone().addScalar(.08)):v.modelBox,B=g.getCenter(new Q),O=g.getSize(new Q).multiplyScalar(.5);return{record:o,local:B.clone().sub(v.rest),half:O,axes:O.clone().multiplyScalar(i),center:new Q}}let M=N(a.head,.93),P=N(a.torso,.88),E=[M,P],f=a.thigh[0]>=0?[0,1].map(o=>{let i=T[a.foot[o]];return{foot:(i.modelBox.isEmpty()?i.rest.clone():i.modelBox.getCenter(new Q)).sub(i.rest),radius:Math.max(.03,F(T[a.shin[o]].modelBox)*.9),point:[new Q,new Q],push:0}}):null,l=new Float64Array(st),h=new Float64Array(st),_=new Float64Array(st),w=new Float64Array(st),k=new Float64Array(st),z=new Float64Array(st),V=u?.84:1.06,se=u?.04:-.03,Z=[[9,.82],[11,.72],[10.5,.66],[14,.6],[15,.66],[17,.52],[19,.66],[4.2,.85]].map(([o,i])=>[o*V,Math.min(.95,i+se)]),ie=new Uint8Array(st);Gt.forEach((o,i)=>{o==="look"?ie[i]=0:o.includes("Reach")?ie[i]=6:o.startsWith("head")?ie[i]=2:o.startsWith("torso")||o.startsWith("pelvis")?ie[i]=1:/(Raise|Spread|Twist|Elbow|Shrug|Prot)$/.test(o)?ie[i]=3:/(Hip|HipOut|Knee|Foot)$/.test(o)?ie[i]=4:o==="y"?ie[i]=3:/Hand$/.test(o)?ie[i]=5:ie[i]=0});let re=Z.map(()=>new Float64Array(6)),K=new Float64Array(6),Y=new Float64Array(6),j=[new Float64Array(6),new Float64Array(6)];function J(o,i,v,g){let B=i*Math.sqrt(1-v*v),O=Math.exp(-v*i*g);o[0]=i,o[1]=v,o[2]=B,o[3]=O,o[4]=Math.cos(B*g),o[5]=Math.sin(B*g)}let X=new Float64Array(2);function U(o,i,v,g){let B=g[0],O=g[1]*B,ee=o-v;X[0]=v+g[3]*(ee*g[4]+(i+O*ee)/g[2]*g[5]),X[1]=g[3]*(i*g[4]-(O*i+B*B*ee)/g[2]*g[5])}let q=new Float64Array(8),ce=[];function D(o,i){k[o]+=i,ce.includes(o)||ce.push(o)}let C=0,m=!1,L=!1,S={cruise:0,back:0,stunned:0,burning:0,truce:0,hold:0,think:0,shield:0,heavy:0,dash:0},G={phase:"float",phaseT:0,height:0,aiming:!1,kind:null,beam:!1,shield:0,dash:0,roll:0,rollDir:1,rolling:!1,blink:0,stunned:!1,burning:!1,damage:0,hasLook:!1,hasOpponent:!1,hold:!1,truce:!1,thinking:!1,tempo:1},te=new Q,le=new Q,ve=new Q,ne=new Q(0,0,4),ae=new Q(0,0,4),A=new ke,W=new Q,we=new Q,he=u?"r":"l",Re=0,He=!1,ye=-10,Ye=-10,De=0,ct=0,Te=!1,me=0,xe=!1,ze=0,Me=-10,Be=0,Je=null,Nt="",Vt=0,vt=0,yt=!1,lo=null,dr=2+c()*3,Xr=0,$r=0,pr=0,At=new Q,Zr=new Q,co={x:0,y:0},Pt={yaw:0,pitch:0},et=new Q,Ve=new Q,ur=new Q,Ie=new ke,kt=new ke;function po(o,i,v){let g=I[i],B=T[a.upper[i]].parent,O=g.side;if(o[0]==="arm")return v.set(o[1]*O,o[2],o[3]).multiplyScalar(g.length);let ee=o[0]==="head"?M:P;return v.set(o[1]*O*ee.half.x,o[2]*ee.half.y,o[3]*ee.half.z).add(ee.local),v.applyQuaternion(p[ee.record]).add(H[ee.record]).sub(H[a.upper[i]]),v.applyQuaternion(Ie.copy(p[B]).invert())}function je(o,i){if(i<=5e-4)return;let v=i>1?1:i;for(let g=0;g<st;g++){let B=o[g];B===B&&(l[g]+=(B-l[g])*v)}}function Jr(o,i,v){if(v<=5e-4)return;let g=pe[i];for(let B=g.Raise;B<=g.Prot;B++){let O=o[B];O===O&&(l[B]+=(O-l[B])*Math.min(1,v))}}function de(o,i){l[o]+=i}function _s(o,i,v){l[pe[0][o]]+=i,l[pe[1][o]]+=v?-i:i}let sa=["head",.5,-.82,1.05];function la(){let o=(1-S.stunned)*(1-S.burning)*(1-G.blink);if(o<=0)return;let i=C,v=o*(u?.8:1.15);de($.y,Math.sin(i*(u?1.5:2.15))*(u?.008:.016)*o),de($.torsoPitch,Math.sin(i*2.1+.6)*1.7*v),de($.torsoRoll,Math.sin(i*.83)*1.6*v),de($.headPitch,Math.sin(i*1.55+2)*2.2*v),de(pe[0].Spread,Math.sin(i*1.7)*3.2*v),de(pe[1].Spread,Math.sin(i*1.7+.9)*3.2*v),de(pe[0].Raise,Math.sin(i*1.13+.4)*4.5*v),de(pe[1].Raise,Math.sin(i*1.13+2.9)*4.5*v),de(pe[0].Elbow,Math.sin(i*1.36)*6*v),de(pe[1].Elbow,Math.sin(i*1.36+2.2)*6*v),de(pe[0].Hand,Math.sin(i*2.3)*5*v),de(pe[1].Hand,Math.sin(i*2.3+1.7)*5*v),de(pe[0].Hip,Math.sin(i*1.25)*5*v),de(pe[1].Hip,Math.sin(i*1.25+2.5)*5*v),de(pe[0].Knee,Math.sin(i*1.25-.9)*7*v),de(pe[1].Knee,Math.sin(i*1.25+1.6)*7*v),de(pe[0].Foot,Math.sin(i*1.9)*6*v),de(pe[1].Foot,Math.sin(i*1.9+1.3)*6*v),de($.headRoll,Xr*o),de($.headYaw,$r*o)}function en(o){let i=G;l.fill(0),l[$.look]=1,je(x.hover,1);let v=be(te.z/1.15,-1,1),g=be(te.x/1.15,-1.2,1.2);S.cruise=St(S.cruise,it(.08,1,v),4,3,o),S.back=St(S.back,it(.15,1,-v),4,3,o),je(x.cruise,S.cruise),je(x.descend,S.back*.55),de($.roll,-g*(u?13:19)),de($.torsoRoll,-g*5),de($.headRoll,g*11),de($.torsoYaw,g*8),de(pe[0].Spread,g>0?-g*6:-g*30),de(pe[1].Spread,g>0?g*30:g*6),de(pe[0].Elbow,Math.abs(g)*(g>0?24:6)),de(pe[1].Elbow,Math.abs(g)*(g<0?24:6)),de(pe[0].Hip,g>0?g*18:0),de(pe[1].Hip,g<0?-g*18:0),de(pe[0].Knee,Math.abs(g)*(g>0?26:6)),de(pe[1].Knee,Math.abs(g)*(g<0?26:6)),de(pe[0].HipOut,Math.max(0,-g)*12),de(pe[1].HipOut,Math.max(0,g)*12);let B=i.phase,O=i.phaseT;B==="takeoff"?(je(x.takeoffCrouch,it(0,.08,O)*(1-it(.4,.58,O))),je(x.takeoffBurst,it(.44,.6,O)*(1-.6*it(.84,1,O)))):B==="flight"?je(x.takeoffBurst,.3*(1-S.cruise)):B==="landing"&&(je(x.takeoffBurst,.3*(1-it(0,.15,O))),je(x.descend,it(0,.2,O)*(1-it(.52,.68,O))),je(x.absorb,it(.55,.7,O)*(1-it(.78,1,O)))),S.truce=St(S.truce,i.truce?1:0,1.6,4,o),je(x.rest,S.truce),S.truce>0&&(de($.headYaw,(Math.sin(C*.62)+Math.sin(C*.23+1.7)*.6)*(u?-18:22)*S.truce),de($.headPitch,Math.sin(C*.41+.8)*7*S.truce),de(pe[0].Knee,Math.sin(C*.9)*12*S.truce),de(pe[1].Knee,Math.sin(C*.9+2.1)*12*S.truce),de($.roll,Math.sin(C*.37)*5*S.truce)),S.hold=St(S.hold,i.hold?1:0,3,5,o),S.hold>0&&(de($.torsoPitch,-2*S.hold),de($.headRoll,(u?-5:9)*S.hold),de(pe[0].Elbow,6*S.hold),de(pe[1].Elbow,6*S.hold)),S.think=St(S.think,i.thinking?1:0,3,4,o);let ee=S.think*(1-S.cruise)*(1-S.stunned)*(1-S.burning)*(1-i.blink);ee>.001&&(de($.headPitch,(-9+Math.sin(C*1.1)*4)*ee),de($.headRoll,(u?-10:13)*ee),de($.headYaw,Math.sin(C*.75)*(u?14:18)*ee),de($.torsoRoll,(u?3:-4)*ee),de($.torsoYaw,Math.sin(C*.75-.5)*6*ee),po(sa,1,At),At.y+=Math.max(0,Math.sin(C*9))*Math.max(0,Math.sin(C*1.3))*.022,tn(1,At,ee)),de($.torsoPitch,i.damage*7),de($.headPitch,i.damage*5),de($.torsoRoll,i.damage*(u?-3:4)),la(),S.dash=i.dash,S.dash>0&&(je(x.dash,S.dash),Jr(x.punch,De,S.dash),de($.torsoYaw,(De===0?-16:16)*S.dash));let ue=i.aiming&&(i.kind==="heavy"||i.kind==="rocket"||i.kind==="grenade")||C<Ye;S.heavy=St(S.heavy,ue?1:0,12,5,o),je(x.heavy,S.heavy),S.shield=St(S.shield,i.shield,16,8,o),je(x.shield,S.shield),Jr(x.block,me,S.shield),de($.torsoYaw,(me===0?-14:14)*S.shield);let oe=Math.max(I[0].aim,I[1].aim);if(oe>0&&S.shield<.5){let fe=Math.atan2(ne.x,ne.z)/Ee,ge=S.heavy>.5?0:he==="l"?-9:9;de($.torsoYaw,(be(fe*.5,-28,28)+ge)*oe);let Ce=he==="l"?1:0,Ge=oe*(1-S.heavy)*(1-S.shield);l[pe[Ce].Raise]+=(-22-l[pe[Ce].Raise])*Ge*.8,l[pe[Ce].Spread]+=((u?24:28)-l[pe[Ce].Spread])*Ge*.8,l[pe[Ce].Elbow]+=((u?62:46)-l[pe[Ce].Elbow])*Ge*.8}if(S.hold>.01&&i.hasLook&&de($.torsoYaw,be(Math.atan2(ae.x,ae.z)/Ee*.35,-20,20)*S.hold),ca(o),S.stunned=St(S.stunned,i.stunned?1:0,13,3.5,o),S.stunned>.001&&(je(x.stunned,S.stunned),de($.torsoRoll,Math.sin(C*2.9)*5*S.stunned),de($.headRoll,Math.sin(C*2.1+1)*7*S.stunned),de($.roll,Math.sin(C*1.7)*5*S.stunned)),S.burning=St(S.burning,i.burning?1:0,12,4,o),S.burning>.001){let fe=S.burning;je(x.burning,fe);let ge=u?.85:1.1;de(pe[0].Raise,Math.sin(C*13*ge)*36*fe),de(pe[1].Raise,Math.sin(C*13*ge+Math.PI)*36*fe),de(pe[0].Spread,Math.sin(C*10.5*ge+1)*16*fe),de(pe[1].Spread,Math.sin(C*10.5*ge+3.4)*16*fe),de(pe[0].Elbow,Math.sin(C*16*ge)*26*fe),de(pe[1].Elbow,Math.sin(C*16*ge+2)*26*fe),de(pe[0].Hip,Math.sin(C*11*ge)*32*fe),de(pe[1].Hip,-Math.sin(C*11*ge)*32*fe),de(pe[0].Knee,Math.sin(C*12*ge+1)*30*fe),de(pe[1].Knee,Math.sin(C*12*ge+4)*30*fe),de($.headYaw,Math.sin(C*9*ge)*26*fe),de($.torsoYaw,Math.sin(C*7.5*ge)*12*fe),de($.roll,Math.sin(C*8*ge+2)*8*fe),de($.x,Math.sin(C*17)*.018*fe)}i.rolling&&je(x.tuck,Math.sin(be(i.roll*1.15,0,1)*Math.PI)*.95),i.blink>0&&je(x.blink,it(0,.7,i.blink))}function tn(o,i,v){let g=pe[o],B=be(v,0,1),O=l[g.W],ee=O+(1-O)*B;if(ee<=0)return;let ue=O>0?B/ee:1;O<=0?(l[g.X]=i.x,l[g.Y]=i.y,l[g.Z]=i.z):(l[g.X]+=(i.x-l[g.X])*ue,l[g.Y]+=(i.y-l[g.Y])*ue,l[g.Z]+=(i.z-l[g.Z])*ue),l[g.W]=ee}function ca(o){if(!Je)return;if(Vt+=o,yt&&(vt=Math.max(0,vt-o/.22)),Vt>=Je.length||yt&&vt<=0){Je=null,Nt="",lo=null;return}let i=Je.keys,v=0;for(;v<i.length-2&&i[v+1].t<=Vt;)v++;let g=i[v],B=i[v+1],O=Ur(be((Vt-g.t)/Math.max(.001,B.t-g.t),0,1)),ee=vt;for(let oe=0;oe<st;oe++){let fe=g.v[oe],ge=B.v[oe];if(fe!==fe&&ge!==ge)continue;let Ce=fe===fe?fe:l[oe],Ge=ge===ge?ge:l[oe];l[oe]+=(Ce+(Ge-Ce)*O-l[oe])*ee}for(let oe=0;oe<2;oe++){let fe=oe===0?g:B,ge=(oe===0?1-O:O)*ee,Ce=fe.osc;for(let Ge=0;Ge<Ce.length;Ge+=3)l[Ce[Ge]]+=Ce[Ge+1]*ge*Math.sin(rr*Ce[Ge+2]*Vt)}for(let oe=0;oe<2;oe++){let fe=g.reach[oe],ge=B.reach[oe];if(!fe&&!ge)continue;let Ce=1;fe&&ge?(po(fe,oe,At),po(ge,oe,Zr),At.lerp(Zr,O)):ge?(po(ge,oe,At),Ce=O):(po(fe,oe,At),Ce=1-O),tn(oe,At,Ce*ee)}let ue=O>.3?B.face:g.face;lo=yt?null:ue}function da(){if(C>=dr&&(Xr=(c()-.5)*(u?7:22),$r=(c()-.5)*(u?16:24),c()<.35&&D(pe[c()<.5?0:1].Hand,220),dr+=2.2+c()*3.6),G.stunned){if(C>=pr){let o=c()<.5?0:1,i=c();i<.3?D(pe[o].Elbow,620):i<.5?D(pe[o].Raise,480):i<.7?D($.headRoll,(o?1:-1)*420):i<.85?D($.torsoYaw,(o?1:-1)*300):D(pe[o].Knee,520),pr=C+.16+c()*.5}}else pr=C+.15}function pa(o){C+=o,da();let i=G.aiming||G.beam||C-ye<Zn,v=(G.kind==="heavy"||G.kind==="rocket"||G.kind==="grenade")&&i||C<Ye;for(let ue=0;ue<2;ue++){let oe=I[ue],fe=i&&(Ao[ue]===he||v)&&S.stunned<.3&&S.burning<.3;oe.aim=be(oe.aim+(fe?o/Ui:-o/qi),0,1),U(oe.recoil,oe.recoilV,0,Y),oe.recoil=X[0],oe.recoilV=X[1]}en(o),ua();for(let ue=0;ue<st;ue++)U(h[ue],_[ue],l[ue],re[ie[ue]]),h[ue]=X[0],_[ue]=X[1];for(let ue=0;ue<ce.length;ue++){let oe=ce[ue];U(w[oe],k[oe],0,K),w[oe]=X[0],k[oe]=X[1]}let g=_[$.headPitch]+_[$.torsoPitch]+_[$.pitch]+k[$.headPitch]*.6,B=_[$.headRoll]+_[$.torsoRoll]+_[$.roll]+_[$.headYaw]*.35+k[$.headRoll]*.6,O=be(-g*.16-le.z*5-_[$.y]*80+Math.sin(C*2.6)*2,-30,30),ee=be(-B*.16+le.x*5+Math.sin(C*1.9+1)*2.4,-30,30);U(q[0],q[1],O,j[0]),q[0]=X[0],q[1]=X[1],U(q[2],q[3],ee,j[0]),q[2]=X[0],q[3]=X[1],U(q[4],q[5],q[0],j[1]),q[4]=X[0],q[5]=X[1],U(q[6],q[7],q[2],j[1]),q[6]=X[0],q[7]=X[1],Be*=Math.exp(-o*5)}function ua(){let o=l[$.look]*(1-S.stunned)*(1-S.burning)*(1-G.blink);if(o<=.001||!(G.hasLook||G.hasOpponent||Pt.yaw||Pt.pitch))return;let i=45;l[$.headYaw]+=be(Pt.yaw,-i,i)*o,l[$.headPitch]+=be(Pt.pitch,-28,34)*o}function ha(){let o=G.hasLook||G.hasOpponent,i=G.hasLook?ae:ne;if(!o){Pt.yaw=0,Pt.pitch=0;return}on(et),Ve.subVectors(i,et).applyQuaternion(Ie.copy(p[a.torso]).invert());let v=Math.atan2(Ve.x,Ve.z)/Ee,g=-Math.atan2(Ve.y,Math.sqrt(Ve.x*Ve.x+Ve.z*Ve.z))/Ee,B=it(110,160,Math.abs(v));Pt.yaw=v*(1-B),Pt.pitch=g*(1-B)}function on(o){return o.copy(M.local).applyQuaternion(p[a.head]).add(H[a.head])}let Tt=new Q(1,0,0),rn=new Q(0,1,0),uo=new Q(0,0,1);function ho(o,i,v,g){return o.setFromAxisAngle(rn,v*Ee),o.multiply(kt.setFromAxisAngle(Tt,i*Ee)),o.multiply(kt.setFromAxisAngle(uo,g*Ee))}let nn=T.map(o=>{let i=o.name;return i.startsWith("antenna")?Mo.antenna[e]:Mo[i]||Mo[i.replace(/_[lr]$/,"")]||null}),an=T.map(o=>o.restQ.clone().invert()),nt=new ke,Ot=new ke,Ze=new ke;function hr(o,i,v){let g=Math.min(3,Math.abs(i)*.4),B=Math.min(3,Math.abs(v)*.4);return o>v-B?B>.01?v-B*Math.exp(-(o-(v-B))/B):v:o<i+g?g>.01?i+g*Math.exp((o-(i+g))/g):i:o}let eo=new Q;function sn(o,i){nt.copy(an[o]).multiply(i).multiply(T[o].restQ),nt.w<0&&nt.set(-nt.x,-nt.y,-nt.z,-nt.w);let v=Math.sqrt(nt.y*nt.y+nt.w*nt.w);v<1e-6?Ot.set(0,0,0,1):Ot.set(0,nt.y/v,0,nt.w/v),Ze.copy(Ot).invert().premultiply(nt),Ze.w<0&&Ze.set(-Ze.x,-Ze.y,-Ze.z,-Ze.w);let g=Math.sqrt(Ze.x*Ze.x+Ze.z*Ze.z),B=g>1e-9?2*Math.atan2(g,Ze.w)/g/Ee:0;eo.set(Ze.x*B,2*Math.atan2(Ot.y,Ot.w)/Ee,Ze.z*B)}function fa(o,i){let v=nn[o];if(!v)return;sn(o,i);let g=eo.x,B=eo.y,O=eo.z,ee=hr(g,v[0],v[1]),ue=hr(B,v[2],v[3]),oe=hr(O,v[4],v[5]);if(Math.abs(ee-g)<1e-4&&Math.abs(ue-B)<1e-4&&Math.abs(oe-O)<1e-4)return;let fe=Math.sqrt(ee*ee+oe*oe)*Ee,ge=fe>1e-9?Math.sin(fe/2)/fe*Ee:0;Ze.set(ee*ge,0,oe*ge,Math.cos(fe/2)),Ot.set(0,Math.sin(ue*Ee/2),0,Math.cos(ue*Ee/2)),i.copy(T[o].restQ).multiply(Ze).multiply(Ot).multiply(an[o])}function ut(o){let i=T[o],v=i.parent;v<0||(fa(o,b[o]),p[o].copy(p[v]).multiply(b[o]),H[o].subVectors(i.rest,T[v].rest).applyQuaternion(p[v]).add(H[v]))}function Rt(o,i,v){z[o]=Kt(h[o]+w[o],i,v)}function ma(){for(let o=0;o<st;o++)z[o]=h[o]+w[o];for(let o=0;o<Ho.length;o++){let i=Ho[o];i!=="look"&&Rt(o,_e[i][0],_e[i][1])}for(let o=0;o<2;o++){let i=pe[o];for(let v=i.Raise;v<=i.Foot;v++)z[v]=h[v]+w[v];Rt(i.Hand,_e.Hand[0],_e.Hand[1]),Rt(i.Shrug,_e.Shrug[0],_e.Shrug[1]),Rt(i.Prot,_e.Prot[0],_e.Prot[1]),Rt(i.Elbow,_e.Elbow[0],_e.Elbow[1]),Rt(i.Hip,_e.Hip[0],_e.Hip[1]),Rt(i.HipOut,_e.HipOut[0],_e.HipOut[1]),Rt(i.Knee,_e.Knee[0],_e.Knee[1]),Rt(i.Foot,_e.Foot[0],_e.Foot[1])}}function fo(o,i){let v=o.upDir,g=i.x*v.x+i.y*v.y+i.z*v.z,B=i.w,O=Math.sqrt(g*g+B*B);O<1e-6?(g=0,B=1):(g/=O,B/=O),B<0&&(g=-g,B=-B),Ie.set(v.x*g,v.y*g,v.z*g,B),kt.copy(Ie).invert(),i.multiply(kt),i.w<0&&i.set(-i.x,-i.y,-i.z,-i.w);let ee=2*Math.acos(be(i.w,-1,1))/Ee,ue=Kt(ee,-20,_e.armSwing[1],6);if(ee>.001&&ue<ee){let Ce=Math.sin(ee*Ee/2),Ge=Math.sin(ue*Ee/2)/Ce;i.set(i.x*Ge,i.y*Ge,i.z*Ge,Math.cos(ue*Ee/2))}let oe=2*Math.atan2(g,B)/Ee,fe=Kt(oe,_e.armTwist[0],_e.armTwist[1],8)*Ee/2,ge=Math.sin(fe);return Ie.set(v.x*ge,v.y*ge,v.z*ge,Math.cos(fe)),i.multiply(Ie).normalize()}let Wt=new Q,fr=new Q,mo=new Q;function _o(o,i){Ie.setFromAxisAngle(Tt,-(i-o.restBend)*Ee),Wt.copy(o.F).applyQuaternion(Ie).add(o.E),fr.copy(o.D).applyQuaternion(Ie)}let ln=new Q,bt=new Q,Ut=new Q;function cn(o,i,v,g){ln.copy(i).normalize(),bt.copy(v).normalize(),g.setFromUnitVectors(ln,bt),Ut.set(o.side*.62,-1,-.12).normalize();let B=it(.7,.96,Math.abs(Ut.dot(bt)));B>0&&Ut.lerp(ur.set(o.side,.1,-.45).normalize(),B).normalize(),mo.copy(o.E).applyQuaternion(g),mo.addScaledVector(bt,-mo.dot(bt)),Ut.addScaledVector(bt,-Ut.dot(bt));let O=ur.crossVectors(mo,Ut).dot(bt),ee=mo.dot(Ut);return O*O+ee*ee>1e-12&&g.premultiply(Ie.setFromAxisAngle(bt,Math.atan2(O,ee))),g}let Oe=new Q,dn=new Q;function wa(o,i,v){let g=i.length(),B=4,O=90;for(let ue=0;ue<12;ue++){let oe=(B+O)*.5;_o(o,oe),Wt.length()>g?B=oe:O=oe}let ee=(B+O)*.5;return _o(o,ee),cn(o,Wt,i,v),ee}function va(o,i,v,g){_o(o,g);let B=Wt.dot(fr),O=B*B-Wt.lengthSq()+i.lengthSq(),ee=Math.max(.02,-B+Math.sqrt(Math.max(0,O)));return dn.copy(Wt).addScaledVector(fr,ee),cn(o,dn,i,v)}function xa(o,i){return et.copy(o.upDir).applyQuaternion(i),Math.acos(be(et.dot(o.upDir),-1,1))/Ee}function Ea(o,i){let v=o.upDir,g=i.x*v.x+i.y*v.y+i.z*v.z,B=i.w;return B<0&&(g=-g,B=-B),2*Math.atan2(g,B)/Ee}function Lo(o,i){let v=a.upper[o.s],g=nn[v],B=Math.max(0,Math.abs(Ea(o,i))-Yi)+Math.max(0,xa(o,i)-ji);if(g){sn(v,i);let O=eo.x,ee=eo.z;B+=Math.max(0,g[0]+2.4-O)+Math.max(0,O-g[1]+2.4),B+=Math.max(0,g[4]+2.4-ee)+Math.max(0,ee-g[5]+2.4)}return B}let Bo=new Q,Ls=new ke,qt=new ke;function ga(o,i,v){Bo.copy(i).normalize();let g=Lo(o,v);for(let B=0;B<6&&g>.05;B++){qt.setFromAxisAngle(Bo,3*Ee).multiply(v);let O=(Lo(o,qt)-g)/3;if(Math.abs(O)<.03&&(qt.setFromAxisAngle(Bo,-3*Ee).multiply(v),O=(g-Lo(o,qt))/3,Math.abs(O)<.03))break;let ee=be(-g/O,-35,35),ue=0;for(let oe=0;oe<3&&(qt.setFromAxisAngle(Bo,ee*Ee).multiply(v),ue=Lo(o,qt),!(ue<g));oe++)ee*=.4;if(ue>=g)break;v.copy(qt),g=ue}return g}function Io(o,i,v){return va(o,i,o.ik,v),ga(o,i,o.ik)}function ya(o){let i=o.s,v=T[a.upper[i]].parent;Oe.copy(ne);let g=S.heavy>.5&&Ao[i]!==he;g&&(et.copy(H[a.torso]),et.y+=P.local.y,Oe.sub(et).setLength(Math.min(Oe.length(),o.length*3.2)).add(et)),Oe.sub(H[a.upper[i]]).applyQuaternion(Ie.copy(p[v]).invert());let B=Math.max(o.length*1.25,Oe.length()),O=Math.atan2(Oe.x,Oe.z)/Ee*o.side,ee=be(Math.atan2(Oe.y,Math.sqrt(Oe.x*Oe.x+Oe.z*Oe.z))/Ee,-55,62);Math.abs(O)>150&&(O=o.coneYaw),O=be(O,-34,74),o.coneYaw=O,O*=o.side*Ee;let ue=Math.cos(ee*Ee);Oe.set(Math.sin(O)*ue,Math.sin(ee*Ee),Math.cos(O)*ue).multiplyScalar(B);let oe=Qi+(g?10:0),fe=oe;if(Io(o,Oe,fe)>.3){let ge=fe,Ce=1e9,Ge=oe,zt=-1;for(let Ct=1;Ct<=4&&zt<0;Ct++){let Ft=oe+(90-oe)*Ct/4,vr=Io(o,Oe,Ft);vr<=.3?zt=Ft:(Ge=Ft,vr<Ce&&(Ce=vr,ge=Ft))}if(zt<0)fe=ge;else{for(let Ct=0;Ct<7;Ct++){let Ft=(Ge+zt)*.5;Io(o,Oe,Ft)>.3?Ge=Ft:zt=Ft}fe=zt}Io(o,Oe,fe)}return fe}let Ht=[new Q,new Q,new Q];function pn(o,i,v){let g=o.s,B=T[a.upper[g]].parent;_o(o,v),Ie.copy(p[B]).multiply(i),Ht[0].copy(o.E).applyQuaternion(Ie).add(H[a.upper[g]]),Ht[2].copy(Wt).applyQuaternion(Ie).add(H[a.upper[g]]),Ht[1].lerpVectors(Ht[0],Ht[2],.55)}let Qt=new Q,to=new Q;function mr(o,i,v){o.center.copy(o.local).applyQuaternion(p[o.record]).add(H[o.record]),Qt.subVectors(i,o.center).applyQuaternion(kt.copy(p[o.record]).invert());let g=o.axes.x+v,B=o.axes.y+v,O=o.axes.z+v;return to.set(Qt.x/(g*g),Qt.y/(B*B),Qt.z/(O*O)),Math.sqrt(to.x*Qt.x+to.y*Qt.y+to.z*Qt.z)}function Ta(o,i,v,g){if(g<=.001)return;let B=o.s,O=T[a.upper[B]].parent;for(let ee=0;ee<4;ee++){let ue=!1;for(let oe=0;oe<E.length;oe++)for(let fe=1;fe<3;fe++){pn(o,i,v);let ge=E[oe],Ce=o.radius*.75*o.clear[oe*2+fe-1],Ge=mr(ge,Ht[fe],Ce);if(Ge>=1)continue;let zt=(1-Math.max(Ge,.3))*Math.min(ge.axes.x,ge.axes.y,ge.axes.z);to.normalize().applyQuaternion(p[ge.record]),et.subVectors(Ht[fe],H[a.upper[B]]);let Ct=Math.max(.05,et.length());Ve.crossVectors(et,to),Ve.lengthSq()<1e-8&&Ve.set(0,0,o.side),Ve.normalize().applyQuaternion(kt.copy(p[O]).invert()),i.premultiply(kt.setFromAxisAngle(Ve,Math.min(.7,zt/Ct)*g)),ue=!0}if(!ue)break;fo(o,i)}}function un(o){let i=I[o],v=pe[o],g=i.side,B=i.q;B.setFromAxisAngle(uo,g*z[v.Spread]*Ee),B.multiply(Ie.setFromAxisAngle(Tt,-z[v.Raise]*Ee)),B.multiply(Ie.setFromAxisAngle(i.upDir,g*be(z[v.Twist],-90,90)*Ee)),fo(i,B);let O=z[v.Elbow],ee=z[v.Hand],ue=be(z[v.W],0,1);if(ue>.001&&(Oe.set(z[v.X],z[v.Y],z[v.Z]),Oe.lengthSq()>1e-6)){let fe=wa(i,Oe,i.ik);fo(i,i.ik),B.slerp(i.ik,ue),O+=(fe-O)*ue}let oe=Ur(i.aim);if(oe>0){let fe=ya(i);fo(i,i.ik),B.slerp(i.ik,oe),O+=(fe-O)*oe,ee*=1-oe}i.recoil!==0&&(B.premultiply(Ie.setFromAxisAngle(Tt,-i.recoil*.55*Ee)),O=Kt(O+i.recoil,0,90,5)),fo(i,B),O=be(O,0,90),Ta(i,B,O,1),i.elbow=O,i.hand=ee,b[a.upper[o]].copy(B),ut(a.upper[o]),b[a.fore[o]].setFromAxisAngle(Tt,-(O-i.restBend)*Ee),ut(a.fore[o]),b[a.hand[o]].setFromAxisAngle(Tt,-ee*Ee),ut(a.hand[o])}function hn(){for(let o=0;o<2;o++){let i=pe[o],v=o===0?1:-1,g=a.thigh[o];b[g].setFromAxisAngle(uo,v*(z[i.HipOut]+f[o].push)*Ee),b[g].multiply(Ie.setFromAxisAngle(Tt,-z[i.Hip]*Ee)),ut(g),b[a.shin[o]].setFromAxisAngle(Tt,z[i.Knee]*Ee),ut(a.shin[o]),b[a.foot[o]].setFromAxisAngle(Tt,z[i.Foot]*Ee),ut(a.foot[o]),f[o].point[0].lerpVectors(H[a.shin[o]],H[a.foot[o]],.5),f[o].point[1].copy(f[o].foot).applyQuaternion(p[a.foot[o]]).add(H[a.foot[o]])}}function Ra(){if(!f)return;f[0].push=0,f[1].push=0,hn();let o=0,i=f[0].radius+f[1].radius;for(let v=0;v<2;v++)for(let g=0;g<2;g++){let B=f[0].point[v].z-f[1].point[g].z,O=f[0].point[v].y-f[1].point[g].y;B*B+O*O>i*i||(o=Math.max(o,i-(f[0].point[v].x-f[1].point[g].x)))}if(o>0){let v=Math.min(14,o/.25/Ee*.6);f[0].push=v,f[1].push=v,hn()}}let wo=new ke;function ba(){let o=T[a.root];ho(wo,z[$.pitch],z[$.yaw],z[$.roll]),ze!==0&&wo.premultiply(Ie.setFromAxisAngle(uo,ze)),b[a.root].copy(wo),p[a.root].copy(wo),H[a.root].copy(o.rest).applyQuaternion(wo),H[a.root].x+=z[$.x],H[a.root].y+=z[$.y],H[a.root].z+=z[$.z],a.pelvis>=0&&(ho(b[a.pelvis],z[$.pelvisPitch],z[$.pelvisYaw],z[$.pelvisRoll]),ut(a.pelvis)),ho(b[a.torso],z[$.torsoPitch],z[$.torsoYaw],z[$.torsoRoll]),ut(a.torso),ho(b[a.head],z[$.headPitch],z[$.headYaw],z[$.headRoll]);let i=b[a.head],v=2*Math.acos(be(Math.abs(i.w),0,1))/Ee,g=Kt(v,-20,_e.headTotal[1],5);v>.001&&g<v&&(Ie.copy(i),i.identity().slerp(Ie,g/v)),ut(a.head),f&&Ra();for(let B=0;B<2;B++){let O=a.shoulder[B];if(O<0)continue;let ee=B===0?1:-1;b[O].setFromAxisAngle(uo,ee*z[pe[B].Shrug]*Ee),b[O].multiply(Ie.setFromAxisAngle(rn,-ee*z[pe[B].Prot]*Ee)),ut(O)}un(0),un(1);for(let B=0;B<2;B++){let O=B===0?a.ant1:a.ant2;if(O<0)continue;let ee=B===0?q[0]:q[4]-q[0]*.3,ue=B===0?q[2]:q[6]-q[2]*.3;ho(b[O],Kt(ee,-35,35,8),0,Kt(ue,-35,35,8)),ut(O)}}function Ha(){for(let o=0;o<T.length;o++){let i=T[o];i.bone.quaternion.copy(i.invParentRest).multiply(b[o]).multiply(i.restQ)}T[a.root].bone.position.copy(H[a.root]).applyMatrix4(R.rootParentInverse)}function Ma(){let o=G,i=Math.max(I[0].aim,I[1].aim);return o.stunned||C<Me?"hurt":o.burning?(C*3|0)%2?"hurt":"surprised":o.blink>.05?"blink":o.rolling?"surprised":Je&&lo?lo:S.shield>.4?u?"angry":"lock":S.dash>.3?"angry":i>.2?S.heavy>.5||o.beam||o.kind==="beam"?"angry":"lock":o.thinking?"thinking":o.truce&&S.truce>.6&&C%9>6.2?u?"sleepy":"happy":o.hold?u?"neutral":"surprised":o.damage>.75&&C%7>5.4?"sad":"neutral"}let Sa={};function fn(o,i){let v=G;v.phase=o.phase||"float",v.phaseT=be(mt(o.phaseT,0),0,1),v.height=mt(o.height,0),v.aiming=!!o.aiming,v.kind=o.aimKind||null,v.beam=!!o.beam,v.shield=be(mt(o.shield===!0?1:o.shield,0),0,1);let g=be(mt(o.dash,0),0,1);g>.05&&!Te?(De=ct++%2,Te=!0):g<=.01&&(Te=!1),v.dash=g,v.rolling=!!o.roll,v.roll=o.roll?be(mt(o.roll.t,0),0,1):0,v.rollDir=o.roll&&o.roll.direction<0?-1:1,v.blink=be(mt(o.blink,0),0,1),v.stunned=!!o.stunned,v.burning=!!o.burning,v.damage=be(mt(o.damage,0),0,1),v.hold=!!o.hold,v.truce=!!o.truce,v.thinking=!!o.thinking,v.tempo=be(mt(o.tempo,1),.5,2),t.model.updateWorldMatrix(!0,!1),t.model.matrixWorld.decompose(W,A,we),A.invert();let B=o.velocity;B&&Number.isFinite(B.x+B.y+B.z)?te.copy(B).applyQuaternion(A):te.set(0,0,0),i>1e-4&&(et.subVectors(te,ve).divideScalar(i).clampLength(0,7),le.lerp(et,1-Math.exp(-i*9))),ve.copy(te);let O=o.opponent;v.hasOpponent=!!(O&&Number.isFinite(O.x+O.y+O.z)),v.hasOpponent&&t.model.worldToLocal(ne.copy(O));let ee=o.look;v.hasLook=!!(ee&&Number.isFinite(ee.x+ee.y+ee.z)),v.hasLook?t.model.worldToLocal(ae.copy(ee)):v.hasOpponent||ae.set(0,M.local.y,4)}function Aa(){let o=G.aiming||G.beam;if(o&&!He&&C-ye>.25){let i=Math.atan2(ne.x,ne.z)/Ee;G.hasOpponent&&Math.abs(i)>14?he=i>0?"l":"r":he=Re++%3===2!==u?"r":"l"}He=o}function wr(){Je&&(yt=!0)}function Pa(o){if(L)return;let i=o||Sa,v=be(mt(i.dt,0),0,.25);if(m||(m=!0,C=mt(i.time,0)%600,dr+=C,fn(i,0),ka()),fn(i,v),Aa(),(G.stunned||G.burning||G.dash>.2||G.aiming||G.beam||G.rolling||G.blink>.2||G.shield>.3)&&wr(),G.shield>.05&&!xe&&(me=I[0].aim>.3||G.aiming&&he==="l"?1:0),xe=G.shield>.05,ha(),G.rolling)ze=G.rollDir*Ur(G.roll)*rr;else if(ze!==0){let ee=Math.round(ze/rr)*rr;ze+=(ee-ze)*(1-Math.exp(-v*10)),Math.abs(ee-ze)<.002&&(ze=0)}if(v>0){let ee=Math.max(1,Math.ceil(v/Wi-1e-6)),ue=v/ee;for(let oe=0;oe<Z.length;oe++)J(re[oe],Z[oe][0],Z[oe][1],ue);J(K,17,.34,ue),J(Y,19,.48,ue),J(j[0],17,.13,ue),J(j[1],24,.1,ue);for(let oe=0;oe<ee;oe++)pa(ue);for(let oe=ce.length-1;oe>=0;oe--){let fe=ce[oe];Math.abs(w[fe])<.02&&Math.abs(k[fe])<.5&&(w[fe]=0,k[fe]=0,ce[oe]=ce[ce.length-1],ce.pop())}}ma(),ba(),Ha(),n.set(Ma()),on(et);let g=G.hasLook?ae:ne;G.hasLook||G.hasOpponent?(Ve.subVectors(g,et).applyQuaternion(Ie.copy(p[a.head]).invert()),co.x=be(Math.atan2(Ve.x,Ve.z)/.5,-1,1),co.y=be(Math.atan2(Ve.y,Math.sqrt(Ve.x*Ve.x+Ve.z*Ve.z))/.4,-1,1)):(co.x=Math.sin(C*.47)*.35,co.y=Math.sin(C*.31)*.2),n.update(v,co);let B=1+Math.sin(C*2.2*G.tempo)*.11,O=Math.max(I[0].aim,I[1].aim);(S.heavy>.01||G.beam||G.kind==="beam")&&(B+=O*(.8+Math.sin(C*26)*.18)),B+=Be*1.7,S.stunned>.01&&(B+=(.25+Math.abs(Math.sin(C*23)*Math.sin(C*7.3))-B)*S.stunned),S.burning>.01&&(B+=(.8+Math.sin(C*31)*.55-B)*S.burning),t.setLamp(Math.max(.1,B*(1-G.blink*.7))),t.setDissolve(G.blink)}function ka(){for(let o=0;o<Z.length;o++)J(re[o],Z[o][0],Z[o][1],0);p[a.torso].identity(),en(0);for(let o=0;o<st;o++)h[o]=l[o],_[o]=0}function za(o,i,v){let g=be(mt(i,1),.15,2)*(u?.8:1.1),B=ur.set(0,0,-1);o&&Number.isFinite(o.x+o.y+o.z)&&o.lengthSq()>1e-8&&(t.model.updateWorldMatrix(!0,!1),t.model.matrixWorld.decompose(W,A,we),B.copy(o).applyQuaternion(A.invert()).normalize());let O=typeof v=="string"?v:v&&v.name||"",ee=O.endsWith("_r")?1:0,ue=ee===0?1:-1,oe=O.startsWith("head")||O.startsWith("antenna")?1.7:1;D($.torsoPitch,B.z*330*g),D($.torsoRoll,-B.x*300*g),D($.pitch,B.z*220*g),D($.roll,-B.x*260*g),D($.z,B.z*1.5*g),D($.x,B.x*1.5*g),D($.headPitch,B.z*420*g*oe),D($.headRoll,-B.x*360*g*oe),D(pe[0].Spread,420*g),D(pe[1].Spread,420*g),D(pe[0].Raise,-B.z*260*g),D(pe[1].Raise,-B.z*260*g),D(pe[0].Elbow,360*g),D(pe[1].Elbow,300*g),D(pe[0].Knee,420*g),D(pe[1].Knee,300*g),/arm|hand|shoulder/.test(O)?(D($.torsoYaw,-ue*B.z*480*g),D(pe[ee].Raise,-B.z*520*g),D(pe[ee].Spread,420*g)):/thigh|shin|foot/.test(O)&&(D(pe[ee].Hip,B.z*700*g),D(pe[ee].Knee,600*g)),Me=C+.35+.3*Math.min(1.5,g),Be=Math.min(1.5,Be+.7*g),wr()}function Ca(o,i){let v=i||G.kind||"light",g=v==="heavy"||v==="rocket"||v==="grenade";(o==="l"||o==="r")&&(he=o),ye=C;let O=g?1:v==="beam"?.25:.55;(g||o==="both")&&(Ye=C+Zn);for(let ue=0;ue<2;ue++)(g||o==="both"||Ao[ue]===he)&&(I[ue].recoilV+=720*O);let ee=he==="l"?1:-1;D($.torsoPitch,-230*O),D($.torsoYaw,(g?0:ee)*160*O),D($.headPitch,-150*O),D($.z,-1.3*O),D($.pitch,-110*O),g&&(D(pe[0].Knee,420),D(pe[1].Knee,320),D($.y,-.9)),Be=Math.min(1.5,Be+.5*O),wr()}function Fa(o){let i=Object.prototype.hasOwnProperty.call(y,o)?y[o]:null;if(!i||L)return 0;let v=G;return v.stunned||v.burning||v.aiming||v.beam||v.rolling||v.dash>.2||v.blink>.1||v.shield>.3||C<Me?0:(Je=i,Nt=o,Vt=0,vt=1,yt=!1,lo=null,i.length)}function Da(){for(let o=0;o<T.length;o++)b[o].identity(),p[o].identity(),H[o].copy(T[o].rest);for(let o of I){pn(o,kt.identity().clone(),o.restBend);for(let i=0;i<E.length;i++)for(let v=1;v<3;v++){let g=1;for(;g>0&&mr(E[i],Ht[v],o.radius*.75*g)<1;)g-=.1;if(g<=0){g=0;let B=mr(E[i],Ht[v],0);B<1&&E[i].axes.multiplyScalar(Math.max(.7,B*.97))}o.clear[i*2+v-1]=Math.max(0,g)}}}return Da(),{update:Pa,hit:za,fire:Ca,gesture:Fa,activeArm(){return he},dispose(){L||(L=!0,n.dispose())},debug:{channels:Gt,pose:z,arms:I,shapes:{head:M,torso:P},get time(){return C},get gesture(){return Nt},get face(){return n.face}}}}var Xe=14,Ki=.13,Xi=.035,nr=.075,$i=1.45,Zi=`
attribute float aDamageBone;
uniform vec4 uDmgMark[${Xe}];
uniform vec4 uDmgDir[${Xe}];
uniform vec4 uDmgState[${Xe}];
uniform float uDmgMaxDent;
varying vec3 vDmgPos;
varying float vDmgBone;
vec3 tdDmgOffset;
void tdDamage(vec3 p, inout vec3 n) {
    tdDmgOffset = vec3(0.0);
    vec3 tilt = vec3(0.0);
    for (int i = 0; i < ${Xe}; i++) {
        vec4 state = uDmgState[i];
        if (state.z <= 0.0 || abs(state.x - aDamageBone) > 0.5) continue;
        vec4 mark = uDmgMark[i];
        vec3 d = p - mark.xyz;
        float r2 = dot(d, d) / (mark.w * mark.w);
        if (r2 >= 1.0) continue;
        float fall = (1.0 - r2) * (1.0 - r2);
        float depth = uDmgDir[i].w * state.z;
        tdDmgOffset += uDmgDir[i].xyz * depth * fall;
        // slope of the pit: the normal leans towards its middle
        vec3 grad = -4.0 * (1.0 - r2) * d / (mark.w * mark.w);
        tilt += (grad - n * dot(grad, n)) * depth;
    }
    float len = length(tdDmgOffset);
    if (len > uDmgMaxDent) tdDmgOffset *= uDmgMaxDent / len;
    n = normalize(n + tilt);
}
`,Ji=`
uniform vec4 uDmgMark[${Xe}];
uniform vec4 uDmgState[${Xe}];
varying vec3 vDmgPos;
varying float vDmgBone;
float tdDmgScorch = 0.0;
float tdDmgScrape = 0.0;
float tdDmgGlow = 0.0;
float tdDmgNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n = dot(i, vec3(1.0, 57.0, 113.0));
    vec4 a = fract(sin(vec4(n, n + 1.0, n + 57.0, n + 58.0)) * 43758.5453);
    vec4 b = fract(sin(vec4(n + 113.0, n + 114.0, n + 170.0, n + 171.0)) * 43758.5453);
    vec4 m = mix(a, b, f.z);
    vec2 k = mix(m.xz, m.yw, f.x);
    return mix(k.x, k.y, f.y);
}
void tdDamageSurface(float unit) {
    float rough = -1.0;
    for (int i = 0; i < ${Xe}; i++) {
        vec4 state = uDmgState[i];
        if (state.z <= 0.0 || abs(state.x - vDmgBone) > 0.5) continue;
        vec4 mark = uDmgMark[i];
        vec3 d = vDmgPos - mark.xyz;
        float r = length(d) / (mark.w * ${$i.toFixed(2)});
        if (r >= 1.3) continue;
        if (rough < 0.0) rough = tdDmgNoise(vDmgPos * 34.0 / unit) * 0.65 + tdDmgNoise(vDmgPos * 97.0 / unit) * 0.35;
        float edge = r + (rough - 0.5) * 0.75;
        float soot = (1.0 - smoothstep(0.12, 1.0, edge)) * min(state.z, 1.0);
        tdDmgScorch = max(tdDmgScorch, soot);
        // bright torn metal in the middle of the pit
        tdDmgScrape = max(tdDmgScrape, (1.0 - smoothstep(0.08, 0.34, edge)) * smoothstep(0.52, 0.72, rough) * min(state.z, 1.0));
        float ring = exp(-pow((edge - 0.34) * 5.5, 2.0)) + (1.0 - smoothstep(0.0, 0.3, edge)) * 0.6;
        float cracks = smoothstep(0.5, 0.9, tdDmgNoise(vDmgPos * 61.0 / unit + float(i)));
        tdDmgGlow = max(tdDmgGlow, ring * (0.45 + cracks) * state.y * min(state.z, 1.0));
    }
}
`;function Yr(t,s={}){let r=s.random||Math.random,c=[],e={uDmgMark:{value:[]},uDmgDir:{value:[]},uDmgState:{value:[]},uDmgMaxDent:{value:nr},uDmgUnit:{value:1}};for(let l=0;l<Xe;l++)e.uDmgMark.value.push(new Se),e.uDmgDir.value.push(new Se),e.uDmgState.value.push(new Se(-1,0,0,0)),c.push({bone:-1,strength:0,heat:0,age:0,world:.1});let u=0,R=0,T=!1,d=!1,n=[],x=[];function y(l,h){Object.assign(l.uniforms,e),l.vertexShader=l.vertexShader.replace("#include <common>",`#include <common>
`+Zi),l.vertexShader.includes("#include <beginnormal_vertex>")?l.vertexShader=l.vertexShader.replace("#include <beginnormal_vertex>",`#include <beginnormal_vertex>
tdDamage(position, objectNormal);`).replace("#include <begin_vertex>",`#include <begin_vertex>
vDmgPos = position;
vDmgBone = aDamageBone;
transformed += tdDmgOffset;`):l.vertexShader=l.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
vec3 tdUnused = vec3(0.0, 0.0, 1.0);
tdDamage(position, tdUnused);
vDmgPos = position;
vDmgBone = aDamageBone;
transformed += tdDmgOffset;`),h&&(l.fragmentShader=l.fragmentShader.replace("#include <common>",`#include <common>
uniform float uDmgUnit;
`+Ji).replace("#include <map_fragment>",`#include <map_fragment>
tdDamageSurface(uDmgUnit);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.010, 0.009), tdDmgScorch * 0.94);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.40, 0.38), tdDmgScrape);`).replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
roughnessFactor = mix(mix(roughnessFactor, 0.82, tdDmgScorch), 0.34, tdDmgScrape);`).replace("#include <metalnessmap_fragment>",`#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 0.85, tdDmgScrape);`).replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
totalEmissiveRadiance *= 1.0 - tdDmgScorch * 0.85;
totalEmissiveRadiance += mix(vec3(0.9, 0.08, 0.0), vec3(1.0, 0.62, 0.16), clamp(tdDmgGlow, 0.0, 1.0)) * tdDmgGlow * 3.2;`).replace("#include <lights_physical_fragment>",`#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat *= 1.0 - tdDmgScorch * 0.95;
#endif`))}for(let l of t.meshes){let h=l.geometry,_=l.userData.dominantBone,w=new Float32Array(_.length);for(let V=0;V<_.length;V++)w[V]=a(l.skeleton.bones[_[V]]);h.setAttribute("aDamageBone",new Ue(w,1));let k=Array.isArray(l.material)?l.material:[l.material];for(let V of k){if(n.includes(V))continue;n.push(V);let se=V.onBeforeCompile,Z=V.customProgramCacheKey;V.onBeforeCompile=function(ie,re){y(ie,!0),se&&se.call(this,ie,re)},V.customProgramCacheKey=function(){return(Z?Z.call(this):"")+"|tdDamage"},V.needsUpdate=!0}let z=new Tn({depthPacking:Sn});z.onBeforeCompile=V=>y(V,!1),z.customProgramCacheKey=()=>"tdDamageDepth",l.customDepthMaterial=z,x.push(z)}function a(l){let h=l;for(;h;){let _=t.skeleton.byName.get(h.name);if(_)return _.index;h=h.parent}return 0}let b=new Q,p=new Q,H=new Q,I=new Q,F=new ke,N=new qe;function M(l){let h=null,_=1/0;for(let w of t.skeleton.records){if(!w.points.length||w.name.startsWith("antenna"))continue;b.copy(l).applyMatrix4(N.copy(w.bone.matrixWorld).invert());let k=w.box.distanceToPoint(b);k<_&&(_=k,h=w)}return h}function P(l,h){if(d||!l)return!1;t.model.updateWorldMatrix(!0,!0);let _=null;if(l.bone&&(_=t.skeleton.byName.get(typeof l.bone=="string"?l.bone:l.bone.name)),!_&&l.position&&(_=M(l.position)),!_)return!1;let w=l.mesh||t.mesh,k=w.skeleton.bones.indexOf(_.bone);if(k<0)return!1;N.multiplyMatrices(_.bone.matrixWorld,w.skeleton.boneInverses[k]).multiply(w.bindMatrix),N.decompose(I,F,H);let z=Math.abs(H.x)||1;N.invert();let V=l.bindPoint?b.copy(l.bindPoint):b.copy(l.position).applyMatrix4(N);if(!Number.isFinite(V.x+V.y+V.z))return!1;l.normal&&l.normal.lengthSq()>1e-6?p.copy(l.normal).normalize().negate():p.set(0,0,-1),p.applyQuaternion(F.invert()).normalize();let Z=Ki*(h?1.75:1)*(.85+r()*.3)/z,ie=Xi*(h?2.1:1)*(.8+r()*.4)/z,re=-1;for(let Y=0;Y<Xe;Y++){if(c[Y].bone!==_.index||c[Y].strength<=0)continue;let j=e.uDmgMark.value[Y],J=j.x-V.x,X=j.y-V.y,U=j.z-V.z;if(J*J+X*X+U*U<Z*Z*.16){re=Y;break}}if(re>=0){let Y=e.uDmgDir.value[re];Y.w=Math.min(nr/z,Y.w+ie*.45),e.uDmgMark.value[re].w=Math.min(e.uDmgMark.value[re].w*1.08,Z*1.5)}else{for(let Y=0;Y<Xe;Y++)if(c[Y].strength<=0){re=Y;break}re<0&&(re=u,u=(u+1)%Xe),e.uDmgMark.value[re].set(V.x,V.y,V.z,Z),e.uDmgDir.value[re].set(p.x,p.y,p.z,Math.min(ie,nr/z))}let K=c[re];return K.bone=_.index,K.strength=1,K.heat=h?1.35:1,e.uDmgState.value[re].set(_.index,K.heat,1,0),e.uDmgMaxDent.value=nr/z,e.uDmgUnit.value=1.45/z,T=!0,!0}function E(l){R=Math.max(0,+l||0)}function f(l){if(d||!T)return;let h=Math.min(Math.max(+l||0,0),.25),_=!1;for(let w=0;w<Xe;w++){let k=c[w];if(k.strength<=0)continue;k.heat*=Math.exp(-h/1.5),k.heat<.004&&(k.heat=0),R>0&&(k.strength=Math.max(0,k.strength-R*h));let z=e.uDmgState.value[w];z.y=k.heat,z.z=k.strength,k.strength>0&&(_=!0)}T=_}return{add:P,repair:E,update:f,get count(){let l=0;for(let h=0;h<Xe;h++)c[h].strength>0&&l++;return l},get wear(){let l=0;for(let h=0;h<Xe;h++)l+=c[h].strength;return l/Xe},dispose(){if(!d){d=!0;for(let l of x)l.dispose();for(let l of t.meshes)l.customDepthMaterial=void 0;for(let l=0;l<Xe;l++)e.uDmgState.value[l].set(-1,0,0,0)}}}}var es=`
#include <common>
#include <skinning_pars_vertex>
varying vec3 vNormalView;
varying vec3 vView;
void main() {
    #include <skinbase_vertex>
    #include <beginnormal_vertex>
    #include <skinnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
    vNormalView = transformedNormal;
    vView = -mvPosition.xyz;
}
`,ts=`
uniform vec3 uColor;
uniform float uOpacity;
varying vec3 vNormalView;
varying vec3 vView;
void main() {
    float facing = abs(dot(normalize(vNormalView), normalize(vView)));
    float rim = 0.16 + 1.35 * pow(1.0 - facing, 2.2);
    gl_FragColor = vec4(uColor * rim * 1.6, uOpacity);
    #include <colorspace_fragment>
}
`;function jr(t,s=6){let r=[],c=!1,e=0;function u(){let d=new rt({vertexShader:es,fragmentShader:ts,uniforms:{uColor:{value:new Pe},uOpacity:{value:0}},transparent:!0,depthWrite:!1,blending:Go,toneMapped:!1});d.color=d.uniforms.uColor.value;let n=new _t;n.name="threedee-ghost-"+t.id;let x=[];for(let y of t.meshes){let a=y.skeleton,b=new kn(a.bones.slice(),a.boneInverses);b.update=function(){},b.computeBoneTexture();let p=new zn(y.geometry,d);p.bind(b,y.bindMatrix),p.frustumCulled=!1,p.castShadow=!1,p.receiveShadow=!1,p.renderOrder=4,p.onBeforeRender=()=>{d.uniforms.uOpacity.value=d.opacity},n.add(p),x.push({source:y,mesh:p,skeleton:b})}return{root:n,materials:[d],parts:x,bornAt:0,life:1,order:0}}for(let d=0;d<s;d++)r.push(u());function R(d,n=.9,x=0){if(c)return null;let y=null;for(let b=0;b<r.length;b++){let p=r[b];if(!p.order||!p.root.parent||!p.root.visible){y=p;break}}if(!y){y=r[0];for(let b=1;b<r.length;b++)r[b].order<y.order&&(y=r[b])}t.model.updateWorldMatrix(!0,!0);for(let b=0;b<y.parts.length;b++){let p=y.parts[b],H=p.source.skeleton;H.update();let I=H.boneMatrices,F=p.skeleton.boneMatrices;for(let N=0;N<H.bones.length*16;N++)F[N]=I[N];p.skeleton.boneTexture.needsUpdate=!0}let a=y.materials[0];return d!=null&&a.color.set(d),a.opacity=.34,a.uniforms.uOpacity.value=.34,y.bornAt=x,y.life=n,y.order=++e,y.root.visible=!0,y}function T(){if(!c){c=!0;for(let d of r){d.root.parent&&d.root.parent.remove(d.root);for(let n of d.parts)n.skeleton.dispose();d.materials[0].dispose()}r.length=0}}return{spawn:R,dispose:T,ghosts:r}}function os(t,s){let r=s.id==="red"?"red":"white",c=s.random||Math.random,e=Nr(t,{id:r,size:s.size});return{rig:e,damage:Yr(e,{random:c}),animator:Qr(e,r,{random:c}),ghosts:jr(e,s.maxGhosts)}}var Le=Object.freeze({safeWait:2.5,holdCap:4,minGesture:.8,cooldown:10,typingPause:1.5,typingCap:12,typingRearm:5,glanceEvery:4,glanceFor:1.2,thinkAfter:.3,busyCeiling:630,flicker:1.2,truceAfter:60,truceMin:45,truceMax:90,truceFirstMin:2,truceFirstMax:4,truceGapMin:5,truceGapMax:11,truceTail:4}),rs=1.35,ar={error:3,sent:2,received:1},ns={sent:1,start:1,received:1,done:1,error:1,busy:1,idle:1},$e=(t,s,r)=>Object.freeze({blue:t,red:s,seconds:r}),ea=Object.freeze({sent:Object.freeze([$e("salute","crackFists",2.2),$e("nod","taunt",2),$e("wave","crossArms",2.2),$e("cheer","nod",2)]),received:Object.freeze([$e("cheer","crossArms",2.8),$e("wave","nod",2.4),$e("dance","shrug",3),$e("salute","wave",2.4)]),error:Object.freeze([$e("facepalm","laugh",3),$e("shrug","taunt",2.6),$e("lookAround","dance",3)]),truce:Object.freeze([$e("rest","lookAround",4),$e("lookAround","rest",4),$e("wave","nod",2.4),$e("dance","crossArms",3.5),$e("nod","shrug",2.2),$e("shrug","taunt",2.6)])});function as({random:t=Math.random}={}){let s={hold:!1,tempo:1,thinking:!1,lookAtChat:!1,truce:!1,newRound:!1,gestures:null,waveRing:!1,gridFlicker:0},r={sent:0,received:0,error:0,truce:0},c={sent:-1/0,received:-1/0,error:-1/0},e=0,u="fight",R=0,T=!1,d=0,n=0,x=-1/0,y=0,a=null,b=0,p=null,H=0,I=0,F=!1,N=0,M=0,P=0,E=-1/0,f="",l="",h=!1,_=!1,w=-1/0,k=(U,q)=>U+t()*(q-U),z=U=>U.blue!==f&&U.red!==l;function V(U){let q=ea[U],ce=0;for(let L=0;L<q.length;L++)!(r[U]&1<<L)&&z(q[L])&&ce++;if(!ce){r[U]=0;for(let L=0;L<q.length;L++)z(q[L])&&ce++}let D=Math.min(ce-1,Math.floor(t()*ce)),C=0;for(;C<q.length&&!(!(r[U]&1<<C)&&z(q[C])&&D--===0);C++);r[U]|=1<<C;let m=q[C];return f=m.blue,l=m.red,m}function se(U){F=!1,_=!0,R=U}function Z(U){if(e-c[U]<Le.cooldown)return;let q=ar[U];a&&ar[a]>=q||(a=U,b=e)}function ie(U){Object.prototype.hasOwnProperty.call(ns,U)&&(F&&se(e),R=e,d=e,U==="busy"?T=!0:U==="idle"||U==="done"?T=!1:U==="sent"?(x=-1/0,y=0,Z("sent")):U==="received"?(h=!0,Z("received")):U==="error"&&(w=e,Z("error")))}function re(){F&&se(e),e-x>Le.typingRearm&&(y=0),x=e,R=e}function K(){p&&e>=I&&(p=null),a&&e-b>Le.safeWait&&(a=null),T&&e-d>Le.busyCeiling&&(T=!1,R=e)}function Y(){let U=a;if(e-E<Le.minGesture||p&&(ar[U]<=ar[p]||e-H<Le.minGesture))return;let q=V(U);a=null,p=U,H=e,I=e+Math.min(q.seconds,Le.holdCap),c[U]=e,s.gestures=q}function j(U){if(!F){let ce=R+Le.truceAfter;if(T||p||a||e<ce)return;F=!0,N=ce+k(Le.truceMin,Le.truceMax),M=ce+k(Le.truceFirstMin,Le.truceFirstMax),P=ce}if(e>=N){se(N);return}if(!U||e<M||e<P||N-e<Le.truceTail)return;let q=V("truce");s.gestures=q,E=e,P=e+q.seconds,M=(e-M<.1?M:e)+k(Le.truceGapMin,Le.truceGapMax)}function J(U,{safe:q=!1}={}){let ce=U>0?U:0;e+=ce,n=q?n+ce:0,s.gestures=null;let D=e-x<Le.typingPause;D&&(y+=ce);let C=D&&y<Le.typingCap;K(),a&&q&&Y(),j(q),p?u="gesture":F?u="truce":a||C?u=q&&!a?"attend":"holdRequested":u=T?"busy":"fight",s.hold=u!=="fight"&&u!=="busy",s.tempo=T?rs:1,s.thinking=T&&!p&&n>=Le.thinkAfter,s.lookAtChat=!p&&D&&(C||(y-Le.typingCap)%Le.glanceEvery>=Le.glanceEvery-Le.glanceFor),s.truce=F,s.newRound=_,s.waveRing=h,_=!1,h=!1;let m=Math.max(0,1-(e-w)/Le.flicker);return s.gridFlicker=m*m,s}function X(){return{state:u,busy:T,truce:F,time:e,pending:a,gesture:p,quiet:e-R,typed:y}}return{activity:ie,typing:re,update:J,snapshot:X}}var is=["laser","plasma","rocket","beam","hit","shield","dash","blink","mine","fire","nova","emp","servo","splash","cheer","laugh","sad"];function ss(t,s){let r={};for(let u of is)r[u]=-1/0;let c=!1;function e(u,R){if(c||!(u in r))return!1;let T=0;if(R&&s){let n=s(R);if(!n.visible)return!1;T=Math.max(-1,Math.min(1,n.x))}let d=performance.now()/1e3;return d-r[u]<.09?!1:(r[u]=d,t("scene:"+u,{pan:T}),!0)}return{play:e,dispose(){c=!0}}}var gt=`
float fxHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
float fxNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fxHash(i), fxHash(i + vec2(1.0, 0.0)), f.x), mix(fxHash(i + vec2(0.0, 1.0)), fxHash(i + 1.0), f.x), f.y);
}
float fxFbm(vec2 p) {
    return fxNoise(p) * 0.62 + fxNoise(p * 2.17 + 19.1) * 0.38;
}
float fxSq(float v) { return v * v; }
`;function Xt(t,s,r){return new rt({vertexShader:t,fragmentShader:s,uniforms:r,transparent:!0,depthWrite:!1,depthTest:!0,blending:Go,side:Dt,forceSinglePass:!0})}function Po(t,s){let r=new Se;t.onBeforeRender=function(c){c.getCurrentViewport(r),s.value!==r.w&&(s.value=r.w,t.material.uniformsNeedUpdate=!0)}}var Qe=Object.freeze({STREAK:0,GLOW:1,STAR:2,PLASMA:3,TRAIL:4}),ls=`
uniform float uViewH;
attribute vec4 iA;          // tail (or centre), width at the tail (or radius)
attribute vec4 iB;          // head, width at the head
attribute vec4 iC;          // rgb, intensity
attribute vec4 iD;          // shape, seed (trail: light at the tail), unused, white core share
varying vec2 vQ;
varying vec4 vC, vD;
varying vec2 vSeg;          // position along the segment and its length, both in head widths
void main() {
    vC = iC;
    vD = iD;
    vec3 P;
    float dist = max(distance(cameraPosition, iB.xyz), 0.1);
    float pixel = 2.0 * dist / (projectionMatrix[1][1] * max(uViewH, 1.0));
    if (iD.x < 0.5 || iD.x > 3.5) {
        float cap = iD.x < 0.5 ? 1.0 : 0.0;
        float w0 = max(iA.w, pixel * 0.9), w1 = max(iB.w, pixel * 1.4);
        vec3 axis = iB.xyz - iA.xyz;
        float len = length(axis);
        axis = len > 1e-5 ? axis / len : vec3(1.0, 0.0, 0.0);
        float t = position.y * 0.5 + 0.5;
        float w = mix(w0, w1, t);
        P = mix(iA.xyz - axis * w0 * cap, iB.xyz + axis * w1 * cap, t);
        vec3 side = cross(axis, cameraPosition - P);
        side = length(side) > 1e-6 ? normalize(side) : vec3(0.0, 1.0, 0.0);
        P += side * position.x * w;
        vQ = vec2(position.x, t);
        vSeg = vec2(mix(-w0 * cap, len + w1 * cap, t), len);
        vSeg /= w1;
        // a streak thinner than its pixel floor keeps its light, not its size
        vC.a *= clamp((iB.w + 1e-6) / w1, 0.45, 1.0);
    } else {
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float r = max(iA.w, pixel * 2.0);
        // flashes are light in the air: drawn a little towards the eye, so that hands and plates do not cut them
        vec3 centre = iD.x > 1.5 && iD.x < 2.5 ? iA.xyz + normalize(cameraPosition - iA.xyz) * min(r * 0.6, 0.22) : iA.xyz;
        P = centre + (right * position.x + up * position.y) * r;
        vQ = position.xy;
        vSeg = vec2(0.0);
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
}
`,cs=`
uniform float uTime;
varying vec2 vQ;
varying vec4 vC, vD;
varying vec2 vSeg;
${gt}
void main() {
    float shape = vD.x, seed = vD.y, white = vD.w;
    vec3 tint = vC.rgb;
    vec3 hot = mix(tint, vec3(1.0), 0.78);
    vec3 color = vec3(0.0);
    if (shape > 3.5) {
        float along = clamp(vSeg.x / max(vSeg.y, 1e-4), 0.0, 1.0);
        float r = abs(vQ.x);
        float core = exp(-fxSq(r / 0.30));
        float halo = exp(-fxSq(r / 0.62)) * (1.0 - r);
        color = (tint * halo * 0.55 + mix(tint, hot, 0.6) * core * white * 4.0) * mix(seed, 1.0, along);
    } else if (shape < 0.5) {
        float along = clamp(vSeg.x / max(vSeg.y, 1e-4), 0.0, 1.0);
        float over = max(vSeg.x - vSeg.y, 0.0) + max(-vSeg.x, 0.0);
        float r = length(vec2(vQ.x, over));
        if (r >= 1.0) discard;
        float tail = along * along * (0.55 + 0.45 * along);
        float core = exp(-fxSq(r / 0.17));
        float halo = exp(-fxSq(r / 0.46)) * (1.0 - r);
        color = tint * halo * 0.62 * (0.12 + 0.88 * tail) + mix(tint, hot, along) * core * white * 4.6 * (0.05 + 0.95 * tail);
    } else {
        float r = length(vQ);
        if (r >= 1.0) discard;
        float edge = 1.0 - r;
        if (shape < 1.5) {
            color = tint * exp(-fxSq(r / 0.42)) * edge * 0.75 + hot * exp(-fxSq(r / 0.13)) * white * 5.0;
        } else if (shape < 2.5) {
            float a = atan(vQ.y, vQ.x) + seed * 6.283;
            float longRay = pow(abs(cos(a * 2.0)), 60.0) * exp(-r * 2.6);
            float shortRay = pow(abs(cos(a * 2.0 + 1.5708)), 90.0) * exp(-r * 5.0);
            float needles = pow(fxNoise(vec2(a * 14.0, seed * 31.0)), 9.0) * exp(-r * 4.0) * 1.6;
            float rays = (longRay + shortRay + needles) * edge;
            color = mix(tint, hot, exp(-r * 4.0)) * rays * 3.2
                + hot * exp(-fxSq(r / 0.11)) * 6.0 * white + tint * exp(-fxSq(r / 0.34)) * edge * 0.9;
        } else {
            float a = atan(vQ.y, vQ.x);
            float swirl = a * 2.0 + r * 9.0 - uTime * 14.0 + seed * 20.0;
            float n = fxFbm(vec2(swirl * 0.8, r * 5.0 - uTime * 6.0));
            float arms = pow(0.5 + 0.5 * sin(swirl + n * 3.0), 3.0);
            float shell = exp(-fxSq((r - 0.42 - (n - 0.5) * 0.22) / 0.17));
            color = tint * (shell * (0.5 + 2.4 * arms) + exp(-fxSq(r / 0.62)) * edge * 0.5)
                + hot * (exp(-fxSq(r / 0.22)) * 4.5 + shell * arms * 1.2) * white;
        }
    }
    gl_FragColor = vec4(color * vC.a, 1.0);
}
`;function ir(t){let s=new ro;s.setAttribute("position",new Ue(new Float32Array([-1,-1,0,1,-1,0,1,1,0,-1,1,0]),3)),s.setIndex([0,1,2,0,2,3]);let r=["iA","iB","iC","iD"].map(b=>{let p=new No(new Float32Array(t*4),4);return p.setUsage(oo),s.setAttribute(b,p),p}),[c,e,u,R]=r.map(b=>b.array);s.instanceCount=0;let T={uViewH:{value:1080},uTime:{value:0}},d=Xt(ls,cs,T),n=new Fe(s,d);n.frustumCulled=!1,n.renderOrder=20,Po(n,T.uViewH);let x=new Float64Array(11),y=0,a=!1;return{mesh:n,uniforms:T,capacity:t,args:x,get count(){return y},begin(){y=0},push(b,p){if(y>=t)return;let H=y*4;c[H]=x[0],c[H+1]=x[1],c[H+2]=x[2],c[H+3]=x[3],e[H]=x[4],e[H+1]=x[5],e[H+2]=x[6],e[H+3]=x[7],u[H]=p.r,u[H+1]=p.g,u[H+2]=p.b,u[H+3]=x[8],R[H]=b,R[H+1]=x[9],R[H+2]=0,R[H+3]=x[10],y++},end(){if(s.instanceCount=y,n.visible=y>0,!!y)for(let b=0;b<r.length;b++)r[b].needsUpdate=!0},dispose(){a||(a=!0,n.parent&&n.parent.remove(n),s.dispose(),d.dispose())}}}var Zt=55*Math.PI/180,ds=.44,ps=.38,us=.18,sr=.54,$t=3,ta=.6,hs=`
attribute vec3 aDir;
attribute float aRim;
varying vec3 vDir, vNormal, vWorld;
varying float vRim;
void main() {
    vDir = aDir;
    vRim = aRim;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * viewMatrix * world;
    // not in the water mirror: its eye is below the surface, the picture's never is
    if (cameraPosition.y < -2.55) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`,fs=`
uniform vec3 uColor, uCore;
uniform float uTime, uOpen, uDissolve, uPower;
uniform vec3 uAnchor;                   // where the plate unfolds from, on the cap
uniform vec4 uHits[${$t}];        // direction on the cap, age
uniform float uStrength[${$t}];
varying vec3 vDir, vNormal, vWorld;
varying float vRim;
${gt}

// irregular honeycomb: distance to the cell border and a number per cell
vec2 cells(vec2 p) {
    vec2 size = vec2(1.0, 1.7320508);
    vec2 half_ = size * 0.5;
    float best = 9.0, second = 9.0, id = 0.0;
    for (int lattice = 0; lattice < 2; lattice++) {
        vec2 shift = float(lattice) * half_;
        vec2 base = floor((p - shift) / size);
        for (int i = 0; i < 4; i++) {
            vec2 cell = base + vec2(float(i & 1), float(i >> 1));
            float key = fxHash(cell + float(lattice) * 37.0 + 3.0);
            vec2 centre = cell * size + shift + (vec2(key, fract(key * 57.31)) - 0.5) * 0.42;
            float d = distance(p, centre);
            if (d < best) { second = best; best = d; id = key; } else if (d < second) second = d;
        }
    }
    return vec2(second - best, id);
}

void main() {
    float angle = acos(clamp(vDir.z, -1.0, 1.0));
    float plane = length(vDir.xy);
    vec2 flatPos = plane > 1e-4 ? vDir.xy * (angle / plane) : vec2(0.0);
    float rim = vRim;

    vec3 n = normalize(vNormal);
    vec3 v = normalize(cameraPosition - vWorld);
    float facing = abs(dot(n, v));
    float fresnel = pow(1.0 - facing, 3.0);

    float spot = 0.0, ring = 0.0, near = 0.0;
    for (int i = 0; i < ${$t}; i++) {
        float age = uHits[i].w, strength = uStrength[i];
        if (strength <= 0.0) continue;
        float d = acos(clamp(dot(vDir, uHits[i].xyz), -1.0, 1.0));
        float fade = clamp(1.0 - age / ${ta.toFixed(2)}, 0.0, 1.0);
        float wave = d - 0.05 - age * 2.4;
        ring += exp(-fxSq(wave / 0.085)) * fade * fade * strength;
        float die = exp(-age / 0.11) * (1.0 - smoothstep(0.35, 0.5, age));
        spot += (exp(-fxSq(d / 0.045)) * 2.0 + exp(-fxSq(d / 0.12)) * 0.45) * die * strength;
        near += exp(-fxSq(d / 0.29)) * fade * strength;
    }

    // most of the glass is clear: the honeycomb is only worked out where it can be seen
    float nearRim = smoothstep(0.64, 1.0, rim);
    // taken outside the branch: a derivative inside it would make the compiler run both sides for every pixel
    float aa = length(fwidth(flatPos)) / 0.145 + 1e-4;
    bool changing = uOpen < 0.999 || uDissolve > 0.001;
    bool veined = changing || nearRim > 0.0 || near > 0.004 || ring > 0.004;
    // the clear middle adds nothing that could be seen: do not blend it
    if (!veined && spot < 0.004 && rim < 0.5) discard;
    vec2 cell = veined ? cells(flatPos / 0.145) : vec2(1.0, 0.0);
    float shimmer = 0.75 + 0.25 * sin(uTime * 3.0 + cell.y * 40.0);

    // unfold from the forearm, cell by cell at the front; dissolve cell by cell
    float reach = acos(clamp(dot(vDir, uAnchor), -1.0, 1.0)) / (${(Zt*1.9).toFixed(4)});
    float front = uOpen * 1.22 - reach - (cell.y - 0.5) * 0.12;
    if (front < 0.0) discard;
    float order = cell.y * 0.72 + (1.0 - rim) * 0.28;
    float left = order - uDissolve * 1.06 + 0.02;
    if (left < 0.0) discard;
    float breaking = uDissolve > 0.001 ? (1.0 - smoothstep(0.0, 0.14, left)) : 0.0;
    float edgeOfFront = (1.0 - smoothstep(0.0, 0.11, front)) * step(uOpen, 0.999);

    // glass and metal of the light are cool white; the robot only tints
    vec3 cool = vec3(0.60, 0.80, 1.0);
    vec3 glass = mix(cool, uColor, 0.10);
    vec3 line = mix(cool, uColor, 0.20);

    // veins of uneven width and strength, gone in the middle
    float vein = 0.0, veinSoft = 0.0, uneven = 0.0, strength = 0.0;
    if (veined) {
        float thick = fxNoise(flatPos * 7.3 + 3.1);
        float wide = 0.008 + 0.062 * thick * thick;
        vein = 1.0 - smoothstep(wide * 0.3, wide + aa * 1.2, cell.x);
        veinSoft = exp(-fxSq(cell.x / 0.2));
        float patches = smoothstep(0.28, 0.76, fxNoise(flatPos * 4.6 + vec2(uTime * 0.11, -uTime * 0.07)));
        uneven = fxNoise(flatPos * 11.0 - vec2(uTime * 0.23, 5.0));
        strength = (0.12 + 1.25 * patches) * (0.35 + 1.15 * uneven * uneven);
    }

    vec3 color = glass * (0.030 * pow(rim, 9.0) + fresnel * 0.030);

    // two soft reflections sliding over the curve
    vec3 r = reflect(-v, n);
    float glint = pow(max(dot(r, normalize(vec3(-0.45, 0.72, 0.52))), 0.0), 40.0) * 0.20
        + pow(max(dot(r, normalize(vec3(0.62, 0.22, 0.75))), 0.0), 220.0) * 0.40;
    color += glass * glint * (0.25 + 0.75 * rim);

    // the rim: one thin bright edge, a faint second line for the thickness of the glass, a breath of colour
    float w = fwidth(rim) + 1e-4;
    float edge = smoothstep(1.0 - 0.007 - w, 1.0 - 0.007 + w * 0.3, rim);
    float inner = exp(-fxSq((rim - 0.945) / max(0.0035, w * 0.7)));
    float flow = fxNoise(vec2(atan(vDir.y, vDir.x) * 3.0, uTime * 0.7));
    color += mix(line, vec3(1.0), 0.45) * edge * (0.55 + 2.2 * flow * flow);
    color += line * inner * (0.07 + 0.22 * (1.0 - flow));
    color += mix(uColor, cool, 0.25) * exp(-fxSq((rim - 1.0) / 0.055)) * 0.17;
    float crescent = exp(-fxSq((rim - 0.90) / 0.035)) * pow(max(dot(vDir.xy / max(plane, 1e-4), vec2(-0.45, 0.89)), 0.0), 6.0);
    color += mix(line, vec3(1.0), 0.5) * crescent * 0.42;

    color += line * (vein * (0.34 * nearRim * strength * shimmer + 0.85 * near * (0.5 + uneven)) + veinSoft * 0.022 * nearRim);
    color += line * ring * (vein * 2.8 + veinSoft * 0.3 + 0.07);
    color += glass * near * 0.045;
    color += mix(vec3(1.0, 0.95, 0.88), uCore, 0.3) * spot * 5.0;

    color += line * (edgeOfFront * (0.22 + 2.4 * vein) + breaking * (0.07 + 1.8 * vein));
    gl_FragColor = vec4(color * uPower, 1.0);
}
`;function ms(t,s,r){let u=[],R=[],T=[],d=[],n=[];for(let a=0;a<=20;a++){let b=a/20*Zt,p=Math.sin(b)/Math.sin(Zt),H=(1-Math.cos(b))/(1-Math.cos(Zt));for(let I=0;I<=64;I++){let F=I/64*Math.PI*2,N=Math.cos(F),M=Math.sin(F);u.push(p*N*t,p*M*s,-r*H);let P=2*r*p*N/t,E=2*r*p*M/s,f=Math.hypot(P,E,1);R.push(P/f,E/f,1/f),T.push(Math.sin(b)*N,Math.sin(b)*M,Math.cos(b)),d.push(a/20)}}let x=65;for(let a=0;a<20;a++)for(let b=0;b<64;b++){let p=a*x+b;n.push(p,p+x,p+x+1,p,p+x+1,p+1)}let y=new tt;return y.setAttribute("position",new at(u,3)),y.setAttribute("normal",new at(R,3)),y.setAttribute("aDir",new at(T,3)),y.setAttribute("aRim",new at(d,1)),y.setIndex(n),y.computeBoundingSphere(),y}function ws(t={}){let s=t.radius||1.2,r=t.random||Math.random,c=new Q(.2,-.45,.87).normalize(),e=[];for(let re=0;re<$t;re++)e.push(new Se(0,0,1,9));let u=new Float32Array($t),R={uColor:{value:new Pe(t.color===void 0?2282478:t.color)},uCore:{value:new Pe(t.core===void 0?16777215:t.core)},uTime:{value:r()*20},uOpen:{value:0},uDissolve:{value:0},uPower:{value:1},uAnchor:{value:c.clone()},uHits:{value:e},uStrength:{value:u}},T=s*ps,d=s*ds,n=s*us,x=ms(T,d,n),y=Xt(hs,fs,R),a=new Fe(x,y);a.renderOrder=18,a.position.z=s*sr;let b=new _t;b.name="threedee-shield",b.add(a),b.visible=!1;let p=new ke,H=new qe,I=new Q,F=new Q,N=new Q,M=new Q,P=new Q,E=new Q(0,0,s*sr),f=new Q,l=!1,h=0,_=0,w=0,k=!1;function z(re){k||!re||(N.copy(re),!(N.lengthSq()<1e-8)&&(N.normalize(),I.set(0,1,0).cross(N),I.lengthSq()<1e-6&&I.set(1,0,0),I.normalize(),F.crossVectors(N,I),p.setFromRotationMatrix(H.makeBasis(I,F,N)),(!l||!b.visible)&&b.quaternion.copy(p),l=!0))}function V(re,K){let Y=re.x/T,j=re.y/d,J=Math.sqrt(Y*Y+j*j),X=Math.asin(Math.min(J,.84)*Math.sin(Zt)),U=J>1e-5?Math.sin(X)/J:0;return K.set(Y*U,j*U,Math.cos(X))}function se(re,K){if(k||!re)return null;a.updateWorldMatrix(!0,!1),M.copy(re),a.worldToLocal(M),V(M,f),e[w].set(f.x,f.y,f.z,0),u[w]=Math.max(.2,Math.min(1.5,K===void 0?1:K)),w=(w+1)%$t;let Y=1/Math.sin(Zt),j=(1-f.z)/(1-Math.cos(Zt));return a.localToWorld(f.set(f.x*Y*T,f.y*Y*d,-n*j))}function Z(re,K){if(k)return;let Y=K||{},j=Math.max(0,Math.min(1,Y.intensity||0)),J=re>0?Math.min(re,.1):0;_+=J,R.uTime.value=Y.time===void 0?_:Y.time%600;for(let X=0;X<$t;X++)e[X].w+=J,e[X].w>ta&&(u[X]=0);l&&b.quaternion.slerp(p,1-Math.exp(-J*14)),j>=h-1e-5?(R.uOpen.value=j,R.uDissolve.value=0):R.uDissolve.value=1-j,h=j,b.visible=j>.004,b.visible&&Y.anchor&&(b.updateWorldMatrix(!0,!1),P.copy(Y.anchor),b.worldToLocal(P),E.set(Math.max(-.36,Math.min(.36,P.x/s*.8))*s,Math.max(-.36,Math.min(.36,P.y/s*.9))*s,Math.max(sr-.08,Math.min(sr+.2,P.z/s+.2))*s),j<.3?a.position.copy(E):a.position.lerp(E,1-Math.exp(-J*10)),M.copy(P).sub(a.position),V(M,R.uAnchor.value)),b.visible||(R.uOpen.value=0,R.uAnchor.value.copy(c))}function ie(){k||(k=!0,b.parent&&b.parent.remove(b),x.dispose(),y.dispose())}return{object:b,update:Z,aim:z,hit:se,dispose:ie,get reach(){return a.position.z}}}var vs=-2.55,xs=-5.3,so=2,Es=320,gs=3,ys=18,Kr=3,Ts={red:{core:[1,.56,.085],mantle:[1,.17,0],outer:[.55,.022,0],length:.48,width:.145,splash:1.45,crown:[.34,.46],cover:1},white:{core:[.66,1,1],mantle:[.008,.52,.76],outer:[.002,.13,.42],length:.28,width:.08,splash:.95,crown:[.125,.155],cover:.25}},Rs=`
uniform vec4 uPos[${so}];          // nozzle, flame length
uniform vec4 uDir[${so}];          // exhaust axis, flame half width
uniform vec4 uHit[${so}];          // point on the water, strength
uniform vec3 uBend;
uniform float uTime, uViewH, uSplash;
uniform vec2 uCrown;                    // radius and height of the water crown
attribute vec4 iData;                   // type, nozzle, seed, seed
varying vec2 vQ;
varying float vType, vSeed, vLife, vStrength;
${gt}
#ifdef WAVES
${io}
#endif
// height of the drawn water under a world point, so that nothing of the splash floats or drowns
float surfaceAt(vec3 p, float level) {
#ifdef WAVES
    return ${vs.toFixed(2)} + waterFieldHeight(p.xz - vec2(0.0, ${xs.toFixed(2)}));
#else
    return level;
#endif
}
void main() {
    float type = iData.x;
    int n = int(iData.y);
    float seed = iData.z, seed2 = iData.w;
    vec3 nozzle = uPos[n].xyz, axis = uDir[n].xyz, hit = uHit[n].xyz;
    float len = uPos[n].w, width = uDir[n].w, strength = uHit[n].w;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 P = nozzle;
    float x = position.x, y = position.y;           // x -1..1, y 0..1
    vType = type;
    vSeed = seed;
    vLife = 0.0;
    vStrength = strength;
    vQ = vec2(x, y);
    bool mirrored = cameraPosition.y < hit.y;       // the water mirror looks from below the surface
    if (type > 5.5) {
        // embers: torn off the last part of the flame, carried on and cooling
        float rate = 1.7 + seed2 * 1.6;
        float phase = fract(uTime * rate + seed * 9.0);
        float turn = floor(uTime * rate + seed * 9.0);
        float a = fract(seed * 57.3 + turn * 0.618) * 6.283;
        vec3 one = normalize(cross(axis, vec3(0.0, 0.0, 1.0)));
        vec3 spread = one * cos(a) + cross(axis, one) * sin(a);
        float from = 0.45 + 0.35 * fract(seed2 * 13.1 + turn * 0.31);
        vec3 p = nozzle + axis * (len * (from + phase * (0.8 + 0.7 * seed2)))
            + uBend * (len * from) + spread * width * (0.35 + 1.9 * phase) + vec3(0.0, 0.12 * phase * phase, 0.0);
        float dist = max(distance(cameraPosition, p), 0.1);
        float pixel = 2.0 * dist / (projectionMatrix[1][1] * max(uViewH, 1.0));
        float radius = max(0.0035 + 0.006 * fract(seed * 13.7), pixel * 1.2);
        vec3 side = cross(axis, cameraPosition - p);
        side = length(side) > 1e-6 ? normalize(side) : right;
        P = p + axis * (y - 0.5) * radius * 5.0 + side * x * radius;
        vLife = phase;
        vQ = vec2(x, y * 2.0 - 1.0);
        if (p.y < hit.y && strength > 0.0) P = nozzle;
    } else if (type > 4.5) {
        // the water crown: two torn rings of sheets that rise, flare and collapse; h is up, y runs round
        float ring = seed2;
        float phase = fract(uTime * 1.35 + ring * 0.5 + float(n) * 0.27);
        float h = x * 0.5 + 0.5;
        float a = (seed + y / ${Kr}.0) * 6.28318 + ring * 1.9 + float(n);
        vec2 c = vec2(cos(a), sin(a));
        float tongue = fxNoise(c * 3.6 + vec2(ring * 7.0 + uTime * 0.9, float(n) * 5.0 - uTime * 0.7));
        float fine = fxNoise(c * 9.0 - vec2(uTime * 2.1, ring * 3.0));
        float swell = pow(max(sin(3.14159 * (0.08 + 0.86 * phase)), 0.0), 0.7);
        float tall = uCrown.y * swell * (0.42 + 1.25 * tongue * tongue + 0.16 * fine) * (0.45 + 0.55 * sqrt(strength));
        float wide = uCrown.x * (ring > 0.5 ? 1.0 : 0.68) * (0.68 + 0.55 * phase) * (1.0 + 0.55 * h * h);
        P = hit + vec3(c.x * wide, 0.0, c.y * wide);
        P.y = surfaceAt(P, hit.y) + h * tall - 0.004;
        vQ = vec2(h, a);
        vLife = phase;
        vSeed = ring;
        if (strength <= 0.001 || mirrored) P = nozzle;
    } else if (type < 0.5) {
        vec3 centre = nozzle + axis * (len * y) + uBend * (len * y * y);
        vec3 ahead = axis + uBend * (2.0 * y);
        vec3 side = cross(ahead, cameraPosition - centre);
        side = length(side) > 1e-6 ? normalize(side) : right;
        P = centre + side * x * width * 1.85;
    } else if (type < 1.5) {
        vec2 q = vec2(x, y * 2.0 - 1.0);
        vec3 toCamera = normalize(cameraPosition - nozzle);
        P = nozzle + axis * width * 0.45 + toCamera * width * 1.1 + (right * q.x + up * q.y) * width * 2.1;
        vQ = q;
    } else if (type < 2.5) {
        vec2 q = vec2(x, y * 2.0 - 1.0);
        float r = 0.27 + 0.38 * strength;
        P = hit + vec3(q.x * r, 0.035, q.y * r);
        vQ = q;
        if (strength <= 0.001) P = nozzle;
    } else if (type < 3.5) {
        // a droplet. seed2 below 0.7: the crown, thrown up and out from the rim of the pressed hollow;
        // above: single drops that fly higher and farther
        bool crown = seed2 < 0.7;
        float pick = fract(seed2 * 31.7);
        float rate = crown ? 1.9 + pick * 1.2 : 1.2 + pick;
        float phase = fract(uTime * rate + seed * 17.0);
        float age = phase / rate;
        float turn = floor(uTime * rate + seed * 17.0);
        float angle = fract(seed * 91.7 + turn * 0.618) * 6.283;
        // the crown breaks into fingers: its drops gather around a few directions
        if (crown) angle = (floor(angle * 2.55) + 0.5 + (fract(seed * 77.1) - 0.5) * (0.3 + 0.9 * phase)) / 2.55;
        // torn: some stretches of the ring throw high, others hardly at all
        float torn = fract(sin(floor(angle * 2.1 + float(n) * 3.0) * 78.233 + floor(uTime * 5.0) * 0.37) * 43758.5453);
        float outward = crown ? 0.28 + 0.65 * fract(seed2 * 7.3 + turn * 0.37)
            : 0.35 + 0.90 * fract(seed2 * 7.3 + turn * 0.37);
        float rise = crown ? (0.55 + 1.35 * torn) * (0.35 + 0.65 * fract(seed * 3.9 + turn * 0.21))
            : 0.6 + 1.5 * fract(seed * 3.9 + turn * 0.21) * fract(seed2 * 5.1);
        rise *= (0.45 + 0.55 * strength) * sqrt(uSplash);
        outward *= (0.55 + 0.45 * strength) * uSplash;
        vec3 flat_ = vec3(cos(angle), 0.0, sin(angle));
        // drops of the crown leave from its torn upper edge
        vec3 start = hit + (crown ? flat_ * uCrown.x * (0.85 + 0.45 * fract(seed * 53.0))
            + vec3(0.0, uCrown.y * (0.25 + 0.6 * torn) * strength, 0.0) : flat_ * (0.04 + 0.1 * pick));
        start.y += surfaceAt(start, hit.y) - hit.y;
        vec3 p = start + flat_ * outward * age + vec3(0.0, rise * age - 2.6 * age * age, 0.0);
        vec3 velocity = flat_ * outward + vec3(0.0, rise - 5.2 * age, 0.0);
        float speed = length(velocity);
        vec3 along = velocity / max(speed, 1e-4);
        float dist = max(distance(cameraPosition, p), 0.1);
        float pixel = 2.0 * dist / (projectionMatrix[1][1] * max(uViewH, 1.0));
        float size = fract(seed * 13.7);
        float radius = max(0.005 + 0.011 * size * size * size, pixel * 1.15);
        vec3 side = cross(along, cameraPosition - p);
        side = length(side) > 1e-6 ? normalize(side) : right;
        P = p + along * (y - 0.5) * (radius * 2.0 + speed * 0.020) + side * x * radius;
        vLife = phase;
        vQ = vec2(x, y * 2.0 - 1.0);
        if (strength <= 0.001 || p.y < surfaceAt(p, hit.y) - 0.02) P = nozzle;
    } else {
        // mist at the foot: soft round puffs that drift outwards
        float phase = fract(uTime * (0.8 + seed2 * 0.6) + seed * 11.0);
        float angle = seed * 6.283 * 3.0;
        vec3 flat_ = vec3(cos(angle), 0.0, sin(angle));
        float r = (0.09 + 0.10 * phase + 0.04 * seed2) * (0.7 + 0.5 * strength) * uSplash;
        vec3 centre = hit + flat_ * (0.07 + 0.22 * phase) * uSplash + vec3(0.0, r * 0.45 + 0.05 * phase, 0.0);
        vec2 q = vec2(x, y * 2.0 - 1.0);
        P = centre + (right * q.x * 1.25 + up * q.y * 0.8) * r;
        vQ = q;
        vLife = phase;
        if (strength <= 0.001 || mirrored) P = nozzle;
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
}
`,bs=`
uniform vec3 uCore, uMantle, uOuter;
uniform float uTime, uThrust, uCover;
uniform vec4 uHit[${so}];
varying vec2 vQ;
varying float vType, vSeed, vLife, vStrength;
${gt}
void main() {
    vec3 color = vec3(0.0);
    float cover = 0.0;              // how much of the background the flame hides; everything else only adds
    float flicker = 0.90 + 0.10 * fxNoise(vec2(uTime * 23.0, vSeed * 40.0));
    if (vType < 0.5) {
        float u = vQ.x * 1.85, v = vQ.y;
        // profile of the plume: narrow at the nozzle, swelling, then a long point
        float body = mix(0.72, 1.05, smoothstep(0.0, 0.16, v)) * pow(max(1.0 - v, 0.0), 0.55);
        float n = fxFbm(vec2(u * 2.3 + vSeed * 9.0, v * 6.5 - uTime * 11.0));
        float n2 = fxNoise(vec2(u * 5.0 - vSeed * 4.0, v * 15.0 - uTime * 21.0));
        // tongues: long licks that travel down the flame and reach far outside its body
        float lick = fxNoise(vec2(u * 2.7 + sin(v * 9.0 - uTime * 17.0) * 0.45 + vSeed * 3.0, v * 3.4 - uTime * 7.5));
        float ragged = (n - 0.5) * (0.08 + 0.9 * v) + (n2 - 0.5) * 0.5 * v + (max(0.5 - lick, 0.0) * 1.1 - max(lick - 0.5, 0.0) * 2.6) * smoothstep(0.08, 0.55, v);
        float r = max(abs(u + (n - 0.5) * 0.45 * v) / max(body, 0.04) + ragged, 0.0);
        float tip = 1.0 - smoothstep(0.66, 1.02, v + (n - 0.5) * 0.34 - (lick - 0.5) * 0.45);
        float start = smoothstep(0.0, 0.015, v);
        float side = 1.0 - smoothstep(1.4, 1.85, abs(u));
        float fire = exp(-fxSq(fxSq(r / 0.90))) * tip * side;
        float haze = exp(-fxSq(r / 1.2)) * tip * side;
        float core = exp(-fxSq(fxSq(r / 0.29))) * (1.0 - smoothstep(0.06, 0.34 + 0.3 * uThrust, v + (n - 0.5) * 0.3));
        float diamonds = 0.0;
        for (int i = 0; i < 3; i++) {
            float at = 0.17 + float(i) * 0.165;
            float shape = abs(v - at) / 0.060 + abs(u) / (0.46 * body + 0.02);
            diamonds += exp(-fxSq(shape)) * (1.0 - float(i) * 0.3);
        }
        // white-yellow inside, the mantle colour around it, deep at the torn edge and towards the tail
        float deep = clamp(smoothstep(0.25, 0.82, r) + v * 0.75, 0.0, 1.0);
        vec3 flame = mix(uMantle, uOuter, deep);
        // only the heart goes over white: the edge stays below it, so that it keeps its colour
        color = uOuter * haze * 0.20
            + flame * fire * (1.02 - 0.35 * v) * (0.20 + 1.6 * n * n) * (1.0 - 0.6 * core)
            + uCore * core * 2.3
            + mix(uCore, uMantle, 0.35) * diamonds * 0.8;
        color *= start * flicker;
        // fire, not gas: its body keeps the blue water behind it out of its colour
        cover = clamp(fire * (0.92 - 0.55 * v) * (0.45 + 0.9 * n), 0.0, 0.85) * start * uCover;
    } else if (vType < 1.5) {
        float r = length(vQ);
        if (r >= 1.0) discard;
        color = (uCore * exp(-fxSq(r / 0.19)) * 2.1 + uMantle * exp(-fxSq(r / 0.5)) * (1.0 - r) * 0.55) * flicker;
    } else if (vType < 2.5) {
        float r = length(vQ);
        if (r >= 1.0 || vStrength <= 0.001) discard;
        float n = fxFbm(vec2(atan(vQ.y, vQ.x) * 2.6, r * 5.0 - uTime * 3.2));
        float rings = pow(0.5 + 0.5 * sin(r * 21.0 - uTime * 13.0 + n * 6.0), 6.0);
        float foam = smoothstep(0.50, 0.90, fxNoise(vQ * 8.0 + vec2(uTime * 1.6, -uTime * 1.1))) * exp(-fxSq((r - 0.34) / 0.22));
        color = uMantle * (exp(-fxSq(r / 0.34)) * 0.62 + rings * exp(-r * 2.6) * 0.55) * (0.6 + 0.8 * n)
            + uCore * exp(-fxSq(r / 0.13)) * 1.25
            + mix(vec3(0.30, 0.46, 0.55), uMantle, 0.55) * foam * 0.62;
        color *= vStrength * (1.0 - smoothstep(0.7, 1.0, r)) * flicker;
    } else if (vType < 3.5) {
        float r = length(vQ);
        if (r >= 1.0) discard;
        float young = 1.0 - vLife;
        float sparkle = step(0.84, fxHash(vec2(vSeed * 100.0, floor(uTime * 17.0))));
        float bead = exp(-fxSq(r / 0.70)) * (1.0 - r * r);
        // lit from inside: young drops near the flame take its colour, the outer ones stay pale
        vec3 water = mix(vec3(0.50, 0.70, 0.90), uMantle * 1.2 + uCore * 0.45, young * young * young * 0.75);
        color = water * bead * (1.25 + 0.9 * young + 2.4 * sparkle) * vStrength * (1.0 - smoothstep(0.65, 1.0, vLife));
    } else if (vType > 5.5) {
        float r = length(vQ);
        if (r >= 1.0) discard;
        color = mix(uCore, uMantle, smoothstep(0.0, 0.55, vLife)) * exp(-fxSq(r / 0.6)) * (1.0 - r)
            * 4.2 * fxSq(1.0 - vLife) * smoothstep(0.0, 0.08, vLife);
    } else if (vType > 4.5) {
        float h = vQ.x;
        // fine jets that rise out of a foaming foot and end in drops; no closed sheet anywhere
        float bend = (fxNoise(vec2(vQ.y * 3.0 + vSeed * 9.0, h * 4.0 - uTime * 2.3)) - 0.5) * 0.28 * h;
        vec2 c = vec2(cos(vQ.y + bend), sin(vQ.y + bend));
        float strand = 1.0 - abs(2.0 * fxNoise(c * 24.0 + vec2(h * 1.6 - uTime * 1.9, vSeed * 5.0)) - 1.0);
        strand = fxSq(fxSq(strand)) * strand;
        float reach = 0.25 + 0.75 * fxNoise(c * 8.0 + vec2(uTime * 1.7, vSeed * 9.0));
        float jet = strand * (1.0 - smoothstep(reach * 0.45, reach, h));
        float foam = fxFbm(c * 13.0 + vec2(vSeed * 11.0, h * 7.0 - uTime * 3.6));
        float foot = (1.0 - smoothstep(0.0, 0.26, h)) * smoothstep(0.35, 0.8, foam);
        float bead = smoothstep(0.76, 0.90, fxNoise(c * 38.0 + vec2(h * 20.0 - uTime * 7.0, 3.0)))
            * smoothstep(0.12, 0.35, h) * (1.0 - smoothstep(reach, reach + 0.3, h));
        float heat = fxSq(1.0 - h) * (1.0 - h) * (0.55 + 0.45 * foam);
        // the flame colours the foot alone: half way up, orange and water blue would only add to grey
        vec3 water = mix(vec3(0.38, 0.62, 0.95), uMantle * 1.35 + uCore * 0.22, clamp(fxSq(heat) * 1.3, 0.0, 0.92));
        vec3 pale = mix(water, vec3(0.85, 0.95, 1.0), 0.75);
        color = water * (jet * 0.85 + foot * 0.55) + pale * (jet * jet * 0.55 + bead * 0.9);
        // soft where it leaves the water
        color *= 1.1 * vStrength * smoothstep(0.0, 0.08, h) * smoothstep(0.0, 0.1, vLife)
            * (1.0 - smoothstep(0.66, 1.0, vLife)) * (1.0 - smoothstep(0.86, 1.0, h));
    } else {
        float r = length(vQ);
        if (r >= 1.0) discard;
        float soft = fxSq(1.0 - r * r);
        if (soft < 0.05) discard;
        float n = fxNoise(vQ * 2.8 + vec2(vSeed * 37.0, -uTime * 1.3));
        float fine = fxNoise(vQ * 5.0 + vec2(vSeed * 11.0, -uTime * 4.0));
        float density = soft * (1.0 - r) * smoothstep(0.15, 0.95, n) * (0.55 + 0.9 * fine * fine);
        color = mix(vec3(0.30, 0.46, 0.60), uMantle * 1.1 + uCore * 0.18, 0.88 * (1.0 - 0.6 * vLife))
            * density * 1.45 * vStrength * sin(min(vLife * 1.1 + 0.1, 1.0) * 3.14159);
    }
    gl_FragColor = vec4(color, cover);
}
`;function Hs(t={}){let s=(t.nozzles||[]).slice(0,so),r=t.random||Math.random,c=Ts[t.kind==="red"?"red":"white"],e=10,u=[],R=[];for(let V=0;V<=e;V++)u.push(-1,V/e,0,1,V/e,0);for(let V=0;V<e;V++){let se=V*2;R.push(se,se+1,se+3,se,se+3,se+2)}let T=[],d=[];T.push(...u),d.push(...R);let n=[],x=(V,se)=>{for(let Z=0;Z<s.length;Z++)for(let ie=0;ie<se;ie++){let re=V===4?(ie+r()*.7)/se:r();n.push(V,Z,re,r())}};x(2,1),x(4,gs);for(let V=0;V<s.length;V++)for(let se=0;se<2;se++)for(let Z=0;Z<Kr;Z++)n.push(5,V,Z/Kr,se);x(3,Es),x(0,1),x(1,1),x(6,ys);let y=new ro;y.setAttribute("position",new at(T,3)),y.setIndex(d),y.setAttribute("iData",new No(new Float32Array(n),4)),y.instanceCount=n.length/4;let a=[],b=[],p=[];for(let V=0;V<so;V++)a.push(new Se),b.push(new Se(0,-1,0,0)),p.push(new Se);let H=V=>new Pe(V[0],V[1],V[2]),I={uPos:{value:a},uDir:{value:b},uHit:{value:p},uBend:{value:new Q},uTime:{value:0},uViewH:{value:1080},uThrust:{value:0},uSplash:{value:c.splash},uCover:{value:c.cover},uCrown:{value:new Ke(c.crown[0],c.crown[1])},uCore:{value:H(c.core)},uMantle:{value:H(c.mantle)},uOuter:{value:H(c.outer)}},F=t.field;F&&Object.assign(I,{waterFieldMap:F.uniforms.waterFieldMap,waterFieldInfo:F.uniforms.waterFieldInfo,waterFieldSub:F.uniforms.waterFieldSub});let N=Xt(Rs,bs,I);F&&(N.defines={WAVES:""}),N.blending=Mt,N.blendSrc=ht,N.blendDst=no;let M=new Fe(y,N);M.name="threedee-jets",M.frustumCulled=!1,M.renderOrder=16,M.visible=!1,Po(M,I.uViewH);let P=new Q,E=new Q,f=new Q,l=0,h=!1,_=r()*30,w=!1;function k(V,se){if(w)return;let Z=se||{},ie=V>0?Math.min(V,.1):0;_+=ie;let re=Z.time===void 0?_:Z.time%600,K=Z.thrust===void 0?0:Z.thrust;if(M.visible=K>=0&&s.length>0,!M.visible)return;let Y=Math.min(1,K);l=h?l+(Y-l)*(1-Math.exp(-ie*(Y>l?16:6))):Y,h=!0,I.uTime.value=re,I.uThrust.value=l;let j=Z.velocity;f.set(0,0,0),j&&(f.set(-j.x,-j.y*.3,-j.z).multiplyScalar(.3),f.lengthSq()>.25&&f.setLength(.5)),I.uBend.value.copy(f);let J=Z.waterY===void 0?-2.55:Z.waterY;for(let X=0;X<s.length;X++){let U=s[X];U.updateWorldMatrix(!0,!1);let q=U.matrixWorld.elements;P.set(q[12],q[13],q[14]),E.set(q[8],q[9],q[10]).normalize();let ce=1+.07*Math.sin(re*47+X*2.1)+.05*Math.sin(re*29+X*5.3),D=c.length*(1+1.5*l)*ce;a[X].set(P.x,P.y,P.z,D),b[X].set(E.x,E.y,E.z,c.width*(.92+.22*l));let C=typeof J=="number"?J:J[X],m=P.y-C,L=Math.max(-E.y,.2),S=D*2.1+.3,G=0;E.y<-.25&&m>-.05&&(G=1-Ne.smoothstep(m/L,D*.7,S),G*=.75+.25*l);let te=Math.min(Math.max(m,0)/L,S);p[X].set(P.x+(E.x+f.x)*te,C,P.z+(E.z+f.z)*te,G)}}function z(){w||(w=!0,M.parent&&M.parent.remove(M),y.dispose(),N.dispose())}return{object:M,update:k,dispose:z}}var ko=3,oa=.085,Ms=`
uniform float uViewH;
attribute vec3 aAlong;          // direction of the path at this point
attribute vec4 aShape;          // side -1..1, half width, taper, intensity
attribute vec3 aColor;
varying float vSide, vCoreShare, vIntensity, vTaper;
varying vec3 vColor;
void main() {
    float dist = max(distance(cameraPosition, position), 0.1);
    float pixel = 2.0 * dist / (projectionMatrix[1][1] * max(uViewH, 1.0));
    float halo = max(aShape.y * aShape.z, pixel * 2.5);
    // the white core is 2 to 4 pixels wide at the robots
    float core = clamp(aShape.y * 0.085, pixel * 0.75, pixel * 2.0) * (0.35 + 0.65 * aShape.z);
    vec3 side = cross(aAlong, cameraPosition - position);
    side = length(side) > 1e-6 ? normalize(side) : vec3(0.0, 1.0, 0.0);
    vSide = aShape.x;
    vCoreShare = core / halo;
    vIntensity = aShape.w;
    vTaper = aShape.z;
    vColor = aColor;
    gl_Position = projectionMatrix * viewMatrix * vec4(position + side * aShape.x * halo, 1.0);
}
`,Ss=`
varying float vSide, vCoreShare, vIntensity, vTaper;
varying vec3 vColor;
${gt}
void main() {
    float r = abs(vSide);
    float core = exp(-fxSq(r / max(vCoreShare, 0.02)));
    float glow = exp(-fxSq(r / max(vCoreShare * 3.2, 0.06)));
    float halo = fxSq(1.0 - r);
    vec3 color = vColor * (glow * 1.6 + halo * 0.34) + mix(vColor, vec3(1.0), 0.85) * core * 5.0;
    gl_FragColor = vec4(color * vIntensity * smoothstep(0.0, 0.2, vTaper), 1.0);
}
`;function As(t={}){let s=t.max||8,r=Math.max(8,t.segments||32),c=t.random||Math.random,e=Math.max(4,r>>2),u=r+1,R=e+1,T=u+ko*R,d=s*T*2,n=new Float32Array(d*3),x=new Float32Array(d*3),y=new Float32Array(d*4),a=new Float32Array(d*3),b=[];for(let U=0;U<s;U++){let q=U*T*2,ce=D=>{for(let C=0;C<D-1;C++){let m=q+C*2;b.push(m,m+1,m+3,m,m+3,m+2)}q+=D*2};ce(u);for(let D=0;D<ko;D++)ce(R)}let p=new tt,H=(U,q,ce)=>{let D=new Ue(U,q);return D.setUsage(oo),p.setAttribute(ce,D),D},I=[H(n,3,"position"),H(x,3,"aAlong"),H(y,4,"aShape"),H(a,3,"aColor")];p.setIndex(b);let F={uViewH:{value:1080}},N=Xt(Ms,Ss,F),M=new Fe(p,N);M.name="threedee-bolts",M.frustumCulled=!1,M.renderOrder=19,M.visible=!1,Po(M,F.uViewH);let P=[];for(let U=0;U<s;U++)P.push({active:!1,age:0,life:.3,width:oa,branches:2,strikes:0,seed:0,from:new Q,to:new Q,color:new Pe});let E=new Float32Array(u*3),f=new Float32Array(R*3),l=new Q,h=new Q,_=new Q,w=new Q,k=new Q,z=new Q,V=0,se=!1;function Z(U,q,ce,D,C){l.subVectors(q,U);let m=l.length()||1;l.divideScalar(m),h.set(0,1,0).cross(l),h.lengthSq()<1e-6&&h.set(1,0,0),h.normalize(),_.crossVectors(l,h);let L=D-1;for(let G=0;G<D;G++){let te=G/L;ce[G*3]=U.x+(q.x-U.x)*te,ce[G*3+1]=U.y+(q.y-U.y)*te,ce[G*3+2]=U.z+(q.z-U.z)*te}let S=C*m;for(let G=3;G<=L*2;G*=2){let te=Math.min(G,L),le=0,ve=0,ne=0,ae=0,A=-1;for(let W=1;W<L;W++){let we=W/L*te,he=Math.floor(we);he!==A&&(le=he===A+1?ne:he?c()-.5:0,ve=he===A+1?ae:he?c()-.5:0,ne=he+1<te?c()-.5:0,ae=he+1<te?c()-.5:0,A=he);let Re=we-he,He=(le+(ne-le)*Re)*S,ye=(ve+(ae-ve)*Re)*S;ce[W*3]+=h.x*He+_.x*ye,ce[W*3+1]+=h.y*He+_.y*ye,ce[W*3+2]+=h.z*He+_.z*ye}if(S*=.6,te===L)break}}function ie(U,q,ce,D,C,m,L){let S=ce-1;for(let G=0;G<ce;G++){let te=G/S,le=Math.max(0,G-1)*3,ve=Math.min(S,G+1)*3,ne=m?Math.pow(1-te,.7):Math.min(1,Math.min(te*7+.3,(1-te)*7+.3));for(let ae=0;ae<2;ae++){let A=(U+G*2+ae)*3,W=(U+G*2+ae)*4;n[A]=q[G*3],n[A+1]=q[G*3+1],n[A+2]=q[G*3+2],x[A]=q[ve]-q[le],x[A+1]=q[ve+1]-q[le+1],x[A+2]=q[ve+2]-q[le+2],y[W]=ae?1:-1,y[W+1]=D,y[W+2]=ne,y[W+3]=C,a[A]=L.r,a[A+1]=L.g,a[A+2]=L.b}}}function re(U){let q=P[U],ce=U*T*2,D=q.from.distanceTo(q.to);Z(q.from,q.to,E,u,.11*Math.min(1,2/Math.max(D,.01))+.02),ie(ce,E,u,q.width,1,!1,q.color);for(let C=0;C<ko;C++){let m=ce+(u+C*R)*2;if(C>=q.branches){f.fill(0),ie(m,f,R,0,0,!0,q.color);continue}let L=Math.floor((.18+.6*(C+c())/ko)*r);w.set(E[L*3],E[L*3+1],E[L*3+2]),l.subVectors(q.to,q.from),z.set(c()-.5,c()-.5,c()-.5).normalize(),k.copy(l).multiplyScalar(.16+c()*.14).addScaledVector(z,D*(.08+c()*.12)),k.add(w),Z(w,k,f,R,.2),ie(m,f,R,q.width*.62,.55,!0,q.color)}for(let C=0;C<I.length;C++)I[C].needsUpdate=!0}function K(U,q){let ce=U*T*2,D=u*2;for(let C=0;C<T*2;C++)y[(ce+C)*4+3]=C<D?q:y[(ce+C)*4+1]>0?q*.55:0;I[2].needsUpdate=!0}function Y(U,q,ce,D){if(se)return;let C=-1;for(let S=0;S<s;S++)if(!P[S].active){C=S;break}if(C<0){let S=-1;for(let G=0;G<s;G++){let te=P[G].age/P[G].life;te>S&&(S=te,C=G)}}let m=P[C],L=D||{};m.active=!0,m.age=0,m.life=Math.max(.05,L.life||.32),m.width=L.width||oa,m.branches=Math.max(0,Math.min(ko,L.branches===void 0?2:L.branches)),m.strikes=0,m.seed=c()*100,m.from.copy(U),m.to.copy(q),m.color.set(ce===void 0?2282478:ce),re(C),K(C,1),M.visible=!0}function j(U){if(se)return;let q=U>0?Math.min(U,.1):0;V+=q;let ce=0;for(let D=0;D<s;D++){let C=P[D];if(!C.active)continue;C.age+=q;let m=C.age/C.life;if(m>=1){C.active=!1,K(D,0);continue}ce++,(C.strikes===0&&m>.22||C.strikes===1&&m>.46)&&(C.strikes++,re(D));let L=m<.22?m:m<.46?m-.22:m-.46,S=m<.62?1-Math.min(.55,L*3):.55*Math.pow(1-(m-.62)/.38,1.5);S*=.88+.12*Math.sin(V*83+C.seed),K(D,S)}M.visible=ce>0}function J(){if(!se){for(let U=0;U<s;U++)P[U].active=!1,K(U,0);M.visible=!1}}function X(){se||(se=!0,M.parent&&M.parent.remove(M),p.dispose(),N.dispose())}return J(),{object:M,spawn:Y,update:j,clear:J,dispose:X}}var wt=16,ra=.08,na=.1,lr=12;function Ps(t={}){let s=t.max||18,r=ir(s*(wt+4)+lr*2),c=[];for(let M=0;M<s;M++)c.push({index:M,kind:"laser",color:new Pe,position:new Q,origin:new Q,direction:new Q(1,0,0),speed:0,age:0,fade:0,used:!1,placed:!1,seed:0,trail:new Float32Array(wt*3),times:new Float32Array(wt),head:0,count:0,handle:null}),c[M].handle={slot:M,stamp:0};let e=[];for(let M=0;M<lr;M++)e.push({age:9,position:new Q,color:new Pe,size:.3,seed:0});let u=new Q,R=0,T=0,d=0,n=r.args,x=!1;function y(M,P){if(x)return null;let E=null;for(let f=0;f<s;f++){let l=c[f];if(!l.used){if(l.fade<=0){E=l;break}E||(E=l)}}return E?(E.used=!0,E.placed=!1,E.kind=M||"laser",E.color.set(P===void 0?2282478:P),E.age=0,E.fade=0,E.count=0,E.head=0,T++,E.seed=T*.618034%1,E.handle={slot:E.index,stamp:T},E.handle):null}function a(M){if(!M)return null;let P=c[M.slot];return P&&P.used&&P.handle===M?P:null}function b(M,P,E,f,l){let h=e[R];R=(R+1)%lr,h.age=0,h.position.copy(M),h.color.copy(P),h.size=E,h.seed=f,h.power=l}function p(M,P,E,f,l){let h=a(M);if(h){if(h.position.copy(P),E&&E.lengthSq()>1e-8&&h.direction.copy(E).normalize(),h.speed=f||0,!h.placed){h.placed=!0,h.origin.copy(P),h.kind==="beam"&&h.origin.addScaledVector(h.direction,-h.speed),u.copy(h.origin).addScaledVector(h.direction,h.kind==="beam"?.05:.1);let _=h.kind==="plasma"||h.kind==="rocket";b(u,h.color,h.kind==="laser"?.3:_?.24:h.kind==="grenade"?.27:.42,h.seed,_?.4:1)}if(h.kind==="rocket"||h.kind==="grenade"){let _=l===void 0?d:l,w=(h.head+wt-1)%wt;(!h.count||_-h.times[w]>.028||_<h.times[w])&&(h.trail[h.head*3]=P.x,h.trail[h.head*3+1]=P.y,h.trail[h.head*3+2]=P.z,h.times[h.head]=_,h.head=(h.head+1)%wt,h.count<wt&&h.count++)}}}function H(M){let P=a(M);P&&(P.used=!1,P.fade=P.placed?na:0)}function I(M,P){let E=M.kind==="plasma"||M.kind==="rocket"?P*Math.min(1,.3+M.age*3.5):P,f=M.position,l=M.direction,h=M.color,_=f.distanceTo(M.origin),w=M.kind;if(w==="laser"||w==="beam"){let k=w==="beam"?M.speed:Math.min(_,Math.max(.35,Math.min(2,M.speed*.26))),z=f.x-l.x*k,V=f.y-l.y*k,se=f.z-l.z*k,Z=.93+.07*Math.sin(d*71+M.seed*40);if(w==="beam")n[0]=f.x,n[1]=f.y,n[2]=f.z,n[3]=.075,n[4]=z,n[5]=V,n[6]=se,n[7]=.075,n[8]=.5*E,n[9]=M.seed,n[10]=.35,r.push(Qe.STREAK,h),n[0]=z,n[1]=V,n[2]=se,n[3]=.008,n[4]=f.x,n[5]=f.y,n[6]=f.z,n[7]=.066,n[8]=E*Z,n[9]=M.seed,n[10]=1,r.push(Qe.STREAK,h);else{let ie=f.x-l.x*k*.38,re=f.y-l.y*k*.38,K=f.z-l.z*k*.38;n[0]=z,n[1]=V,n[2]=se,n[3]=.003,n[4]=ie,n[5]=re,n[6]=K,n[7]=.026,n[8]=.32*E,n[9]=0,n[10]=.85,r.push(Qe.TRAIL,h),n[0]=ie,n[1]=re,n[2]=K,n[3]=.026,n[4]=f.x,n[5]=f.y,n[6]=f.z,n[7]=.062,n[8]=E*Z,n[9]=.32,n[10]=.85,r.push(Qe.TRAIL,h)}n[0]=f.x,n[1]=f.y,n[2]=f.z,n[3]=.15,n[4]=f.x,n[5]=f.y,n[6]=f.z,n[7]=0,n[8]=.9*E*Z,n[9]=M.seed,n[10]=.8,r.push(Qe.GLOW,h)}else if(w==="plasma"){let k=Math.min(_,.62);n[0]=f.x-l.x*k,n[1]=f.y-l.y*k,n[2]=f.z-l.z*k,n[3]=.015,n[4]=f.x;let z=Math.min(1,.15+M.age*5);n[5]=f.y,n[6]=f.z,n[7]=.13*z,n[8]=.75*E*z,n[9]=M.seed,n[10]=.25,r.push(Qe.STREAK,h),n[0]=f.x,n[1]=f.y,n[2]=f.z,n[3]=.21*z,n[4]=f.x,n[5]=f.y,n[6]=f.z,n[7]=0,n[8]=E,n[9]=M.seed,n[10]=1,r.push(Qe.PLASMA,h)}else{let k=w==="rocket",z=k?.3:.45,V=f.x,se=f.y,Z=f.z,ie=1,re=M.count?M.times[(M.head+wt-1)%wt]:0,K=(k?.85:.6)*E;for(let Y=1;Y<=M.count;Y++){let j=(M.head+wt-Y)%wt,J=Math.max(0,1-(re-M.times[j])/z),X=M.trail[j*3],U=M.trail[j*3+1],q=M.trail[j*3+2];if((X-V)*(X-V)+(U-se)*(U-se)+(q-Z)*(q-Z)>1e-6){let ce=k?.016+.05*ie:.006+.008*ie,D=k?.016+.05*J:.006+.008*J;n[0]=X,n[1]=U,n[2]=q,n[3]=D,n[4]=V,n[5]=se,n[6]=Z,n[7]=ce,n[8]=K*ie,n[9]=Y<M.count&&ie>0?J/ie:0,n[10]=k?.3*ie*ie:.14,r.push(Qe.TRAIL,h),V=X,se=U,Z=q,ie=J}if(J<=0)break}if(k)n[0]=f.x-l.x*.34,n[1]=f.y-l.y*.34,n[2]=f.z-l.z*.34,n[3]=.012,n[4]=f.x-l.x*.08,n[5]=f.y-l.y*.08,n[6]=f.z-l.z*.08,n[7]=.075,n[8]=1.2*E,n[9]=M.seed,n[10]=1,r.push(Qe.STREAK,h),n[0]=f.x,n[1]=f.y,n[2]=f.z,n[3]=.17,n[4]=f.x,n[5]=f.y,n[6]=f.z,n[7]=0,n[8]=E,n[9]=M.seed,n[10]=.7,r.push(Qe.GLOW,h);else{let Y=Math.pow(.5+.5*Math.sin(d*22+M.seed*6),4);n[0]=f.x,n[1]=f.y,n[2]=f.z,n[3]=.1+.09*Y,n[4]=f.x,n[5]=f.y,n[6]=f.z,n[7]=0,n[8]=(.45+.85*Y)*E,n[9]=M.seed,n[10]=.35+.65*Y,r.push(Qe.GLOW,h)}}}function F(M){if(x)return;let P=M>0?Math.min(M,.1):0;d=(d+P)%600,r.uniforms.uTime.value=d,r.begin();for(let E=0;E<s;E++){let f=c[E];f.used?(f.age+=P,f.placed&&I(f,1)):f.fade>0&&(f.fade-=P,f.fade>0&&I(f,f.fade/na))}for(let E=0;E<lr;E++){let f=e[E];if(f.age>=ra)continue;let l=1-f.age/ra,h=f.position;n[0]=h.x,n[1]=h.y,n[2]=h.z,n[3]=f.size*(.7+.5*(1-l)),n[4]=h.x,n[5]=h.y,n[6]=h.z,n[7]=0,n[8]=Math.min(1,l*1.5)*f.power,n[9]=f.seed,n[10]=.85*f.power,r.push(Qe.STAR,f.color),f.age+=P}r.end()}function N(){x||(x=!0,r.dispose())}return r.end(),{object:r.mesh,acquire:y,set:p,release:H,update:F,dispose:N}}var zo=6,Co=15,aa=24;function ks(t={}){let s=t.max||240,r=t.random||Math.random,c=ir(s*3+zo),e=new Float32Array(s*Co),u=[];for(let E=0;E<aa;E++)u.push({color:new Pe,core:new Pe});let R=0,T=[];for(let E=0;E<zo;E++)T.push({age:9,position:new Q,color:new Pe,size:.3,seed:0});let d=0,n=new Pe,x=0,y=0,a=c.args,b=!1;function p(E,f){let l=R;return R=(R+1)%aa,u[l].color.set(E),u[l].core.set(f),l}function H(E,f,l,h,_,w,k,z,V,se,Z,ie,re){let K=x;x<s?x++:(K=y,y=(y+1)%s);let Y=K*Co;e[Y]=E,e[Y+1]=f,e[Y+2]=l,e[Y+3]=h,e[Y+4]=_,e[Y+5]=w,e[Y+6]=0,e[Y+7]=k,e[Y+8]=z,e[Y+9]=V,e[Y+10]=se,e[Y+11]=Z,e[Y+12]=r(),e[Y+13]=ie,e[Y+14]=re}function I(E,f,l){if(b||!E)return;let h=l||{},_=h.count===void 0?70:h.count,w=h.speed===void 0?3.6:h.speed,k=h.spread===void 0?.95:h.spread,z=h.life===void 0?.55:h.life,V=h.size===void 0?.0055:h.size,se=p(h.color===void 0?16738832:h.color,h.core===void 0?16773584:h.core),Z=f?f.x:0,ie=f?f.y:1,re=f?f.z:0,K=Math.hypot(Z,ie,re)||1;Z/=K,ie/=K,re/=K;for(let j=0;j<_;j++){let J=r()*2-1,X=r()*2-1,U=r()*2-1,q=Math.hypot(J,X,U)||1;J/=q,X/=q,U/=q,J*Z+X*ie+U*re<-.15&&(J=-J,X=-X,U=-U);let ce=Z+(J-Z)*k,D=ie+(X-ie)*k,C=re+(U-re)*k,m=Math.hypot(ce,D,C)||1,L=r()<.08,S=!L&&r()<.25,G=w*(.12+Math.pow(r(),2.2)*1.5)*(L?1.9:1)/m;ce*=G,D*=G,C*=G,H(E.x,E.y,E.z,ce,D,C,z*(L?1.2+r()*.8:.22+Math.pow(r(),1.4)*1.3),V*(.55+r()*.9)*(S?1.5:1),h.drag===void 0?1.7:h.drag,h.gravity===void 0?5.6:h.gravity,0,se,S?.004:.025+r()*r()*.085)}let Y=h.flash===void 0?Math.min(1.2,_/60):h.flash;if(Y>0){let j=T[d];d=(d+1)%zo,j.age=0,j.position.copy(E),j.color.set(h.color===void 0?16751162:h.color),j.size=.62*Y,j.seed=r()}}function F(E,f){if(b||!E)return;let l=f||{},h=l.count===void 0?24:l.count,_=l.speed===void 0?1.6:l.speed,w=p(l.color===void 0?10475775:l.color,16777215);for(let k=0;k<h;k++){let z=r()*Math.PI*2,V=_*(.15+r()*.6);H(E.x+Math.cos(z)*.06,E.y+.02,E.z+Math.sin(z)*.06,Math.cos(z)*V,_*(.35+r()*r()*1.3),Math.sin(z)*V,.5+r()*.7,.003+r()*r()*.008,.8,4.8,1,w,.004+r()*.01)}}function N(E,f){if(b)return;let l=E>0?Math.min(E,.05):0,h=f&&f.waterY!==void 0?f.waterY:-2.55;c.begin();for(let _=0;_<x;_++){let w=_*Co;e[w+6]+=l;let k=e[w+11]>.5,z=Math.exp(-e[w+9]*l);e[w+3]*=z,e[w+4]=e[w+4]*z-e[w+10]*l,e[w+5]*=z,e[w]+=e[w+3]*l,e[w+1]+=e[w+4]*l,e[w+2]+=e[w+5]*l;let V=e[w+6]>=e[w+7];if(e[w+1]<h&&e[w+4]<0&&(!k&&e[w+12]>.45&&e[w+4]<-.8?(e[w+1]=h,e[w+4]*=-.32,e[w+3]*=.6,e[w+5]*=.6,e[w+7]*=.75):V=!0),V){x--,_<x&&e.copyWithin(w,x*Co,(x+1)*Co),_--;continue}let Z=1-e[w+6]/e[w+7],ie=e[w],re=e[w+1],K=e[w+2],Y=e[w+3],j=e[w+4],J=e[w+5],X=e[w+8],U=u[e[w+13]],q=Math.min(e[w+14],e[w+6]);if(k){let ce=Math.sin(e[w+12]*90+e[w+6]*34)>.82?2.2:1;a[0]=ie-Y*q,a[1]=re-j*q,a[2]=K-J*q,a[3]=X,a[4]=ie,a[5]=re,a[6]=K,a[7]=X*1.6,a[8]=.85*ce*Math.min(1,Z*2.4),a[9]=e[w+12],a[10]=.3*ce,c.push(Qe.STREAK,U.color)}else{n.copy(U.color).lerp(U.core,Z*Z*Z);let ce=2.4*Math.min(1,Z*2),D=q*.5,C=.5*e[w+10],m=ie-Y*D,L=re-j*D-C*D*D,S=K-J*D,G=ie-Y*q,te=re-j*q-C*q*q,le=K-J*q;a[0]=G,a[1]=te,a[2]=le,a[3]=X*.6,a[4]=m,a[5]=L,a[6]=S,a[7]=X*1.1,a[8]=ce*.45,a[9]=0,a[10]=.45,c.push(Qe.TRAIL,U.color),a[0]=m,a[1]=L,a[2]=S,a[3]=X*1.1,a[4]=ie,a[5]=re,a[6]=K,a[7]=X*1.8,a[8]=ce,a[9]=.45,a[10]=.45+.55*Z,c.push(Qe.TRAIL,n),a[0]=ie,a[1]=re,a[2]=K,a[3]=X*3.2,a[4]=ie,a[5]=re,a[6]=K,a[7]=0,a[8]=ce*.55,a[9]=e[w+12],a[10]=.35*Z,c.push(Qe.GLOW,n)}}for(let _=0;_<zo;_++){let w=T[_];if(w.age>=.16)continue;let k=1-w.age/.16,z=w.position;a[0]=z.x,a[1]=z.y,a[2]=z.z,a[3]=w.size*(.75+.6*(1-k)),a[4]=z.x,a[5]=z.y,a[6]=z.z,a[7]=0,a[8]=k*Math.sqrt(k),a[9]=w.seed,a[10]=1,c.push(Qe.STAR,w.color),w.age+=l}c.end()}function M(){if(!b){x=0;for(let E=0;E<zo;E++)T[E].age=9;c.begin(),c.end()}}function P(){b||(b=!0,x=0,c.dispose())}return c.end(),{object:c.mesh,burst:I,spray:F,update:N,clear:M,dispose:P,get count(){return x}}}var Do=Object.freeze({red:Object.freeze({color:16736256,core:16762440}),white:Object.freeze({color:16736256,core:16762440,rim:1558758}),nova:Object.freeze({color:9062143,core:15128319,rim:4156415})}),lt=Object.freeze({FLAME:0,BALL:1,SMOKE:2,FLASH:3,POOL:4,EMBER:5}),Jt=28,cr=24,Fo=8,ia=2762283,zs=`
uniform float uViewH;
attribute vec4 iPos;        // spawn point or centre, type
attribute vec4 iShape;      // half width or radius, height, age 0..1, seed
attribute vec4 iAxis;       // lean x z, soft floor, age in seconds
attribute vec4 iBody;       // rgb, alpha
attribute vec4 iCore;       // rgb, heat
attribute vec4 iRim;        // rgb, amount
varying vec2 vQ;
varying vec3 vWorld;
varying vec4 vShape, vBody, vCore, vRim;
varying vec3 vInfo;         // type, floor, age in seconds
void main() {
    float type = iPos.w;
    float x = position.x, y = position.y;       // x -1..1, y 0..1
    vShape = iShape;
    vBody = iBody;
    vCore = iCore;
    vRim = iRim;
    vInfo = vec3(type, iAxis.z, iAxis.w);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 centre = iPos.xyz;
    vec3 P;
    float pull = 0.0;       // depth only: how far towards the eye the fragment counts
    if (type < 0.5) {
        vec3 axis = normalize(vec3(iAxis.x, 1.0, iAxis.y));
        vec3 side = cross(axis, cameraPosition - centre);
        side = length(side) > 1e-5 ? normalize(side) : right;
        float v = y * 1.2 - 0.1;
        P = centre + axis * (iShape.y * v) + side * x * iShape.x;
        vQ = vec2(x, v);
        pull = iShape.x * 0.5;
    } else if (type > 3.5 && type < 4.5) {
        float r = iShape.x;
        P = centre + vec3(x * r, 0.02, (y * 2.0 - 1.0) * r * 0.8);
        vQ = vec2(x, y * 2.0 - 1.0);
        // waves must not cut the light lying on them
        pull = 0.32;
        if (cameraPosition.y < centre.y + 0.05) P = centre;
    } else if (type > 4.5) {
        float pixel = 2.0 * max(distance(cameraPosition, centre), 0.1) / (projectionMatrix[1][1] * max(uViewH, 1.0));
        float r = max(iShape.x, pixel * 1.3);
        P = centre + right * x * r + up * (y * 2.0 - 1.0) * r * 2.4;
        vQ = vec2(x, y * 2.0 - 1.0);
    } else {
        vec2 q = vec2(x, y * 2.0 - 1.0);
        P = centre + (right * q.x + up * q.y) * iShape.x;
        vQ = q;
        pull = iShape.x * (type > 2.5 ? 0.6 : 0.35);
    }
    vWorld = P;
    gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
    if (pull > 0.0) {
        vec3 to = cameraPosition - P;
        float d = length(to);
        vec4 near_ = projectionMatrix * viewMatrix * vec4(P + to * (min(pull, d * 0.5) / max(d, 1e-4)), 1.0);
        gl_Position.z = near_.z / near_.w * gl_Position.w;
    }
}
`,Cs=`
uniform float uTime;
varying vec2 vQ;
varying vec3 vWorld;
varying vec4 vShape, vBody, vCore, vRim;
varying vec3 vInfo;
uniform sampler2D uNoise;
${gt}
// the value noise of effect-noise.js from a table: the same look for one fetch instead of four hashes
float nz(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0, 0.0).r;
}
float fbm(vec2 p) { return nz(p) * 0.62 + nz(p * 2.17 + 19.1) * 0.38; }
// heat 0 .. 1 to colour: deep red at the torn edge, the body colour, then the heart
vec3 ramp(float t) {
    vec3 deep = vBody.rgb * vec3(0.36, 0.14, 0.45);
    vec3 c = mix(deep, vBody.rgb, smoothstep(0.08, 0.50, t));
    return mix(c, vCore.rgb, smoothstep(0.55, 0.98, t));
}
void main() {
    float type = vInfo.x;
    float age = vShape.z, seed = vShape.w, seconds = vInfo.z;
    vec3 color = vec3(0.0);
    float cover = 0.0;
    float ground = smoothstep(vInfo.y - 0.035, vInfo.y + 0.075, vWorld.y);
    if (type < 0.5) {
        float u = vQ.x, v = vQ.y;
        // most of the quad beside the tongue is empty: leave before the noise
        if (abs(u) > 0.62 * clamp(1.25 - v, 0.0, 1.0) + 0.62 * clamp(v, 0.0, 1.0) + 0.12) discard;
        float t = seconds + seed * 37.0;
        float n1 = nz(vec2(u * 1.6 + seed * 11.0, v * 2.4 - t * 3.1));
        float n2 = nz(vec2(u * 3.9 - seed * 7.0, v * 5.2 - t * 6.4));
        float n3 = nz(vec2(u * 8.0 + seed * 3.0, v * 11.0 - t * 10.0));
        float high = clamp(v, 0.0, 1.0);
        // the tongue whips: the higher, the farther from its foot
        float x = u + ((n1 - 0.5) * 1.15 + sin(v * 5.0 - t * 8.5) * 0.17 + (n2 - 0.5) * 0.42) * high;
        float width = 0.60 * sqrt(clamp((v + 0.08) / 0.26, 0.0, 1.0)) * pow(max(1.0 - high, 0.0), 0.62) + 0.015;
        float d = 1.0 - abs(x) / width;
        float body = d + (n1 * 0.55 + n2 * 0.30 + n3 * 0.15 - 0.5) * (0.30 + 2.3 * high) - max(v - 0.62, 0.0) * 1.3;
        // the end of a tongue: it lets go of its foot and the rest flies up in scraps
        float dying = smoothstep(0.52, 1.0, age);
        body -= dying * (1.0 - smoothstep(dying * 0.5 - 0.25, dying * 0.5 + 0.35, v)) * 1.7 + dying * dying * 0.5;
        float a = smoothstep(0.0, 0.24, body) * (1.0 - smoothstep(0.86, 1.0, abs(u))) * (1.0 - smoothstep(0.9, 1.08, v))
            * smoothstep(-0.10, 0.13, v + (n2 - 0.5) * 0.10) * vBody.a * ground;
        if (a < 0.004) discard;
        float heart = exp(-fxSq(fxSq((x + (n3 - 0.5) * 0.3) / (width * 0.58)))) * (1.0 - smoothstep(0.03, 0.24 + 0.55 * n2 * n2, v)) * (1.0 - dying);
        float heat = clamp(body * 0.55 + (1.0 - high) * 0.56 - 0.20 + (n2 - 0.5) * 0.6 + (n3 - 0.5) * 0.34, 0.0, 0.92);
        a *= 1.0 - high * 0.55 * (1.0 - smoothstep(0.25, 0.7, n2));
        heat = max(heat, heart * (0.62 + 0.55 * n1));
        vec3 flame = ramp(heat) * (0.85 + 0.35 * heat + 1.9 * fxSq(fxSq(heat)));
        float edge = (1.0 - smoothstep(0.05, 0.70, body)) * vRim.a * (0.20 + 0.65 * smoothstep(0.1, 0.7, v));
        flame = mix(flame, vRim.rgb * 1.25, edge);
        color = flame * a * vCore.a;
        // the body hides what is behind, so that orange stays orange over blue water
        cover = a * (0.97 - 0.30 * heat - 0.14 * high) * (1.0 - edge * 0.5);
    } else if (type < 2.5) {
        bool ball = type < 1.5;
        float r = length(vQ);
        if (r >= 1.0) discard;
        float c = cos(seed * 6.283), s = sin(seed * 6.283);
        vec2 turned = vec2(c * vQ.x - s * vQ.y, s * vQ.x + c * vQ.y);
        // noise that rolls outwards from the middle and rises with age
        vec2 flow = vec2(seed * 31.0, seed * 17.0 - seconds * (ball ? 1.5 : 0.55));
        float warp = nz(turned * 1.7 + flow) - 0.5;
        float n = fbm(turned * 2.7 * (1.0 - 0.22 * age) + warp * 1.5 + flow);
        float n2 = fbm(vQ * (ball ? 3.1 : 4.4) + warp * 1.2 - vec2(seed * 13.0, seconds * (ball ? 2.6 : 0.9)));
        float shape = r + (n - 0.5) * 1.15 + (n2 - 0.5) * 0.45;
        // smoke frays while it dies
        float dens = (1.0 - smoothstep(0.50 - 0.20 * age, 0.86, shape + age * age * 0.18)) * (1.0 - smoothstep(0.80, 1.0, r));
        float a = dens * vBody.a * ground;
        if (a < 0.004) discard;
        // smoke: dark, with the cool sky on top and the fire below it
        float top = clamp(vQ.y * 0.7 + 0.45 + (n - 0.5) * 1.4, 0.0, 1.0);
        float under = clamp(0.55 - vQ.y * 0.8 + (n2 - 0.5) * 1.2, 0.0, 1.0);
        float lump = smoothstep(0.34, 0.68, n2);
        vec3 smoke = (ball ? vec3(0.010, 0.009, 0.013) : vRim.rgb * 0.55) * (0.4 + 1.3 * lump)
            + vec3(0.050, 0.085, 0.140) * fxSq(top) * lump * (0.5 + n)
            + vBody.rgb * fxSq(under) * (1.0 - 0.6 * lump) * vCore.a * 0.30 * fxSq(1.0 - age);
        if (ball) {
            float hot = 1.0 - smoothstep(0.04, 0.70, age);
            float cell = hot * 1.05 - r * 0.50 + (n2 - 0.52) * 1.55 + (n - 0.5) * 0.9 - 0.08;
            float burning = smoothstep(-0.06, 0.30, cell) * smoothstep(0.0, 0.16, hot);
            // the folds of a young fireball glow dark red, they are not yet soot
            smoke = mix(smoke, ramp(0.12) * 0.8, smoothstep(0.35, 0.85, hot));
            float heat = clamp(cell * 0.90 + 0.04, 0.0, 1.0);
            vec3 flame = ramp(heat) * (0.62 + 0.50 * heat + 1.7 * fxSq(fxSq(heat)));
            flame = mix(flame, vRim.rgb * 1.1, (1.0 - smoothstep(0.0, 0.45, dens)) * vRim.a * 0.7);
            // embers glow on in the folds of the young smoke
            smoke += vBody.rgb * smoothstep(0.66, 0.80, n2) * (1.0 - smoothstep(0.30, 0.70, age)) * 0.45;
            vec3 both = mix(smoke, flame, burning);
            float hide = mix(0.68, 0.96 - 0.30 * heat, burning);
            a *= mix(0.80, 1.0, burning);
            color = both * a;
            cover = a * hide;
        } else {
            color = smoke * a;
            cover = a;
        }
    } else if (type < 3.5) {
        float r = length(vQ);
        float an = atan(vQ.y, vQ.x);
        vec2 ring = vec2(cos(an), sin(an));
        float torn = nz(ring * 3.2 + seed * 23.0);
        float spikes = nz(ring * 8.0 - seed * 11.0);
        float reach = 0.34 + 0.40 * torn + 0.34 * spikes * spikes * spikes;
        float body = 1.0 - smoothstep(reach * 0.35, reach, r + (nz(vQ * 6.0 + seed * 7.0) - 0.5) * 0.26);
        float edge = 1.0 - smoothstep(0.82, 1.0, r);
        color = (mix(vBody.rgb * 1.3, vCore.rgb * 2.2, body) * body + vec3(1.0, 0.95, 0.86) * exp(-fxSq(r / 0.24)) * 5.0
            + vBody.rgb * fxSq(max(1.0 - r, 0.0)) * 0.55) * edge * vBody.a * ground;
        cover = body * 0.35 * vBody.a * ground;
    } else if (type < 4.5) {
        float r = length(vQ);
        if (r >= 1.0) discard;
        if (r > 0.97) discard;
        // broken into glints that lie flat on the water
        float n = nz(vec2(vWorld.x * 5.5, vWorld.z * 17.0 - uTime * 2.6));
        float n2 = nz(vec2(vWorld.x * 2.1 + uTime * 0.7, vWorld.z * 5.0 + uTime * 0.9));
        float glint = smoothstep(0.48, 0.92, n * 0.65 + n2 * 0.45);
        float flick = 0.82 + 0.36 * nz(vec2(uTime * 9.0, seed * 40.0));
        color = vBody.rgb * vec3(1.0, 1.35, 1.0) * (fxSq(fxSq(1.0 - r * r)) * 0.30 + glint * fxSq(1.0 - r) * (1.0 - r * 0.5) * 2.0) * vBody.a * flick;
    } else {
        float r = length(vQ);
        if (r >= 1.0) discard;
        color = mix(vCore.rgb, vBody.rgb, smoothstep(0.0, 0.5, age)) * fxSq(1.0 - r * r) * 3.4 * vBody.a * ground;
    }
    gl_FragColor = vec4(color, clamp(cover, 0.0, 1.0));
}
`;function Fs(t={}){let s=Math.max(8,Math.min(96,t.max||96)),r=t.random||Math.random,c=s+Fo,e=new Float32Array(s*Jt),u=new Int32Array(c),R=new Float32Array(c),T=new Int32Array(s),d=0,n=0,x=0,y=[];for(let D=0;D<Fo;D++)y.push({x:0,y:0,z:0,heat:0,shown:0,seed:0,listed:!1,color:new Pe});let a=new ro;a.setAttribute("position",new Ue(new Float32Array([-1,0,0,1,0,0,1,1,0,-1,1,0]),3)),a.setIndex([0,1,2,0,2,3]);let b=new En(new Float32Array(c*cr),cr);b.setUsage(oo),["iPos","iShape","iAxis","iBody","iCore","iRim"].forEach((D,C)=>{a.setAttribute(D,new gn(b,4,C*4))}),a.instanceCount=0;let p=b.array,H=new Uint8Array(256*256);for(let D=0;D<H.length;D++)H[D]=r()*256;let I=new dt(H,256,256,Eo,Bt);I.wrapS=I.wrapT=ao,I.minFilter=I.magFilter=ot,I.generateMipmaps=!1,I.unpackAlignment=1,I.needsUpdate=!0;let F={uTime:{value:0},uViewH:{value:1080},uNoise:{value:I}},N=new rt({vertexShader:zs,fragmentShader:Cs,uniforms:F,transparent:!0,depthWrite:!1,depthTest:!0,blending:Mt,blendSrc:ht,blendDst:no,side:Dt,forceSinglePass:!0}),M=new Fe(a,N);M.name="threedee-fire",M.frustumCulled=!1,M.renderOrder=17,M.visible=!1;let P=new Se;M.onBeforeRender=function(D){D.getCurrentViewport(P),F.uViewH.value!==P.w&&(F.uViewH.value=P.w,N.uniformsNeedUpdate=!0)};let E=new Pe,f=new Pe,l=new Pe,h=-2.55,_=0,w=!1;function k(){n=0,x=0,d=s;for(let D=0;D<s;D++)T[D]=s-1-D;for(let D=0;D<Fo;D++)y[D].heat=0,y[D].shown=0,y[D].listed=!1}k();function z(){if(d>0){let m=T[--d];return u[n++]=m,x++,m}let D=0,C=-1e9;for(let m=0;m<s;m++){let L=m*Jt,S=e[L+9],G=e[L+6]/e[L+7]+(S===lt.EMBER?.5:S===lt.FLASH?-.5:0);G>C&&(C=G,D=m)}return D}function V(D,C,m,L,S,G){let le=z()*Jt;return e.fill(0,le,le+Jt),e[le]=C,e[le+1]=m,e[le+2]=L,e[le+7]=S,e[le+8]=G,e[le+9]=D,e[le+10]=r(),e[le+13]=m-h<.45?m:h,e[le+14]=E.r,e[le+15]=E.g,e[le+16]=E.b,e[le+17]=f.r,e[le+18]=f.g,e[le+19]=f.b,e[le+20]=l.r,e[le+21]=l.g,e[le+22]=l.b,e[le+26]=1,le}function se(D){E.set(D.color===void 0?Do.red.color:D.color),f.set(D.core===void 0?Do.red.core:D.core),l.set(D.rim===void 0?0:D.rim)}function Z(D,C,m,L){let S=null,G=1.5,te=y[0];for(let ve=0;ve<Fo;ve++){let ne=y[ve];if(ne.heat<te.heat&&(te=ne),ne.heat<=.02)continue;let ae=(ne.x-D)*(ne.x-D)+(ne.z-m)*(ne.z-m);ae<G&&(G=ae,S=ne)}S||(S=te,S.x=D,S.y=C,S.z=m,S.heat=0,S.shown=0,S.seed=r());let le=L/(S.heat+L+.6);S.x+=(D-S.x)*le,S.y+=(C-S.y)*le,S.z+=(m-S.z)*le,S.heat=Math.min(2.4,S.heat+L),S.color.copy(E)}function ie(D,C,m,L,S){let G=V(lt.EMBER,D,C,m,.45+r()*.65,.004+r()*.005);e[G+3]=(r()-.5)*L,e[G+4]=S*(.5+r()),e[G+5]=(r()-.5)*L,e[G+24]=1.2,e[G+25]=.25}function re(D,C){if(w||!D)return;let m=C||{};se(m);let L=(m.size===void 0?.4:m.size)*(.8+r()*.45),S=(m.life===void 0?.7:m.life)*(.8+r()*.4),G=V(lt.FLAME,D.x,D.y,D.z,S,L),te=m.lean;e[G+11]=(typeof te=="number"?te:te&&te.x||0)+(r()-.5)*.22,e[G+12]=(te&&typeof te!="number"&&te.z||0)+(r()-.5)*.15,e[G+20+3]=m.rim===void 0?0:1,e[G+27]=.25+r()*.11,e[G+4]=.04+r()*.08,r()<.22&&ie(D.x,D.y+L*.6,D.z,.5,.7),D.y-h<.5&&Z(D.x,D.y,D.z,L*.24)}function K(D,C,m,L,S,G){let te=V(D,C,m,L,S,G);return e[te+24]=3.2,te}function Y(D,C){if(w||!D)return;let m=C||{};E.set(Do.red.color),f.set(Do.red.color),l.set(m.color===void 0?ia:m.color);let L=(m.size===void 0?.4:m.size)*(.85+r()*.3),S=(m.life===void 0?1.6:m.life)*(.85+r()*.3),G=K(lt.SMOKE,D.x,D.y,D.z,S,L*.5);e[G+3]=(r()-.5)*.12,e[G+4]=(m.rise===void 0?.45:m.rise)*(.8+r()*.4),e[G+5]=(r()-.5)*.12,e[G+24]=.25,e[G+26]=.3+r()*.2}function j(D,C){if(w||!D)return;let m=C||{};se(m);let L=m.size===void 0?1.2:m.size,S=m.smoke===void 0?1:m.smoke,G=m.rim===void 0?0:1,te=D.x,le=D.y,ve=D.z,ne=le-h<.45,ae=V(lt.FLASH,te,le+L*(ne?.2:0),ve,.11,L*.72);for(let W=0;W<9;W++){let we=W*2.39996+r()*.8,he=W===0?0:.35+r()*.65,Re=W===0?.35:r(),He=Math.cos(we)*he,ye=Math.sin(we)*he*.7,Ye=ne?Re:Re*2-1,De=L*(W===0?.4:.21+r()*.13);ae=K(lt.BALL,te+He*L*.12,le+L*.14+Ye*L*.1,ve+ye*L*.12,W===0?1.15:.9+r()*.5,De),e[ae+3]=He*L*1.25,e[ae+4]=Ye*L*1.35,e[ae+5]=ye*L*1.25,e[ae+25]=(.7+r()*1.1)*(ne?L:.35),e[ae+23]=G,e[ae+26]=.5,e[ae+27]=S}for(let W=0;W<7;W++){let we=W/7*Math.PI*2+r()*.7,he=Math.cos(we),Re=Math.sin(we);ae=V(lt.FLAME,te+he*L*.12,le,ve+Re*L*.09,.28+r()*.22,L*(.34+r()*.3)),e[ae+3]=he*L*.9,e[ae+5]=Re*L*.6,e[ae+11]=he*.6,e[ae+12]=Re*.4,e[ae+23]=G,e[ae+24]=3.5,e[ae+27]=.34+r()*.14}for(let W=0;W<9;W++)ie(te,le+L*.2,ve,L*4.2,L*1.8);let A=Math.round(3*Math.min(1.5,S));for(let W=0;W<A;W++)l.set(ia),ae=K(lt.SMOKE,te+(r()-.5)*L*.35,le+L*(.35+.15*W),ve+(r()-.5)*L*.25,.95+r()*.35,L*.2),e[ae+6]=-(.18+.09*W),e[ae+4]=(ne?.45:.15)+r()*.3,e[ae+24]=.3,e[ae+26]=.7;Z(te,ne?le:h,ve,ne?2.2*Math.min(1.2,L):Math.max(0,1.6-(le-h)))}function J(D,C,m){let L=Math.min(1,Math.max(0,(m-D)/(C-D)));return L*L*(3-2*L)}function X(D,C){let m=D*cr;if(C>=s){let A=y[C-s];p[m]=A.x,p[m+1]=A.y,p[m+2]=A.z,p[m+3]=lt.POOL,p[m+4]=.8+.55*Math.min(A.shown,1.6),p[m+5]=0,p[m+6]=0,p[m+7]=A.seed,p[m+8]=0,p[m+9]=0,p[m+10]=h,p[m+11]=0,p[m+12]=A.color.r,p[m+13]=A.color.g,p[m+14]=A.color.b,p[m+15]=Math.min(1.15,A.shown)*1,p.fill(0,m+16,m+cr);return}let L=C*Jt,S=e[L+9],G=e[L+6],te=Math.max(0,G)/e[L+7],le=e[L+8],ve=0,ne=1,ae=1;if(S===lt.FLAME){let A=.45+.55*J(0,.28,te);ve=e[L+8]*A*(1-.12*J(.6,1,te)),le=e[L+8]*e[L+27]*(.7+.3*A)*1.5,ne=J(0,.14,te)*(1-J(.78,1,te)),ae=1}else S===lt.BALL?(le=e[L+8]*(.55+1.05*(1-(1-te)*(1-te)*(1-te))),ne=J(0,.05,te)*(1-J(.4,1,te))*(1-J(.3,.6,te)*(1-Math.min(1,e[L+27]))),ae=e[L+26]):S===lt.SMOKE?(le=e[L+8]*(.8+1.5*te),ne=G<0?0:.72*J(0,.22,te)*(1-J(.4,1,te)),ae=e[L+26]*(1-te)):S===lt.FLASH?(le=e[L+8]*(.55+.45*J(0,.5,te)),ne=1-J(.35,1,te)):ne=1-J(.55,1,te);p[m]=e[L],p[m+1]=e[L+1],p[m+2]=e[L+2],p[m+3]=S,p[m+4]=le,p[m+5]=ve,p[m+6]=te,p[m+7]=e[L+10],p[m+8]=e[L+11],p[m+9]=e[L+12],p[m+10]=e[L+13],p[m+11]=G,p[m+12]=e[L+14],p[m+13]=e[L+15],p[m+14]=e[L+16],p[m+15]=ne,p[m+16]=e[L+17],p[m+17]=e[L+18],p[m+18]=e[L+19],p[m+19]=ae,p[m+20]=e[L+20],p[m+21]=e[L+21],p[m+22]=e[L+22],p[m+23]=e[L+23]}function U(D,C){if(w)return;let m=D>0?Math.min(D,.05):0;C&&typeof C.waterY=="number"&&(h=C.waterY),_=(_+m)%600,F.uTime.value=_;let L=0;for(let ne=0;ne<n;ne++){let ae=u[ne];if(ae>=s){let W=y[ae-s];if(W.heat*=Math.exp(-2.4*m),W.shown+=(W.heat-W.shown)*(1-Math.exp(-14*m)),W.heat<.02&&W.shown<.02){W.heat=0,W.listed=!1;continue}u[L++]=ae;continue}let A=ae*Jt;if(e[A+6]+=m,e[A+6]>=e[A+7]){T[d++]=ae,x--;continue}if(e[A+6]>0){let W=Math.exp(-e[A+24]*m);e[A+3]*=W,e[A+4]=e[A+4]*W+e[A+25]*m,e[A+5]*=W,e[A]+=e[A+3]*m,e[A+1]+=e[A+4]*m,e[A+2]+=e[A+5]*m}u[L++]=ae}n=L;for(let ne=0;ne<Fo;ne++){let ae=y[ne];!ae.listed&&ae.heat>0&&(ae.listed=!0,u[n++]=s+ne)}let S=C&&C.camera,G=S?S.matrixWorld.elements:null,te=G?-G[8]:0,le=G?-G[9]:0,ve=G?-G[10]:-1;for(let ne=0;ne<n;ne++){let ae=u[ne];if(ae>=s){R[ae]=1e6;continue}let A=ae*Jt;R[ae]=e[A]*te+e[A+1]*le+e[A+2]*ve}for(let ne=1;ne<n;ne++){let ae=u[ne],A=R[ae],W=ne-1;for(;W>=0&&R[u[W]]<A;)u[W+1]=u[W],W--;u[W+1]=ae}for(let ne=0;ne<n;ne++)X(ne,u[ne]);a.instanceCount=n,M.visible=n>0,n&&(b.needsUpdate=!0)}function q(){w||(k(),a.instanceCount=0,M.visible=!1)}function ce(){w||(w=!0,M.parent&&M.parent.remove(M),a.dispose(),N.dispose(),I.dispose())}return{object:M,flame:re,explosion:j,smoke:Y,update:U,clear:q,dispose:ce,get count(){return x}}}return Na(Ds);})();
