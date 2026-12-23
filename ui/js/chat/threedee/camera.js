// ThreeDee stage camera: a flat view over the water with the horizon at 35 % from the top, the soft anchors
// of the two robots, the visible water (fence) and a damped dolly that keeps high flights in the picture.
// World: +Y up, camera on +Z looking towards -Z. Nothing is allocated in update().

import * as THREE from 'three';

export const STAGE = Object.freeze({
    fov: 44,
    horizon: 0.35,          // share of the picture height above the horizon
    waterY: -2.55,
    height: 2.05,           // camera above the calm water
    z: 2.5,                 // camera depth without dolly
    nearDepth: 4.1,         // closest distance at which the water is still inside the picture
    farDepth: 10.5,         // farthest distance a robot may drift to
    whiteDepth: 6.8,
    redDepth: 5.1,
    whiteNdc: 0.69,         // horizontal anchor, share of the half width
    redNdc: 0.75,         // the red one is wider: farther out, so that it stays off the text
    whiteMaxX: 3.5,         // wide screens: the anchors stay within firing range of each other
    redMaxX: 3.1,
    maxRaise: 1.7,
    maxBack: 5.0
});

const TAN_V = Math.tan(THREE.MathUtils.degToRad(STAGE.fov) / 2);
// downward pitch that puts the true horizon at STAGE.horizon
const PITCH = Math.atan((1 - 2 * STAGE.horizon) * TAN_V);
const TAN_PITCH = Math.tan(PITCH);
// elevation of the upper picture edge above the horizontal, as a slope per unit of distance
const TOP_SLOPE = Math.tan(THREE.MathUtils.degToRad(STAGE.fov) / 2 - PITCH);

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

export function createCameraRig(camera) {
    const projected = new THREE.Vector3();
    const screen = { x: 0, y: 0, visible: false };
    const chat = new THREE.Vector3();
    const layout = {
        white: { x: -3.3, z: STAGE.z - STAGE.whiteDepth },
        red: { x: 2.3, z: STAGE.z - STAGE.redDepth }
    };
    const view = { aspect: 16 / 9, tanH: TAN_V * 16 / 9, tanV: TAN_V, pitch: PITCH };
    let raise = 0;
    let back = 0;
    let clock = 0;
    let disposed = false;

    camera.fov = STAGE.fov;

    function setAspect(aspect) {
        view.aspect = aspect > 0 ? aspect : 16 / 9;
        view.tanH = TAN_V * view.aspect;
        camera.aspect = view.aspect;
        camera.updateProjectionMatrix();
        // narrow and upright windows: both robots step back so that they fit side by side
        const k = clamp((1.5 - view.aspect) / 0.75, 0, 1);
        const whiteDepth = STAGE.whiteDepth + 3.2 * k;
        const redDepth = STAGE.redDepth + 3.4 * k;
        const whiteNdc = STAGE.whiteNdc + 0.07 * k;
        const redNdc = STAGE.redNdc + 0.01 * k;
        layout.white.x = -Math.min(whiteNdc * view.tanH * whiteDepth, STAGE.whiteMaxX);
        layout.white.z = STAGE.z - whiteDepth;
        layout.red.x = Math.min(redNdc * view.tanH * redDepth, STAGE.redMaxX);
        layout.red.z = STAGE.z - redDepth;
    }

    function place(dt, shake) {
        clock += dt;
        const jx = shake ? (Math.random() - 0.5) * shake : 0;
        const jy = shake ? (Math.random() - 0.5) * shake * 0.6 : 0;
        const x = Math.sin(clock * 0.2) * 0.12 + jx;
        const y = STAGE.waterY + STAGE.height + raise + Math.sin(clock * 0.17) * 0.05 + jy;
        const z = STAGE.z + back;
        camera.position.set(x, y, z);
        camera.rotation.set(-PITCH, 0, 0);
        camera.updateMatrixWorld();
    }

    // targets: [{ x, y, z, radius, height, active }], y = foot of the robot
    function update(dt, targets, shake) {
        if (disposed) return;
        let wantRaise = 0;
        let wantBack = 0;
        const baseY = STAGE.waterY + STAGE.height;
        if (targets) {
            for (let i = 0; i < targets.length; i++) {
                const target = targets[i];
                if (!target || !target.active) continue;
                const depth = Math.max(1, STAGE.z - target.z);
                // high flight: up to half of the robot may leave the upper edge
                const deficit = target.y + target.height * 0.9 - baseY - depth * TOP_SLOPE;
                if (deficit > 0) {
                    wantRaise = Math.max(wantRaise, deficit * 0.45);
                    wantBack = Math.max(wantBack, deficit * 0.55 / TOP_SLOPE);
                }
                const side = (Math.abs(target.x) + target.radius * 0.6) / (view.tanH * 0.98) - depth;
                wantBack = Math.max(wantBack, side);
            }
        }
        wantRaise = Math.min(STAGE.maxRaise, wantRaise);
        wantBack = Math.min(STAGE.maxBack, wantBack);
        if (dt > 0) {
            raise += (wantRaise - raise) * (1 - Math.exp(-dt * (wantRaise > raise ? 3.6 : 1.1)));
            back += (wantBack - back) * (1 - Math.exp(-dt * (wantBack > back ? 3.6 : 1.1)));
        }
        place(dt, shake || 0);
    }

    // NDC of a world point: x and y in -1..1 inside the picture. The returned object is reused.
    function toScreen(point) {
        projected.copy(point).project(camera);
        screen.x = projected.x;
        screen.y = projected.y;
        screen.visible = projected.z < 1 && Math.abs(projected.x) <= 1.1 && Math.abs(projected.y) <= 1.1;
        return screen;
    }

    // height a robot's head may reach at this depth before the page header hides it
    function ceiling(worldZ) {
        return camera.position.y + Math.max(1, camera.position.z - worldZ) * TOP_SLOPE * 0.82;
    }

    // where the chat input is: low in the middle, in front of the robots
    function chatPoint() {
        return chat.set(camera.position.x, camera.position.y - 1.1, camera.position.z - 1.6);
    }

    // largest |x| that is still inside the picture at world depth z
    function halfWidth(z, margin) {
        return view.tanH * Math.max(1, STAGE.z - z) * (margin === undefined ? 0.88 : margin);
    }

    setAspect(camera.aspect);
    place(0, 0);

    return {
        update, toScreen, ceiling, chatPoint, setAspect, halfWidth, layout, view,
        nearZ: STAGE.z - STAGE.nearDepth,
        farZ: STAGE.z - STAGE.farDepth,
        get raise() { return raise; },
        get back() { return back; },
        dispose() { disposed = true; }
    };
}
