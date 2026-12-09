### Task 4: The story: pack, German text, songs

The slice story of phase 5 (contract D1; the story itself is specified in the treatment file, which is binding for the pack and the text). A tidal valley in the north: six years of land, one year of water, and nobody sees the other side. The player carries the pledge child Lir through the seventh year and ends the story in one of five endings (`ewiger_deich`, `geteiltes_jahr`, `alter_pakt`, `pfandkind`, `wilde_flut`).

This task adds the story as data: nine pack JSON files, seven Markdown text sources and the table the compiler makes from them, and three looping songs. The pictures follow in Task 6, the walkthroughs in Task 5. The three songs are made from the FLAC masters in `C:/disposable/aura-saga-art/fantasy/songs/masters`; the masters and the raw art are never committed.

The pack is written for the engine as it stands after Tasks 1 to 3: topics with `lines: 0`, `move` ending a talk, unknown-word markers in ending lines.

**Files:**
- Create: `ui/3d/aura-saga/v1/fantasy/story.json`
- Create: `ui/3d/aura-saga/v1/fantasy/places.json`
- Create: `ui/3d/aura-saga/v1/fantasy/things.json`
- Create: `ui/3d/aura-saga/v1/fantasy/people.json`
- Create: `ui/3d/aura-saga/v1/fantasy/dialogue.json`
- Create: `ui/3d/aura-saga/v1/fantasy/beats.json`
- Create: `ui/3d/aura-saga/v1/fantasy/rules.json`
- Create: `ui/3d/aura-saga/v1/fantasy/windows.json`
- Create: `ui/3d/aura-saga/v1/fantasy/ai.json`
- Create: `assets/aura-saga/stories/fantasy/text/de/01-orte.md`
- Create: `assets/aura-saga/stories/fantasy/text/de/02-dinge.md`
- Create: `assets/aura-saga/stories/fantasy/text/de/03-figuren.md`
- Create: `assets/aura-saga/stories/fantasy/text/de/04-szenen.md`
- Create: `assets/aura-saga/stories/fantasy/text/de/05-enden.md`
- Create: `assets/aura-saga/stories/fantasy/text/de/06-fenster.md`
- Create: `assets/aura-saga/stories/fantasy/text/de/07-system.md`
- Create: `assets/aura-saga/stories/fantasy/songs.json`
- Generated: `ui/3d/aura-saga/v1/fantasy/audio/*.ogg` (three files, written by the song tool)
- Generated: `ui/3d/aura-saga/v1/fantasy/text/de.json` (written by the compiler)

- [ ] **Step 1: See that the story does not exist yet**

There is no pack and no text source for `fantasy` yet.

Run: `node scripts/aura-saga-text.mjs fantasy --check`

Expected: FAIL (exit code not 0). The output contains a line like: `aura-saga-text: 1 error(s), nothing written`

Run: `node scripts/aura-saga-lint.mjs fantasy`

Expected: FAIL (exit code not 0). The output contains a line like: `lint fantasy: 1 errors, 0 warnings`

- [ ] **Step 2: Write the pack**

Nine pack files: 21 places with their variants (the eight flooded places have their own pictures), 8 people, the things, the dialogue trees, 26 beats, 47 rules (the two hidden clocks, the tide floors, the chain, the council outcomes, the climax and the five endings), 4 AI windows and `ai.json`. The pack already names the pictures, the sheets and the stands that the art of Task 6 supplies; without art the story plays with the painted fallback. `story.json` maps the three music cues to `audio/<id>.ogg`.

File: `ui/3d/aura-saga/v1/fantasy/story.json`

```json
{
  "v": 1,
  "id": "fantasy",
  "sourceLocale": "de",
  "start": {"place":"tam","beat":"prolog"},
  "meters": {
    "tide": {"min":0,"max":7,"start":0,"hud":"gauge"},
    "stunde": {"min":0,"max":200,"start":0,"hud":"hidden"},
    "sturmzeit": {"min":0,"max":60,"start":0,"hud":"hidden"},
    "naehe": {"min":0,"max":3,"start":0,"hud":"hidden"},
    "nachbarn": {"min":0,"max":3,"start":0,"hud":"hidden"}
  },
  "sets": {"flutworte":["licht","kind","schwelle","jahr","pfand","heim","eins"]},
  "items": ["haken","gabe"],
  "records": {"lir":["verstecken","rat","hochweide"],"deich":["streiten","sela","brannoch","schrein"]},
  "chapters": [
    {"id":"uebergabe","phases":["abend","nacht"]},
    {"id":"deich","phases":["morgen","ebbe"]},
    {"id":"sturm","phases":["sturmnacht","spitze"]}
  ],
  "verbs": {"warten":{"target":"none"},"singen":{"target":"none"}},
  "endings": ["alter_pakt","ewiger_deich","geteiltes_jahr","pfandkind","wilde_flut"],
  "look": {
    "palette": {"ink":"#1f3a3d","paper":"#efe6d0","accent":"#c8873a","shade":"#3f6f6a","glow":"#8fe3d6"},
    "type": "serif",
    "ornament": "wave"
  },
  "grades": {
    "abend": {"tint":"#e8a45c","mode":"multiply","amount":0.22,"vignette":0.3,"desat":0},
    "nacht": {"tint":"#1d3345","mode":"multiply","amount":0.5,"vignette":0.4,"desat":0.2},
    "sturm": {"tint":"#2b3a44","mode":"multiply","amount":0.55,"vignette":0.5,"desat":0.35},
    "unterwasser": {"tint":"#2a6a74","mode":"multiply","amount":0.45,"vignette":0.45,"desat":0.15}
  },
  "effects": {
    "dunst": {"type":"fog","density":0.3,"height":0.35,"speed":0.04,"layers":3,"color":"#c9d8d2"},
    "regen": {"type":"rain","density":0.65,"angle":16,"speed":1.4,"length":0.6,"color":"#a9c4cc","alpha":0.4},
    "funken": {"type":"embers","density":0.2,"rise":0.35,"originY":0.85,"color":"#ffb35a","glow":0.6},
    "kerze": {"type":"candle","x":0.3,"y":0.6,"radius":0.4,"warmth":"#ffb060","flicker":0.4}
  },
  "ambiences": {"wasser":"water","wind":"wind","haus":"room"},
  "synth": "calm",
  "music": {
    "schwellenlied": "audio/schwellenlied.ogg",
    "stillflut": "audio/stillflut.ogg",
    "gezeitengrund": "audio/gezeitengrund.ogg"
  },
  "sprites": {"lir_singt":{"sheet":"lir_singt","x":0.5,"y":0.88,"layer":1,"scale":1,"hit":{"kind":"person","id":"lir"}}}
}
```

File: `ui/3d/aura-saga/v1/fantasy/places.json`

```json
{
  "tam": {
    "image": "tam",
    "exits": {
      "down": {"to":"lampengang","when":{"any":[{"meter":"tide","lte":3},{"flag":"boot"}]}},
      "n": {"to":"rathalle"}
    },
    "things": [
      "schwellenbuch",
      "kerze",
      "wartstab",
      "herd_tam",
      {
        "id": "pfandzeichen",
        "when": {"all":[{"flag":"lir_verstecken"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]}
      }
    ],
    "people": [
      {"id":"tam"},
      {
        "id": "lir",
        "when": {"all":[{"flag":"lir_verstecken"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]}
      }
    ],
    "stand": {"tam":{"x":0.62,"y":0.8},"lir":{"x":0.3,"y":0.88}},
    "fx": ["kerze"],
    "ambience": "haus",
    "grade": "candle"
  },
  "lampengang": {
    "image": "lampengang",
    "exits": {
      "up": {"to":"tam"},
      "down": {"to":"schwellenhaus","when":{"any":[{"meter":"tide","lte":2},{"flag":"boot"}]}},
      "e": {"to":"markt","when":{"any":[{"meter":"tide","lte":4},{"flag":"boot"}]}}
    },
    "things": ["lampen"],
    "sprites": [
      {"sheet":"lampen","x":0.3,"y":0.45,"layer":0,"scale":1},
      {"sheet":"lampen","x":0.55,"y":0.45,"layer":0,"scale":1},
      {"sheet":"lampen","x":0.8,"y":0.45,"layer":0,"scale":1}
    ],
    "fx": ["funken"],
    "ambience": "haus",
    "variants": [
      {
        "id": "flut",
        "when": {"meter":"tide","gte":4},
        "text": true,
        "image": "lampengang_flut",
        "ambience": "wasser",
        "grade": "unterwasser",
        "sprites": [
          {"sheet":"fische","x":0.35,"y":0.8,"layer":1,"scale":1},
          {"sheet":"naar_umrisse","x":0.92,"y":0.62,"layer":0,"scale":1}
        ]
      }
    ]
  },
  "schwellenhaus": {
    "image": "schwellenhaus",
    "exits": {"up":{"to":"lampengang","when":{"any":[{"meter":"tide","lte":3},{"flag":"boot"}]}}},
    "things": [
      "schwellenstein",
      "herd",
      "feuerherd",
      "flutpforte",
      "tangnest",
      {"id":"pfandzeichen","when":{"all":[{"seen":"beat:fund"},{"not":{"record":"lir"}}]}}
    ],
    "people": [{"id":"lir","when":{"all":[{"seen":"beat:fund"},{"not":{"record":"lir"}}]}}],
    "stand": {"lir":{"x":0.42,"y":0.86}},
    "fx": ["funken"],
    "ambience": "haus",
    "grade": "candle",
    "variants": [
      {
        "id": "flut",
        "when": {"meter":"tide","gte":3},
        "text": true,
        "image": "schwellenhaus_flut",
        "ambience": "wasser",
        "grade": "unterwasser",
        "exits": {"up":{"to":"tam"}},
        "sprites": [
          {"sheet":"fische","x":0.35,"y":0.8,"layer":1,"scale":1},
          {"sheet":"naar_umrisse","x":0.9,"y":0.6,"layer":0,"scale":1}
        ]
      },
      {
        "id": "nass",
        "when": {"meter":"tide","gte":2},
        "text": true,
        "image": "schwellenhaus_nass",
        "ambience": "wasser",
        "sprites": [
          {"sheet":"fische","x":0.4,"y":0.9,"layer":1,"scale":1},
          {"sheet":"schilf","x":0.1,"y":0.9,"layer":0,"scale":1}
        ]
      }
    ]
  },
  "markt": {
    "image": "markt",
    "exits": {
      "w": {"to":"lampengang","when":{"any":[{"meter":"tide","lte":3},{"flag":"boot"}]}},
      "n": {"to":"brunnenplatz","when":{"any":[{"meter":"tide","lte":4},{"flag":"boot"}]}},
      "s": {"to":"gasse","when":{"any":[{"meter":"tide","lte":3},{"flag":"boot"}]}},
      "e": {"to":"aecker","when":{"any":[{"meter":"tide","lte":2},{"flag":"boot"}]}},
      "up": {"to":"rathalle"}
    },
    "things": ["pegelstab",{"id":"beschluss","when":{"not":{"chapter":"uebergabe"}}}],
    "fx": ["dunst"],
    "ambience": "wind",
    "variants": [
      {
        "id": "flut",
        "when": {"meter":"tide","gte":5},
        "text": true,
        "image": "markt_flut",
        "ambience": "wasser",
        "grade": "unterwasser",
        "sprites": [
          {"sheet":"fische","x":0.4,"y":0.8,"layer":1,"scale":1},
          {"sheet":"naar_umrisse","x":0.1,"y":0.6,"layer":0,"scale":1}
        ]
      },
      {
        "id": "nass",
        "when": {"meter":"tide","gte":3},
        "text": true,
        "image": "markt_nass",
        "ambience": "wasser",
        "sprites": [
          {"sheet":"fische","x":0.45,"y":0.9,"layer":1,"scale":1},
          {"sheet":"schilf","x":0.9,"y":0.9,"layer":0,"scale":1}
        ]
      }
    ]
  },
  "brunnenplatz": {
    "image": "brunnenplatz",
    "exits": {"s":{"to":"markt","when":{"any":[{"meter":"tide","lte":4},{"flag":"boot"}]}},"up":{"to":"rathalle"}},
    "things": ["brunnen"],
    "people": [{"id":"wenna","when":{"not":{"chapter":"sturm"}}}],
    "stand": {"wenna":{"x":0.78,"y":0.4}},
    "fx": ["dunst"],
    "ambience": "wind",
    "variants": [
      {
        "id": "flut",
        "when": {"meter":"tide","gte":5},
        "text": true,
        "image": "brunnenplatz_flut",
        "ambience": "wasser",
        "grade": "unterwasser",
        "sprites": [
          {"sheet":"fische","x":0.4,"y":0.82,"layer":1,"scale":1},
          {"sheet":"naar_umrisse","x":0.08,"y":0.6,"layer":0,"scale":1}
        ]
      }
    ]
  },
  "gasse": {
    "image": "gasse",
    "exits": {"n":{"to":"markt","when":{"any":[{"meter":"tide","lte":4},{"flag":"boot"}]}}},
    "things": ["salzglas"],
    "fx": ["dunst"],
    "ambience": "wind",
    "variants": [
      {
        "id": "flut",
        "when": {"meter":"tide","gte":4},
        "text": true,
        "image": "gasse_flut",
        "ambience": "wasser",
        "grade": "unterwasser",
        "exits": {"up":{"to":"rathalle"},"boat":{"to":"schrein","when":{"flag":"boot"}}},
        "sprites": [
          {"sheet":"fische","x":0.4,"y":0.8,"layer":1,"scale":1},
          {"sheet":"naar_umrisse","x":0.92,"y":0.62,"layer":0,"scale":1},
          {"sheet":"kahn","x":0.6,"y":0.78,"layer":1,"scale":1.2}
        ]
      },
      {
        "id": "nass",
        "when": {"meter":"tide","gte":3},
        "text": true,
        "ambience": "wasser",
        "sprites": [
          {"sheet":"fische","x":0.45,"y":0.9,"layer":1,"scale":1},
          {"sheet":"naar_umrisse","x":0.08,"y":0.7,"layer":0,"scale":1}
        ]
      }
    ]
  },
  "aecker": {
    "image": "aecker",
    "exits": {
      "w": {"to":"markt","when":{"any":[{"meter":"tide","lte":4},{"flag":"boot"}]}},
      "e": {"to":"furt","when":{"any":[{"meter":"tide","lte":2},{"flag":"boot"}]}}
    },
    "things": ["brutringe","tang"],
    "sprites": [
      {"sheet":"reiher","x":0.78,"y":0.68,"layer":0,"scale":1},
      {"sheet":"schilf","x":0.1,"y":0.9,"layer":0,"scale":1.2}
    ],
    "fx": ["dunst"],
    "ambience": "wind",
    "variants": [
      {
        "id": "flut",
        "when": {"meter":"tide","gte":3},
        "text": true,
        "image": "aecker_flut",
        "ambience": "wasser",
        "grade": "unterwasser",
        "exits": {"up":{"to":"muehle"}},
        "sprites": [
          {"sheet":"fische","x":0.4,"y":0.8,"layer":1,"scale":1},
          {"sheet":"naar_umrisse","x":0.9,"y":0.62,"layer":0,"scale":1}
        ]
      },
      {
        "id": "nass",
        "when": {"meter":"tide","gte":2},
        "text": true,
        "ambience": "wasser",
        "sprites": [
          {"sheet":"fische","x":0.45,"y":0.9,"layer":1,"scale":1},
          {"sheet":"schilf","x":0.1,"y":0.9,"layer":0,"scale":1.2}
        ]
      }
    ]
  },
  "furt": {
    "image": "furt",
    "exits": {
      "w": {"to":"aecker","when":{"any":[{"meter":"tide","lte":2},{"flag":"boot"}]}},
      "n": {"to":"muehle"},
      "in": {"to":"schuppen","when":{"any":[{"meter":"tide","lte":3},{"flag":"boot"}]}}
    },
    "things": ["furtsteine"],
    "sprites": [
      {"sheet":"schilf","x":0.12,"y":0.9,"layer":0,"scale":1.2},
      {"sheet":"reiher","x":0.7,"y":0.7,"layer":0,"scale":1}
    ],
    "fx": ["dunst"],
    "ambience": "wasser",
    "variants": [
      {
        "id": "flut",
        "when": {"meter":"tide","gte":3},
        "text": true,
        "image": "furt_flut",
        "ambience": "wasser",
        "grade": "unterwasser",
        "exits": {"up":{"to":"muehle"}},
        "sprites": [
          {"sheet":"fische","x":0.4,"y":0.8,"layer":1,"scale":1},
          {"sheet":"naar_umrisse","x":0.9,"y":0.62,"layer":0,"scale":1}
        ]
      }
    ]
  },
  "schuppen": {
    "image": "schuppen",
    "exits": {"out":{"to":"furt","when":{"any":[{"meter":"tide","lte":2},{"flag":"boot"}]}}},
    "things": ["kahn"],
    "people": [{"id":"brannoch","when":{"chapter":"uebergabe"}}],
    "stand": {"brannoch":{"x":0.4,"y":0.84}},
    "sprites": [{"sheet":"kahn","x":0.62,"y":0.78,"layer":0,"scale":1.3}],
    "ambience": "wasser",
    "variants": [
      {
        "id": "flut",
        "when": {"meter":"tide","gte":4},
        "text": true,
        "image": "schuppen_flut",
        "ambience": "wasser",
        "grade": "unterwasser",
        "exits": {"up":{"to":"muehle"}},
        "sprites": [
          {"sheet":"fische","x":0.35,"y":0.8,"layer":1,"scale":1},
          {"sheet":"naar_umrisse","x":0.92,"y":0.62,"layer":0,"scale":1},
          {"sheet":"kahn","x":0.58,"y":0.72,"layer":0,"scale":1.5}
        ]
      }
    ]
  },
  "muehle": {
    "image": "muehle",
    "exits": {
      "s": {"to":"furt","when":{"any":[{"meter":"tide","lte":2},{"flag":"boot"}]}},
      "n": {"to":"deich"},
      "up": {"to":"becken"}
    },
    "things": ["buecher","muehlrad"],
    "sprites": [{"sheet":"muehlrad","x":0.28,"y":0.82,"layer":0,"scale":1.6}],
    "fx": ["dunst"],
    "ambience": "wasser"
  },
  "becken": {
    "image": "becken",
    "exits": {"down":{"to":"muehle"}},
    "things": ["becken_mauer"],
    "ambience": "wind",
    "variants": [{"id":"bricht","when":{"chapter":"sturm"},"text":true}]
  },
  "rathalle": {
    "image": "rathalle",
    "exits": {
      "s": {"to":"tam"},
      "down": {"to":"markt","when":{"any":[{"meter":"tide","lte":4},{"flag":"boot"}]}},
      "n": {"to":"treckpfad"},
      "w": {"to":"werkstatt"},
      "e": {"to":"turm"}
    },
    "things": [
      "ratstisch",
      "herd_rathalle",
      {
        "id": "pfandzeichen",
        "when": {"all":[{"flag":"lir_rat"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]}
      }
    ],
    "people": [
      {"id":"odalys","when":{"not":{"chapter":"sturm"}}},
      {"id":"lir","when":{"all":[{"flag":"lir_rat"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]}}
    ],
    "stand": {"odalys":{"x":0.55,"y":0.82},"lir":{"x":0.3,"y":0.88}},
    "ambience": "haus",
    "grade": "candle"
  },
  "turm": {"image":"turm","exits":{"w":{"to":"rathalle"}},"things":["glocke","tafel"],"ambience":"wind"},
  "werkstatt": {
    "image": "werkstatt",
    "exits": {"e":{"to":"rathalle"},"w":{"to":"deich"}},
    "things": ["deichplan"],
    "people": [{"id":"sela","when":{"chapter":"uebergabe"}}],
    "stand": {"sela":{"x":0.55,"y":0.84}},
    "ambience": "haus",
    "grade": "candle"
  },
  "deich": {
    "image": "deich",
    "exits": {"e":{"to":"werkstatt"},"s":{"to":"muehle"},"down":{"to":"siel"},"n":{"to":"klippe"}},
    "people": [{"id":"sela","when":{"chapter":"deich"}},{"id":"brannoch","when":{"chapter":"deich"}}],
    "stand": {"sela":{"x":0.35,"y":0.84},"brannoch":{"x":0.65,"y":0.84}},
    "fx": ["dunst"],
    "ambience": "wind",
    "variants": [{"id":"sturm","when":{"chapter":"sturm"},"text":true}]
  },
  "siel": {
    "image": "siel",
    "exits": {"up":{"to":"deich"}},
    "things": ["schuetz","keile",{"id":"pfandzeichen","when":{"all":[{"chapter":"sturm"},{"not":{"flag":"lir_mit"}}]}}],
    "people": [
      {"id":"odalys","when":{"chapter":"sturm"}},
      {"id":"sela","when":{"chapter":"sturm"}},
      {"id":"brannoch","when":{"chapter":"sturm"}},
      {"id":"lir","when":{"all":[{"chapter":"sturm"},{"not":{"flag":"lir_mit"}}]}}
    ],
    "stand": {
      "odalys": {"x":0.2,"y":0.84},
      "sela": {"x":0.45,"y":0.86},
      "brannoch": {"x":0.7,"y":0.86},
      "lir": {"x":0.9,"y":0.9}
    },
    "ambience": "wasser",
    "variants": [{"id":"sturm","when":{"chapter":"sturm"},"text":true}]
  },
  "klippe": {
    "image": "klippe",
    "exits": {"s":{"to":"deich"}},
    "things": [{"id":"lichter","when":{"not":{"phase":"abend"}}}],
    "fx": ["dunst"],
    "ambience": "wind"
  },
  "treckpfad": {
    "image": "treckpfad",
    "exits": {"s":{"to":"rathalle"},"up":{"to":"lager"}},
    "things": ["grab"],
    "ambience": "wind"
  },
  "lager": {
    "image": "lager",
    "exits": {"down":{"to":"treckpfad"}},
    "things": [
      "feuer",
      "karren",
      {
        "id": "pfandzeichen",
        "when": {"all":[{"flag":"lir_hochweide"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]}
      }
    ],
    "people": [
      {"id":"gwyll"},
      {
        "id": "lir",
        "when": {"all":[{"flag":"lir_hochweide"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]}
      }
    ],
    "stand": {"gwyll":{"x":0.6,"y":0.84},"lir":{"x":0.3,"y":0.88}},
    "fx": ["funken"],
    "ambience": "wind"
  },
  "schrein": {
    "image": "schrein",
    "open": {"meter":"tide","gte":4},
    "exits": {
      "up": {"to":"gasse","when":{"any":[{"meter":"tide","lte":3},{"flag":"boot"}]}},
      "down": {"to":"grund","when":{"flag":"lir_mit"}}
    },
    "things": ["scheiben",{"id":"pfandzeichen","when":{"flag":"lir_mit"}}],
    "people": [{"id":"lir","when":{"flag":"lir_mit"}}],
    "stand": {"lir":{"x":0.5,"y":0.88}},
    "ambience": "wasser",
    "grade": "unterwasser",
    "variants": [{"id":"offen","when":{"flag":"lir_mit"},"text":true}]
  },
  "grund": {
    "image": "grund",
    "open": {"meter":"tide","gte":4},
    "exits": {"up":{"to":"schrein"}},
    "things": [{"id":"pfandzeichen","when":{"flag":"lir_mit"}}],
    "people": [{"id":"sprecherin","when":{"meter":"tide","gte":4}},{"id":"lir","when":{"flag":"lir_mit"}}],
    "stand": {"sprecherin":{"x":0.6,"y":0.7},"lir":{"x":0.3,"y":0.85}},
    "ambience": "wasser",
    "grade": "unterwasser"
  }
}
```

File: `ui/3d/aura-saga/v1/fantasy/things.json`

