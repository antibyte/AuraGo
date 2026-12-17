// The camera and the simulation sample the same breath. Keep the input
// angles untouched, otherwise mouse motion would integrate the sway.
export function breath(a, time) {
    const scale = a.height < 1 ? 0.065 : a.height < 1.6 ? 0.48 : 1;
    return {
        yaw: scale * (0.0045 * Math.sin(time * 1.68) + 0.0012 * Math.sin(time * 3.53)),
        pitch: scale * (0.0028 * Math.cos(time * 2.15) - 0.0007 * Math.cos(time * 3.89)),
    };
}

// Only commit the heat after a round actually leaves the barrel.
export function bloom(a, gun, time) {
    if (gun.key !== 'heavy' && gun.key !== 'heavyMG') return 0;
    if (gun.key !== a.mgKey || time - a.lastShot > gun.delay + 0.085) return 0;
    return Math.min(7, a.mgHeat + 1);
}
