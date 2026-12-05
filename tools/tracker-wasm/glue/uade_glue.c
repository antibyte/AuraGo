/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: the tk_* C ABI for UADE 3.05 (plan 0 contract a, engine id 3).
 One wasm instance holds one libuade state and one uadecore, so one song plays at a time;
 a load on another handle stops the first. libuade delivers 16-bit stereo, mixed here to
 float with the stereo width and gain the other engines use. */
#include <ctype.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/types.h>
#include <uade/uade.h>
#include <uade/uadestate.h>
#include "tk_abi.h"
#include "uade_tk.h"
#include "uade_extensions.h"

#define TK_UADE_NAME_MAX 256
#define TK_UADE_MAX_RESTARTS 2
#define TK_UADE_LOAD_SECONDS 20

struct tk_engine {
  int32_t rate;
  int32_t loop;
  int32_t filter;
  int32_t separation;
  int32_t max_seconds;
  int32_t gain_mb;
  int loaded;
  int playing;
  int ended;
  unsigned int mute_mask;
  uint64_t frames_played;
  char name[TK_UADE_NAME_MAX];
  uint8_t *data;
  size_t size;
  int sub_min;
  int sub_max;
  int sub_cur;
  char title[TK_UADE_NAME_MAX];
  char type[32];
  char type_long[TK_UADE_NAME_MAX];
  char tracker[TK_UADE_NAME_MAX];
  int16_t pcm[TK_MAX_FRAMES * 2];
  float out[TK_MAX_FRAMES * 2];
  float vu[TK_MAX_VU_CHANNELS * 2];
};

static uint8_t g_io[TK_IO_BYTES];
static struct uade_state *g_state;
static tk_engine *g_owner;

#define TK_NEED_SONG(h) do { if (!(h)) return TK_E_ARG; if (!(h)->loaded) return TK_E_STATE; } while (0)

static int32_t put_bytes(const char *s, size_t n) {
  if (n > TK_IO_BYTES) n = TK_IO_BYTES;
  memcpy(g_io, s, n);
  return (int32_t)n;
}

static int32_t put_str(const char *s) { return put_bytes(s, strlen(s)); }

/* Amiga strings are Latin-1; the ABI speaks UTF-8. */
static int32_t put_latin1(const char *s) {
  size_t o = 0;
  for (const unsigned char *p = (const unsigned char *)s; *p && o + 2 <= TK_IO_BYTES; ++p) {
      if (*p < 0x80) {
          g_io[o++] = *p;
      } else {
          g_io[o++] = (uint8_t)(0xC0 | (*p >> 6));
          g_io[o++] = (uint8_t)(0x80 | (*p & 0x3F));
      }
  }
  return (int32_t)o;
}

static const char *filter_name(int32_t filter) {
  if (filter == 0 || filter == 4) return "none";
  return filter == 3 ? "a1200" : "a500";
}

static int ensure_state(void) {
  if (g_state) return 0;
  struct uade_config *uc = uade_new_config();
  if (!uc) return -1;
  uade_config_set_option(uc, UC_BASE_DIR, TK_UADE_BASE);
  uade_config_set_option(uc, UC_NO_CONTENT_DB, NULL);
  uade_config_set_option(uc, UC_ONE_SUBSONG, NULL);
  uade_config_set_option(uc, UC_DISABLE_TIMEOUTS, NULL);
  g_state = uade_new_state(uc);
  free(uc);
  return g_state ? 0 : -1;
}

static void drop_state(void) {
  if (!g_state) return;
  g_state->song.state = UADE_STATE_INVALID;
  uade_cleanup_state(g_state);
  g_state = NULL;
}

static void stop_owner(void) {
  if (g_owner && g_state && uade_stop(g_state) < 0) drop_state();
  if (g_owner) g_owner->loaded = 0;
  g_owner = NULL;
}

static void reset_play(tk_engine *h) {
  h->playing = 0;
  h->ended = 0;
  h->frames_played = 0;
}

static void read_info(tk_engine *h) {
  const struct uade_song_info *info = uade_get_song_info(g_state);
  h->sub_min = info->subsongs.min;
  h->sub_max = info->subsongs.max < info->subsongs.min ? info->subsongs.min : info->subsongs.max;
  h->sub_cur = info->subsongs.cur;
  if (h->sub_cur < h->sub_min || h->sub_cur > h->sub_max) h->sub_cur = h->sub_min;
  snprintf(h->title, sizeof h->title, "%s", info->modulename);
  snprintf(h->type_long, sizeof h->type_long, "%s", info->formatname[0] ? info->formatname : info->playername);
  snprintf(h->tracker, sizeof h->tracker, "%s", info->playername);
  size_t n = 0;
  for (const char *p = info->detectioninfo.ext; *p && n + 1 < sizeof h->type; ++p) h->type[n++] = (char)tolower((unsigned char)*p);
  h->type[n] = 0;
  if (!n) snprintf(h->type, sizeof h->type, "uade");
}