```json
{
  "schwellenbuch": {
    "verbs": {
      "look": [
        {"when":{"inSet":"flutworte","id":"kind"},"do":[{"set":"eintrag_erkannt"}],"say":"erkannt"},
        {"say":"default"}
      ]
    }
  },
  "kerze": {"verbs":{}},
  "wartstab": {"verbs":{}},
  "lampen": {
    "verbs": {
      "look": [{"when":{"flag":"lampen_an"},"say":"an"},{"say":"default"}],
      "use": [
        {
          "with": "haken",
          "when": {"not":{"flag":"lampen_an"}},
          "do": [{"set":"lampen_an"},{"journal":"lampen_an"}],
          "say": "anzuenden"
        },
        {"with":"haken","say":"schon"},
        {"say":"ohne"}
      ]
    }
  },
  "schwellenstein": {
    "verbs": {
      "look": [
        {
          "when": {"inSet":"flutworte","id":"licht"},
          "do": [{"learn":{"set":"flutworte","id":"schwelle"}}],
          "say": "schwelle"
        },
        {"say":"default"}
      ],
      "use": [
        {
          "with": "gabe",
          "when": {"not":{"flag":"gabe_gelegt"}},
          "do": [{"take":"gabe"},{"set":"gabe_gelegt"},{"set":"fund_ausloeser"},{"journal":"gabe_gelegt"}],
          "say": "legen"
        }
      ]
    }
  },
  "herd": {
    "verbs": {
      "use": [
        {
          "when": {"all":[{"seen":"beat:fund"},{"not":{"record":"lir"}},{"not":{"flag":"herd_warm"}}]},
          "do": [{"set":"herd_warm"},{"add":{"naehe":1}}],
          "say": "waermen"
        },
        {"when":{"flag":"herd_warm"},"say":"warm"},
        {"say":"default"}
      ]
    }
  },
  "herd_tam": {
    "verbs": {
      "use": [
        {
          "when": {
            "all": [
              {"all":[{"flag":"lir_verstecken"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]},
              {"not":{"flag":"herd_warm"}}
            ]
          },
          "do": [{"set":"herd_warm"},{"add":{"naehe":1}}],
          "say": "waermen"
        },
        {
          "when": {
            "all": [
              {"all":[{"flag":"lir_verstecken"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]},
              {"flag":"herd_warm"}
            ]
          },
          "say": "warm"
        },
        {"say":"default"}
      ]
    }
  },
  "herd_rathalle": {
    "verbs": {
      "use": [
        {
          "when": {
            "all": [
              {"all":[{"flag":"lir_rat"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]},
              {"not":{"flag":"herd_warm"}}
            ]
          },
          "do": [{"set":"herd_warm"},{"add":{"naehe":1}}],
          "say": "waermen"
        },
        {
          "when": {
            "all": [
              {"all":[{"flag":"lir_rat"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]},
              {"flag":"herd_warm"}
            ]
          },
          "say": "warm"
        },
        {"say":"default"}
      ]
    }
  },
  "feuerherd": {"verbs":{}},
  "flutpforte": {"verbs":{}},
  "tangnest": {
    "verbs": {
      "look": [
        {
          "when": {"all":[{"not":{"flag":"fund_ausloeser"}},{"not":{"seen":"beat:fund_tuer"}}]},
          "do": [{"set":"fund_ausloeser"}],
          "say": "default"
        },
        {"say":"leer"}
      ]
    }
  },
  "pfandzeichen": {"verbs":{"look":[{"do":[{"set":"pfandzeichen_gesehen"}],"say":"default"}]}},
  "pegelstab": {"verbs":{"look":[{"do":[{"set":"pegel_kerben"}],"say":"default"}]}},
  "beschluss": {"verbs":{}},
  "brunnen": {"verbs":{}},
  "salzglas": {"verbs":{"look":[{"do":[{"learn":{"set":"flutworte","id":"jahr"}}],"say":"default"}]}},
  "brutringe": {"verbs":{}},
  "tang": {"verbs":{}},
  "furtsteine": {"verbs":{}},
  "kahn": {"verbs":{"use":[{"when":{"flag":"boot"},"say":"default"},{"say":"fremd"}]}},
  "buecher": {
    "verbs": {
      "look": [{"when":{"flag":"buecher_verstanden"},"say":"klar"},{"do":[{"set":"buecher_gelesen"}],"say":"default"}]
    }
  },
  "muehlrad": {"verbs":{}},
  "becken_mauer": {"verbs":{"look":[{"do":[{"set":"salzlinie"}],"say":"default"}]}},
  "ratstisch": {"verbs":{}},
  "glocke": {
    "verbs": {
      "use": [
        {"when":{"all":[{"chapter":"sturm"},{"meter":"tide","gte":7}]},"say":"spaet"},
        {"when":{"all":[{"chapter":"sturm"},{"flag":"gewarnt"}]},"say":"schon"},
        {"when":{"chapter":"sturm"},"do":[{"set":"gewarnt"}],"say":"laeuten"}
      ]
    }
  },
  "tafel": {
    "verbs": {
      "look": [
        {
          "when": {"all":[{"flag":"pfandzeichen_gesehen"},{"inSet":"flutworte","id":"kind"}]},
          "do": [{"learn":{"set":"flutworte","id":"pfand"}},{"set":"pfandrecht"},{"journal":"beweis_pfand"}],
          "say": "pfand"
        },
        {"say":"default"}
      ]
    }
  },
  "deichplan": {"verbs":{}},
  "schuetz": {
    "verbs": {"use":[{"when":{"meter":"tide","lte":5},"say":"noch"},{"do":[{"set":"siel_gerufen"}],"say":"jetzt"}]}
  },
  "keile": {"verbs":{}},
  "lichter": {"verbs":{}},
  "grab": {"verbs":{"look":[{"do":[{"set":"grab_datum"}],"say":"default"}]}},
  "feuer": {"verbs":{}},
  "karren": {"verbs":{}},
  "scheiben": {
    "verbs": {"look":[{"do":[{"learn":{"set":"flutworte","id":"eins"}},{"set":"schrein_gelesen"}],"say":"default"}]}
  },
  "warten": {"verbs":{"warten":[{"when":{"chapter":"sturm"},"say":"sturm"},{"say":"default"}]}},
  "singen": {
    "verbs": {
      "singen": [
        {
          "when": {
            "all": [{"at":"klippe"},{"inSet":"flutworte","id":"licht"},{"not":{"inSet":"flutworte","id":"heim"}}]
          },
          "do": [{"learn":{"set":"flutworte","id":"heim"}}],
          "say": "klippe"
        },
        {"when":{"all":[{"at":"klippe"},{"inSet":"flutworte","id":"licht"}]},"say":"klippe_wieder"},
        {
          "when": {
            "all": [
              {"inSet":"flutworte","id":"licht"},
              {"not":{"flag":"gesungen"}},
              {
                "any": [
                  {"all":[{"at":"schwellenhaus"},{"all":[{"seen":"beat:fund"},{"not":{"record":"lir"}}]}]},
                  {
                    "all": [
                      {"at":"tam"},
                      {
                        "all": [{"flag":"lir_verstecken"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]
                      }
                    ]
                  },
                  {
                    "all": [
                      {"at":"rathalle"},
                      {"all":[{"flag":"lir_rat"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]}
                    ]
                  },
                  {
                    "all": [
                      {"at":"lager"},
                      {
                        "all": [{"flag":"lir_hochweide"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]
                      }
                    ]
                  },
                  {"all":[{"at":"siel"},{"all":[{"chapter":"sturm"},{"not":{"flag":"lir_mit"}}]}]},
                  {"all":[{"at":"schrein"},{"flag":"lir_mit"}]},
                  {"all":[{"at":"grund"},{"flag":"lir_mit"}]}
                ]
              }
            ]
          },
          "do": [{"set":"gesungen"},{"add":{"naehe":1}}],
          "say": "lir"
        },
        {"when":{"inSet":"flutworte","id":"licht"},"say":"default"}
      ]
    }
  }
}
```

File: `ui/3d/aura-saga/v1/fantasy/people.json`

```json
{
  "tam": {"dialogue":"tam","ai":"tam","sheet":"tam"},
  "lir": {"dialogue":"lir","sheet":"lir"},
  "odalys": {"dialogue":"odalys","ai":"odalys","sheet":"odalys"},
  "sela": {"dialogue":"sela","ai":"sela","sheet":"sela"},
  "brannoch": {"dialogue":"brannoch","ai":"brannoch","sheet":"brannoch"},
  "gwyll": {"dialogue":"gwyll","ai":"gwyll","sheet":"gwyll"},
  "wenna": {"dialogue":"wenna","ai":"wenna","sheet":"wenna"},
  "sprecherin": {"dialogue":"sprecherin","sheet":"sprecherin"}
}
```

File: `ui/3d/aura-saga/v1/fantasy/dialogue.json`

```json
{
  "tam": {
    "greet": [
      {
        "when": {"all":[{"flag":"lir_verstecken"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]},
        "say": "lir"
      },
      {"when":{"seen":"topic:tam.tabu"},"say":"wieder"},
      {"say":"default"}
    ],
    "topics": [
      {"id":"tabu","once":true,"lines":2},
      {
        "id": "eintrag",
        "when": {"all":[{"flag":"eintrag_erkannt"},{"not":{"flag":"gestaendnis"}}]},
        "once": true,
        "lines": 3,
        "do": [{"set":"gestaendnis"}]
      },
      {
        "id": "gestaendnis",
        "when": {"all":[{"flag":"lir_verstecken"},{"not":{"flag":"gestaendnis"}},{"not":{"flag":"lir_mit"}}]},
        "once": true,
        "lines": 3,
        "do": [{"set":"gestaendnis"}]
      }
    ]
  },
  "lir": {
    "topics": [
      {"id":"lampe","when":{"has":"haken"},"once":true,"lines":0,"do":[{"beat":"lir_lampe"}]},
      {"id":"zeichnung","once":true,"lines":0,"do":[{"beat":"lir_zeichnung"}]},
      {"id":"zeichen","once":true,"lines":0,"do":[{"beat":"lir_zeichen"}]},
      {"id":"meer","when":{"chapter":"sturm"},"once":true,"lines":0,"do":[{"beat":"lir_meer"}]},
      {
        "id": "mitkommen",
        "when": {"all":[{"chapter":"sturm"},{"flag":"boot"},{"meter":"naehe","gte":1},{"not":{"flag":"lir_mit"}}]},
        "once": true,
        "lines": 0,
        "do": [{"beat":"lir_mitkommen"}]
      }
    ]
  },
  "odalys": {
    "greet": [
      {"when":{"all":[{"chapter":"sturm"},{"flag":"sabotiert"}]},"say":"verraten"},
      {"when":{"chapter":"sturm"},"say":"sturm"},
      {"when":{"seen":"topic:odalys.deich"},"say":"wieder"},
      {"say":"default"}
    ],
    "topics": [
      {"id":"deich","when":{"not":{"chapter":"sturm"}},"once":true,"lines":2},
      {"id":"lir","when":{"all":[{"flag":"lir_rat"},{"not":{"chapter":"sturm"}}]},"once":true,"lines":2},
      {
        "id": "rat",
        "when": {"all":[{"seen":"beat:beschluss"},{"chapter":"deich"},{"not":{"seen":"beat:ebbe"}}]},
        "lines": 1,
        "do": [{"set":"ebbe_ruf"}]
      },
      {
        "id": "beweise",
        "when": {
          "all": [
            {"chapter":"sturm"},
            {"not":{"flag":"sabotiert"}},
            {"not":{"flag":"odalys_ueberzeugt"}},
            {
              "any": [
                {"all":[{"flag":"buecher_verstanden"},{"flag":"beweis_frueh"},{"flag":"pfandrecht"}]},
                {
                  "all": [
                    {"flag":"lir_rat"},
                    {
                      "any": [
                        {"all":[{"flag":"buecher_verstanden"},{"flag":"beweis_frueh"}]},
                        {"all":[{"flag":"buecher_verstanden"},{"flag":"pfandrecht"}]},
                        {"all":[{"flag":"beweis_frueh"},{"flag":"pfandrecht"}]}
                      ]
                    }
                  ]
                }
              ]
            }
          ]
        },
        "once": true,
        "lines": 2,
        "do": [{"set":"odalys_ueberzeugt"}]
      },
      {
        "id": "beweise_duenn",
        "when": {
          "all": [
            {"chapter":"sturm"},
            {"not":{"flag":"sabotiert"}},
            {"not":{"flag":"odalys_ueberzeugt"}},
            {
              "not": {
                "any": [
                  {"all":[{"flag":"buecher_verstanden"},{"flag":"beweis_frueh"},{"flag":"pfandrecht"}]},
                  {
                    "all": [
                      {"flag":"lir_rat"},
                      {
                        "any": [
                          {"all":[{"flag":"buecher_verstanden"},{"flag":"beweis_frueh"}]},
                          {"all":[{"flag":"buecher_verstanden"},{"flag":"pfandrecht"}]},
                          {"all":[{"flag":"beweis_frueh"},{"flag":"pfandrecht"}]}
                        ]
                      }
                    ]
                  }
                ]
              }
            }
          ]
        },
        "once": true,
        "lines": 2
      },
      {"id":"verrat","when":{"all":[{"chapter":"sturm"},{"flag":"sabotiert"}]},"once":true,"lines":2}
    ]
  },
  "sela": {
    "greet": [
      {"when":{"chapter":"sturm"},"say":"sturm"},
      {"when":{"seen":"topic:sela.lir"},"say":"wieder"},
      {"say":"default"}
    ],
    "topics": [
      {"id":"buecher","when":{"flag":"buecher_gelesen"},"once":true,"lines":2,"do":[{"set":"sela_buecher"}]},
      {
        "id": "lir",
        "when": {"all":[{"any":[{"seen":"beat:fund"},{"seen":"beat:fund_tuer"}]},{"record":"lir"}]},
        "once": true,
        "lines": 2
      },
      {"id":"siel","when":{"seen":"topic:sela.lir"},"once":true,"lines":2,"do":[{"set":"sela_weiss"}]},
      {"id":"nacht","when":{"chapter":"sturm"},"once":true,"lines":2}
    ]
  },
  "brannoch": {
    "greet": [{"when":{"chapter":"sturm"},"say":"sturm"},{"say":"default"}],
    "topics": [
      {"id":"steine","once":true,"lines":2},
      {
        "id": "kahn",
        "when": {"all":[{"any":[{"seen":"beat:fund"},{"seen":"beat:fund_tuer"}]},{"not":{"flag":"boot"}}]},
        "once": true,
        "lines": 2,
        "do": [{"set":"boot"}]
      },
      {"id":"naar","when":{"flag":"boot"},"once":true,"lines":2,"do":[{"set":"brannoch_bereit"}]},
      {
        "id": "verdacht",
        "when": {"all":[{"chapter":"sturm"},{"flag":"brannoch_verdacht"}]},
        "once": true,
        "lines": 2
      }
    ]
  },
  "gwyll": {
    "greet": [{"say":"default"}],
    "topics": [
      {"id":"paktlied","once":true,"lines":2},
      {"id":"treck","once":true,"lines":2},
      {"id":"lir","when":{"flag":"lir_hochweide"},"once":true,"lines":2},
      {
        "id": "warnen",
        "when": {"all":[{"chapter":"sturm"},{"meter":"tide","lte":6},{"not":{"flag":"gewarnt"}}]},
        "lines": 2,
        "do": [{"set":"gewarnt"}]
      },
      {
        "id": "zu_spaet",
        "when": {"all":[{"chapter":"sturm"},{"meter":"tide","gte":7},{"not":{"flag":"gewarnt"}}]},
        "once": true,
        "lines": 2
      }
    ]
  },
  "wenna": {
    "greet": [{"say":"default"}],
    "topics": [
      {"id":"gabe","once":true,"lines":2,"do":[{"give":"gabe"}]},
      {"id":"bleiben","once":true,"lines":2,"do":[{"set":"wenna_gesprochen"}]},
      {"id":"treck","once":true,"lines":2,"do":[{"set":"wenna_gesprochen"}]}
    ]
  },
  "sprecherin": {"greet":[{"when":{"seen":"beat:sprecherin_2"},"say":"wieder"},{"say":"default"}],"topics":[]}
}
```

File: `ui/3d/aura-saga/v1/fantasy/beats.json`

```json
{
  "prolog": {
    "lines": 3,
    "scene": {"image":"prolog","music":"schwellenlied"},
    "do": [{"give":"haken"},{"cue":{"kind":"grade","id":"abend"}}]
  },
  "fund": {"lines":3,"do":[{"advance":"phase"},{"cue":{"kind":"grade","id":"nacht"}}]},
  "fund_tuer": {
    "lines": 3,
    "do": [{"advance":"phase"},{"cue":{"kind":"grade","id":"nacht"}}],
    "choices": [
      {
        "id": "verstecken",
        "do": [{"record":{"entry":"lir","variant":"verstecken"}},{"set":"lir_verstecken"},{"move":"tam"}]
      },
      {
        "id": "rat",
        "do": [
          {"record":{"entry":"lir","variant":"rat"}},
          {"set":"lir_rat"},
          {"set":"dorf_weiss"},
          {"move":"rathalle"}
        ]
      },
      {
        "id": "hochweide",
        "do": [
          {"record":{"entry":"lir","variant":"hochweide"}},
          {"set":"lir_hochweide"},
          {"set":"trek_bereit"},
          {"add":{"stunde":6}},
          {"move":"lager"}
        ]
      }
    ]
  },
  "wohin_lampe": {
    "lines": 2,
    "choices": [
      {
        "id": "verstecken",
        "do": [{"record":{"entry":"lir","variant":"verstecken"}},{"set":"lir_verstecken"},{"move":"tam"}]
      },
      {
        "id": "rat",
        "do": [
          {"record":{"entry":"lir","variant":"rat"}},
          {"set":"lir_rat"},
          {"set":"dorf_weiss"},
          {"move":"rathalle"}
        ]
      },
      {
        "id": "hochweide",
        "do": [
          {"record":{"entry":"lir","variant":"hochweide"}},
          {"set":"lir_hochweide"},
          {"set":"trek_bereit"},
          {"add":{"stunde":6}},
          {"move":"lager"}
        ]
      }
    ]
  },
  "wohin_wasser": {
    "lines": 2,
    "choices": [
      {
        "id": "verstecken",
        "do": [{"record":{"entry":"lir","variant":"verstecken"}},{"set":"lir_verstecken"},{"move":"tam"}]
      },
      {
        "id": "rat",
        "do": [
          {"record":{"entry":"lir","variant":"rat"}},
          {"set":"lir_rat"},
          {"set":"dorf_weiss"},
          {"move":"rathalle"}
        ]
      },
      {
        "id": "hochweide",
        "do": [
          {"record":{"entry":"lir","variant":"hochweide"}},
          {"set":"lir_hochweide"},
          {"set":"trek_bereit"},
          {"add":{"stunde":6}},
          {"move":"lager"}
        ]
      }
    ]
  },
  "lir_lampe": {"lines":2,"do":[{"learn":{"set":"flutworte","id":"licht"}}]},
  "lir_zeichnung": {"lines":2,"do":[{"learn":{"set":"flutworte","id":"kind"}}]},
  "lir_zeichen": {"lines":2,"do":[{"set":"pfandzeichen_gesehen"}]},
  "lir_meer": {"lines":2,"do":[{"learn":{"set":"flutworte","id":"heim"}}]},
  "lir_mitkommen": {"lines":2,"do":[{"set":"lir_mit"},{"move":"schrein"}]},
  "beschluss": {
    "lines": 2,
    "do": [{"advance":"phase"},{"cue":{"kind":"music","id":"stillflut"}},{"cue":{"kind":"grade","id":"none"}}]
  },
  "ebbe": {
    "lines": 3,
    "scene": {"image":"siel"},
    "do": [{"advance":"phase"}],
    "choices": [
      {
        "id": "streiten",
        "do": [{"record":{"entry":"deich","variant":"streiten"}},{"set":"rat_streit"},{"move":"rathalle"}]
      },
      {
        "id": "sela",
        "when": {"flag":"sela_weiss"},
        "do": [
          {"record":{"entry":"deich","variant":"sela"}},
          {"set":"deich_offen"},
          {"set":"sabotiert"},
          {"set":"sela_verrat"},
          {"move":"siel"}
        ]
      },
      {
        "id": "brannoch",
        "when": {"flag":"brannoch_bereit"},
        "do": [
          {"record":{"entry":"deich","variant":"brannoch"}},
          {"set":"deich_offen"},
          {"set":"sabotiert"},
          {"set":"brannoch_verdacht"},
          {"move":"siel"}
        ]
      },
      {
        "id": "schrein",
        "when": {"all":[{"flag":"boot"},{"inSet":"flutworte","id":"jahr"},{"meter":"naehe","gte":1}]},
        "do": [
          {"record":{"entry":"deich","variant":"schrein"}},
          {"set":"deich_zu"},
          {"set":"lir_mit"},
          {"move":"schrein"}
        ]
      }
    ]
  },
  "rat_offen": {"lines":2,"do":[{"set":"deich_offen"},{"set":"odalys_ueberzeugt"}]},
  "rat_aufschub": {"lines":2,"do":[{"set":"deich_halb"}]},
  "rat_zu": {"lines":2,"do":[{"set":"deich_zu"}]},
  "sturm": {
    "lines": 3,
    "do": [
      {"advance":"phase"},
      {"cue":{"kind":"grade","id":"sturm"}},
      {"cue":{"kind":"fx","id":"regen"}},
      {"cue":{"kind":"music","id":"stillflut"}}
    ]
  },
  "sturm_unten": {
    "lines": 3,
    "do": [
      {"advance":"phase"},
      {"cue":{"kind":"grade","id":"sturm"}},
      {"cue":{"kind":"fx","id":"regen"}},
      {"cue":{"kind":"music","id":"stillflut"}}
    ]
  },
  "ruf": {"lines":1},
  "sprecherin_1": {"lines":3,"choices":[{"id":"lauschen","do":[{"beat":"sprecherin_2"}]}]},
  "sprecherin_2": {"lines":3,"do":[{"set":"sprecherin"},{"clear":"lir_mit"}]},
  "siel_offen": {
    "lines": 3,
    "choices": [
      {
        "id": "pakt",
        "do": [{"set":"ende"},{"set":"wahl_alter_pakt"},{"cue":{"kind":"music","id":"schwellenlied"}}]
      },
      {
        "id": "halten",
        "when": {"not":{"flag":"sabotiert"}},
        "do": [{"set":"ende"},{"set":"wahl_ewiger_deich"},{"cue":{"kind":"music","id":"stillflut"}}]
      },
      {
        "id": "pfand",
        "when": {"all":[{"flag":"pfandrecht"},{"meter":"naehe","gte":2}]},
        "do": [{"set":"ende"},{"set":"wahl_pfandkind"},{"cue":{"kind":"music","id":"gezeitengrund"}}]
      },
      {
        "id": "tor",
        "when": {
          "all": [
            {"flag":"odalys_ueberzeugt"},
            {"flag":"sprecherin"},
            {
              "all": [
                {"inSet":"flutworte","id":"licht"},
                {"inSet":"flutworte","id":"kind"},
                {"inSet":"flutworte","id":"schwelle"},
                {"inSet":"flutworte","id":"jahr"},
                {"inSet":"flutworte","id":"pfand"},
                {"inSet":"flutworte","id":"heim"},
                {"inSet":"flutworte","id":"eins"}
              ]
            }
          ]
        },
        "do": [{"set":"ende"},{"set":"wahl_geteiltes_jahr"},{"cue":{"kind":"music","id":"gezeitengrund"}}]
      }
    ]
  },
  "siel_zu": {
    "lines": 3,
    "choices": [
      {
        "id": "halten",
        "do": [{"set":"ende"},{"set":"wahl_ewiger_deich"},{"cue":{"kind":"music","id":"stillflut"}}]
      },
      {
        "id": "oeffnen",
        "when": {"any":[{"flag":"sela_weiss"},{"flag":"brannoch_bereit"},{"flag":"odalys_ueberzeugt"}]},
        "do": [{"set":"ende"},{"set":"wahl_alter_pakt"},{"cue":{"kind":"music","id":"schwellenlied"}}]
      },
      {
        "id": "pfand",
        "when": {
          "all": [
            {"any":[{"flag":"sela_weiss"},{"flag":"brannoch_bereit"},{"flag":"odalys_ueberzeugt"}]},
            {"flag":"pfandrecht"},
            {"meter":"naehe","gte":2}
          ]
        },
        "do": [{"set":"ende"},{"set":"wahl_pfandkind"},{"cue":{"kind":"music","id":"gezeitengrund"}}]
      },
      {
        "id": "tor",
        "when": {
          "all": [
            {"flag":"odalys_ueberzeugt"},
            {"flag":"sprecherin"},
            {
              "all": [
                {"inSet":"flutworte","id":"licht"},
                {"inSet":"flutworte","id":"kind"},
                {"inSet":"flutworte","id":"schwelle"},
                {"inSet":"flutworte","id":"jahr"},
                {"inSet":"flutworte","id":"pfand"},
                {"inSet":"flutworte","id":"heim"},
                {"inSet":"flutworte","id":"eins"}
              ]
            }
          ]
        },
        "do": [{"set":"ende"},{"set":"wahl_geteiltes_jahr"},{"cue":{"kind":"music","id":"gezeitengrund"}}]
      }
    ]
  },
  "siel_halb": {
    "lines": 3,
    "choices": [
      {
        "id": "oeffnen",
        "do": [{"set":"ende"},{"set":"wahl_alter_pakt"},{"cue":{"kind":"music","id":"schwellenlied"}}]
      },
      {
        "id": "halten",
        "do": [{"set":"ende"},{"set":"wahl_ewiger_deich"},{"cue":{"kind":"music","id":"stillflut"}}]
      },
      {
        "id": "pfand",
        "when": {"all":[{"flag":"pfandrecht"},{"meter":"naehe","gte":2}]},
        "do": [{"set":"ende"},{"set":"wahl_pfandkind"},{"cue":{"kind":"music","id":"gezeitengrund"}}]
      },
      {
        "id": "tor",
        "when": {
          "all": [
            {"flag":"odalys_ueberzeugt"},
            {"flag":"sprecherin"},
            {
              "all": [
                {"inSet":"flutworte","id":"licht"},
                {"inSet":"flutworte","id":"kind"},
                {"inSet":"flutworte","id":"schwelle"},
                {"inSet":"flutworte","id":"jahr"},
                {"inSet":"flutworte","id":"pfand"},
                {"inSet":"flutworte","id":"heim"},
                {"inSet":"flutworte","id":"eins"}
              ]
            }
          ]
        },
        "do": [{"set":"ende"},{"set":"wahl_geteiltes_jahr"},{"cue":{"kind":"music","id":"gezeitengrund"}}]
      }
    ]
  },
  "siel_lichter": {"lines":1},
  "trek_gerettet": {"lines":3},
  "trek_verloren": {"lines":3}
}
```

File: `ui/3d/aura-saga/v1/fantasy/rules.json`

