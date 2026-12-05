/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: state detection and core logging need libzakalwe. The score has state
 detection off (amigasrc/score/config.i: UADE_STATE_DETECTION equ 0), so these are no-ops. */
#include "sysconfig.h"
#include "sysdeps.h"
#include "state_detection.h"
#include "uade_logging.h"

void uade_state_detection_init(const uae_u32 addr, const uae_u32 size) { (void)addr; (void)size; }
int uade_state_detection_step(void) { return 0; }
void uade_logging_flush(void) {}
void uade_logging_str(const char *s) { (void)s; }
