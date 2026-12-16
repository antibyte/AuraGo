// SPDX-License-Identifier: MIT
// rs_abi.cpp - the rs_* C ABI around the three adapted MAME cores (AuraGo Synth Studio Retro
// Speech, plan 0 contract 4a).
//
// One handle = one chip voice. Events carry a time in 44.1 kHz output samples; each is applied
// before the native sample ceil(time * rate / 44100) is rendered, which is the native sample
// the zero-latency resampler centres on at that output time. The host logic per chip:
//   al2  : phones wait in a queue and are latched (ald_w) as soon as LRQ is high, like a host
//          that polls LRQ; the AL2 double-buffers, so allophones run back to back. A phone
//          latched while the chip is halted starts an utterance: the sequencer and the impulse
//          phase restart (P5). A RS_PHONE_CUT phone drops the queue, restarts the chip and is
//          latched at its time (P6).
//   sc01 : RS_EV_PHONE drops the phones still waiting and is written at its time (a write
//          during a phone cuts it, as on the chip); RS_EV_PHONE_WAIT is written once A/R is
//          high. The first phone after rs_create or after a STOP has played restarts the pitch
//          accumulator and the counters (P5).
//   ti99 : frames are packed into the TMS52xx bit format at rs_play time and fed through Speak
//          External; the host keeps the 16-byte FIFO full. An utterance starts at the time of
//          its first frame: the core is reset, then Speak External (0x60) is sent (P5). An
//          utterance whose start has come replaces one that is still speaking.
#include "rs_abi.h"
#include "rs_resample.h"
#include "sp0256.h"
#include "votrax.h"
#include "tms5220.h"
#include "tms5110r.hxx"

#include <new>
#include <vector>
#include <deque>

const struct tms5100_coeffs *aurago_cd2501e_coeffs();

namespace {

const int CD2501E_VARIANT = 8;          // TMS5220_IS_CD2501E == TMS5220_IS_5200 in tms5220.cpp
const uint32_t TI99_CLOCK = 640000;
const uint32_t SC01_CLOCK = 720000;
const uint32_t AL2_CLOCK = 3120000;
const uint8_t SC01_STOP = 0x3f;
const uint8_t TI_SPEAK_EXTERNAL = 0x60;
const unsigned TI_FIFO_BYTES = 16;

struct pending_phone
{
	uint8_t code;
	bool wait;                          // write only once LRQ (al2) or A/R (sc01) is high
	bool stop;                          // sc01: the STOP phone of RS_EV_STOP
};

struct utterance
{
	uint64_t start;                     // native sample index
	std::vector<uint8_t> bytes;
	uint32_t bitpos = 0;
	size_t fed = 0;
	bool started = false;
	bool closed = false;

	// the value's bits MSB first, each stored LSB-first in the byte stream (the TMS52xx bit order)
	void put(uint32_t value, int bits)
	{
		for (int b = bits - 1; b >= 0; b--)
		{
			if ((bitpos >> 3) >= bytes.size()) bytes.push_back(0);
			if ((value >> b) & 1) bytes[bitpos >> 3] |= uint8_t(1u << (bitpos & 7));
			bitpos++;
		}
	}
};

struct out_event { uint64_t time; float gain; };

struct voice
{
	int chip = 0;
	int clock_steps = 0;
	uint32_t clock = 0;
	double rate = 0;
	bool ready = false;                 // core started (ROM loaded for sc01/al2)
	bool rendered = false;
	sp0256_device *al2 = nullptr;
	votrax_sc01_device *sc01 = nullptr;
	tms5220_device *ti = nullptr;
	uint8_t *rom = nullptr;             // al2: 64 KiB region; sc01: 512 bytes
	rs_resampler *res = nullptr;

	std::vector<rs_event> events;       // queued, sorted by time
	size_t next_event = 0;
	uint32_t last_time = 0;             // time of the last event accepted by rs_play
	std::deque<pending_phone> phones;
	std::deque<utterance> utts;
	utterance *open_utt = nullptr;      // ti99: the utterance still accepting frames
	std::deque<out_event> gains;
	float gain = 1.0f;
	float f0 = 0;
	uint8_t inflection = 0;             // sc01: the requested 2-bit inflection; the chip only gets it while f0 is native
	bool sc_idle = true;                // sc01: no utterance running (P5)
	bool sc_stop_pending = false;       // sc01: a STOP was written and is still playing

