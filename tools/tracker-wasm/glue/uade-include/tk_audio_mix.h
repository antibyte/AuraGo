/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: per-channel mute at the Paula mixer, included by the patched audio.c.
 Bit n mutes channel n; channels 0 and 3 are left, 1 and 2 are right. */
#ifndef AURAGO_TK_AUDIO_MIX_H
#define AURAGO_TK_AUDIO_MIX_H
extern unsigned int tk_uade_mute_mask;
#define TK_MIX_L(o) (((tk_uade_mute_mask & 1u) ? 0 : (o)[0]) + ((tk_uade_mute_mask & 8u) ? 0 : (o)[3]))
#define TK_MIX_R(o) (((tk_uade_mute_mask & 2u) ? 0 : (o)[1]) + ((tk_uade_mute_mask & 4u) ? 0 : (o)[2]))
#endif
