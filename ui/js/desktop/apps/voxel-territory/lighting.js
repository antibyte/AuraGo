import * as T from 'three';
import { bounceGrid } from './radiance.js';
const W = 384,
    H = 256,
    Z = 66,
    N = W * H,
    P = 3;
// 33 cm cells encode diffuse sky visibility and the filtered sunlight
// reaching a volume. Light probes exclude mobile actors and loose cover.
export function lightField() {
    const cells = new Uint8Array(N * Z);
    const bounce = bounceGrid();
    function emission(x, y, z, w, h, d, color, shade) {
        bounce.paint(x, y, z, w, h, d, color, shade, true);
    }
    function matter(x, y, z, w, h, d, color = 0xbeb9a3, shade) {
        if (y + h * 0.5 < 0.19 || h < 0.085 || x > 64 || x < -64 || z > 43 || z < -43) return;
        bounce.paint(x, y, z, w, h, d, color, shade);
        const x0 = Math.max(0, Math.floor((x - w * 0.5) * P + W / 2 + 0.24)),
            x1 = Math.min(W, Math.ceil((x + w * 0.5) * P + W / 2 - 0.24));
        const z0 = Math.max(0, Math.floor((z - d * 0.5) * P + H / 2 + 0.24)),
            z1 = Math.min(H, Math.ceil((z + d * 0.5) * P + H / 2 - 0.24));
        const y0 = Math.max(0, Math.floor((y - h * 0.5) * P + 0.19)),
            y1 = Math.min(Z, Math.ceil((y + h * 0.5) * P - 0.19));
        if (x1 <= x0 || z1 <= z0) return;
        for (let a = y0; a < y1; a++)
            for (let b = z0; b < z1; b++) cells.fill(1, a * N + b * W + x0, a * N + b * W + x1);
    }

    function bake(index, material, post) {
        const night = index === 0 || index === 4;
        const dir = new T.Vector3(
            ...[
                [35, 39, -24],
                [36, 31, 20],
                [34, 19, 18],
                [36, 32, -30],
                [35, 29, 25],
                [31, 26, -32],
                [31, 26, -32],
            ][index],
        ).normalize();
        const v = new Uint8Array(N * Z * 2);
        v.fill(255);
        for (let y = Z - 2; y >= 0; y--) {
            const next = (y + 1) * N;
            const shiftX = Math.round((dir.x * (y + 1)) / dir.y) - Math.round((dir.x * y) / dir.y);
            const shiftZ = Math.round((dir.z * (y + 1)) / dir.y) - Math.round((dir.z * y) / dir.y);
            for (let z = 3; z < H - 3; z++) {
                for (let x = 3, i = next + z * W + 3; x < W - 3; x++, i++) {
                    const below = 2 * (i - N);
                    if (cells[i - N]) {
                        v[below] = v[below + 1] = 0;
                        continue;
                    }
                    const u = i * 2 + 1;
                    v[below + 1] = Math.min(
                        255,
                        1.8 + (0.3 * v[u] + 0.175 * (v[u - 2] + v[u + 2] + v[u - 2 * W] + v[u + 2 * W])),
                    );
                    v[below] = v[2 * (i + shiftX + shiftZ * W)];
                }
            }
        }

        const tex = new T.Data3DTexture(v, W, H, Z);
        tex.format = T.RGFormat;
        tex.type = T.UnsignedByteType;
        tex.minFilter = tex.magFilter = T.LinearFilter;
        tex.unpackAlignment = 1;
        tex.needsUpdate = true;
        post.field.value?.dispose();
        post.field.value = tex;
        post.bounce.value?.dispose();
        post.bounce.value = bounce.bake(v, night);
        post.dir.value.copy(dir);
        post.night.value = +night;
        post.haze.value.setHex([0x7196c2, 0xffd697, 0xffb378, 0xb6c1ba, 0xf19574, 0xfff0d7, 0xffe6c6][index]);
        post.humidity.value = [0.36, 0.62, 0.94, 0.71, 0.58, 0.67, 0.56][index];
        applyMasonryLight(material, post);
        return dir;
    }
    return { matter, emission, bake };
}

