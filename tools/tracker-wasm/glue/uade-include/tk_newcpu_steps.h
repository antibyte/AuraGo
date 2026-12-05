/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: step-wise replacement for the m68k_go() loop. Included by the patched
 newcpu.c after do_specialties() and m68k_run_1(), so it sees their static helpers. */
#ifndef AURAGO_TK_NEWCPU_STEPS_H
#define AURAGO_TK_NEWCPU_STEPS_H

void tk_m68k_begin (void)
{
  reset_frame_rate_hack ();
  update_68k_cycles ();
}

void tk_m68k_reset_song (void)
{
  uadecore_reset ();
  if (tk_uade_core_cant_play)
	return;
  m68k_reset ();
  customreset ();
}

/* Runs at most `budget` instructions; stops early on reboot or when the core yielded after
 sending a full sound buffer. Returns uadecore_reboot. */
int tk_m68k_run (int budget)
{
  while (budget-- > 0 && uadecore_reboot == 0 && quit_program == 0 && tk_uade_core_yielded == 0) {
	uae_u32 opcode;
	int cycles;
	if (regs.spcflags & SPCFLAG_STOP) {
	    do_specialties ();
	    continue;
	}
	opcode = GET_OPCODE;
	cycles = (*cpufunctbl[opcode])(opcode);
	if (uadecore_time_critical)
	    cycles = 1;
	cycles &= cycles_mask;
	cycles |= cycles_val;
	do_cycles (cycles);
	if (regs.spcflags)
	    do_specialties ();
  }
  return uadecore_reboot;
}

#endif
