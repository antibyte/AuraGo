    // 3D model pets: the fixed allowlist of pet IDs and their asset folders under /3d/pets/<folder>/.
    // The pet runtime, the 3D renderer and the picker posters resolve folders only through
    // petModelAssetFolder (exposed as PetRuntime.modelAssetFolder); an unknown or imported ID never
    // resolves to a model URL. Keep the entries aligned with assets/desktop-pets/catalog.json and
    // service_pets.go.
    const petModelFolders = {
        'aurago-punk-3d': 'punk', 'aurago-zombie-3d': 'zombert',
        'aurago-psycho-3d': 'green', 'aurago-friend-3d': 'hoodie',
        'aurago-thinker-3d': 'professor', 'aurago-neutral-3d': 'silver',
        'aurago-trex-3d': 'rexi', 'aurago-tentacle-3d': 'purple-tentacle',
        'openpets-default-3d': 'openpets-default',
        'clippit-3d': 'clippit',
        'tux-3d': 'tux',
        'dobby-3d': 'dobby',
        'aurago-servant-3d': 'butler',
        'aurago-professional-3d': 'manager',
        'aurago-mistress-3d': 'commander',
        'aurago-evil-3d': 'vampire',
        'aurago-secretary-3d': 'assistant',
        'aurago-terminator-3d': 'terminator',
        'aurago-slime-3d': 'glibbi',
        'aurago-alien-3d': 'zorbit',
        'aurago-indiana-jones-3d': 'indiana-jones',
        'aurago-manga-girl-3d': 'hana',
        'aurago-chick-3d': 'pippin',
        'aurago-peacock-3d': 'pavlo',
        'aurago-puppy-3d': 'buddy',
        'aurago-cat-3d': 'minka',
        'aurago-crocodile-3d': 'kroko',
        'aurago-chess-king-white-3d': 'chess-king-white',
        'aurago-chess-king-black-3d': 'chess-king-black',
        'aurago-chess-queen-white-3d': 'chess-queen-white',
        'aurago-chess-queen-black-3d': 'chess-queen-black'
    };

    function petModelAssetFolder(id) {
        return Object.hasOwn(petModelFolders, id) ? petModelFolders[id] : '';
    }

    // White/black pairs: each colour is its own pet ID; the picker and the pet context menu
    // only switch the active pet between the two IDs of a pair.
    const petModelVariants = Object.freeze({
        'chess-king': Object.freeze({ white: 'aurago-chess-king-white-3d', black: 'aurago-chess-king-black-3d' }),
        'chess-queen': Object.freeze({ white: 'aurago-chess-queen-white-3d', black: 'aurago-chess-queen-black-3d' })
    });

    function petModelVariant(id) {
        for (const group of Object.keys(petModelVariants)) {
            const pair = petModelVariants[group];
            if (id === pair.white || id === pair.black) {
                const variant = id === pair.white ? 'white' : 'black';
                return { group, variant, white: pair.white, black: pair.black, other: variant === 'white' ? pair.black : pair.white };
            }
        }
        return null;
    }