/* subsong -1 plays UADE's default subsong. A load that yields 20 s of audio before the player
 reports its subsongs is treated as unplayable. */
static int32_t play_song(tk_engine *h, int subsong) {
  char freq[16];
  if (ensure_state()) return TK_E_INTERNAL;
  snprintf(freq, sizeof freq, "%d", (int)h->rate);
  uade_config_set_option(&g_state->extraconfig, UC_FREQUENCY, freq);
  uade_config_set_option(&g_state->extraconfig, UC_FILTER_TYPE, filter_name(h->filter));
  tk_vfs_begin_load(h->name, h->data, h->size);
  tk_uade_core_song_defaults();
  tk_uade_mute_mask = h->mute_mask;
  tk_uade_core_set_output_limit(tk_pipe_written(TK_FD_TO_FRONT) + (uint64_t)TK_UADE_LOAD_SECONDS * (uint64_t)h->rate * 4u);
  const int r = uade_play_from_buffer(h->name, h->data, h->size, subsong, g_state);
  tk_uade_core_set_output_limit(0);
  if (r == 1) {
      read_info(h);
      h->loaded = 1;
      g_owner = h;
      return TK_OK;
  }
  if (r < 0) drop_state();
  h->loaded = 0;
  return TK_E_FORMAT;
}

static int restart_song(tk_engine *h) {
  stop_owner();
  h->frames_played = 0;
  return play_song(h, h->sub_cur) == TK_OK;
}

static void mix(tk_engine *h, int32_t n) {
  const float gain = (float)(pow(10.0, h->gain_mb / 2000.0) / 32768.0);
  const float width = (float)h->separation / 100.0f;
  for (int32_t i = 0; i < n; ++i) {
      const float l = (float)h->pcm[i * 2] * gain;
      const float r = (float)h->pcm[i * 2 + 1] * gain;
      const float m = (l + r) * 0.5f;
      const float s = (l - r) * 0.5f * width;
      h->out[i * 2] = m + s;
      h->out[i * 2 + 1] = m - s;
  }
}

/* Paula pans hard: channels 0 and 3 left, 1 and 2 right; the width spreads them like mix(). */
static void fill_vu(tk_engine *h) {
  if (!h->playing || h->ended) return;
  const float width = (float)h->separation / 100.0f;
  const float own = (1.0f + width) * 0.5f;
  const float other = fabsf(1.0f - width) * 0.5f;
  for (int c = 0; c < 4; ++c) {
      const float level = (h->mute_mask & (1u << c)) ? 0.0f : tk_uade_channel_level(c);
      const int left = (c == 0 || c == 3);
      h->vu[c * 2] = level * (left ? own : other);
      h->vu[c * 2 + 1] = level * (left ? other : own);
  }
}

TK_EXPORT int32_t tk_abi_version(void) { return TK_ABI_VERSION; }
TK_EXPORT int32_t tk_engine_id(void) { return TK_ENGINE_UADE; }
TK_EXPORT void *tk_alloc(int32_t size) { return malloc(size > 0 ? (size_t)size : 1u); }
TK_EXPORT void tk_free(void *p) { free(p); }
TK_EXPORT uint8_t *tk_io_ptr(void) { return g_io; }

TK_EXPORT tk_engine *tk_create(int32_t rate) {
  if (rate < TK_MIN_RATE || rate > TK_MAX_RATE) return NULL;
  tk_engine *h = (tk_engine *)calloc(1, sizeof(tk_engine));
  if (!h) return NULL;
  h->rate = rate;
  h->loop = 1;
  h->filter = 1;
  h->separation = 100;
  h->max_seconds = 900;
  snprintf(h->name, sizeof h->name, "module");
  return h;
}

TK_EXPORT void tk_destroy(tk_engine *h) {
  if (!h) return;
  if (g_owner == h) stop_owner();
  free(h->data);
  free(h);
}

