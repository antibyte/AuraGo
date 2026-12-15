// license:BSD-3-Clause
// copyright-holders:Olivier Galibert
// Adapted for AuraGo from MAME ff00703ad, src/devices/sound/votrax.h
/***************************************************************************

    votrax.h

    Votrax SC01A simulation

***************************************************************************/
#ifndef MAME_SOUND_VOTRAX_H
#define MAME_SOUND_VOTRAX_H

#pragma once

#include "mame_shim.h"

// AuraGo: no device_t / device_sound_interface base. The phone timer is counted in main-clock
// ticks (18 per stream sample) by the caller, see timer_due() / timer_fire().
class votrax_sc01_device
{
public:
	// construction/destruction
	explicit votrax_sc01_device(uint32_t clock);

	void write(uint8_t data);
	void inflection_w(uint8_t data);
	int request() { return m_ar_state; }

	// AuraGo shim entry points (were protected device overrides / framework members)
	void set_rom(const u8 *rom) { m_rom = rom; }        // the 512-byte internal ROM (sc01a.bin)
	void set_clock(u32 clock);                          // was device_clock_changed()
	u32 clock() const { return m_mainclock; }
	void device_start() ATTR_COLD;
	void device_reset() ATTR_COLD;
	void sound_stream_update(float *out, int samples);  // was sound_stream_update(sound_stream &)

	// AuraGo timer replacement: absolute main-clock tick of the pending phone_tick, or -1
	s64 timer_expire() const { return m_timer_expire; }
	void timer_fire();                                  // runs phone_tick(param) and clears the timer
	s64 now_ticks() const { return m_now_ticks; }       // main-clock ticks at the start of the next sample

	// AuraGo pitch patch (D2): 0 = native; otherwise the phase increment per 20 kHz (main/36)
	// tick, round(f0 / cclock * 2^32)
	void set_pitch_inc(u32 inc) { m_pitch_inc = inc; }
	// AuraGo (P5): restart the pitch accumulator, the pitch and shadow counters and the update
	// timing counters at an utterance start
	void utterance_reset();
	// tests: native pitch period in 20 kHz ticks (the 8-bit counter wraps at 256 when the compare is 256)
	int debug_period() const { int p = (0xe0 ^ (m_inflection << 5) ^ (m_filt_f1 << 1)) + 2; return p > 256 ? 256 : p; }

private:
	// Possible timer parameters
	enum {
		T_COMMIT_PHONE,
		T_END_OF_PHONE
	};

	static const char *const s_phone_table[64];
	static const double s_glottal_wave[9];

	void phone_tick(int param);                     // was TIMER_CALLBACK_MEMBER(phone_tick)
	void timer_adjust(u64 ticks, int param);        // was m_timer->adjust(attotime::from_ticks(ticks, m_mainclock), param)
	u64 rom_u64(int i) const;                       // was reinterpret_cast<const u64 *>(m_rom->base())[i]

	const u8 *m_rom;                                // Internal ROM
	u32 m_mainclock;                                // Current main clock
	double m_sclock;                                // Stream sample clock (40KHz, main/18)
	double m_cclock;                                // 20KHz capacitor switching clock (main/36)
	u32 m_sample_count;                             // Sample counter, to cadence chip updates

	// AuraGo timer replacement
	s64 m_now_ticks;                                // main-clock ticks elapsed (18 per stream sample)
	s64 m_timer_now = 0;                            // expiry tick of the timer callback being run
	bool m_in_timer = false;
	s64 m_timer_expire;                             // -1 = never
	int m_timer_param;

	// AuraGo pitch patch (D2)
	u32 m_pitch_inc = 0;                            // 0 = native pitch counter; else f0 / cclock * 2^32
	u32 m_pitch_phase = 0;                          // phase accumulator; a wrap restarts m_pitch
	int m_voice_pulses = 0;                         // glottal pulses since the voicing start
	bool m_voice_hold = false;                      // AuraGo voicing start (P5): the glottis is silent until the first voiced commit
	u8  m_pitch_shadow;                             // native 8-bit pitch counter for the commit and the noise gate

	// Inputs
	u8 m_inflection;                                // 2-bit inflection value
	u8 m_phone;                                     // 6-bit phone value

	// Outputs
	bool m_ar_state;                                // Current ar state

	// "Unpacked" current rom values
	u8 m_rom_duration;                              // Duration in 5KHz units (main/144) of one tick, 16 ticks per phone, 7 bits
	u8 m_rom_vd, m_rom_cld;                         // Duration in ticks of the "voice" and "closure" delays, 4 bits
	u8 m_rom_fa, m_rom_fc, m_rom_va;                // Analog parameters, noise volume, noise freq cutoff and voice volume, 4 bits each
	u8 m_rom_f1, m_rom_f2, m_rom_f2q, m_rom_f3;     // Analog parameters, formant frequencies and Q, 4 bits each
	bool m_rom_closure;                             // Closure bit, true = silence at cld
	bool m_rom_pause;                               // Pause bit

