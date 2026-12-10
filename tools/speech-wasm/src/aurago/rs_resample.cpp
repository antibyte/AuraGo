// SPDX-License-Identifier: MIT
// rs_resample.cpp - see rs_resample.h.
#include "rs_resample.h"
#include <cmath>
#include <cstring>

static double bessel_i0(double x)
{
	double sum = 1.0, term = 1.0, q = x * x / 4.0;
	for (int k = 1; k < 64; k++)
	{
		term *= q / (double(k) * double(k));
		sum += term;
		if (term < sum * 1e-17) break;
	}
	return sum;
}

void rs_resampler::init(double in_rate, double out_rate)
{
	const double PI = 3.14159265358979323846;
	const double BETA = 6.0;
	rate_in = in_rate;
	rate_out = out_rate;
	step = (uint64_t)llround(in_rate / out_rate * 4294967296.0);
	// cutoff relative to the native Nyquist: below the output Nyquist when downsampling, and a
	// little under 1 so the transition band of the short kernel sits mostly below Nyquist
	double c = (out_rate < in_rate ? out_rate / in_rate : 1.0) * 0.92;
	const double i0b = bessel_i0(BETA);
	for (int ph = 0; ph <= PHASES; ph++)
	{
		const double frac = double(ph) / PHASES;
		double row[TAPS], sum = 0;
		for (int k = 0; k < TAPS; k++)
		{
			// tap k sits at native index floor(p) - (HALF - 1) + k; its distance from p:
			const double d = frac + double(HALF - 1 - k);
			const double x = d / HALF;
			double w = 0;
			if (x > -1.0 && x < 1.0) w = bessel_i0(BETA * sqrt(1.0 - x * x)) / i0b;
			const double a = c * d;
			const double s = (a == 0) ? 1.0 : sin(PI * a) / (PI * a);
			row[k] = c * s * w;
			sum += row[k];
		}
		for (int k = 0; k < TAPS; k++)
			table[ph * TAPS + k] = float(row[k] / sum);   // unity DC gain on every row
	}
	memset(ring, 0, sizeof(ring));
	pushed = 0;
	out_index = 0;
}

float rs_resampler::next()
{
	const uint64_t p = out_index * step;
	const int64_t ip = int64_t(p >> 32);
	const uint32_t frac = uint32_t(p);
	const int ph = int(frac >> (32 - PHASE_BITS));
	const float pf = float(frac & ((1u << (32 - PHASE_BITS)) - 1)) * (1.0f / float(1u << (32 - PHASE_BITS)));
	const float *t0 = &table[ph * TAPS];
	const float *t1 = t0 + TAPS;
	float acc = 0;
	const int64_t base = ip - (HALF - 1);
	for (int k = 0; k < TAPS; k++)
	{
		const float h = t0[k] + pf * (t1[k] - t0[k]);
		acc += ring[(base + k) & (RING - 1)] * h;
	}
	out_index++;
	return acc;
}
