// SPDX-License-Identifier: MIT
// mame_shim.h - the minimal stand-ins the three adapted MAME sound cores need when they are
// compiled without the MAME framework (AuraGo Synth Studio Retro Speech).
//
// What it replaces:
//   - integer typedefs (u8 .. s64, offs_t) from emucore.h / osdcomm.h
//   - BIT() and bitswap() from emucore.h (same definitions: the first listed bit is the MSB)
//   - LOG / LOGMASKED from logmacro.h (compiled out; no logging)
//   - ATTR_COLD, CLEAR_LINE / ASSERT_LINE
//   - devcb_stub: a callback that is never bound (isunset() is true, calls do nothing, reads 0)
//   - emu_timer_stub: a timer whose adjust() does nothing (only reached on paths the ABI never takes)
// The device_t base, sound streams, timers that matter, save states and memory regions are
// replaced inside each adapted core; see tools/speech-wasm/PROVENANCE.md.
#ifndef AURAGO_MAME_SHIM_H
#define AURAGO_MAME_SHIM_H

#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <cmath>
#include <cassert>
#include <memory>
#include <algorithm>
#include <iterator>
#include <initializer_list>

typedef uint8_t  u8;
typedef uint16_t u16;
typedef uint32_t u32;
typedef uint64_t u64;
typedef int8_t   s8;
typedef int16_t  s16;
typedef int32_t  s32;
typedef int64_t  s64;
typedef uint32_t offs_t;

#define ATTR_COLD
#define LOG(...) do { } while (0)
#define LOGMASKED(mask, ...) do { } while (0)

enum { CLEAR_LINE = 0, ASSERT_LINE = 1 };

template <typename T, typename U> constexpr T BIT(T x, U n) noexcept { return (x >> n) & T(1); }
template <typename T, typename U> constexpr T bitswap(T val, U b) noexcept { return BIT(val, b) << 0U; }
template <typename T, typename U, typename... V> constexpr T bitswap(T val, U b, V... c) noexcept
{
	return (BIT(val, b) << sizeof...(c)) | bitswap(val, c...);
}

struct devcb_stub
{
	bool isunset() const { return true; }
	template <typename... A> int operator()(A...) { return 0; }
};

struct emu_timer_stub
{
	template <typename... A> void adjust(A...) { }
};

inline int clocks_to_attotime(int clocks) { return clocks; }

[[noreturn]] inline void fatalerror(const char *) { abort(); }

#endif
