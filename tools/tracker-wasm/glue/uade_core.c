/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: runs uadecore in-process and step-wise. libuade calls
 tk_uade_core_pump() when it waits for core output. Every step either consumes one complete
 batch of frontend messages (gated, so the core never blocks on input) or runs a bounded
 number of 68k instructions. This replaces the uadecore process and its m68k_go() loop. */
#include "sysconfig.h"
#include "sysdeps.h"
#include "options.h"
#include "memory.h"
#include "custom.h"
#include "gensound.h"
#include "sd-sound.h"
#include "audio.h"
#include "uadectl.h"
#include <uade/uadeipc.h>
#include "uade_tk.h"

#define TK_STR2(x) #x
#define TK_STR(x) TK_STR2(x)
#define TK_UADE_RUN_BUDGET 20000  /* 68k instructions per step */
#define TK_UADE_STALL_STEPS 25000 /* steps without new output before the pump gives up */

extern struct audio_channel_data audio_channel[4];
extern unsigned int gui_ledstate;
extern struct uade_ipc uadecore_ipc;
extern int uadecore_read_size;
extern int uadecore_reboot;
extern int tk_uade_core_yielded;
extern int tk_uade_core_cant_play;
int uadecore_main(int argc, char **argv);
void uadecore_logging_flush(void);
void tk_m68k_begin(void);
void tk_m68k_reset_song(void);
int tk_m68k_run(int budget);

unsigned int tk_uade_mute_mask;

enum tk_core_phase { TK_CORE_INIT, TK_CORE_RESPAWN, TK_CORE_RESET, TK_CORE_RSTATE, TK_CORE_RUN, TK_CORE_DEAD };

static enum tk_core_phase g_phase = TK_CORE_INIT;
static int g_booted;
static uint64_t g_output_limit;

void tk_uade_core_yield(void) { tk_uade_core_yielded = 1; }

void tk_uade_core_spawned(void) {
  g_phase = g_booted ? TK_CORE_RESPAWN : TK_CORE_INIT;
  tk_uade_core_yielded = 0;
  tk_uade_core_cant_play = 0;
}

void tk_uade_core_song_defaults(void) { gui_ledstate = 0; }

void tk_uade_core_set_output_limit(uint64_t total_bytes) { g_output_limit = total_bytes; }

/* 1: progress; 0: waiting for frontend input; -1: the core is gone. */
static int core_step(void) {
  switch (g_phase) {
  case TK_CORE_INIT: {
      static char a0[] = "uadecore", a1[] = "-i", a2[] = TK_STR(TK_FD_TO_CORE), a3[] = "-o", a4[] = TK_STR(TK_FD_TO_FRONT);
      char *argv[] = { a0, a1, a2, a3, a4, NULL };
      if (!tk_pipe_has_message(TK_FD_TO_CORE, UADE_COMMAND_CONFIG)) return 0;
      uadecore_main(5, argv);
      tk_m68k_begin();
      g_booted = 1;
      g_phase = TK_CORE_RESET;
      return 1;
  }
  case TK_CORE_RESPAWN: {
      char name[256];
      if (!tk_pipe_has_message(TK_FD_TO_CORE, UADE_COMMAND_CONFIG)) return 0;
      uade_set_peer(&uadecore_ipc, 0, TK_FD_TO_CORE, TK_FD_TO_FRONT);
      if (uade_receive_string(name, UADE_COMMAND_CONFIG, sizeof name, &uadecore_ipc) <= 0) {
          g_phase = TK_CORE_DEAD;
          return -1;
      }
      uadecore_read_size = 0;
      uadecore_reboot = 1;
      g_phase = TK_CORE_RESET;
      return 1;
  }
  case TK_CORE_RESET:
      if (!tk_pipe_has_token(TK_FD_TO_CORE)) return 0;
      tk_uade_core_cant_play = 0;
      tk_m68k_reset_song();
      if (!tk_uade_core_cant_play) g_phase = TK_CORE_RSTATE;
      return 1;
  case TK_CORE_RSTATE:
      if (!tk_pipe_has_token(TK_FD_TO_CORE)) return 0;
      tk_uade_core_yielded = 0;
      uadecore_handle_r_state();
      g_phase = TK_CORE_RUN;
      return 1;
  case TK_CORE_RUN:
      if (tk_m68k_run(TK_UADE_RUN_BUDGET)) {
          uadecore_logging_flush();
          if (uade_send_short_message(UADE_COMMAND_TOKEN, &uadecore_ipc) < 0) {
              g_phase = TK_CORE_DEAD;
              return -1;
          }
          g_phase = TK_CORE_RESET;
      } else if (tk_uade_core_yielded) {
          g_phase = TK_CORE_RSTATE;
      }
      return 1;
  default:
      return -1;
  }
}

int tk_uade_core_pump(size_t need) {
  size_t last = tk_pipe_available(TK_FD_TO_FRONT);
  int idle = 0;
  while (tk_pipe_available(TK_FD_TO_FRONT) < need) {
      if (g_output_limit && tk_pipe_written(TK_FD_TO_FRONT) > g_output_limit) return -1;
      if (core_step() <= 0) return -1;
      const size_t now = tk_pipe_available(TK_FD_TO_FRONT);
      if (now != last) {
          last = now;
          idle = 0;
      } else if (++idle >= TK_UADE_STALL_STEPS) {
          return -1;
      }
  }
  return 0;
}

float tk_uade_channel_level(int channel) {
  if (channel < 0 || channel > 3) return 0.0f;
  const struct audio_channel_data *c = &audio_channel[channel];
  const int s = c->current_sample < 0 ? -c->current_sample : c->current_sample;
  return ((float)s / 128.0f) * ((float)c->vol / 64.0f);
}