```json
[
  {"id":"zeit","when":{"not":{"flag":"ende"}},"do":[{"add":{"stunde":1}}],"once":false},
  {
    "id": "sturmuhr",
    "when": {"all":[{"chapter":"sturm"},{"not":{"flag":"ende"}}]},
    "do": [{"add":{"sturmzeit":1}}],
    "once": false
  },
  {
    "id": "pegel1",
    "when": {"all":[{"meter":"stunde","gte":14},{"meter":"tide","lte":0}]},
    "do": [{"setMeter":{"tide":1}}]
  },
  {
    "id": "pegel1_fund",
    "when": {"all":[{"any":[{"seen":"beat:fund"},{"seen":"beat:fund_tuer"}]},{"meter":"tide","lte":0}]},
    "do": [{"setMeter":{"tide":1}}]
  },
  {
    "id": "pegel2",
    "when": {"all":[{"meter":"stunde","gte":28},{"meter":"tide","lte":1}]},
    "do": [{"setMeter":{"tide":2}}]
  },
  {
    "id": "pegel3",
    "when": {"all":[{"meter":"stunde","gte":42},{"meter":"tide","lte":2}]},
    "do": [{"setMeter":{"tide":3}}]
  },
  {
    "id": "beweis_becken",
    "when": {
      "all": [
        {"flag":"buecher_gelesen"},
        {"any":[{"flag":"salzlinie"},{"flag":"pegel_kerben"},{"flag":"sela_buecher"}]}
      ]
    },
    "do": [{"set":"buecher_verstanden"},{"journal":"beweis_becken"}]
  },
  {
    "id": "beweis_frueh",
    "when": {"any":[{"flag":"gestaendnis"},{"all":[{"flag":"grab_datum"},{"flag":"buecher_verstanden"}]}]},
    "do": [{"set":"beweis_frueh"},{"journal":"beweis_frueh"}]
  },
  {
    "id": "fund",
    "when": {"all":[{"flag":"fund_ausloeser"},{"not":{"seen":"beat:fund_tuer"}},{"not":{"flag":"ende"}}]},
    "do": [{"beat":"fund"}]
  },
  {
    "id": "fund_tuer",
    "when": {
      "all": [
        {"not":{"flag":"fund_ausloeser"}},
        {"meter":"stunde","gte":22},
        {"not":{"seen":"beat:fund"}},
        {"not":{"flag":"ende"}}
      ]
    },
    "do": [{"beat":"fund_tuer"}]
  },
  {
    "id": "wohin_lampe",
    "when": {
      "all": [{"seen":"beat:fund"},{"not":{"record":"lir"}},{"not":{"at":"schwellenhaus"}},{"not":{"flag":"ende"}}]
    },
    "do": [{"beat":"wohin_lampe"}]
  },
  {
    "id": "wohin_wasser",
    "when": {
      "all": [
        {"seen":"beat:fund"},
        {"not":{"record":"lir"}},
        {"at":"schwellenhaus"},
        {"meter":"tide","gte":2},
        {"not":{"flag":"ende"}}
      ]
    },
    "do": [{"beat":"wohin_wasser"}]
  },
  {
    "id": "beschluss",
    "when": {"all":[{"record":"lir"},{"meter":"tide","gte":3},{"chapter":"uebergabe"},{"not":{"flag":"ende"}}]},
    "do": [{"beat":"beschluss"}]
  },
  {
    "id": "ebbe",
    "when": {
      "all": [
        {"seen":"beat:beschluss"},
        {"any":[{"flag":"ebbe_ruf"},{"meter":"stunde","gte":70}]},
        {"not":{"flag":"ende"}}
      ]
    },
    "do": [{"beat":"ebbe"}]
  },
  {
    "id": "pegel4",
    "when": {"all":[{"seen":"beat:ebbe"},{"meter":"tide","lte":3}]},
    "do": [{"setMeter":{"tide":4}}]
  },
  {
    "id": "rat_offen",
    "when": {
      "all": [
        {"flag":"rat_streit"},
        {"not":{"flag":"rat_fertig"}},
        {"all":[{"flag":"buecher_verstanden"},{"flag":"beweis_frueh"},{"flag":"pfandrecht"}]},
        {"not":{"flag":"lir_rat"}}
      ]
    },
    "do": [{"set":"rat_fertig"},{"beat":"rat_offen"}]
  },
  {
    "id": "rat_aufschub",
    "when": {
      "all": [
        {"flag":"rat_streit"},
        {"not":{"flag":"rat_fertig"}},
        {
          "any": [
            {"all":[{"flag":"buecher_verstanden"},{"flag":"beweis_frueh"}]},
            {"all":[{"flag":"buecher_verstanden"},{"flag":"pfandrecht"}]},
            {"all":[{"flag":"beweis_frueh"},{"flag":"pfandrecht"}]}
          ]
        }
      ]
    },
    "do": [{"set":"rat_fertig"},{"beat":"rat_aufschub"}]
  },
  {
    "id": "rat_zu",
    "when": {"all":[{"flag":"rat_streit"},{"not":{"flag":"rat_fertig"}}]},
    "do": [{"set":"rat_fertig"},{"beat":"rat_zu"}]
  },
  {
    "id": "sturm",
    "when": {
      "all": [
        {"seen":"beat:ebbe"},
        {"any":[{"flag":"deich_offen"},{"flag":"deich_halb"},{"flag":"deich_zu"}]},
        {"not":{"flag":"lir_mit"}},
        {"not":{"seen":"beat:sturm_unten"}},
        {"not":{"flag":"ende"}}
      ]
    },
    "do": [{"beat":"sturm"}]
  },
  {
    "id": "sturm_unten",
    "when": {
      "all": [
        {"seen":"beat:ebbe"},
        {"any":[{"flag":"deich_offen"},{"flag":"deich_halb"},{"flag":"deich_zu"}]},
        {"flag":"lir_mit"},
        {"not":{"seen":"beat:sturm"}},
        {"not":{"flag":"ende"}}
      ]
    },
    "do": [{"beat":"sturm_unten"}]
  },
  {
    "id": "pegel5",
    "when": {"all":[{"any":[{"seen":"beat:sturm"},{"seen":"beat:sturm_unten"}]},{"meter":"tide","lte":4}]},
    "do": [{"setMeter":{"tide":5}}]
  },
  {
    "id": "pegel6",
    "when": {"all":[{"chapter":"sturm"},{"meter":"sturmzeit","gte":15},{"meter":"tide","lte":5}]},
    "do": [{"setMeter":{"tide":6}}]
  },
  {
    "id": "ruf",
    "when": {"all":[{"chapter":"sturm"},{"meter":"tide","gte":6},{"not":{"flag":"ende"}}]},
    "do": [{"beat":"ruf"}]
  },
  {
    "id": "pegel7",
    "when": {
      "all": [{"chapter":"sturm"},{"phase":"sturmnacht"},{"meter":"sturmzeit","gte":28},{"meter":"tide","lte":6}]
    },
    "do": [{"setMeter":{"tide":7}},{"advance":"phase"}]
  },
  {
    "id": "sprecherin_start",
    "when": {"all":[{"at":"grund"},{"flag":"lir_mit"},{"not":{"seen":"beat:sprecherin_1"}},{"not":{"flag":"ende"}}]},
    "do": [{"beat":"sprecherin_1"}]
  },
  {
    "id": "lir_voraus",
    "when": {"all":[{"chapter":"sturm"},{"flag":"lir_mit"},{"at":"siel"}]},
    "do": [{"clear":"lir_mit"}]
  },
  {
    "id": "siel_lichter",
    "when": {
      "all": [
        {"at":"siel"},
        {"flag":"sprecherin"},
        {"any":[{"flag":"siel_gerufen"},{"meter":"tide","gte":7}]},
        {"seen":"beat:ruf"},
        {"any":[{"flag":"deich_offen"},{"flag":"deich_halb"},{"flag":"deich_zu"}]},
        {"not":{"seen":"beat:siel_lichter"}},
        {"not":{"seen":"beat:siel_offen"}},
        {"not":{"seen":"beat:siel_zu"}},
        {"not":{"seen":"beat:siel_halb"}},
        {"not":{"flag":"ende"}}
      ]
    },
    "do": [{"beat":"siel_lichter"}]
  },
  {
    "id": "siel_offen",
    "when": {
      "all": [
        {"at":"siel"},
        {"any":[{"flag":"siel_gerufen"},{"meter":"tide","gte":7}]},
        {"seen":"beat:ruf"},
        {"flag":"deich_offen"},
        {"not":{"seen":"beat:siel_offen"}},
        {"not":{"seen":"beat:siel_zu"}},
        {"not":{"seen":"beat:siel_halb"}},
        {"not":{"flag":"ende"}}
      ]
    },
    "do": [{"beat":"siel_offen"}]
  },
  {
    "id": "siel_zu",
    "when": {
      "all": [
        {"at":"siel"},
        {"any":[{"flag":"siel_gerufen"},{"meter":"tide","gte":7}]},
        {"seen":"beat:ruf"},
        {"flag":"deich_zu"},
        {"not":{"seen":"beat:siel_offen"}},
        {"not":{"seen":"beat:siel_zu"}},
        {"not":{"seen":"beat:siel_halb"}},
        {"not":{"flag":"ende"}}
      ]
    },
    "do": [{"beat":"siel_zu"}]
  },
  {
    "id": "siel_halb",
    "when": {
      "all": [
        {"at":"siel"},
        {"any":[{"flag":"siel_gerufen"},{"meter":"tide","gte":7}]},
        {"seen":"beat:ruf"},
        {"flag":"deich_halb"},
        {"not":{"seen":"beat:siel_offen"}},
        {"not":{"seen":"beat:siel_zu"}},
        {"not":{"seen":"beat:siel_halb"}},
        {"not":{"flag":"ende"}}
      ]
    },
    "do": [{"beat":"siel_halb"}]
  },
  {
    "id": "schrein_lied",
    "when": {"any":[{"at":"schrein"},{"at":"grund"}]},
    "do": [{"cue":{"kind":"music","id":"gezeitengrund"}}]
  },
  {
    "id": "warn_treck",
    "when": {"all":[{"chapter":"sturm"},{"flag":"trek_bereit"},{"not":{"flag":"gewarnt"}},{"not":{"flag":"ende"}}]},
    "do": [{"set":"gewarnt"},{"journal":"warnung_treck"}]
  },
  {
    "id": "warn_nachbarn",
    "when": {
      "all": [
        {"chapter":"sturm"},
        {"meter":"nachbarn","gte":2},
        {"meter":"tide","lte":6},
        {"not":{"flag":"gewarnt"}},
        {"not":{"flag":"ende"}}
      ]
    },
    "do": [{"set":"gewarnt"},{"journal":"warnung_nachbarn"}]
  },
  {
    "id": "wilde_flut",
    "when": {"all":[{"any":[{"meter":"sturmzeit","gte":40},{"meter":"stunde","gte":135}]},{"not":{"flag":"ende"}}]},
    "do": [{"set":"ende"},{"set":"wahl_wilde_flut"},{"cue":{"kind":"music","id":"stillflut"}}]
  },
  {"id":"trek_gerettet","when":{"all":[{"flag":"ende"},{"flag":"gewarnt"}]},"do":[{"beat":"trek_gerettet"}]},
  {
    "id": "trek_verloren",
    "when": {"all":[{"flag":"ende"},{"not":{"flag":"gewarnt"}}]},
    "do": [{"beat":"trek_verloren"}]
  },
  {
    "id": "epi_sela_verrat",
    "when": {
      "all": [
        {"flag":"ende"},
        {"any":[{"seen":"beat:trek_gerettet"},{"seen":"beat:trek_verloren"}]},
        {"flag":"sela_verrat"}
      ]
    },
    "do": [{"journal":"epi_sela_verrat"}]
  },
  {
    "id": "epi_brannoch_verdacht",
    "when": {
      "all": [
        {"flag":"ende"},
        {"any":[{"seen":"beat:trek_gerettet"},{"seen":"beat:trek_verloren"}]},
        {"flag":"brannoch_verdacht"}
      ]
    },
    "do": [{"journal":"epi_brannoch_verdacht"}]
  },
  {
    "id": "epi_dorf_weiss",
    "when": {
      "all": [
        {"flag":"ende"},
        {"any":[{"seen":"beat:trek_gerettet"},{"seen":"beat:trek_verloren"}]},
        {"flag":"dorf_weiss"}
      ]
    },
    "do": [{"journal":"epi_dorf_weiss"}]
  },
  {
    "id": "epi_gestaendnis",
    "when": {
      "all": [
        {"flag":"ende"},
        {"any":[{"seen":"beat:trek_gerettet"},{"seen":"beat:trek_verloren"}]},
        {"all":[{"flag":"gestaendnis"},{"flag":"odalys_ueberzeugt"}]}
      ]
    },
    "do": [{"journal":"epi_gestaendnis"}]
  },
  {
    "id": "epi_wenna_gewarnt",
    "when": {
      "all": [
        {"flag":"ende"},
        {"any":[{"seen":"beat:trek_gerettet"},{"seen":"beat:trek_verloren"}]},
        {"all":[{"flag":"wenna_gesprochen"},{"flag":"gewarnt"}]}
      ]
    },
    "do": [{"journal":"epi_wenna_gewarnt"}]
  },
  {
    "id": "epi_wenna_ungewarnt",
    "when": {
      "all": [
        {"flag":"ende"},
        {"any":[{"seen":"beat:trek_gerettet"},{"seen":"beat:trek_verloren"}]},
        {"all":[{"flag":"wenna_gesprochen"},{"not":{"flag":"gewarnt"}}]}
      ]
    },
    "do": [{"journal":"epi_wenna_ungewarnt"}]
  },
  {
    "id": "ende_alter_pakt",
    "when": {"all":[{"flag":"wahl_alter_pakt"},{"any":[{"seen":"beat:trek_gerettet"},{"seen":"beat:trek_verloren"}]}]},
    "do": [{"ending":"alter_pakt"}]
  },
  {
    "id": "ende_ewiger_deich",
    "when": {
      "all": [{"flag":"wahl_ewiger_deich"},{"any":[{"seen":"beat:trek_gerettet"},{"seen":"beat:trek_verloren"}]}]
    },
    "do": [{"ending":"ewiger_deich"}]
  },
  {
    "id": "ende_geteiltes_jahr",
    "when": {
      "all": [{"flag":"wahl_geteiltes_jahr"},{"any":[{"seen":"beat:trek_gerettet"},{"seen":"beat:trek_verloren"}]}]
    },
    "do": [{"ending":"geteiltes_jahr"}]
  },
  {
    "id": "ende_pfandkind",
    "when": {"all":[{"flag":"wahl_pfandkind"},{"any":[{"seen":"beat:trek_gerettet"},{"seen":"beat:trek_verloren"}]}]},
    "do": [{"ending":"pfandkind"}]
  },
  {
    "id": "ende_wilde_flut",
    "when": {"all":[{"flag":"wahl_wilde_flut"},{"any":[{"seen":"beat:trek_gerettet"},{"seen":"beat:trek_verloren"}]}]},
    "do": [{"ending":"wilde_flut"}]
  }
]
```

File: `ui/3d/aura-saga/v1/fantasy/windows.json`

```json
{
  "lir_zeichen": {
    "trigger": "enter",
    "at": ["tam","rathalle","lager"],
    "when": {
      "all": [
        {"not":{"chapter":"sturm"}},
        {"not":{"flag":"lir_mit"}},
        {"not":{"flag":"naehe_fenster"}},
        {
          "any": [
            {"all":[{"at":"tam"},{"flag":"lir_verstecken"}]},
            {"all":[{"at":"rathalle"},{"flag":"lir_rat"}]},
            {"all":[{"at":"lager"},{"flag":"lir_hochweide"}]}
          ]
        }
      ]
    },
    "instances": 2,
    "cooldown": 8,
    "reads": ["record:lir","meter:naehe"],
    "cast": ["lir"],
    "images": [],
    "sprites": ["lir","lir_singt"],
    "bundles": {"zeichen":[{"add":{"naehe":1}},{"set":"naehe_fenster"}]},
    "maxWords": 100,
    "fallbacks": [
      {"id":"a","lines":2,"options":[{"id":"antworten","bundle":"zeichen"},{"id":"zusehen"}]},
      {"id":"b","lines":2,"options":[{"id":"antworten","bundle":"zeichen"},{"id":"zusehen"}]}
    ]
  },
  "packen": {
    "trigger": "enter",
    "at": ["markt","brunnenplatz"],
    "when": {"any":[{"chapter":"uebergabe"},{"chapter":"deich"}]},
    "instances": 2,
    "cooldown": 6,
    "reads": ["meter:nachbarn","chapter"],
    "cast": ["wenna"],
    "images": ["markt","brunnenplatz"],
    "sprites": ["wenna"],
    "bundles": {"helfen":[{"add":{"nachbarn":1}}]},
    "maxWords": 140,
    "fallbacks": [
      {"id":"a","lines":2,"options":[{"id":"tragen","bundle":"helfen"},{"id":"gehen"}]},
      {"id":"b","lines":2,"options":[{"id":"tragen","bundle":"helfen"},{"id":"gehen"}]}
    ]
  },
  "fund_wasser": {
    "trigger": "enter",
    "at": ["schwellenhaus","aecker","furt","lampengang","gasse","schuppen","markt","brunnenplatz"],
    "when": {
      "any": [
        {"all":[{"at":"schwellenhaus"},{"meter":"tide","gte":3}]},
        {"all":[{"at":"aecker"},{"meter":"tide","gte":3}]},
        {"all":[{"at":"furt"},{"meter":"tide","gte":3}]},
        {"all":[{"at":"lampengang"},{"meter":"tide","gte":4}]},
        {"all":[{"at":"gasse"},{"meter":"tide","gte":4}]},
        {"all":[{"at":"schuppen"},{"meter":"tide","gte":4}]},
        {"all":[{"at":"markt"},{"meter":"tide","gte":5}]},
        {"all":[{"at":"brunnenplatz"},{"meter":"tide","gte":5}]}
      ]
    },
    "instances": 2,
    "cooldown": 10,
    "reads": ["chapter"],
    "cast": [],
    "images": [
      "schwellenhaus_flut",
      "aecker_flut",
      "furt_flut",
      "lampengang_flut",
      "gasse_flut",
      "schuppen_flut",
      "markt_flut",
      "brunnenplatz_flut"
    ],
    "sprites": ["fische","naar_umrisse"],
    "bundles": {},
    "maxWords": 120,
    "fallbacks": [{"id":"a","lines":2},{"id":"b","lines":2}]
  },
  "treck": {
    "trigger": "enter",
    "at": ["treckpfad"],
    "instances": 2,
    "cooldown": 4,
    "reads": ["meter:nachbarn","chapter"],
    "cast": ["gwyll"],
    "images": [],
    "sprites": [],
    "bundles": {"tragen":[{"add":{"nachbarn":1}}]},
    "maxWords": 120,
    "fallbacks": [
      {"id":"a","lines":2,"options":[{"id":"helfen","bundle":"tragen"},{"id":"weitergehen"}]},
      {"id":"b","lines":2,"options":[{"id":"helfen","bundle":"tragen"},{"id":"weitergehen"}]}
    ]
  }
}
```

File: `ui/3d/aura-saga/v1/fantasy/ai.json`

```json
{
  "tone": "Knapp, sinnlich, konkret. Zweite Person Singular, Präsens. Dinge und Handlungen tragen die Gefühle, nichts wird erklärt oder bewertet. Aquarellfarben: Türkis, Ocker, Schilfgrün, unter Wasser ein kaltes Leuchten. Das Meer kommt still, eine Handbreit in der Stunde. Keine Schurken: Jede Figur spricht aus einem Grund, dem man zustimmen kann.",
  "world": [
    "Die Senke von Arrun liegt hinter dem Sund, einer Felsenge zum Meer. Alle sieben Jahre steigen die Springfluten über die Felsschwelle, füllen das Tal und bleiben ein Jahr.",
    "Vorher zieht der Treck der Talleute auf die Hochweiden. Wer nicht laufen kann, wird getragen. Auf jedem Treck sterben Alte.",
    "Mit dem Wasser kommen die Naar. Sie atmen Wasser und Luft nur kurz; an Land frieren sie und trocknen aus. Das Tal und die Naar teilen sich die Zeit: sechs Jahre Land, ein Jahr Wasser, und keiner sieht den anderen.",
    "Jedes Haus im Tal hat zwei Hälften. Oben liegen Tür und Feuerherd, unten Flutpforte und Wasserherd, ein Steinbecken mit Glutsteinen.",
    "Die Schwellenwarte zünden die Lampen im Lampengang an und legen die Gabe des Tals auf den Schwellenstein: Eisenzeug, Hanfseile, versiegelte Honigtöpfe. Dann gehen sie und sehen nicht zurück. Jede Übergabe wird ins Schwellenbuch geschrieben.",
    "Mirren, 17, Lehrling der Schwellenwarte, macht ihre erste Übergabe allein. Ihr Meister Tam liegt mit gebrochener Hüfte in seiner Hütte.",
    "Heute früh ist der Treck mit den Jungen und dem Vieh zu den Hochweiden hinaufgezogen. Unten bleiben der Mühlenrat, die Deichleute und die Alten in den Dachkammern des Unterdorfs. Der Rat hat beschlossen, das Siel des Ewigen Deichs bei der nächsten Ebbe zu schließen.",
    "Weitere Talleute: Ferro, alt und blind, bleibt unten. Ketta, die Bäckerin, packt als Letzte. Jorun ist Vorarbeiter am Deich, Oswin Müllerknecht. Marl, der Glöckner, ist mit dem Treck oben, ebenso die Zwillinge Tibb und Nell.",
    "Orte im Tal: Lampengang, Schwellenhaus, Markt im Unterdorf, Brunnenplatz, Versunkene Gasse, Äcker und Tanggärten, Alte Furt, Brannochs Bootsschuppen, Gezeitenmühle, Rathalle, Flutglocken-Turm, Deichbaustelle, Klippe am Sund, Treckpfad, Lager auf den Hochweiden."
  ],
  "persons": {
    "tam": {
      "persona": "Meister Tam, 70, Schwellenwart, liegt mit gebrochener Hüfte in seiner Hütte. Streng, müde, trocken, liebt Mirren und traut ihr nichts zu und alles. Spricht für das Tabu: Was man sieht, darum streitet man, und das Nichtsehen hat zwei Völker dreihundert Jahre am Leben gehalten. Wenige Worte, Sätze, die abbrechen, alte Formeln. Weicht Fragen nach früher aus.",
      "knows": [
        {
          "fact": "Er liegt mit gebrochener Hüfte in seiner Hütte und kann nicht gehen. Mirren soll die Übergabe allein machen: Lampen anzünden, die Gabe auf den Schwellenstein legen, gehen und nicht zurücksehen.",
          "unlockedBy": "beat:prolog"
        },
        {
          "fact": "Sechs Jahre Land, ein Jahr Wasser, und keiner sieht den anderen: Das ist der Pakt, und er hält den Frieden.",
          "unlockedBy": "beat:prolog"
        },
        {
          "fact": "Vor sieben Jahren sah er am Wasserherd des Schwellenhauses eine Naar-Frau, neun Tage vor der Zeit. Sie malte ihm das Zeichen für Kind in den Ruß und bat um den alten Tausch. Er floh, schrieb ein verwischtes Zeichen an den Rand des Schwellenbuchs und schwieg.",
          "unlockedBy": "flag:gestaendnis"
        }
      ],
      "topics": ["tabu","eintrag","gestaendnis"]
    },
    "odalys": {
      "persona": "Odalys Venn, Müllermeisterin und Vorsitzende des Mühlenrats. Ehrlich, hart, rechnet. Ihre Mutter starb vor vierzehn Jahren auf dem Treck, ihr Mann Ansel vor sieben Jahren an der Alten Furt. Sie baut den Ewigen Deich, damit nie wieder jemand auf dem Weg nach oben stirbt. Klar, knapp, nennt Zahlen und Tage, wird nie laut.",
      "knows": [
        {
          "fact": "Auf jedem Treck sterben Alte; ihre Mutter starb vor vierzehn Jahren auf dem Treck. Der Ewige Deich soll das beenden.",
          "unlockedBy": "beat:prolog"
        },
        {
          "fact": "Das Siel wird bei der nächsten Ebbe geschlossen, die Alten bleiben unten. Das hat der Rat versprochen.",
          "unlockedBy": "beat:beschluss"
        },
        {
          "fact": "Ansel starb vor sieben Jahren an der Alten Furt, als er einen alten Mann trug und die Flut neun Tage zu früh kam.",
          "unlockedBy": "beat:prolog"
        },
        {
          "fact": "Die Becken ihrer Mühlen haben den Takt der Flut gebrochen. Sie weiß es nicht.",
          "unlockedBy": "flag:buecher_verstanden"
        }
      ],
      "topics": ["deich","lir","rat","beweise","beweise_duenn","verrat"]
    },
    "sela": {
      "persona": "Sela Venn, 18, Odalys' Tochter, Mirrens Freundin, Bauzeichnerin am Deich. Schnell, technisch, witzig, verlegen, wenn es um ihre Mutter geht. Steht zwischen Mutter und Freundin. Zeichnet beim Reden Linien in die Luft.",
      "knows": [
        {"fact":"Sie zeichnet die Pläne des Deichs und kennt jeden Stein am Siel.","unlockedBy":"beat:prolog"},
        {
          "fact": "Das Siel ist nicht fertig. Geschlossen hält es nur eine stille Flut; im Sturm hält es nur, wenn die ganze Nacht jemand die Keile nachschlägt. Man kann es aber auch so festsetzen, dass es sich nicht schließen lässt.",
          "unlockedBy": "flag:sela_weiss"
        }
      ],
      "topics": ["buecher","lir","siel","nacht"]
    },
    "brannoch": {
      "persona": "Brannoch, Fährmann und Bootsbauer von der Küste, zugezogen. Die Tabus des Tals sind ihm fremd. Fährt Steine für den Deich, der sein Gewerbe beendet. Trocken, Spott als Schutz, Fischersprache. Findet: Ein Kind gehört zu seinen Leuten.",
      "knows": [
        {
          "fact": "Er besitzt einen Kahn und fährt Steine für den Deich. Wenn der Deich fertig ist, braucht niemand mehr einen Fährmann.",
          "unlockedBy": "beat:prolog"
        },
        {
          "fact": "Ein Kind gehört zu seinen Leuten zurück. Er hilft, wenn es darum geht.",
          "unlockedBy": "topic:brannoch.naar"
        }
      ],
      "topics": ["steine","kahn","naar","verdacht"]
    },
    "gwyll": {
      "persona": "Gwyll, Älteste der Hochweiden, führt das Lager. Gelassen, wetterfest, denkt in Generationen und singt halb beim Reden. Weiß, was der Treck kostet, nämlich die Alten, und was er zusammenhält: ein Dorf, das alle sieben Jahre neu zusammenrückt. Kennt das alte Paktlied.",
      "knows": [
        {
          "fact": "Der Treck kostet die Alten und hält das Dorf zusammen. Alle sieben Jahre rückt es neu zusammen.",
          "unlockedBy": "beat:prolog"
        },
        {
          "fact": "Das alte Paktlied: Sie ziehen ihre Kinder in unserem Wasser groß.",
          "unlockedBy": "topic:gwyll.paktlied"
        }
      ],
      "topics": ["paktlied","treck","lir","warnen"]
    },
    "wenna": {
      "persona": "Wenna, 81, Mirrens Großmutter, wohnt in der Dachkammer am Brunnenplatz und redet vom Fenster aus. Hat drei Trecks überlebt und will keinen vierten. Zärtlich, stur, spöttisch, erzählt in Bildern von früheren Trecks. Verwahrt die Gabe, die das Dorf zurückgelassen hat.",
      "knows": [
        {
          "fact": "Sie bleibt in der Dachkammer, weil der Rat es versprochen hat: Die Alten müssen nicht mehr auf den Treck.",
          "unlockedBy": "beat:prolog"
        },
        {
          "fact": "Sie verwahrt die Gabe des Tals für die Übergabe: Eisenzeug, Hanfseile, Honig, versiegelt mit ihrem Daumenabdruck.",
          "unlockedBy": "beat:prolog"
        }
      ],
      "topics": ["gabe","bleiben","treck"]
    }
  },
  "windows": {
    "lir_zeichen": {
      "purpose": "Lir, das Naar-Kind, antwortet mit einer Zeichnung oder einer Geste auf das, was Mirren bisher für sie getan hat.",
      "brief": "Mirren trifft Lir an dem Ort, an den sie sie gebracht hat (siehe Eintrag im Schwellenbuch und Nähe). Lir spricht kein Arrun: Sie malt in Schlick oder Ruß, summt, zeigt, friert. Zeige in höchstens drei Sätzen, was sie tut und was Mirren davon versteht. Erfinde keine Naar-Wörter, lass Lir nie sprechen und nimm ihr keine Gedanken in den Mund. Biete an, ihr zu antworten oder ihr nur zuzusehen."
    },
    "packen": {
      "purpose": "Die Letzten im Unterdorf: Wer geht, wer bleibt, was bleibt zurück.",
      "brief": "Mirren kommt durch das Unterdorf. Der Treck ist fort, die Alten und die Deichleute sind geblieben, Ketta packt als Letzte. Zeige eine kleine Begegnung, in der jemand etwas tragen oder zurücklassen muss. Biete an, zu tragen oder weiterzugehen. Keine neuen Tatsachen über Naar, Becken oder Pakt."
    },
    "fund_wasser": {
      "purpose": "Ein Fund im steigenden Wasser, der zeigt, dass zwei Völker dasselbe Haus bewohnen.",
      "brief": "Das Wasser steht in einem Ort des Unterdorfs. Zeige in höchstens drei Sätzen etwas, das im Wasser liegt oder treibt und von beiden Völkern zugleich benutzt wird: eine Tür und darunter die Flutpforte, ein Becher mit Salzrand, ein Seil mit zwei Knoten. Kein Hinweis auf ein Volk, keine Erklärung. Keine Auswahl."
    },
    "treck": {
      "purpose": "Begegnungen auf dem Treckpfad: wer trägt wen, wer bleibt zurück.",
      "brief": "Mirren steht auf dem Treckpfad zwischen Unterdorf und Hochweide. Zeige eine kurze Szene, in der jemand einen anderen trägt, führt oder zurücklässt, passend zum Kapitel (am Anfang ist der Treck oben, im Sturm kommen die Jungen herab). Biete an, mit anzufassen oder weiterzugehen."
    }
  },
  "secrets": [
    {
      "fact": "Die Hohen Becken der Gezeitenmühlen laufen bei jeder Flut über und drücken das Wasser stoßweise ins Tal. Sie haben den Takt der Flut gebrochen, deshalb kommt die Flut zu früh. Odalys' eigene Mühlen haben die Stöße gebracht.",
      "unlockedBy": "flag:buecher_verstanden"
    },
    {
      "fact": "Vor sieben Jahren sah Tam am Wasserherd des Schwellenhauses eine Naar-Frau, neun Tage vor der Zeit. Sie malte ihm das Zeichen für Kind in den Ruß. Er floh, schrieb ein verwischtes Zeichen an den Rand des Schwellenbuchs und schwieg.",
      "unlockedBy": "flag:gestaendnis"
    },
    {
      "fact": "Das Naar-Kind ist ein Pfandkind: Nach dem ältesten Pakt ließ jedes Volk dem anderen ein Kind für ein Jahr. Es ist als Bitte geschickt, nachdem Tams Schweigen die erste Bitte unbeantwortet ließ. Das Tal schuldet ein Kind zurück.",
      "unlockedBy": "flag:pfandrecht"
    },
    {
      "fact": "Das Jahr im Tal ist das Jahr der Aufzucht: Die Jungen der Naar wachsen nur in den warmen, flachen Wassern des Tals heran, im offenen Meer sterben sie. Die Steinringe auf den Äckern sind ihre Brutbeete. Ohne das Tal sterben die Naar in einer Generation aus.",
      "unlockedBy": "beat:sprecherin_1"
    },
    {
      "fact": "Die beiden Völker waren einst eines. Der Salzglas-Schrein war das Haus der Pfandkinder; seine Glasbilder zeigen Kinder beider Völker zusammen.",
      "unlockedBy": "flag:schrein_gelesen"
    }
  ]
}
```

