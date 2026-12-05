/* AuraGo chess - 3D board.
 *
 * Renders the live position with the original AuraGo chess piece kit from
 * /3d/chess/v1 on top of the vendored Three.js runtime. The module is a
 * companion of chess.js: it never owns game state. It mirrors the snapshot it
 * is given and reports player intent (select, move) back to the app.
 */
(function () {
  'use strict';

  const PIECE_FILES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  const FILES = 'abcdefgh';
  const SQUARE = 0.055;
  const BOARD_SIZE = SQUARE * 8;
  const FRAME_WIDTH = 0.022;
  const BASE_THICKNESS = 0.015;
  const SQUARE_LIFT = 0.0004;
  const MARKER_LIFT = 0.0011;
  const ASSET_BASE = '/3d/chess/v1/';
  const MOVE_MS = 300;
  const FLIP_MS = 420;
  const PIECE_LIFT = 0.0016;
  const SELECT_LIFT = 0.0065;
  const PIECE_TOP = 0.1;
  const FIT_MARGIN = 1.045;
  const LIFT_MS = 170;
  const TABLE_RADIUS = 0.78;
  const TABLE_THICKNESS = 0.024;

  function easeInOut(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function prefersReducedMotion() {
    try {
      return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (error) {
      return false;
    }
  }

  const {
    createGrainTexture, createGrainVariants, createStudioEnvironment, createCoordTexture, createPoolTexture,
    createFeltTexture, createShadowTexture, createBackdropTexture,
    SKINS, PIECE_MATERIALS, squareName, squareCoords, parsePosition, kingSquare
  } = window.ChessStage3D || {};

  function buildChess3D(config, guard) {
    const options = config || {};
    const container = options.container;
    const app = options.app || {};
    const api = options.api || {};
    if (!container || !window.THREE || !window.THREE.GLTFLoader || !window.ChessStage3D) return null;

    const THREE = window.THREE;
    const t = typeof options.t === 'function' ? options.t : (key) => key;
    const reduced = prefersReducedMotion();
    const ownedTextures = [];
    const ownTex = tex => { if (tex) ownedTextures.push(tex); return tex; };

    /* Board silhouette in world space: the four board corners with and
       without the tallest piece on top. */
    const fitCorners = (() => {
      const half = (BOARD_SIZE + FRAME_WIDTH) / 2;
      const corners = [];
      for (const x of [-half, half]) {
        for (const z of [-half, half]) {
          corners.push(new THREE.Vector3(x, 0, z));
          corners.push(new THREE.Vector3(x, PIECE_TOP, z));
        }
      }
      return corners;
    })();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d1017);
    scene.fog = new THREE.Fog(0x0d1017, 1.7, 3.6);

    const camera = new THREE.PerspectiveCamera(31, 1, 0.05, 12);
    camera.position.set(0, 0.62, -0.72);

    let renderer = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
    } catch (error) {
      return null;
    }
    guard.renderer = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    /* The vendored three.js dropped PCFSoftShadowMap and warns when it is asked
       for, so the board asks for the filter it actually renders. */
    renderer.shadowMap.type = THREE.PCFShadowMap;
    if ('toneMapping' in renderer && THREE.ACESFilmicToneMapping) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
    }
    if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.className = 'vd-chess-3d-canvas';
    renderer.domElement.setAttribute('aria-label', t('desktop.chess_3d_canvas'));
    renderer.domElement.setAttribute('title', t('desktop.chess_3d_hint'));
    renderer.domElement.setAttribute('role', 'img');
    container.appendChild(renderer.domElement);

    const envTarget = createStudioEnvironment(THREE, renderer);
    if (envTarget) scene.environment = envTarget.texture;

    const hemi = new THREE.HemisphereLight(0xe4eefb, 0x221c16, 0.72);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff3e0, 1.55);
    key.position.set(0.34, 0.58, 0.34);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.05;
    key.shadow.camera.far = 2;
    key.shadow.camera.left = -0.42;
    key.shadow.camera.right = 0.42;
    key.shadow.camera.top = 0.42;
    key.shadow.camera.bottom = -0.42;
    key.shadow.bias = -0.0007;
    key.shadow.normalBias = 0.0035;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xa9c7ff, 0.48);
    rim.position.set(-0.44, 0.3, -0.36);
    scene.add(rim);

    const boardGroup = new THREE.Group();
    scene.add(boardGroup);
    const pieceGroup = new THREE.Group();
    boardGroup.add(pieceGroup);
    const markerGroup = new THREE.Group();
    boardGroup.add(markerGroup);
    const coordGroup = new THREE.Group();
    boardGroup.add(coordGroup);

    const squareGrain = createGrainVariants(THREE, 20, 5);
    squareGrain.forEach(ownTex);
    const frameGrain = ownTex(createGrainTexture(THREE, 24, 9));

    const squareGeometry = new THREE.PlaneGeometry(SQUARE, SQUARE);
    squareGeometry.rotateX(-Math.PI / 2);
    const padGeometry = new THREE.CylinderGeometry(SQUARE * 0.28, SQUARE * 0.28, 0.0012, 24);

    /* The marks on the squares live in their own layer (chess-3d-markers.js). */
    const markers = window.ChessMarkers3D ? window.ChessMarkers3D.create({
      THREE: THREE, group: markerGroup, square: SQUARE, lift: MARKER_LIFT, reduced: reduced, squarePosition: squarePosition
    }) : null;

    const squares = new Map();
    const baseMaterial = new THREE.MeshStandardMaterial({ color: 0x4f3520, map: frameGrain, roughness: 0.58, metalness: 0.04 });
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_SIZE + FRAME_WIDTH * 2, BASE_THICKNESS, BOARD_SIZE + FRAME_WIDTH * 2),
      baseMaterial
    );
    base.position.y = -BASE_THICKNESS / 2;
    base.receiveShadow = true;
    boardGroup.add(base);

    const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x5a3f28, map: frameGrain, roughness: 0.42, metalness: 0.06 });
    const brassMaterial = new THREE.MeshStandardMaterial({ color: 0xc9a45c, roughness: 0.28, metalness: 0.78 });
    const frame = new THREE.Group();
    const frameHeight = BASE_THICKNESS * 0.92;
    const frameTopY = frameHeight * 0.42 + frameHeight / 2;
    const frameLong = new THREE.BoxGeometry(BOARD_SIZE + FRAME_WIDTH * 2, frameHeight, FRAME_WIDTH);
    const frameShort = new THREE.BoxGeometry(FRAME_WIDTH, frameHeight, BOARD_SIZE);
    [
      [frameLong, 0, (BOARD_SIZE + FRAME_WIDTH) / 2],
      [frameLong, 0, -(BOARD_SIZE + FRAME_WIDTH) / 2],
      [frameShort, (BOARD_SIZE + FRAME_WIDTH) / 2, 0],
      [frameShort, -(BOARD_SIZE + FRAME_WIDTH) / 2, 0]
    ].forEach(([geometry, x, z]) => {
      const part = new THREE.Mesh(geometry, frameMaterial);
      part.position.set(x, frameHeight * 0.42, z);
      part.castShadow = true;
      part.receiveShadow = true;
      frame.add(part);
    });

    // Subtle inlaid brass corner accents + inner fillet rim
    const cornerGeom = new THREE.BoxGeometry(FRAME_WIDTH * 0.46, 0.001, FRAME_WIDTH * 0.46);
    const cornerOffset = (BOARD_SIZE + FRAME_WIDTH * 1.15) / 2;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const inlay = new THREE.Mesh(cornerGeom, brassMaterial);
        inlay.position.set(sx * cornerOffset, frameTopY + 0.0004, sz * cornerOffset);
        frame.add(inlay);
      }
    }
    const filletRing = new THREE.RingGeometry(BOARD_SIZE * 0.7071, (BOARD_SIZE + 0.0032) * 0.7071, 4);
    filletRing.rotateZ(Math.PI / 4);
    filletRing.rotateX(-Math.PI / 2);
    const filletMesh = new THREE.Mesh(filletRing, brassMaterial);
    filletMesh.position.y = frameTopY + 0.0003;
    frame.add(filletMesh);
    boardGroup.add(frame);

    /* The table: felt with one emissive lamp pool, so the pool stays soft
       without another shadow pass, a wooden rim around it and a soft contact
       shadow that grounds the board. */
    const tableY = -BASE_THICKNESS - 0.0005;
    const poolTexture = ownTex(createPoolTexture(THREE));
    const feltTexture = ownTex(createFeltTexture(THREE));
    if (feltTexture) feltTexture.repeat.set(26, 26);
    const tableMaterial = new THREE.MeshStandardMaterial({
      color: 0x0f1713, roughness: 0.96, metalness: 0,
      map: feltTexture || null,
      emissive: 0xffdca8, emissiveIntensity: 0.22, emissiveMap: poolTexture || null
    });
    const tableTopGeometry = new THREE.CircleGeometry(TABLE_RADIUS, 96);
    tableTopGeometry.rotateX(-Math.PI / 2);
    const tableTop = new THREE.Mesh(tableTopGeometry, tableMaterial);
    tableTop.position.y = tableY;
    tableTop.receiveShadow = true;
    scene.add(tableTop);

    const tableRimMaterial = new THREE.MeshStandardMaterial({ color: 0x5d3d25, map: frameGrain, roughness: 0.5, metalness: 0.05 });
    const tableRimGeometry = new THREE.RingGeometry(TABLE_RADIUS - 0.03, TABLE_RADIUS, 96);
    tableRimGeometry.rotateX(-Math.PI / 2);
    const tableRim = new THREE.Mesh(tableRimGeometry, tableRimMaterial);
    tableRim.position.y = tableY + 0.0004;
    tableRim.receiveShadow = true;
    scene.add(tableRim);
    const tableSideGeometry = new THREE.CylinderGeometry(TABLE_RADIUS, TABLE_RADIUS * 0.985, TABLE_THICKNESS, 96, 1, true);
    const tableSide = new THREE.Mesh(tableSideGeometry, tableRimMaterial);
    tableSide.position.y = tableY - TABLE_THICKNESS / 2;
    scene.add(tableSide);

    /* The blurred square of the texture covers its middle 55 %. */
    const shadowSize = (BOARD_SIZE + FRAME_WIDTH * 2) / 0.55;
    const shadowTexture = ownTex(createShadowTexture(THREE));
    const shadowGeometry = new THREE.PlaneGeometry(shadowSize, shadowSize);
    shadowGeometry.rotateX(-Math.PI / 2);
    const shadowMaterial = new THREE.MeshBasicMaterial({
      map: shadowTexture || null, color: 0x000000, transparent: true,
      opacity: shadowTexture ? 0.62 : 0, depthWrite: false, toneMapped: false
    });
    const contactShadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
    contactShadow.position.y = tableY + 0.0002;
    scene.add(contactShadow);

    /* The room behind the table: a gradient dome, so the board stands in a dim
       room with a warm haze at the horizon instead of in a black void. */
    let backdropTexture = createBackdropTexture(THREE, 0x0d1017);
    const backdropMaterial = new THREE.MeshBasicMaterial({
      map: backdropTexture, color: 0xffffff, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false
    });
    const backdropGeometry = new THREE.SphereGeometry(6, 32, 24);
    const backdrop = new THREE.Mesh(backdropGeometry, backdropMaterial);
    backdrop.renderOrder = -1;
    scene.add(backdrop);

    for (let rank = 0; rank < 8; rank += 1) {
      for (let file = 0; file < 8; file += 1) {
        const name = squareName(file, rank);
        const material = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: squareGrain[(rank * 3 + file * 5) % squareGrain.length] || null,
          roughness: 0.62,
          metalness: 0.02
        });
        const mesh = new THREE.Mesh(squareGeometry, material);
        mesh.position.set((3.5 - file) * SQUARE, SQUARE_LIFT, (rank - 3.5) * SQUARE);
        mesh.receiveShadow = true;
        mesh.userData.square = name;
        boardGroup.add(mesh);
        squares.set(name, mesh);
      }
    }

    const coordMeshes = [];
    const coordGeom = new THREE.PlaneGeometry(FRAME_WIDTH * 0.72, FRAME_WIDTH * 0.72);
    coordGeom.rotateX(-Math.PI / 2);

    function rebuildCoordinates(colorStr, orientation) {
      while (coordMeshes.length) {
        const item = coordMeshes.pop();
        coordGroup.remove(item.mesh);
        item.material.dispose();
        if (item.texture) item.texture.dispose();
      }
      /* The flat plane carries its texture top towards the camera, and the board
         group turns a further half turn when black is at the bottom, so the
         glyphs need the opposite half turn to read upright for the player. */
      const rotY = orientation === 'b' ? 0 : Math.PI;
      const rimCoord = (BOARD_SIZE + FRAME_WIDTH) / 2;
      for (let i = 0; i < 8; i++) {
        const fileChar = FILES[i].toUpperCase();
        const fileTex = createCoordTexture(THREE, fileChar, colorStr);
        if (fileTex) {
          const mat = new THREE.MeshBasicMaterial({ map: fileTex, transparent: true, opacity: 0.9, depthWrite: false });
          const zEdge = orientation === 'b' ? rimCoord : -rimCoord;
          const m = new THREE.Mesh(coordGeom, mat);
          m.position.set((3.5 - i) * SQUARE, frameTopY + 0.0006, zEdge);
          m.rotation.y = rotY;
          coordGroup.add(m);
          coordMeshes.push({ mesh: m, material: mat, texture: fileTex });
        }
        const rankChar = String(i + 1);
        const rankTex = createCoordTexture(THREE, rankChar, colorStr);
        if (rankTex) {
          const mat = new THREE.MeshBasicMaterial({ map: rankTex, transparent: true, opacity: 0.9, depthWrite: false });
          const xEdge = orientation === 'b' ? -rimCoord : rimCoord;
          const m = new THREE.Mesh(coordGeom, mat);
          m.position.set(xEdge, frameTopY + 0.0006, (i - 3.5) * SQUARE);
          m.rotation.y = rotY;
          coordGroup.add(m);
          coordMeshes.push({ mesh: m, material: mat, texture: rankTex });
        }
      }
    }

    let introTween = null;
    const controls = window.THREE.OrbitControls
      ? new window.THREE.OrbitControls(camera, renderer.domElement)
      : null;
    if (controls) {
      controls.enableDamping = true;
      controls.dampingFactor = 0.09;
      controls.enablePan = false;
      controls.minDistance = 0.34;
      controls.maxDistance = 1.8;
      controls.minPolarAngle = 0.2;
      controls.maxPolarAngle = 1.32;
      controls.target.set(0, 0.02, 0);
      controls.update();
      controls.addEventListener('start', () => {
        state.userMoved = true;
        if (introTween) { introTween.duration = 0; introTween = null; }
      });
    }

    const state = {
      prototypes: new Map(),
      figures: null,
      loadToken: 0,
      lastFrame: 0,
      requestedSet: app.pieceSet === 'figures' ? 'figures' : 'classic',
      pieces: new Map(),
      selected: null,
      hovered: null,
      targets: [],
      fen: '',
      skin: null,
      coordSide: null,
      orientation: 0,
      flipTween: null,
      tweens: [],
      loaded: false,
      built: false,
      failed: false,
      disposed: false,
      frame: 0,
      ready: false,
      userMoved: false,
      introPending: false,
      /* Moves the board has not drawn yet: the logical game runs ahead of the
         walking figures, the picture catches up from the render loop. */
      queue: [],
      tail: null,
      shown: null,
      queueWait: 0
    };

    function squarePosition(name) {
      const coords = squareCoords(name);
      return new THREE.Vector3(
        (3.5 - coords.file) * SQUARE,
        PIECE_LIFT,
        (coords.rank - 3.5) * SQUARE
      );
    }

    function applySkin(skin, orientationSide) {
      const palette = SKINS[skin] || SKINS.green;
      squares.forEach((mesh) => {
        const coords = squareCoords(mesh.userData.square);
        const dark = (coords.file + coords.rank) % 2 === 0;
        mesh.material.color.setHex(dark ? palette.dark : palette.light);
        mesh.material.roughness = dark ? 0.56 : 0.64;
      });
      baseMaterial.color.setHex(palette.frame);
      frameMaterial.color.setHex(palette.frameHi);
      brassMaterial.color.setHex(palette.brass);
      /* The felt takes a hint of the dark squares, like a cloth in the colours of the board. */
      tableMaterial.color.setHex(palette.floor).lerp(new THREE.Color(palette.dark), 0.22);
      tableRimMaterial.color.setHex(palette.frame);
      scene.background.setHex(palette.floor);
      if (scene.fog) scene.fog.color.setHex(palette.floor);
      /* One gradient per skin; without a canvas the dome stays the floor colour. */
      if (backdropTexture) backdropTexture.dispose();
      backdropTexture = createBackdropTexture(THREE, palette.floor);
      backdropMaterial.map = backdropTexture;
      backdropMaterial.color.setHex(backdropTexture ? 0xffffff : palette.floor);
      rebuildCoordinates(palette.coord, orientationSide);
    }

    /* The victory cheer of the winning figures (chess-3d-queue.js). */
    const cheer = window.ChessMoveQueue.celebration({
      getFigures: () => state.figures,
      ready: () => !state.disposed && !reduced && !!state.figures && state.loaded,
      /* Make sure the mating move itself is on its way, then ask whether it has been drawn. */
      prepare: () => { sync(); return state.built; },
      isDrawn: () => { const current = snapshot(); return !!current && !current.review && current.fen === state.fen && !state.queue.length && !state.figures.busy(); }
    });
    const stopCelebrate = cheer.stop;
    const celebrate = cheer.start;

    function clearPieceSet() {
      stopCelebrate();
      state.loadToken += 1;
      state.queue.length = 0;
      state.tail = null;
      if (state.figures) { state.figures.dispose(); state.figures = null; }
      state.prototypes.forEach((proto) => window.ChessFigures && window.ChessFigures.disposeTree(proto));
      state.prototypes.clear();
    }

    function loadPieces() {
      const token = ++state.loadToken;
      if (state.requestedSet === 'figures' && window.ChessFigures) {
        const set = window.ChessFigures.create({
          THREE: THREE, square: SQUARE, pieceGroup: pieceGroup, reduced: reduced, squarePosition: squarePosition,
          getPieces: () => state.pieces,
          getAudio: () => app.audio || null,
          isMuted: () => !!app.soundMuted,
          /* -0.5 (left of the screen) .. 0.5 by where the figure stands on the board */
          panOf: (holder) => -holder.getWorldPosition(new THREE.Vector3()).x / (4 * SQUARE) * 0.5
        });
        state.figures = set;
        set.load().then((ok) => {
          if (token !== state.loadToken || state.disposed) { set.dispose(); return; }
          if (!ok) { set.dispose(); state.figures = null; state.queue.length = 0; loadClassic(token); return; }
          state.loaded = true;
          state.failed = false;
          state.built = false;
          if (state.ready) sync();
        });
        return;
      }
      loadClassic(token);
    }

    function loadClassic(token) {
      const loader = new THREE.GLTFLoader();
      const names = Object.keys(PIECE_FILES).map((code) => PIECE_FILES[code]);
      let pending = names.length;
      let failed = false;
      const settle = (name, gltf) => {
        if (token !== state.loadToken) return;
        if (gltf) state.prototypes.set(name, gltf.scene); else failed = true;
        pending -= 1;
        if (pending === 0) {
          state.loaded = !failed;
          state.failed = failed;
          state.built = false;
          if (state.ready) sync();
        }
      };
      names.forEach((name) => loader.load(ASSET_BASE + name + '.glb', (gltf) => settle(name, gltf), undefined, () => settle(name, null)));
    }

    function pieceMaterial(side) {
      const preset = PIECE_MATERIALS[side === 'w' ? 'w' : 'b'];
      return new THREE.MeshStandardMaterial({
        color: preset.color,
        roughness: preset.roughness,
        metalness: preset.metalness,
        envMapIntensity: side === 'w' ? 0.65 : 1.05
      });
    }

    function createPiece(code, name) {
      if (state.figures) return state.figures.create(code, name);
      const file = PIECE_FILES[code.toLowerCase()];
      const prototype = state.prototypes.get(file);
      if (!prototype) return null;
      const side = code === code.toUpperCase() ? 'w' : 'b';
      const holder = new THREE.Group();
      const mesh = prototype.clone(true);
      const material = pieceMaterial(side);
      mesh.traverse((node) => {
        if (node.isMesh) {
          node.material = material;
          node.castShadow = true;
          node.receiveShadow = true;
        }
      });
      /* The kit is authored looking along +Z, so the white pieces already face
         the opponent. The black ones are turned half a circle, exactly like a
         real set: the knight must not stare over its own shoulder. */
      if (side === 'b') mesh.rotation.y = Math.PI;
      // Tournament baize felt base pad
      const padMat = new THREE.MeshStandardMaterial({
        color: PIECE_MATERIALS[side].pad,
        roughness: 0.92,
        metalness: 0
      });
      const pad = new THREE.Mesh(padGeometry, padMat);
      pad.position.y = 0.0005;
      holder.add(pad);
      holder.add(mesh);
      holder.position.copy(squarePosition(name));
      pieceGroup.add(holder);
      return { mesh: holder, code: code, material: material, padMaterial: padMat };
    }

    function removePiece(entry) {
      if (!entry) return;
      if (entry.figure) { if (!entry.figure.keep && state.figures) state.figures.remove(entry); return; }
      pieceGroup.remove(entry.mesh);
      entry.material.dispose();
      if (entry.padMaterial) entry.padMaterial.dispose();
    }

    function tween(duration, update) {
      const tweenEntry = { start: performance.now(), duration: duration, update: update };
      state.tweens.push(tweenEntry);
      return tweenEntry;
    }

    function animateTo(entry, name, castle) {
      if (entry.figure) { state.figures.walk(entry, name, castle); return; }
      const target = squarePosition(name);
      if (reduced) {
        entry.mesh.position.copy(target);
        return;
      }
      const from = entry.mesh.position.clone();
      tween(MOVE_MS, (progress) => {
        const eased = easeInOut(progress);
        entry.mesh.position.lerpVectors(from, target, eased);
        entry.mesh.position.y += Math.sin(progress * Math.PI) * 0.016;
      });
    }

    function spawn(entry) {
      if (entry.figure) { state.figures.spawn(entry); return; }
      if (reduced) return;
      const basePos = entry.mesh.position.clone();
      entry.mesh.scale.setScalar(0.001);
      tween(MOVE_MS, (progress) => {
        const eased = easeInOut(progress);
        entry.mesh.scale.setScalar(0.001 + eased * 0.999);
        entry.mesh.position.copy(basePos);
        entry.mesh.position.y += (1 - eased) * 0.03;
      });
    }

    function updateSelectedLift() {
      /* A move in flight owns the height of its piece; the lift waits for it. */
      if (state.tweens.some((entry) => !entry.lift)) return;
      state.pieces.forEach((entry, sq) => {
        const targetY = (state.selected === sq && !reduced) ? (PIECE_LIFT + SELECT_LIFT) : PIECE_LIFT;
        const from = entry.mesh.position.y;
        if (reduced || Math.abs(from - targetY) < 1e-5) {
          entry.mesh.position.y = targetY;
          return;
        }
        /* A second lift replaces the first instead of fighting it. */
        if (entry.liftTween) entry.liftTween.duration = 0;
        const lift = tween(LIFT_MS, (progress) => {
          entry.mesh.position.y = from + (targetY - from) * easeInOut(progress);
        });
        lift.lift = true;
        entry.liftTween = lift;
      });
    }

    function detectCastlingRookMove(lastMove, movingCode) {
      if (!lastMove || (movingCode !== 'K' && movingCode !== 'k')) return null;
      if (lastMove.from === 'e1' && lastMove.to === 'g1') return { from: 'h1', to: 'f1' };
      if (lastMove.from === 'e1' && lastMove.to === 'c1') return { from: 'a1', to: 'd1' };
      if (lastMove.from === 'e8' && lastMove.to === 'g8') return { from: 'h8', to: 'f8' };
      if (lastMove.from === 'e8' && lastMove.to === 'c8') return { from: 'a8', to: 'd8' };
      return null;
    }

    /* keepCheer: the next queued move of the same game must not cancel a pending victory cheer. */
    function syncPieces(position, lastMove, keepCheer) {
      if (!keepCheer) stopCelebrate();
      if (state.figures) { state.figures.finishAll(); state.figures.begin(position); }
      const previous = state.pieces;
      const next = new Map();
      const live = new Set();
      previous.forEach((entry, name) => {
        if (position.get(name) === entry.code) {
          next.set(name, entry);
          live.add(entry);
        }
      });
      if (lastMove && !next.has(lastMove.to)) {
        const moving = previous.get(lastMove.from);
        const code = position.get(lastMove.to);
        if (moving && code && !live.has(moving)) {
          const captured = previous.get(lastMove.to);
          if (captured && captured !== moving && !(state.figures && state.figures.capture(captured))) removePiece(captured);
          if (code === moving.code) {
            animateTo(moving, lastMove.to);
            next.set(lastMove.to, moving);
            live.add(moving);
            const rookCastle = detectCastlingRookMove(lastMove, moving.code);
            if (rookCastle && !next.has(rookCastle.to)) {
              const rookEntry = previous.get(rookCastle.from);
              if (rookEntry && !live.has(rookEntry) && position.get(rookCastle.to) === rookEntry.code) {
                animateTo(rookEntry, rookCastle.to, true);
                next.set(rookCastle.to, rookEntry);
                live.add(rookEntry);
              }
            }
          } else if (!(state.figures && state.figures.retire(moving, lastMove.to))) {
            removePiece(moving);
          }
        }
      }
      position.forEach((code, name) => {
        if (next.has(name)) return;
        const entry = createPiece(code, name);
        if (!entry) return;
        spawn(entry);
        next.set(name, entry);
        live.add(entry);
      });
      previous.forEach((entry) => {
        if (!live.has(entry)) removePiece(entry);
      });
      state.pieces = next;
      updateSelectedLift();
    }

    /* The marks the board shows right now; the layer owns what they look like. */
    function renderMarkers(snapshotData) {
      if (!markers) return;
      if (state.queue.length && state.shown) snapshotData = Object.assign({}, snapshotData, state.shown);
      markers.show(snapshotData, { selected: state.selected, hovered: state.hovered, targets: state.targets });
    }

    function snapshot() {
      const game = app.game;
      if (!game) return null;
      const liveFen = typeof game.fen === 'function' ? game.fen() : '';
      const fen = (app.reviewActive && app.reviewFen) ? app.reviewFen : liveFen;
      const turn = typeof game.turn === 'function' ? game.turn() : 'w';
      const inCheck = !app.reviewActive && (typeof game.inCheck === 'function'
        ? !!game.inCheck()
        : (typeof game.in_check === 'function' ? !!game.in_check() : false));
      const player = app.playerColor === 'black' ? 'b' : 'w';
      const orientation = app.flipped ? (player === 'w' ? 'b' : 'w') : player;
      return {
        fen: fen,
        turn: turn,
        mode: app.mode || 'computer',
        flipped: !!app.flipped,
        orientation: orientation,
        skin: app.boardSkin || 'green',
        pieceSet: app.pieceSet === 'figures' ? 'figures' : 'classic',
        lastMove: app.reviewActive ? (app.reviewMove || null) : (app.lastMove || null),
        hintMove: app.reviewActive ? null : (app.hintMove || null),
        cheatMove: app.reviewActive ? null : (app.cheatMove || null),
        playerColor: player,
        review: !!app.reviewActive,
        checkSquare: inCheck ? kingSquare(fen, turn) : null
      };
    }

    function sync() {
      if (state.disposed) return;
      const current = snapshot();
      if (!current) return;
      if (current.skin !== state.skin || current.orientation !== state.coordSide) {
        state.skin = current.skin;
        state.coordSide = current.orientation;
        applySkin(current.skin, current.orientation);
      }
      const orientation = current.orientation === 'b' ? Math.PI : 0;
      let turned = false;
      if (Math.abs(orientation - state.orientation) > 0.001) {
        turned = true;
        state.orientation = orientation;
        stopCelebrate();
        if (reduced) {
          boardGroup.rotation.y = orientation;
        } else {
          const from = boardGroup.rotation.y;
          state.flipTween = tween(FLIP_MS, (progress) => {
            boardGroup.rotation.y = from + (orientation - from) * easeInOut(progress);
          });
        }
      }
      if (current.pieceSet !== state.requestedSet) {
        state.requestedSet = current.pieceSet;
        state.queue.length = 0;
        state.pieces.forEach((entry) => removePiece(entry));
        state.pieces.clear();
        clearPieceSet();
        state.loaded = false;
        state.built = false;
        loadPieces();
      }
      if (state.queue.length && state.loaded && (turned || current.review)) {
        /* A flip or a review while moves wait draws the latest state at once. */
        state.queue.length = 0;
        state.queueWait = 0;
        state.fen = current.fen;
        state.selected = null;
        state.targets = [];
        const position = parsePosition(current.fen);
        syncPieces(position, current.lastMove);
        state.shown = { lastMove: current.lastMove, checkSquare: current.checkSquare };
        state.tail = { position: position, fen: current.fen, review: current.review };
        state.built = true;
        renderMarkers(current);
        return;
      }
      if (current.fen === state.fen && state.built) {
        renderMarkers(current);
        return;
      }
      const changed = current.fen !== state.fen;
      state.fen = current.fen;
      state.selected = null;
      state.targets = [];
      if (state.loaded) {
        const position = parsePosition(current.fen);
        /* One more move of the same game while figures walk waits its turn; every
           other change (review, undo, new game, flip, set switch) shows at once. */
        const later = !turned && state.figures && state.built && state.tail && !current.review && !state.tail.review
          && state.queue.length < 2 && (state.figures.busy() || state.queue.length > 0)
          && window.ChessMoveQueue && window.ChessMoveQueue.isNextMove(state.tail.position, state.tail.fen, position, current.fen, current.lastMove);
        if (later) {
          state.queue.push({ position: position, lastMove: current.lastMove, checkSquare: current.checkSquare });
        } else {
          state.queue.length = 0;
          state.queueWait = 0;
          syncPieces(position, changed ? current.lastMove : null);
          state.shown = { lastMove: current.lastMove, checkSquare: current.checkSquare };
          state.built = true;
        }
        state.tail = { position: position, fen: current.fen, review: current.review };
      }
      renderMarkers(current);
    }

    /* The figures are idle: draw the next queued move. */
    function advanceQueue() {
      const item = state.queue.shift();
      state.queueWait = 0;
      syncPieces(item.position, item.lastMove, true);
      state.shown = { lastMove: item.lastMove, checkSquare: item.checkSquare };
      const current = snapshot();
      if (current) renderMarkers(current);
    }

    function squareFromPointer(event) {
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const ndc = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(ndc, camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const hit = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(plane, hit)) return null;
      const local = boardGroup.worldToLocal(hit.clone());
      const file = Math.round(3.5 - local.x / SQUARE);
      const rank = Math.round(local.z / SQUARE + 3.5);
      if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
      return squareName(file, rank);
    }

    function canSelectPieceAt(current, name) {
      if (!current || current.review) return false;
      const canMove = typeof api.canMove === 'function' ? api.canMove() : false;
      if (!canMove) return false;
      /* The board is still catching up with the game: input waits for the reply to be drawn. */
      if (state.queue.length) return false;
      const piece = state.pieces.get(name);
      if (!piece) return false;
      const pieceSide = piece.code === piece.code.toUpperCase() ? 'w' : 'b';
      const allowedSide = current.mode === 'local' ? current.turn : current.playerColor;
      return pieceSide === allowedSide && current.turn === allowedSide;
    }

    function selectSquare(name) {
      const current = snapshot();
      if (!current) return;
      if (canSelectPieceAt(current, name)) {
        state.selected = name;
        state.targets = typeof api.legalMoves === 'function' ? api.legalMoves(name) : [];
        if (typeof api.onSelect === 'function') api.onSelect(name);
        updateSelectedLift();
        renderMarkers(current);
        return;
      }
      state.selected = null;
      state.targets = [];
      updateSelectedLift();
      renderMarkers(current);
    }

    function clickSquare(name) {
      const current = snapshot();
      if (!current || state.queue.length) return;
      if (state.selected === name) {
        state.selected = null;
        state.targets = [];
        updateSelectedLift();
        renderMarkers(current);
        return;
      }
      const target = state.targets.find((entry) => entry.to === name);
      if (state.selected && target) {
        const from = state.selected;
        state.selected = null;
        state.targets = [];
        updateSelectedLift();
        if (typeof api.onMove === 'function') api.onMove(from, name);
        /* The move is applied by now: draw what the board shows, not what it
           showed when the click came in. The stale snapshot would put the
           markers of the previous move back and hide a check. */
        renderMarkers(snapshot() || current);
        return;
      }
      selectSquare(name);
    }

    let pointerDown = null;
    function onPointerDown(event) {
      if (event.button !== 0) return;
      pointerDown = { x: event.clientX, y: event.clientY, time: performance.now() };
    }

    function onPointerUp(event) {
      if (event.button !== 0 || !pointerDown) return;
      const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
      const elapsed = performance.now() - pointerDown.time;
      pointerDown = null;
      if (moved > 7 || elapsed > 700) return;
      const name = squareFromPointer(event);
      if (name) clickSquare(name);
    }

    function onPointerMove(event) {
      if (pointerDown) return;
      const current = snapshot();
      if (!current || current.review) {
        if (state.hovered) {
          state.hovered = null;
          renderer.domElement.style.cursor = '';
          if (current) renderMarkers(current);
        }
        return;
      }
      const sq = squareFromPointer(event);
      const interactive = sq && (canSelectPieceAt(current, sq) || state.targets.some(item => item.to === sq));
      renderer.domElement.style.cursor = interactive ? 'pointer' : 'grab';
      const nextHover = interactive ? sq : null;
      if (nextHover !== state.hovered) {
        state.hovered = nextHover;
        renderMarkers(current);
      }
    }

    function onPointerLeave() {
      if (state.hovered) {
        state.hovered = null;
        renderer.domElement.style.cursor = '';
        const current = snapshot();
        if (current) renderMarkers(current);
      }
    }

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('pointercancel', () => {
      pointerDown = null;
    });
    renderer.domElement.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      state.failed = true;
    });

    function fitCamera() {
      const target = controls ? controls.target : new THREE.Vector3(0, 0.02, 0);
      const half = Math.tan((camera.fov * Math.PI) / 360);
      const halfWidth = half * Math.max(camera.aspect, 0.25);
      const direction = camera.position.clone().sub(target);
      if (direction.lengthSq() < 1e-8) direction.set(0, 0.62, -0.72);
      direction.normalize();
      let distance = 1;
      for (let step = 0; step < 4; step += 1) {
        camera.position.copy(target).addScaledVector(direction, distance);
        camera.lookAt(target);
        camera.updateMatrixWorld(true);
        let need = 0;
        for (let index = 0; index < fitCorners.length; index += 1) {
          const point = fitCorners[index].clone().applyMatrix4(camera.matrixWorldInverse);
          const depth = Math.max(-point.z, 0.05);
          need = Math.max(need, Math.abs(point.x) / depth / halfWidth, Math.abs(point.y) / depth / half);
        }
        const next = distance * need * FIT_MARGIN;
        if (Math.abs(next - distance) < 0.002) { distance = next; break; }
        distance = next;
      }
      camera.position.copy(target).addScaledVector(direction, distance);
      camera.lookAt(target);
      if (controls) {
        controls.minDistance = distance * 0.55;
        controls.maxDistance = distance * 2.2;
        controls.update();
      }
    }

    function defaultTilt(aspect) {
      if (aspect >= 2.1) return 0.34;
      if (aspect >= 1.6) return 0.46;
      return 0.62;
    }

    function applyDefaultAngle() {
      if (!state.userMoved) {
        const target = controls ? controls.target : new THREE.Vector3(0, 0.02, 0);
        const tilt = defaultTilt(camera.aspect);
        camera.position.set(0, tilt, -0.72).normalize().multiplyScalar(0.95);
        camera.lookAt(target);
      }
    }

    /* The camera glides in from a higher, wider stand when the view opens or resets. */
    function intro() {
      if (reduced || introTween) return;
      const target = controls ? controls.target.clone() : new THREE.Vector3(0, 0.02, 0);
      const endPos = camera.position.clone();
      const startPos = endPos.clone().sub(target).multiplyScalar(1.5);
      startPos.y = Math.max(startPos.y, 0.78);
      startPos.add(target);
      introTween = tween(820, (progress) => {
        camera.position.lerpVectors(startPos, endPos, easeInOut(progress));
        camera.lookAt(target);
        if (progress >= 1) introTween = null;
      });
    }

    function resetCamera() {
      state.userMoved = false;
      if (controls) controls.target.set(0, 0.02, 0);
      applyDefaultAngle();
      fitCamera();
      intro();
    }

    function resize() {
      const width = container.clientWidth || 1;
      const height = container.clientHeight || 1;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      applyDefaultAngle();
      fitCamera();
    }

    if (typeof ResizeObserver !== 'undefined') {
      state.observer = new ResizeObserver(resize);
      state.observer.observe(container);
    }
    window.addEventListener('resize', resize);

    function render(now) {
      if (state.disposed) return;
      state.frame = window.requestAnimationFrame(render);
      if (document.hidden) return;
      if (state.figures) {
        const dt = Math.min(0.05, Math.max(0, (now - (state.lastFrame || now)) / 1000));
        state.figures.update(dt);
        state.lastFrame = now;
        if (state.queue.length) {
          if (!state.figures.busy()) advanceQueue();
          else if ((state.queueWait += dt) > 12) state.figures.finishAll();
        }
      } else if (state.queue.length) {
        state.queue.length = 0;
      }
      const active = state.tweens.filter((entry) => now - entry.start < entry.duration);
      state.tweens = active;
      active.forEach((entry) => {
        const progress = Math.min(1, (now - entry.start) / entry.duration);
        entry.update(progress);
      });
      if (controls) controls.update();
      if (markers) markers.update(now);
      renderer.render(scene, camera);
      /* The first frame compiles the shaders and can stall; the glide starts
         once that frame is on screen so the stall cannot eat it. */
      if (state.introPending) {
        state.introPending = false;
        intro();
      }
    }

    resize();
    state.introPending = true;
    loadPieces();
    state.ready = true;
    sync();
    state.frame = window.requestAnimationFrame(render);

    const view = {
      sync: sync,
      resetCamera: resetCamera,
      figureSoundActive: function () { return !!(state.figures && state.loaded && state.built && state.figures.soundActive()); },
      silence: function () { if (state.figures) state.figures.silence(); },
      celebrate: celebrate,
      /* Inspection hooks for the browser test: where a square is on screen, and whether the board has caught up. */
      squareScreen: function (name) {
        const point = squarePosition(name);
        point.y = 0;
        boardGroup.updateMatrixWorld(true);
        camera.updateMatrixWorld(true);
        const ndc = boardGroup.localToWorld(point).project(camera);
        const rect = renderer.domElement.getBoundingClientRect();
        return { x: rect.left + (ndc.x + 1) / 2 * rect.width, y: rect.top + (1 - ndc.y) / 2 * rect.height };
      },
      queued: function () { return state.queue.length; },
      drawn: function () { return !state.queue.length && !(state.figures && state.figures.busy()); },
      celebrating: function () { return state.figures ? state.figures.celebrating() : 0; },
      celebratingSide: cheer.side,
      dispose: function () {
        if (state.disposed) return;
        stopCelebrate();
        state.disposed = true;
        window.cancelAnimationFrame(state.frame);
        window.removeEventListener('resize', resize);
        if (state.observer) state.observer.disconnect();
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
        if (markers) markers.dispose();
        while (coordMeshes.length) {
          const item = coordMeshes.pop();
          coordGroup.remove(item.mesh);
          item.material.dispose();
          if (item.texture) item.texture.dispose();
        }
        state.pieces.forEach((entry) => removePiece(entry));
        state.pieces.clear();
        clearPieceSet();
        squares.forEach((mesh) => mesh.material.dispose());
        baseMaterial.dispose();
        frameMaterial.dispose();
        brassMaterial.dispose();
        tableMaterial.dispose();
        tableRimMaterial.dispose();
        shadowMaterial.dispose();
        backdropMaterial.dispose();
        squareGeometry.dispose();
        padGeometry.dispose();
        coordGeom.dispose();
        cornerGeom.dispose();
        filletRing.dispose();
        tableTopGeometry.dispose();
        tableRimGeometry.dispose();
        tableSideGeometry.dispose();
        shadowGeometry.dispose();
        backdropGeometry.dispose();
        ownedTextures.forEach(tex => tex.dispose());
        if (backdropTexture) backdropTexture.dispose();
        if (envTarget) envTarget.dispose();
        if (controls && controls.dispose) controls.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
      }
    };
    renderer.domElement.chessView = view;
    return view;
  }

  /* A failure while the view is built must not leave a renderer or canvas behind. */
  function createChess3D(config) {
    const guard = {};
    try {
      return buildChess3D(config, guard);
    } catch (error) {
      if (window.console && console.warn) console.warn('chess: the 3D board could not be built', error);
      if (guard.renderer) {
        try { guard.renderer.dispose(); } catch (e) {}
        const canvas = guard.renderer.domElement;
        if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
      }
      return null;
    }
  }

  window.createChess3D = createChess3D;
})();
