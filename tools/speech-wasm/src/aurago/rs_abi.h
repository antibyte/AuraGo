// SPDX-License-Identifier: MIT
// rs_abi.h - the raw C ABI of speech.wasm (AuraGo Synth Studio Retro Speech, plan 0 contract 4a).
#ifndef AURAGO_RS_ABI_H
#define AURAGO_RS_ABI_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define RS_ABI_VERSION     1
#define RS_ENGINE_VERSION  1        /* rs_version(): bump when a core, the host logic or the resampler changes output */
#define RS_OUT_RATE        44100
#define RS_MAX_HANDLES     64
#define RS_MAX_EVENT_TIME  8820000u /* 200 s * 44100 (amended 2026-12-15): the longest event time; the Worker renders at most 180 s */

/* chip ids for rs_create */
#define RS_CHIP_TI99  1             /* CD2501E (TMS5200 tables), 640 kHz, 8 kHz native */
#define RS_CHIP_SC01  2             /* Votrax SC-01A, 720 kHz, 40 kHz native stream, 20 kHz chip clock */
#define RS_CHIP_AL2   3             /* GI SPO256-AL2, 3.12 MHz, 10 kHz native */

/* error codes (negative; the names follow the SID sd_* ABI) */
#define RS_OK         0
#define RS_E_ARG     -1
#define RS_E_STATE   -2
#define RS_E_RANGE   -3
#define RS_E_NOMEM   -4              /* handle, core and ROM allocation (rs_create, rs_load_rom, rs_set_clock). Running out of memory in
                                 the event queues aborts the module instead (a trap); the Worker reports that as code 21. (amended 2026-12-15) */

/* event kinds */
#define RS_EV_PHONE       1   /* code = phone 0..63.
                                 sc01: written at time; a write during a phone cuts it (as on the chip). It also drops every phone still
                                       waiting, a waiting STOP included (amended 2026-12-15, see RS_EV_STOP).
                                 al2 : without RS_PHONE_CUT in p[0]: queued, latched as soon as LRQ is high at or after time;
                                       with RS_PHONE_CUT: at time the sequencer is reset and code is latched at once. */
#define RS_EV_PHONE_WAIT  2   /* code = phone. sc01: written at or after time once A/R is high. al2: as RS_EV_PHONE without cut */
#define RS_EV_FRAME       3   /* ti99: p[0] energy idx 0..15, p[1] repeat 0/1, p[2] pitch idx 0..63, p[3..12] k1..k10 idx, p[13] 0 */
#define RS_EV_F0          4   /* value = target f0 in Hz; 0 = native pitch (MAME behaviour) */
#define RS_EV_GAIN        5   /* value = linear output gain from this output sample on */
#define RS_EV_STOP        6   /* ti99: stop frame (energy 15) ends the utterance; sc01: STOP phone 0x3F once A/R is high; al2: no-op.
                                 sc01 (amended 2026-12-15): a later RS_EV_PHONE at its time drops every phone still waiting, a waiting
                                 STOP included, so the utterance then goes on without the P5 reset. A caller that wants a new
                                 utterance must leave time for the STOP to play before the next RS_EV_PHONE. */
#define RS_EV_INFLECTION  7   /* sc01: code = 2-bit inflection. Used only while f0 is native: the chip pins stay at 0 while an f0 override
                                 is set, and the requested value is applied again when f0 returns to 0 (amended 2026-12-15) */

#define RS_PHONE_CUT      1   /* p[0] flag of RS_EV_PHONE on al2 */

typedef struct rs_event {
	uint32_t time;      /* output sample index at 44.1 kHz, counted from the handle's first sample */
	uint16_t kind;
	uint16_t code;
	float    value;
	int16_t  p[14];
} rs_event;             /* 40 bytes, little-endian, 4-byte aligned: time@0 kind@4 code@6 value@8 p[k]@12+2k */

/* rs_get keys (tests) */
#define RS_GET_NATIVE_SAMPLES   1   /* native samples rendered so far */
#define RS_GET_BUSY             2   /* 1 while the chip is speaking (al2: !halted, sc01: !A/R, ti99: talk status) */
#define RS_GET_RATE_MILLIHZ     3   /* native rate in mHz */
#define RS_GET_BUSY_SAMPLES     4   /* native samples rendered while busy */
#define RS_GET_PENDING          5   /* queued events + pending phones/utterances */
#define RS_GET_OUT_SAMPLES      6   /* 44.1 kHz samples rendered so far */
#define RS_GET_NATIVE_PERIOD    7   /* current native pitch period (al2/ti99: native samples, sc01: chip ticks), 0 = unvoiced */

int32_t  rs_abi_version(void);
int32_t  rs_version(void);
void    *rs_alloc(int32_t bytes);
void     rs_free(void *p);
int32_t  rs_create(int32_t chip);                                   /* handle 1..64; ARG bad chip; STATE no free slot; NOMEM */
int32_t  rs_destroy(int32_t h);                                     /* OK; ARG unknown handle */
int32_t  rs_load_rom(int32_t h, const uint8_t *ptr, int32_t len);   /* sc01 512, al2 2048 (else ARG); ti99 STATE; after start STATE */
int32_t  rs_set_clock(int32_t h, int32_t steps);                    /* -12..12 else RANGE; after any event or render STATE */
int32_t  rs_play(int32_t h, const rs_event *events, int32_t count); /* returns count; RANGE if times decrease or exceed RS_MAX_EVENT_TIME (nothing queued) */
int32_t  rs_render(int32_t h, float *out, int32_t frames);          /* returns frames; STATE if the chip is not started */
int32_t  rs_ti99_tables(int32_t *out);                              /* 410 int32: energy[16] pitch[64] kbits[10] k[10][32]; NULL -> 410 */
int32_t  rs_get(int32_t h, int32_t key);                            /* ARG for an unknown handle or key */

#ifdef __cplusplus
}
#endif
#endif