- [ ] **Step 3: Write the German text**

About 14,400 words in seven Markdown files, in the order the player meets them: places, things, figures, scenes, endings, the AI windows and the system texts. The authoring rule of the style guide applies: an unlearned-word marker stands where the sentence survives without it.

File: `assets/aura-saga/stories/fantasy/text/de/01-orte.md`

```md
# Das siebte Jahr: Titel, Orte, Ortsvarianten, Ausgänge

<!-- Quelltext der Geschichte fantasy. Jeder Block beginnt mit ### und dem Schlüssel ohne saga.fantasy. -->

### title
Das siebte Jahr

## Tams Hütte

### place.tam.name
Tams Hütte

### place.tam.desc
Eine Hütte unter dem Hang, vier Schritte breit. An der Wand ein Lager mit zurückgeschlagener Decke, daneben auf einem Schemel ein Kerzenstumpf im Tonschälchen. Auf der Truhe liegt das Schwellenbuch aufgeschlagen, Wasserränder auf jeder Seite. Der Wartstab lehnt am Pfosten, abgegriffen bis zum Knauf. In der Ecke ein kleiner Herd, es riecht nach Rauch und getrockneten Kräutern. Eine Treppe führt hinunter in den Lampengang, die Tür nach Norden in die Rathalle.

## Lampengang und Schwellenhaus

### place.lampengang.name
Lampengang

### place.lampengang.desc
Ein Gang, in den Fels gehauen, schulterbreit und lang, die Wände vom Rauch geschwärzt. In gleichen Abständen sitzen Dochte in Tonschalen an Eisenhaken, über jeder ein Rußfleck wie ein Daumenabdruck. Das Pflaster ist glatt getreten und fällt leicht ab. Es riecht nach Fischöl und feuchtem Stein. Hinauf geht es zu Tams Hütte, hinunter zum Schwellenhaus, nach Osten in einem Seitengang zum Markt.

### place.lampengang.variant.flut
Das Wasser steht bis unter die Decke, nur die obersten Haken ragen heraus. Du treibst im Kahn durch den Gang, das Ruder schrammt den Fels. Wo ein Docht noch brennt, zittert unter dir ein zweites Gelb, das im Dunkel grün wird. Fische ziehen durch den Schein, ohne Eile. Die Kälte sitzt in den Zähnen, es riecht nach nassem Stein. Am Rand des Scheins bewegt sich etwas Helles und ist fort. Eine Treppe steigt aus dem Wasser hinauf zu Tams Hütte, nach Osten geht es zum Markt.

### place.schwellenhaus.name
Schwellenhaus

### place.schwellenhaus.desc
Die untere Hälfte des Hauses gehört den Naar. An der Rückwand der Doppelherd: oben der Feuerherd mit grauer Asche, darunter der Wasserherd, ein Steinbecken, in dem Glutsteine unter der Oberfläche rot schimmern. Knapp über dem Boden sitzt die runde Flutpforte, der Riegel an der Innenseite. Mitten im Raum der Schwellenstein, flach und hohl getreten. Im Winkel am Wasserherd liegt ein Tangnest. Eine Treppe führt hinauf in den Lampengang. Es ist still wie in einem Raum, der wartet.

### place.schwellenhaus.variant.nass
Das Wasser steht knietief im Raum. Es kam über die Schwelle, ohne dass du es gehört hast, und zieht jetzt an den Waden. Die Flutpforte steht offen, Fische treiben durch den Spalt und zwischen deinen Füßen hin und her. Der Feuerherd oben ist trocken geblieben, den Wasserherd darunter findest du nicht mehr, nur ein Becken im Becken. Grüne Fetzen treiben gegen die Wand. Der Schwellenstein ragt als flache Insel heraus. Hinauf geht es zum Lampengang.

### place.schwellenhaus.variant.flut
Das Haus steht unter Wasser. Du treibst im Kahn über dem Doppelherd, beide Herde tief unter dir, der Wasserherd ein Fleck aus Rot in der Dunkelheit. Das Tangnest hebt sich und sinkt mit der Strömung. Die Flutpforte steht weit offen, das Wasser geht hindurch, ohne zu fragen. Es leuchtet von selbst, blaugrün, und riecht nach nassem Holz. Am Rand schwimmen Schatten, die zu lang für Fische sind. Eine Treppe an der Wand führt bis in Tams Hütte hinauf.

## Unterdorf

### place.markt.name
Markt im Unterdorf

### place.markt.desc
Ein Platz aus Pflaster zwischen hohen Giebeln. Die oberen Geschosse sind trocken verputzt, die unteren Läden mit Brettern vernagelt, und unter jeder Haustür sitzt eine zweite, kleinere, rund und knapp über dem Boden. Die Stände stehen leer, Tuchfetzen flattern an den Stangen, ein Korb liegt auf der Seite. Karrenspuren laufen nach Norden. Am Rand steht der Pegelstab, die Kerben tief wie Narben. Westen führt zum Lampengang, Norden zum Brunnenplatz, Süden in die Gasse, Osten zu den Äckern, Stufen hinauf zur Rathalle.

### place.markt.variant.nass
Das Wasser steht dir bis ans Knie. Es liegt flach und grau auf dem Pflaster, die Läden stehen darin, an den Standbeinen hängen Fahnen aus Seegras. Fische schießen zwischen deinen Füßen hindurch. Der Pegelstab steht tiefer im Wasser, als er soll, die jüngsten Kerben sind verschwunden. Kälte klettert die Waden hinauf, es riecht nach Schlick. Aus den oberen Fenstern sehen Alte herab und rühren sich nicht. Die Wege nach Westen, Norden, Süden, Osten und die Stufen zur Rathalle sind begehbar.

### place.markt.variant.flut
Das Wasser steht an den Läden. Du fährst im Kahn über dem Pflaster, Bänke und Stände liegen versunken unter dir, ein Tisch schwimmt als Floß vorbei. Das Wasser kommt in Stößen, jeder hebt den Kahn und setzt ihn ab. Es riecht nach Schlamm und nassem Holz, die Kälte ist überall. Der Pegelstab ragt nur noch mit der Spitze heraus. Am Rand deines Blicks drängt sich etwas Helles im Wasser, ohne Gesicht. Im Norden steigen Stufen aus der Flut hinauf zur Rathalle.

### place.brunnenplatz.name
Brunnenplatz

### place.brunnenplatz.desc
In der Mitte der Brunnen, ein Steinring mit Eimerkette über einer Rolle, Moos in den Fugen. Ringsum zweigeschossige Häuser unter steilen Dächern, die Läden der Dachkammern geschlossen. An einem Fenster ganz oben hängt ein Tuch, ausgeblichen blau, an einer Stange. Das Pflaster ist in Fischgräten verlegt und trocken bis in die Ritzen. Jemand hat Zwiebeln zum Trocknen an eine Haustür gebunden und vergessen. Nach Süden geht es zum Markt, über Stufen hinauf zur Rathalle.

### place.brunnenplatz.variant.flut
Nur der Brunnenring ragt als kleine Insel aus der Fläche, die Eimerkette hängt hinein und schwingt mit jedem Stoß. Die Häuser stehen bis zum ersten Stock im Wasser, die Dachkammerfenster liegen eine Armlänge über dir, das blaue Tuch hängt schlaff an seiner Stange. Zwiebeln treiben zwischen den Türen. Der Kahn knarrt, es riecht nach Schlick und Eisen, die Kälte steigt aus der Tiefe. Eine Stufentreppe führt hinauf zur Rathalle.

### place.gasse.name
Versunkene Gasse

### place.gasse.desc
Zwischen zwei Mauern, so schmal, dass du beide berührst. Die Fundamente sind älter als jedes Haus darüber, große Quader, grün in den Fugen. Auf beiden Seiten zieht sich in Kniehöhe ein weißer Salzrand entlang, mehrfach übereinander, wie die Ringe eines gefällten Baums. In einer Wand sitzt eine blind gewordene Glasscheibe, milchig, mit eingeritzten Zeichen. Der Boden ist trocken und rissig, doch der Geruch nach Schlick hat die Gasse nie verlassen. Der einzige Weg führt nach Norden zum Markt.

### place.gasse.variant.nass
Das Wasser steht knietief zwischen den Mauern. Die Salzränder tauchen darin unter, als hätten sie nur gewartet. Es ist still, jeder Tropfen von der Mauer klingt wie ein Schlag. Die Salzglasscheibe in der Wand spiegelt den grauen Himmelsstreifen, du siehst darin deine eigene Gestalt. Am Boden spürst du die alten Pflastersteine, rund und glitschig. Nach Norden geht es zurück zum Markt.

### place.gasse.variant.flut
Die Gasse ist ein Kanal zwischen zwei Mauern, der Kahn berührt beide, wenn du nicht achtgibst. Unter dir schimmert blass das Salzglas in der Wand, die Zeichen darauf wandern mit dem Wasser. Am anderen Ende der Gasse liegt die Kuppel des Schreins, ein flacher Schimmer unter der Fläche. Es riecht nach Stein. Eine Steintreppe steigt aus der Mauer hinauf zur Rathalle. Im Kahn kommst du zum Schrein.

### place.aecker.name
Äcker und Tanggärten

### place.aecker.desc
Furchen in schwarzer Erde, die Ränder gesäumt von Stangengestellen, an denen der Tang in braunen, glänzenden Bahnen trocknet. In den Furchen liegen flache Steine zu Ringen gelegt, so groß wie ein Tisch. Der Pflug biegt um jeden aus, die Furche macht ihren Bogen. Ein Reiher steht reglos im Feld, den Schnabel zur Erde. Der Wind trägt einen Geruch nach Jod heran. Westen führt zum Markt, Osten zur Furt.

### place.aecker.variant.nass
Das Wasser steht knietief in den Furchen und flach auf den Kämmen. In jeder Furche liegt ein schmaler Streifen Himmel, die Steinringe stehen als kleine Inseln darin. Der Boden ist weich und warm, bei jedem Schritt quillt Schlick zwischen den Zehen auf. Was auf den Gestellen hing, hängt in der Flut und schwimmt. Fische schnappen nach Insekten. Die Wege nach Westen zum Markt und nach Osten zur Furt sind noch begehbar.

### place.aecker.variant.flut
Die Äcker sind ein flacher See. Unter dir schimmern die Steinringe, rund und regelmäßig, wie Münzen auf dem Grund eines Brunnens. Von den Gestellen ragen nur noch Pfähle auf, Grüne Fahnen treiben daran vorbei. Das Wasser riecht nach Jod und Schlamm, der Kahn zieht eine lange Wellenspur. Zwei Fische folgen ihm und drehen ab. Am Ostrand führt ein Pfad am Hang hinauf zur Mühle.

### place.furt.name
Alte Furt

### place.furt.desc
Eine Reihe flacher Trittsteine quert den Fluss, dazwischen läuft das Wasser schneller, als es aussieht. An beiden Ufern steht Schilf, mannshoch, trocken raschelnd. Am Westufer ragt ein Pfahl mit Kerben auf, an einer Stelle ist das Holz blank gescheuert, dort hat lange jemand die Hand liegen gehabt. Das Wasser macht hier kaum Geräusch. Westen führt zu den Äckern, Norden zur Mühle, ein Pfad am Ufer zum Bootsschuppen.

### place.furt.variant.flut
Die Trittsteine sind fort. Der Fluss ist doppelt so breit und braun, die Strömung zieht am Kahn und dreht ihn, du hältst ihn mit dem Ruder gerade. Vom Schilf stehen nur noch die Spitzen heraus, sie neigen sich alle in dieselbe Richtung. Der Pfahl am Ufer trägt Wasser bis an die Kerben. Es riecht nach Erde und nach nassem Laub. Ein Pfad am Hang führt hinauf zur Mühle.

## Schuppen, Mühle, Becken

### place.schuppen.name
Brannochs Bootsschuppen

### place.schuppen.desc
Spanten hängen wie Rippen unter dem Dach, auf dem Boden liegen Hobelspäne in Wehen. Teerfässer stehen in Reihen, an der Wand sind Steine für den Deich gestapelt, mit Kreide nummeriert. Auf dem Slip ruht der Kahn, schmal und geteert, die Ruder quer. Ein Tau mit einem Knoten hängt an einem Nagel, der Knoten ist nie wieder aufgegangen. Es riecht nach Teer und Holz. Das Tor führt hinaus zur Furt.

### place.schuppen.variant.flut
Der Schuppen steht im Wasser, es reicht dir bis zur Brust, wenn du aus dem Kahn steigst. Der Kahn schwimmt frei, die Leine schleift. Teerfässer treiben dumpf gegeneinander, Hobelspäne bilden einen hellen Teppich auf der Fläche. Grüne Streifen fallen durch die Dachspalten und wandern über die Wand mit den nummerierten Steinen. Es riecht nach Teer und nassem Holz. Über die Dachluke führt eine Leiter ins Freie und weiter hinauf zur Mühle.

### place.muehle.name
Gezeitenmühle

### place.muehle.desc
Das Mühlrad hängt in einem Holzgerinne, die Schaufeln weiß verkrustet, es dreht langsam und schwer. Daneben fräsen Steinsägen durch Blöcke, ein Hebewerk zieht Ketten hoch und lässt sie wieder fallen, im Hof stapeln sich Quader für den Deich. Auf einem Pult liegen die Mühlbücher, Mehl- und Steinstaub auf den Seiten. Das Haus dröhnt, nichts hier ist still. Nach Süden geht es zur Furt, nach Norden zum Deich, eine Stiege führt hinauf zum Hohen Becken.

### place.becken.name
Hohes Becken

### place.becken.desc
Eine gemauerte Wanne so groß wie ein Hof, bis an den Rand gefüllt, das Wasser grau und schwer. An der Innenmauer zieht sich Salzlinie über Salzlinie in vielen Höhen, die obersten liegen dicht gedrängt. Am Überlauf rinnt ein dünner Faden über das Moos, es tropft in die Tiefe. Der Wind kräuselt die Fläche. Dahinter fällt der Hang ab, bis zu den Dächern des Tals. Eine Stiege führt hinunter zur Mühle.

### place.becken.variant.bricht
Das Wasser steht über dem Überlauf und stürzt in Stößen den Hang hinab. Die Mauer arbeitet: Risse laufen schwarz und schnell durch die Fugen, ein Stück der Krone gibt Mörtel ab und hält. Das Dröhnen fährt in die Brust, der Boden zittert, Gischt schlägt dir ins Gesicht. Ein Balken dreht sich im Strom und verschwindet. Du hältst dich an einem Eisenring, mehr hast du nicht. Unter dir wird das Tal weiß. Die Stiege hinunter zur Mühle steht noch.

## Rathalle, Turm, Werkstatt

### place.rathalle.name
Rathalle der Müller

### place.rathalle.desc
Eine hohe Halle aus Balken und grauem Stein, die Fenster weit über Kopfhöhe. Der lange Ratstisch trägt Kerben und Wachsflecken aus Jahrzehnten, die Bänke sind schmal. An den Wänden stehen in Kreide und Kohle Zahlen, Pegel, Tage, Rechnungen, die einander überschreiben. In der Ecke ein großer Herd ohne Glut. Es zieht. Nach Süden geht es zu Tams Hütte, Stufen führen hinunter zum Markt, nach Norden zum Treckpfad, nach Westen in die Werkstatt, nach Osten zum Turm.

### place.turm.name
Flutglocken-Turm

### place.turm.desc
Eine Wendeltreppe aus schmalen Stufen windet sich nach oben, der Handlauf ist ein Seil. Unter dem offenen Dach hängt die Flutglocke, bronzen, grün gefleckt, das Seil reicht bis zum Boden. An der Wand die Steintafel, zwei Reihen Zeichen, vom Wind blank gestrichen. Durch die Schlitze liegt das Tal ausgebreitet, Dächer, Hang, das Meer als grauer Streifen. Es pfeift. Von der Treppe geht es nach Westen zurück in die Rathalle.

### place.werkstatt.name
Selas Werkstatt

### place.werkstatt.desc
Ein langer Tisch unter dem Fenster, Zeichenleinen in Rollen geschichtet, Tuschegläser nach Größe in einer Reihe, ein Messingzirkel, ein Maßstab aus geknoteter Schnur. An der Wand hängt der Deichplan, die Ecken mit Nadeln gesteckt. Der Ofen ist warm. Alles liegt im rechten Winkel, nur ein Federkiel am Tischrand ist zerkaut. Nach Osten geht es zur Rathalle, nach Westen zum Deich.

## Deich, Siel, Klippe

### place.deich.name
Deichbaustelle

### place.deich.desc
Gerüste aus Stämmen, Steinsägen, die sich kreischend durch Quader fressen, eine Winde mit Tretrad. Der halbfertige Damm greift als Zunge aus Steinen in den Sund, zwischen seinem Ende und der Felswand gegenüber klafft noch eine Lücke. Dahinter das Meer, grau, mit weißen Streifen. Der Wind trägt feine Gischt bis hierher. Nach Osten geht es zur Werkstatt, nach Süden zur Mühle, hinunter zum Siel, nach Norden zur Klippe.

### place.deich.variant.sturm
Gischt fliegt über den Damm, die Taue stehen gespannt wie Saiten, die Gerüste knarren. Männer und Frauen in Ölzeug hängen an den Seilen und sichern Balken, ihre Rufe sind kurz. Der Regen kommt waagerecht. Hinter dem Hang dröhnt es dumpf, die Becken laufen über. Die Wege nach Osten, Süden, Norden und hinunter zum Siel sind wie sonst.

### place.siel.name
Siel

### place.siel.desc
Ein Durchlass im Deich, breit genug für zwei Boote. Das Schütz hängt als hölzerne Schleuse an Ketten über dem Wasser, daneben die Winde. In Halterungen am Rahmen stecken die Keile, Eiche, dunkel vom Schlag. Wasser gluckst unten im Stein. Die Fugen sind zum Teil noch nicht gefüllt, der Mörtel ist weich, an einer Stelle hält eine Latte, wo eine Strebe sein sollte. Hinauf geht es zum Deich.

### place.siel.variant.sturm
Das Meer drückt gegen das Schütz, die Planken stöhnen, das Wasser leckt an der Krone. Die Winde ächzt, die Ketten schlagen gegeneinander, die Keile zittern in ihren Halterungen bei jedem Stoß. Regen trommelt auf die Bohlen, die Gischt brennt auf den Lippen. Alles hier hängt an Holz, an Eisen und an den Händen, die es halten. Hinauf geht es zum Deich.

### place.klippe.name
Klippe am Sund

### place.klippe.desc
Ein Felsvorsprung, windgekämmtes Gras auf den Kanten. Unten liegt die Felsschwelle im Sund, ein dunkler Riegel, über dem das Wasser sich staut und weiß aufschäumt, dahinter das offene Meer bis zum Rand. Landeinwärts am Hang glänzen die Hohen Becken, an ihren Rändern läuft das Wasser über. Möwen werden vom Wind seitwärts getragen. Nach Süden geht es zurück zum Deich.

## Hochland

### place.treckpfad.name
Treckpfad

### place.treckpfad.desc
Ein ausgetretener Weg, tief eingefahrene Karrenspuren mit Kieseln gefüllt, in der Mitte Gras. Ginster auf beiden Seiten. Am Rand liegt ein flacher Steinhaufen, ein Stein obenauf, Flechten darauf. Die Spuren sind sieben Jahre alt und älter, alle gehen sie in dieselbe Richtung. Südwärts geht es zur Rathalle, bergauf zum Lager.

### place.lager.name
Lager auf den Hochweiden

### place.lager.desc
Eine Feuerstelle im Steinring, der Rauch zieht flach über die Wiese. Karren stehen im Halbkreis, die Planen vom Wind gespannt, Zelte aus Wolle, dahinter das Vieh am Seil, Glocken, Schafgeruch. Wäsche hängt an Leinen, ein Kessel dampft. Alles ist schon in Gebrauch, nichts hier ist neu. Ein Pfad führt hinunter zum Treckpfad.

## Schrein und Grund

### place.schrein.name
Salzglas-Schrein

### place.schrein.desc
Eine Kuppel am Ende der Versunkenen Gasse, aus Muschelkalk und Glasscherben gefügt, innen trocken. Die Luft steht, sie riecht nach Stein und Muschelschalen. Ringsum Glasbilder in Bleifassung, blau und bernsteinfarben, Gestalten, die du nicht gleich ordnest. Im Boden liegt ein rundes unteres Glas, dunkel. Der Kahn hängt an einem Eisenring. Hinauf geht es zur Gasse.

### place.schrein.closed
Das Wasser reicht nicht heran. Die Kuppel liegt unter Schlick, einen Weg dorthin siehst du nicht.

### place.schrein.variant.offen
Lir singt, ein Ton, hoch und dünn. Das untere Glas im Boden wird von innen hell, erst als Ring, dann ganz, und öffnet sich langsam wie eine Blende. Ein Schimmer steigt aus der Tiefe, wandert an der Kuppelwand hinauf, die Glasbilder glimmen auf. Mit ihm kommt Kälte und ein Geruch nach offenem Meer. Der Kahn hängt am Eisenring. Hinunter geht es in den Gezeitengrund, hinauf zur Gasse.

### place.grund.name
Gezeitengrund

### place.grund.desc
Die Luft des Schreins hält dich wie eine Glocke, ringsum steht das Wasser, klar und schwarz. Vor dir öffnet sich eine weite Halle ohne Wand, Leuchtpunkte treiben in Schwärmen darin, wie Funken unter Eis. Die Strömung schiebt abwechselnd warm und kalt gegen die Haut. Am Rand bewegen sich Gestalten ohne Umriss. Es ist nicht still: ein tiefer Ton liegt im Wasser und sitzt in den Knochen. Hinauf geht es zum Schrein.

### place.grund.closed
Kein Weg führt hinab. Nur das untere Glas ist zu ahnen, dunkel unter dem Schlick.

## Ausgänge

### exit.boat.name
Zum Kahn

### exit.boat.alias
kahn|boot|zum kahn|ins boot|zum schrein|schrein
```

File: `assets/aura-saga/stories/fantasy/text/de/02-dinge.md`

