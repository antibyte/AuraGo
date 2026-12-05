/* SPDX-License-Identifier: MIT */
/* AuraGo Synth Studio tracker: tk_* C ABI over the unchanged HivelyTracker replayer
   (hvl2wav/replay.c, BSD-3-Clause), playing AHX (THX) and HVL modules. */
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* The replayer prints diagnostics; the engine has no console. stdio.h is included first so the
   macro only affects the calls inside replay.c. */
#define printf(...) ((void)0)
#include "replay.c"
#undef printf

#include "tk_abi.h"

#define HVL_PAD (256 * 1024)
#define HVL_FRAME_MAX 3840

struct tk_engine {
    int32_t rate;
    struct hvl_tune *ht;
    int32_t is_ahx;
    int32_t playing;
    int32_t ended;
    int32_t loop;
    int32_t separation;
    int32_t max_seconds;
    int32_t gain_mb;
    uint32_t mute_mask;
    uint64_t frames_played;
    int32_t frame_len;
    int32_t frame_pos;
    int16_t frame[HVL_FRAME_MAX * 2];
    float out[TK_MAX_FRAMES * 2];
    float vu[TK_MAX_VU_CHANNELS * 2];
};

static uint8_t g_io[TK_IO_BYTES];
static int g_replayer_ready;

#define TK_NEED_TUNE(h) do { if (!(h)) return TK_E_ARG; if (!(h)->ht) return TK_E_STATE; } while (0)

static int32_t put_bytes(const char *s, size_t n) {
    if (n > TK_IO_BYTES) n = TK_IO_BYTES;
    if (n) memcpy(g_io, s, n);
    return (int32_t)n;
}

/* Latin-1 to UTF-8, stopping at NUL, after max input bytes or when cap is reached. */
static size_t latin1_to_utf8(const char *src, size_t max, uint8_t *dst, size_t cap) {
    size_t o = 0;
    for (size_t i = 0; i < max && src[i]; ++i) {
        const uint8_t c = (uint8_t)src[i];
        if (c < 0x80) {
            if (o + 1 > cap) break;
            dst[o++] = c;
        } else {
            if (o + 2 > cap) break;
            dst[o++] = (uint8_t)(0xC0 | (c >> 6));
            dst[o++] = (uint8_t)(0x80 | (c & 0x3F));
        }
    }
    return o;
}

/* hvl_reset/hvl_load_ahx read without bounds checks; reject headers that would index past the
   256 KiB zero pad or into the stereo tables. */
static int hvl_valid(const uint8_t *b, int32_t len) {
    if (len < 16) return 0;
    const uint32_t posn = ((uint32_t)(b[6] & 0x0f) << 8) | b[7];
    const uint32_t name = ((uint32_t)b[4] << 8) | b[5];
    if (posn < 1 || posn > 1000 || b[10] < 1 || b[10] > 64 || b[12] > 64 || name >= (uint32_t)len) return 0;
    if (b[0] == 'T' && b[1] == 'H' && b[2] == 'X' && b[3] < 3) return 1;
    if (b[0] == 'H' && b[1] == 'V' && b[2] == 'L' && b[3] <= 1) return ((b[8] >> 2) + 4) <= 16 && b[15] <= 4;
    return 0;
}

static void reset_state(tk_engine *h) {
    h->playing = 0;
    h->ended = 0;
    h->frames_played = 0;
    h->frame_len = 0;
    h->frame_pos = 0;
    h->mute_mask = 0;
    memset(h->vu, 0, sizeof(h->vu));
}

/* hvl_DecodeFrame with per-channel mutes applied between the replay tick and the mix, so a muted
   channel still runs its song commands. */
