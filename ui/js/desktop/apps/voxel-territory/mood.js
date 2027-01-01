import { Color } from 'three';

// Colour script of each site: sky, air, clouds and print. Presentation only.
// Keep these values out of maps.js, whose text is part of the multiplayer
// version. Nothing here may reach visibility, aim or navigation.
//
// zenith, far     sky overhead and along the horizon opposite the sun
// clouds          -0.2 overcast to 0.2 clear
// veil            high, thin cloud drawn out by the wind
// halo            glow of the air around the sun or the moon
// mist            how far the haze climbs up the sky, as the sine of the elevation
// beams           light caught by dust and mist
// shade, light    tint of the dark and the bright parts of the picture
// contrast, saturation
// ambient         light from the open sky on the WebGPU path
const night = [0.153, 0.212, 0.297], day = [0.334, 0.361, 0.397];
export const moods = [
    { zenith: 0x0b1729, far: 0x3a5166, clouds: 0.05, veil: 0.22, mist: 0.1, halo: 0.6, beams: 0.9,
        shade: [0.93, 1.0, 1.07], light: [1.06, 1.01, 0.93], contrast: 0.13, saturation: 1.05, ambient: night },
    { zenith: 0x1f659b, far: 0xc6d3d0, clouds: 0.13, veil: 0.28, mist: 0.04, halo: 1, beams: 1.5,
        shade: [0.95, 0.99, 1.07], light: [1.03, 1.0, 0.95], contrast: 0.16, saturation: 1.1, ambient: day },
    { zenith: 0x3b3a66, far: 0xc98f80, clouds: 0.03, veil: 0.42, mist: 0.12, halo: 1.1, beams: 1.4,
        shade: [0.97, 0.96, 1.08], light: [1.05, 1.0, 0.94], contrast: 0.14, saturation: 1.04, ambient: day },
    { zenith: 0x465862, far: 0x768b8d, clouds: -0.17, veil: 0, mist: 0.62, halo: 0.34, beams: 1,
        shade: [0.94, 1.0, 1.05], light: [1.03, 1.02, 0.97], contrast: 0.14, saturation: 1.03, ambient: day },
    { zenith: 0x1b1729, far: 0x4b4753, clouds: -0.01, veil: 0.2, mist: 0.42, halo: 0.55, beams: 1,
        shade: [0.98, 0.96, 1.06], light: [1.07, 1.0, 0.91], contrast: 0.13, saturation: 1.03,
        ambient: [0.216, 0.219, 0.274] },
    { zenith: 0x3c608d, far: 0xacbdd3, clouds: 0.06, veil: 0.32, mist: 0.16, halo: 0.9, beams: 1,
        shade: [0.92, 0.98, 1.09], light: [1.03, 1.01, 0.97], contrast: 0.14, saturation: 1.08, ambient: day },
    { zenith: 0x1f3864, far: 0x87a0c0, clouds: 0.04, veil: 0.32, mist: 0.1, halo: 0.9, beams: 1,
        shade: [0.92, 0.98, 1.09], light: [1.03, 1.01, 0.97], contrast: 0.14, saturation: 1.08, ambient: day },
];

// The same print for the grading pass of the WebGL path.
export const printShade = m => [...m.shade, m.contrast], printLight = m => [...m.light, m.saturation];

// The order of the Frame.mood uniform in gpu-common.js, in linear light.
export const moodFloats = 5 * 4;
export function moodUniform(index) {
    const m = moods[index], zenith = new Color(m.zenith), far = new Color(m.far);
    return new Float32Array([
        ...printShade(m), ...printLight(m),
        zenith.r, zenith.g, zenith.b, m.clouds,
        far.r, far.g, far.b, m.beams,
        m.veil, m.halo, m.mist, 0,
    ]);
}