```md
# Dinge, Gegenstände, Story-Verben

<!-- Quelltext "Das siebte Jahr": Gegenstände, Dinge, warten und singen. -->

## Gegenstände

### item.haken.name
Lampenhaken

### item.haken.alias
haken|lampenhaken|laterne|lampe

### item.haken.look
Ein langer Holzstiel mit Eisenhaken, daran die Laterne, Horn statt Glas, ein Docht in Fett. Im Griff liegt eine Mulde, in die Tams Daumen passt. Deiner passt auch hinein, mit etwas Spiel.

### item.gabe.name
Gabe

### item.gabe.alias
gabe|bündel|buendel|eisenzeug|honig

### item.gabe.look
Sicheln, Nägel und Angelhaken, in Tuch gewickelt und verschnürt, dazu Hanfseile, zu Ringen gelegt. Drei Honigtöpfe, mit Bienenwachs versiegelt. In jedem Siegel steckt der Abdruck von Wennas Daumen, der Nagel schief, wie du ihn kennst.

## Story-Verben

### verb.warten.name
warten

### verb.warten.alias
warten|abwarten|ausharren|rasten|ruhen

### verb.singen.name
singen

### verb.singen.alias
singen|summen|ton singen|lied singen

## Tams Hütte

### thing.schwellenbuch.name
Schwellenbuch

### thing.schwellenbuch.alias
buch|schwellenbuch|übergabebuch|uebergabebuch|eintrag|rand

### thing.schwellenbuch.look.default
Leder, vom Wasser gewellt, die Ecken weich vom Blättern. Jede Übergabe steht darin, in Tams Schrift, die mit den Jahren zittriger wird. Bei einem Eintrag von vor sieben Jahren hat jemand etwas an den Rand gezeichnet und mit dem Daumen verwischt, als die Tinte noch nass war. Du siehst nur den Fleck.

### thing.schwellenbuch.look.erkannt
Der Fleck am Rand des Eintrags von vor sieben Jahren hat Umrisse, die du kennst. Du hast sie in Lirs Ruß gesehen: [[word:flutworte.kind]]. Der Daumenabdruck daneben ist groß, der eines Mannes, und die Tinte darunter ist braun geworden wie alle Tinte in diesem Buch.

### thing.kerze.name
Kerze

### thing.kerze.alias
kerze|stumpf|kerzenstumpf|flamme

### thing.kerze.look.default
Ein Stumpf in einem Tonschälchen, das Wachs in Tropfen erstarrt. Die Flamme steht ruhig und beleuchtet Tams Hände auf der Decke. Sie falten sich, lösen sich, falten sich neu. Die rechte beginnt jedes Mal.

### thing.wartstab.name
Wartstab

### thing.wartstab.alias
stab|wartstab|stock

### thing.wartstab.look.default
Tams Stab der Schwellenwarte, abgegriffen und hell vom Schweiß. Für jede Übergabe eine Kerbe. Unter dem Griff stehen die jüngsten, tief, darüber die seines Vorgängers, darüber die älteren, und die obersten sind so flach, dass du sie mit dem Fingernagel suchen musst.

### thing.herd_tam.name
Herd

### thing.herd_tam.alias
herd|feuerstelle|glut|feuer|topf

### thing.herd_tam.look.default
Eine kleine Feuerstelle aus Feldsteinen, ein Eisenhaken, ein Topf mit Grützeresten, daneben Tams Stuhl mit der durchgesessenen Mulde. Unter dem Rost steht ein flaches Steinbecken, trocken, voll mit Spänen.

### thing.herd_tam.use.waermen
Du schürst das Feuer und schiebst glühende Steine ins Becken darunter, gießt Wasser nach. Es dampft. Lir rückt näher, bis ihr Gesicht im Dampf steht. Tam sieht zu, den Blick auf seinen Händen, und sagt nichts.

### thing.herd_tam.use.warm
Der Herd ist warm. Tam hat nichts gesagt, und er sagt auch jetzt nichts.

### thing.herd_tam.use.default
Du schürst den Herd, das Feuer knistert, der Topf beginnt zu ticken. Tam sieht zu und sagt nichts.

## Lampengang

### thing.lampen.name
Lampen

### thing.lampen.alias
lampen|dochte|dochten|lampengang|tonschalen

### thing.lampen.look.default
Tondochte in Fischöl, in Schalen an Eisenhaken längs der Wand, jede eine Armlänge über deinem Kopf. Der Ruß darüber ist alt und glänzt. Vom Treppenabsatz bis zum Schwellenhaus zählst du neun.

### thing.lampen.look.an
Jede Flamme steht für sich, und zusammen zeichnen sie den Gang bis hinunter zum Schwellenhaus, eine Perlenschnur aus Gelb. Der Docht spuckt kleine Funken, Fischöl riecht warm. Ein Haus, in dem niemand wartet, und alle Lichter brennen.

### thing.lampen.use.anzuenden
Du führst den Haken von Docht zu Docht. Das Fett fängt zögernd, dann steht die Flamme. Bei der letzten drehst du dich nicht um. Draußen im Sund wartet jemand, das weißt du. Du siehst es nicht.

### thing.lampen.use.schon
Sie brennen. Mehr gibt es hier nicht zu tun.

### thing.lampen.use.ohne
Die Dochte hängen zu hoch für deine Hand. Du brauchst den Lampenhaken.

## Schwellenhaus

### thing.schwellenstein.name
Schwellenstein

### thing.schwellenstein.alias
stein|schwellenstein|schwelle|zeichen

### thing.schwellenstein.look.default
Ein flacher Stein, in der Mitte von hundert Gaben ausgehöhlt, an den Kanten glattgegriffen. Zeichen sind hineingeritzt, so abgenutzt, dass die Finger sie eher erkennen als die Augen. Du kannst keines davon lesen.

### thing.schwellenstein.look.schwelle
In der Mulde stehen zwei Zeichen nebeneinander. Das eine kennst du aus Lirs Ruß, die Flamme: [[word:flutworte.licht]]. Das andere ist in jede Kante des Steins geritzt und steht dort, wo die Gaben liegen: [[word:flutworte.schwelle]].

### thing.schwellenstein.use.legen
Du schlägst das Tuch auf und legst alles Stück für Stück auf den Stein: das Eisen links, die Seile rechts, die Töpfe in die Mitte, die Siegel nach oben. Dann trittst du zurück. Jetzt wird gewartet.

### thing.herd.name
Wasserherd

### thing.herd.alias
wasserherd|herd|becken|glutsteine|glutstein

### thing.herd.look.default
Ein rundes Steinbecken, kniehoch, in dem Glutsteine unter dem Wasser zwischen Rot und Dunkel wechseln. Dampf steigt auf. Der Rand ist an einer Stelle glatt und niedrig gerieben, von kleinen Händen, die sich festhielten, Jahr um Jahr.

### thing.herd.use.waermen
Du nimmst zwei frische Glutsteine aus dem Korb und lässt sie ins Wasser gleiten. Es zischt. Lir rutscht, ohne aufzusehen, näher an den Rand, bis ihr der Dampf ins Gesicht steht.

### thing.herd.use.warm
Die Steine glühen noch. Das Wasser ist warm, wie es sein soll.

### thing.herd.use.default
Du legst Glutsteine ins Becken, das Wasser dampft. Nichts am Wasserherd antwortet.

### thing.feuerherd.name
Feuerherd

### thing.feuerherd.alias
feuerherd|rost|asche|herd oben

### thing.feuerherd.look.default
Leerer Rost, graue Asche, eine Rußspur an der Wand bis zur Decke. Hier kochen die Talleute, wenn das Haus ihnen gehört. Heute hängt kein Topf darüber, und unten brennt der andere Herd.

### thing.flutpforte.name
Flutpforte

### thing.flutpforte.alias
flutpforte|pforte|klappe|tür|tuer|riegel

### thing.flutpforte.look.default
Niedrig und rund, knapp über dem Boden, Holz mit Eisenband, am unteren Rand weiß verkrustet. Der Riegel ist innen glatt gegriffen, in einer Höhe, die nicht zu deiner Hand passt.

### thing.tangnest.name
Tangnest

### thing.tangnest.alias
nest|tangnest|mulde|algen

### thing.tangnest.look.default
Eine Mulde am Wasserherd, Tang zu einem Nest geschichtet, feucht und warm. Etwas darin hebt und senkt sich, langsam. Du beugst dich darüber.

### thing.tangnest.look.leer
Die Mulde im Tang, noch warm. In der Mitte ein kleiner Abdruck, flach, von jemandem, der sich eingerollt hatte.

### thing.pfandzeichen.name
Halszeichen

### thing.pfandzeichen.alias
halszeichen|zeichen|anhänger|anhaenger|band

### thing.pfandzeichen.look.default
Eine Salzglasscheibe, daumengroß, an einem Seegrasband um Lirs Hals. Ein Zeichen ist eingeritzt, zwei Bögen, die sich nicht ganz berühren. Lir legt die Hand darüber, dann hält sie es dir hin und rührt sich nicht.

## Unterdorf, Äcker, Furt

### thing.pegelstab.name
Pegelstab

### thing.pegelstab.alias
pegelstab|stab|pfahl|kerben|pegel|kerbe

### thing.pegelstab.look.default
Ein Pfahl, für jede Flut eine Kerbe und daneben der Tag im Mähmond, an dem das Wasser die Marke erreichte. Die alten Kerben stehen in einer Reihe, alle neben der Sechsundzwanzig. Dann werden die Zahlen kleiner: vierundzwanzig vor vierzehn Jahren, eine Daumenbreite tiefer, siebzehn vor sieben Jahren, eine Handbreit tiefer. Neben dieser Kerbe stehen neun kurze Striche.

### thing.beschluss.name
Ratsbeschluss

### thing.beschluss.alias
beschluss|anschlag|zettel|ratsbeschluss

### thing.beschluss.look.default
Ein Anschlag am Pfosten, mit Schmiedenägeln befestigt, das Siegel des Rates in rotem Wachs, darunter Odalys' Unterschrift, gerade und ohne Schnörkel. „Das Siel wird bei der nächsten Ebbe geschlossen. Die Alten bleiben."

### thing.brunnen.name
Brunnen

### thing.brunnen.alias
brunnen|eimer|brunnenring|kette

### thing.brunnen.look.default
Steinring mit Eimerkette, ein Schöpfeimer aus Eiche. Du schöpfst und trinkst. Das Wasser schmeckt nach Salz und ein wenig nach Eisen. Wenna sagt, es habe früher nach Stein geschmeckt.

### thing.salzglas.name
Salzglas

### thing.salzglas.alias
salzglas|glas|glasscheibe|scheibe

### thing.salzglas.look.default
Eine blinde Glasscheibe in der Gassenmauer, milchig geworden. Jemand hat ein Zeichen hineingeritzt, siebenmal übereinander, die siebte Kerbe tief wie ein Fingernagel: [[word:flutworte.jahr]]. Die ersten sechs hat das Salz fast aufgezehrt.

### thing.brutringe.name
Steinringe

### thing.brutringe.alias
steinringe|ringe|feenringe|brutringe|ring

### thing.brutringe.look.default
Flache Steine, im Kreis in den Boden gesetzt, groß genug, dass zwei Kinder sich darin ausstrecken könnten. Der Pflug zieht Bögen darum, seit es Äcker gibt. Innen ist der Schlick feucht und warm, als hätte bis eben jemand darin gelegen.

### thing.tang.name
Tang

### thing.tang.alias
tang|tanggarten|tanggärten|gestell|stangen

### thing.tang.look.default
Tang hängt auf Stangen, schwarzgrün, eingerollt wie Wäsche. Der Schlick an deinen Fingern riecht nach Jod und nach Keller. Dahinter stehen die Ähren hoch, sechs Jahre nach dem letzten Wasser.

### thing.furtsteine.name
Furtsteine

### thing.furtsteine.alias
steine|furtsteine|trittsteine|furt

### thing.furtsteine.look.default
Flache Trittsteine quer durch den Fluss, Moos an den Flanken. Der dritte ist hell und an der Kante glatt, als hätten viele die Hand darauf gelegt, ohne hinüberzugehen. Das Wasser läuft schneller an ihnen vorbei, als es nötig hätte.

### thing.kahn.name
Kahn

### thing.kahn.alias
kahn|boot|brannochs kahn

### thing.kahn.look.default
Brannochs Kahn auf dem Slip: schmal, geteert, die Ruder quer über der Bank. In die Bank sind Kerben geschnitten, jede eine Überfahrt mit Steinen für den Deich.

### thing.kahn.use.default
Du schiebst den Kahn über den Slip, bis das Heck schwimmt, und bindest ihn an. Er liegt tief und ruhig. Von jetzt an kommst du auch dorthin, wo kein Boden mehr ist.

### thing.kahn.use.fremd
Der Kahn gehört Brannoch. Ohne seine Hand schiebst du ihn nicht ins Wasser.

## Mühle, Becken, Rathalle, Turm

### thing.buecher.name
Mühlbücher

### thing.buecher.alias
buecher|bücher|mühlbücher|muehlbuecher|buch|zahlen

### thing.buecher.look.default
Schmale Bücher in Reihen: eine Spalte Datum, eine Pegel, eine Uhrzeit. Der Schreiber hat jeden Überlauf der Becken verzeichnet, rote Striche unter den hohen. Die Reihen laufen vierzehn Jahre zurück. Mehr als Zahlen erkennst du nicht.

### thing.buecher.look.klar
In der Spalte daneben hat der Schreiber vermerkt, wann unten im Tal das Wasser stieg: am Tag des Überlaufs, nie vorher. Seit vierzehn Jahren rückt jede Zeile früher ins Jahr. Rot unterstrichen steht dort der siebzehnte Tag des Mähmonds, vor sieben Jahren. Du kennst den Tag.

### thing.muehlrad.name
Mühlrad

### thing.muehlrad.alias
muehlrad|mühlrad|rad|wasserrad

### thing.muehlrad.look.default
Das Rad dreht sich zäh in seinem Trog, Salzkruste auf den Schaufeln, die bei jeder Runde knackt. Es treibt die Sägen. Sein Wasser kommt von oben, aus dem Becken am Hang, in einem Strahl, der dicker ist als vor zehn Jahren.

### thing.becken_mauer.name
Beckenmauer

### thing.becken_mauer.alias
mauer|beckenmauer|salzlinien|linien|beckenwand

### thing.becken_mauer.look.default
Die Mauer ist innen weiß gebändert: Salzlinien, jede ein Überlauf. Die unteren stehen weit auseinander, eine Elle, eine Hand, und im Salz stecken Spreu und dürres Gras, wie der Wind sie nach der Ernte bringt. Weiter oben liegen sie dicht wie Seiten in einem Buch, und im Salz stecken grüne Halme. In der obersten, noch feuchten, sitzt eine Blüte, die sich nie geöffnet hat.

### thing.ratstisch.name
Ratstisch

### thing.ratstisch.alias
ratstisch|tisch|rat

### thing.ratstisch.look.default
Eiche, so lang, dass die Bank an beiden Enden umgesetzt werden musste. Messerkerben, Wachsflecken, Ringe von Bechern. Die Plätze sind blank gerieben, nur Odalys' Platz in der Mitte hat eine Kuhle.

### thing.glocke.name
Flutglocke

### thing.glocke.alias
glocke|flutglocke|seil

### thing.glocke.look.default
Bronze, an der Lippe grün angelaufen. Das Seil ist auf Armhöhe glatt gegriffen wie ein Geländer. Sie läutet, wenn das Wasser kommt. Zuletzt hat sie es vor sieben Jahren getan.

### thing.glocke.use.spaet
Das Seil hängt schlaff. Du ziehst, der Ton ist da und nützt nichts. Unten steht das Wasser in den Dachkammern. Zu spät.

### thing.glocke.use.schon
Die Glocke hat schon gerufen. Oben auf dem Pfad sind Laternen in Bewegung.

### thing.glocke.use.laeuten
Du hängst dein Gewicht ans Seil. Der Ton rollt hinaus, über die Dächer, den Hang hinauf. Zuerst nichts. Dann kommt oben auf dem Treckpfad Bewegung, Laternen, jemand ruft.

### thing.tafel.name
Tafel

### thing.tafel.alias
tafel|steintafel|pakttafel|pakt

### thing.tafel.look.default
Die Steintafel des ältesten Pakts, mannshoch, in zwei Reihen beschrieben, Flechten in jeder Rille. Du kannst sie nicht lesen. Ganz unten sind zwei Kinderhände nebeneinander in den Stein gedrückt, die eine schmaler, die Finger länger.

### thing.tafel.look.pfand
Unten neben den Kinderhänden steht ein Zeichen aus zwei Bögen, die sich nicht ganz berühren, dasselbe wie an Lirs Hals: [[word:flutworte.pfand]]. Daneben das Zeichen aus ihrem Ruß: [[word:flutworte.kind]]. Links und rechts je ein Paar. Jedes Kind trägt das Zeichen am Hals und steht auf der Seite des anderen.

### thing.herd_rathalle.name
Herd der Rathalle

### thing.herd_rathalle.alias
herd|kamin|glut|feuer|feuerstelle

### thing.herd_rathalle.look.default
Ein Herd, in dem man einen Ochsen braten könnte, ohne Glut. Darüber hängt eine Tafel: Odalys' Anordnung, ihn trocken zu halten, mit Datum und Siegel. Das Becken darunter ist mit einer Holzplatte abgedeckt.

### thing.herd_rathalle.use.waermen
Du hebst die Platte ab, gegen Odalys' Anordnung, und lässt Glutsteine ins Becken fallen. Dampf steigt auf. Lir rückt bis an den Rand und streckt die Hände hinein.

### thing.herd_rathalle.use.warm
Der Herd gibt Wärme ab. Die Tafel darüber hängt, wie sie hing.

### thing.herd_rathalle.use.default
Du legst Glutsteine in den Herd der Rathalle. Er bleibt dunkel, wie Odalys es angeordnet hat. Die Platte liegt, wo sie liegt.

## Werkstatt, Deich, Siel, Klippe

### thing.deichplan.name
Deichplan

### thing.deichplan.alias
plan|deichplan|zeichnung|leinen

### thing.deichplan.look.default
Der Plan des Ewigen Deichs auf Leinen, in Tusche, der Maßstab eine geknotete Schnur an der Kante. Das Siel am Ende ist ein Kreuz in einem Kasten. Daneben Selas Hand: ein Fragezeichen, durchgestrichen, ein zweites, ein drittes, kleiner.

### thing.schuetz.name
Schütz

### thing.schuetz.alias
schuetz|schütz|schleuse|winde

### thing.schuetz.look.default
Eine hölzerne Schleuse in einem Eichenrahmen, zwei Ketten, die Winde mit Kurbel, Rost an den Gliedern. Im Rahmen sitzen Zapfenlöcher für eine zweite Lage Bohlen, leer.

### thing.schuetz.use.noch
Du fasst die Kurbel. Das Schütz steht, das Wasser dahinter liegt noch tief unter der Krone. Noch hält es. Wenn das Wasser an die Krone steigt, muss hier jemand entscheiden.

### thing.schuetz.use.jetzt
Du legst beide Hände an die Winde. Das Wasser steht an der Krone, und das Holz zittert unter deinen Handflächen.

### thing.keile.name
Keile

### thing.keile.alias
keile|keil|hammer|holzkeile

### thing.keile.look.default
Keile aus gepresster Eiche, vorn daumendick, armlang, in Halterungen am Rahmen. Daneben lehnt ein schwerer Hammer, der Stiel schwarz von Händen. Wer die Keile schlägt, hält das Siel.

### thing.lichter.name
Lichter

### thing.lichter.alias
lichter|licht|lichter im sund|sund

### thing.lichter.look.default
Draußen im Sund stehen Lichter unter der Oberfläche, Reihe hinter Reihe, bleich wie Mond in Milch. Sie bewegen sich nicht. Sie warten, wie man vor einer Tür wartet, die man schon einmal offen gesehen hat.

## Treckpfad, Lager, Schrein

### thing.grab.name
Ansels Grab

### thing.grab.alias
grab|steinhaufen|ansel|ansels grab

### thing.grab.look.default
Ein Haufen Feldsteine am Wegrand, so hoch wie ein Kind. Auf dem obersten ist eingeritzt: Ansel Venn, und ein Tag, der siebzehnte des Mähmonds, vor sieben Jahren. Moos wächst nur an der Nordseite. Auf der Südseite ist der Stein glatt, wo jemand darüberstreicht.

### thing.feuer.name
Lagerfeuer

### thing.feuer.alias
feuer|lagerfeuer|glut|kessel

### thing.feuer.look.default
Ein Kessel hängt über der Glut, Kinder sitzen rundum, die nicht schlafen. Jemand summt, hört auf, summt weiter, ein Lied ohne Ende, das zwischen den Zelten wandert.

### thing.karren.name
Treckkarren

### thing.karren.alias
karren|wagen|treckkarren

### thing.karren.look.default
Beladene Karren: Hausrat, Hühnerkäfige, obenauf ein Spielzeugboot aus Rinde. Ein Karren steht leer, die Deichsel gehoben, bereit für die, die noch kommen sollen.

### thing.scheiben.name
Glasbilder

### thing.scheiben.alias
scheiben|glasbilder|bilder|glas

### thing.scheiben.look.default
Rund um die Kuppel Glasbilder, dick und blaugrün, vom Wasser matt geschliffen. Auf allen dasselbe: Kinder, mal mit Füßen, mal mit Flossen, Hand in Hand, im selben Sand die Spuren beider nebeneinander. Am unteren Rand jeder Scheibe steht ein einziges Zeichen: [[word:flutworte.eins]].

## Warten und Singen

### thing.warten.warten.sturm
Du wartest. Der Wind treibt die Gischt waagerecht, das Wasser kommt in Stößen, jeder lauter als der vorige. Die Zeit läuft ab, ohne dich zu fragen.

### thing.warten.warten.default
Du wartest. Eine Stunde geht, das Wasser steigt eine Handbreit.

### thing.singen.singen.klippe
Du summst Lirs Ton über den Sund hinaus. Zuerst nichts. Dann wandert ein Licht aus der Reihe, ein zweites, und von draußen kommt ein Ton zurück, tiefer als deiner, und mit ihm ein Zeichen im Wasser: [[word:flutworte.heim]]. Sie halten dich für Lir.

### thing.singen.singen.klippe_wieder
Du summst, und die Lichter antworten, ein Stück näher als zuvor, mit demselben Ton.

### thing.singen.singen.lir
Du summst Lirs Ton. Sie hebt den Kopf, summt zwei Takte mit, schief, dann richtig, und rückt zu dir. Die Hände, die eben noch an deinem Ärmel zupften, werden still. Das Zittern lässt nach.

### thing.singen.singen.default
Du summst den Ton. Nichts antwortet, nur das Wasser, das den Takt hält.
```

File: `assets/aura-saga/stories/fantasy/text/de/03-figuren.md`

