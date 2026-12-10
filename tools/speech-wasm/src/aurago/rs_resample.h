// SPDX-License-Identifier: MIT
// rs_resample.h - native-rate to 44.1 kHz resampler for Retro Speech (AuraGo Synth Studio).
// Windowed sinc, 32 taps, Kaiser window (beta 6), 512 polyphase rows with linear interpolation
// between rows. Zero latency: output sample j is the band-limited value at native position
// j * rate_in / rate_out, so the core runs 16 native samples ahead of the output.
#ifndef AURAGO_RS_RESAMPLE_H
#define AURAGO_RS_RESAMPLE_H

#include <cstdint>

struct rs_resampler
{
	static const int TAPS = 32;
	static const int HALF = TAPS / 2;
	static const int PHASE_BITS = 9;
	static const int PHASES = 1 << PHASE_BITS;
	static const int RING = 64;                  // power of two, > TAPS + 2

	float table[(PHASES + 1) * TAPS];
	uint64_t step;                               // native samples per output sample, 32.32 fixed point
	double rate_in, rate_out;
	float ring[RING];
	uint64_t pushed;                             // native samples pushed so far
	uint64_t out_index;                          // output samples produced so far

	void init(double in_rate, double out_rate);
	// native samples that must have been pushed before next() may run
	uint64_t native_needed() const { return ((out_index * step) >> 32) + HALF + 1; }
	void push(float s) { ring[pushed & (RING - 1)] = s; pushed++; }
	float next();
	// first native sample index at or after output time t (ceil(t * step / 2^32))
	uint64_t native_index_for(uint64_t t) const { return (t * step + 0xFFFFFFFFull) >> 32; }
};

#endif