	// Current interpolated values (8 bits each)
	u8 m_cur_fa, m_cur_fc, m_cur_va;
	u8 m_cur_f1, m_cur_f2, m_cur_f2q, m_cur_f3;

	// Current committed values
	u8 m_filt_fa, m_filt_fc, m_filt_va;             // Analog parameters, noise volume, noise freq cutoff and voice volume, 4 bits each
	u8 m_filt_f1, m_filt_f2, m_filt_f2q, m_filt_f3; // Analog parameters, formant frequencies/Q on 4 bits except f2 on 5 bits

	// Internal counters
	u16 m_phonetick;                                // 9-bits phone tick duration counter
	u8  m_ticks;                                    // 5-bits tick counter
	u16 m_pitch;                                    // 7-bits pitch counter (AuraGo: widened to 16 bits for the pitch patch)
	u8  m_closure;                                  // 5-bits glottal closure counter
	u8  m_update_counter;                           // 6-bits counter for the 625Hz (main/1152) and 208Hz (main/3456) update timing generators

	// Internal state
	bool m_cur_closure;                             // Current internal closure state
	u16 m_noise;                                    // 15-bit noise shift register
	bool m_cur_noise;                               // Current noise output

	// Filter coefficients and level histories
	double m_voice_1[4];
	double m_voice_2[4];
	double m_voice_3[4];

	double m_noise_1[3];
	double m_noise_2[3];
	double m_noise_3[2];
	double m_noise_4[2];

	double m_vn_1[4];
	double m_vn_2[4];
	double m_vn_3[4];
	double m_vn_4[4];
	double m_vn_5[2];
	double m_vn_6[2];

	double m_f1_a[4],  m_f1_b[4];                   // F1 filtering
	double m_f2v_a[4], m_f2v_b[4];                  // F2 voice filtering
	double m_f2n_a[2], m_f2n_b[2];                  // F2 noise filtering
	double m_f3_a[4],  m_f3_b[4];                   // F3 filtering
	double m_f4_a[4],  m_f4_b[4];                   // F4 filtering
	double m_fx_a[1],  m_fx_b[2];                   // Final filtering
	double m_fn_a[3],  m_fn_b[3];                   // Noise shaping

	// Compute a total capacitor value based on which bits are currently active
	static double bits_to_caps(u32 value, std::initializer_list<double> caps_values) {
		double total = 0;
		for(double d : caps_values) {
			if(value & 1)
				total += d;
			value >>= 1;
		}
		return total;
	}

	// Shift a history of values by one and insert the new value at the front
	template<u32 N> static void shift_hist(double val, double (&hist_array)[N]) {
		for(u32 i=N-1; i>0; i--)
			hist_array[i] = hist_array[i-1];
		hist_array[0] = val;
	}

	// Apply a filter and compute the result. 'a' is applied to x (inputs) and 'b' to y (outputs)
	template<u32 Nx, u32 Ny, u32 Na, u32 Nb> static double apply_filter(const double (&x)[Nx], const double (&y)[Ny], const double (&a)[Na], const double (&b)[Nb]) {
		double total = 0;
		for(u32 i=0; i<Na; i++)
			total += x[i] * a[i];
		for(u32 i=1; i<Nb; i++)
			total -= y[i-1] * b[i];
		return total / b[0];
	}

	void build_standard_filter(double *a, double *b,
							   double c1t, // Unswitched cap, input, top
							   double c1b, // Switched cap, input, bottom
							   double c2t, // Unswitched cap, over first amp-op, top
							   double c2b, // Switched cap, over first amp-op, bottom
							   double c3,  // Cap between the two op-amps
							   double c4); // Cap over second op-amp

	void build_noise_shaper_filter(double *a, double *b,
								   double c1,  // Cap over first amp-op
								   double c2t, // Unswitched cap between amp-ops, input, top
								   double c2b, // Switched cap between amp-ops, input, bottom
								   double c3,  // Cap over second amp-op
								   double c4); // Switched cap after second amp-op

	void build_lowpass_filter(double *a, double *b,
							  double c1t,  // Unswitched cap, over amp-op, top
							  double c1b); // Switched cap, over amp-op, bottom

	void build_injection_filter(double *a, double *b,
								double c1b, // Switched cap, input, bottom
								double c2t, // Unswitched cap, over first amp-op, top
								double c2b, // Switched cap, over first amp-op, bottom
								double c3,  // Cap between the two op-amps
								double c4); // Cap over second op-amp


	static void interpolate(u8 &reg, u8 target);    // Do one interpolation step
	void chip_update();                             // Global update called at 20KHz (main/36)
	void filters_commit(bool force);                // Commit the currently computed interpolation values to the filters
	void phone_commit();                            // Commit the current phone id
	float analog_calc();                            // Compute one more sample (was sound_stream::sample_t, a float)
};

#endif // MAME_SOUND_VOTRAX_H