TK_EXPORT int32_t tk_load(tk_engine *h, const uint8_t *data, int32_t len, int32_t flags) {
  if (!h || !data || len <= 0) return TK_E_ARG;
  if (flags & TK_LOAD_EDITOR) return TK_E_NOT_EDITABLE;
  if (flags) return TK_E_ARG;
  if (!tk_vfs_has_bundle()) return TK_E_STATE;
  stop_owner();
  free(h->data);
  h->data = (uint8_t *)malloc((size_t)len);
  h->size = h->data ? (size_t)len : 0;
  h->loaded = 0;
  if (!h->data) return TK_E_NOMEM;
  memcpy(h->data, data, (size_t)len);
  reset_play(h);
  return play_song(h, -1);
}

TK_EXPORT int32_t tk_render(tk_engine *h, int32_t frames) {
  if (!h || frames < 0 || frames > TK_MAX_FRAMES) return TK_E_ARG;
  memset(h->out, 0, sizeof(float) * 2 * (size_t)frames);
  memset(h->vu, 0, sizeof h->vu);
  if (!h->loaded || g_owner != h || !h->playing || h->ended) return 0;
  const uint64_t cap = (uint64_t)h->max_seconds * (uint64_t)h->rate;
  int32_t produced = 0;
  int restarts = 0;
  while (produced < frames) {
      int32_t want = frames - produced;
      if (!h->loop) {
          if (h->frames_played >= cap) { h->ended = 1; break; }
          if (h->frames_played + (uint64_t)want > cap) want = (int32_t)(cap - h->frames_played);
      }
      const ssize_t got = uade_read(h->pcm + (size_t)produced * 2, (size_t)want * 4u, g_state);
      const int32_t n = got > 0 ? (int32_t)(got / 4) : 0;
      produced += n;
      h->frames_played += (uint64_t)n;
      if (n > 0) restarts = 0;
      if (got == (ssize_t)want * 4) continue;
      /* fewer bytes: UADE reported the song end (or failed) */
      if (got >= 0 && h->loop && restarts < TK_UADE_MAX_RESTARTS) {
          ++restarts;
          if (restart_song(h)) continue;
      }
      h->ended = 1;
      break;
  }
  mix(h, produced);
  fill_vu(h);
  if (h->ended) h->playing = 0;
  return produced;
}

TK_EXPORT float *tk_out_ptr(tk_engine *h) { return h ? h->out : NULL; }
TK_EXPORT float *tk_vu_ptr(tk_engine *h) { return h ? h->vu : NULL; }

TK_EXPORT int32_t tk_set_playing(tk_engine *h, int32_t playing) {
  TK_NEED_SONG(h);
  if (playing && h->ended) return TK_E_STATE;
  h->playing = playing != 0;
  return TK_OK;
}

TK_EXPORT int32_t tk_is_ended(tk_engine *h) { TK_NEED_SONG(h); return h->ended ? 1 : 0; }
TK_EXPORT int32_t tk_get_order(tk_engine *h) { TK_NEED_SONG(h); return 0; }
TK_EXPORT int32_t tk_get_row(tk_engine *h) { TK_NEED_SONG(h); return 0; }
TK_EXPORT int32_t tk_get_pattern(tk_engine *h) { TK_NEED_SONG(h); return -1; }
TK_EXPORT int32_t tk_get_speed(tk_engine *h) { TK_NEED_SONG(h); return 0; }

TK_EXPORT double tk_get_tempo(tk_engine *h) {
  if (!h) return TK_E_ARG;
  if (!h->loaded) return TK_E_STATE;
  return 0.0;
}

TK_EXPORT int32_t tk_get_num_channels(tk_engine *h) { TK_NEED_SONG(h); return 4; }

TK_EXPORT double tk_get_position_seconds(tk_engine *h) {
  if (!h) return TK_E_ARG;
  if (!h->loaded) return TK_E_STATE;
  return (double)h->frames_played / (double)h->rate;
}

TK_EXPORT double tk_get_duration_seconds(tk_engine *h) {
  if (!h) return TK_E_ARG;
  if (!h->loaded) return TK_E_STATE;
  return -1.0;
}

TK_EXPORT int32_t tk_get_num_subsongs(tk_engine *h) { TK_NEED_SONG(h); return h->sub_max - h->sub_min + 1; }

TK_EXPORT int32_t tk_select_subsong(tk_engine *h, int32_t subsong) {
  TK_NEED_SONG(h);
  if (subsong < 0 || subsong > h->sub_max - h->sub_min) return TK_E_RANGE;
  const int playing = h->playing;
  stop_owner();
  reset_play(h);
  const int32_t r = play_song(h, h->sub_min + subsong);
  if (r == TK_OK) h->playing = playing;
  return r;
}

