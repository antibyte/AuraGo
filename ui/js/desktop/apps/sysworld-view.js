// The rendered camera. The plan camera keeps driving the simulation, sound and traffic; this one carries its
// mapped pose on the street (position mapped, heading turned by the local angle) and is the master in the orbit
// and flight views and while something carries it in world metres (a ride on the sea, a screen), where the plan camera
// is derived by the inverse.
import * as THREE from 'three';
import { landAngle, mapPoint, unmapPoint } from './sysworld-land.js';

const UP = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion(), point = new THREE.Vector3(), mapped = new THREE.Vector3();

export function createViewRig(camera) {
  const view = new THREE.PerspectiveCamera(camera.fov, camera.aspect, .15, 9000);
  const from = new THREE.Vector3(), fromTurn = new THREE.Quaternion(), goal = new THREE.Vector3(), goalTurn = new THREE.Quaternion();
  const last = { x: 0, z: 0 };
  let blend = null;
  function lens(near, fov = camera.fov) {
    if (view.near === near && view.fov === fov && view.aspect === camera.aspect) return;
    view.near = near; view.fov = fov; view.aspect = camera.aspect; view.updateProjectionMatrix();
  }
  // The pending transition, or the goal itself.
  function approach(dt) {
    if (!blend) { view.position.copy(goal); view.quaternion.copy(goalTurn); return; }
    blend.time += dt;
    const p = Math.min(1, blend.time / blend.duration), e = p * p * (3 - 2 * p);
    view.position.lerpVectors(from, goal, e); view.position.y += Math.sin(Math.PI * e) * blend.lift;
    view.quaternion.slerpQuaternions(fromTurn, goalTurn, e);
    if (p === 1) blend = null;
  }
  // World pose -> plan position and quaternion, written into the two targets.
  function toPlanPose(position, quaternion, outPosition, outQuaternion) {
    unmapPoint(position, point, last);
    last.x = point.x; last.z = point.z;
    outPosition.copy(point);
    outQuaternion.copy(turn.setFromAxisAngle(UP, landAngle(point.x, point.z))).multiply(quaternion);
  }
  return {
    camera: view,
    lens,
    // Street, ride, hover, lobby and deck views: plan camera -> view camera, through a pending transition.
    fromPlan(dt) {
      lens(.15);
      mapPoint(camera.position, goal);
      goalTurn.setFromAxisAngle(UP, -landAngle(camera.position.x, camera.position.z)).multiply(camera.quaternion);
      approach(dt);
    },
    // A world pose {position, quaternion: Quaternion or [x,y,z,w]} -> view camera (through a pending transition), and
    // from there the plan camera. {fov} brings its own angle (the boat's), {cut: true} drops the transition.
    carry(dt, pose) {
      lens(.15, pose.fov > 0 ? pose.fov : camera.fov);
      goal.copy(pose.position);
      if (Array.isArray(pose.quaternion)) goalTurn.fromArray(pose.quaternion); else goalTurn.copy(pose.quaternion);
      if (pose.cut) blend = null;
      approach(dt);
      toPlanPose(view.position, view.quaternion, camera.position, camera.quaternion);
    },
    // Orbit and flight views: view camera -> plan camera.
    toPlan() {
      lens(.15);
      toPlanPose(view.position, view.quaternion, camera.position, camera.quaternion);
    },
    // The plan pose of a world pose: {position: Vector3, quaternion: Quaternion}.
    planPose(worldPosition, worldQuaternion) {
      const out = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
      toPlanPose(mapped.copy(worldPosition), worldQuaternion, out.position, out.quaternion);
      return out;
    },
    // The next fromPlan() or carry() calls glide from where the view is now to their goal; `towards` {position} names a
    // world goal, else it is the plan camera's mapped pose.
    glide(towards = null) {
      from.copy(view.position); fromTurn.copy(view.quaternion);
      const far = from.distanceTo(towards ? towards.position : mapPoint(camera.position, mapped));
      blend = far < .5 ? null : { time: 0, duration: Math.min(3, Math.max(1.2, far / 90)), lift: Math.min(22, far * .1) };
    },
    cut() { blend = null; },
    gliding: () => !!blend,
  };
}
