import*as m from"./three-0.188.0.module.min.js";import{BackSide as mt,BoxGeometry as pt,BufferGeometry as vt,Color as Ie,Float32BufferAttribute as Ze,HalfFloatType as gt,LinearFilter as xt,LinearMipmapLinearFilter as yt,Mesh as Ke,OrthographicCamera as wt,RedFormat as bt,RepeatWrapping as Ye,ShaderMaterial as $e,UniformsUtils as Mt,Vector3 as Je,Vector4 as St,WebGLRenderTarget as Tt,warnOnce as Ct}from"./three-0.188.0.module.min.js";var He=512,tt=32,et=new St;function _t(g,e){let r=g.value;Object.defineProperty(g,"value",{get:()=>r,set:c=>{Ct(e),r=c}})}var ke=class g extends Ke{constructor(){let e=g.SkyShader,r=new $e({name:e.name,uniforms:Mt.clone(e.uniforms),vertexShader:e.vertexShader,fragmentShader:e.fragmentShader,side:mt,depthWrite:!1});super(new pt(1,1,1),r),_t(r.uniforms.turbidity,'Sky: "turbidity" has been deprecated. Multiply "mieCoefficient" by turbidity / 2 instead.'),this.isSky=!0,this._noiseTarget=new Tt(He,He,{type:gt,format:bt,depthBuffer:!1,generateMipmaps:!0,minFilter:yt,magFilter:xt,wrapS:Ye,wrapT:Ye});let c=new vt;c.setAttribute("position",new Ze([-1,3,0,-1,-1,0,3,-1,0],3)),c.setAttribute("uv",new Ze([0,2,0,0,2,0],2)),this._noiseMesh=new Ke(c,new $e({name:We.name,vertexShader:We.vertexShader,fragmentShader:We.fragmentShader,depthTest:!1,depthWrite:!1})),this._noiseMesh.frustumCulled=!1;let x=new wt(-1,1,1,-1,0,1),s=this._noiseTarget,u=this._noiseMesh,S=!0;r.uniforms.noiseMap.value=s.texture,r.onBeforeRender=function(y,E,B){S===!0&&(S=!1,h(y,B)),y.getCurrentViewport(et),r.uniforms.pixelAngle.value=2/(B.projectionMatrix.elements[5]*et.w),r.uniforms.cameraDirection.value.setFromMatrixColumn(B.matrixWorld,2).negate()};function h(y,E){let B=y.getRenderTarget(),f=y.getActiveCubeFace(),F=y.getActiveMipmapLevel(),U=y.xr.enabled,ie=y.shadowMap.autoUpdate;y.xr.enabled=!1,y.shadowMap.autoUpdate=!1,y.setRenderTarget(s),y.render(u,x),y.xr.enabled=U,y.shadowMap.autoUpdate=ie,y.setRenderTarget(B,f,F);let H=E.viewport;H!==void 0&&y.state.viewport(H)}}dispose(){super.dispose(),this.geometry.dispose(),this.material.dispose(),this._noiseTarget.dispose(),this._noiseMesh.geometry.dispose(),this._noiseMesh.material.dispose()}},We={name:"SkyNoiseShader",vertexShader:`
		varying vec2 vUv;

		void main() {

			vUv = uv;
			gl_Position = vec4( position.xy, 0.0, 1.0 );

		}`,fragmentShader:`
		varying vec2 vUv;

		const float NOISE_CELLS = ${tt}.0;

		// gradient at a lattice corner, wrapped so the texture tiles; sinless hash so every GPU produces the same clouds
		vec2 gradient( vec2 i ) {
			vec3 p = fract( mod( i, NOISE_CELLS ).xyx * vec3( 0.1031, 0.1030, 0.0973 ) );
			p += dot( p, p.yzx + 33.33 );
			return fract( ( p.xx + p.yz ) * p.zy ) * 2.0 - 1.0;
		}

		// 2D gradient noise: isotropic lobes like Perlin at value-noise cost
		float noise( vec2 p ) {
			vec2 i = floor( p );
			vec2 f = fract( p );
			vec2 u = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 ); // quintic fade
			float a = dot( gradient( i ), f );
			float b = dot( gradient( i + vec2( 1.0, 0.0 ) ), f - vec2( 1.0, 0.0 ) );
			float c = dot( gradient( i + vec2( 0.0, 1.0 ) ), f - vec2( 0.0, 1.0 ) );
			float d = dot( gradient( i + vec2( 1.0, 1.0 ) ), f - vec2( 1.0, 1.0 ) );
			return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y ) * 1.6; // ~[-1,1]
		}

		void main() {

			gl_FragColor = vec4( noise( vUv * NOISE_CELLS ), 0.0, 0.0, 1.0 );

		}`};ke.SkyShader={name:"SkyShader",uniforms:{turbidity:{value:2},rayleigh:{value:1},mieCoefficient:{value:.005},mieDirectionalG:{value:.8},mieDirectionalGSpread:{value:0},mieColor:{value:new Ie(.451084,.681483,1)},mieAlbedo:{value:new Ie(1,1,1)},absorptionScale:{value:1},absorptionColor:{value:new Ie(.3125,1,.04375)},sunPosition:{value:new Je},sunSize:{value:1},cloudScale:{value:2e-4},cloudSpeed:{value:2e-5},cloudCoverage:{value:.4},cloudDensity:{value:.4},cloudElevation:{value:.5},showSunDisc:{value:1},time:{value:0},noiseMap:{value:null},pixelAngle:{value:.001},cameraDirection:{value:new Je(0,0,-1)}},vertexShader:`
		uniform vec3 sunPosition;
		uniform float rayleigh;
		uniform float turbidity;
		uniform float mieCoefficient;
		uniform vec3 mieColor;
		uniform vec3 mieAlbedo;
		uniform float absorptionScale;
		uniform vec3 absorptionColor;

		varying vec3 vWorldPosition;
		varying vec3 vSunDirection;
		varying vec3 vBetaR;
		varying vec3 vBetaM;
		varying vec3 vBetaMExt;
		varying vec3 vSunE;
		varying vec3 vSunFex;

		// constants for atmospheric scattering
		const float pi = 3.141592653589793238462643383279502884197169;

		// wavelength of used primaries, according to preetham
		const vec3 lambda = vec3( 680E-9, 550E-9, 450E-9 );
		// this pre-calculation replaces older TotalRayleigh(vec3 lambda) function:
		// (8.0 * pow(pi, 3.0) * pow(pow(n, 2.0) - 1.0, 2.0) * (6.0 + 3.0 * pn)) / (3.0 * N * pow(lambda, vec3(4.0)) * (6.0 - 7.0 * pn))
		const vec3 totalRayleigh = vec3( 5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5 );

		// mie stuff
		// K coefficient for the primaries
		const float v = 4.0;
		const vec3 K = vec3( 0.686, 0.678, 0.666 );
		// MieConst = pi * pow( ( 2.0 * pi ) / lambda, vec3( v - 2.0 ) ) * K
		const float MieConst = 4.0790479543861094E14;

		// earth shadow hack
		// cutoffAngle = pi / 1.95;
		const float cutoffAngle = 1.6110731556870734;
		const float steepness = 1.5;
		const float EE = 1000.0;
		const float ozoneExtinction = 0.016;

		float sunIntensity( float zenithAngleCos ) {
			zenithAngleCos = clamp( zenithAngleCos, -1.0, 1.0 );
			return EE * max( 0.0, 1.0 - exp( -( ( cutoffAngle - acos( zenithAngleCos ) ) / steepness ) ) );
		}

		float totalMie( float T ) {
			float c = ( 0.2 * T ) * 10E-18;
			return 0.434 * c * MieConst;
		}

		void main() {

			vec4 worldPosition = modelMatrix * vec4( position, 1.0 );
			vWorldPosition = worldPosition.xyz;

			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

			#ifdef USE_REVERSED_DEPTH_BUFFER

				gl_Position.z = 0.0; // set z to camera.far

			#else

				gl_Position.z = gl_Position.w; // set z to camera.far

			#endif

			vSunDirection = normalize( sunPosition );

			// stratospheric ozone (Chappuis band) absorption along incoming sun path
			float sunCos = max( 0.0, vSunDirection.y );
			float sunOzoneAirMass = 1.0 / sqrt( sunCos * sunCos + 0.004 );
			vSunE = sunIntensity( vSunDirection.y ) * exp( -( absorptionScale * ozoneExtinction ) * absorptionColor * sunOzoneAirMass );

			float sunfade = 1.0 - clamp( 1.0 - exp( vSunDirection.y ), 0.0, 1.0 );

			float rayleighCoefficient = max( 0.0, rayleigh - ( 1.0 - sunfade ) );

			// extinction (absorption + out scattering)
			// rayleigh coefficients
			vBetaR = totalRayleigh * rayleighCoefficient;

			// mie coefficients, the aerosols scatter mieAlbedo of the light they extinguish
			vBetaMExt = totalMie( turbidity ) * mieCoefficient * mieColor;
			vBetaM = vBetaMExt * mieAlbedo;

			// sun-path transmittance through lower troposphere to cloud altitude (~2km)
			float sunCloudCos = max( 0.0, vSunDirection.y + 0.03 );
			float sunCloudAirMass = 2.0 / ( sunCloudCos + sqrt( sunCloudCos * sunCloudCos + 0.012 ) );
			vSunFex = exp( -( ( vBetaR * 4600.0 + vBetaMExt * 190.0 ) * sunCloudAirMass ) );

		}`,fragmentShader:`
		varying vec3 vWorldPosition;
		varying vec3 vSunDirection;
		varying vec3 vBetaR;
		varying vec3 vBetaM;
		varying vec3 vBetaMExt;
		varying vec3 vSunE;
		varying vec3 vSunFex;

		uniform float mieDirectionalG;
		uniform float mieDirectionalGSpread;
		uniform float sunSize;
		uniform float cloudScale;
		uniform float cloudSpeed;
		uniform float cloudCoverage;
		uniform float cloudDensity;
		uniform float cloudElevation;
		uniform float showSunDisc;
		uniform float time;
		uniform sampler2D noiseMap;
		uniform float pixelAngle;
		uniform vec3 cameraDirection;

		const float NOISE_SIZE = ${He}.0;
		const float NOISE_CELLS = ${tt}.0;
		const float OCTAVE_LEVEL = 1.0566; // log2( 2.08 ), the mipmap step between noise octaves

		// gradient noise baked into a tiling texture; level picks the mipmap that fits the pixel footprint
		float noise( vec2 p, float level ) {
			return textureLod( noiseMap, p / NOISE_CELLS, level ).r;
		}

		// Fast scalar value noise for low-frequency macro weather modulation
		float hash( vec2 i ) {
			vec3 p = fract( vec3( i.xyx ) * 0.1031 );
			p += dot( p, p.yzx + 33.33 );
			return fract( ( p.x + p.y ) * p.z );
		}

		float vnoise( vec2 p ) {
			vec2 i = floor( p );
			vec2 f = fract( p );
			vec2 u = f * f * ( 3.0 - 2.0 * f );
			return mix(
				mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), u.x ),
				mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), u.x ),
				u.y
			) * 2.0 - 1.0;
		}

		// Advance one rotated FBM octave (3-4-5 Pythagorean rotation avoids grid alignment)
		vec2 nextOctave( vec2 p, float drift ) {
			return vec2( p.x * 0.8 + p.y * 0.6, p.y * 0.8 - p.x * 0.6 ) * 2.08 + drift;
		}

		// 2-octave turret field for directional sun self-shadowing
		float cloudShadow( vec2 uv, float drift, float level ) {
			vec2 p = uv * 600.0;
			float base = 0.58 * noise( p, level );
			p = nextOctave( p, drift );
			base += 0.32 * noise( p, level + OCTAVE_LEVEL );
			return base * 0.72 + 0.5;
		}

		// optical length at zenith for molecules
		const float rayleighZenithLength = 8.4E3;
		const float mieZenithLength = 1.25E3;
		// angular radius of the sun disc in radians
		const float sunAngularRadius = 0.009308389071322325;

		// 3.0 / ( 16.0 * pi )
		const float THREE_OVER_SIXTEENPI = 0.05968310365946075;
		// 1.0 / ( 4.0 * pi )
		const float ONE_OVER_FOURPI = 0.07957747154594767;

		float rayleighPhase( float cosTheta ) {
			return THREE_OVER_SIXTEENPI * ( 1.0 + cosTheta * cosTheta );
		}

		vec3 hgPhase( float cosTheta, vec3 g ) {
			vec3 g2 = g * g;
			vec3 invSqrt = inversesqrt( max( vec3( 1e-4 ), 1.0 - 2.0 * g * cosTheta + g2 ) );
			return ONE_OVER_FOURPI * ( 1.0 - g2 ) * ( invSqrt * invSqrt * invSqrt );
		}

		void main() {

			vec3 direction = normalize( vWorldPosition - cameraPosition );

			// optical length (rational Kasten-Young air mass fit, <0.06% error on [0, 1])
			float cosZenith = max( 0.0, direction.y );
			float inverse = 1.0 / ( cosZenith + 0.02739 / ( 1.0 + cosZenith * ( 18.6 + 26.0 * cosZenith ) ) );
			float sR = rayleighZenithLength * inverse;
			float sM = mieZenithLength * inverse;

			// combined extinction factor
			vec3 Fex = exp( -( vBetaR * sR + vBetaMExt * sM ) );

			// in scattering
			float cosTheta = dot( direction, vSunDirection );
			float horizonMask = smoothstep( -0.15, 0.0, direction.y );

			float rPhase = rayleighPhase( ( cosTheta * horizonMask ) * 0.5 + 0.5 );
			vec3 betaRTheta = vBetaR * rPhase;

			// shorter wavelengths can scatter more strongly forward
			vec3 g = clamp( mieDirectionalG + mieDirectionalGSpread * vec3( -1.0, 0.0, 1.0 ), -0.99, 0.99 );
			vec3 mPhase = hgPhase( cosTheta, g ) * smoothstep( -0.06, 0.0, direction.y );
			vec3 betaMTheta = vBetaM * mPhase;

			vec3 betaScatOverExt = ( betaRTheta + betaMTheta ) / ( vBetaR + vBetaMExt );
			vec3 LinBase = max( vec3( 0.0 ), vSunE * betaScatOverExt * ( 1.0 - Fex ) );
			vec3 Lin = LinBase * sqrt( LinBase );
			float sunHorizon = clamp( 1.0 - vSunDirection.y, 0.0, 1.0 );
			float sunHorizon2 = sunHorizon * sunHorizon;
			Lin *= mix( vec3( 1.0 ), sqrt( max( vec3( 0.0 ), vSunE * betaScatOverExt * Fex ) ), sunHorizon2 * sunHorizon2 * sunHorizon );

			// nightsky
			vec3 L0 = vec3( 0.1 ) * Fex;

			// composition + solar disc with photospheric limb darkening: a linear law per channel
			// ( u ~ 0.54, 0.62, 0.73 ), normalized so the disc keeps its average color
			// small angles: 1 - cos( x ) = x * x / 2
			float sunRadius = sunAngularRadius * sunSize;
			float mu2 = clamp( 1.0 - 2.0 * ( 1.0 - cosTheta ) / ( sunRadius * sunRadius ), 0.0, 1.0 );
			float mu = sqrt( mu2 );
			vec3 sundisc = smoothstep( 0.0, 0.1, mu2 ) * ( vec3( 0.561, 0.479, 0.3568 ) + vec3( 0.6585, 0.7815, 0.9648 ) * mu ) * showSunDisc * smoothstep( -0.002, 0.002, direction.y );
			vec3 sundiscColor = ( 760.0 * sundisc ) * min( vSunE * Fex, 80.0 );

			vec3 skyInscatter = Lin * 0.04 + vec3( 0.0, 0.0003, 0.00075 );
			vec3 texColor = skyInscatter + L0 * 0.04 + sundiscColor;

			// Volumetric Cloud Slab
			if ( direction.y > 0.0 && cloudCoverage > 0.0 ) {

				// Intersect view ray with base and top of a curved planetary cloud slab
				float elevation = mix( 1.0, 0.1, cloudElevation );
				float slabThickness = 0.26 * mix( 0.45, 1.0, smoothstep( 0.02, 0.20, direction.y ) );
				float shellBase = 2.0 / ( sqrt( direction.y * direction.y + 0.015 ) + direction.y );
				float shellTop = 2.0 * ( 1.0 + slabThickness ) / ( sqrt( direction.y * direction.y + 0.015 * ( 1.0 + slabThickness ) ) + direction.y );

				vec2 driftUV = vec2( time * cloudSpeed );
				vec2 uvBase = direction.xz * ( shellBase / elevation ) * cloudScale + driftUV;
				vec2 uvTop = direction.xz * ( shellTop / elevation ) * cloudScale + driftUV + vec2( 0.75, 0.3 ) * cloudScale;

				// mipmap level of the cloud noise, from the footprint of one pixel on the cloud layer:
				// the larger of the tangential and radial rates at which the shell coordinates change with view angle
				float shell = sqrt( direction.y * direction.y + 0.015 );
				float tangentialRate = 0.5 * shellBase;
				float radialRate = direction.y * tangentialRate + ( 1.0 - direction.y * direction.y ) * tangentialRate * tangentialRate * ( 1.0 + direction.y / shell );
				float footprint = pixelAngle * max( dot( direction, cameraDirection ), 0.05 ) * max( tangentialRate, radialRate );
				float noiseLevel = log2( footprint * cloudScale * ( 1200.0 * NOISE_SIZE / NOISE_CELLS ) / elevation + 1e-8 );

				float evolve = time * cloudSpeed * 200.0;
				float covEnv = cloudCoverage * ( 1.0 - cloudCoverage );
				float minThreshold = 1.0 - min( 1.0, cloudCoverage + covEnv * 0.75 );

				// Evaluate 2-octave macro field at slab base first to reject clear sky in 2 noise calls
				vec2 pBase = uvBase * 600.0;
				float macroBase = 0.55 * noise( pBase, noiseLevel );
				pBase = nextOctave( pBase, evolve );
				macroBase = ( macroBase + 0.275 * noise( pBase, noiseLevel + OCTAVE_LEVEL ) ) * 0.72 + 0.5;

				if ( macroBase + 0.34 > minThreshold ) {

					// Subtle large-scale weather modulation for natural cloud banks and storm breaks
					float weather = covEnv > 0.005 ? vnoise( ( uvBase + uvTop ) * 75.0 + vec2( 2.1, 1.3 ) ) : 0.0;
					float localCov = clamp( cloudCoverage + weather * covEnv * 0.65, 0.0, 1.0 );
					float threshold = 1.0 - localCov;

					if ( localCov > 0.005 && macroBase + 0.34 > threshold ) {

						vec2 pTop = uvTop * 600.0;
						float macroTop = 0.55 * noise( pTop, noiseLevel );
						pTop = nextOctave( pTop, evolve );
						macroTop = ( macroTop + 0.275 * noise( pTop, noiseLevel + OCTAVE_LEVEL ) ) * 0.72 + 0.5;

						if ( max( macroBase, macroTop ) + 0.24 > threshold ) {

							// Estimate smooth front-surface hit height to sample turret & billow detail once in 3D
							float baseHit = smoothstep( threshold - 0.12, threshold + 0.18, macroBase );
							float slopeDiff = macroTop - macroBase;
							float hPeak = clamp( 0.5 + 0.45 * slopeDiff / ( abs( slopeDiff ) + 0.12 ), 0.15, 0.82 );
							float hProbe = mix( hPeak, 0.18, baseHit * 0.80 );

							vec2 pHit = nextOctave( mix( pBase, pTop, hProbe ), evolve );
							float n3 = noise( pHit, noiseLevel + 2.0 * OCTAVE_LEVEL );
							pHit = nextOctave( pHit, evolve );
							float n4 = noise( pHit, noiseLevel + 3.0 * OCTAVE_LEVEL );

							// Feathery fractal wisps at fringes, transitioning to cauliflower billows on cumulus bodies
							float detailFade = smoothstep( 0.025, 0.24, direction.y );
							float micro = 0.0;
							float midMax = max( macroBase, macroTop ) + 0.12 * n3 + 0.06 * n4 * detailFade;

							if ( detailFade > 0.01 && midMax + 0.10 > threshold ) {

								pHit = nextOctave( pHit, evolve );
								float n5 = noise( pHit, noiseLevel + 4.0 * OCTAVE_LEVEL );
								vec2 ep = vec2( pHit.x * 0.8 + pHit.y * 0.6, pHit.y * 0.8 - pHit.x * 0.6 ) * 2.15 - evolve * 0.7;
								float n6 = noise( ep, noiseLevel + 4.0 * OCTAVE_LEVEL + 1.1043 ); // ep is scaled by 2.15, log2( 2.15 ) = 1.1043

								float wispy = 0.65 * n5 + 0.35 * n6;
								float billow = ( 0.66 * abs( n5 ) + 0.34 * abs( n6 ) - 0.46 ) * 1.45;
								float bodyMask = smoothstep( threshold - 0.01, threshold + 0.15, midMax );
								micro = mix( wispy * 0.09, billow * 0.16, bodyMask );

							}

							float sculpt = 0.12 * n3 + ( 0.06 * n4 + micro ) * detailFade;
							float fieldBase = clamp( macroBase + sculpt * mix( 0.90, 0.60, clamp( macroBase, 0.0, 1.0 ) ), 0.0, 1.0 );
							float fieldTop = clamp( macroTop + sculpt * mix( 1.20, 0.80, clamp( macroTop, 0.0, 1.0 ) ), 0.0, 1.0 );

							if ( max( fieldBase, fieldTop ) > threshold ) {

								float depthNorm = max( 0.18, 0.88 - threshold * 0.88 );
								float pathStretch = 1.0 / max( direction.y, 0.28 );
								float stepSigma = cloudDensity * ( 22.0 / 4.0 ) * mix( 1.0, pathStretch, 0.55 );

								float vis = 1.0;
								float densitySum = 0.0;
								float accumH = 0.0;
								float accumTower = 0.0;
								float accumField = 0.0;

								// Branchless 4-step slab integration (zero noise, sqrt, or exp inside loop)
								for ( int i = 0; i < 4; i ++ ) {

									float h = ( float( i ) + 0.5 ) * 0.25;
									float colNoise = mix( fieldBase, fieldTop, h );
									float colClamped = clamp( ( colNoise - threshold ) / depthNorm, 0.0, 1.0 );
									float towerHeight = ( 2.25 * colClamped ) / ( 1.0 + 1.25 * colClamped );

									float baseShape = smoothstep( 0.0, 0.13, h );
									float crownCap = smoothstep( 0.0, 0.32, towerHeight - h + 0.07 );
									float localDensity = colClamped * ( 0.45 + 0.75 * baseShape ) * crownCap;

									float x = localDensity * stepSigma;
									float stepTrans = 1.0 / ( 1.0 + x + 0.5 * x * x );
									float w = vis * ( 1.0 - stepTrans );
									accumH += w * h;
									accumTower += w * towerHeight;
									accumField += w * colNoise;
									vis *= stepTrans;
									densitySum += localDensity;

								}

								float horizonFade = smoothstep( 0.0, 0.015 + 0.03 * cloudElevation, direction.y );
								float alpha = ( 1.0 - exp( -densitySum * stepSigma ) ) * horizonFade;

								if ( alpha > 0.001 ) {

									float invW = 1.0 / max( 1.0 - vis, 1e-4 );
									float hEff = accumH * invW;
									float towerEff = accumTower * invW;
									float fieldEff = accumField * invW;

									// Project from 3D scattering point toward the sun for turret & belly self-shadowing
									vec2 uvHit = mix( uvBase, uvTop, hEff );
									float sunDist = mix( 0.95, 0.50, max( 0.0, vSunDirection.y ) ) * ( 1.15 - 0.50 * hEff );
									vec2 sunStep = vSunDirection.xz * ( ( sunDist / elevation ) * cloudScale );
									float sunRaw = cloudShadow( uvHit + sunStep, evolve, noiseLevel );
									float sunColDepth = clamp( ( sunRaw - threshold ) / depthNorm, 0.0, 1.0 );
									float sunTower = ( 2.25 * sunColDepth ) / ( 1.0 + 1.25 * sunColDepth );

									float sunRise = max( 0.0, vSunDirection.y ) * 0.26;
									float shadow3D = max( 0.0, sunTower - ( hEff + sunRise ) );
									float slopeShadow = max( 0.0, sunRaw - fieldEff );
									float overheadDepth = max( 0.0, towerEff - hEff );
									float densityExt = cloudDensity * ( 0.70 + 1.30 * cloudDensity );
									float tau = densityExt * ( shadow3D * 3.8 + slopeShadow * 6.0 + overheadDepth * mix( 0.8, 3.0, max( 0.0, vSunDirection.y ) ) + sunColDepth * 0.8 );

									// Dual-lobe Henyey-Greenstein phase + Beer-powder multiple scattering
									float fwdInv = inversesqrt( 1.5184 - 1.44 * cosTheta );
									float hgFwd = min( 0.4816 * fwdInv * fwdInv * fwdInv, 4.5 );
									float backInv = inversesqrt( 1.0625 + 0.5 * cosTheta );
									float hgBack = 0.9375 * backInv * backInv * backInv;
									float phase = mix( hgBack, hgFwd, 0.6 );

									float optDepth = densitySum * stepSigma;
									float powder = mix( 1.0 - 0.36 * exp( -optDepth * 1.3 ), 1.0, max( 0.0, cosTheta ) );
									// direct sunlight fades exponentially with depth; multiply scattered sunlight
									// fades with the slower two-stream law, which keeps thick clouds gray
									float scatter = exp( -tau ) * phase * powder
										+ 0.48 / ( 1.0 + 0.32 * tau ) * mix( 1.0, min( phase, 1.3 ), 0.28 );

									// Attenuate overhead sky ambient through column above hEff to shade flat cloud bases
									float dayFactor = max( smoothstep( -0.1, 0.02, vSunDirection.y ), 0.03 );
									vec3 sunColor = vSunE * vSunFex * mix( 0.011, 0.028, smoothstep( 0.0, 0.5, vSunDirection.y ) );
									vec3 ambientScat = ( vBetaR * ( THREE_OVER_SIXTEENPI * 1.5 ) + vBetaM * ONE_OVER_FOURPI ) / ( vBetaR + vBetaMExt );
									vec3 ambientBase = max( vec3( 0.0 ), vSunE * ambientScat * ( 1.0 - Fex ) );
									vec3 skyAmbientTop = ambientBase * sqrt( ambientBase ) * 0.04 + vec3( 0.0, 0.0003, 0.00075 );

									float baseAlbedo = mix( 0.42, 0.20, cloudDensity );
									float skyAccess = exp( -overheadDepth * ( 0.65 + 1.65 * cloudDensity ) );
									float heightBounce = baseAlbedo + ( 1.08 - baseAlbedo ) * skyAccess * mix( 0.72, 1.0, hEff );
									vec3 cloudColor = ( skyAmbientTop * heightBounce + sunColor * scatter ) * dayFactor;

									// Composite through sub-cloud airlight while occluding solar disc and nightsky behind clouds
									float airFraction = mix( 0.35, 0.08, cloudElevation );
									float cloudOpticalDepth = dot( vBetaR * sR * airFraction + vBetaMExt * sM * min( 1.0, airFraction * 2.5 ), vec3( 0.2126, 0.7152, 0.0722 ) );
									float cloudTransmittance = exp( -cloudOpticalDepth );
									vec3 aerialCloud = mix( skyInscatter, cloudColor, cloudTransmittance );
									texColor = mix( texColor, aerialCloud, alpha );

								}

							}

						}

					}

				}

			}

			gl_FragColor = vec4( texColor, 1.0 );

			#include <tonemapping_fragment>
			#include <colorspace_fragment>

		}`};import{Color as Be,FrontSide as Et,HalfFloatType as Pt,Matrix4 as Ge,Mesh as kt,PerspectiveCamera as At,Plane as Rt,ShaderMaterial as Dt,UniformsLib as ot,UniformsUtils as it,Vector3 as ge,Vector4 as at,WebGLRenderTarget as Bt}from"./three-0.188.0.module.min.js";var ze=class extends kt{constructor(e,r={}){super(e),this.isWater=!0;let c=this,x=r.textureWidth!==void 0?r.textureWidth:512,s=r.textureHeight!==void 0?r.textureHeight:512,u=r.clipBias!==void 0?r.clipBias:0,S=r.alpha!==void 0?r.alpha:1,h=r.time!==void 0?r.time:0,y=r.waterNormals!==void 0?r.waterNormals:null,E=r.sunDirection!==void 0?r.sunDirection:new ge(.70707,.70707,0),B=new Be(r.sunColor!==void 0?r.sunColor:16777215),f=new Be(r.waterColor!==void 0?r.waterColor:8355711),F=r.eye!==void 0?r.eye:new ge(0,0,0),U=r.distortionScale!==void 0?r.distortionScale:20,ie=r.side!==void 0?r.side:Et,H=r.fog!==void 0?r.fog:!1,$=new Rt,P=new ge,V=new ge,Q=new ge,T=new Ge,K=new ge(0,0,-1),I=new at,ae=new ge,ee=new ge,X=new at,ne=new Ge,L=new At,me=new Bt(x,s,{type:Pt}),fe={name:"MirrorShader",uniforms:it.merge([ot.fog,ot.lights,{normalSampler:{value:null},mirrorSampler:{value:null},alpha:{value:1},time:{value:0},size:{value:1},distortionScale:{value:20},textureMatrix:{value:new Ge},sunColor:{value:new Be(8355711)},sunDirection:{value:new ge(.70707,.70707,0)},eye:{value:new ge},waterColor:{value:new Be(5592405)}}]),vertexShader:`
				uniform mat4 textureMatrix;

				varying vec4 mirrorCoord;
				varying vec4 worldPosition;

				#include <common>
				#include <fog_pars_vertex>
				#include <shadowmap_pars_vertex>
				#include <logdepthbuf_pars_vertex>

				void main() {
					mirrorCoord = modelMatrix * vec4( position, 1.0 );
					worldPosition = mirrorCoord.xyzw;
					mirrorCoord = textureMatrix * mirrorCoord;
					vec4 mvPosition =  modelViewMatrix * vec4( position, 1.0 );
					gl_Position = projectionMatrix * mvPosition;

				#include <beginnormal_vertex>
				#include <defaultnormal_vertex>
				#include <logdepthbuf_vertex>
				#include <fog_vertex>
				#include <shadowmap_vertex>
			}`,fragmentShader:`
				uniform sampler2D mirrorSampler;
				uniform float alpha;
				uniform float time;
				uniform float size;
				uniform float distortionScale;
				uniform sampler2D normalSampler;
				uniform vec3 sunColor;
				uniform vec3 sunDirection;
				uniform vec3 eye;
				uniform vec3 waterColor;

				varying vec4 mirrorCoord;
				varying vec4 worldPosition;

				vec4 getNoise( vec2 uv ) {
					vec2 uv0 = uv * ( 1.0 / 103.0 ) + time * vec2( 1.0 / 17.0, 1.0 / 29.0 );
					vec2 uv1 = uv * ( 1.0 / 107.0 ) - time * vec2( - 1.0 / 19.0, 1.0 / 31.0 );
					vec2 uv2 = uv * vec2( 1.0 / 8907.0, 1.0 / 9803.0 ) + time * vec2( 1.0 / 101.0, 1.0 / 97.0 );
					vec2 uv3 = uv * vec2( 1.0 / 1091.0, 1.0 / 1027.0 ) - time * vec2( 1.0 / 109.0, - 1.0 / 113.0 );
					vec4 noise = texture2D( normalSampler, uv0 ) +
						texture2D( normalSampler, uv1 ) +
						texture2D( normalSampler, uv2 ) +
						texture2D( normalSampler, uv3 );
					return noise * 0.5 - 1.0;
				}

				void sunLight( const vec3 surfaceNormal, const vec3 eyeDirection, float shiny, float spec, float diffuse, inout vec3 diffuseColor, inout vec3 specularColor ) {
					vec3 reflection = reflect( - sunDirection, surfaceNormal );
					float direction = max( 0.0, dot( eyeDirection, reflection ) );
					specularColor += pow( direction, shiny ) * sunColor * spec;
					diffuseColor += max( dot( sunDirection, surfaceNormal ), 0.0 ) * sunColor * diffuse;
				}

				#include <common>
				#include <packing>
				#include <bsdfs>
				#include <fog_pars_fragment>
				#include <logdepthbuf_pars_fragment>
				#include <lights_pars_begin>
				#include <shadowmap_pars_fragment>
				#include <shadowmask_pars_fragment>

				void main() {

					#include <logdepthbuf_fragment>
					vec4 noise = getNoise( worldPosition.xz * size );
					vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) );

					vec3 diffuseLight = vec3(0.0);
					vec3 specularLight = vec3(0.0);

					vec3 worldToEye = eye - worldPosition.xyz;
					float invDistance = inversesqrt( dot( worldToEye, worldToEye ) );
					vec3 eyeDirection = worldToEye * invDistance;
					sunLight( surfaceNormal, eyeDirection, 100.0, 2.0, 0.5, diffuseLight, specularLight );

					vec2 viewRight = vec2( viewMatrix[ 0 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
					vec2 normalTilt = vec2(
						surfaceNormal.x * viewRight.x + surfaceNormal.z * viewRight.y,
						surfaceNormal.z * viewRight.x - surfaceNormal.x * viewRight.y
					);
					vec2 distortion = - normalTilt * ( 0.001 + invDistance ) * distortionScale;
					vec3 reflectionSample = vec3( texture2D( mirrorSampler, mirrorCoord.xy / mirrorCoord.w + distortion ) );

					float theta = max( dot( eyeDirection, surfaceNormal ), 0.0 );
					float oneMinusTheta = 1.0 - theta;
					float oneMinusTheta2 = oneMinusTheta * oneMinusTheta;
					float reflectance = 0.02 + 0.98 * ( oneMinusTheta2 * oneMinusTheta2 * oneMinusTheta );
					vec3 scatter = theta * waterColor;
					float shadowMask = getShadowMask();
					vec3 albedo = mix( ( diffuseLight * 0.3 + scatter ) * shadowMask, reflectionSample + specularLight * shadowMask, reflectance );
					vec3 outgoingLight = albedo;
					gl_FragColor = vec4( outgoingLight, alpha );

					#include <tonemapping_fragment>
					#include <colorspace_fragment>
					#include <fog_fragment>
				}`},Y=new Dt({name:fe.name,uniforms:it.clone(fe.uniforms),vertexShader:fe.vertexShader,fragmentShader:fe.fragmentShader,transparent:S<1,lights:!0,side:ie,fog:H});Y.uniforms.mirrorSampler.value=me.texture,this.dispose=()=>me.dispose(),Y.uniforms.textureMatrix.value=ne,Y.uniforms.alpha.value=S,Y.uniforms.time.value=h,Y.uniforms.normalSampler.value=y,Y.uniforms.sunColor.value=B,Y.uniforms.waterColor.value=f,Y.uniforms.sunDirection.value=E,Y.uniforms.distortionScale.value=U,Y.uniforms.eye.value=F,c.material=Y,c.onBeforeRender=function(J,q,oe){if(V.setFromMatrixPosition(c.matrixWorld),Q.setFromMatrixPosition(oe.matrixWorld),T.extractRotation(c.matrixWorld),P.set(0,0,1),P.applyMatrix4(T),ae.subVectors(V,Q),ae.dot(P)>0)return;ae.reflect(P).negate(),ae.add(V),T.extractRotation(oe.matrixWorld),K.set(0,0,-1),K.applyMatrix4(T),K.add(Q),ee.subVectors(V,K),ee.reflect(P).negate(),ee.add(V),L.position.copy(ae),L.up.set(0,1,0),L.up.applyMatrix4(T),L.up.reflect(P),L.lookAt(ee),L.far=oe.far,L.updateMatrixWorld(),L.projectionMatrix.copy(oe.projectionMatrix),ne.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),ne.multiply(L.projectionMatrix),ne.multiply(L.matrixWorldInverse),$.setFromNormalAndCoplanarPoint(P,V),$.applyMatrix4(L.matrixWorldInverse),I.set($.normal.x,$.normal.y,$.normal.z,$.constant);let O=L.projectionMatrix;X.x=(Math.sign(I.x)+O.elements[8])/O.elements[0],X.y=(Math.sign(I.y)+O.elements[9])/O.elements[5],X.z=-1,X.w=(1+O.elements[10])/O.elements[14],I.multiplyScalar(2/I.dot(X)),O.elements[2]=I.x,O.elements[6]=I.y,O.elements[10]=I.z+1-u,O.elements[14]=I.w,F.setFromMatrixPosition(oe.matrixWorld);let o=J.getRenderTarget(),v=J.xr.enabled,p=J.shadowMap.autoUpdate;c.visible=!1,J.xr.enabled=!1,J.shadowMap.autoUpdate=!1,J.setRenderTarget(me),J.state.buffers.depth.setMask(!0),J.autoClear===!1&&J.clear(),J.render(q,L),c.visible=!0,J.xr.enabled=v,J.shadowMap.autoUpdate=p,J.setRenderTarget(o);let _=oe.viewport;_!==void 0&&J.state.viewport(_)},this.dispose=()=>{super.dispose(),me.dispose(),c.material.dispose()}}};import{HalfFloatType as Vt,NoBlending as It,Timer as Wt,Vector2 as nt,WebGLRenderTarget as Ht}from"./three-0.188.0.module.min.js";var Te={name:"CopyShader",uniforms:{tDiffuse:{value:null},opacity:{value:1}},vertexShader:`

		varying vec2 vUv;

		void main() {

			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

		}`,fragmentShader:`

		uniform float opacity;

		uniform sampler2D tDiffuse;

		varying vec2 vUv;

		void main() {

			vec4 texel = texture2D( tDiffuse, vUv );
			gl_FragColor = opacity * texel;


		}`};import{ShaderMaterial as st,UniformsUtils as Ut}from"./three-0.188.0.module.min.js";import{BufferGeometry as zt,Float32BufferAttribute as rt,OrthographicCamera as Ft,Mesh as Lt}from"./three-0.188.0.module.min.js";var de=class{constructor(){this.isPass=!0,this.enabled=!0,this.needsSwap=!0,this.clear=!1,this.renderToScreen=!1}setSize(){}render(){console.error("THREE.Pass: .render() must be implemented in derived pass.")}dispose(){}},Ot=new Ft(-1,1,1,-1,0,1),qe=class extends zt{constructor(){super(),this.setAttribute("position",new rt([-1,3,0,-1,-1,0,3,-1,0],3)),this.setAttribute("uv",new rt([0,2,0,0,2,0],2))}},Nt=new qe,we=class{constructor(e){this._mesh=new Lt(Nt,e)}dispose(){this._mesh.geometry.dispose()}render(e){e.render(this._mesh,Ot)}get material(){return this._mesh.material}set material(e){this._mesh.material=e}};var Ce=class extends de{constructor(e,r="tDiffuse"){super(),this.textureID=r,this.uniforms=null,this.material=null,e instanceof st?(this.uniforms=e.uniforms,this.material=e):e&&(this.uniforms=Ut.clone(e.uniforms),this.material=new st({name:e.name!==void 0?e.name:"unspecified",defines:Object.assign({},e.defines),uniforms:this.uniforms,vertexShader:e.vertexShader,fragmentShader:e.fragmentShader})),this._fsQuad=new we(this.material)}render(e,r,c){this.uniforms[this.textureID]&&(this.uniforms[this.textureID].value=c.texture),this._fsQuad.material=this.material,this.renderToScreen?(e.setRenderTarget(null),this._fsQuad.render(e)):(e.setRenderTarget(r),this.clear&&e.clear(e.autoClearColor,e.autoClearDepth,e.autoClearStencil),this._fsQuad.render(e))}dispose(){this.material.dispose(),this._fsQuad.dispose()}};var Ae=class extends de{constructor(e,r){super(),this.scene=e,this.camera=r,this.clear=!0,this.needsSwap=!1,this.inverse=!1}render(e,r,c){let x=e.getContext(),s=e.state;s.buffers.color.setMask(!1),s.buffers.depth.setMask(!1),s.buffers.color.setLocked(!0),s.buffers.depth.setLocked(!0);let u,S;this.inverse?(u=0,S=1):(u=1,S=0),s.buffers.stencil.setTest(!0),s.buffers.stencil.setOp(x.REPLACE,x.REPLACE,x.REPLACE),s.buffers.stencil.setFunc(x.ALWAYS,u,4294967295),s.buffers.stencil.setClear(S),s.buffers.stencil.setLocked(!0),e.setRenderTarget(c),this.clear&&e.clear(),e.render(this.scene,this.camera),e.setRenderTarget(r),this.clear&&e.clear(),e.render(this.scene,this.camera),s.buffers.color.setLocked(!1),s.buffers.depth.setLocked(!1),s.buffers.color.setMask(!0),s.buffers.depth.setMask(!0),s.buffers.stencil.setLocked(!1),s.buffers.stencil.setFunc(x.EQUAL,1,4294967295),s.buffers.stencil.setOp(x.KEEP,x.KEEP,x.KEEP),s.buffers.stencil.setLocked(!0)}},Fe=class extends de{constructor(){super(),this.needsSwap=!1}render(e){e.state.buffers.stencil.setLocked(!1),e.state.buffers.stencil.setTest(!1)}};var Le=class{constructor(e,r){if(this.renderer=e,this._pixelRatio=e.getPixelRatio(),r===void 0){let c=e.getSize(new nt);this._width=c.width,this._height=c.height,r=new Ht(this._width*this._pixelRatio,this._height*this._pixelRatio,{type:Vt}),r.texture.name="EffectComposer.rt1"}else this._width=r.width,this._height=r.height;this.renderTarget1=r,this.renderTarget2=r.clone(),this.renderTarget2.texture.name="EffectComposer.rt2",this.writeBuffer=this.renderTarget1,this.readBuffer=this.renderTarget2,this.renderToScreen=!0,this.passes=[],this.copyPass=new Ce(Te),this.copyPass.material.blending=It,this.timer=new Wt}swapBuffers(){let e=this.readBuffer;this.readBuffer=this.writeBuffer,this.writeBuffer=e}addPass(e){this.passes.push(e),e.setSize(this._width*this._pixelRatio,this._height*this._pixelRatio)}insertPass(e,r){this.passes.splice(r,0,e),e.setSize(this._width*this._pixelRatio,this._height*this._pixelRatio)}removePass(e){let r=this.passes.indexOf(e);r!==-1&&this.passes.splice(r,1)}isLastEnabledPass(e){for(let r=e+1;r<this.passes.length;r++)if(this.passes[r].enabled)return!1;return!0}render(e){this.timer.update(),e===void 0&&(e=this.timer.getDelta());let r=this.renderer.getRenderTarget(),c=!1;for(let x=0,s=this.passes.length;x<s;x++){let u=this.passes[x];if(u.enabled!==!1){if(u.renderToScreen=this.renderToScreen&&this.isLastEnabledPass(x),u.render(this.renderer,this.writeBuffer,this.readBuffer,e,c),u.needsSwap){if(c){let S=this.renderer.getContext(),h=this.renderer.state.buffers.stencil;h.setFunc(S.NOTEQUAL,1,4294967295),this.copyPass.render(this.renderer,this.writeBuffer,this.readBuffer,e),h.setFunc(S.EQUAL,1,4294967295)}this.swapBuffers()}Ae!==void 0&&(u instanceof Ae?c=!0:u instanceof Fe&&(c=!1))}}this.renderer.setRenderTarget(r)}reset(e){if(e===void 0){let r=this.renderer.getSize(new nt);this._pixelRatio=this.renderer.getPixelRatio(),this._width=r.width,this._height=r.height,e=this.renderTarget1.clone(),e.setSize(this._width*this._pixelRatio,this._height*this._pixelRatio)}this.renderTarget1.dispose(),this.renderTarget2.dispose(),this.renderTarget1=e,this.renderTarget2=e.clone(),this.writeBuffer=this.renderTarget1,this.readBuffer=this.renderTarget2}setSize(e,r){this._width=e,this._height=r;let c=this._width*this._pixelRatio,x=this._height*this._pixelRatio;this.renderTarget1.setSize(c,x),this.renderTarget2.setSize(c,x);for(let s=0;s<this.passes.length;s++)this.passes[s].setSize(c,x)}setPixelRatio(e){this._pixelRatio=e,this.setSize(this._width,this._height)}dispose(){this.renderTarget1.dispose(),this.renderTarget2.dispose(),this.copyPass.dispose()}};import{Color as Gt}from"./three-0.188.0.module.min.js";var Oe=class extends de{constructor(e,r,c=null,x=null,s=null){super(),this.scene=e,this.camera=r,this.overrideMaterial=c,this.clearColor=x,this.clearAlpha=s,this.clear=!0,this.clearDepth=!1,this.needsSwap=!1,this.isRenderPass=!0,this._oldClearColor=new Gt}render(e,r,c){let x=e.autoClear;e.autoClear=!1;let s,u;this.overrideMaterial!==null&&(u=this.scene.overrideMaterial,this.scene.overrideMaterial=this.overrideMaterial),this.clearColor!==null&&(e.getClearColor(this._oldClearColor),e.setClearColor(this.clearColor,e.getClearAlpha())),this.clearAlpha!==null&&(s=e.getClearAlpha(),e.setClearAlpha(this.clearAlpha)),this.clearDepth==!0&&e.clearDepth(),e.setRenderTarget(this.renderToScreen?null:c),this.clear===!0&&e.clear(e.autoClearColor,e.autoClearDepth,e.autoClearStencil),e.render(this.scene,this.camera),this.clearColor!==null&&e.setClearColor(this._oldClearColor),this.clearAlpha!==null&&e.setClearAlpha(s),this.overrideMaterial!==null&&(this.scene.overrideMaterial=u),e.autoClear=x}};import{AdditiveBlending as jt,Color as ct,HalfFloatType as je,MeshBasicMaterial as Qt,ShaderMaterial as Ne,UniformsUtils as ut,Vector2 as be,Vector3 as Re,WebGLRenderTarget as Qe}from"./three-0.188.0.module.min.js";import{Color as qt}from"./three-0.188.0.module.min.js";var lt={name:"LuminosityHighPassShader",uniforms:{tDiffuse:{value:null},luminosityThreshold:{value:1},smoothWidth:{value:1},defaultColor:{value:new qt(0)},defaultOpacity:{value:0}},vertexShader:`

		varying vec2 vUv;

		void main() {

			vUv = uv;

			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

		}`,fragmentShader:`

		uniform sampler2D tDiffuse;
		uniform vec3 defaultColor;
		uniform float defaultOpacity;
		uniform float luminosityThreshold;
		uniform float smoothWidth;

		varying vec2 vUv;

		void main() {

			vec4 texel = clamp( texture2D( tDiffuse, vUv ), 0.0, 65504.0 ); // clamp to the half float range to prevent NaN, negative and infinite values from propagating

			float v = luminance( texel.xyz );

			vec4 outputColor = vec4( defaultColor.rgb, defaultOpacity );

			float alpha = smoothstep( luminosityThreshold, luminosityThreshold + smoothWidth, v );

			gl_FragColor = mix( outputColor, texel, alpha );

		}`};var _e=class g extends de{constructor(e,r=1,c,x){super(),this.strength=r,this.radius=c,this.threshold=x,this.resolution=e!==void 0?new be(e.x,e.y):new be(256,256),this.clearColor=new ct(0,0,0),this.needsSwap=!1,this.renderTargetsHorizontal=[],this.renderTargetsVertical=[],this.nMips=5;let s=Math.round(this.resolution.x/2),u=Math.round(this.resolution.y/2);this.renderTargetBright=new Qe(s,u,{type:je,depthBuffer:!1}),this.renderTargetBright.texture.name="UnrealBloomPass.bright",this.renderTargetBright.texture.generateMipmaps=!1;for(let E=0;E<this.nMips;E++){let B=new Qe(s,u,{type:je,depthBuffer:!1});B.texture.name="UnrealBloomPass.h"+E,B.texture.generateMipmaps=!1,this.renderTargetsHorizontal.push(B);let f=new Qe(s,u,{type:je,depthBuffer:!1});f.texture.name="UnrealBloomPass.v"+E,f.texture.generateMipmaps=!1,this.renderTargetsVertical.push(f),s=Math.round(s/2),u=Math.round(u/2)}let S=lt;this.highPassUniforms=ut.clone(S.uniforms),this.highPassUniforms.luminosityThreshold.value=x,this.highPassUniforms.smoothWidth.value=.01,this.materialHighPassFilter=new Ne({uniforms:this.highPassUniforms,vertexShader:S.vertexShader,fragmentShader:S.fragmentShader}),this.separableBlurMaterials=[];let h=[6,10,14,18,22];s=Math.round(this.resolution.x/2),u=Math.round(this.resolution.y/2);for(let E=0;E<this.nMips;E++)this.separableBlurMaterials.push(this._getSeparableBlurMaterial(h[E])),this.separableBlurMaterials[E].uniforms.invSize.value=new be(1/s,1/u),s=Math.round(s/2),u=Math.round(u/2);this.compositeMaterial=this._getCompositeMaterial(this.nMips),this.compositeMaterial.uniforms.blurTexture1.value=this.renderTargetsVertical[0].texture,this.compositeMaterial.uniforms.blurTexture2.value=this.renderTargetsVertical[1].texture,this.compositeMaterial.uniforms.blurTexture3.value=this.renderTargetsVertical[2].texture,this.compositeMaterial.uniforms.blurTexture4.value=this.renderTargetsVertical[3].texture,this.compositeMaterial.uniforms.blurTexture5.value=this.renderTargetsVertical[4].texture,this.compositeMaterial.uniforms.bloomStrength.value=r,this.compositeMaterial.uniforms.bloomRadius.value=.1;let y=[1,.8,.6,.4,.2];this.compositeMaterial.uniforms.bloomFactors.value=y,this.bloomTintColors=[new Re(1,1,1),new Re(1,1,1),new Re(1,1,1),new Re(1,1,1),new Re(1,1,1)],this.compositeMaterial.uniforms.bloomTintColors.value=this.bloomTintColors,this.copyUniforms=ut.clone(Te.uniforms),this.blendMaterial=new Ne({uniforms:this.copyUniforms,vertexShader:Te.vertexShader,fragmentShader:Te.fragmentShader,premultipliedAlpha:!0,blending:jt,depthTest:!1,depthWrite:!1,transparent:!0}),this._oldClearColor=new ct,this._oldClearAlpha=1,this._basic=new Qt,this._fsQuad=new we(null)}dispose(){for(let e=0;e<this.renderTargetsHorizontal.length;e++)this.renderTargetsHorizontal[e].dispose();for(let e=0;e<this.renderTargetsVertical.length;e++)this.renderTargetsVertical[e].dispose();this.renderTargetBright.dispose();for(let e=0;e<this.separableBlurMaterials.length;e++)this.separableBlurMaterials[e].dispose();this.materialHighPassFilter.dispose(),this.compositeMaterial.dispose(),this.blendMaterial.dispose(),this._basic.dispose(),this._fsQuad.dispose()}setSize(e,r){let c=Math.round(e/2),x=Math.round(r/2);this.renderTargetBright.setSize(c,x);for(let s=0;s<this.nMips;s++)this.renderTargetsHorizontal[s].setSize(c,x),this.renderTargetsVertical[s].setSize(c,x),this.separableBlurMaterials[s].uniforms.invSize.value=new be(1/c,1/x),c=Math.round(c/2),x=Math.round(x/2)}render(e,r,c,x,s){e.getClearColor(this._oldClearColor),this._oldClearAlpha=e.getClearAlpha();let u=e.autoClear;e.autoClear=!1,e.setClearColor(this.clearColor,0),s&&e.state.buffers.stencil.setTest(!1),this.renderToScreen&&(this._fsQuad.material=this._basic,this._basic.map=c.texture,e.setRenderTarget(null),e.clear(),this._fsQuad.render(e)),this.highPassUniforms.tDiffuse.value=c.texture,this.highPassUniforms.luminosityThreshold.value=this.threshold,this._fsQuad.material=this.materialHighPassFilter,e.setRenderTarget(this.renderTargetBright),e.clear(),this._fsQuad.render(e);let S=this.renderTargetBright;for(let h=0;h<this.nMips;h++)this._fsQuad.material=this.separableBlurMaterials[h],this.separableBlurMaterials[h].uniforms.colorTexture.value=S.texture,this.separableBlurMaterials[h].uniforms.direction.value=g.BlurDirectionX,e.setRenderTarget(this.renderTargetsHorizontal[h]),e.clear(),this._fsQuad.render(e),this.separableBlurMaterials[h].uniforms.colorTexture.value=this.renderTargetsHorizontal[h].texture,this.separableBlurMaterials[h].uniforms.direction.value=g.BlurDirectionY,e.setRenderTarget(this.renderTargetsVertical[h]),e.clear(),this._fsQuad.render(e),S=this.renderTargetsVertical[h];this._fsQuad.material=this.compositeMaterial,this.compositeMaterial.uniforms.bloomStrength.value=this.strength,this.compositeMaterial.uniforms.bloomRadius.value=this.radius,this.compositeMaterial.uniforms.bloomTintColors.value=this.bloomTintColors,e.setRenderTarget(this.renderTargetsHorizontal[0]),e.clear(),this._fsQuad.render(e),this._fsQuad.material=this.blendMaterial,this.copyUniforms.tDiffuse.value=this.renderTargetsHorizontal[0].texture,s&&e.state.buffers.stencil.setTest(!0),this.renderToScreen?(e.setRenderTarget(null),this._fsQuad.render(e)):(e.setRenderTarget(c),this._fsQuad.render(e)),e.setClearColor(this._oldClearColor,this._oldClearAlpha),e.autoClear=u}_getSeparableBlurMaterial(e){let r=[],c=e/3;for(let u=0;u<e;u++)r.push(.39894*Math.exp(-.5*u*u/(c*c))/c);let x=[],s=[];for(let u=1;u<e;u+=2){let S=r[u],h=u+1<e?r[u+1]:0,y=S+h;x.push((u*S+(u+1)*h)/y),s.push(y)}return new Ne({defines:{KERNEL_PAIRS:x.length},uniforms:{colorTexture:{value:null},invSize:{value:new be(.5,.5)},direction:{value:new be(.5,.5)},centerWeight:{value:r[0]},gaussianOffsets:{value:x},gaussianWeights:{value:s}},vertexShader:`

				varying vec2 vUv;

				void main() {

					vUv = uv;
					gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

				}`,fragmentShader:`

				#include <common>

				varying vec2 vUv;

				uniform sampler2D colorTexture;
				uniform vec2 invSize;
				uniform vec2 direction;
				uniform float centerWeight;
				uniform float gaussianOffsets[KERNEL_PAIRS];
				uniform float gaussianWeights[KERNEL_PAIRS];

				void main() {

					vec3 diffuseSum = texture2D( colorTexture, vUv ).rgb * centerWeight;

					for ( int i = 0; i < KERNEL_PAIRS; i ++ ) {

						vec2 uvOffset = direction * invSize * gaussianOffsets[ i ];
						vec3 sample1 = texture2D( colorTexture, vUv + uvOffset ).rgb;
						vec3 sample2 = texture2D( colorTexture, vUv - uvOffset ).rgb;
						diffuseSum += ( sample1 + sample2 ) * gaussianWeights[ i ];

					}

					gl_FragColor = vec4( diffuseSum, 1.0 );

				}`})}_getCompositeMaterial(e){return new Ne({defines:{NUM_MIPS:e},uniforms:{blurTexture1:{value:null},blurTexture2:{value:null},blurTexture3:{value:null},blurTexture4:{value:null},blurTexture5:{value:null},bloomStrength:{value:1},bloomFactors:{value:null},bloomTintColors:{value:null},bloomRadius:{value:0}},vertexShader:`

				varying vec2 vUv;

				void main() {

					vUv = uv;
					gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

				}`,fragmentShader:`

				varying vec2 vUv;

				uniform sampler2D blurTexture1;
				uniform sampler2D blurTexture2;
				uniform sampler2D blurTexture3;
				uniform sampler2D blurTexture4;
				uniform sampler2D blurTexture5;
				uniform float bloomStrength;
				uniform float bloomRadius;
				uniform float bloomFactors[NUM_MIPS];
				uniform vec3 bloomTintColors[NUM_MIPS];

				float lerpBloomFactor( const in float factor ) {

					float mirrorFactor = 1.2 - factor;
					return mix( factor, mirrorFactor, bloomRadius );

				}

				void main() {

					// 3.0 for backwards compatibility with previous alpha-based intensity
					vec3 bloom = 3.0 * bloomStrength * (
						lerpBloomFactor( bloomFactors[ 0 ] ) * bloomTintColors[ 0 ] * texture2D( blurTexture1, vUv ).rgb +
						lerpBloomFactor( bloomFactors[ 1 ] ) * bloomTintColors[ 1 ] * texture2D( blurTexture2, vUv ).rgb +
						lerpBloomFactor( bloomFactors[ 2 ] ) * bloomTintColors[ 2 ] * texture2D( blurTexture3, vUv ).rgb +
						lerpBloomFactor( bloomFactors[ 3 ] ) * bloomTintColors[ 3 ] * texture2D( blurTexture4, vUv ).rgb +
						lerpBloomFactor( bloomFactors[ 4 ] ) * bloomTintColors[ 4 ] * texture2D( blurTexture5, vUv ).rgb
					);

					float bloomAlpha = max( bloom.r, max( bloom.g, bloom.b ) );
					gl_FragColor = vec4( bloom, bloomAlpha );

				}`})}};_e.BlurDirectionX=new be(1,0);_e.BlurDirectionY=new be(0,1);import{ColorManagement as Xt,RawShaderMaterial as Zt,UniformsUtils as Kt,LinearToneMapping as Yt,ReinhardToneMapping as $t,CineonToneMapping as Jt,AgXToneMapping as eo,ACESFilmicToneMapping as to,NeutralToneMapping as oo,CustomToneMapping as io,SRGBTransfer as ao}from"./three-0.188.0.module.min.js";var De={name:"OutputShader",uniforms:{tDiffuse:{value:null},toneMappingExposure:{value:1}},vertexShader:`
		precision highp float;

		uniform mat4 modelViewMatrix;
		uniform mat4 projectionMatrix;

		attribute vec3 position;
		attribute vec2 uv;

		varying vec2 vUv;

		void main() {

			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

		}`,fragmentShader:`

		precision highp float;

		uniform sampler2D tDiffuse;

		#include <tonemapping_pars_fragment>
		#include <colorspace_pars_fragment>

		varying vec2 vUv;

		void main() {

			gl_FragColor = texture2D( tDiffuse, vUv );

			// tone mapping

			#ifdef LINEAR_TONE_MAPPING

				gl_FragColor.rgb = LinearToneMapping( gl_FragColor.rgb );

			#elif defined( REINHARD_TONE_MAPPING )

				gl_FragColor.rgb = ReinhardToneMapping( gl_FragColor.rgb );

			#elif defined( CINEON_TONE_MAPPING )

				gl_FragColor.rgb = CineonToneMapping( gl_FragColor.rgb );

			#elif defined( ACES_FILMIC_TONE_MAPPING )

				gl_FragColor.rgb = ACESFilmicToneMapping( gl_FragColor.rgb );

			#elif defined( AGX_TONE_MAPPING )

				gl_FragColor.rgb = AgXToneMapping( gl_FragColor.rgb );

			#elif defined( NEUTRAL_TONE_MAPPING )

				gl_FragColor.rgb = NeutralToneMapping( gl_FragColor.rgb );

			#elif defined( CUSTOM_TONE_MAPPING )

				gl_FragColor.rgb = CustomToneMapping( gl_FragColor.rgb );

			#endif

			// color space

			#ifdef SRGB_TRANSFER

				gl_FragColor = sRGBTransferOETF( gl_FragColor );

			#endif

		}`};var Ue=class extends de{constructor(){super(),this.isOutputPass=!0,this.uniforms=Kt.clone(De.uniforms),this.material=new Zt({name:De.name,uniforms:this.uniforms,vertexShader:De.vertexShader,fragmentShader:De.fragmentShader}),this._fsQuad=new we(this.material),this._outputColorSpace=null,this._toneMapping=null}render(e,r,c){this.uniforms.tDiffuse.value=c.texture,this.uniforms.toneMappingExposure.value=e.toneMappingExposure,(this._outputColorSpace!==e.outputColorSpace||this._toneMapping!==e.toneMapping)&&(this._outputColorSpace=e.outputColorSpace,this._toneMapping=e.toneMapping,this.material.defines={},Xt.getTransfer(this._outputColorSpace)===ao&&(this.material.defines.SRGB_TRANSFER=""),this._toneMapping===Yt?this.material.defines.LINEAR_TONE_MAPPING="":this._toneMapping===$t?this.material.defines.REINHARD_TONE_MAPPING="":this._toneMapping===Jt?this.material.defines.CINEON_TONE_MAPPING="":this._toneMapping===to?this.material.defines.ACES_FILMIC_TONE_MAPPING="":this._toneMapping===eo?this.material.defines.AGX_TONE_MAPPING="":this._toneMapping===oo?this.material.defines.NEUTRAL_TONE_MAPPING="":this._toneMapping===io&&(this.material.defines.CUSTOM_TONE_MAPPING=""),this.material.needsUpdate=!0),this.renderToScreen===!0?(e.setRenderTarget(null),this._fsQuad.render(e)):(e.setRenderTarget(r),this.clear&&e.clear(e.autoClearColor,e.autoClearDepth,e.autoClearStencil),this._fsQuad.render(e))}dispose(){this.material.dispose(),this._fsQuad.dispose()}};var Xe=new WeakMap;function ft({sounds:g=[],base:e,root:r,report:c=console.warn,dimension:x="3d"}){let s=new Map(g.map(t=>[t.id,t])),u=new Map,S=new Map,h=new Set,y=new Map,E=new Map,B=new AbortController,f,F,U,ie,H,$,P=!1,V=!1,Q=!1,T=.55,K=Xe.get(r);K&&(Q=K.muted,T=K.volume);let I={},ae=[0,0,0],ee=new Set,X=new Set,ne="outside",L=0;function me(){if(!(f||P)){f=new AudioContext({sampleRate:48e3}),F=f.createGain(),U=f.createDynamicsCompressor(),U.threshold.value=-12,U.knee.value=12,U.ratio.value=8,U.attack.value=.003,U.release.value=.2,F.connect(U).connect(f.destination);for(let t of["effects","ambience","music"])I[t]=f.createGain(),I[t].gain.value=t==="ambience"?.45:1,I[t].connect(F);H=f.createConvolver(),ie=f.createGain(),$=f.createBiquadFilter(),$.type="lowpass",$.frequency.value=8e3,H.connect($).connect(ie).connect(F),Y(ne),fe()}}function fe(){F&&F.gain.setTargetAtTime(Q||V?0:T*T,f.currentTime,.03)}function Y(t){if(!["outside","small-room","hall"].includes(t))throw Error("audio: unknown room");if(ne=t,!f)return;ie.gain.value=t==="outside"?0:t==="hall"?.2:.1;let w=Math.floor(f.sampleRate*(t==="hall"?1.7:.35)),b=f.createBuffer(2,w,f.sampleRate),W=1973;for(let N=0;N<2;N++){let te=b.getChannelData(N);for(let C=0;C<w;C++)W=Math.imul(W,1664525)+1013904223>>>0,te[C]=(W/2147483648-1)*Math.pow(1-C/w,3)}H.buffer=b}async function J(t){if(u.has(t))return u.get(t);if(S.has(t))return S.get(t);let w=s.get(t);if(!w)throw Error("audio: unknown imported sound "+t);let b=(async()=>{let W=w.files?.[0];if(!W||!W.file.startsWith("sounds/")||!/^sounds\/[a-z0-9-]+\.wav$/.test(W.file))throw Error("audio: invalid sample path");let N=new URL(e,document.baseURI),te=new URL(W.file,N);if(te.origin!==new URL(document.baseURI).origin||!te.pathname.startsWith(N.pathname))throw Error("audio: sample outside game");let C=await fetch(te,{signal:B.signal});if(!C.ok)throw Error("audio: "+t+" HTTP "+C.status);let le=await C.arrayBuffer();if(le.byteLength!==W.bytes)throw Error("audio: size mismatch "+t);if(crypto.subtle&&[...new Uint8Array(await crypto.subtle.digest("SHA-256",le))].map(G=>G.toString(16).padStart(2,"0")).join("")!==W.sha256)throw Error("audio: checksum mismatch "+t);let se=await f.decodeAudioData(le);return P?null:(u.set(t,se),se)})();S.set(t,b);try{return await b}finally{S.delete(t)}}function q(t){if(h.has(t)){h.delete(t);try{t.source.stop()}catch{}t.source.disconnect(),t.gain.disconnect(),t.pan?.disconnect()}}function oe(t,w=.18){if(!(!h.has(t)||t.fading)){t.fading=!0,t.gain.gain.setTargetAtTime(0,f.currentTime,w/3);try{t.source.stop(f.currentTime+w)}catch{}}}function O(t){!t.position||!t.pan?.pan||t.fading||(t.pan.pan.value=Math.max(-1,Math.min(1,(t.position[0]-ae[0])/450)),t.gain.gain.setTargetAtTime(t.volume/(1+Math.hypot(t.position[0]-ae[0],t.position[1]-ae[1])/500),f.currentTime,.03))}function o(t,w,b={}){if(!w||P||V||Q||f.state!=="running")return null;let W=s.get(t),N=b.loop??W?.loop??!1,te=b.bus||(N&&t!=="engine"?"ambience":"effects");if(!I[te])throw Error("audio: unknown bus");let C=N&&[...h].find(he=>he.loop&&he.id===t&&!he.fading);if(C)return b.position&&(C.position=b.position.slice(),C.pan?.positionX?[C.pan.positionX.value,C.pan.positionY.value,C.pan.positionZ.value]=b.position:O(C)),C;if(te==="ambience"&&[...h].filter(he=>he.bus==="ambience").length>=4)return null;if(h.size>=32){let he=[...h].filter(ye=>!ye.loop).sort((ye,Me)=>ye.priority-Me.priority||ye.start-Me.start)[0];if(!he||he.priority>(b.priority??1))return null;q(he)}let le=f.createBufferSource(),se=f.createGain();le.buffer=w,le.loop=N,le.playbackRate.value=b.rate??(N?1:1+(Math.random()-.5)*.06);let pe=Math.min(1,Math.max(0,b.gain??W?.gain??.6));se.gain.setValueAtTime(N?0:pe,f.currentTime),N&&se.gain.linearRampToValueAtTime(pe,f.currentTime+.3);let G;le.connect(se),b.position?(x==="3d"?(G=f.createPanner(),G.panningModel="HRTF",G.distanceModel="inverse",G.refDistance=2,G.maxDistance=80,G.rolloffFactor=1.3,[G.positionX.value,G.positionY.value,G.positionZ.value]=b.position):G=f.createStereoPanner(),se.connect(G).connect(I[te])):se.connect(I[te]),te==="effects"&&(G||se).connect(H);let xe={id:t,source:le,gain:se,pan:G,loop:N,bus:te,volume:pe,position:b.position?.slice(),priority:b.priority??1,start:f.currentTime};return x==="2d"&&G&&(se.gain.cancelScheduledValues(f.currentTime),O(xe)),h.add(xe),le.onended=()=>q(xe),le.start(),xe}async function v(t,w={}){if(!s.has(t))return c("audio: unknown imported sound "+t),null;if(!f||P||V||Q||f.state!=="running")return null;if(w.position&&(!Array.isArray(w.position)||w.position.length!==3||w.position.some(C=>!Number.isFinite(C))))throw Error("audio: invalid position");for(let C of["rate","gain","cooldown","priority"])if(w[C]!==void 0&&!Number.isFinite(w[C]))throw Error("audio: invalid "+C);let b=L,W=E.get(t),N=f.currentTime;if(N-(y.get(t)??-99)<(w.cooldown??.045))return null;y.set(t,N);let te=w.loop??s.get(t).loop;try{let C=await J(t);return b!==L||W!==E.get(t)||!te&&f.currentTime-N>.2||w.ambient&&!l.includes(t)?null:o(t,C,w)}catch(C){return!P&&C.name!=="AbortError"&&!X.has(t)&&(X.add(t),c(String(C))),null}}let p=new Map;function _(t){let w={hit:[160,80],damage:[120,60],death:[180,90,45],respawn:[330,440,660],pickup:[660,990],win:[440,554,660,880],lose:[220,164,110]};if(!Object.hasOwn(w,t)||!f||P||V||Q||f.state!=="running")return null;let b="cue:"+t,W=f.currentTime;if(W-(y.get(b)??-99)<.12)return null;if(y.set(b,W),!p.has(t)){let N=w[t],te=N.length*.085,C=f.createBuffer(1,Math.ceil(te*f.sampleRate),f.sampleRate),le=C.getChannelData(0),se=0,pe=1973;for(let G=0;G<le.length;G++){let xe=G/f.sampleRate,he=Math.min(N.length-1,Math.floor(xe/.085)),ye=xe%.085;se+=2*Math.PI*N[he]/f.sampleRate,pe=Math.imul(pe,1664525)+1013904223>>>0;let Me=["hit","damage","death"].includes(t)?(pe/2147483648-1)*.25:0,Ee=Math.min(1,ye/.004)*Math.max(0,1-ye/.085)**2;le[G]=(Math.sin(se)*.35+Math.sin(se*2)*.06+Me)*Ee}p.set(t,C)}return o(b,p.get(t),{gain:.5,rate:1,priority:2})}let l=[];async function R(t){l=[...new Set(t)].slice(0,4);let w=new Set(l);for(let b of h)b.bus==="ambience"&&!w.has(b.id)&&oe(b);for(let b of l)!ee.has(b)&&![...h].some(W=>W.loop&&W.id===b&&!W.fading)&&(ee.add(b),v(b,{loop:!0,ambient:!0,bus:"ambience"}).finally(()=>ee.delete(b)))}async function j(t){if(!(!t.isTrusted||P||V)){me();try{await f.resume(),await Promise.all([...s.keys()].map(w=>J(w).catch(b=>{!X.has(w)&&b.name!=="AbortError"&&(X.add(w),c("audio: "+b.message))}))),P||await R(l)}catch(w){P||c("audio: "+w.message)}}}return r.addEventListener("pointerdown",j,{signal:B.signal}),document.addEventListener("keydown",j,{signal:B.signal}),{play:v,cue:_,ambience:R,setRoom:Y,unlock:j,stop(t){if(s.has(t)){E.set(t,(E.get(t)||0)+1);for(let w of[...h])w.id===t&&q(w)}},setVolume(t){T=Math.max(0,Math.min(1,Number.isFinite(t)?t:.55)),Xe.set(r,{muted:Q,volume:T}),fe()},setMuted(t){if(Q=!!t,Xe.set(r,{muted:Q,volume:T}),L++,Q)for(let w of[...h])q(w);fe(),Q||R(l)},setPaused(t){if(V!==!!t){if(V=!!t,L++,V){for(let w of[...h])q(w);f?.suspend().catch(()=>{})}else f&&f.resume().then(()=>R(l)).catch(()=>{});fe()}},listener(t,w=[0,0,-1],b=[0,1,0]){if(ae.splice(0,3,...t),!f)return;if(x==="2d")for(let N of h)O(N);let W=f.listener;for(let[N,te]of[["position",t],["forward",w],["up",b]])for(let C=0;C<3;C++)W[N+"XYZ"[C]]&&(W[N+"XYZ"[C]].value=te[C])},connectMusic(t){if(!f)throw Error("audio: unlock with player interaction first");if(t.context!==f)throw Error("audio: music must use the game AudioContext");return t.connect(I.music),()=>t.disconnect(I.music)},get context(){return f},get preferences(){return{muted:Q,volume:T}},reset(){L++;for(let t of[...h])q(t);y.clear(),R(l)},stats(){return{voices:h.size,loops:[...h].filter(t=>t.loop).length,buffers:u.size,cue_buffers:p.size,state:f?.state||"locked"}},dispose(){if(!P){P=!0,B.abort();for(let t of[...h])q(t);u.clear(),p.clear(),S.clear(),H?.disconnect(),$?.disconnect(),ie?.disconnect(),Object.values(I).forEach(t=>t.disconnect()),F?.disconnect(),U?.disconnect(),f?.close().catch(()=>{})}}}}var ht=(g,e,r)=>Math.max(e,Math.min(r,g));function ro({adapter:g,config:e,root:r,report:c=console.warn,controls:x=!0}){e||={effects:[],sounds:[],bindings:[],quality:"auto"};let s=new Map((e.effects||[]).map(o=>[o.id,o])),u=new Map,S=new AbortController,h=ft({sounds:e.sounds,base:e.base,root:r,report:c,dimension:g.dimension}),y={events:{},effects:{},sounds:{}},E=(o,v)=>{(Object.keys(o).length<64||Object.hasOwn(o,v))&&(o[v]=Math.min(1e6,(o[v]||0)+1))},B=new Map;for(let o of e.bindings||[])B.set(o.event,[...B.get(o.event)||[],o.sound]);let f=e.quality||"auto",F=2,U=0,ie=!1,H=document.hidden,$=!1,P=0,V=0,Q=!0,T=0,K=matchMedia("(prefers-reduced-motion: reduce)"),I=K.matches;function ae(){g.quality(F,I)}function ee(o,v={}){let p=s.get(o);if(!p)throw Error("presentation: unknown imported effect "+o);let _={...p.defaults};for(let[l,R]of Object.entries(v))if(["position","normal"].includes(l)){if(!Array.isArray(R)||R.length!==3||R.some(j=>!Number.isFinite(j)||Math.abs(j)>1e6))throw Error("presentation: invalid "+l);_[l]=R.slice()}else if(l==="color"){if(!/^#[a-f0-9]{6}$/i.test(R))throw Error("presentation: invalid color");_[l]=R}else if(l==="fixed"){if(typeof R!="boolean")throw Error("presentation: invalid fixed");_[l]=R}else if(["intensity","scale","lifetime","cycle","hour","width","depth","y","speed","density","radius"].includes(l)){if(!Number.isFinite(R))throw Error("presentation: invalid "+l);_[l]=ht(R,l==="y"?-1e4:0,l==="cycle"?86400:l==="width"||l==="depth"?1e3:l==="hour"?24:l==="lifetime"?120:100)}else throw Error("presentation: unknown parameter "+l);return _}function X(o,v={}){let p=ee(o,v);return u.set(o,p),g.set(o,p),oe}function ne(o,v={}){if(ie||H||$)return;let p=ee(o,v);if(o.startsWith("blood")&&!Q){s.has("metal-sparks")&&g.emit("metal-sparks",p);return}g.emit(o,p),E(y.effects,o)}let L=new Map,me={shot:["muzzle-flash"],hit:["blood-spray","blood-pool","blood-decal","metal-sparks","stone-debris","hit-flash"],pickup:["pickup-glow"],splash:["water-splash","water-ripple"],win:["magic"]};function fe(o,v=[0,0,0],p=[0,1,0],_="flesh"){if(ie||H||$)return;E(y.events,o);for(let j of L.has(o)?L.get(o).effects:me[o]||[])s.has(j)&&(!j.startsWith("blood")||_==="flesh")&&(j!=="metal-sparks"||_==="metal")&&(j!=="stone-debris"||_==="stone")&&ne(j,{position:v,normal:p});let l=L.has(o)?L.get(o).sounds:B.get(o),R=l?.[Math.floor(Math.random()*l.length)];R?(E(y.sounds,R),h.play(R,{position:g.dimension==="2d"?[v[0],v[1],0]:v})):e.feedback===!0&&!L.has(o)&&h.cue(o)}function Y(){h.setPaused(ie||H)}S.signal.addEventListener("abort",()=>h.dispose(),{once:!0}),document.addEventListener("visibilitychange",()=>{H=document.hidden,Y()},{signal:S.signal}),K.addEventListener("change",o=>{I=o.matches,ae()},{signal:S.signal});let q=(s.get(e.environment)?.sounds||[]).filter(o=>e.sounds?.find(v=>v.id===o)?.loop);B.has("ambient")&&q.push(...B.get("ambient"));let oe={audio:h,set:X,emit:ne,event:fe,bindEvent(o,{effect:v,sound:p}={}){if(typeof o!="string"||!o||o.length>64)throw Error("presentation: invalid event name");if(v&&!s.has(v))throw Error("presentation: event effect was not imported "+v);if(p&&!e.sounds?.some(_=>_.id===p))throw Error("presentation: event sound was not imported "+p);return L.set(o,{effects:v?[v]:[],sounds:p?[p]:[]}),oe},setEnvironment(o){let v=s.get(o);if(v?.category!=="environment")throw Error("presentation: environment was not imported");u.clear(),g.clear?.();for(let p of v.effects)X(p);return q=v.sounds.filter(p=>e.sounds?.find(_=>_.id===p)?.loop),h.ambience(q),oe},setPaused(o){ie=!!o,Y()},setActive(o){H=!o||document.hidden,Y()},setBlood(o){Q=!!o,g.blood?.(Q)},setQuality(o){if(!["auto","low","medium","high"].includes(o))throw Error("presentation: unknown quality");f=o,F=o==="low"?0:o==="medium"?1:2,P=V=0,ae()},registerSurface(...o){return g.registerSurface(...o)},applyObject(o,v,p){return g.applyObject(o,v,ee(v,p))},update(o){if(ie||H||$)return;let v=ht(o,0,.1);U+=v,f==="auto"&&(o>.025?(P+=v,V=0):(V+=v,P=Math.max(0,P-v)),P>2&&F>0&&(F--,P=0,ae()),V>12&&F<2&&(F++,V=0,ae())),g.update(v,U)?.thunder&&(T=U+1.2),T&&U>=T&&(T=0,e.sounds?.some(_=>_.id==="thunder")&&h.play("thunder",{gain:.4}));let p=u.get("day-night");if(p&&q.includes("forest-day")&&q.includes("forest-night")){let _=p.fixed?p.hour:(p.hour+U*24/Math.max(1,p.cycle))%24;h.ambience([_>6&&_<19?"forest-day":"forest-night",...q.filter(l=>!l.startsWith("forest-"))])}else h.ambience(q)},render(){g.render?.()},resize(){g.resize?.()},reset(){U=T=0,g.reset(),h.reset(),P=V=0;for(let o of Object.values(y))for(let v of Object.keys(o))delete o[v]},audit(){return{events:{...y.events},effects:{...y.effects},sounds:{...y.sounds}}},stats(){return{...g.stats(),...h.stats(),quality:["low","medium","high"][F],time:U}},dispose(){$||($=!0,S.abort(),O?.remove(),g.dispose())}},O;if(x&&(s.size||e.sounds?.length||e.feedback===!0)){O=document.createElement("div"),O.className="aurago-game-presentation",O.style.cssText="position:absolute;right:12px;top:12px;z-index:1100;display:flex;gap:8px;align-items:center;padding:7px 10px;border:1px solid #ffffff30;border-radius:12px;background:#101822d9;color:#fff;font:12px system-ui;max-width:90%";let o=document.createElement("button");o.textContent=h.preferences.muted?"\u266B \xD7":"\u266A",o.title="Sound",o.setAttribute("aria-label","Mute sound"),o.setAttribute("aria-pressed",String(h.preferences.muted));let v=h.preferences.muted;o.onclick=()=>{v=!v,o.textContent=v?"\u266B \xD7":"\u266A",o.setAttribute("aria-pressed",String(v)),h.setMuted(v)};let p=document.createElement("input");p.type="range",p.min="0",p.max="100",p.value=String(Math.round(h.preferences.volume*100)),p.style.width="68px",p.setAttribute("aria-label","Volume"),p.oninput=()=>h.setVolume(+p.value/100);let _=document.createElement("select");_.setAttribute("aria-label","Effects quality");for(let l of["auto","low","medium","high"])_.add(new Option(l,l));if(_.value=f,_.onchange=()=>oe.setQuality(_.value),O.append(o,p,_),[...s.keys()].some(l=>l.startsWith("blood"))){let l=document.createElement("button");l.textContent="\u25CF",l.title="Blood effects",l.setAttribute("aria-label","Blood effects"),l.setAttribute("aria-pressed","true"),l.onclick=()=>{oe.setBlood(!Q),l.setAttribute("aria-pressed",String(Q))},O.append(l)}O.style.colorScheme="dark",O.style.accentColor="#71dfce",O.style.flexWrap="wrap";for(let l of O.querySelectorAll("button,select"))l.style.cssText="font:inherit;color:inherit;border:1px solid #ffffff28;border-radius:7px;background:#243443;padding:6px;min-height:"+(matchMedia("(pointer: coarse)").matches?44:32)+"px";r.append(O)}for(let o of s.values())o.category!=="environment"&&X(o.id);return oe.setQuality(f),h.ambience(q),Y(),oe}var so=`attribute float size;attribute float alpha;attribute float kind;varying vec3 tint;varying float opacity;varying float shape;
void main(){tint=color;opacity=alpha;shape=kind;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(size*650./max(1.,-p.z),1.,kind<.5?34.:160.);}`,no=`varying vec3 tint;varying float opacity;varying float shape;void main(){vec2 p=gl_PointCoord*2.-1.;float a;
if(shape<.5){p.x*=6.;a=(1.-smoothstep(.35,1.,length(p)))*.5;}
else if(shape<1.5){a=(1.-smoothstep(.05,1.,length(p)))*.5;}
else if(shape<2.5){a=1.-smoothstep(.65,1.,length(p));}
else if(shape<3.5){p.y*=1.8;a=1.-smoothstep(.5,1.,length(p));}
else {p.y*=3.;a=(1.-smoothstep(0.,1.,length(p)))*.16;}
if(a*opacity<.015)discard;gl_FragColor=vec4(tint,a*opacity);}`,lo={uniforms:{tDiffuse:{value:null},time:{value:0},vignette:{value:0},grain:{value:0},heat:{value:0},underwater:{value:0},grade:{value:0}},vertexShader:"varying vec2 uv0;void main(){uv0=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",fragmentShader:`uniform sampler2D tDiffuse;uniform float time,vignette,grain,heat,underwater,grade;varying vec2 uv0;
void main(){vec2 p=uv0;p.x+=(sin(p.y*32.+time*2.)*.002+sin(p.y*77.-time)*.001)*(heat+underwater);vec3 c=texture2D(tDiffuse,p).rgb;
c=mix(c,c*vec3(.55,.86,1.04),underwater*.6);c=mix(c,pow(max(c,vec3(0.)),vec3(.97))*vec3(1.035,1.01,.96),grade*.4);
c*=1.-vignette*.6*smoothstep(.15,.8,length(uv0-.5));c+=(fract(sin(dot(uv0+time,vec2(12.9898,78.233)))*43758.5453)-.5)*grain*.035;gl_FragColor=vec4(c,1.);}`};function $o({scene:g,camera:e,renderer:r,sun:c,ambient:x}){let s=new m.Group;s.name="AuraGo presentation",g.add(s);let u=new Map,S=new Map,h=[],y=[],E=[],B=[],f=new Map,F=2,U=!1,ie=!0,H=0,$=!1,P=71237,V=0,Q=6,T=()=>(P^=P<<13,P^=P>>>17,P^=P<<5,(P>>>0)/4294967296),K=new m.Vector3,I=new m.Vector3,ae=new m.Raycaster,ee=new m.Vector3,X={background:g.background,fog:g.fog,sun:c&&{color:c.color.clone(),intensity:c.intensity,position:c.position.clone()},ambient:x?.intensity},ne=4e3,L=new Float32Array(ne*3),me=new Float32Array(ne*3),fe=new Float32Array(ne),Y=new Float32Array(ne),J=new Float32Array(ne),q=new m.BufferGeometry;for(let[a,d,z]of[["position",L,3],["color",me,3],["size",fe,1],["alpha",Y,1],["kind",J,1]])q.setAttribute(a,new m.BufferAttribute(d,z).setUsage(m.DynamicDrawUsage));q.setDrawRange(0,0);let oe=new m.ShaderMaterial({vertexShader:so,fragmentShader:no,vertexColors:!0,transparent:!0,depthWrite:!1}),O=new m.Points(q,oe);O.frustumCulled=!1,s.add(O),h.push(q,oe);let o,v,p,_,l,R,j,t,w,b,W=new m.Color,N=new m.Color;function te(){if(o)return;o=new ke,o.scale.setScalar(210),o.material.uniforms.cloudCoverage.value=0,o.material.uniforms.auraSkyColor={value:new m.Color(.42,.62,.78)},o.material.fragmentShader=`uniform vec3 auraSkyColor;
`+o.material.fragmentShader.replace("gl_FragColor = vec4( texColor, 1.0 );","vec3 d=normalize(vWorldPosition-cameraPosition);vec3 atmosphere=mix(auraSkyColor,auraSkyColor*vec3(.1,.28,.52),pow(max(0.,d.y),.45));gl_FragColor = vec4(mix(atmosphere,clamp(texColor*.035,0.,1.),.3),1.0);"),s.add(o),h.push(o.geometry,o.material);let a=new m.BufferGeometry,d=new Float32Array(1200*3);for(let D=0;D<1200;D++)I.set(T()-.5,T()-.5,T()-.5).normalize().multiplyScalar(190),d.set(I.toArray(),D*3);a.setAttribute("position",new m.BufferAttribute(d,3));let z=new m.PointsMaterial({color:13164287,size:.65,transparent:!0,depthWrite:!1,fog:!1});v=new m.Points(a,z),s.add(v),h.push(a,z);let M=new m.SphereGeometry(4,24,16),n=new m.MeshBasicMaterial({color:14147815,fog:!1});_=new m.Mesh(M,n),_.position.set(-80,100,-120),s.add(_),h.push(M,n);let i=new m.SphereGeometry(205,32,16),k=new m.ShaderMaterial({side:m.BackSide,transparent:!0,depthWrite:!1,uniforms:{time:{value:0},coverage:{value:.5},night:{value:0}},vertexShader:"varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",fragmentShader:`varying vec3 p;uniform float time,coverage,night;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float noise(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
void main(){vec3 d=normalize(p);vec2 uv=night>1.1?vec2(atan(d.z,d.x),asin(d.y))*3.:d.xz/max(.12,d.y)*1.7+vec2(time*.015,0);float n=0.,a=.55;for(int i=0;i<5;i++){n+=a*noise(uv);uv=uv*2.03+.71;a*=.5;}float c=smoothstep(1.-coverage,1.15-coverage,n)*(night>1.1?1.:smoothstep(0.,.2,d.y));gl_FragColor=night>1.1?vec4(mix(vec3(.05,.12,.3),vec3(.3,.07,.4),n),c*.45):vec4(mix(vec3(.78,.87,.95),vec3(.09,.12,.18),night),c*.42);}`});p=new m.Mesh(i,k),s.add(p),h.push(i,k)}function C(){j||(j=new Le(r),j.addPass(new Oe(g,e)),t=new _e(new m.Vector2(512,512),.3,.35,.8),j.addPass(t),w=new Ce(lo),j.addPass(w),b=new Ue,j.addPass(b),Me())}function le(a,d){l&&(s.remove(l),l.geometry.dispose(),l.material.dispose(),l.dispose(),R.dispose());let z=new Uint8Array(4096*4);for(let i=0;i<4096;i++)z[i*4]=128+Math.sin(i*.37)*32,z[i*4+1]=128+Math.cos(i*.51)*32,z[i*4+2]=245,z[i*4+3]=255;R=new m.DataTexture(z,64,64),R.wrapS=R.wrapT=m.RepeatWrapping,R.magFilter=R.minFilter=m.LinearFilter,R.needsUpdate=!0;let M=new m.PlaneGeometry(d.width||80,d.depth||80,32,32);l=new ze(M,{textureWidth:512,textureHeight:512,waterNormals:R,sunDirection:new m.Vector3(1,1,1),sunColor:16772305,waterColor:a==="water-river"?2387301:1204096,distortionScale:a==="water-ocean"?3:1.2,fog:!!g.fog}),l.material.fragmentShader=l.material.fragmentShader.replace("vec3 outgoingLight = albedo;","vec3 outgoingLight = mix(albedo,waterColor,.4);").replace("gl_FragColor = vec4( outgoingLight, alpha );",`
            float wave=sin(worldPosition.x*.32+time)*cos(worldPosition.z*.24-time*.6);
            float foam=smoothstep(.94,.995,wave)*(.3+.7*sin(worldPosition.x*8.+worldPosition.z*9.)*sin(worldPosition.x*8.+worldPosition.z*9.));
            outgoingLight=mix(outgoingLight,vec3(.65,.87,.9),foam*.25);
            gl_FragColor = vec4(outgoingLight, alpha);`),l.rotation.x=-Math.PI/2,l.position.fromArray(d.position||[0,d.y??-.05,20]),l.userData.base=M.attributes.position.array.slice(),l.userData.id=a,l.userData.speed=d.speed||.6;let n=l.onBeforeRender;l.onBeforeRender=function(...i){F===2&&n.apply(this,i)},s.add(l)}function se(a,d){if(u.set(a,d),a.startsWith("sky-")||a==="day-night"){for(let z of u.keys())a.startsWith("sky-")&&z.startsWith("sky-")&&z!==a&&u.delete(z);te()}["water-lake","water-river","water-ocean"].includes(a)&&le(a,d),["bloom","color-grade","vignette","film-grain","heat-haze","underwater"].includes(a)&&C(),a==="fog-distance"&&(g.fog=new m.FogExp2(10268850,d.density??.018))}function pe(a,d){return S.size?(ae.set(I.set(a,200,d),ee.set(0,-1,0)),ae.intersectObjects([...S.keys()],!0)[0]?.point.y??0):0}function G(a,d,z){let M=[500,1500,4e3][F];if(y.length>=M)return;let n=a.startsWith("rain"),i=a==="snow",k=a==="smoke"||a.startsWith("fog"),D=a==="wind-leaves",A=a.startsWith("blood"),re=a==="fire",ce=a==="engine-trail",ve=a==="water-splash",ue=a==="stone-debris",dt=A?d.color||"#9f162a":k?"#9caebb":n||ve?"#b3d7ed":ue?"#a69b89":i?"#f5faff":D?"#9eae55":ce||a==="magic"||a==="teleport"||a==="pickup-glow"?"#76ddff":re?"#ff792e":"#ffbd57";W.set(d.color&&d.color!=="#ffffff"?d.color:dt);let Pe=z||d.position||[0,1,0],Se=d.scale||1;y.push({id:a,x:Pe[0],y:Pe[1],z:Pe[2],vx:(T()-.5)*(n?2:6)*Se,vy:n?-26:i?-1.5:k?.5+T():(T()*5+1)*Se,vz:(T()-.5)*(n?1:6)*Se,age:0,life:n?2.5:i?12:k?5:d.lifetime||1.5,size:(n?.25:i?.09:k?1.8:A?.11:.18)*Se,c:W.toArray(),kind:n?0:a.startsWith("fog")?4:k?1:D?3:2,floor:n||i?pe(Pe[0],Pe[2]):0});let Z=y[y.length-1];if((re||ce)&&(Z.kind=1,Z.size=(re?.5:.25)*Se,Z.life=re?1:.5,Z.vx*=.1,Z.vz*=.1,Z.vy=re?2:0,ce)){let Ve=d.normal||[0,0,-1];Z.vx=Ve[0]*5,Z.vy=Ve[1]*5,Z.vz=Ve[2]*5}(a==="muzzle-flash"||a==="hit-flash")&&(Z.life=.12,Z.size=.6*Se,Z.kind=1,Z.vx=Z.vy=Z.vz=0),d.normal&&(A||a==="metal-sparks"||ue||ve)&&(Z.vx+=d.normal[0]*3,Z.vy+=d.normal[1]*3,Z.vz+=d.normal[2]*3),(a==="wind-dust"||D)&&(Z.vx=3,Z.vy=-.15,Z.life=8,Z.size=D?.16:.5,Z.kind=D?3:1)}function xe(a,d){if(!ie)return;for(a==="blood-pool"&&(d={...d,position:[d.position?.[0]||0,pe(d.position?.[0]||0,d.position?.[2]||0),d.position?.[2]||0],normal:[0,1,0]});E.length>=[24,48,96][F];){let A=E.shift();A.mesh.removeFromParent(),A.mesh.geometry.dispose(),A.mesh.material.dispose(),A.tex?.dispose()}let z=document.createElement("canvas");z.width=z.height=96;let M=z.getContext("2d");M.fillStyle=d.color||"#8c1625",M.beginPath();for(let A=0;A<=24;A++){let re=A/24*Math.PI*2,ce=25+T()*19,ve=48+Math.cos(re)*ce,ue=48+Math.sin(re)*ce;A?M.lineTo(ve,ue):M.moveTo(ve,ue)}M.fill();for(let A=0;A<14;A++)M.beginPath(),M.arc(T()*96,T()*96,1+T()*3,0,7),M.fill();let n=new m.CanvasTexture(z),i=new m.PlaneGeometry((a==="blood-pool"?1.2:.5)*(d.scale||1),(a==="blood-pool"?1:.6)*(d.scale||1)),k=new m.MeshBasicMaterial({map:n,transparent:!0,depthWrite:!1,polygonOffset:!0,polygonOffsetFactor:-2,side:m.DoubleSide}),D=new m.Mesh(i,k);ee.fromArray(d.normal||[0,1,0]),ee.lengthSq()<.001&&ee.set(0,1,0),ee.normalize(),D.quaternion.setFromUnitVectors(new m.Vector3(0,0,1),ee),D.position.fromArray(d.position||[0,0,0]).addScaledVector(ee,.006),s.add(D),E.push({mesh:D,tex:n,age:0,life:d.lifetime||30})}function he(a,d){if(!["blood-pool","blood-decal","blood-spray","hit-flash","metal-sparks","stone-debris","fire","smoke","embers","explosion","muzzle-flash","engine-trail","magic","teleport","pickup-glow","water-splash","water-ripple"].includes(a))return;if(a==="blood-pool"||a==="blood-decal"){xe(a,d);return}if(U&&(a==="hit-flash"||a==="muzzle-flash"))return;if(a==="hit-flash"){for(let M of B)M.id==="hit-flash"&&(M.age=0);G(a,{...d,color:"#efffff",lifetime:.08,scale:2});return}let z=Math.round((a==="explosion"?90:a==="muzzle-flash"?8:30)*Math.min(2,d.intensity??1));if(a!=="water-ripple")for(let M=0;M<z;M++)G(a,d);if(a==="explosion"){for(let M=0;M<18;M++)G("smoke",{...d,color:"#515760",scale:1.2,lifetime:3});for(let M of y.slice(-z-18,-18))M.vx*=2,M.vz*=2,M.vy*=1.5}if(a==="water-ripple"){for(;E.length>=[24,48,96][F];){let k=E.shift();k.mesh.removeFromParent(),k.mesh.geometry.dispose(),k.mesh.material.dispose(),k.tex?.dispose()}let M=new m.RingGeometry(.09,.1,32),n=new m.MeshBasicMaterial({color:11789555,transparent:!0,opacity:.65,side:m.DoubleSide,depthWrite:!1}),i=new m.Mesh(M,n);i.rotation.x=-Math.PI/2,i.position.fromArray(d.position||[0,.02,0]),s.add(i),E.push({mesh:i,age:0,life:d.lifetime||1.4,ripple:!0,scale:d.scale||1})}}function ye(a,d){let z=!1;if(H=d,e.getWorldPosition(K),o&&!u.has("day-night")&&![...u.keys()].some(n=>n.startsWith("sky-"))&&(o.visible=v.visible=p.visible=_.visible=!1),o&&(u.has("day-night")||[...u.keys()].some(n=>n.startsWith("sky-")))){let n=u.get("day-night"),i=[...u.keys()].find(ce=>ce.startsWith("sky-"))||"sky-clear",D=((n?n.fixed?n.hour:(n.hour+d*24/Math.max(1,n.cycle))%24:i==="sky-night"||i==="sky-space"?0:i==="sky-sunset"?17.4:11)-6)/24*Math.PI*2,A=Math.max(0,Math.sin(D)),re=1-Math.min(1,A*3);o.position.copy(K),p.position.copy(K),v.position.copy(K),_.position.copy(K).add(I.set(-80,100,-120)),o.material.uniforms.sunPosition.value.set(Math.cos(D)*100,Math.sin(D)*100,-30),o.material.uniforms.turbidity.value=i==="sky-storm"?18:5,o.material.uniforms.rayleigh.value=2,o.material.uniforms.auraSkyColor.value.set(i==="sky-storm"?6714244:A<.3?14189931:8371940),o.visible=re<.95,v.visible=re>.15,v.material.opacity=re,_.visible=i!=="sky-space"&&re>.4,re>.7&&(g.background=N.set(i==="sky-space"?396065:1121334)),c&&(c.position.set(Math.cos(D)*35,Math.sin(D)*40,15),c.intensity=.12+A*2.7,c.color.setRGB(1,.65+A*.28,.48+A*.4)),x&&(x.intensity=.3+A*1.3),p.material.uniforms.time.value=U?0:H,p.material.uniforms.coverage.value=i==="sky-cloudy"?.65:i==="sky-storm"?.85:.38,p.material.uniforms.night.value=re,p.visible=!0,p.material.uniforms.night.value=i==="sky-space"?1.5:re,g.fog&&g.fog.color.setRGB(.12+A*.45,.16+A*.48,.24+A*.45)}let M=[...u.keys()].find(n=>["rain-light","rain-heavy","snow","wind-dust","wind-leaves"].includes(n));if(M){V+=a*(M==="rain-heavy"?650:M==="rain-light"?220:M==="snow"?75:25)*[.3,.65,1][F]*Math.min(3,u.get(M).intensity??1);let n=Math.min(32,Math.floor(V));for(V=Math.min(1,V-n);n-- >0;)G(M,u.get(M),[K.x+(T()-.5)*34,K.y+8+T()*7,K.z+(T()-.5)*34])}for(let n of["fire","smoke","embers","engine-trail","fog-ground","fog-zone"])if(u.has(n)&&(n.startsWith("fog")||u.get(n).position)&&T()<a*18*Math.min(3,u.get(n).intensity??1)){let i=u.get(n),k=n.startsWith("fog"),D=i.position||[K.x,.5,K.z],A=n==="fog-zone"?i.radius||12:18;G(n,{...i,scale:k?5*(i.scale||1):i.scale,lifetime:k?8:i.lifetime||2},k?[D[0]+(T()-.5)*A*2,D[1],D[2]+(T()-.5)*A*2]:D)}u.has("thunderstorm")&&H>Q&&(z=!0,c&&!U&&(c.intensity=5),Q=H+5+T()*12);for(let n=y.length-1;n>=0;n--){let i=y[n];if(i.age+=a,i.age>i.life){y.splice(n,1);continue}if(i.x+=i.vx*a,i.y+=i.vy*a,i.z+=i.vz*a,!i.id.startsWith("rain")&&i.id!=="snow"&&i.kind!==1&&i.kind!==4&&(i.vy-=6*a),i.y<i.floor){i.id.startsWith("rain")&&F>0&&T()<.08&&he("water-ripple",{position:[i.x,i.floor+.02,i.z],lifetime:.6,scale:.25}),y.splice(n,1);continue}}for(let n=0;n<y.length;n++){let i=y[n];L.set([i.x,i.y,i.z],n*3),me.set(i.c,n*3),fe[n]=i.size*(i.kind===1?1+i.age*.2:1),Y[n]=(i.id.startsWith("rain")?Math.min(1,i.age*8):1)*(1-i.age/i.life),J[n]=i.kind}q.setDrawRange(0,y.length);for(let n of Object.values(q.attributes))n.needsUpdate=!0;for(let n=E.length-1;n>=0;n--){let i=E[n];i.age+=a,i.mesh.material.opacity=Math.min(1,(i.life-i.age)/Math.min(5,i.life)),i.ripple&&i.mesh.scale.setScalar((1+i.age*7)*i.scale),i.age>i.life&&(i.mesh.removeFromParent(),i.mesh.geometry.dispose(),i.mesh.material.dispose(),i.tex?.dispose(),E.splice(n,1))}for(let n of B)n.age+=a,n.clock.value=U?0:H,n.progress.value=n.id==="dissolve"?Math.min(1,n.age/n.life):n.id==="hit-flash"?Math.max(0,1-n.age*8):0;if(l){l.material.uniforms.time.value=H*l.userData.speed;let n=l.geometry.attributes.position,i=l.userData.base;for(let k=0;k<n.count;k++)n.array[k*3+2]=Math.sin(i[k*3]*.3+H)*Math.cos(i[k*3+1]*.25-H*.6)*(l.userData.id==="water-ocean"?.25:.035);n.needsUpdate=!0,l.geometry.computeVertexNormals(),l.material.uniforms.sunDirection.value.copy(c?.position||I.set(1,1,1)).normalize()}if(j){t.enabled=F>0&&u.has("bloom"),t.strength=.3*(u.get("bloom")?.intensity??1);let n=w.uniforms;n.time.value=H;for(let[i,k]of[["vignette","vignette"],["grain","film-grain"],["heat","heat-haze"],["underwater","underwater"],["grade","color-grade"]])n[i].value=u.has(k)?U&&["heat","underwater"].includes(i)?0:Math.min(2,u.get(k).intensity??1):0}return{thunder:z}}function Me(){let a=r.getSize(new m.Vector2);j?.setSize(a.x,a.y)}function Ee(){y.length=0;for(let a of E)a.mesh.removeFromParent(),a.mesh.geometry.dispose(),a.mesh.material.dispose(),a.tex?.dispose();E.length=0,q.setDrawRange(0,0),V=0,Q=6,P=71237;for(let a of B)a.age=0,a.progress.value=0,a.clock.value=0}return{dimension:"3d",set:se,emit:he,update:ye,resize:Me,reset:Ee,clear(){u.clear(),Ee(),g.fog=X.fog,o&&(o.visible=v.visible=p.visible=_.visible=!1),l&&(l.removeFromParent(),l.geometry.dispose(),l.material.dispose(),l.dispose(),R.dispose(),l=null)},quality(a,d){F=a,U=d,j&&j.setPixelRatio(Math.min(r.getPixelRatio(),a===0?.75:a===1?1:1.5))},blood(a){if(ie=a,!ie)for(let d of E)d.ripple||(d.life=0)},render(){j?j.render(0):r.render(g,e)},registerSurface(a,d="ground"){return S.set(a,d),()=>S.delete(a)},applyObject(a,d,z={}){if(!["hologram","dissolve","hit-flash"].includes(d))throw Error("presentation: unsupported object effect");if(U&&d==="hit-flash")return()=>{};f.get(a)?.(),f.size>=128&&f.values().next().value();let M=[];a.traverse(k=>{if(!k.isMesh)return;let D=k.material,A=(Array.isArray(D)?D:[D]).map(re=>{let ce=re.clone(),ve={material:ce,id:d,age:0,life:z.lifetime||2,progress:{value:0},clock:{value:0}};return ce.transparent=!0,ce.onBeforeCompile=ue=>{ue.uniforms.auraProgress=ve.progress,ue.uniforms.auraTime=ve.clock,ue.vertexShader=`varying vec3 auraPosition;
`+ue.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
auraPosition=position;`),ue.fragmentShader=`uniform float auraProgress,auraTime;varying vec3 auraPosition;
`+ue.fragmentShader.replace("#include <dithering_fragment>",d==="dissolve"?"float n=fract(sin(dot(floor(auraPosition*35.),vec3(12.9898,78.233,37.719)))*43758.5453);if(n<auraProgress)discard;gl_FragColor.rgb+=vec3(1.,.3,.04)*(1.-smoothstep(0.,.07,n-auraProgress));":d==="hologram"?"float scan=.6+.4*sin(auraPosition.y*90.-auraTime*5.);gl_FragColor=vec4(vec3(.13,.72,1.)*scan,.38+scan*.3);":"gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(1.),auraProgress);")},ce.customProgramCacheKey=()=>"aurago-"+d,B.push(ve),M.push(()=>{ce.dispose();let ue=B.indexOf(ve);ue>=0&&B.splice(ue,1)}),ce});k.material=Array.isArray(D)?A:A[0],M.push(()=>{k.material=D})});let n=!1,i=()=>{n||(n=!0,M.forEach(k=>k()),f.delete(a))};return f.set(a,i),i},stats(){return{particles:y.length,decals:E.length,surfaces:S.size,objects:B.length}},dispose(){if(!$){$=!0,Ee(),s.removeFromParent();for(let a of f.values())a();h.forEach(a=>a.dispose()),l&&(l.geometry.dispose(),l.material.dispose(),l.dispose(),R.dispose()),j?.dispose(),t?.dispose(),w?.dispose(),b?.dispose(),S.clear(),g.background=X.background,g.fog=X.fog,c&&X.sun&&(c.color.copy(X.sun.color),c.intensity=X.sun.intensity,c.position.copy(X.sun.position)),x&&(x.intensity=X.ambient)}}}}export{ro as createPresentation,$o as createThreeAdapter};
