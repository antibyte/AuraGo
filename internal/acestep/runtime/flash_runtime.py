"""One offline ACE Music generation per process. No weights remain on the GPU at idle."""
import os
from pathlib import Path
import secrets
import subprocess
import tempfile

import aurago_runtime as common

MODEL = 'ace-music-v1-flash-q4_0.gguf'
CLI = '/opt/acestep/audiocpp_cli'


def command(request, index, wav):
    seed = request['seed'] if request['seed'] >= 0 else secrets.randbits(31)
    prompt = request['caption']
    if request['bpm']:
        prompt += ', %d BPM' % request['bpm']
    args = [CLI, '--task', 'gen', '--family', 'ace_music', '--model', str(common.MODELS / 'flash' / MODEL),
            '--backend', 'vulkan', '--device', str(index), '--threads', '6', '--text', prompt,
            '--request-option', 'duration_sec=' + str(request['duration']), '--seed', str(seed),
            '--out', str(wav), '--session-option', 'mem_saver=true',
            '--session-option', 'decoder_implicit_gemm=false']
    if request['lyrics'].strip() != '[Instrumental]':
        args.extend(['--request-option', 'lyrics=' + request['lyrics']])
        if request['vocal_language']:
            args.extend(['--request-option', 'language=' + request['vocal_language']])
    return args


def synthesize(request, index, part):
    env = dict(os.environ, GGML_BACKEND='Vulkan' + str(index), GGML_VK_DISABLE_F16='1')
    env.pop('ACESTEP_API_KEY', None)
    # Keep untrusted text in individual arguments. Never forward native output
    # (which may contain lyrics) to Docker logs or expose a user-selected path.
    with tempfile.TemporaryDirectory() as directory:
        wav = Path(directory) / 'song.wav'
        for args, timeout in [
            (command(request, index, wav), 21600),
            (['ffmpeg', '-nostdin', '-v', 'error', '-i', str(wav), '-map_metadata', '-1',
              '-c:a', 'libmp3lame', '-b:a', '192k', '-f', 'mp3', str(part)], 120),
        ]:
            result = subprocess.run(args, cwd=directory, env=env, stdin=subprocess.DEVNULL,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=timeout)
            if result.returncode:
                raise RuntimeError('acestep_generation_failed')
