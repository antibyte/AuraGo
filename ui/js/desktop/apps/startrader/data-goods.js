/* StarTrader data-goods: the 36-commodity catalogue with prices, volatility, legality and economy weights. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const ECONOMIES = ['agri', 'mining', 'industrial', 'refinery', 'hightech', 'tourism', 'military', 'research',
        'trade_hub', 'frontier', 'pirate_haven'];
    const CATEGORIES = ['basics', 'raw', 'refined', 'manufactured', 'luxury', 'hightech', 'restricted', 'illegal'];

    const ABBR = {
        AG: 'agri', MI: 'mining', IN: 'industrial', RF: 'refinery', HT: 'hightech', TO: 'tourism',
        ML: 'military', RS: 'research', TH: 'trade_hub', FR: 'frontier', PH: 'pirate_haven'
    };

    // id | category | base | vol | techMin | legal | production | consumption  (economy abbreviation + weight)
    const TABLE = [
        'water|basics|8|0.10|0|legal|AG2 MI1 FR1|IN1 RF2 TO2 ML1 RS1 PH1',
        'grain|basics|14|0.15|0|legal|AG3 FR1|MI2 IN2 RF1 HT1 ML2 TH1 PH1',
        'protein|basics|22|0.15|1|legal|AG2|MI2 IN1 HT1 TO1 ML2 RS1 PH2',
        'textiles|basics|38|0.15|1|legal|AG1 IN2|MI1 TO1 ML1 TH1 FR2 PH1',
        'ore|raw|30|0.15|0|legal|MI3 FR2|IN2 RF3 ML1',
        'rare_metals|raw|260|0.30|2|legal|MI2 FR1|RF1 HT3 ML1 RS2',
        'crystals|raw|180|0.30|1|legal|MI2 FR2|RF1 HT2 RS3',
        'fuel_gas|raw|45|0.20|1|legal|MI2 FR1|IN1 RF2 ML1 TH1',
        'biomass|raw|18|0.15|0|legal|AG2 FR2|IN1 RF2 RS1',
        'alloys|refined|120|0.20|3|legal|RF3|IN2 HT1 ML3 TH1 FR1',
        'fuel_cells|refined|150|0.25|4|legal|RF3 HT1|MI1 TO1 ML2 TH2 FR2 PH2',
        'chemicals|refined|95|0.20|3|legal|RF3|AG2 IN2 HT1 RS1',
        'polymers|refined|70|0.20|3|legal|RF2 TH1|AG1 IN2 HT2 TO1',
        'machinery|manufactured|420|0.20|4|legal|IN3|AG2 MI3 RF2 FR2',
        'tools|manufactured|160|0.15|2|legal|IN2|AG2 MI2 FR3 PH1',
        'electronics|manufactured|380|0.25|5|legal|IN1 HT3|AG1 MI1 TO1 ML2 TH2',
        'robots|manufactured|1400|0.30|6|legal|IN1 HT2|AG1 MI2 RF1 ML1 FR1',
        'medicine|manufactured|520|0.35|5|legal|HT2 RS2|AG1 MI2 TO1 ML2 FR3 PH2',
        'consumer_goods|manufactured|210|0.20|4|legal|IN3 TH1|AG2 MI2 RF1 TO2 ML1 FR1 PH1',
        'ship_parts|manufactured|650|0.25|5|legal|IN2 HT1 ML1|MI1 TH3 FR1 PH2',
        'spices|luxury|340|0.40|0|legal|AG2 FR1|IN1 HT1 TO3 TH1',
        'spirits|luxury|280|0.30|1|legal|AG2 TO1|MI2 IN1 ML2 FR1 PH3',
        'art|luxury|2400|0.55|2|legal|AG1 TO2 FR1|IN1 HT2 RS1 TH2',
        'gems|luxury|1800|0.45|1|legal|MI2 FR2|HT1 TO3 TH2',
        'exotic_fabrics|luxury|900|0.40|3|legal|AG2 FR1|HT2 TO2 TH1',
        'exotic_creatures|luxury|3200|0.55|0|legal|AG1 FR3|HT1 TO3 RS2',
        'ai_cores|hightech|5200|0.40|8|legal|HT3 RS1|MI1 IN2 ML2 TH1',
        'quantum_chips|hightech|3800|0.45|8|legal|HT2 RS3|IN2 ML2 TH1',
        'antimatter|hightech|9000|0.50|9|legal|RF1 RS2|HT1 ML3 TH1',
        'nanites|hightech|6400|0.45|9|legal|HT2 RS2|AG1 MI1 ML2 TH1 FR1',
        'small_arms|restricted|480|0.40|3|restricted|IN2 ML1|MI1 FR3 PH3',
        'munitions|restricted|260|0.40|3|restricted|IN2 RF1|ML3 FR2 PH2',
        'combat_drones|restricted|2600|0.45|6|restricted|IN1 HT2|ML3 FR1 PH2',
        'dreamdust|illegal|1600|0.65|2|illegal|AG1 PH3|MI2 IN1 TO3 TH1',
        'stolen_data|illegal|1200|0.60|6|illegal|PH3|HT2 RS1 TH1',
        'forbidden_relics|illegal|4800|0.70|0|illegal|FR2 PH2|HT1 TO2 RS3'
    ];

    function deepFreeze(o) {
        if (o && typeof o === 'object' && !Object.isFrozen(o)) {
            Object.freeze(o);
            const keys = Object.keys(o);
            for (let i = 0; i < keys.length; i++) deepFreeze(o[keys[i]]);
        }
        return o;
    }

    function weights(spec) {
        const out = {};
        const parts = spec.split(' ');
        for (let i = 0; i < parts.length; i++) {
            const economy = ABBR[parts[i].slice(0, 2)];
            if (!economy) throw new Error('startrader: unknown economy ' + parts[i]);
            out[economy] = Number(parts[i].slice(2));
        }
        return out;
    }

    const LIST = TABLE.map(function (row, i) {
        const f = row.split('|');
        return {
            id: f[0], cat: f[1], base: Number(f[2]), vol: Number(f[3]), techMin: Number(f[4]), legal: f[5],
            prod: weights(f[6]), cons: weights(f[7]), icon: ['goods-' + (1 + Math.floor(i / 6)), i % 6]
        };
    });
    deepFreeze(LIST);

    const BY_ID = {};
    for (let i = 0; i < LIST.length; i++) {
        if (BY_ID[LIST[i].id]) throw new Error('startrader: duplicate id ' + LIST[i].id);
        BY_ID[LIST[i].id] = LIST[i];
    }
    Object.freeze(BY_ID);

    function get(id) {
        return Object.prototype.hasOwnProperty.call(BY_ID, id) ? BY_ID[id] : null;
    }

    function bias(id, economy) {
        const c = get(id);
        if (!c) return 0;
        return (c.cons[economy] || 0) - (c.prod[economy] || 0);
    }

    function byCategory(cat) {
        return LIST.filter(function (c) { return c.cat === cat; });
    }

    ST.goods = {
        LIST: LIST,
        BY_ID: BY_ID,
        CATEGORIES: Object.freeze(CATEGORIES),
        ECONOMIES: Object.freeze(ECONOMIES),
        get: get,
        nameKey: function (id) { return 'startrader.goods.' + id + '.name'; },
        descKey: function (id) { return 'startrader.goods.' + id + '.desc'; },
        catKey: function (cat) { return 'startrader.goods.cat.' + cat; },
        econKey: function (economy) { return 'startrader.economy.' + economy; },
        legalKey: function (legal) { return 'startrader.legal.' + legal; },
        bias: bias,
        byCategory: byCategory
    };
})(typeof window !== 'undefined' ? window : globalThis);