// Test the segment to a local light against the same walls that the
// reflection cones use. Bias both ends to clear the wall and lamp housing.
const pointVisibility = `
    #define VT_LAMP_VISIBILITY
    uniform highp sampler3D lightBounce;
    float vtVisibility(vec3 point,vec3 normalWorld,vec3 offset){
        float span=length(offset);
        if(span<1.18||span>16.)return 1.;
        vec3 start=point+normalWorld*.32;
        vec3 path=offset-normalWorld*.32;
        float obstruction=0.;
        for(int j=0;j<8;j++){
            float f=mix(.47/span,1.-.81/span,float(j)/7.);
            vec3 uv=(start+path*f).xzy/vec3(128.,85.3333,22.)+vec3(.5,.5,0.);
            obstruction=max(obstruction,textureLod(lightBounce,uv,0.).a);
        }
        return 1.-.79*smoothstep(.22,.91,obstruction)*smoothstep(1.18,2.4,span);
    }
`;
const localLights = T.ShaderChunk.lights_fragment_begin.replace(
    'getPointLightInfo( pointLight, geometryPosition, directLight );',
    `getPointLightInfo( pointLight, geometryPosition, directLight );
    if(directLight.visible && dot(geometryNormal,directLight.direction)>0.){
        directLight.color*=vtVisibility(vtPoint,geometryNormal*mat3(viewMatrix),
            (pointLight.position-geometryPosition)*mat3(viewMatrix));
    }`,
);

// Keep the GPU uniforms independent of the temporary CPU occupancy map.
function applyMasonryLight(material, post) {
    const previous = material.onBeforeCompile;
    material.onBeforeCompile = function (shader, renderer) {
        previous(shader, renderer);
        shader.uniforms.lightGrid = post.field;
        shader.uniforms.lightBounce = post.bounce;
        shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', localLights);
        shader.uniforms.incoming = post.dir;
        shader.uniforms.afterDark = post.night;
        shader.fragmentShader =
            pointVisibility +
            `uniform highp sampler3D lightGrid;uniform vec3 incoming;uniform float afterDark;
    ` +
            shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `
      vec3 wn=transformDirectionByInverseViewMatrix(normal,viewMatrix);
      vec3 obs=normalize(cameraPosition-vtPoint);
      vec3 h=normalize(incoming+obs);
      vec3 face=vtPoint+wn*.31;
      vec2 local=texture(lightGrid,face.xzy/vec3(128.,85.3333,22.)+vec3(.5,.5,0.)).xy;
      vec2 outer=texture(lightGrid,(face+wn*.61).xzy/vec3(128.,85.3333,22.)+vec3(.5,.5,0.)).xy;
      float openness=smoothstep(.03,1.,local.g*.68+outer.g*.32);
      float direct=local.r*.46+outer.r*.54;
      float diffuseSky=clamp(.27+.77*openness,.27,1.);
      outgoingLight-=reflectedLight.indirectDiffuse*(1.-diffuseSky);
      vec3 tiles=floor(vtPoint*11.25);
      float clouding=vtNoise(floor(tiles/5.))*.47+vtNoise(floor(tiles/12.))*.53;
      float fleck=vtNoise(tiles);
      float rough=step(.51,clouding);
      float floorMask=1.-smoothstep(.028,.115,vtPoint.y);
      float beam=max(dot(wn,incoming),0.);
      float grazing=pow(max(0.,1.-dot(wn,obs)),4.);
      float sparkle=pow(max(0.,dot(wn,h)),mix(18.,70.,fleck));
      float exposure=mix(.25,1.,openness);
      outgoingLight*=mix(vec3(.89,.94,1.03),vec3(1.035,1.,.945),direct*beam);
      outgoingLight+=direct*beam*vec3(1.,.79,.5)*sparkle*(.018+fleck*.087)*(1.-.6*afterDark);
      outgoingLight+=grazing*exposure*vec3(.046,.063,.078)*(.33+clouding)*(1.-.76*afterDark);
      float scuff=smoothstep(.31,.82,clouding+.15*(fleck-.5));
      outgoingLight*=1.+(.085+.295*floorMask)*(scuff-.52)+.088*(fleck-.5);
      outgoingLight*=1.-.19*(1.-smoothstep(.027,.39,vtPoint.y))*(1.-abs(wn.y));
      outgoingLight*=mix(vec3(1.),vec3(.64,.69,.74)*(.92+.15*rough),floorMask);
      outgoingLight+=floorMask*vec3(.028,.038,.045)*openness*grazing*rough;
      #include <opaque_fragment>
    `,
            );
    };
}
