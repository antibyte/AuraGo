// The rendered camera. The plan camera keeps driving the simulation, sound and traffic; this one carries its
// mapped pose on the street (position mapped, heading turned by the local angle) and is the master in the orbit
// and flight views, where the plan camera is derived by the inverse.
import * as THREE from 'three';
import { landAngle, mapPoint, unmapPoint } from './sysworld-land.js';

const UP = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion(), point = new THREE.Vector3();

export function createViewRig(camera) {
  const view = new THREE.PerspectiveCamera(camera.fov, camera.aspect, .15, 9000);
  const from = new THREE.Vector3(), fromTurn = new THREE.Quaternion(), goal = new THREE.Vector3(), goalTurn = new THREE.Quaternion();
  const last = { x: 0, z: 0 };
  let blend = null;
  function lens(near) {
    if (view.near === near && view.fov === camera.fov && view.aspect === camera.aspect) return;
    view.near = near; view.fov = camera.fov; view.aspect = camera.aspect; view.updateProjectionMatrix();
  }
  return {
    camera: view,
    lens,
    // Street, ride, hover, lobby and deck views: plan camera -> view camera, through a pending transition.
    fromPlan(dt) {
      lens(.15);
      mapPoint(camera.position, goal);
      goalTurn.setFromAxisAngle(UP, -landAngle(camera.position.x, camera.position.z)).multiply(camera.quaternion);
      if (blend) {
        blend.time += dt;
        const p = Math.min(1, blend.time / blend.duration), e = p * p * (3 - 2 * p);
        view.position.lerpVectors(from, goal, e); view.position.y += Math.sin(Math.PI * e) * blend.lift;
        view.quaternion.slerpQuaternions(fromTurn, goalTurn, e);
        if (p === 1) blend = null;
      } else { view.position.copy(goal); view.quaternion.copy(goalTurn); }
    },
    // Orbit and flight views: view camera -> plan camera.
    toPlan() {
      lens(.15);
      unmapPoint(view.position, point, last);
      last.x = point.x; last.z = point.z;
      camera.position.copy(point);
      camera.quaternion.copy(turn.setFromAxisAngle(UP, landAngle(point.x, point.z))).multiply(view.quaternion);
    },
    // The next fromPlan() calls glide from where the view is now to the plan camera's mapped pose.
    glide() {
      from.copy(view.position); fromTurn.copy(view.quaternion);
      const far = from.distanceTo(mapPoint(camera.position, goal));
      blend = far < .5 ? null : { time: 0, duration: Math.min(3, Math.max(1.2, far / 90)), lift: Math.min(22, far * .1) };
    },
    cut() { blend = null; },
    gliding: () => !!blend,
  };
}
