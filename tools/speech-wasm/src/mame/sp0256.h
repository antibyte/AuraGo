// license:BSD-3-Clause
// copyright-holders:Joseph Zbiciak,Tim Lindner
// Adapted for AuraGo from MAME ff00703ad, src/devices/sound/sp0256.h
/**********************************************************************

    SP0256 Narrator Speech Processor emulation

**********************************************************************
                            _____   _____
                   Vss   1 |*    \_/     | 28  OSC 2
                _RESET   2 |             | 27  OSC 1
           ROM DISABLE   3 |             | 26  ROM CLOCK
                    C1   4 |             | 25  _SBY RESET
                    C2   5 |             | 24  DIGITAL OUT
                    C3   6 |             | 23  Vdi
                   Vdd   7 |    SP0256   | 22  TEST
                   SBY   8 |             | 21  SER IN
                  _LRQ   9 |             | 20  _ALD
                    A8  10 |             | 19  SE
                    A7  11 |             | 18  A1
               SER OUT  12 |             | 17  A2
                    A6  13 |             | 16  A3
                    A5  14 |_____________| 15  A4

**********************************************************************/

/*
   GI SP0256 Narrator Speech Processor

   By Joe Zbiciak. Ported to MAME by tim lindner.

*/

#ifndef MAME_SOUND_SP0256_H
#define MAME_SOUND_SP0256_H

#pragma once

#include "mame_shim.h"

// AuraGo: no device_t / device_sound_interface base; the caller owns the 64 KiB ROM region.
class sp0256_device
{
public:
	explicit sp0256_device(uint32_t clock);

	void ald_w(uint8_t data);
	int lrq_r();
	int sby_r();

	void set_clock(int clock);
	void bitrevbuff(uint8_t *buffer, unsigned int start, unsigned int length);

	// AuraGo shim entry points (were protected device overrides / framework members)
	void set_rom(const uint8_t *rom) { m_rom = rom; }   // 64 KiB region, AL2 mask ROM at 0x1000
	uint32_t clock() const { return m_clock; }
	void device_start() ATTR_COLD;
	void device_reset() ATTR_COLD;
	void sound_stream_update(float *out, int samples); // was sound_stream_update(sound_stream &)

	// AuraGo pitch patch (D3): 0 = native; otherwise the phase increment per native sample (2^32 = one period)
	void set_pitch_override(uint32_t inc);
	int halted() const { return m_halted; }
	int debug_period() const;   // tests: native impulse period in samples (per + 1), 0 = unvoiced
	// AuraGo (P5, P6): restart the sequencer and the filter at an utterance start or a cut
	void utterance_reset();

private:
	struct lpc12_t
	{
		int update(int num_samp, int16_t *out, uint32_t *optr);
		void regdec();

		int       rpt, cnt;       // Repeat counter, Period down-counter.
		uint32_t  per, rng;       // Period, Amplitude, Random Number Generator
		int       amp;
		int16_t   f_coef[6];      // F0 through F5.
		int16_t   b_coef[6];      // B0 through B5.
		int16_t   z_data[6][2];   // Time-delay data for the filter stages.
		uint8_t   r[16];          // The encoded register set.
		int       interp;

		// AuraGo pitch patch: impulses come from this phase accumulator; cnt/per stay as the shadow
		// counter at the native period, which still drives rpt and the interpolation.
		uint32_t  ov_inc;         // 0 = native pitch
		uint32_t  ov_phase;
		// New coefficients from micro() wait for the next target impulse (natively regdec() forces
		// an impulse, so coefficients always start on a zeroed filter).
		int16_t   ov_f[6], ov_b[6];
		bool      ov_pend;
		int       ov_carry;       // D3: second part of a split impulse, injected on the next sample
		void ov_apply_pending()
		{
			if (!ov_pend) return;
			for (int j = 0; j < 6; j++) { f_coef[j] = ov_f[j]; b_coef[j] = ov_b[j]; }
			ov_pend = false;
		}

	private:
		static int16_t limit(int16_t s);
	};

	uint32_t getb(int len);
	void micro();

	void SET_SBY(int line_state)
	{
		if (m_sby_line != line_state)
		{
			m_sby_line = line_state;
		}
	}

	const uint8_t *m_rom;             // 64K ROM.
	uint32_t       m_clock;           // AuraGo: was device_t::clock()

	int            m_sby_line;        // Standby line state
	int            m_cur_len;         // Fullness of current sound buffer.

	int            m_silent;          // Flag: SP0256 is silent.

	std::unique_ptr<int16_t[]> m_scratch; // Scratch buffer for audio.
	uint32_t       m_sc_head;         // Head pointer into scratch circular buf
	uint32_t       m_sc_tail;         // Tail pointer into scratch circular buf

	lpc12_t        m_filt;            // 12-pole filter
	int            m_lrq;             // Load ReQuest.  == 0 if we can accept a load
	int            m_ald;             // Address LoaD.  < 0 if no command pending.
	int            m_pc;              // Microcontroller's PC value.
	int            m_stack;           // Microcontroller's PC stack.
	int            m_fifo_sel;        // True when executing from FIFO.
	int            m_halted;          // True when CPU is halted.
	uint32_t       m_mode;            // Mode register.
	uint32_t       m_page;            // Page set by SETPAGE

	uint32_t       m_fifo_head;       // FIFO head pointer (where new data goes).
	uint32_t       m_fifo_tail;       // FIFO tail pointer (where data comes from).
	uint32_t       m_fifo_bitp;       // FIFO bit-pointer (for partial decles).
	uint16_t       m_fifo[64];        // The 64-decle FIFO.
};


#endif // MAME_SOUND_SP0256_H