static void decode_frame(tk_engine *h) {
    struct hvl_tune *ht = h->ht;
    const uint32 samples = ht->ht_Frequency / 50 / ht->ht_SpeedMultiplier;
    int8 *b1 = (int8 *)&h->frame[0];
    int8 *b2 = (int8 *)&h->frame[1];
    for (int k = 0; k < ht->ht_SpeedMultiplier; ++k) {
        hvl_play_irq(ht);
        for (int c = 0; c < ht->ht_Channels; ++c) {
            if (h->mute_mask & (1u << c)) ht->ht_Voices[c].vc_VoiceVolume = 0;
        }
        hvl_mixchunk(ht, samples, b1, b2, 4);
        b1 += samples * 4;
        b2 += samples * 4;
    }
    h->frame_len = (int32_t)(samples * ht->ht_SpeedMultiplier);
    h->frame_pos = 0;
}

static void fill_vu(tk_engine *h) {
    memset(h->vu, 0, sizeof(h->vu));
    if (!h->ht || !h->playing) return;
    const int n = h->ht->ht_Channels < TK_MAX_VU_CHANNELS ? h->ht->ht_Channels : TK_MAX_VU_CHANNELS;
    for (int c = 0; c < n; ++c) {
        const struct hvl_voice *v = &h->ht->ht_Voices[c];
        const float level = (float)v->vc_VoiceVolume / 64.0f;
        h->vu[c * 2] = level * (float)v->vc_PanMultLeft / 255.0f;
        h->vu[c * 2 + 1] = level * (float)v->vc_PanMultRight / 255.0f;
    }
}

TK_EXPORT int32_t tk_abi_version(void) { return TK_ABI_VERSION; }
TK_EXPORT int32_t tk_engine_id(void) { return TK_ENGINE_HVL; }
TK_EXPORT void *tk_alloc(int32_t size) { return malloc(size > 0 ? (size_t)size : 1u); }
TK_EXPORT void tk_free(void *p) { free(p); }
TK_EXPORT uint8_t *tk_io_ptr(void) { return g_io; }

TK_EXPORT tk_engine *tk_create(int32_t rate) {
    if (rate < TK_MIN_RATE || rate > TK_MAX_RATE) return NULL;
    tk_engine *h = (tk_engine *)calloc(1, sizeof(tk_engine));
    if (!h) return NULL;
    if (!g_replayer_ready) {
        hvl_InitReplayer();
        g_replayer_ready = 1;
    }
    h->rate = rate;
    h->loop = 1;
    h->separation = 100;
    h->max_seconds = 900;
    return h;
}

TK_EXPORT void tk_destroy(tk_engine *h) {
    if (!h) return;
    if (h->ht) hvl_FreeTune(h->ht);
    free(h);
}

TK_EXPORT int32_t tk_load(tk_engine *h, const uint8_t *data, int32_t len, int32_t flags) {
    if (!h || !data || len <= 0) return TK_E_ARG;
    if (flags & TK_LOAD_EDITOR) return TK_E_NOT_EDITABLE;
    if (flags) return TK_E_ARG;
    if (h->ht) {
        hvl_FreeTune(h->ht);
        h->ht = NULL;
    }
    reset_state(h);
    if (!hvl_valid(data, len)) return TK_E_FORMAT;
    uint8_t *copy = (uint8_t *)calloc((size_t)len + HVL_PAD, 1);
    if (!copy) return TK_E_NOMEM;
    memcpy(copy, data, (size_t)len);
    h->ht = hvl_reset(copy, (uint32)len, 4, (uint32)h->rate, FALSE);
    free(copy);
    if (!h->ht) return TK_E_FORMAT;
    h->is_ahx = data[0] == 'T';
    return TK_OK;
}

