// Used by the build only while fauna.js does not exist: an aquarium without animals.
export async function createFauna({ THREE }) {
    const group = new THREE.Group();
    return {
        group,
        update() {},
        resize() {},
        setTier() {},
        stats() { return { creatures: 0, species: 0, whaleVisible: false }; },
        dispose() {}
    };
}
