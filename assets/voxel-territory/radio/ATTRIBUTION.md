# Radio voice attribution

The shipped Ogg files are pre-rendered synthetic speech authored offline with Piper TTS. The voice models themselves are not included in the game payload.

The German `Kerstin` voice uses a model whose own German recordings are CC0 and whose training chain includes reader 92 of the Hi-Fi Multi-Speaker English TTS Dataset. Credit that CC BY 4.0 source as follows:

> Hi-Fi Multi-Speaker English TTS Dataset by Evelina Bakhturina, Vitaly Lavrukhin, Boris Ginsburg, and Yang Zhang, OpenSLR SLR109, https://www.openslr.org/109/, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Used through the `de_DE-kerstin-medium` Piper voice model; the resulting speech was synthesized and filtered for radio bandwidth.

The `Thorsten` dataset and its `rdh` base are CC0. The English `John` and `Kristin` models use public-domain LibriVox recordings. Their model cards and exact hashes are listed in `manifest.json`. The Hugging Face repository's top-level MIT metadata is not treated as a license grant for each individual voice; each model's card and full training chain were checked.

Piper documents the full model-training chain and its commercial-use classifications in [Voice licensing](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/LICENSING.md) and [Commercial use](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/COMMERCIAL_USE.md). Piper states that it does not grant rights over voice models and does not resolve whether model weights or generated audio are derivative works. These sources were selected from CC0/public-domain data or the CC BY 4.0 chain above; the applicable attribution is retained here.

The Piper engine is GPL-3.0-or-later and was used only as a local authoring dependency. It is not shipped with the Ogg payload. No Windows voice, original game voice asset, actor imitation, or externally generated audio was used.
