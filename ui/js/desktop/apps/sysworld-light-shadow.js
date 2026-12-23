// GLSL of the island's sun shadows, swapped into three's shadow chunk in place of its two-cascade PCF.
// sunShadowCascade[i] = (texel size m, depth range m, half width m, tangent of the sun's radius).
const BODY = /* glsl */`
#if defined( SHADOWMAP_TYPE_PCF )
    // Fallback for a renderer left on PCF: hardware 2x2 comparison, no penumbra estimate.
    float getSunShadow( sampler2DShadow map, SunLightShadow light, int shadowIndex ) {
      vec4 world = vec4( vSunShadowWorldPosition.xyz + vSunShadowWorldNormal * light.shadowNormalBias, 1.0 );
      for ( int i = 0; i < SUN_LIGHT_CASCADES; i ++ ) {
        vec3 c = ( sunShadowMatrix[ shadowIndex * SUN_LIGHT_CASCADES + i ] * world ).xyz;
        float x = c.x * float( SUN_LIGHT_CASCADES ) - float( i );
        if ( x > 0.01 && x < 0.99 && c.y > 0.01 && c.y < 0.99 ) return texture( map, vec3( c.xy, c.z - 0.0004 ) );
      }
      return 1.0;
    }
#else
    struct SwCascade { vec3 uvz; vec2 slope; vec4 data; float edge; };

    bool swCascade( int i, vec3 position, vec3 normal, vec3 toLight, out SwCascade c ) {
      mat4 m = sunShadowMatrix[ i ];
      c.data = sunShadowCascade[ i ];
      // normal offset in texels of this cascade: more where the light grazes
      float cosine = clamp( dot( normal, toLight ), 0.0, 1.0 );
      c.slope = vec2( 0.0 );
      vec3 p = position + normal * c.data.x * ( 0.35 + 1.1 * sqrt( 1.0 - cosine * cosine ) );
      c.uvz = ( m * vec4( p, 1.0 ) ).xyz;
      vec2 local = vec2( c.uvz.x * float( SUN_LIGHT_CASCADES ) - float( i ), c.uvz.y );
      c.edge = min( min( local.x, 1.0 - local.x ), min( local.y, 1.0 - local.y ) );
      if ( c.edge < 0.012 || c.uvz.z > 1.0 ) return false;
      // depth of the receiver's plane per atlas uv, so wide kernels neither acne nor detach
      vec3 r0 = vec3( m[0][0], m[1][0], m[2][0] ), r1 = vec3( m[0][1], m[1][1], m[2][1] ), r2 = vec3( m[0][2], m[1][2], m[2][2] );
      float along = dot( normal, r2 ) / dot( r2, r2 );
      along = ( along < 0.0 ? -1.0 : 1.0 ) * max( abs( along ), 0.12 / length( r2 ) );
      c.slope = -vec2( dot( normal, r0 ) / dot( r0, r0 ), dot( normal, r1 ) / dot( r1, r1 ) ) / along;
      c.uvz.z -= ( 0.004 + 0.12 * c.data.x ) / c.data.y;
      return true;
    }

    // One bilinear comparison: four texels, each against the receiver plane at its own centre.
    float swTap( sampler2D map, vec2 size, SwCascade c, vec2 offset ) {
      vec2 uv = c.uvz.xy + offset;
      vec2 st = uv * size - 0.5, f = fract( st );
      ivec2 t = ivec2( floor( st ) );
      vec2 d = ( vec2( t ) + 0.5 ) / size - c.uvz.xy;
      vec4 z = c.uvz.z + vec4( dot( c.slope, d ), dot( c.slope, d + vec2( 1.0 / size.x, 0.0 ) ),
        dot( c.slope, d + vec2( 0.0, 1.0 / size.y ) ), dot( c.slope, d + 1.0 / size ) );
      vec4 blocker = vec4( texelFetch( map, t, 0 ).r, texelFetch( map, t + ivec2( 1, 0 ), 0 ).r,
        texelFetch( map, t + ivec2( 0, 1 ), 0 ).r, texelFetch( map, t + ivec2( 1, 1 ), 0 ).r );
      vec4 lit = step( z, blocker );
      vec2 row = mix( lit.xz, lit.yw, f.x );
      return mix( row.x, row.y, f.y );
    }

    float swFilter( sampler2D map, vec2 size, SwCascade c, float radius ) {
      // a disc in atlas uv: the atlas is wider than tall
      vec2 texel = 1.0 / size;
      float r = min( radius / c.data.x, 10.0 );
      int taps = r < 1.6 ? 4 : SW_TAPS;
      float sum = 0.0, weight = 0.0;
      for ( int i = 0; i < taps; i ++ ) {
        float q = ( float( i ) + 0.5 ) / float( taps ), angle = float( i ) * 2.399963 + 0.6;
        float w = 1.0 - 0.45 * q;
        sum += w * swTap( map, size, c, vec2( cos( angle ), sin( angle ) ) * sqrt( q ) * r * texel );
        weight += w;
      }
      return sum / weight;
    }

    // Penumbra radius (m) from the average depth of what stands between the point and the sun.
    float swPenumbra( sampler2D map, vec2 size, SwCascade c, float reach ) {
      float sum = 0.0, count = 0.0;
      vec2 texel = reach / c.data.x / size;
      for ( int i = 0; i < SW_SEARCH; i ++ ) {
        float q = ( float( i ) + 0.5 ) / float( SW_SEARCH ), angle = float( i ) * 2.399963;
        vec2 offset = vec2( cos( angle ), sin( angle ) ) * sqrt( q ) * texel;
        ivec2 t = ivec2( ( c.uvz.xy + offset ) * size );
        float depth = texelFetch( map, t, 0 ).r;
        float plane = c.uvz.z + dot( c.slope, ( vec2( t ) + 0.5 ) / size - c.uvz.xy ) - c.data.x / c.data.y;
        if ( depth < plane ) { sum += plane - depth; count += 1.0; }
      }
      return count > 0.0 ? sum / count * c.data.y * c.data.w : 0.0;
    }

    float swShadowAt( sampler2D map, vec2 size, int i, int last, SwCascade c, vec3 position, vec3 normal, vec3 toLight ) {
      float radius = c.data.x * 1.25;
#if SW_SEARCH > 0
      float reach = clamp( c.data.x * 14.0, 0.22, 0.9 );
      float penumbra = swPenumbra( map, size, c, reach );
      radius = clamp( penumbra, c.data.x * 1.25, 1.4 );
#endif
      // wide penumbrae are read from coarser cascades, which act as prefiltered levels
      float texels = radius / c.data.x, blend = 0.0, own = 0.0, wide = 0.0;
      SwCascade next;
      if ( texels > 5.0 && i + 1 < last && swCascade( i + 1, position, normal, toLight, next ) ) {
        blend = smoothstep( 5.0, 8.0, texels );
        wide = swFilter( map, size, next, max( radius, next.data.x * 1.25 ) );
      }
      if ( blend < 1.0 ) own = swFilter( map, size, c, radius );
      return mix( own, wide, blend );
    }

    // The loops end at a number the compiler cannot know: unrolled, every material would carry the filter two dozen
    // times and take seconds longer to build.
    float getSunShadow( sampler2D map, SunLightShadow light, int shadowIndex ) {
      vec2 size = light.shadowMapSize;
      int base = shadowIndex * SUN_LIGHT_CASCADES, last = base + int( size.x / size.y + 0.5 );
      vec3 position = vSunShadowWorldPosition.xyz;
      mat4 first = sunShadowMatrix[ base ];
      vec3 toLight = -normalize( vec3( first[0][2], first[1][2], first[2][2] ) );
      vec3 normal = normalize( vSunShadowWorldNormal );
      if ( dot( normal, toLight ) < 0.0 ) normal = -normal;
      // lit so far, and the share of the light no cascade has judged yet: across a border band two of them do
      float lit = 0.0, open = 1.0;
      for ( int i = base; i < last && open > 0.0; i ++ ) {
        SwCascade c;
        bool inside = swCascade( i, position, normal, toLight, c );
        if ( ! inside && open < 1.0 ) break;
        if ( inside ) {
          float share = open < 1.0 ? 1.0 : smoothstep( 0.012, 0.09, c.edge );
          lit += open * share * swShadowAt( map, size, i, last, c, position, normal, toLight );
          open *= 1.0 - share;
        }
      }
      return mix( 1.0, lit + open, light.shadowIntensity );
    }
#endif
`;

export function sunShadowChunk(chunk, { count, taps, search }) {
  const start = chunk.indexOf('float getSunShadow(');
  const end = chunk.indexOf('#if NUM_POINT_LIGHT_SHADOWS > 0', start);
  const close = chunk.lastIndexOf('#endif', end);
  if (start < 0 || end < 0 || !chunk.includes('#define SUN_LIGHT_CASCADES 2')) throw new Error('sysworld-light: unknown three.js shadow chunk');
  const body = `#define SW_TAPS ${taps}\n#define SW_SEARCH ${search}\n${BODY}\n\t`;
  return (chunk.slice(0, start) + body + chunk.slice(close)).replace('#define SUN_LIGHT_CASCADES 2', `#define SUN_LIGHT_CASCADES ${count}`);
}
