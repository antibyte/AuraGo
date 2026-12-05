/* SPDX-License-Identifier: MIT */
/* AuraGo Synth Studio tracker: the raw C ABI exported by every tracker engine
   (openmpt.wasm, hvl.wasm, uade.wasm). Plan 0 contract a; ABI version 1. */
#ifndef AURAGO_TK_ABI_H
#define AURAGO_TK_ABI_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define TK_ABI_VERSION 1

#define TK_ENGINE_OPENMPT 1
#define TK_ENGINE_HVL 2
#define TK_ENGINE_UADE 3

#define TK_MAX_FRAMES 4096
#define TK_MAX_VU_CHANNELS 64
#define TK_IO_BYTES 1048576
#define TK_MIN_RATE 8000
#define TK_MAX_RATE 192000

#define TK_OK 0
#define TK_E_ARG (-1)
#define TK_E_NOMEM (-2)
#define TK_E_FORMAT (-3)
#define TK_E_STATE (-4)
#define TK_E_RANGE (-5)
#define TK_E_UNSUPPORTED (-6)
#define TK_E_NOT_EDITABLE (-7)
#define TK_E_INTERNAL (-8)

#define TK_LOAD_EDITOR 1

#define TK_STR_TITLE 1
#define TK_STR_TYPE 2
#define TK_STR_TYPE_LONG 3
#define TK_STR_TRACKER 4
#define TK_STR_ARTIST 5
#define TK_STR_MESSAGE 6
#define TK_STR_SAMPLE_NAMES 7
#define TK_STR_INSTRUMENT_NAMES 8
#define TK_STR_SUBSONG_NAMES 9
#define TK_STR_EXTENSIONS 10
#define TK_STR_WARNINGS 11
#define TK_STR_MISSING_FILES 12

#define TK_CTL_LOOP 1
#define TK_CTL_AMIGA_FILTER 2
#define TK_CTL_STEREO_SEPARATION 3
#define TK_CTL_MAX_SECONDS 4
#define TK_CTL_GAIN_MB 5
#define TK_CTL_INVALID (-2147483647 - 1)

#define TK_EXPORT __attribute__((visibility("default")))

typedef struct tk_engine tk_engine;

/* common: every engine */
int32_t tk_abi_version(void);
int32_t tk_engine_id(void);
void *tk_alloc(int32_t size);
void tk_free(void *p);
uint8_t *tk_io_ptr(void);
tk_engine *tk_create(int32_t rate);
void tk_destroy(tk_engine *h);
int32_t tk_load(tk_engine *h, const uint8_t *data, int32_t len, int32_t flags);
int32_t tk_render(tk_engine *h, int32_t frames);
float *tk_out_ptr(tk_engine *h);
float *tk_vu_ptr(tk_engine *h);
int32_t tk_set_playing(tk_engine *h, int32_t playing);
int32_t tk_is_ended(tk_engine *h);
int32_t tk_get_order(tk_engine *h);
int32_t tk_get_row(tk_engine *h);
int32_t tk_get_pattern(tk_engine *h);
int32_t tk_get_speed(tk_engine *h);
double tk_get_tempo(tk_engine *h);
int32_t tk_get_num_channels(tk_engine *h);
double tk_get_position_seconds(tk_engine *h);
double tk_get_duration_seconds(tk_engine *h);
int32_t tk_get_num_subsongs(tk_engine *h);
int32_t tk_select_subsong(tk_engine *h, int32_t subsong);
int32_t tk_get_subsong(tk_engine *h);
int32_t tk_seek_seconds(tk_engine *h, double seconds);
int32_t tk_set_position(tk_engine *h, int32_t order, int32_t row);
int32_t tk_get_string(tk_engine *h, int32_t key);
int32_t tk_set_ctl(tk_engine *h, int32_t ctl, int32_t value);
int32_t tk_get_ctl(tk_engine *h, int32_t ctl);
int32_t tk_set_channel_mute(tk_engine *h, int32_t channel, int32_t mute);

/* openmpt only */
int32_t tk_probe(const uint8_t *data, int32_t len);
int32_t tk_get_num_orders(tk_engine *h);
int32_t tk_get_order_pattern(tk_engine *h, int32_t order);
int32_t tk_get_num_patterns(tk_engine *h);
int32_t tk_get_pattern_rows(tk_engine *h, int32_t pattern);
int32_t tk_format_pattern(tk_engine *h, int32_t pattern);
int32_t tk_mod_set_cell(tk_engine *h, int32_t pattern, int32_t row, int32_t channel, uint32_t word);
int32_t tk_mod_set_orders(tk_engine *h, const uint8_t *table, int32_t length, int32_t restart);
int32_t tk_mod_set_sample(tk_engine *h, int32_t slot, const int8_t *pcm, int32_t len, int32_t loop_start, int32_t loop_length, int32_t volume, int32_t finetune, const uint8_t *name, int32_t name_len);
int32_t tk_mod_set_sample_props(tk_engine *h, int32_t slot, int32_t loop_start, int32_t loop_length, int32_t volume, int32_t finetune);
int32_t tk_mod_set_initial_tempo(tk_engine *h, int32_t speed, int32_t bpm);
int32_t tk_mod_play_pattern(tk_engine *h, int32_t pattern, int32_t row);
int32_t tk_mod_play_note(tk_engine *h, int32_t sample, int32_t note, float volume);
int32_t tk_mod_stop_note(tk_engine *h, int32_t voice);

/* uade only (plan 5) */
int32_t tk_set_filename(tk_engine *h, const uint8_t *name, int32_t len);
int32_t tk_add_file(tk_engine *h, const uint8_t *name, int32_t name_len, const uint8_t *data, int32_t len);
int32_t tk_clear_files(tk_engine *h);

#ifdef __cplusplus
}
#endif

#endif /* AURAGO_TK_ABI_H */