TK_EXPORT int32_t tk_render(tk_engine *h, int32_t frames) {
    if (!h || frames < 0 || frames > TK_MAX_FRAMES) return TK_E_ARG;
    memset(h->out, 0, sizeof(float) * 2 * (size_t)frames);
    int32_t produced = 0;
    if (h->ht && h->playing && !h->ended) {
        const float gain = (float)(pow(10.0, h->gain_mb / 2000.0) / 32768.0);
        const float width = (float)h->separation / 100.0f;
        const uint64_t cap = (uint64_t)h->max_seconds * (uint64_t)h->rate;
        while (produced < frames) {
            if (h->frame_pos >= h->frame_len) {
                if (!h->loop && (h->ht->ht_SongEndReached || h->frames_played >= cap)) {
                    h->ended = 1;
                    break;
                }
                decode_frame(h);
            }
            int32_t n = h->frame_len - h->frame_pos;
            if (n > frames - produced) n = frames - produced;
            for (int32_t i = 0; i < n; ++i) {
                const float l = (float)h->frame[(h->frame_pos + i) * 2] * gain;
                const float r = (float)h->frame[(h->frame_pos + i) * 2 + 1] * gain;
                const float m = (l + r) * 0.5f;
                const float s = (l - r) * 0.5f * width;
                h->out[(produced + i) * 2] = m + s;
                h->out[(produced + i) * 2 + 1] = m - s;
            }
            h->frame_pos += n;
            produced += n;
            h->frames_played += (uint64_t)n;
        }
        fill_vu(h);
        if (h->ended) h->playing = 0;
    } else {
        fill_vu(h);
    }
    return produced;
}

TK_EXPORT float *tk_out_ptr(tk_engine *h) { return h ? h->out : NULL; }
TK_EXPORT float *tk_vu_ptr(tk_engine *h) { return h ? h->vu : NULL; }

TK_EXPORT int32_t tk_set_playing(tk_engine *h, int32_t playing) {
    TK_NEED_TUNE(h);
    if (playing && h->ended) return TK_E_STATE;
    h->playing = playing != 0;
    return TK_OK;
}

TK_EXPORT int32_t tk_is_ended(tk_engine *h) { TK_NEED_TUNE(h); return h->ended ? 1 : 0; }
TK_EXPORT int32_t tk_get_order(tk_engine *h) { TK_NEED_TUNE(h); return h->ht->ht_PosNr; }
TK_EXPORT int32_t tk_get_row(tk_engine *h) { TK_NEED_TUNE(h); return h->ht->ht_NoteNr; }
TK_EXPORT int32_t tk_get_pattern(tk_engine *h) { TK_NEED_TUNE(h); return -1; }
TK_EXPORT int32_t tk_get_speed(tk_engine *h) { TK_NEED_TUNE(h); return h->ht->ht_Tempo; }

TK_EXPORT double tk_get_tempo(tk_engine *h) {
    if (!h) return TK_E_ARG;
    if (!h->ht) return TK_E_STATE;
    return 125.0 * h->ht->ht_SpeedMultiplier;
}

TK_EXPORT int32_t tk_get_num_channels(tk_engine *h) { TK_NEED_TUNE(h); return h->ht->ht_Channels; }

TK_EXPORT double tk_get_position_seconds(tk_engine *h) {
    if (!h) return TK_E_ARG;
    if (!h->ht) return TK_E_STATE;
    return (double)h->frames_played / (double)h->rate;
}

TK_EXPORT double tk_get_duration_seconds(tk_engine *h) {
    if (!h) return TK_E_ARG;
    if (!h->ht) return TK_E_STATE;
    return -1.0;
}

TK_EXPORT int32_t tk_get_num_subsongs(tk_engine *h) { TK_NEED_TUNE(h); return h->ht->ht_SubsongNr + 1; }

TK_EXPORT int32_t tk_select_subsong(tk_engine *h, int32_t subsong) {
    TK_NEED_TUNE(h);
    if (subsong < 0 || subsong > h->ht->ht_SubsongNr) return TK_E_RANGE;
    if (!hvl_InitSubsong(h->ht, (uint32)subsong)) return TK_E_RANGE;
    h->ended = 0;
    h->frames_played = 0;
    h->frame_len = 0;
    h->frame_pos = 0;
    return TK_OK;
}

