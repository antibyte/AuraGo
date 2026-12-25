"""Reproducible Game Maker presentation assets. Requires NumPy and FFmpeg offline."""
import argparse
import json
from pathlib import Path

from acquire import digest, sources
from catalog import VERSION, SOUND_VERSION, SOUND_GROUPS, LOOPS, effect_assets
from mastering import master
from sound_design import LOOP_MIXES, SHOTS

ROOT = Path(__file__).resolve().parent
PACKS = ROOT.parents[1] / 'internal/gamemaker/asset_packs'
MIT = (ROOT.parents[1] / 'LICENSE').read_text(encoding='utf-8')

# Search terms describe the material, action or common alternative term.
ALIASES = {
    'forest-day': 'bird birdsong woods', 'forest-night': 'crickets insects woods',
    'wind-strong': 'gust storm', 'stream': 'water creek river brook',
    'ocean': 'waves sea beach surf', 'industrial': 'factory machinery',
    'space-hum': 'spaceship drone sci-fi', 'fire': 'flame fireplace campfire crackle',
    'engine': 'vehicle motor diesel', 'thunder': 'storm lightning',
    'step-water': 'wet puddle', 'dash': 'whoosh sprint', 'dodge-roll': 'evade',
    'land': 'landing fall', 'reload': 'weapon magazine',
    'sword-draw': 'blade equip', 'sword-swing': 'blade melee slash whoosh',
    'shield-block': 'metal parry clash', 'bow-shot': 'archery arrow shoot',
    'arrow-hit': 'target archery', 'impact-flesh': 'punch hit body',
    'impact-stone': 'rock hit', 'impact-metal': 'clang hit', 'electric-spark': 'zap arc',
    'crate-break': 'wood smash box', 'glass-break': 'shatter window',
    'chest-open': 'loot treasure', 'lock-open': 'key padlock', 'coin-drop': 'money gold',
    'page-turn': 'book paper', 'rockfall': 'debris cave', 'pickup': 'collect reward',
    'victory': 'win success', 'defeat': 'lose failure game over', 'level-up': 'rank xp',
    'checkpoint': 'save progress', 'respawn': 'revive spawn', 'power-up': 'bonus boost',
    'frost-shatter': 'ice freeze', 'heal': 'health potion', 'teleport': 'portal warp',
    'fireball': 'flame attack', 'shield-up': 'barrier protection', 'spell-cast': 'wizard',
    'dice-roll': 'throw', 'card-shuffle': 'deck', 'card-deal': 'play draw',
    'ui-click': 'button mouse press', 'ui-hover': 'rollover focus', 'ui-back': 'return',
    'ui-confirm': 'accept success ok', 'ui-cancel': 'reject dismiss',
    'ui-error': 'invalid denied failure', 'ui-warning': 'alert', 'ui-notification': 'message ping',
    'ui-toggle-on': 'switch enable', 'ui-toggle-off': 'switch disable',
    'ui-slider': 'tick volume adjust', 'ui-tab': 'navigation', 'ui-type': 'keyboard typing key',
    'ui-delete': 'remove trash', 'ui-drag': 'grab', 'ui-drop': 'release',
    'ui-save': 'file stored', 'ui-unlock': 'achievement',
}


def sound_asset(sound, category, inputs, outputs):
    data, duration, origin = master(sound, category, inputs)
    file = dict(file=f'sounds/{sound}.wav', bytes=len(data), sha256=digest(data))
    outputs[PACKS / 'aurago-sounds' / file['file']] = data
    loop = sound in LOOPS
    tags = sound.split('-') + [category] + ALIASES.get(sound, '').split()
    if sound.startswith('step-'):
        tags.extend(['footstep', 'footsteps', 'walking'])
    if sound in ('pistol', 'rifle', 'shotgun', 'laser'):
        tags.extend(['gun', 'shoot', 'shot', 'weapon'])
    if loop:
        tags.extend(['ambient', 'environment', 'loop'])
    if category == 'ui':
        tags.extend(['interface', 'menu'])
    name = sound.replace('-', ' ').title().replace('Ui ', 'UI ')
    label = 'Seamless loop' if loop else 'Interface cue' if category == 'ui' else 'Spatial sound cue'
    return dict(id=sound, name=name, category=category, description=f'{label}: {name}',
                tags=list(dict.fromkeys(tags)), dimensions=['2d', '3d'], loop=loop,
                duration=duration, gain=.6 if loop else .8, files=[file], provenance=origin)


def encode(value):
    return (json.dumps(value, indent=2, ensure_ascii=False) + '\n').encode()


def main(check=False):
    inputs = {key: (path, meta) for key, path, meta in sources()}
    ids = [sound for group in SOUND_GROUPS.values() for sound in group]
    if len(ids) != 90 or len(set(ids)) != len(ids) or set(LOOP_MIXES) != LOOPS or set(SHOTS) != set(ids) - LOOPS:
        raise ValueError('Sound IDs and recipes do not agree')
    outputs = {}
    sounds = [sound_asset(sound, category, inputs, outputs)
              for category, group in SOUND_GROUPS.items() for sound in group]
    effects = effect_assets()
    catalog = json.loads((PACKS / 'catalog.json').read_text(encoding='utf-8'))
    for pack, kind, version, items in [('aurago-effects', 'effect', VERSION, effects),
                                        ('aurago-sounds', 'audio', SOUND_VERSION, sounds)]:
        meta = dict(id=pack, version=version, kind=kind, schema_version=1,
                    name='AuraGo Sounds' if kind == 'audio' else 'AuraGo Effects',
                    description='Offline curated game ' + kind + ' library',
                    tags=[kind, 'presentation'], assets=items)
        outputs[PACKS / pack / 'manifest.json'] = encode(meta)
        license_text = MIT + '\nOwn code and synthesized sounds: MIT. Third-party samples: CC0-1.0. See each imported asset metadata record for source, author, processing and checksums.\n'
        if kind == 'audio':
            license_text += '\n' + (ROOT / 'CC0-1.0.txt').read_text(encoding='utf-8')
        outputs[PACKS / pack / 'LICENSE.txt'] = license_text.encode()
        # Other generators also own rows. Preserve their order and content.
        entry = dict(id=pack, kind=kind, version=version, name=pack.replace('-', ' ').title(),
                     description='Curated offline ' + kind + ' presets', tags=[kind, 'presentation'])
        for index, row in enumerate(catalog):
            if row['id'] == pack:
                catalog[index] = entry
                break
        else:
            catalog.append(entry)
    outputs[PACKS / 'catalog.json'] = encode(catalog)
    size = sum(len(data) for path, data in outputs.items() if path.name != 'catalog.json')
    if size >= 48 * 1024 * 1024:
        raise ValueError(f'Presentation pack over budget: {size} bytes')
    for path, data in outputs.items():
        if check:
            if path.read_bytes() != data:
                raise ValueError('Rebuild ' + str(path))
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
    print(f'{len(sounds)} sounds, {len(effects)} effect/atmosphere presets, {size/1024/1024:.2f} MiB')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    main(parser.parse_args().check)