	uint64_t native_n = 0;
	uint64_t busy_samples = 0;

	~voice()
	{
		delete al2;
		delete sc01;
		delete ti;
		delete[] rom;
		delete res;
	}
};

voice *g_handles[RS_MAX_HANDLES + 1];

voice *get(int32_t h)
{
	if (h < 1 || h > RS_MAX_HANDLES) return nullptr;
	return g_handles[h];
}

uint32_t base_clock(int chip)
{
	return chip == RS_CHIP_TI99 ? TI99_CLOCK : chip == RS_CHIP_SC01 ? SC01_CLOCK : AL2_CLOCK;
}

double native_rate(int chip, uint32_t clock)
{
	return chip == RS_CHIP_TI99 ? clock / 80.0 : chip == RS_CHIP_SC01 ? clock / 18.0 : clock / 312.0;
}

// round(f0 / rate * 2^32), clamped to 1..2^31; 0 keeps the native pitch
uint32_t phase_inc(double f0, double rate)
{
	if (!(f0 > 0)) return 0;
	double x = floor(f0 / rate * 4294967296.0 + 0.5);
	if (x < 1) x = 1;
	if (x > 2147483648.0) x = 2147483648.0;
	return uint32_t(x);
}

void apply_f0(voice *v)
{
	if (v->chip == RS_CHIP_SC01)
	{
		v->sc01->set_pitch_inc(phase_inc(v->f0, v->clock / 36.0));      // D2: per 20 kHz chip tick
		// R3: the inflection pins stay at 0 while the f0 override is active; the requested value comes back with f0 = 0
		v->sc01->inflection_w(v->f0 > 0 ? 0 : v->inflection);
	}
	else if (v->chip == RS_CHIP_AL2)
		v->al2->set_pitch_override(phase_inc(v->f0, v->rate));          // D3: per native sample
	else
		v->ti->set_pitch_override(phase_inc(v->f0, v->rate));           // D3: per native sample
}

void ti_append_frame(utterance &u, const int16_t *p)
{
	const int e = p[0] & 15;
	u.put(e, 4);
	if (e == 0 || e == 15) return;
	const int rep = p[1] ? 1 : 0;
	const int pitch = p[2] & 63;
	u.put(rep, 1);
	u.put(pitch, 6);
	if (rep) return;
	static const int kbits[10] = { 5, 5, 4, 4, 4, 4, 4, 3, 3, 3 };
	for (int i = 0; i < 4; i++) u.put(p[3 + i] & ((1 << kbits[i]) - 1), kbits[i]);
	if (pitch == 0) return;
	for (int i = 4; i < 10; i++) u.put(p[3 + i] & ((1 << kbits[i]) - 1), kbits[i]);
}

void ti_close(utterance &u)
{
	// pad with zero bytes after the stop frame: Speak External only starts talking when the
	// FIFO passes half full (the 9th byte); bits after the stop frame are never parsed
	while (u.bytes.size() < TI_FIFO_BYTES) u.bytes.push_back(0);
	u.closed = true;
}

utterance &ti_open(voice *v, uint64_t at)
{
	if (!v->open_utt)
	{
		v->utts.emplace_back();
		v->utts.back().start = at;
		v->open_utt = &v->utts.back();
	}
	return *v->open_utt;
}

void apply_event(voice *v, const rs_event &e, uint64_t at)
{
	switch (e.kind)
	{
	case RS_EV_PHONE:
	case RS_EV_PHONE_WAIT:
	{
		const uint8_t code = uint8_t(e.code & 0x3f);
		if (v->chip == RS_CHIP_AL2)
		{
			if (e.kind == RS_EV_PHONE && (e.p[0] & RS_PHONE_CUT))
			{
				// P6: the phones still waiting are dropped, the chip restarts, the phone is latched now
				v->phones.clear();
				v->al2->utterance_reset();
				v->al2->ald_w(code);
			}
			else
				v->phones.push_back({ code, true, false });
		}
		else if (v->chip == RS_CHIP_SC01)
		{
			if (e.kind == RS_EV_PHONE)
				v->phones.clear();          // written at its time: the phones still waiting are dropped
			v->phones.push_back({ code, e.kind == RS_EV_PHONE_WAIT, false });
		}
		break;
	}
	case RS_EV_FRAME:
		if (v->chip == RS_CHIP_TI99) ti_append_frame(ti_open(v, at), e.p);
		break;
	case RS_EV_F0:
		v->f0 = e.value > 0 ? e.value : 0;
		apply_f0(v);
		break;
	case RS_EV_GAIN:
		v->gains.push_back({ e.time, e.value });
		break;
	case RS_EV_STOP:
		if (v->chip == RS_CHIP_TI99)
		{
			if (v->open_utt)
			{
				const int16_t stop[14] = { 15 };
				ti_append_frame(*v->open_utt, stop);
				ti_close(*v->open_utt);
				v->open_utt = nullptr;
			}
		}
		else if (v->chip == RS_CHIP_SC01)
			v->phones.push_back({ SC01_STOP, true, true });
		break;
	case RS_EV_INFLECTION:
		if (v->chip == RS_CHIP_SC01)
		{
			v->inflection = uint8_t(e.code & 3);
			apply_f0(v);
		}
		break;
	default:
		break;
	}
}

void host_poll(voice *v)
{
	if (v->chip == RS_CHIP_AL2)
	{
		while (!v->phones.empty() && v->al2->lrq_r())
		{
			if (v->al2->halted())
				v->al2->utterance_reset();          // P5: a phone latched while halted starts an utterance
			v->al2->ald_w(v->phones.front().code);
			v->phones.pop_front();
		}
	}
	else if (v->chip == RS_CHIP_SC01)
	{
		if (v->sc_stop_pending && v->sc01->request())
		{
			v->sc_stop_pending = false;              // the STOP has played: the utterance is over
			v->sc_idle = true;
		}
		while (!v->phones.empty())
		{
			const pending_phone p = v->phones.front();
			if (p.wait && !v->sc01->request()) break;
			if (p.stop)
				v->sc_stop_pending = true;
			else
			{
				if (v->sc_idle)
					v->sc01->utterance_reset();     // P5: the first phone of an utterance
				v->sc_idle = false;
				v->sc_stop_pending = false;
			}
			v->sc01->write(p.code);
			v->phones.pop_front();
		}
	}
	else
	{
		// P5: an utterance whose start has come replaces the one in front, even if it still speaks
		while (v->utts.size() > 1 && v->utts[1].start <= v->native_n)
		{
			if (v->open_utt == &v->utts.front()) v->open_utt = nullptr;
			v->utts.pop_front();
		}
		if (v->utts.empty()) return;
		utterance &u = v->utts.front();
		if (!u.started)
		{
			if (v->native_n < u.start) return;
			v->ti->utterance_reset();
			v->ti->data_w(TI_SPEAK_EXTERNAL);
			u.started = true;
		}
		if (v->ti->speak_external_active())
		{
			while (v->ti->fifo_count() < TI_FIFO_BYTES && u.fed < u.bytes.size())
				v->ti->data_w(u.bytes[u.fed++]);
		}
		else
		{
			// DDIS dropped: the stop frame is done or the FIFO ran empty
			if (v->open_utt == &u) v->open_utt = nullptr;
			v->utts.pop_front();
		}
	}
}

bool busy(voice *v)
{
	if (v->chip == RS_CHIP_AL2) return !v->al2->halted();
	if (v->chip == RS_CHIP_SC01) return !v->sc01->request();
	return v->ti->talking();
}

float render_native(voice *v)
{
	// events due at this native sample
	while (v->next_event < v->events.size())
	{
		const rs_event &e = v->events[v->next_event];
		const uint64_t at = v->res->native_index_for(e.time);
		if (at > v->native_n) break;
		apply_event(v, e, v->native_n);
		v->next_event++;
	}
	host_poll(v);
	float s = 0;
	if (v->chip == RS_CHIP_AL2) v->al2->sound_stream_update(&s, 1);
	else if (v->chip == RS_CHIP_SC01) v->sc01->sound_stream_update(&s, 1);
	else v->ti->sound_stream_update(&s, 1);
	if (busy(v)) v->busy_samples++;
	v->native_n++;
	return s;
}

bool start_core(voice *v)
{
	v->clock = uint32_t(floor(base_clock(v->chip) * pow(2.0, v->clock_steps / 12.0) + 0.5));
	v->rate = native_rate(v->chip, v->clock);
	if (v->chip == RS_CHIP_AL2)
	{
		v->al2 = new (std::nothrow) sp0256_device(v->clock);
		if (!v->al2) return false;
		v->al2->set_rom(v->rom);
		v->al2->device_start();
		v->al2->device_reset();
	}
	else if (v->chip == RS_CHIP_SC01)
	{
		v->sc01 = new (std::nothrow) votrax_sc01_device(v->clock);
		if (!v->sc01) return false;
		v->sc01->set_rom(v->rom);
		v->sc01->device_start();
		v->sc01->device_reset();
	}
	else
	{
		v->ti = new (std::nothrow) tms5220_device(v->clock, CD2501E_VARIANT);
		if (!v->ti) return false;
		v->ti->device_start();
		v->ti->device_reset();
	}
	v->res->init(v->rate, RS_OUT_RATE);
	apply_f0(v);
	v->ready = true;
	return true;
}

void stop_core(voice *v)
{
	delete v->al2; v->al2 = nullptr;
	delete v->sc01; v->sc01 = nullptr;
	delete v->ti; v->ti = nullptr;
	v->ready = false;
}

} // namespace