TK_EXPORT int32_t tk_get_subsong(tk_engine *h) { TK_NEED_TUNE(h); return h->ht->ht_SongNum; }
TK_EXPORT int32_t tk_seek_seconds(tk_engine *h, double seconds) { (void)seconds; TK_NEED_TUNE(h); return TK_E_UNSUPPORTED; }
TK_EXPORT int32_t tk_set_position(tk_engine *h, int32_t order, int32_t row) { (void)order; (void)row; TK_NEED_TUNE(h); return TK_E_UNSUPPORTED; }

TK_EXPORT int32_t tk_get_string(tk_engine *h, int32_t key) {
    if (key == TK_STR_EXTENSIONS) return put_bytes("ahx;hvl;thx", 11);
    TK_NEED_TUNE(h);
    switch (key) {
    case TK_STR_TITLE:
        return (int32_t)latin1_to_utf8(h->ht->ht_Name, 128, g_io, TK_IO_BYTES);
    case TK_STR_TYPE:
        return h->is_ahx ? put_bytes("ahx", 3) : put_bytes("hvl", 3);
    case TK_STR_TYPE_LONG:
    case TK_STR_TRACKER:
        return h->is_ahx ? put_bytes("AHX", 3) : put_bytes("HivelyTracker", 13);
    case TK_STR_INSTRUMENT_NAMES: {
        size_t o = 0;
        for (int i = 1; i <= h->ht->ht_InstrumentNr; ++i) {
            if (i > 1) {
                if (o >= TK_IO_BYTES) break;
                g_io[o++] = '\n';
            }
            o += latin1_to_utf8(h->ht->ht_Instruments[i].ins_Name, 128, g_io + o, TK_IO_BYTES - o);
        }
        return (int32_t)o;
    }
    case TK_STR_ARTIST:
    case TK_STR_MESSAGE:
    case TK_STR_SAMPLE_NAMES:
    case TK_STR_SUBSONG_NAMES:
    case TK_STR_WARNINGS:
    case TK_STR_MISSING_FILES:
        return 0;
    default:
        return TK_E_ARG;
    }
}

TK_EXPORT int32_t tk_set_ctl(tk_engine *h, int32_t ctl, int32_t value) {
    if (!h) return TK_E_ARG;
    switch (ctl) {
    case TK_CTL_LOOP:
        if (value != 0 && value != 1) return TK_E_RANGE;
        h->loop = value;
        return TK_OK;
    case TK_CTL_AMIGA_FILTER:
        return TK_E_UNSUPPORTED;
    case TK_CTL_STEREO_SEPARATION:
        if (value < 0 || value > 200) return TK_E_RANGE;
        h->separation = value;
        return TK_OK;
    case TK_CTL_MAX_SECONDS:
        if (value < 1 || value > 86400) return TK_E_RANGE;
        h->max_seconds = value;
        return TK_OK;
    case TK_CTL_GAIN_MB:
        if (value < -2000 || value > 1000) return TK_E_RANGE;
        h->gain_mb = value;
        return TK_OK;
    default:
        return TK_E_ARG;
    }
}

TK_EXPORT int32_t tk_get_ctl(tk_engine *h, int32_t ctl) {
    if (!h) return TK_CTL_INVALID;
    switch (ctl) {
    case TK_CTL_LOOP: return h->loop;
    case TK_CTL_STEREO_SEPARATION: return h->separation;
    case TK_CTL_MAX_SECONDS: return h->max_seconds;
    case TK_CTL_GAIN_MB: return h->gain_mb;
    default: return TK_CTL_INVALID;
    }
}

TK_EXPORT int32_t tk_set_channel_mute(tk_engine *h, int32_t channel, int32_t mute) {
    TK_NEED_TUNE(h);
    if (channel < 0 || channel >= h->ht->ht_Channels) return TK_E_RANGE;
    if (mute) h->mute_mask |= 1u << channel;
    else h->mute_mask &= ~(1u << channel);
    return TK_OK;
}
