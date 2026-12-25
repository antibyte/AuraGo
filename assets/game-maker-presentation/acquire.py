"""Verify the reviewed CC0 source lock, optionally fetching missing originals."""
import hashlib
import http.cookiejar
import json
from pathlib import Path
import subprocess
import urllib.request

ROOT = Path(__file__).resolve().parent / 'sources'
FOLEY = ROOT.parents[1] / 'voxel-territory/foley'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def acquire(meta):
    # Kenney serves a temporary download URL. Never pin or persist that URL.
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    page = opener.open(meta['page'], timeout=40).read().decode()
    if 'CC0' not in page.upper():
        raise ValueError('CC0 declaration missing: ' + meta['page'])
    url = meta['url']
    headers = {'Referer': meta['page']}
    if url.startswith('https://kenney.nl/download-link/'):
        with opener.open(urllib.request.Request(url, headers=headers), timeout=40) as response:
            url = json.load(response)['url']
    with opener.open(urllib.request.Request(url, headers=headers), timeout=120) as response:
        data = response.read()
    if digest(data) != meta['sha256']:
        raise ValueError('Upstream audio changed: ' + meta['page'])
    if 'excerpt_seconds' in meta:
        # Keep whole Vorbis packets, with no second lossy encode.
        data = subprocess.check_output([
            'ffmpeg', '-v', 'error', '-i', 'pipe:0', '-t', str(meta['excerpt_seconds']),
            '-c:a', 'copy', '-map_metadata', '-1', '-fflags', '+bitexact', '-f', 'ogg', 'pipe:1'
        ], input=data)
    return data


def sources(fetch=False):
    locked = json.loads((ROOT / 'sources.json').read_text(encoding='utf-8'))
    for name, meta in locked.items():
        path = FOLEY / meta['shared'] if 'shared' in meta else ROOT / meta['file']
        if meta['license'] != 'CC0-1.0':
            raise ValueError('Unapproved source: ' + name)
        missing = fetch and 'file' in meta and not path.exists()
        data = acquire(meta) if missing else path.read_bytes()
        expected = meta.get('excerpt_sha256') or meta.get('member_sha256') or meta['sha256']
        if digest(data) != expected:
            raise ValueError('Unexpected source bytes: ' + name)
        if missing:
            with path.open('xb') as f:
                f.write(data)
        yield name, path, meta


if __name__ == '__main__':
    print(f'{len(list(sources(fetch=True)))} verified CC0 sources')
