// Fixture pinouts of the ECalc pinout page: one function expression `() => [item, ...]` that builds pinout items in exactly the
// shape of the catalog JSON (internal/ecalc/pinouts.go, "Catalog JSON" of the contract: every shape field present). The node
// test scripts/test-ecalc-pinouts.mjs evaluates it in a vm, ui/desktop_ecalc_pinouts_browser_test.go puts the same text into
// the served catalog. The names are German like the rest of the fixture catalog. The pins are made up (no real connector).
//   Every outline of `rows` appears once (fx_pin_<outline>; dvi with its analog block C1..C5, scart staggered, card with the long
//   pads 4 and 6, rj11 with 6 positions), plus the dense ones: usb_c (24 contacts), hdmi_a (19),
//   fx_pin_header40 (2 x 20), fx_pin_board38 (38 pins), fx_pin_dip28; the shapes circular (two), dip (two), to (to92, to220, sot23, sot223),
//   jack (TRS, TRRS with variants) and board (two, with inner headers); one fixture per package id of `to` (and per key value:
//   fx_pin_do41_none, fx_pin_led5_right ...), soic (8, 16, 64 pins), the groups displays and discretes, fx_pin_specs (key data); a single row with wires and variants (fx_pin_rj45); a
//   page with long notes and long names (fx_pin_long); an item with 8-character numbers (fx_pin_wide_numbers).
() => {
    const TYPES = ['power', 'ground', 'signal', 'data', 'io', 'nc'];
    const NAMES = ['VBUS', 'GND', 'D+', 'D-', 'CC1', 'SBU1', 'TX1+', 'RX2-', 'GPIO23', 'SDA', 'SCL', '3V3', 'RESET', 'TMDS D2+', 'HSYNC', 'NC'];
    const shape = extra => Object.assign({
        type: '', outline: '', contact: '', drawn: '', key: null, rows: [], pins: null, package: '', positions: [], segments: [],
        left: [], right: [], top: [], bottom: [], connector: '', inner: []
    }, extra);
    const pinsOf = (numbers, offset, wires) => numbers.map((number, i) => {
        const type = TYPES[(i + (offset || 0)) % TYPES.length];
        const pin = {
            number, name: NAMES[(i + (offset || 0)) % NAMES.length] + (i >= NAMES.length ? String(i) : ''), type,
            function: 'Funktion von Pin ' + number + ' (' + type + ')', notes: i % 5 === 3 ? 'Hinweis zu Pin ' + number + ': nur im Testbetrieb.' : '', wire: ''
        };
        if (wires) pin.wire = wires[i % wires.length];
        return pin;
    });
    const item = (id, group, name, sh, numbers, extra) => Object.assign({
        kind: 'pinout', id, category: 'pinouts', group, name, name_en: name + ' (en)', doc: 'Ein Testanschluss für die Zeichnung.', notes: '', tags: [id.replace(/_/g, ' '), 'fixture'],
        source: 'Fixture, kein echter Anschluss', views: null, shape: sh, pins: pinsOf(numbers, extra && extra.offset, extra && extra.wires), variants: [], specs: []
    }, extra && extra.fields);
    const two = { plug: 'Stecker (Stifte), Blick auf die Steckseite', socket: 'Buchse (Kontakte), Blick auf die Steckseite' };
    const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
    const rows = (outline, contact, drawn, lists, key) => shape({ type: 'rows', outline, contact, drawn, key: key || 'none', rows: lists.map(l => (Array.isArray(l) ? { pins: l, offset: 0 } : l)) });
    const flat = lists => lists.flatMap(l => (Array.isArray(l) ? l : l.pins)).filter(n => n !== null);
    const make = (id, group, name, outline, contact, lists, extra, key) => {
        const sh = rows(outline, contact, 'plug', lists, key);
        return item(id, group, name, sh, flat(lists), Object.assign({ fields: { views: two } }, extra));
    };
    const out = [];

    // ---- one item per outline of rows ----
    out.push(make('fx_pin_rect', 'boards', 'Fixture: Pfostenstecker 2x5', 'rect', 'square', [['1', '3', '5', '7', '9'], ['2', '4', '6', '8', '10']], {}, 'top'));
    out.push(make('fx_pin_dsub', 'data', 'Fixture: Sub-D 9', 'dsub', 'round', [['1', '2', '3', '4', '5'], { pins: ['6', '7', '8', '9'], offset: 0.5 }], { offset: 3 }));
    out.push(make('fx_pin_dsub15', 'data', 'Fixture: Sub-D 15 (3 Reihen)', 'dsub', 'round', [range(1, 5), range(6, 10), range(11, 15)]));
    out.push(make('fx_pin_usb_a', 'data', 'Fixture: USB-A', 'usb_a', 'blade', [['1', '2', '3', '4']]));
    out.push(make('fx_pin_usb_a3', 'data', 'Fixture: USB-A 3.0', 'usb_a', 'blade', [['1', '2', '3', '4'], { pins: ['5', '6', '7', '8', '9'], offset: 0 }]));
    out.push(make('fx_pin_usb_b', 'data', 'Fixture: USB-B', 'usb_b', 'blade', [['1', '2'], ['3', '4']]));
    out.push(make('fx_pin_usb_mini_b', 'data', 'Fixture: USB Mini-B', 'usb_mini_b', 'blade', [['1', '2', '3', '4', '5']]));
    out.push(make('fx_pin_usb_micro_b', 'data', 'Fixture: USB Micro-B', 'usb_micro_b', 'blade', [['1', '2', '3', '4', '5']]));
    out.push(make('fx_pin_usb_c', 'data', 'Fixture: USB-C (24 Kontakte)', 'usb_c', 'blade', [['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11', 'A12'], ['B12', 'B11', 'B10', 'B9', 'B8', 'B7', 'B6', 'B5', 'B4', 'B3', 'B2', 'B1']]));
    out.push(make('fx_pin_hdmi_a', 'data', 'Fixture: HDMI Typ A (19 Kontakte)', 'hdmi_a', 'blade', [['1', '3', '5', '7', '9', '11', '13', '15', '17', '19'], { pins: ['2', '4', '6', '8', '10', '12', '14', '16', '18'], offset: 0.5 }]));
    out.push(make('fx_pin_displayport', 'data', 'Fixture: DisplayPort', 'displayport', 'blade', [['1', '3', '5', '7', '9', '11', '13', '15', '17', '19'], { pins: ['2', '4', '6', '8', '10', '12', '14', '16', '18', '20'], offset: 0.5 }]));
    out.push(make('fx_pin_rj45', 'data', 'Fixture: RJ45', 'rj45', 'blade', [range(1, 8)], { wires: ['white_orange', 'orange', 'white_green', 'blue', 'white_blue', 'green', 'white_brown', 'brown'] }));
    // DVI-I (the receptacle): three rows of eight, a gap, the analog block C1 C2 / C5 (the flat blade) / C3 C4 on the right
    const dvi = make('fx_pin_dvi', 'data', 'Fixture: DVI-I', 'dvi', 'round', [[...range(1, 8), null, 'C1', 'C2'], [...range(9, 16), null, 'C5'], [...range(17, 24), null, 'C3', 'C4']]);
    dvi.shape.drawn = 'socket';
    out.push(dvi);
    // SCART (the socket): the even pins in the upper row, half a pitch to the right, the odd ones below
    const scart = make('fx_pin_scart', 'audio', 'Fixture: SCART', 'scart', 'round', [{ pins: ['20', '18', '16', '14', '12', '10', '8', '6', '4', '2'], offset: 0.5 }, ['21', '19', '17', '15', '13', '11', '9', '7', '5', '3', '1']]);
    scart.shape.drawn = 'socket';
    out.push(scart);
    // microSD card, contact side: pads 1..8 from the left, 4 and 6 the long ones
    out.push(make('fx_pin_card', 'data', 'Fixture: microSD-Karte', 'card', 'blade', [range(1, 8)]));
    // RJ11 / RJ12: six positions
    const rj11 = make('fx_pin_rj11', 'data', 'Fixture: RJ11 (6 Positionen)', 'rj11', 'blade', [range(1, 6)]);
    rj11.shape.drawn = 'socket';
    out.push(rj11);
    out.push(make('fx_pin_sata_data', 'pc_power', 'Fixture: SATA Daten', 'sata_data', 'blade', [range(1, 7)]));
    out.push(make('fx_pin_sata_power', 'pc_power', 'Fixture: SATA Strom', 'sata_power', 'blade', [range(1, 15)]));
    out.push(make('fx_pin_molex', 'pc_power', 'Fixture: Molex 4', 'molex', 'round', [range(1, 4)]));
    out.push(make('fx_pin_minifit', 'pc_power', 'Fixture: Mini-Fit 2x6', 'minifit', 'square', [range(1, 6), range(7, 12)]));
    out.push(make('fx_pin_atx24', 'pc_power', 'Fixture: ATX 24 (Namen neben den Kontakten)', 'minifit', 'square', Array.from({ length: 12 }, (_, i) => [String(i + 1), String(i + 13)])));
    out.push(make('fx_pin_obd2', 'debug', 'Fixture: OBD-II', 'obd2', 'blade', [range(1, 8), range(9, 16)]));
    out.push(make('fx_pin_jst', 'debug', 'Fixture: JST 4', 'jst', 'blade', [range(1, 4)]));
    // dense: a pin header 2 x 20 and a single row of 40
    out.push(make('fx_pin_header40', 'boards', 'Fixture: Stiftleiste 2x20', 'rect', 'square', [Array.from({ length: 20 }, (_, i) => String(2 * i + 1)), Array.from({ length: 20 }, (_, i) => String(2 * i + 2))]));
    // a stable item without the key and with the wires of two variants
    const withVariants = make('fx_pin_variants', 'data', 'Fixture: Varianten', 'rj45', 'blade', [range(1, 8)], { wires: ['white_orange', 'orange', 'white_green', 'blue', 'white_blue', 'green', 'white_brown', 'brown'] });
    const second = withVariants.pins.map((pin, i) => Object.assign({}, pin, { name: 'V' + pin.name, wire: i % 2 ? 'red' : 'black' }));
    withVariants.variants = [{ id: 'va', name: 'Variante A', pins: withVariants.pins, specs: [] }, { id: 'vb', name: 'Variante B', pins: second, specs: [] }];
    withVariants.pins = [];
    out.push(withVariants);

    // a single column with symbols as numbers and wire colours (a servo): the wires leave to the left, the names stand on the right
    out.push(make('fx_pin_servo', 'debug', 'Fixture: Servo (Symbole als Pinnummern)', 'jst', 'square', [['S'], ['+'], ['-']], { wires: ['orange', 'red', 'brown'] }));

    // ---- circular ----
    out.push(item('fx_pin_din5', 'audio', 'Fixture: DIN 5 (rund)', shape({
        type: 'circular', contact: 'round', drawn: 'plug', key: 180,
        positions: [['1', 270, 0.7], ['4', 315, 0.7], ['2', 0, 0.7], ['5', 45, 0.7], ['3', 90, 0.7]].map(p => ({ pin: p[0], angle: p[1], radius: p[2] }))
    }), ['1', '4', '2', '5', '3'], { fields: { views: two } }));
    out.push(item('fx_pin_xlr', 'audio', 'Fixture: XLR 3', shape({
        type: 'circular', contact: 'round', drawn: 'socket', key: 0,
        positions: [{ pin: '1', angle: 300, radius: 0.55 }, { pin: '2', angle: 60, radius: 0.55 }, { pin: '3', angle: 180, radius: 0.55 }]
    }), ['1', '2', '3'], { fields: { views: two } }));
    out.push(item('fx_pin_circ12', 'debug', 'Fixture: Rund 12 (dicht)', shape({
        type: 'circular', contact: 'round', drawn: 'plug', key: 90,
        positions: Array.from({ length: 11 }, (_, i) => ({ pin: String(i + 1), angle: 30 * i + 15, radius: 0.8 })).concat([{ pin: '12', angle: 0, radius: 0 }])
    }), range(1, 12), { fields: { views: two } }));

    // the only item of the group vehicle_mains: a small round plug (the fixture catalog covers all ten groups)
    out.push(item('fx_pin_vehicle', 'vehicle_mains', 'Fixture: Fahrzeugstecker 4 (rund)', shape({
        type: 'circular', contact: 'round', drawn: 'plug', key: 180,
        positions: [['1', 315, 0.6], ['2', 45, 0.6], ['3', 135, 0.6], ['4', 225, 0.6]].map(p => ({ pin: p[0], angle: p[1], radius: p[2] }))
    }), ['1', '2', '3', '4'], { fields: { views: two } }));

    // the only item of the group modules: a small sensor breakout with one row of four pins
    out.push(make('fx_pin_module', 'modules', 'Fixture: Sensormodul 4 Pins', 'jst', 'square', [range(1, 4)]));

    // ---- dip, to, jack ----
    out.push(item('fx_pin_dip8', 'ics', 'Fixture: DIP-8', shape({ type: 'dip', drawn: 'top', pins: 8 }), range(1, 8)));
    out.push(item('fx_pin_dip28', 'ics', 'Fixture: DIP-28', shape({ type: 'dip', drawn: 'top', pins: 28 }), range(1, 28)));
    out.push(item('fx_pin_to92', 'ics', 'Fixture: TO-92', shape({ type: 'to', drawn: 'front', package: 'to92', pins: ['1', '2', '3'] }), ['1', '2', '3']));
    out.push(item('fx_pin_to220', 'ics', 'Fixture: TO-220', shape({ type: 'to', drawn: 'front', package: 'to220', pins: ['IN', 'GND', 'OUT'] }), ['IN', 'GND', 'OUT']));
    out.push(item('fx_pin_sot23', 'ics', 'Fixture: SOT-23', shape({ type: 'to', drawn: 'top', package: 'sot23', pins: ['1', '2', '3'] }), ['1', '2', '3']));
    out.push(item('fx_pin_sot223', 'ics', 'Fixture: SOT-223', shape({ type: 'to', drawn: 'top', package: 'sot223', pins: ['1', '2', '3', '4'] }), ['1', '2', '3', '4']));
    out.push(item('fx_pin_trs', 'audio', 'Fixture: Klinke 3,5 mm', shape({ type: 'jack', drawn: 'side', segments: ['T', 'R', 'S'] }), ['T', 'R', 'S']));
    const trrs = item('fx_pin_trrs', 'audio', 'Fixture: Klinke 4-polig', shape({ type: 'jack', drawn: 'side', segments: ['T', 'R1', 'R2', 'S'] }), ['T', 'R1', 'R2', 'S']);
    trrs.variants = [{ id: 'ctia', name: 'CTIA', pins: trrs.pins, specs: [] }, { id: 'omtp', name: 'OMTP', pins: trrs.pins.map(pin => Object.assign({}, pin, { name: pin.name + '*' })), specs: [] }];
    trrs.pins = [];
    out.push(trrs);

    // seven variants with long names: the selector wraps inside the page
    const many = item('fx_pin_many_variants', 'ics', 'Fixture: Sieben Varianten', shape({ type: 'to', drawn: 'front', package: 'to92', pins: ['1', '2', '3'] }), ['1', '2', '3']);
    many.variants = ['BC547', 'BC337', '2N3904', '2N2222A', 'LM35DZ', 'TL431LP', 'Eine Variante mit sehr langem Namen'].map((name, i) => ({ id: 'v' + i, name, pins: many.pins.map(pin => Object.assign({}, pin, { name: pin.name + i })), specs: [] }));
    many.pins = [];
    out.push(many);

    // ---- the packages of the discretes and ICs: one fixture per package id and key value ----
    const named = (it, names) => { it.pins.forEach((pin, i) => { if (names[i] !== undefined) pin.name = names[i]; }); return it; };
    const pkg = (id, group, name, drawn, pkgId, pins, key, names) => named(item(id, group, 'Fixture: ' + name, shape({ type: 'to', drawn, package: pkgId, pins, key: key === undefined ? null : key }), pins), names || []);
    out.push(named(item('fx_pin_discrete', 'discretes', 'Fixture: Transistor (Gruppe Transistoren und Dioden)', shape({ type: 'to', drawn: 'front', package: 'to92', pins: ['1', '2', '3'] }), ['1', '2', '3']), ['E', 'B', 'C']));
    out.push(make('fx_pin_display', 'displays', 'Fixture: Display-Modul 4 Pins (Gruppe Displays)', 'jst', 'square', [range(1, 4)]));
    // front view, leads down
    out.push(pkg('fx_pin_to126', 'discretes', 'TO-126', 'front', 'to126', ['1', '2', '3'], null, ['E', 'C', 'B']));
    out.push(pkg('fx_pin_to247', 'discretes', 'TO-247', 'front', 'to247', ['1', '2', '3'], null, ['G', 'D', 'S']));
    out.push(pkg('fx_pin_to3', 'discretes', 'TO-3 (Anschlussseite)', 'bottom', 'to3', ['1', '2', 'C'], null, ['Basis', 'Emitter', 'Gehäuse']));
    out.push(pkg('fx_pin_sip', 'discretes', 'SIP 4, Fase links', 'front', 'sip', ['1', '2', '3', '4'], 'left', ['AC1', 'AC2', '+', '-']));
    out.push(pkg('fx_pin_sip_right', 'discretes', 'SIP 4, Fase rechts', 'front', 'sip', ['1', '2', '3', '4'], 'right', ['~', '+', '-', '~']));
    out.push(pkg('fx_pin_sip_none', 'discretes', 'SIP 5 ohne Fase', 'front', 'sip', ['1', '2', '3', '4', '5'], 'none'));
    out.push(pkg('fx_pin_sip3', 'discretes', 'SIP 3', 'front', 'sip', ['1', '2', '3'], 'left'));
    out.push(pkg('fx_pin_led5', 'discretes', 'LED 5 mm, Abflachung links', 'front', 'led5', ['A', 'K'], 'left', ['Anode', 'Kathode']));
    out.push(pkg('fx_pin_led5_right', 'discretes', 'LED 3 mm, Abflachung rechts', 'front', 'led5', ['K', 'A'], 'right', ['Kathode', 'Anode']));
    out.push(pkg('fx_pin_led5_none', 'discretes', 'LED ohne Abflachung', 'front', 'led5', ['A', 'K'], 'none'));
    out.push(pkg('fx_pin_led_rgb', 'discretes', 'RGB-LED 5 mm (4 Anschlüsse)', 'front', 'led5', ['R', 'K', 'G', 'B'], 'left', ['Rot', 'Kathode', 'Grün', 'Blau']));
    // from above, marking side up
    out.push(pkg('fx_pin_to252', 'discretes', 'TO-252 (DPAK) mit 3 Beinen und Fahne', 'top', 'to252', ['1', '2', '3', '4'], null, ['G', 'D', 'S', 'D']));
    out.push(pkg('fx_pin_dpak', 'discretes', 'DPAK ohne mittleres Bein', 'top', 'to252', ['1', '3', '2'], null, ['Gate', 'Source', 'Drain']));
    out.push(pkg('fx_pin_to252_5', 'discretes', 'TO-252-5', 'top', 'to252', ['1', '2', '3', '4', '5', '6'], null));
    out.push(pkg('fx_pin_to263', 'discretes', 'TO-263 (D2PAK)', 'top', 'to263', ['1', '2', '3', '4'], null, ['G', 'D', 'S', 'D']));
    out.push(pkg('fx_pin_to263_3', 'discretes', 'D2PAK ohne mittleres Bein', 'top', 'to263', ['1', '3', '2'], null));
    out.push(pkg('fx_pin_to263_5', 'discretes', 'TO-263-5', 'top', 'to263', ['1', '2', '3', '4', '5', '6'], null, ['VIN', 'ADJ', 'GND', 'EN', 'OUT', 'TAB']));
    out.push(pkg('fx_pin_to263_8', 'discretes', 'TO-263-8', 'top', 'to263', range(1, 8), null));
    out.push(pkg('fx_pin_sot23_5', 'ics', 'SOT-23-5', 'top', 'sot23_5', range(1, 5), null, ['IN', 'GND', 'EN', 'NC', 'OUT']));
    out.push(pkg('fx_pin_sot23_6', 'ics', 'SOT-23-6', 'top', 'sot23_6', range(1, 6), null, ['SW', 'GND', 'FB', 'EN', 'VIN', 'BOOT']));
    // two leads: axial (side view) and SMD (from above)
    out.push(pkg('fx_pin_do35', 'discretes', 'DO-35 (Glas), Ring rechts', 'side', 'do35', ['A', 'K'], 'right', ['Anode', 'Kathode']));
    out.push(pkg('fx_pin_do35_none', 'discretes', 'DO-35 bidirektional (Diac)', 'side', 'do35', ['1', '2'], 'none', ['MT1', 'MT2']));
    out.push(pkg('fx_pin_do41', 'discretes', 'DO-41, Ring rechts', 'side', 'do41', ['A', 'K'], 'right', ['Anode', 'Kathode']));
    out.push(pkg('fx_pin_do41_none', 'discretes', 'DO-41 ohne Ring', 'side', 'do41', ['1', '2'], 'none'));
    out.push(pkg('fx_pin_do15', 'discretes', 'DO-15, Ring rechts', 'side', 'do15', ['A', 'K'], 'right', ['Anode', 'Kathode']));
    out.push(pkg('fx_pin_do201', 'discretes', 'DO-201AD, Ring rechts', 'side', 'do201', ['A', 'K'], 'right', ['Anode', 'Kathode']));
    out.push(pkg('fx_pin_sod123', 'discretes', 'SOD-123, Balken rechts', 'top', 'sod123', ['A', 'K'], 'right', ['Anode', 'Kathode']));
    out.push(pkg('fx_pin_sma', 'discretes', 'SMA (DO-214AC), Balken rechts', 'top', 'sma', ['A', 'K'], 'right', ['Anode', 'Kathode']));
    out.push(pkg('fx_pin_smb', 'discretes', 'SMB (DO-214AA), Balken rechts', 'top', 'smb', ['A', 'K'], 'right', ['Anode', 'Kathode']));
    out.push(pkg('fx_pin_smb_none', 'discretes', 'SMB bidirektional', 'top', 'smb', ['1', '2'], 'none'));
    out.push(pkg('fx_pin_smc', 'discretes', 'SMC (DO-214AB), Balken rechts', 'top', 'smc', ['A', 'K'], 'right', ['Anode', 'Kathode']));
    // the same packages without a mark (a bidirectional part)
    out.push(pkg('fx_pin_do15_none', 'discretes', 'DO-15 ohne Ring', 'side', 'do15', ['1', '2'], 'none'));
    out.push(pkg('fx_pin_do201_none', 'discretes', 'DO-201AD ohne Ring', 'side', 'do201', ['1', '2'], 'none'));
    out.push(pkg('fx_pin_sod123_none', 'discretes', 'SOD-123 ohne Balken', 'top', 'sod123', ['1', '2'], 'none'));
    out.push(pkg('fx_pin_sma_none', 'discretes', 'SMA ohne Balken', 'top', 'sma', ['1', '2'], 'none'));
    out.push(pkg('fx_pin_smc_none', 'discretes', 'SMC ohne Balken', 'top', 'smc', ['1', '2'], 'none'));
    // soic: dip-like with gull-wing pads
    out.push(item('fx_pin_soic8', 'ics', 'Fixture: SOIC-8', shape({ type: 'soic', drawn: 'top', pins: 8 }), range(1, 8)));
    out.push(item('fx_pin_soic16', 'ics', 'Fixture: SOIC-16', shape({ type: 'soic', drawn: 'top', pins: 16 }), range(1, 16)));
    out.push(item('fx_pin_soic64', 'ics', 'Fixture: SOIC-64 (dicht)', shape({ type: 'soic', drawn: 'top', pins: 64 }), range(1, 64)));

    for (const [type, pins] of [['qfn', 8], ['qfn', 28], ['qfp', 44], ['qfp', 100], ['qfp', 144]]) {
        out.push(item('fx_pin_' + type + pins, 'ics', type.toUpperCase() + '-' + pins, shape({ type, drawn: 'top', pins }), range(1, pins)));
    }

    // ---- key data: long names and conditions, all three sections, specs that change with the variant ----
    const spec = (param, section, symbol, name, dim, unit, min, typ, max, text, cond) => ({
        param, section, symbol, name, dim, unit: unit || '', min: min === undefined ? null : min, typ: typ === undefined ? null : typ, max: max === undefined ? null : max,
        text: text || '', cond: cond || ''
    });
    const specs = item('fx_pin_specs', 'discretes', 'Fixture: Kenndaten (Transistor mit Varianten)', shape({ type: 'to', drawn: 'front', package: 'to220', pins: ['B', 'C', 'E'] }), ['B', 'C', 'E']);
    const typeSpec = spec('type', 'info', '', 'Typ', 'text', '', undefined, undefined, undefined, 'NPN-Leistungstransistor, Epitaxial-Planar, Silizium');
    const markSpec = spec('marking', 'info', '', 'Kennzeichnung auf dem Gehäuse', 'text', '', undefined, undefined, undefined, 'BD139-16 (Bauform TO-126, Lieferung auch als Donaudampfschifffahrtsgesellschaftskapitänsmütze)');
    const limits = [
        spec('vceo', 'limit', 'V_CEO', 'Kollektor-Emitter-Spannung', 'voltage', '', undefined, undefined, 80),
        spec('ic', 'limit', 'I_C', 'Kollektorstrom (Dauerwert, Gehäusetemperatur 25 Grad)', 'current', '', undefined, undefined, 1.5),
        spec('ptot', 'limit', 'P_tot', 'Verlustleistung', 'power', '', undefined, undefined, 12.5, '', 'Gehäusetemperatur T_C = 25 °C, Kühlkörper ohne Wärmeleitpaste und mit sehr langem Hinweis'),
        spec('tj', 'limit', 'T_j', 'Sperrschichttemperatur', 'temperature', 'degC', undefined, undefined, 423.15),
        spec('tstg', 'limit', 'T_stg', 'Lagertemperatur', 'temperature', 'degC', 208.15, undefined, 423.15)
    ];
    const chars = (conditions) => [
        spec('hfe', 'char', 'h_FE', 'Gleichstromverstärkung', 'number', '', 40, 100, 250, '', conditions ? 'I_C = 150 mA, V_CE = 2 V, alle Verstärkungsgruppen und eine sehr lange Bedingung, die in der Tabelle umbrechen muss' : ''),
        spec('vce_sat', 'char', 'V_CE(sat)', 'Kollektor-Emitter-Sättigungsspannung bei hohem Kollektorstrom und niedriger Temperatur', 'voltage', '', undefined, 0.5, undefined, '', conditions ? 'I_C = 500 mA, I_B = 50 mA' : ''),
        spec('rds_on', 'char', 'R_DS(on)', 'Drain-Source-Widerstand', 'resistance', '', undefined, 0.044, 0.056, '', conditions ? 'V_GS = 10 V' : ''),
        spec('ft', 'char', 'f_T', 'Transitfrequenz', 'frequency', '', 190000000, undefined, undefined),
        spec('ctr', 'char', 'CTR', 'Stromübertragungsverhältnis', 'ratio', 'pct', 0.5, undefined, 6, '', ''),
        spec('ib', 'char', 'I_B', 'Basisstrom', 'current', '', 0.000000002, undefined, undefined)
    ];
    specs.specs = [typeSpec];
    specs.variants = [
        { id: 'bd139', name: 'BD139', pins: specs.pins, specs: [typeSpec, markSpec].concat(limits, chars(true)) },
        { id: 'bd135', name: 'BD135 (ohne Bedingungen)', pins: specs.pins.map(pin => Object.assign({}, pin)), specs: [typeSpec].concat(limits.slice(0, 2), chars(false)) },
        { id: 'bd137', name: 'BD137 (nur Text)', pins: specs.pins.map(pin => Object.assign({}, pin)), specs: [typeSpec] },
        { id: 'bd000', name: 'BD000 (ohne Kenndaten)', pins: specs.pins.map(pin => Object.assign({}, pin)), specs: [] }
    ];
    specs.pins = [];
    out.push(specs);

    // ---- boards ----
    const left38 = range(1, 19), right38 = range(20, 38);
    out.push(item('fx_pin_board38', 'boards', 'Fixture: Board mit 38 Pins', shape({ type: 'board', drawn: 'top', left: left38, right: right38, connector: 'bottom' }), left38.concat(right38)));
    const tops = ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'], bottoms = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
    out.push(item('fx_pin_uno', 'boards', 'Fixture: Board mit ICSP', shape({
        type: 'board', drawn: 'top', top: tops, bottom: bottoms, left: ['L1', null, 'L2', 'L3'], connector: 'left',
        inner: [{ label: 'ICSP', rows: [{ pins: ['I1', 'I2', 'I3'], offset: 0 }, { pins: ['I4', 'I5', 'I6'], offset: 0 }] }]
    }), tops.concat(bottoms, ['L1', 'L2', 'L3', 'I1', 'I2', 'I3', 'I4', 'I5', 'I6'])));

    // ---- long texts and long numbers ----
    const long = make('fx_pin_long', 'data', 'Fixture: Sehr langer Name eines Anschlusses mit viel Text im Titel', 'dsub', 'round', [range(1, 5), { pins: range(6, 9), offset: 0.5 }]);
    long.notes = 'Eine lange Anmerkung unter der Tabelle, die über mehrere Zeilen umbricht und keinesfalls die Seite seitwärts wachsen lassen darf, auch nicht bei einem sehr schmalen Fenster.';
    long.doc = 'Eine längere Beschreibung über der Zeichnung, die ebenfalls umbrechen muss, ohne dass ein Wort die Breite sprengt: Donaudampfschifffahrtsgesellschaftskapitän.';
    long.pins[2].notes = 'Sehr lange Anmerkung zu diesem einen Pin, die in der Tabelle in mehreren Zeilen umbricht: Abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz.';
    long.pins[3].name = 'NAME_MIT_24_ZEICHEN_1234';
    long.pins[3].function = 'Eine ziemlich lange Funktionsbeschreibung, die in der Tabelle und im Detailfeld umbrechen muss';
    out.push(long);
    out.push(item('fx_pin_wide_numbers', 'boards', 'Fixture: Lange Pinnummern', shape({ type: 'board', drawn: 'top', left: ['J2.5-LONG', 'J2.6-LONG', 'J2.7'], right: ['P1.0', 'P1.1', 'P1.2'], connector: 'none' }), ['J2.5-LONG', 'J2.6-LONG', 'J2.7', 'P1.0', 'P1.1', 'P1.2']));
    return out;
}