```md
# Figuren

## Meister Tam

### person.tam.name
Meister Tam

### person.tam.alias
tam|meister|meister tam|schwellenwart|lehrmeister|alter

### person.tam.look.default
Tam, siebzig, liegt auf der Seite, die Hüfte in Leinen gebunden. Sein Gesicht ist ruhig, seine Hände sind es nicht: Sie ziehen an der Decke, glätten sie, ziehen wieder. Siehst du ihn an, sieht er zur Kerze.

### greet.tam.lir
Tam sieht zur Wand, nicht zum Kind. „Sie friert“, sagt er leise. „Nimm meine Decke. Nimm sie ihr, ehe ich es mir anders überlege.“

### greet.tam.wieder
„Noch da.“ Er winkt mit zwei Fingern, müde. „Geh, Mädchen. Das Wasser wartet nicht auf Fragen.“

### greet.tam.default
„Mirren.“ Er zieht die Decke gerade. „Die Lampen brennen nicht von selbst. Und der Haken, halt ihn wie ein Messer, nicht wie einen Besen.“

### topic.tam.tabu.label
Das Tabu

### topic.tam.tabu.1
„Sechs Jahre das Land. Ein Jahr das Wasser. Und keiner, der den anderen sieht.“ Er hält inne. „So steht es. So hat es gehalten.“

### topic.tam.tabu.2
„Dreihundert Jahre, Mädchen. Ohne Blut. Mein Meister sagte es mir, seiner ihm: Was man sieht, darum streitet man. Das Nichtsehen — das ist der Frieden. Nichts sonst.“

### topic.tam.eintrag.label
Der Eintrag

### topic.tam.eintrag.1
Seine Hand fährt zum Buch, bleibt in der Luft stehen. „Das Zeichen am Rand. Du kennst es.“ Er atmet aus. „Lass. Nein. Bleib da, ich sag es jetzt, ehe ich —“

### topic.tam.eintrag.2
„Sieben Jahre. Neun Tage vor der Zeit. Das Wasser stand schon im Herd, und sie stand daneben, nass bis ins Haar. Sie malte mir ein Zeichen in den Ruß. Kind. Mehr nicht.“

### topic.tam.eintrag.3
„Ich bin die Treppe hinauf. Die Tür zu. Im Buch habe ich den Rand verwischt, mit dem Daumen.“ Er sieht dich an, zum ersten Mal. „Ich habe hingesehen. Im selben Jahr nahm die Furt Ansel.“

### topic.tam.gestaendnis.label
Das Halszeichen

### topic.tam.gestaendnis.1
Er sieht das Salzglas am Band, und seine Hände hören auf. Lange. „Salz und Glas“, sagt er. „So trug man es, als es noch Brauch war. Ich dachte, die Mulde im Buch sei das Letzte davon.“

### topic.tam.gestaendnis.2
„Unten am Herd, vor sieben Jahren, neun Tage zu früh. Eine Frau. Sie zeichnete ins Rußbett das Zeichen für Kind. Ich wusste, was der alte Tausch will. Ich wusste es genau.“

### topic.tam.gestaendnis.3
„Ich bin gegangen. Keine Antwort, kein Wort ins Buch, nur ein verwischter Rand. Im selben Jahr ertrank Ansel, und ich habe geschwiegen.“ Er schließt die Augen. „Jetzt haben sie das Kind gebracht.“

## Lir

### person.lir.name
Lir

### person.lir.alias
lir|kind|mädchen|maedchen|naar|naar-kind|naarkind

### person.lir.look.default
Ein Mädchen von etwa acht Jahren, das Haar nass, Schlick unter den Fingernägeln. Es zittert, wenn der Wind in den Gang fährt. Am Hals hängt ein Stück Salzglas an einem Band, mit Zeichen. Es beobachtet jede deiner Hände.

### topic.lir.lampe.label
Die Laterne zeigen

### topic.lir.zeichnung.label
Zeichnen lassen

### topic.lir.zeichen.label
Das Halszeichen

### topic.lir.meer.label
Zum Meer zeigen

### topic.lir.mitkommen.label
Im Kahn mitnehmen

## Odalys Venn

### person.odalys.name
Odalys Venn

### person.odalys.alias
odalys|venn|müllermeisterin|muellermeisterin|ratsvorsitzende|meisterin

### person.odalys.look.default
Odalys, Müllermeisterin und Vorsitzende des Rats: gerade im Rücken, Mehl in den Ärmelfalten, eine Wachstafel mit eng gesetzten Zahlen in der Linken. Ihre Hände sind ruhig. Sie sieht dich an, als zählte sie dich.

### greet.odalys.verraten
Sie dreht die Winde weiter und sieht nicht auf. „Du. Gut. Steh an der Kette, wenn du schon hier bist.“

### greet.odalys.sturm
„Wasser an der Krone in einer Stunde, Becken drei und vier laufen über.“ Sie wischt sich Regen aus dem Gesicht. „Fass an oder halt dich fest.“

### greet.odalys.wieder
„Vierzehn Jahre, drei Alte, ein Deich“, sagt sie, ohne von der Tafel aufzusehen. „Mehr Rechnung gibt es nicht. Frag, was du fragen willst.“

### greet.odalys.default
Sie hebt den Blick von der Wachstafel. „Mirren. Der Treck ist oben, die Lampen sind dein Teil. Meiner ist der Rest. Was brauchst du?“

### topic.odalys.deich.label
Der Deich

### topic.odalys.deich.1
„Vor vierzehn Jahren sind auf dem Weg nach oben drei Alte gestorben. Meine Mutter die zweite, am vierten Tag, im Regen, auf einem Karren ohne Plane. Ich habe die Tage gezählt.“

### topic.odalys.deich.2
„Der Deich schließt den Sund. Dann bleibt das Wasser draußen, und niemand mehr stirbt auf dem Weg nach oben. Das ist die ganze Rechnung, Mirren. Sie geht auf.“

### topic.odalys.lir.label
Das Kind

### topic.odalys.lir.1
„Sie hat Gerstenbrei gegessen und ein Tuch bekommen. Ich bin nicht ihr Feind. Aber sie kommen früher, Mirren, und das hier ist der Beweis, der an meinem Tisch sitzt. Der Deich muss zu.“

### topic.odalys.lir.2
Auf der Bank neben dem Kind ist ein Platz frei geblieben, schon den ganzen Morgen. „Seit gestern Abend weiß es das Dorf“, sagt Odalys. „Jorun hat die Riegel verdoppelt. Ich habe mich neben sie gesetzt. Das zählt auch.“

### topic.odalys.rat.label
Vor den Rat

### topic.odalys.rat.1
„Du willst vor den Rat. Dann komm. Er sitzt in der Rathalle. Die Ebbe wartet nicht, und ich auch nicht.“

### topic.odalys.beweise.label
Beweise vorlegen

### topic.odalys.beweise.1
Sie liest Mirrens Zahlen, den Finger an den Spalten, wie sie jede Tafel liest. Beim siebzehnten Tag des Mähmonds hält der Finger an. „Den kenne ich“, sagt sie. „Besser als jeden anderen.“

### topic.odalys.beweise.2
„Dann waren es meine Becken.“ Sie sagt es zur Winde hin, ruhig. „Die Alten sterben trotzdem auf dem Treck, das nehme ich nicht zurück. Ob das Schütz so bleibt, entscheide ich, wenn ich weiß, was das Wasser will.“

### topic.odalys.beweise_duenn.label
Mit ihr rechnen

### topic.odalys.beweise_duenn.1
Sie liest, was du hast, Blatt für Blatt. „Das sind Zahlen. Gute Zahlen, jemand hat sauber gezählt.“ Sie legt die Blätter zusammen, bündig an den Kanten.

### topic.odalys.beweise_duenn.2
„Aber ich brauche den Tag, an dem es anfing, und einen, der es gesehen hat. Beides fehlt. Bring es mir, solange das Wasser unter der Krone steht, dann rechne ich neu.“

### topic.odalys.verrat.label
Mit Odalys reden

### topic.odalys.verrat.1
Sie steht an der Winde, das Wasser läuft ihr aus dem Ärmel. „Das Schütz klemmt. Jemand hat Keile gesetzt, und ich weiß jetzt, wer die Hand dazu geliehen hat.“

### topic.odalys.verrat.2
„Du hast gewählt, ohne mich zu fragen. Das ist dein Recht.“ Sie sieht dich an, ohne Härte. „Ich sage nur, dass ich es sehe. Und dass ich es mir merke.“

## Sela Venn

### person.sela.name
Sela Venn

### person.sela.alias
sela|venn|freundin|zeichnerin|bauzeichnerin

### person.sela.look.default
Sela, achtzehn, Odalys' Tochter: Tusche am Daumen, Leinenrollen unterm Arm, ein Bleistift hinter dem Ohr und einer im Haar. Ihr Blick springt zwischen dir und der Tür hin und her, als käme jeden Augenblick jemand herein.

### greet.sela.sturm
„Eine Elle unter der Krone! Keil, Hammer, nein, da, nicht dahin, DA!“ Sie hat Gischt in den Wimpern und keinen Atem übrig.

### greet.sela.wieder
Sie zieht dich hinter einen Pfosten, die Stimme gesenkt. „Und? Hat sie gegessen? Komm näher, die Wand hier hat Ohren. Meine Mutter hat sie gebaut.“

### greet.sela.default
Sie rollt Leinen ein, schiebt den Bleistift ins Haar. „Mirren! Nicht jetzt, die Tusche trocknet. Nein, doch, jetzt. Was ist?“

### topic.sela.buecher.label
Die Bücher

### topic.sela.buecher.1
„Gib her. Linke Spalte der Tag, rechte der Stand im Becken. Siehst du: immer wenn die Zahl über die Vierzehn springt, läuft es über. Und im Tal? Stoß. Stoß. Stoß. In derselben Woche.“

### topic.sela.buecher.2
„Das sind unsere Becken.“ Sie wischt die Tusche nicht ab, die ihr über die Hand läuft. „Meine Mutter führt die Spalten selbst. Sie weiß, dass sie stimmen. Sag ihr nicht, dass ich es gesagt habe.“

### topic.sela.lir.label
Das Kind

### topic.sela.lir.1
Der Stift steht still. „Ein Kind. Allein, unten am Herd? Warte. Sag es noch einmal von vorn, ganz langsam, ich muss es mir aufzeichnen, sonst glaub ich es nicht.“

### topic.sela.lir.2
Sie liest in Mirrens Schrift, was im Buch steht: {record:lir}. „Das ist ehrlich“, sagt sie. „Ehrlich ist bei uns zu Hause gefährlich. Meine Mutter liest dieses Buch. Nicht heute, aber sie liest es.“

### topic.sela.siel.label
Das Siel

### topic.sela.siel.1
„Dann zeig ich dir, was ich nie gezeigt habe. Das Schütz sitzt auf zwei Auflagern. Treibst du die unteren Keile quer, steht es fest. Offen. Für immer, oder bis jemand sägt.“

### topic.sela.siel.2
„Und das andere: Geschlossen hält es eine stille Flut, mehr nicht. Im Sturm muss die ganze Nacht jemand die Keile nachschlagen, sonst nimmt es den Deich mit. Ich hab es dreimal gerechnet.“

### topic.sela.nacht.label
Die Nacht

### topic.sela.nacht.1
„Keil drei, vier Schläge, dann warten, bis es zieht. Fünf! Nein, vier. Nicht gegen die Faser, es spaltet! Gut. Noch mal. So.“

### topic.sela.nacht.2
„Du hältst die Kette, Mirren. Nicht lockern, bis ich die Hand hebe.“ Sie sieht, wo ihre Mutter steht, und wird leiser. „Wenn es dir recht ist. Bitte.“

## Brannoch

### person.brannoch.name
Brannoch

### person.brannoch.alias
brannoch|fährmann|faehrmann|bootsbauer|fremder

### person.brannoch.look.default
Brannoch, breit wie sein Kahn, die Mütze tief in der Stirn, Teer in jeder Handlinie. Er spricht Arrun mit dem Singsang der Küste, wo er herkommt, und lässt jeden Satz kürzer enden, als man erwartet.

### greet.brannoch.sturm
Er hält mit beiden Händen einen Keil gegen das Holz. „Wetter für Dorsche, nicht für Leute! Halt dich an was Festem, Trockenfuß!“

### greet.brannoch.default
Er sieht kaum auf. „Landratte. Der Kahn ist nicht zu verleihen, aber reden kostet nichts. Noch nicht.“

### topic.brannoch.steine.label
Die Steine

### topic.brannoch.steine.1
„Zwölf Fuhren die Woche, Basalt vom Bruch. Der Deich frisst, was ich fahre. Steht er, setzt keiner mehr über den Sund. Dann hab ich mir mein Ende selbst gemauert.“

### topic.brannoch.steine.2
„Ich fahre, was bezahlt wird. Streit um Dinge, die ich nicht verstehe, ist wie Seegang im Ofen: viel Lärm, nichts drin.“ Er spuckt über die Kante. „Aber die Steine bleiben gut.“

### topic.brannoch.kahn.label
Der Kahn

### topic.brannoch.kahn.1
Er mustert dich von den Stiefeln bis zur Stirn. „Du hast was gesehen. Man erkennt es am Gang. Wer nach dem Kahn fragt, hat es mit Wasser zu tun.“

### topic.brannoch.kahn.2
„Nimm ihn. Pech an die Nähte, wenn er leckt, und der Bug zeigt immer zum Wasser, nie zum Land. Ich frag nicht, wozu.“ Er tippt an die Mütze. „Gebraucht ist er mir lieber als gestanden.“

### topic.brannoch.naar.label
Ein Kind und die Seinen

### topic.brannoch.naar.1
Er schnitzt weiter an einem Dollen und hört dir zu, ohne aufzusehen. „Acht Jahre, sagst du. Und allein im Haus, mit nassem Haar.“ Das Messer stockt. „Bei uns an der Küste hätt man sie auf der Stelle heimgebracht.“

### topic.brannoch.naar.2
„Ein Kind gehört zu seinen Leuten. Welche das sind, sagt einem das Kind. Sag, wann, und ich leg ab.“ Er grinst, schief. „Der Rat braucht ohnehin einen Fremden, dem man was anhängt.“

### topic.brannoch.verdacht.label
Der Verdacht

### topic.brannoch.verdacht.1
„Sie sagen, ein Fremder hat die Keile gesetzt. Hört man bis hierher.“ Er klopft den Keil fester. „Ist ja auch einer da, der nicht von hier ist.“

### topic.brannoch.verdacht.2
„Wer sonst, hm? Der mit dem Kahn, der Zugezogene.“ Er hebt die Schultern. „Stimmt sogar. Nur hab ich dich nie gefragt, wessen Hand es war, und dabei bleibt es.“

## Gwyll

### person.gwyll.name
Gwyll

### person.gwyll.alias
gwyll|älteste|aelteste|alte|gwyll von den hochweiden

### person.gwyll.look.default
Gwyll, Älteste der Hochweiden, wettergegerbt, ein Stock aus Weißdorn in der Faust. Sie summt beim Reden, halbe Töne zwischen den Sätzen, und sieht dabei über die Köpfe hinweg hinab ins Tal, als müsste sie es zählen.

### greet.gwyll.default
Sie summt, bricht ab. „Setz dich ans Feuer, Lampenträgerin. Das Dorf rückt zusammen, alle sieben Jahre, und rückt wieder auseinander, kaum dass die Karren leer sind.“

### topic.gwyll.paktlied.label
Das alte Lied

### topic.gwyll.paktlied.1
„Sie ziehen ihre Kinder in unserem Wasser groß“, singt sie, tief und gerade. „Sechs Jahre Korn, ein Jahr die Flut, was sie uns lassen, tragen wir als Brot.“ Dann hört sie auf, als sei ihr der Atem ausgegangen.

### topic.gwyll.paktlied.2
„Mein Großvater sang es beim Packen, ich singe es beim Packen. Wessen Kinder, hab ich nie gefragt.“

### topic.gwyll.treck.label
Was der Treck kostet

### topic.gwyll.treck.1
„Auf jedem Treck sterben ein, zwei, drei Alte. Ich habe sie alle begraben, die Steine kenne ich beim Namen. Das ist der Preis, und keiner im Lager bestreitet, dass es einer ist.“

### topic.gwyll.treck.2
„Aber sieh dir das Feuer an. Sechs Jahre sitzt jeder hinter seinem Zaun. Dann schlafen sie nebeneinander, teilen den Kessel, streiten sich satt. Der Weg macht aus Höfen ein Dorf.“

### topic.gwyll.lir.label
Das versteckte Kind

### topic.gwyll.lir.1
„Hinter dem Karren, wo kein Fremder vorbeikommt. Die Kinder wissen es und tun, als wüssten sie es nicht. Das können sie besser als wir.“ Sie nickt hinab ins Tal. „Wenn die Glocke läutet, laufen meine Jungen.“

### topic.gwyll.lir.2
„Erfährt es das Dorf, hört man auf, mir zu trauen. Das nehme ich auf mich. Ich habe den Preis gezahlt, bevor ich sie hinter den Karren setzte.“ Kein Zittern in der Stimme. Nur der Stock klopft.

### topic.gwyll.warnen.label
Das Lager warnen

### topic.gwyll.warnen.1
Kaum hast du „Dachkammern“ gesagt, hebt sie die Hand. „Wie hoch?“ Du sagst es. „Schon gut.“

### topic.gwyll.warnen.2
Der Stock schlägt auf den Boden, zweimal. „Hinab, alle Jungen und Mädel! Je zwei an eine Tür, Tragetücher mit! Wer eine Alte trägt, trägt sie bis zum Pfad, nicht weniger!“

### topic.gwyll.zu_spaet.label
Zu spät

### topic.gwyll.zu_spaet.1
Du redest, und sie sieht nicht dich an, sondern das Wasser, das im Mondlicht steigt. Sie lässt dich ausreden. Der Stock bleibt still.

### topic.gwyll.zu_spaet.2
Fast gesungen sagt sie es: „Zu spät. Das Wasser steht in den Dachkammern.“ Dann leiser: „Wer Namen kennt, soll sie jetzt nennen. Das können wir noch.“

## Wenna

### person.wenna.name
Wenna

### person.wenna.alias
wenna|oma|großmutter|grossmutter|grossmama|großmama

### person.wenna.look.default
Wenna, einundachtzig, deine Großmutter, am Fenster der Dachkammer. Eine kleine Hand liegt auf dem Rahmen, die andere hält ein blaues Tuch, das sie mit Absicht wehen lässt, sobald sie dich sieht.

### greet.wenna.default
„Da ist sie ja, mein Lehrling. Dreh dich, lass sehen, ob Tam dich anständig füttert. Nein, bleib stehen, du bist dünn geworden.“

### topic.wenna.gabe.label
Die Gabe

### topic.wenna.gabe.1
„Dreimal geprüft. Sicheln, Nägel, Angelhaken, alles ins blaue Tuch gewickelt. Der Honig ist mit Wachs versiegelt, und im Wachs sitzt mein Daumen, die kleine Mulde, die seit dem Sturz da ist.“

### topic.wenna.gabe.2
„Leg es gerade hin, sie sehen am Stein, ob man sich Mühe gegeben hat. Und dann geh, ohne dich umzudrehen. Das ist der schwerste Teil. Der Rest ist Schleppen.“

### topic.wenna.bleiben.label
Warum bleibst du?

### topic.wenna.bleiben.1
„Elf Trecks. Beim ersten war ich vier und habe gejubelt. Beim vierten trug ich deinen Großvater hinauf, und oben erkannte er mich nicht mehr. Beim letzten hat mich ein Kind vom Karren gehoben. Ein Kind.“

### topic.wenna.bleiben.2
„Der Rat hat es versprochen, Odalys selbst, die Hand auf dem Herd. Ich glaube ihr.“ Das Tuch bewegt sich. „Man glaubt, wem man glauben will, Mirren. Das weiß ich auch. Und glaube trotzdem.“

### topic.wenna.treck.label
Der letzte Treck

### topic.wenna.treck.1
„Alte Furt, vor sieben Jahren. Ich sitze auf dem letzten Karren und sehe Ansel Venn mitten im Wasser, einen Alten auf dem Rücken. Dann kommt es, neun Tage zu früh, wie eine aufgestoßene Tür.“

### topic.wenna.treck.2
Sie lacht, kurz, über sich. „Und was denke ich in dem Augenblick? Dass mein gutes Tuch im Karren liegt. So ein Narr ist man.“ Das Tuch am Fenster flattert. „Ich hab es gerettet, siehst du?“

## Die Gezeitensprecherin

### person.sprecherin.name
Gezeitensprecherin

### person.sprecherin.alias
sprecherin|gezeitensprecherin|naar|frau|stimme

### person.sprecherin.look.default
Ein Umriss aus bewegtem Wasser, aufrecht, ohne Gesicht, mit Leuchtpunkten, die kommen und gehen wie Atem. Sie hat Haltung, wie jemand, der lange gewartet hat und das Warten nicht als Last trägt.

### greet.sprecherin.wieder
Sie zeigt auf Lir, dann auf dich, und dazwischen ein Zeichen: [[word:flutworte.heim]]. Sie wartet, bis du es gesehen hast.

### greet.sprecherin.default
Sie hebt eine Hand aus Wasser, und über der Hand steht ein Zeichen: [[word:flutworte.kind]]. Daneben ein zweites, kleineres: [[word:flutworte.pfand]]. Sie wartet, bis du beides gesehen hast.
```

File: `assets/aura-saga/stories/fantasy/text/de/04-szenen.md`