TK_EXPORT int32_t tk_get_subsong(tk_engine *h) { TK_NEED_SONG(h); return h->sub_cur - h->sub_min; }
TK_EXPORT int32_t tk_seek_seconds(tk_engine *h, double seconds) { (void)seconds; TK_NEED_SONG(h); return TK_E_UNSUPPORTED; }
TK_EXPORT int32_t tk_set_position(tk_engine *h, int32_t order, int32_t row) { (void)order; (void)row; TK_NEED_SONG(h); return TK_E_UNSUPPORTED; }

TK_EXPORT int32_t tk_get_string(tk_engine *h, int32_t key) {
  if (key == TK_STR_EXTENSIONS) return put_str(TK_UADE_EXTENSIONS);
  if (!h) return TK_E_ARG;
  if (key == TK_STR_MISSING_FILES) {
      size_t n = 0;
      const char *s = tk_vfs_missing(&n);
      return put_bytes(s, n);
  }
  if (!h->loaded) return TK_E_STATE;
  switch (key) {
  case TK_STR_TITLE: return h->title[0] ? put_latin1(h->title) : put_str(h->name);
  case TK_STR_TYPE: return put_str(h->type);
  case TK_STR_TYPE_LONG: return put_latin1(h->type_long);
  case TK_STR_TRACKER: return put_latin1(h->tracker);
  case TK_STR_ARTIST:
  case TK_STR_MESSAGE:
  case TK_STR_SAMPLE_NAMES:
  case TK_STR_INSTRUMENT_NAMES:
  case TK_STR_SUBSONG_NAMES:
  case TK_STR_WARNINGS:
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
      if (value < 0 || value > 4) return TK_E_RANGE;
      h->filter = value;
      if (h->loaded && g_owner == h && g_state) {
          uade_config_set_option(&g_state->extraconfig, UC_FILTER_TYPE, filter_name(value));
          uade_config_set_option(&g_state->config, UC_FILTER_TYPE, filter_name(value));
          uade_set_filter_state(g_state, g_state->config.led_state);
      }
      return TK_OK;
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
  case TK_CTL_AMIGA_FILTER: return h->filter;
  case TK_CTL_STEREO_SEPARATION: return h->separation;
  case TK_CTL_MAX_SECONDS: return h->max_seconds;
  case TK_CTL_GAIN_MB: return h->gain_mb;
  default: return TK_CTL_INVALID;
  }
}

TK_EXPORT int32_t tk_set_channel_mute(tk_engine *h, int32_t channel, int32_t mute) {
  if (!h) return TK_E_ARG;
  if (channel < 0 || channel > 3) return TK_E_RANGE;
  if (mute) h->mute_mask |= 1u << channel;
  else h->mute_mask &= ~(1u << channel);
  if (g_owner == h) tk_uade_mute_mask = h->mute_mask;
  return TK_OK;
}

static int copy_name(char *dst, const uint8_t *name, int32_t len) {
  if (!name || len <= 0 || len >= TK_UADE_NAME_MAX - 1) return -1;
  memcpy(dst, name, (size_t)len);
  dst[len] = 0;
  return memchr(dst, 0, (size_t)len) ? -1 : 0;
}

TK_EXPORT int32_t tk_set_filename(tk_engine *h, const uint8_t *name, int32_t len) {
  char tmp[TK_UADE_NAME_MAX];
  if (!h || copy_name(tmp, name, len)) return TK_E_ARG;
  const char *b = tmp;
  for (const char *p = tmp; *p; ++p) {
      if (*p == '/' || *p == '\\' || *p == ':') b = p + 1;
  }
  if (!*b) return TK_E_ARG;
  snprintf(h->name, sizeof h->name, "%s", b);
  return TK_OK;
}

TK_EXPORT int32_t tk_add_file(tk_engine *h, const uint8_t *name, int32_t name_len, const uint8_t *data, int32_t len) {
  char tmp[TK_UADE_NAME_MAX];
  if (!h || !data || len < 0 || copy_name(tmp, name, name_len)) return TK_E_ARG;
  if (strcmp(tmp, TK_UADE_BUNDLE_NAME) == 0) return tk_vfs_load_bundle(data, (size_t)len) ? TK_E_FORMAT : TK_OK;
  return tk_vfs_put_companion(tmp, data, (size_t)len) ? TK_E_NOMEM : TK_OK;
}

TK_EXPORT int32_t tk_clear_files(tk_engine *h) {
  if (!h) return TK_E_ARG;
  tk_vfs_clear_companions();
  return TK_OK;
}