extern "C" {

int32_t rs_abi_version(void) { return RS_ABI_VERSION; }
int32_t rs_version(void) { return RS_ENGINE_VERSION; }

void *rs_alloc(int32_t bytes)
{
	if (bytes < 0) return nullptr;
	return malloc(bytes > 0 ? size_t(bytes) : 1);
}

void rs_free(void *p) { free(p); }

int32_t rs_create(int32_t chip)
{
	if (chip != RS_CHIP_TI99 && chip != RS_CHIP_SC01 && chip != RS_CHIP_AL2) return RS_E_ARG;
	int h = 1;
	while (h <= RS_MAX_HANDLES && g_handles[h]) h++;
	if (h > RS_MAX_HANDLES) return RS_E_STATE;
	voice *v = new (std::nothrow) voice();
	if (!v) return RS_E_NOMEM;
	v->chip = chip;
	v->res = new (std::nothrow) rs_resampler();
	if (!v->res) { delete v; return RS_E_NOMEM; }
	if (chip == RS_CHIP_TI99 && !start_core(v)) { delete v; return RS_E_NOMEM; }
	g_handles[h] = v;
	return h;
}

int32_t rs_destroy(int32_t h)
{
	voice *v = get(h);
	if (!v) return RS_E_ARG;
	delete v;
	g_handles[h] = nullptr;
	return RS_OK;
}

int32_t rs_load_rom(int32_t h, const uint8_t *ptr, int32_t len)
{
	voice *v = get(h);
	if (!v || !ptr) return RS_E_ARG;
	if (v->chip == RS_CHIP_TI99) return RS_E_STATE;
	if (v->rendered || v->ready) return RS_E_STATE;
	if (v->chip == RS_CHIP_SC01)
	{
		if (len != 512) return RS_E_ARG;
		delete[] v->rom;                        // R7: a ROM left by an earlier failed start
		v->rom = nullptr;
		v->rom = new (std::nothrow) uint8_t[512];
		if (!v->rom) return RS_E_NOMEM;
		memcpy(v->rom, ptr, 512);
	}
	else
	{
		if (len != 2048) return RS_E_ARG;
		delete[] v->rom;                        // R7: a ROM left by an earlier failed start
		v->rom = nullptr;
		v->rom = new (std::nothrow) uint8_t[65536];
		if (!v->rom) return RS_E_NOMEM;
		memset(v->rom, 0, 65536);
		memcpy(v->rom + 0x1000, ptr, 2048);   // MAME: ROM_LOAD("sp0256a-al2", 0x1000, 0x0800, ...)
	}
	return start_core(v) ? RS_OK : RS_E_NOMEM;
}

int32_t rs_set_clock(int32_t h, int32_t steps)
{
	voice *v = get(h);
	if (!v) return RS_E_ARG;
	if (steps < -12 || steps > 12) return RS_E_RANGE;
	if (v->rendered || !v->events.empty() || !v->utts.empty()) return RS_E_STATE;
	v->clock_steps = steps;
	if (v->ready)
	{
		stop_core(v);
		if (!start_core(v)) return RS_E_NOMEM;
	}
	return RS_OK;
}

int32_t rs_play(int32_t h, const rs_event *events, int32_t count)
{
	voice *v = get(h);
	if (!v || (count > 0 && !events) || count < 0) return RS_E_ARG;
	uint32_t last = v->last_time;
	for (int32_t i = 0; i < count; i++)
	{
		if (events[i].time < last || events[i].time > RS_MAX_EVENT_TIME) return RS_E_RANGE;   // R1
		last = events[i].time;
	}
	v->last_time = last;
	for (int32_t i = 0; i < count; i++)
	{
		const rs_event &e = events[i];
		// ti99 frames are packed at play time: the Speak External FIFO must be kept full, so an
		// utterance's bytes have to exist before it starts. The time of the first frame after
		// idle (or after a STOP) is the utterance start; later frames follow every 200 samples.
		if (v->chip == RS_CHIP_TI99 && (e.kind == RS_EV_FRAME || e.kind == RS_EV_STOP))
			apply_event(v, e, v->res->native_index_for(e.time));
		else
			v->events.push_back(e);
	}
	return count;
}

int32_t rs_render(int32_t h, float *out, int32_t frames)
{
	voice *v = get(h);
	if (!v || !out || frames < 0) return RS_E_ARG;
	if (!v->ready) return RS_E_STATE;
	v->rendered = true;
	rs_resampler &r = *v->res;
	for (int32_t f = 0; f < frames; f++)
	{
		const uint64_t need = r.native_needed();
		while (r.pushed < need)
			r.push(render_native(v));
		while (!v->gains.empty() && v->gains.front().time <= r.out_index)
		{
			v->gain = v->gains.front().gain;
			v->gains.pop_front();
		}
		out[f] = r.next() * v->gain;
	}
	return frames;
}

int32_t rs_ti99_tables(int32_t *out)
{
	// [16 energy][64 pitch][10 kbits][10 x 32 k] = 410 int32
	const tms5100_coeffs *c = aurago_cd2501e_coeffs();
	if (!out) return 410;
	int n = 0;
	for (int i = 0; i < 16; i++) out[n++] = c->energytable[i];
	for (int i = 0; i < 64; i++) out[n++] = c->pitchtable[i];
	for (int i = 0; i < 10; i++) out[n++] = c->kbits[i];
	for (int k = 0; k < 10; k++)
		for (int i = 0; i < 32; i++) out[n++] = c->ktable[k][i];
	return n;
}

int32_t rs_get(int32_t h, int32_t key)
{
	voice *v = get(h);
	if (!v) return RS_E_ARG;
	switch (key)
	{
	case RS_GET_NATIVE_SAMPLES: return int32_t(v->native_n);
	case RS_GET_BUSY: return v->ready && busy(v) ? 1 : 0;
	case RS_GET_RATE_MILLIHZ: return int32_t(floor(v->rate * 1000.0 + 0.5));
	case RS_GET_BUSY_SAMPLES: return int32_t(v->busy_samples);
	case RS_GET_PENDING: return int32_t(v->events.size() - v->next_event + v->phones.size() + v->utts.size());
	case RS_GET_OUT_SAMPLES: return int32_t(v->res->out_index);
	case RS_GET_NATIVE_PERIOD:
		if (!v->ready) return 0;
		if (v->chip == RS_CHIP_AL2) return v->al2->debug_period();
		if (v->chip == RS_CHIP_SC01) return v->sc01->debug_period();
		return v->ti->debug_period();
	default: return RS_E_ARG;
	}
}

} // extern "C"