```md
# Szenen

<!-- Beats und Wahlbeschriftungen. Zweite Person, Präsens. Lir spricht nie, sie handelt. -->

## Prolog

### beat.prolog.1
Tams Hütte riecht nach Fischöl und Wachs. Der Treck ist heute früh hinaufgezogen, Karren um Karren, und seitdem hat im Unterdorf kein Kind mehr gerufen. Auf der Truhe liegt das Schwellenbuch, aufgeschlagen, die Seite unter dem letzten Eintrag noch leer. Der Wartstab lehnt an der Wand, Kerbe an Kerbe bis zum Griff.

Tam liegt, wo man ihn hingelegt hat, das gebrochene Bein steif unter der Decke. Die Kerze steht neben seinem Kopf. Er hält die Hände flach auf dem Tuch, als müsste er sie am Greifen hindern. Es ist deine erste Übergabe, und du machst sie allein.

### beat.prolog.2
„Die Lampen“, sagt Tam. Er sucht den Satz und findet ihn. „Zünde die Lampen an.“ Seine Zunge fährt über die Lippen. „Leg die Gabe auf den Schwellenstein. Nicht werfen. Legen.“

Du nickst. Er sieht nicht dich an, sondern die Decke.

„Geh. Sieh nicht zurück.“ Ein Atemzug, in dem etwas hängen bleibt. „Die Gabe hat Wenna.“

„Und wenn –“

„Es kommt nichts“, sagt er. „Das ist ja der Sinn.“

### beat.prolog.3
Er greift neben das Lager und reicht dir den Lampenhaken. Der Stiel ist glatt von vielen Händen, nur in der Mitte hat Tams Daumen eine Mulde gedrückt, und deiner passt hinein. Die Laterne daran ist gefüllt, der Docht geschnitten. Wann er das getan hat, weißt du nicht.

„Geh“, sagt er noch einmal und schließt die Augen.

Du gehst hinaus, die Hand um den Griff. Der Abend färbt sich über den Äckern, und der Weg liegt vor dir, leer bis zum Markt.

## Der Fund

### beat.fund.1
Am Wasserherd liegt das Tangnest, eine Mulde aus getrocknetem Tang, die du aus Tams Übergaben kennst, immer leer. Heute ist sie nicht leer. Etwas atmet darin. Du beugst dich mit der Laterne darüber, ehe dir einfällt, dass man das nicht tut.

Ein Kind. Die Knie an die Brust gezogen, das Haar nass und dunkel, am Hals ein Band mit einer Scheibe Salzglas. Zwischen den Fingern der kleinen Hand spannt sich eine Haut, dünn wie die einer Zwiebel. Die Regel hast du gelernt, bevor du lesen konntest: nicht ansehen. Du siehst.

### beat.fund.2
Du wartest auf die Strafe. Auf das, was man den Kindern erzählt: dass der Stein den bricht, der ihn zu früh ansieht, dass das Wasser in einem Zug über die Schwelle kommt. Nichts davon. Der Wasserherd knistert, wo eine Glutsteinkante abkühlt. Von der Pforte tropft es, gleichmäßig, wie immer.

Das Haus steht um dich, wie es gestanden hat. Du hast eine Naar gesehen, und das Haus hat es nicht bemerkt.

### beat.fund.3
Das Kind schlägt die Augen auf. Sie sind groß und dunkel und nicht erschrocken, nur wach. Es zittert, ein feines Zittern, das in den Schultern beginnt; auf dem Handrücken liegt trockene graue Haut, die sich an den Rändern kräuselt. Es rutscht näher an den Herd, bis ihm der Dampf ins Gesicht steigt.

Dann sieht es dich an, lange, und taucht den Finger in den Ruß am Herdrand. Es zeichnet etwas, ein Zeichen, das du nie gesehen hast, und summt dabei einen einzigen Ton, tiefer, als in einer so kleinen Kehle Platz haben sollte. Du behältst ihn als ihren Namen: Lir. In der Flutpforte hinter dir beginnt Wasser zu rinnen, leise, kaum mehr als ein Atmen. Draußen wird es Nacht.

### beat.fund_tuer.1
Deine Laterne hat sie hergeführt. Du merkst es erst, als du sie senkst und der Schein auf nasse Füße fällt, im Türrahmen, wo eben noch nichts war. Ein Kind, acht oder neun Jahre alt, das Haar am Kopf klebend, das Hemd schwer von Wasser. Es zittert so stark, dass die Tropfen von den Ärmeln springen. Auf dem Handrücken, dort, wo die Haut trocknet, bildet sich ein grauer Schorf.

Du hast eine Naar gesehen.

### beat.fund_tuer.2
Am Hals hängt ein Band mit einem Stück Salzglas, ein Zeichen hineingeritzt. Du kennst es nicht, und du weißt doch, was Tam daraus machen würde: die Tür schließen, nichts sagen, ein verwischtes Wort ans Ende einer Seite schreiben. Und du weißt noch etwas, einen von Tams alten Sätzen, den du nie verstanden hast:

„Wer nicht zu den Abwesenden geht, zu dem kommen sie.“

### beat.fund_tuer.3
Das Kind steht auf einem Fuß, dann auf dem anderen, und jede Spur, die es hinterlässt, trinkt der Boden sofort. Es sieht dich an und summt, ein einziger Ton, tiefer, als in einer so kleinen Kehle Platz haben sollte. Du kennst ihren Namen nicht und behältst den Ton dafür: Lir. Hier kann sie nicht bleiben, nicht bei offener Tür, und in keinem Haus, das du kennst, ohne dass jemand fragt.

Du kennst drei Türen. Hinter jeder wohnt jemand, der etwas anderes tun wird als die beiden anderen. Du musst jetzt wählen, und es sieht dir dabei zu.

### beat.fund_tuer.choice.verstecken
Lir zu Tam bringen, der schweigen kann

### beat.fund_tuer.choice.rat
Lir zum Mühlenrat bringen, offen vor allen

### beat.fund_tuer.choice.hochweide
Lir hinauf zu Gwyll bringen, ein halber Tagesweg

## Wohin mit Lir

### beat.wohin_lampe.1
„Du kommst bis zur dritten Lampe. Dann drehst du um.“ So hat Tam es dir eingeprägt, und so weit hast du es gehalten. Jetzt bist du weiter gegangen, als du solltest, und hinter dir, schon halb im Dunkel, steht das Kind an der Pforte, eine Hand am Rahmen. Es folgt dir nicht. Es sieht dir nach, die Schultern hochgezogen.

### beat.wohin_lampe.2
Du kennst drei Wege. Oben die Hütte: eine Kerze, ein Mann, der kein Wort verliert und keins vergisst. In der Rathalle der lange Tisch, Zahlen an den Wänden, Leute, die rechnen und abstimmen. Und der Pfad hinauf zur Hochweide, ein halber Tag Weg, die Nacht hindurch gegangen, am Ende ein Feuer, an dem eine Alte ihre Lieder nur halb singt.

Du hast das Kind nicht gefragt. Es könnte dir keine Antwort geben.

### beat.wohin_lampe.choice.verstecken
Lir zu Tam bringen, der schweigen kann

### beat.wohin_lampe.choice.rat
Lir zum Mühlenrat bringen, offen vor allen

### beat.wohin_lampe.choice.hochweide
Lir hinauf zu Gwyll bringen, ein halber Tagesweg

### beat.wohin_wasser.1
Das Wasser steht über der Schwelle. Es zerrt an deinen Knöcheln, kälter als alles, was aus dem Herd kommt, und es kommt in Zügen: ein Schub, dann eine Weile Ruhe, dann der nächste, der Tang vom Nestrand löst und im Kreis treibt. Das Kind hat die Füße aus dem Nest gezogen und sitzt auf dem Herdrand, wo der Stein warm ist, die Hände unter den Knien. Es sieht dich an, nicht das Wasser.

### beat.wohin_wasser.2
Im nächsten Schub kann das Wasser die Herdkante erreichen, und ein Kind, das friert, ist langsam. Du musst es wegbringen. Du kennst drei Wege: hinauf zu Tams Kerze, zur Rathalle und dem langen Tisch, oder durch die Nacht hinauf zum Feuer der Hochweide, ein halber Tagesweg, den du im Dunkeln beginnst und im Morgengrauen beendest, wo die Jungen schlafen und Gwyll wacht.

### beat.wohin_wasser.choice.verstecken
Lir zu Tam bringen, der schweigen kann

### beat.wohin_wasser.choice.rat
Lir zum Mühlenrat bringen, offen vor allen

### beat.wohin_wasser.choice.hochweide
Lir hinauf zu Gwyll bringen, ein halber Tagesweg

## Lirs Themen

### beat.lir_lampe.1
Du hältst die Laterne hin. Lir sieht lange in die Flamme, dann summt sie ihren tiefen Ton, und die Flamme neigt sich ihr zu. Lir fährt mit dem Finger über das rußige Horn der Laterne, nimmt deine Hand und malt dir ein Zeichen auf die Handfläche: [[word:flutworte.licht]].

### beat.lir_lampe.2
Sie hält die Hände vor die Flamme, und die Schultern, die eben noch hochgezogen waren, sinken. Du denkst an den Gang unter der Hütte, an die Dochte in Reihe, an das, wofür sie brennen, und an die, auf die sie warten. Das Zeichen auf deiner Hand ist ihr Wort dafür. Du lässt die Hand offen, bis der Ruß trocknet.

### beat.lir_zeichnung.1
Lir zeichnet mit dem nassen Finger auf das nächste trockene Holz; die Striche stehen, bis das Holz sie trinkt. Zuerst ein Gesicht, rund, das Haar in Strähnen: sie selbst. Daneben ein zweites Wesen, kleiner gezeichnet, mit zwei Strichen für Beine, wie sie die Naar nicht haben. Über beiden ein Zeichen, schräg wie ein Wellenkamm: [[word:flutworte.kind]].

### beat.lir_zeichnung.2
Sie tippt auf sich, auf das zweite Kind, auf dich. Dann wieder auf sich. Sie wartet. Es ist eine Frage, das verstehst du an der Art, wie der Finger über dem Holz stehen bleibt, und du hast keine Antwort, die man zeichnen könnte.

### beat.lir_zeichen.1
Du siehst dir das Zeichen an ihrem Hals an. Eine Scheibe Salzglas am Lederband, milchig, kaum so groß wie dein Daumennagel, ein Zeichen tief eingeritzt, die Kerben mit Ruß gefüllt. Lir legt die Hand darüber, so schnell, als hätte sie sich verbrannt. Dann nimmt sie die Hand weg und hält dir das Glas hin.

### beat.lir_zeichen.2
Zwei Bögen, die sich nicht ganz berühren. Du prägst es dir ein, wie man sich einen Weg einprägt. Lir sieht dich an, die Hand noch am Band, und es ist ein Blick, als hinge etwas davon ab, ob du es dir merkst.

### beat.lir_meer.1
Lir zeigt aufs Meer. Sie summt, und der Ton ist dir bekannt: derselbe, den sie der Flamme gesungen hat, nur tiefer, gegen den Wind. Mit dem Finger malt sie in das Regenwasser auf dem Stein Punkte, Reihe um Reihe, Lichter unter einer Oberfläche. Darüber setzt sie ein Zeichen: [[word:flutworte.heim]].

### beat.lir_meer.2
Dann zieht sie dich am Ärmel zum Rand, und ihre andere Hand hält dich fest. Sie zeigt aufs Wasser, auf dich, auf sich. Sie malt einen Bogen, hinüber und zurück, und malt ihn noch einmal, bis du nickst. Du verstehst: Sie will nicht für immer fort. Sie will zurück, aber nicht allein.

### beat.lir_mitkommen.1
Der Kahn liegt tief im Wasser, und das Wasser ist mehr Weg als Boden: die Versunkene Gasse, ein Kanal zwischen Mauern. Lir sitzt am Bug, aufrecht, die Haut nass und glänzend; sie friert hier nicht. Sie zeigt den Weg ohne Wort. Die flache Hand heißt langsam, zwei Finger nach links, eine Faust nach unten, wo eine Mauerkrone unter dem Kiel liegt. Jeder Stoß der Becken drückt den Kahn gegen die Wände, und jedes Mal bist du schon dort, wo sie hingezeigt hat, ehe du es begriffen hast.

### beat.lir_mitkommen.2
Die Gasse endet, und aus dem schwarzen Wasser hebt sich eine Kuppel, rund wie ein Rücken, die Glasbilder von innen schwach glimmend. Das Wasser hebt den Kahn gegen den Rand und setzt ihn wieder ab. Lir beugt sich vor und legt die Hand flach auf das nasse Glas, die Finger gespreizt. Es antwortet nicht. Sie lässt die Hand dort liegen.

## Beschluss und Ebbe

### beat.beschluss.1
Der Rat hat entschieden, und der Beschluss ist im Unterdorf, ehe das Siegel getrocknet ist. Am Markt hängt der Anschlag am Pegelstab, darunter Odalys' Name: „Das Siel wird bei der nächsten Ebbe geschlossen. Die Alten bleiben.“

Die Alten, die geblieben sind, haben den zweiten Satz zuerst gelesen. Ferro hat ihn sich vorlesen lassen und dreimal mit dem Stock auf das Pflaster geklopft. Es ist keine Härte darin, nur eine Rechnung, die aufgeht: kein Treck mehr, keine Hände, die einen tragen, bis sie nicht mehr können, kein Grab am Weg. Du liest den ersten Satz noch einmal.

### beat.beschluss.2
Wenna hat den Anschlag früher gelesen als du. Über die Dächer, vom Fenster der Dachkammer am Brunnenplatz, schwenkt sie das Tuch, einmal, zweimal, ein weißer Fleck im Grau. Es ist ein Winken, das nichts erklärt.

### beat.ebbe.1
Die Ebbe holt alle ans Siel, die im Rat eine Stimme haben, und dich, die keine hat. Das Wasser fällt. Es zieht sich von den Pfählen zurück, legt Schlick frei und Muscheln, und das Schütz hängt in seinen Ketten, bereit, den Durchlass zu schließen. Odalys steht an der Winde, die Hand schon am Rad. Jorun hat die Keile gezählt. Die Müller stehen in ihren Mänteln, Mehl noch in den Falten.

### beat.ebbe.2
Du trägst bei dir, was du herausgefunden hast, und es sitzt in den Taschen wie nasses Papier, schwer und noch nicht lesbar für die, die es lesen müssten. Odalys sieht dich an, ohne Eile. Sie ist die Einzige hier, die weiß, was ein Treck kostet, und sie hat es nie verschwiegen.

### beat.ebbe.3
Das Wasser fällt nur jetzt. Wer die Winde dreht, dreht sie, bevor die Flut zurückkehrt; und wer es nicht tut, wird morgen früh wissen, was das Warten gekostet hat. Jorun sieht zu Odalys. Odalys sieht zu dir. Es ist ein Augenblick, der nicht lange hält. Die Ebbe wartet auf niemanden.

### beat.ebbe.choice.streiten
Vor dem Rat sprechen, mit allem, was du weißt

### beat.ebbe.choice.sela
Mit Sela heimlich die Keile unter das Schütz treiben

### beat.ebbe.choice.brannoch
Mit Brannoch vom Kahn aus das Siel festsetzen

### beat.ebbe.choice.schrein
Den Deich schließen lassen, mit Lir zum Schrein fahren

## Der Rat

### beat.rat_offen.1
Du legst vor, was du hast: die Zahlen aus den Mühlbüchern, den Tag, an dem Ansel starb, die Tafel im Turm. Odalys liest. Zuerst schnell, wie sie Rechnungen liest, dann langsamer. Ihr Finger bleibt auf einer Zeile stehen: ein Tag, ein Überlauf der Becken. Sie rechnet, und du siehst sie ein zweites Mal rechnen, dasselbe, von vorn. Niemand am Tisch sagt etwas. Die Zahlen sind ihre eigenen. Sie hat sie Jahr für Jahr in die Bücher geschrieben und nie zusammengelesen.

### beat.rat_offen.2
„Das Siel bleibt offen“, sagt sie. Es klingt wie eine Zahl, die sie dem Rat nennt, und sie nennt sie ohne Zittern. Dann, leiser, an keinen am Tisch: „Niemand soll auf dem Weg nach oben sterben.“

Sie sagt es nicht dir. Sie sagt es der Zeile, auf der ihr Finger liegt. Jorun lässt den Hammer sinken.

### beat.rat_aufschub.1
Du legst vor, was du hast. Odalys hört zu, ohne dich zu unterbrechen, und die anderen am Tisch sehen zu ihr, wenn sie nicht zu dir sehen. Einer rückt an seinem Becher. Ein Müller mit Mehl an den Brauen sagt: „Mein Keller steht seit gestern unter Wasser.“ Mehr sagt er nicht. Es sind nicht nur Zahlen, die den Rat zögern lassen.

### beat.rat_aufschub.2
„Wir vertagen“, sagt Odalys. „Das Siel bleibt halb geschlossen, die Keile halb geschlagen. Jorun, du bleibst bei der Winde.“ Sie wendet sich dir zu. „Bis zum Sturm. Dann gilt, was dann gilt.“

Auf der Baustelle schlagen sie die Keile halb ein und lassen den Rest stehen, wie einen Satz, den jemand nicht zu Ende spricht.

### beat.rat_zu.1
Du sprichst. Der Rat hört dir zu, und zum ersten Mal hört dich jemand an diesem Tisch zu Ende. Aber die Zahlen sind klein, und am Ende deines Satzes steht kein Beweis, nur ein Verdacht, und im Rat sitzen Leute, die vor vierzehn Jahren auf dem Treck einen Alten getragen haben. Hand um Hand hebt sich. Odalys zählt mit dem Finger. Als sie fertig ist, sagt sie es ohne Triumph: „Drei Alte vor vierzehn Jahren. Meine Mutter war eine davon. Das ist meine Zahl, Mirren. Deine ist noch keine.“

### beat.rat_zu.2
Der Rat stimmt. Auf der Baustelle löst jemand die Sperrhaken, das Schütz sinkt in seine Führung, die Ketten rasseln durch die Räder, und das Meer bleibt draußen, wo es nach dem Plan hingehört. Danach ist es still am Siel. In der Stille hörst du das Tal ablaufen, Rinnsal um Rinnsal, wie eine Wanne, die jemand ausgießt.

## Sturm und Ruf

### beat.sturm.1
Der Sturm kommt vom Meer. Der Himmel über dem Sund wird schwarz wie eine Schiefertafel, und der Regen kommt quer, so hart, dass er auf der Haut brennt. Hinter dem Hang, hoch über dem Tal, laufen die Becken über. Du hörst es nicht gleich; du spürst es in den Sohlen, ein tiefes Zittern im Boden, wie von Fels, der an Fels reibt.

### beat.sturm.2
Und das Wasser im Tal. Es kommt nicht mehr leise. Es kommt in Stößen: ein Schlag in den Gassen, ein Gurgeln in den Kellern, ein Poltern auf der Markttreppe, Stufe um Stufe. Jeder Schub ist höher als der davor. Dazwischen hörst du Türen schlagen und irgendwo einen Hund bellen, bis er es aufgibt.

### beat.sturm.3
Jemand schreit es durch den Regen und schreit es noch einmal, damit alle es hören: Das Kind ist fort! Das Naar-Kind, zum Sund gelaufen! Du erkennst die Stimme nicht, und es ist auch gleich. Du weißt, wohin sie läuft. Dort, wo das Wasser am höchsten kommt, steht der Deich, und er ist nicht fertig.

### beat.sturm_unten.1
Unter der Kuppel zittern die Glasbilder in ihren Fassungen, alle zugleich. Das Dröhnen der Stöße kommt nicht als Ton, sondern als Druck auf den Ohren und im Brustbein, im Takt von etwas, das über euch den Hang hinunterstürzt. Der Kahn schlägt an seiner Leine gegen die Wand.

### beat.sturm_unten.2
Lir steht neben dir und hält deine Hand so fest, dass die Finger weiß werden. Ihre Augen sind auf die Glasbilder gerichtet, und bei einem von ihnen bleiben sie. Wasser läuft in Fäden an der Wand herab. Ihre Haut glänzt; sie zittert nicht, hier nicht.

### beat.sturm_unten.3
Oben steigt das Wasser. Du kannst es nicht sehen, aber du kannst es rechnen: Brunnenplatz, Dachkammern, ein Tuch am Fenster. Und hier unter allem ist es still wie am Boden eines Brunnens. Das untere Glas im Boden hat zu glimmen begonnen, schwach, wie ein Fenster in einem Haus, in dem man auf jemanden wartet. Du könntest hinaufrudern, jetzt, oder hinunter.

### beat.ruf.1
Vom Deich her rufen sie deinen Namen. Durch Sturm, durch Stein und Wasser dringt es, der Wind nimmt die Hälfte der Silben. Es sind mehrere Stimmen, die sich abwechseln, und zwischen ihnen schlägt ein Hammer im Takt, als zählte jemand für dich mit.

## Die Sprecherin

### beat.sprecherin_1.1
Das untere Glas steht offen, und unter dir weitet sich eine Halle aus Wasser, hoch wie ein Abendhimmel, durchzogen von Strömen aus Leuchtpunkten. Die Sprecherin kommt heran, ein Umriss aus diesen Punkten, der sich nicht entscheidet, ob er ein Körper ist. Sie spricht in Tönen. Die Töne legen sich in dir zu Sätzen zurecht, nicht alle gleich fest: Was du kennst, hält; was du nicht kennst, bleibt als Zeichen im Satz stehen.

„Ihr legt eure Gaben auf einen Stein. Bei uns hat er einen Namen: [[word:flutworte.schwelle]]. Ihr zündet Lampen an, und wir sehen sie vom Sund aus. Bei uns heißt das: [[word:flutworte.licht]]. Wir sind gekommen, so oft sie brannten.“

### beat.sprecherin_1.2
Dann spricht sie von den Becken, und die Punkte in ihr werden dichter. „Ihr habt dem Wasser einen zweiten Herzschlag gebaut. Der Mond ruft die Flut still, eine Handbreit in der Stunde, seit dem Anfang. Eure Becken stoßen sie. Sie kommt früh, und sie kommt geschlagen.

Wir kommen nicht zum Nehmen. Wir kommen zum Aufziehen. Ein Jahr, bei uns ein einziges Wort: [[word:flutworte.jahr]]. Unsere Jungen, ebenso ein Wort: [[word:flutworte.kind]]. Sie wachsen nur im warmen, flachen Wasser eures Tals. Im offenen Meer sterben sie.“

### beat.sprecherin_1.3
„Auf euren Äckern liegen Ringe aus Stein. Ihr pflügt um sie herum, und das war freundlich, auch wenn ihr nicht wusstet, wofür. In diesen Ringen liegt unsere Brut. Wenn das Tal sich verschließt, wenn das Wasser nicht mehr kommt, gibt es uns in einer Generation nicht mehr.

Darum haben wir euch etwas geschickt, ein Wort, das bei euch lange nicht mehr gilt: [[word:flutworte.pfand]].“

Ihr Umriss neigt sich dir zu. Sie wartet, ob du folgst.

### beat.sprecherin_1.choice.lauschen
Weiter zuhören

### beat.sprecherin_2.1
„Vor sieben Jahren kam eine von uns an euren Herd, früher als je eine, weil das Wasser früher kam. Sie malte ein Zeichen in den Ruß: [[word:flutworte.kind]]. Der Mann, der sie sah, floh. Das war unsere Bitte, und sie blieb ohne Antwort.

Früher ließ jedes Volk dem anderen ein Kind für ein Jahr, damit keiner vergaß, dass der andere lebt. Diesmal haben wir kein Zeichen geschickt, sondern Lir selbst. Sie ist die Bitte. Bei uns heißt es: [[word:flutworte.pfand]].“

### beat.sprecherin_2.2
„Über euch, in der Kuppel, seht ihr Kinder an der Hand, beider Art, im selben Wasser. Wir waren nicht zwei. Wir sagen dazu: [[word:flutworte.eins]]. Lir soll heimkehren, wir sagen dazu: [[word:flutworte.heim]]. Aber nicht heute, und nicht für immer. Sie geht mit dir zurück.

Das Pfand gilt, bis das Tal antwortet.“

### beat.sprecherin_2.3
Die Punkte ordnen sich zu etwas, das ein Nicken sein kann. Lir tritt neben dich, nimmt deine Hand, lässt sie wieder los und taucht an der Kante des Glases ab, ein heller Strich, voraus, dem Sund zu, schneller, als der Kahn es je könnte. Du bleibst. Das untere Glas beginnt sich zu schließen, ohne dass du es berührt hast. Das Leuchten der Halle liegt genau auf deinen Händen.

## Das Siel

### beat.siel_lichter.1
Draußen im Sund liegen Lichter unter dem Wasser, in Reihen, ruhig, wie Lampen in einem Gang. Sie bewegen sich nicht. Sie warten.

### beat.siel_offen.1
Das Schütz steht offen. Das Meer drückt in den Durchlass, schwarz und glatt, so glatt, dass man die Krone nur an der Stelle erkennt, wo das Wasser sie berührt. Odalys hat die Kurbel festgesetzt, die Hand liegt noch darauf, das Haar nass am Schädel. Sela sitzt auf dem Rahmen, den Hammer im Schoß; es gibt nichts zu schlagen. Brannoch steht im Kahn und hält ihn mit dem Bootshaken an der Mauer. Lir steht an der Wasserkante, die Zehen über dem Rand.

### beat.siel_offen.2
Das Wasser, das die Becken geschickt haben, läuft durch das offene Siel nach draußen, in einem dicken Strom, den man nicht hört, nur fühlt, am Pfahl, an den Sohlen. Es nimmt Bretter mit und einen Eimer. Das Meer drückt dagegen. Wo die beiden sich treffen, steht das Wasser aufrecht wie eine Wand und fällt in sich zusammen. Würdest du das Schütz jetzt schließen, hätte der Strom keinen Weg mehr, und der Deich müsste zwei Meere tragen.

### beat.siel_offen.3
Odalys wartet auf ein Wort von dir, und ihre Hand liegt so auf dem Rad, dass man nicht weiß, ob sie dreht oder hält. Sela trägt unter dem Mantel eine nasse Rolle Leinen, auf der du Linien erkennst, die du aus ihrer Werkstatt kennst. Brannoch sieht aufs Wasser, nicht auf dich, wie man es tut, wenn man kein Urteil abgeben will. Lir hat dir die Hand hingehalten, offen. Hinter dem Deich liegt die Nacht, und in ihr wartet ein ganzes Volk.

### beat.siel_offen.choice.pakt
Das Siel offen lassen, die Naar kommen lassen

### beat.siel_offen.choice.halten
Das Schütz schließen und mit Odalys die Keile nachschlagen

### beat.siel_offen.choice.pfand
Selbst als Pfand zu den Naar gehen, Lir bleibt

### beat.siel_offen.choice.tor
Das Tor nach Selas Plan bauen: Siel und Becken teilen

### beat.siel_zu.1
Das Schütz ist geschlossen. Das Wasser steht knapp unter der Krone, und der Wind drückt es höher. Die Keile zittern in ihren Halterungen, so stark, dass du es in den Zähnen spürst. Odalys stemmt die Schultern gegen die Winde. Sela schlägt Keil um Keil nach und zählt die Schläge halblaut mit; Brannoch hat sich die Leine des Kahns um den Arm gewickelt und hält den Hammer in der freien Hand. Lir steht an der Wasserkante, eine Hand auf dem nassen Holz des Schützes, wie man ein Tier beruhigt.

### beat.siel_zu.2
Geschlossen hält das Siel nur, wenn jemand die ganze Nacht die Keile nachschlägt. Alle hier wissen es. Niemand sagt es zuerst, denn wer es sagt, muss den Hammer nehmen.

Der Regen läuft in die Ritzen des Holzes und kommt unten wieder heraus, als wäre der Deich ein Sieb und nur seine Zuversicht dicht.

### beat.siel_zu.3
Der Hammer liegt schwer in deiner Hand, und es ist deiner. Du schmeckst Regen und Eisen, und darunter das, was du nicht gesagt hast. Sela hat den ihren abgesetzt, um beide Hände für die Rolle unter ihrem Mantel frei zu haben. Brannoch bindet den Kahn kürzer, als hätte er den Ausgang schon zu Ende gedacht. Odalys sieht nicht zurück.

### beat.siel_zu.choice.halten
Mit Odalys die Keile die ganze Nacht nachschlagen

### beat.siel_zu.choice.oeffnen
Das Schütz öffnen und die Naar kommen lassen

### beat.siel_zu.choice.pfand
Selbst als Pfand zu den Naar gehen, Lir bleibt

### beat.siel_zu.choice.tor
Das Tor nach Selas Plan bauen: Siel und Becken teilen

### beat.siel_halb.1
Das Schütz steht halb geschlossen, die Keile sind halb geschlagen. Durch den Spalt, breit wie ein Unterarm, läuft das Meer in einer glatten Zunge herein, quillt, zieht sich wieder zurück. Odalys hat den Fuß gegen den Rahmen gestemmt und beide Hände am Rad; sie dreht nicht. Sela prüft den Spalt mit dem Daumen, zwei Keile im Gürtel. Brannoch lässt die Kahnleine durch die Finger laufen, kurz, lang, kurz. Lir steht an der Wasserkante, dort, wo das Wasser zu dunkel wird, um die Tiefe zu erraten.

### beat.siel_halb.2
„Bis zum Sturm“, hat Odalys gesagt, und der Sturm ist da. Der Aufschub ist abgelaufen, und der Spalt kann nicht bleiben, wie er ist. Wer ihn schließt, hält das Meer und das Tal gegeneinander. Wer ihn freigibt, lässt beides frei. Und wer wartet, überlässt das Wasser die Entscheidung, und es entscheidet ohne jeden von euch.

### beat.siel_halb.3
Der Spalt liegt genau in der Mitte des Schützes, zwischen Odalys an der Winde und Sela an den Keilen, und das Meer geht in ihm ein und aus. Brannochs Kahn schaukelt am Rand, an der Leine gehalten. Lir steht dort, wo die Planken enden, und sieht nicht in den Spalt, sondern auf dich.

### beat.siel_halb.choice.oeffnen
Das Schütz ganz öffnen, die Naar kommen lassen

### beat.siel_halb.choice.halten
Das Schütz ganz schließen, die Keile die Nacht nachschlagen

### beat.siel_halb.choice.pfand
Selbst als Pfand zu den Naar gehen, Lir bleibt

### beat.siel_halb.choice.tor
Das Tor nach Selas Plan bauen: Siel und Becken teilen

## Der Treck

### beat.trek_gerettet.1
Du erfährst es später, Stück für Stück, von denen, die dabei waren, und es fügt sich zu einem Bild. In den Dachkammern steigt das Wasser, aber es steigt in Häuser, in denen schon Schritte sind. Die Jungen sind den Treckpfad herabgekommen, Ketta mit ihnen, die als Letzte gepackt hat, und Marl, dessen Arme sonst die Glocke ziehen. Sie bringen Leitern aus den Scheunen, Seile von den Karren. Wo ein Fenster zu eng ist, nimmt man die Läden aus den Angeln.

### beat.trek_gerettet.2
Wenna wird getragen. Tibb und Nell halten die Decke an den Enden, und sie hängt dazwischen wie in einer Hängematte, den Kopf nach hinten gelegt, als wolle sie zum Fenster zurückschauen. Das Tuch bleibt am Fensterkreuz der Dachkammer hängen. Als das Wasser den Sims erreicht, hebt es das Tuch ab und trägt es einmal im Kreis.

### beat.trek_gerettet.3
Was bleibt, treibt die Gasse hinunter: ein Schemel, eine Schüssel Teig, ein Spielzeugboot mit blauem Segel, das jemand für Nell geschnitzt hat. Ferro, der blind ist, sitzt auf einer Leiter, von zwei Händen gehalten, und lässt seine auf den Holmen liegen. Die meisten leben. Nicht alle, aber die meisten. In der Nacht sitzen sie am Treckfeuer, nass, und zählen, wer fehlt, und es ist eine kurze Liste.

### beat.trek_verloren.1
Das Wasser ist in den Dachkammern, ehe jemand kommt. Es nimmt die Treppen zuerst, schmale, steile Stiegen, auf denen einer allein schon zu viel ist, und wer hinab will, muss gegen den Stoß an. Die Alten sind geblieben, weil der Rat es ihnen zugesagt hat, und sie haben ihm geglaubt. Im Turm hängt das Seil der Flutglocke still.

### beat.trek_verloren.2
Wenna sitzt am Fenster, das Gesicht dem Hang zu, wo der Treck herabkommen müsste. Das Tuch hängt am Fensterkreuz, schwer vom Wasser, und winkt nicht mehr. Das Wasser steigt an der Hauswand hoch, Stein um Stein, im selben Takt wie vorher. Es hat nie Eile gehabt.

### beat.trek_verloren.3
Oben auf der Hochweide sehen sie das Wasser an den Dachkanten, ehe die Ersten unten sind. Der Treck kommt den Pfad herab, zu spät, im Dunkeln, mit Leitern und Seilen, die nichts mehr zu halten haben. Viele von den Alten sterben in dieser Nacht. Ferro ist unter ihnen, und Wenna. Man findet sie am Morgen.
```

File: `assets/aura-saga/stories/fantasy/text/de/05-enden.md`

