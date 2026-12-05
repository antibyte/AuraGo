/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: in-process hooks used by the patched uade.c. */
#ifndef AURAGO_TK_UADE_HOOKS_H
#define AURAGO_TK_UADE_HOOKS_H
struct uade_file;
struct uade_file *tk_uade_request_file(const char *name);
void tk_uade_core_yield(void);
extern int tk_uade_core_cant_play;
#endif
