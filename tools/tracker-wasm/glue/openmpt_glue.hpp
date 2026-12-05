// SPDX-License-Identifier: MIT
// AuraGo Synth Studio tracker: shared declarations of the libopenmpt engine glue.
#pragma once

#include "common/stdafx.h"

#include "libopenmpt/libopenmpt_internal.h"
#include "libopenmpt/libopenmpt.hpp"
#include "libopenmpt/libopenmpt_impl.hpp"
#include "libopenmpt/libopenmpt_ext_impl.hpp"

#include "soundlib/Sndfile.h"
#include "soundlib/Loaders.h"
#include "soundlib/MODTools.h"

#include "tk_abi.h"

#include <cstdint>
#include <map>
#include <memory>
#include <string>
#include <vector>

namespace aurago_tk {

class silent_log final : public openmpt::log_interface {
public:
    void log(const std::string &) const override {}
};

// Exposes the protected CSoundFile of a loaded module to the edit glue (module_ext_impl is the
// pinned libopenmpt 0.8.10 implementation class; see plan 0 risk "internal API").
class tk_module final : public openmpt::module_ext_impl {
public:
    using openmpt::module_ext_impl::module_ext_impl;
    OpenMPT::CSoundFile &snd() { return *m_sndFile; }
};

struct layout {
    uint32_t channels = 0;
    uint32_t samples = 0;
    uint32_t orders_at = 0;
    uint32_t patterns_at = 0;
};

std::unique_ptr<tk_module> make_module(const std::vector<std::uint8_t> &bytes);
int32_t prepare_editor(tk_module &mod, const std::vector<std::uint8_t> &bytes, layout &lay, std::unique_ptr<tk_module> &jam);

} // namespace aurago_tk

struct tk_engine {
    int32_t rate = 44100;
    std::unique_ptr<aurago_tk::tk_module> mod;
    std::unique_ptr<aurago_tk::tk_module> jam;
    aurago_tk::layout lay;
    bool editor = false;
    bool playing = false;
    bool ended = false;
    int32_t loop = 1;
    int32_t filter = 1;
    int32_t separation = 100;
    int32_t max_seconds = 900;
    int32_t gain_mb = 0;
    uint64_t frames_played = 0;
    uint32_t jam_frames_left = 0;
    float out[TK_MAX_FRAMES * 2] = {};
    float tmp[TK_MAX_FRAMES * 2] = {};
    float vu[TK_MAX_VU_CHANNELS * 2] = {};
};

namespace aurago_tk {
void apply_settings(const tk_engine &eng, tk_module &mod, bool jam);
}

#define TK_NEED_MOD(h) do { if (!(h)) return TK_E_ARG; if (!(h)->mod) return TK_E_STATE; } while (0)
#define TK_NEED_EDITOR(h) do { if (!(h)) return TK_E_ARG; if (!(h)->mod || !(h)->editor) return TK_E_STATE; } while (0)