```md
# Schwellenbuch, Journal, Enden

<!-- Schwellenbuch: Mirrens Amtsschrift, ein Hauptsatz ohne Schlusspunkt, einbettbar nach Doppelpunkt -->

## Schwellenbuch

### record.lir.label
Das Kind

### record.lir.verstecken
Mirren brachte das Kind in der Nacht der Übergabe, achtzehn Tage vor der Zeit, zu Tam; nur er weiß von ihm

### record.lir.rat
Mirren brachte das Kind in der Nacht der Übergabe, achtzehn Tage vor der Zeit, vor den Mühlenrat; Odalys Venn nahm es am Ratstisch auf

### record.lir.hochweide
Mirren brachte das Kind durch die Nacht der Übergabe, achtzehn Tage vor der Zeit, hinauf auf die Hochweide zu Gwyll

### record.deich.label
Der Deich

### record.deich.streiten
Am Morgen der Ebbe sprach Mirren vor dem Rat und legte vor, was sie wusste

### record.deich.sela
In der Nacht der Ebbe trieb Mirren mit Sela Venn die Keile unter das Schütz; das Siel ließ sich nicht mehr schließen

### record.deich.brannoch
In der Nacht der Ebbe setzte Mirren mit Brannoch, vom Kahn aus, das Siel fest; es blieb offen

### record.deich.schrein
Am Tag der Ebbe ließ Mirren den Deich schließen und fuhr mit dem Kind im Kahn zum Salzglas-Schrein

## Journal

### journal.lampen_an
Die Lampen im Lampengang brennen, eine nach der anderen, bis hinunter zum Schwellenhaus.

### journal.gabe_gelegt
Die Gabe liegt auf dem Schwellenstein: Eisenzeug, Seile, Honig unter Wennas Siegel.

### journal.beweis_pfand
Das Kind ist eine Bitte, kein Vorbote: Nach dem ältesten Pakt ließ jedes Volk dem anderen ein Kind. Lir ist das Pfand.

### journal.beweis_becken
Die Stöße der Flut sind unsere eigenen: Die Becken laufen über, und seit vierzehn Jahren kommt das Wasser früher.

### journal.beweis_frueh
Die Flut kam schon vor sieben Jahren zu früh, im Jahr, als Ansel starb.

### journal.warnung_treck
Gwyll ist bereit. Die Jungen kommen den Treckpfad herab und tragen die Alten aus den Dachkammern.

### journal.warnung_nachbarn
Die Nachbarn steigen von selbst in die Dachkammern und holen die Alten heraus.

## Epilog

<!-- Diese Zeilen laufen vor jedem Ende, in jeder Kombination; sie sagen nichts über Tod oder Leben, das steht im Trek-Beat. -->

### journal.epi_sela_verrat
Sela hat ihrer Mutter in den Rücken gearbeitet, und Odalys weiß es. Sie reden in diesem Winter über Brot, Pegel und Holz, über sonst nichts. Sela sagt nie, dass es ihr leid tut. Odalys fragt nie.

### journal.epi_brannoch_verdacht
Man verdächtigt Brannoch, die Keile gesetzt zu haben, und sagt es ihm nicht ins Gesicht. Er fährt weiter, jeden Morgen, auch wenn keiner zusteigt, und lässt den Platz am Heck frei.

### journal.epi_dorf_weiss
Das ganze Dorf weiß von dem Kind. Leute, die ihre eigene Flutpforte nie angesehen haben, bleiben davor stehen und tun, als suchten sie etwas.

### journal.epi_gestaendnis
Odalys hat vor dem Rat verlesen, was Tam vor sieben Jahren am Wasserherd sah. Sie sah dabei nicht auf. Am Brunnen rechnet seither jeder zurück, und keiner kommt bei Ansel an, ohne den Eimer abzustellen.

### journal.epi_wenna_gewarnt
Wenna lebt und erzählt weiter. Den Weg nach oben, sagt sie, kenne sie jetzt auch vom Rücken eines Jungen aus. Er habe beim Gehen nach links geatmet, immer nach links.

### journal.epi_wenna_ungewarnt
Wennas Geschichten bleiben bei denen, die sie gehört haben. Du erzählst sie weiter, nicht richtig, den achten Treck vor dem dritten, und wer sie kannte, verbessert dich nicht.

## Der alte Pakt

### ending.alter_pakt.title
Der alte Pakt

### ending.alter_pakt.1
Gegen die vierte Stunde brechen die Hohen Becken. Was sie ins Tal drücken wollten, läuft durch das offene Siel in den Sund zurück, und das Wasser, das danach kommt, kommt still, ohne Stoß. Es bleibt ein Jahr. Als es geht, schraubt Oswin die Pumpen von den Mühlen, Stück für Stück, und der Rat sieht zu, ohne abzustimmen. Die Räder drehen sich noch eine Weile von selbst, dann stehen sie.

### ending.alter_pakt.2
Die Naar kommen mit dem Wasser durch das offene Siel, in Reihen, ruhig. Lir geht ihnen entgegen, den Deich entlang und ins Wasser hinein, und zieht dabei die Hand durch die Fläche, ein Zeichen: [[word:flutworte.heim]]. Sie dreht sich nicht um, wie es der Brauch will. Du siehst ihr nach, so lange es etwas zu sehen gibt. Im Schwellenbuch steht: {record:lir}. Am Seitenrand hat jemand mit nassem Finger ein Zeichen ins Leder gedrückt: zwei Bögen, die sich nicht ganz berühren.

### ending.alter_pakt.3
Tam gibt dir den Wartstab an einem Abend im Herbst, ohne ein Wort davor. Sein Daumen liegt auf der letzten Kerbe, bis du ihn nimmst. Du schreibst die Übergabe selbst ins Buch, auf den Tag genau. In sieben Jahren wird bei der Gabe ein Brief liegen, ohne Anrede, weil du nicht weißt, wer ihn liest. Du schreibst ihn schon jetzt und liest ihn jeden Winter durch, und jedes Mal streichst du etwas.

### ending.alter_pakt.4
Der Deich bleibt im Sund stehen, vierzehn Jahre Stein, bei Flut unter Wasser, bei Ebbe voller Möwen. Odalys geht nicht mehr hin. Am Ratstisch rechnet sie vor, was der Weg nach oben im siebten Jahr kosten wird: drei Alte, vielleicht vier. Niemand widerspricht ihr. Sela zeichnet Pfahlwege für den Treck, Stege, die dem Pfad die Steigung nehmen sollen, und kommt abends zu spät zum Essen. Unter dem Tag der Ebbe steht, was in jener Nacht galt: {record:deich}.

## Der Ewige Deich

### ending.ewiger_deich.title
Der Ewige Deich

### ending.ewiger_deich.1
Die Keile halten bis zum Morgen. Die Hohen Becken brechen nach innen, drei Tage steht das Wasser bis an die Fensterbretter des Unterdorfs, dann lässt das Siel es bei Ebbe ab, auf die Stunde, wie es gerechnet war. Die Mühlen laufen weiter. Auf den Äckern kommt der Frühling ohne Schlick, aber mit Korn, und die Steinringe liegen trocken in den Furchen, bis ein Bauer sie wegräumt, weil sie im Weg sind.

### ending.ewiger_deich.2
Die Naar bleiben draußen. Eine Nacht lang hört man sie am Deich, tief und geduldig, das Gezeitenlied, dann nicht mehr. Niemand im Tal rechnet nach, wie lange ein Volk ohne warmes Wasser aushält. Du rechnest es nach. Lir wächst im Tal auf; im Schwellenbuch steht: {record:lir}. Abends geht sie zur Deichkrone und singt den einen Ton, den du kennst. Das Meer gibt ihr nichts zurück.

### ending.ewiger_deich.3
Der Treckpfad wächst zu. Nur Ansels Steinhaufen bleibt frei, weil Odalys hingeht. Du trägst das Schwellenbuch in Tams Hütte zurück und legst die Feder quer über die letzte beschriebene Seite. Die Seiten dahinter bleiben weiß. Tam lebt noch den Herbst, und was er sagt, gilt dem Holz. Er stirbt im ersten Frost, mit dem Gesicht zu dem kleinen Becken unter dem Herd, in dem seit Wochen kein Wasser mehr dampft.

### ending.ewiger_deich.4
Odalys zählt jede Ebbe, am Siel, mit Kreide an der Wand, und im Tal schläft man gut, weil sie zählt. Sela baut die nächste Stufe, eine Mauer, höher als jedes Wasser, das noch kommen kann. Jorun und seine Leute mauern im Sommer die Flutpforten zu, Haus für Haus; es zieht sonst, sagen sie, und es stimmt. Deine letzte Zeile im Schwellenbuch hält fest, was in der Nacht der Ebbe getan wurde, nicht, was daraus wurde: {record:deich}.

## Das geteilte Jahr

### ending.geteiltes_jahr.title
Das geteilte Jahr

### ending.geteiltes_jahr.1
Selas Tor sitzt dort, wo das Siel war, und es hat zwei Hälften: ein Schütz für das Meer, eine Pforte für alle, die kommen, trockenen Fußes oder nicht. Die Hohen Becken brechen in der Nacht, und das Tor hält. Im Frühjahr baut Sela die Pumpen der Mühlen zu Kanälen um, durch die das Meer in die flachen Wasser fließt und wieder hinaus, so viel man will und nicht mehr.

### ending.geteiltes_jahr.2
Die Naar bleiben, das ganze Jahr, in Häusern auf Pfählen, die man vom Ufer aus sieht und aus denen man zurücksieht. Lir lebt im Wasserhalb und kommt abends bis zur untersten Stufe des Schwellenhauses. Im Schwellenbuch steht, wohin du sie zuerst brachtest: {record:lir}. Im ersten Frühjahr streitet man am Tor: Jorun hat den Zaun seines Ackers einen Schritt in ein Brutbeet gesetzt. Du und Lir haltet die Messschnur, jede an einem Ende. Sie ist zu kurz, ihr zieht beide, und am Ende steht der Zaun einen halben Schritt zurück, und keine Seite ist zufrieden.

### ending.geteiltes_jahr.3
Im Rat stimmt Tam gegen das Tor, die Hand auf der Tischkante. „Dreihundert Jahre“, sagt er und bricht ab. Mit fünf gegen vier Stimmen wird gebaut. Jorun, dessen Acker ein Brutbeet bekommt, unterschreibt nicht; er legt die Feder quer über das Blatt. Du wirst die erste Schwellenwartin beider Völker, du führst zwei Seiten je Übergabe, eine in Tinte, eine in Zeichen, und über beiden Türen steht ein Zeichen: [[word:flutworte.schwelle]]. Das Tabu ist gebrochen, und niemand weiß, ob etwas anderes an seine Stelle tritt. Kein Treck zieht mehr; die Alten wohnen in Pfahlhäusern, über dem Wasser, wo man es hört.

### ending.geteiltes_jahr.4
Odalys zahlt das halbe Ackerland, Furche für Furche, am Ratstisch laut abgezählt; sie unterschreibt die Zahl und liest sie nicht noch einmal. Sela baut das Tor, dann die Kanäle, dann einen Steg zu den Pfahlhäusern, der in keinem Plan stand. Nachts hört man jetzt durch die Flutpforten, was früher niemand hören durfte: Singen, Streit, einmal Lachen. Im Schwellenbuch steht unter dem Tag der Ebbe, was in jener Nacht vor dem Tor galt: {record:deich}.

## Pfandkind

### ending.pfandkind.title
Pfandkind

### ending.pfandkind.1
Das Siel bleibt offen. Die Hohen Becken brechen und laufen durch den Durchlass ab, und als das Wasser sinkt, stellt Oswin die Mühlen still. Niemand stellt sie wieder an. Das Rad am Sund hängt voll Tang, die Sägen rosten in ihren Rahmen, und wer vorbeigeht, geht leiser, als hätte das Haus ein Kind, das schläft.

### ending.pfandkind.2
Die Naar kommen, wie sie kamen, bevor man aufhörte, sie zu zählen, und jede Nacht öffnet sich irgendwo eine Flutpforte von unten. Lir bleibt ein Jahr im Tal; im Schwellenbuch steht: {record:lir}. Abends malt sie in den Ruß, was sie am Tag gesehen hat: einen Eimer, ein Bett, eine Hand, die Holz nachlegt. Dich malt sie nicht. Sie lässt am Rand einen Streifen frei, jeden Abend, und füllt ihn nicht.

### ending.pfandkind.3
Du gehst mit den Naar. Am Ufer hat Lir dir ihr Halszeichen über den Kopf gelegt, zwei Bögen, die sich nicht ganz berühren: [[word:flutworte.pfand]]. Tam liegt auf seinem Lager am Herd und legt jeden Abend Glutsteine ins Becken unter dem Rost, eine halbe Stunde, so weit seine Hand reicht, weil es sonst niemand tut. Er dreht das Gesicht nicht zur Wand. Der Treck bleibt, mit seinem Weg; im siebten Jahr zieht er wieder. Ob du in einem Jahr zurück bist oder in sieben, steht in keinem Buch, und Tam fragt nicht.

### ending.pfandkind.4
Odalys führt das Schwellenbuch weiter. Sie übt auf Wachstafeln deine Schrift, damit die Einträge nicht wechseln, und das S gelingt ihr nicht. Sela hängt jeden Abend eine Lampe an den Rand der Gasse und zündet sie an; niemand hat ihr gesagt, wofür. Die letzte Zeile in deiner eigenen Hand hält die Nacht der Ebbe fest, wie sie war: {record:deich}.

## Die wilde Flut

### ending.wilde_flut.title
Die wilde Flut

### ending.wilde_flut.1
Niemand entscheidet am Schütz, und so entscheidet das Meer. Gegen die vierte Stunde bricht das Siel, und der Deich bricht mit ihm, Stein für Stein, vierzehn Jahre in einer Viertelstunde. Die Becken laufen den Hang hinab. Als das Wasser sich legt, sind die Mühlen fort, die Räder, die Sägen, das Pult mit den Büchern. Die Stöße hören auf, als die Becken leer sind. Was an Wasser bleibt, steigt still und gleichmäßig, wie in den Büchern von früher.

### ending.wilde_flut.2
Das Wasser trägt Lir zum Sund, ein Stück Treibholz unter dem Arm. Im Morgengrauen siehst du es vom Hang aus: ein Leuchten im Sund, das einmal aufgeht, als antworte jemand, und nicht wieder. Die Naar kommen, wie sie immer kommen, und finden ein Tal ohne Lampen: keine Gabe auf dem Stein, der Stein selbst schief im Schlamm. Im Schwellenbuch stand: {record:lir}. Das Buch ist unten geblieben.

### ending.wilde_flut.3
Gegen Mittag hast du den Treckpfad hinter dir und sitzt auf der Hochweide, am Rand des Lagers, und siehst auf Wasser, wo das Unterdorf war. Gwyll bringt dir eine Schale und setzt sich dazu. Sie summt das alte Paktlied bis zur Mitte und hört auf; die zweite Hälfte hat sie nie gesungen, nur gehört, und nie verstanden. In der Nacht fragt ein Junge, wer in sieben Jahren die Lampen anzündet. Niemand antwortet.

### ending.wilde_flut.4
Das Lager muss ein Dorf werden. Gwyll teilt die Karren in Straßen ein und spannt Leinen zwischen die Zelte, als Hauswände, die man zuziehen kann. Odalys sitzt an einem Feuer, ohne Tisch, ohne Mühle, rechnet in die Asche und rechnet falsch, und niemand verbessert sie. Sela zeichnet Hütten statt Dämme. Im Buch, das unten blieb, stand für den Tag der Ebbe, was in jener Nacht galt: {record:deich}.
```

File: `assets/aura-saga/stories/fantasy/text/de/06-fenster.md`

```md
# Fenster: Ersatzszenen und Optionen

## Lir antwortet

### window.lir_zeichen.a.1
Lir sitzt mit angezogenen Knien am Boden und malt mit dem Zeigefinger in den Staub. Zuerst eine Gestalt mit einem langen Stab, an dessen Ende eine Flamme hängt: du, mit dem Haken. Dann ein kleineres Strichwesen mit gespreizten Fingern. Zwischen beide zieht sie eine Linie und bricht sie in der Mitte ab.

### window.lir_zeichen.a.2
Sie sieht nicht dich an, sondern die Lücke, ein Streifen Staub. Du verstehst, wie man eine Frage versteht, die ohne Worte kommt: Wie weit geht die Linie? Du kannst sie mit dem Finger weiterziehen, ein Stück, oder zusehen, wer es tut.

### window.lir_zeichen.a.opt.antworten
Die Linie ein Stück weiterziehen

### window.lir_zeichen.a.opt.zusehen
Zusehen

### window.lir_zeichen.b.1
Lir kommt auf Händen und Knien über den Boden, ohne Eile, wie jemand, der Dielen prüft, und legt etwas neben dich: eine Muschel, so lang wie ein Daumen, innen schimmernd, außen voller Sand. Dann setzt sie sich auf die Fersen, die Hände unter den Schenkeln, und wartet.

### window.lir_zeichen.b.2
Es ist kein Geschenk, das man behält. Das merkst du daran, wie sie die Finger noch einmal nach der Muschel ausstreckt und dann doch zurückzieht: ein Ding, das zwischen zwei Leuten liegt, bis einer es zurückgibt. Du kannst es ihr hinschieben oder liegen lassen.

### window.lir_zeichen.b.opt.antworten
Die Muschel zu ihr schieben

### window.lir_zeichen.b.opt.zusehen
Die Muschel liegen lassen

## Packen

### window.packen.a.1
Ferro tastet sich an der Hauswand entlang, den Stock vor sich, ein Bündel unter dem Arm. Er bleibt vor dir stehen, ohne dass du etwas gesagt hättest; er kennt deinen Schritt, den Schritt von Tams Lehrling. „Zehn Trecks", sagt er. „Die ersten habe ich getragen, die letzten wurde ich getragen. Einmal hat mich ein Fremder den halben Berg hinaufgeschleppt. Am Brunnen höre ich ihn seither die Straßenseite wechseln, und ich lasse ihn."

### window.packen.a.2
Er hält dir einen Honigtopf hin, mit Wachs versiegelt. „Ich bleibe unten. Der Rat hat gesagt, das Dach hält. Nimm den, ich komme nicht mehr zum Verschenken." Sein Bündel hat sich an einer Ecke gelöst, ein Hemd hängt heraus. Er kann die Treppe zur Dachkammer allein, sagt er, nur nicht mit dem Bündel.

### window.packen.a.opt.tragen
Ferros Bündel hinauftragen

### window.packen.a.opt.gehen
Den Honig nehmen und weitergehen

### window.packen.b.1
Ketta packt als Letzte. Auf einem Handkarren liegen dreißig Laibe in Tüchern, und in einem Steintopf, den sie mit beiden Händen hält, sitzt der Sauerteig. „Älter als ich", sagt sie. „Meine Mutter hat ihn auf dem Treck unter der Bluse getragen, damit er nicht erfriert. Wenn man ihn verliert, fängt man bei null an, und wer fängt schon bei null an."

### window.packen.b.2
Den Backtrog lässt sie zurück, zu schwer. Sie dreht ihn um und legt einen Stein darauf, damit nichts hineinläuft, so wie jeder im Tal es tut, für den Fall. Dann sieht sie, dass der Karren eine Speiche zu wenig hat und die Deichsel sich dreht. Sie flucht leise, ohne dich anzusehen.

### window.packen.b.opt.tragen
Den Karren mit anschieben

### window.packen.b.opt.gehen
Weitergehen

## Fund im Wasser

### window.fund_wasser.a.1
Der Kahn stößt an etwas Hartes. Du beugst dich über den Bord, tauchst den Arm ein bis zur Schulter und tastest: ein Türsturz, schief im Schlick, und eine Elle darunter ein zweiter, kleiner, rund. Zwei Türen in derselben Wand. Die obere hat die Kerben, mit denen man im Unterdorf die Jahre zählt. Die untere ist glatt gescheuert vom Wasser.

### window.fund_wasser.a.2
Zwischen beiden läuft eine Fuge. Oben ist sie mit altem Teer gestopft, schwarz, rissig. Unten steckt frischer Tang darin, grün, fest hineingedrückt, mit einem Daumen. Jemand bessert diese Tür aus, Jahr um Jahr, wenn niemand es sieht. Du bleibst mit der Hand darauf liegen, bis der Kahn von selbst weitertreibt.

### window.fund_wasser.b.1
Der Haken des Kahns fängt sich in einem Seil. Du ziehst es herauf, Elle für Elle, bis ein Becher kommt, Zinn, innen weiß beschlagen, der Rand von vielen Lippen rund geschliffen. Er hängt am Seil, und am Seil sitzen zwei Knoten. Der erste ist flach und doppelt gelegt, wie die Seiler am Markt ihn machen.

### window.fund_wasser.b.2
Der zweite ist eine Schlinge, die du nie gesehen hast; sie zieht sich zu, wenn man zieht, und gibt nach, wenn man nachgibt. Du löst nichts. Jemand hat getrunken, jemand anderes hat angebunden, damit das Wasser den Becher nicht nimmt, und du kannst nicht sagen, welche Hand welche war. Du hängst ihn zurück, wie er hing, und merkst dir die Stelle.

## Treck

### window.treck.a.1
Ein Junge geht vor dir den Pfad hinauf, eine Alte auf dem Rücken. Ihre Arme liegen um seinen Hals, ihre Füße schleifen im Staub. Neben ihm geht ein kleinerer und singt, zu hoch, zu laut, immer dieselbe Zeile. Als du aufschließt, siehst du, warum: Die Alte hat die Augen halb geschlossen, und bei jeder Zeile öffnet sie sie wieder.

### window.treck.a.2
Der Kleine singt weiter, ohne dich anzusehen. Der Große keucht, unter seinen Knien zittert es. Ihr seid an einer Steigung, an der man wechselt, wenn jemand da ist, der wechselt. Du könntest die Alte ein Stück nehmen, bis dorthin, wo das Gras anfängt.

### window.treck.a.opt.helfen
Die Alte ein Stück tragen

### window.treck.a.opt.weitergehen
Weitergehen

### window.treck.b.1
Am Pfadrand sitzt ein Mann auf einem Stein, neben ihm ein Hund, der nicht mehr kann, die Hinterläufe wie nasse Lappen. Drei Kinder stehen weiter oben am Karren und rufen. Der Mann ruft nicht zurück. Er legt dem Hund die Hand auf den Kopf und streicht ihn, vom Ohr bis zur Schulter, wieder und wieder, so langsam, als wäre Zeit.

### window.treck.b.2
„Geht", sagt er, ohne aufzusehen. „Ich komme nach." Er kommt nicht nach, das wissen die Kinder, die oben immer leiser rufen. Der Hund wäre leicht zu tragen: ein Arm unter die Brust, einer unter den Bauch. Der Mann hat das auch gesehen und es nicht gesagt, weil er dann nichts mehr zu tun hätte, außer zu gehen.

### window.treck.b.opt.helfen
Den Hund aufheben

### window.treck.b.opt.weitergehen
Weitergehen
```

File: `assets/aura-saga/stories/fantasy/text/de/07-system.md`

```md
# Das siebte Jahr: Pegel, Flutworte, Kapitel- und Phasenkarten

<!-- Quelltext der Geschichte fantasy. Jeder Block beginnt mit ### und dem Schlüssel ohne saga.fantasy. -->

## Zähler

### meter.tide.name
Pegel

### meter.stunde.name
Stunde

### meter.sturmzeit.name
Sturmzeit

### meter.naehe.name
Nähe

### meter.nachbarn.name
Nachbarn

## Flutworte

### set.flutworte.licht.gloss
Licht

### set.flutworte.kind.gloss
Kind

### set.flutworte.schwelle.gloss
Schwelle

### set.flutworte.jahr.gloss
Jahr

### set.flutworte.pfand.gloss
Pfand

### set.flutworte.heim.gloss
heimkehren

### set.flutworte.eins.gloss
eins

## Regal

### tagline
Sechs Jahre Land, ein Jahr Wasser, und keiner sieht den anderen.

## Kapitel und Phasen

### chapter.uebergabe.name
Die Übergabe

### chapter.deich.name
Der Deich

### chapter.sturm.name
Sturmflut am Sund

### phase.abend.name
Abend

### phase.nacht.name
Nacht

### phase.morgen.name
Morgen

### phase.ebbe.name
Ebbe

### phase.sturmnacht.name
Sturmnacht

### phase.spitze.name
Die Spitze
```

- [ ] **Step 4: Write `songs.json`**

Three songs of the YuE2 Studio on the author's machine (instrumental, 360 s budget), recorded with their origin, the style text, the seeds in contract section 3 and the hashes of the FLAC masters. The masters stay outside the repository.

File: `assets/aura-saga/stories/fantasy/songs.json`

```json
{
  "version": 1,
  "story": "fantasy",
  "encode": {
    "loopFade": 3.5,
    "kbps": 80,
    "trimThresholdDb": -50
  },
  "songs": {
    "schwellenlied": {
      "file": "audio/schwellenlied.ogg",
      "origin": "yue2",
      "licence": "unverified",
      "title": "Schwellenlied",
      "style": "instrumental, gentle Celtic folk lullaby, Celtic harp carries the lead melody, breathy wooden flute answering each phrase, soft frame drum heartbeat, low cello drone, warm candlelit wistful mood, quiet hopeful longing, close intimate acoustic recording, 72 BPM",
      "bpm": 72,
      "requestedSeconds": 360,
      "sourceBytes": 42903130,
      "sourceSha256": "4a5eb29885ec07e77426acc89f87f14c421c53871d9903f5e4eb093f43f25797",
      "bytes": 2163592,
      "sha256": "f2788049d36a8c6a4bf782c29704750d974d431a998d2abdc7fe064ca93a757d",
      "lufs": -16.1,
      "peakDb": -1.95
    },
    "stillflut": {
      "file": "audio/stillflut.ogg",
      "origin": "yue2",
      "licence": "unverified",
      "title": "Stillflut",
      "style": "instrumental, dark cinematic folk score, deep taiko and frame drums, low string ostinato, bowed double bass, rain and rushing water textures, slow swelling tension, solemn and ominous, wide hall reverb, 84 BPM",
      "bpm": 84,
      "requestedSeconds": 360,
      "sourceBytes": 43125430,
      "sourceSha256": "6815a61aeeb8cd62e21f3e1c473a849878ca479c3f49c41f9622464760ad3910",
      "bytes": 2196526,
      "sha256": "6a3c46e27bf2756f2775cd068bbd15f4b4f7ab2c38b7e80696d7a02d4a8e598e",
      "lufs": -16.1,
      "peakDb": -1.83
    },
    "gezeitengrund": {
      "file": "audio/gezeitengrund.ogg",
      "origin": "yue2",
      "licence": "unverified",
      "title": "Gezeitengrund",
      "style": "instrumental, underwater ambient drone, wordless choral pads, glassy bell-like textures, glass harmonica, soft sub bass swells, weightless serene ancient mood, cold luminous shimmer, deep cathedral reverb, 60 BPM",
      "bpm": 60,
      "requestedSeconds": 360,
      "sourceBytes": 49860058,
      "sourceSha256": "a160a801d9455e35e0081ae05a0988950de24bdc00e0fc5e5cd8b2516ee89828",
      "bytes": 2502687,
      "sha256": "9188dccc81550537c146e447a3b97446a545982a14804f8ffdab3974efa90314",
      "lufs": -16.1,
      "peakDb": -3.8
    }
  }
}
```

- [ ] **Step 5: Compile the German text**

The compiled table `ui/3d/aura-saga/v1/fantasy/text/de.json` is written by the compiler, not by hand.

Run: `node scripts/aura-saga-text.mjs fantasy`

Expected: exit code 0.

Run: `node -e "const fs=require('fs'),c=require('crypto');const b=fs.readFileSync('ui/3d/aura-saga/v1/fantasy/text/de.json');const h=c.createHash('sha256').update(b).digest('hex');const t=JSON.parse(b.toString('utf8'));if(h!=='b735e0cef26ae76dfb1ecec6b61a0ffa580678536e267c85ac6b06bd939d4228'||b.length!==108724||Object.keys(t).length!==514)throw new Error('the compiled table differs: '+b.length+' bytes, '+Object.keys(t).length+' keys, '+h);if(!Object.keys(t).every(k=>k.startsWith('saga.fantasy.')))throw new Error('foreign key');console.log('de.json 108724 bytes, 514 keys, sha256 '+h.slice(0,8))"`

Expected: exit code 0. It prints `de.json 108724 bytes, 514 keys, sha256 b735e0ce`: the compiler is deterministic, every key starts with `saga.fantasy.`, and the table is far below the 512 KiB cap.

Run: `node scripts/aura-saga-text.mjs fantasy --check`

Expected: exit code 0. The table on disk is what the sources compile to.

- [ ] **Step 6: Encode the songs from the masters**

The tool refuses a master whose SHA-256 differs from `songs.json`. It needs ffmpeg 8 or newer with `libvorbis`. It writes `ui/3d/aura-saga/v1/fantasy/audio/`.

Run: `node scripts/build-aura-saga-audio.mjs fantasy --songs C:/disposable/aura-saga-art/fantasy/songs/masters`

Expected: exit code 0.

Run: `node -e "const fs=require('fs'),c=require('crypto');const sha=b=>c.createHash('sha256').update(b).digest('hex');const want={'gezeitengrund':[2502687,'9188dccc81550537c146e447a3b97446a545982a14804f8ffdab3974efa90314','a160a801'],'schwellenlied':[2163592,'f2788049d36a8c6a4bf782c29704750d974d431a998d2abdc7fe064ca93a757d','4a5eb298'],'stillflut':[2196526,'6a3c46e27bf2756f2775cd068bbd15f4b4f7ab2c38b7e80696d7a02d4a8e598e','6815a61a']};const m=JSON.parse(fs.readFileSync('assets/aura-saga/stories/fantasy/songs.json','utf8')).songs;let total=0;for(const id of Object.keys(want)){const o=fs.readFileSync('ui/3d/aura-saga/v1/fantasy/audio/'+id+'.ogg');if(o.toString('latin1',0,4)!=='OggS')throw new Error(id+': not an Ogg file');if(o.length!==want[id][0]||sha(o)!==want[id][1])throw new Error(id+'.ogg differs: '+o.length+' bytes, '+sha(o));if(m[id].bytes!==o.length||m[id].sha256!==sha(o)||!m[id].sourceSha256.startsWith(want[id][2]))throw new Error('songs.json does not describe '+id);total+=o.length}if(fs.readdirSync('ui/3d/aura-saga/v1/fantasy/audio/').sort().join()!==Object.keys(want).map(x=>x+'.ogg').join())throw new Error('unexpected files in audio/');if(total!==6862805)throw new Error('audio total '+total);console.log('3 songs, '+total+' bytes, masters and songs.json agree')"`

Expected: exit code 0. It prints `3 songs, 6862805 bytes, masters and songs.json agree`: each Ogg file has the size and SHA-256 of the contract, and `songs.json` describes it.

Run: `node -e "const fs=require('fs'),c=require('crypto');const h=c.createHash('sha256').update(fs.readFileSync('assets/aura-saga/stories/fantasy/songs.json')).digest('hex');if(h!=='475af48dd5536a23b9056cf5c470d35b7f54978d99e620611cac0a130dcaa587')throw new Error('songs.json changed by the run: '+h);console.log('songs.json unchanged, sha256 '+h.slice(0,8))"`

Expected: exit code 0. The tool rewrote `songs.json` with the same content: the masters passed the hash rule and the encode is reproducible.

- [ ] **Step 7: Lint the story**

Run: `node scripts/aura-saga-lint.mjs fantasy`

Expected: FAIL (exit code not 0). The only errors are the sixteen `assets:` errors "sheet ... is not in the atlas": the pack already uses the sheets of Task 6, and the story has no art folder yet.

Run: `! node scripts/aura-saga-lint.mjs fantasy 2>&1 | grep '^ERROR' | grep -v '^ERROR assets:'`

Expected: exit code 0. No error of the pack, the text, the words or the dialogue: every line of the output that starts with `ERROR` starts with `ERROR assets:`.

- [ ] **Step 8: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 382 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 9: Commit**

Run the graph checks of section 0 first (`impact` before an existing function is edited, `detect_changes` with `scope: "all"` before this commit). `git diff --cached --name-only` must list only files of this task.

```bash
git add ui/3d/aura-saga/v1/fantasy/story.json ui/3d/aura-saga/v1/fantasy/places.json ui/3d/aura-saga/v1/fantasy/things.json ui/3d/aura-saga/v1/fantasy/people.json ui/3d/aura-saga/v1/fantasy/dialogue.json ui/3d/aura-saga/v1/fantasy/beats.json ui/3d/aura-saga/v1/fantasy/rules.json ui/3d/aura-saga/v1/fantasy/windows.json ui/3d/aura-saga/v1/fantasy/ai.json assets/aura-saga/stories/fantasy/text/de/01-orte.md assets/aura-saga/stories/fantasy/text/de/02-dinge.md assets/aura-saga/stories/fantasy/text/de/03-figuren.md assets/aura-saga/stories/fantasy/text/de/04-szenen.md assets/aura-saga/stories/fantasy/text/de/05-enden.md assets/aura-saga/stories/fantasy/text/de/06-fenster.md assets/aura-saga/stories/fantasy/text/de/07-system.md assets/aura-saga/stories/fantasy/songs.json ui/3d/aura-saga/v1/fantasy/text/de.json ui/3d/aura-saga/v1/fantasy/audio/
git diff --cached --name-only
git commit -m 'feat(aura-saga): "Das siebte Jahr" pack, German text and songs (P5)' -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/3d/aura-saga/v1/fantasy/story.json ui/3d/aura-saga/v1/fantasy/places.json ui/3d/aura-saga/v1/fantasy/things.json ui/3d/aura-saga/v1/fantasy/people.json ui/3d/aura-saga/v1/fantasy/dialogue.json ui/3d/aura-saga/v1/fantasy/beats.json ui/3d/aura-saga/v1/fantasy/rules.json ui/3d/aura-saga/v1/fantasy/windows.json ui/3d/aura-saga/v1/fantasy/ai.json assets/aura-saga/stories/fantasy/text/de/01-orte.md assets/aura-saga/stories/fantasy/text/de/02-dinge.md assets/aura-saga/stories/fantasy/text/de/03-figuren.md assets/aura-saga/stories/fantasy/text/de/04-szenen.md assets/aura-saga/stories/fantasy/text/de/05-enden.md assets/aura-saga/stories/fantasy/text/de/06-fenster.md assets/aura-saga/stories/fantasy/text/de/07-system.md assets/aura-saga/stories/fantasy/songs.json ui/3d/aura-saga/v1/fantasy/text/de.json ui/3d/aura-saga/v1/fantasy/audio/
```
