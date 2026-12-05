// SPDX-License-Identifier: MIT
// AuraGo Synth Studio tracker: tk_* C ABI over libopenmpt (common part, pattern reads, probe).
#include "openmpt_glue.hpp"

#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <new>

using aurago_tk::tk_module;

namespace {

std::uint8_t g_io[TK_IO_BYTES];

int32_t put_string(const std::string &s) {
    const std::size_t n = std::min<std::size_t>(s.size(), TK_IO_BYTES);
    if (n) std::memcpy(g_io, s.data(), n);
    return static_cast<int32_t>(n);
}

std::string join(const std::vector<std::string> &items, char sep) {
    std::string out;
    for (std::size_t i = 0; i < items.size(); ++i) {
        if (i) out += sep;
        out += items[i];
    }
    return out;
}

template <typename F>
int32_t guarded(F &&f) {
    try { return f(); }
    catch (const std::bad_alloc &) { return TK_E_NOMEM; }
    catch (const openmpt::exception &) { return TK_E_ARG; }
    catch (...) { return TK_E_INTERNAL; }
}

template <typename F>
double guarded_d(F &&f) {
    try { return f(); }
    catch (...) { return static_cast<double>(TK_E_INTERNAL); }
}

bool valid_ctl(int32_t ctl, int32_t v) {
    switch (ctl) {
    case TK_CTL_LOOP: return v == 0 || v == 1;
    case TK_CTL_AMIGA_FILTER: return v >= 0 && v <= 4;
    case TK_CTL_STEREO_SEPARATION: return v >= 0 && v <= 200;
    case TK_CTL_MAX_SECONDS: return v >= 1 && v <= 86400;
    case TK_CTL_GAIN_MB: return v >= -2000 && v <= 1000;
    default: return false;
    }
}

void fill_vu(tk_engine &h) {
    std::fill(std::begin(h.vu), std::end(h.vu), 0.0f);
    if (!h.mod || !h.playing) return;
    const int32_t n = std::min<int32_t>(h.mod->get_num_channels(), TK_MAX_VU_CHANNELS);
    for (int32_t c = 0; c < n; ++c) {
        h.vu[c * 2] = h.mod->get_current_channel_vu_left(c);
        h.vu[c * 2 + 1] = h.mod->get_current_channel_vu_right(c);
    }
}

} // namespace

namespace aurago_tk {

std::unique_ptr<tk_module> make_module(const std::vector<std::uint8_t> &bytes) {
    const std::map<std::string, std::string> ctls;
    return std::make_unique<tk_module>(bytes, std::make_unique<silent_log>(), ctls);
}

void apply_settings(const tk_engine &eng, tk_module &mod, bool jam) {
    static const char *const kAmiga[] = {"auto", "auto", "a500", "a1200", "unfiltered"};
    const bool forever = eng.loop != 0 || jam;
    mod.set_repeat_count(forever ? -1 : 0);
    mod.ctl_set_text("play.at_end", forever ? "continue" : "stop");
    mod.ctl_set_boolean("render.resampler.emulate_amiga", eng.filter != 0);
    mod.ctl_set_text("render.resampler.emulate_amiga_type", kAmiga[eng.filter]);
    mod.set_render_param(openmpt::module::RENDER_STEREOSEPARATION_PERCENT, eng.separation);
    mod.set_render_param(openmpt::module::RENDER_MASTERGAIN_MILLIBEL, eng.gain_mb);
}

} // namespace aurago_tk

extern "C" {

TK_EXPORT int32_t tk_abi_version(void) { return TK_ABI_VERSION; }
TK_EXPORT int32_t tk_engine_id(void) { return TK_ENGINE_OPENMPT; }
TK_EXPORT void *tk_alloc(int32_t size) { return std::malloc(size > 0 ? static_cast<std::size_t>(size) : 1u); }
TK_EXPORT void tk_free(void *p) { std::free(p); }
TK_EXPORT uint8_t *tk_io_ptr(void) { return g_io; }

TK_EXPORT tk_engine *tk_create(int32_t rate) {
    if (rate < TK_MIN_RATE || rate > TK_MAX_RATE) return nullptr;
    tk_engine *h = new (std::nothrow) tk_engine();
    if (h) h->rate = rate;
    return h;
}

TK_EXPORT void tk_destroy(tk_engine *h) { delete h; }

TK_EXPORT int32_t tk_load(tk_engine *h, const uint8_t *data, int32_t len, int32_t flags) {
    if (!h || !data || len <= 0 || (flags & ~TK_LOAD_EDITOR)) return TK_E_ARG;
    h->mod.reset();
    h->jam.reset();
    h->lay = aurago_tk::layout{};
    h->editor = false;
    h->playing = false;
    h->ended = false;
    h->frames_played = 0;
    h->jam_frames_left = 0;
    std::fill(std::begin(h->vu), std::end(h->vu), 0.0f);
    try {
        const std::vector<std::uint8_t> bytes(data, data + len);
        auto mod = aurago_tk::make_module(bytes);
        std::unique_ptr<tk_module> jam;
        aurago_tk::layout lay;
        if (flags & TK_LOAD_EDITOR) {
            const int32_t rc = aurago_tk::prepare_editor(*mod, bytes, lay, jam);
            if (rc != TK_OK) return rc;
        }
        aurago_tk::apply_settings(*h, *mod, false);
        if (jam) aurago_tk::apply_settings(*h, *jam, true);
        h->mod = std::move(mod);
        h->jam = std::move(jam);
        h->lay = lay;
        h->editor = (flags & TK_LOAD_EDITOR) != 0;
        return TK_OK;
    } catch (const std::bad_alloc &) {
        return TK_E_NOMEM;
    } catch (const std::exception &) {
        return TK_E_FORMAT;
    } catch (...) {
        return TK_E_INTERNAL;
    }
}

TK_EXPORT int32_t tk_render(tk_engine *h, int32_t frames) {
    if (!h || frames < 0 || frames > TK_MAX_FRAMES) return TK_E_ARG;
    return guarded([&]() -> int32_t {
        const std::size_t n = static_cast<std::size_t>(frames);
        std::fill(h->out, h->out + n * 2, 0.0f);
        int32_t produced = 0;
        if (h->mod && h->playing && !h->ended) {
            std::size_t want = n;
            if (!h->loop) {
                const uint64_t cap = static_cast<uint64_t>(h->max_seconds) * static_cast<uint64_t>(h->rate);
                const uint64_t left = cap > h->frames_played ? cap - h->frames_played : 0;
                want = static_cast<std::size_t>(std::min<uint64_t>(want, left));
            }
            if (want) produced = static_cast<int32_t>(h->mod->read_interleaved_stereo(h->rate, want, h->out));
            h->frames_played += static_cast<uint64_t>(produced);
            fill_vu(*h);
            if (static_cast<std::size_t>(produced) < n) {
                h->ended = true;
                h->playing = false;
            }
        } else {
            fill_vu(*h);
        }
        if (h->jam && h->jam_frames_left > 0) {
            const std::size_t got = h->jam->read_interleaved_stereo(h->rate, n, h->tmp);
            for (std::size_t i = 0; i < got * 2; ++i) h->out[i] += h->tmp[i];
            h->jam_frames_left = h->jam_frames_left > n ? h->jam_frames_left - static_cast<uint32_t>(n) : 0u;
        }
        return produced;
    });
}

TK_EXPORT float *tk_out_ptr(tk_engine *h) { return h ? h->out : nullptr; }
TK_EXPORT float *tk_vu_ptr(tk_engine *h) { return h ? h->vu : nullptr; }

TK_EXPORT int32_t tk_set_playing(tk_engine *h, int32_t playing) {
    TK_NEED_MOD(h);
    if (playing && h->ended) return TK_E_STATE;
    h->playing = playing != 0;
    return TK_OK;
}

TK_EXPORT int32_t tk_is_ended(tk_engine *h) { TK_NEED_MOD(h); return h->ended ? 1 : 0; }
TK_EXPORT int32_t tk_get_order(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_current_order(); }); }
TK_EXPORT int32_t tk_get_row(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_current_row(); }); }
TK_EXPORT int32_t tk_get_pattern(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_current_pattern(); }); }
TK_EXPORT int32_t tk_get_speed(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_current_speed(); }); }

TK_EXPORT double tk_get_tempo(tk_engine *h) {
    if (!h) return TK_E_ARG;
    if (!h->mod) return TK_E_STATE;
    return guarded_d([&] { return h->mod->get_current_tempo2(); });
}

TK_EXPORT int32_t tk_get_num_channels(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_num_channels(); }); }

TK_EXPORT double tk_get_position_seconds(tk_engine *h) {
    if (!h) return TK_E_ARG;
    if (!h->mod) return TK_E_STATE;
    return guarded_d([&] { return h->mod->get_position_seconds(); });
}

TK_EXPORT double tk_get_duration_seconds(tk_engine *h) {
    if (!h) return TK_E_ARG;
    if (!h->mod) return TK_E_STATE;
    return guarded_d([&] { const double d = h->mod->get_duration_seconds(); return std::isfinite(d) && d >= 0 ? d : -1.0; });
}

TK_EXPORT int32_t tk_get_num_subsongs(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_num_subsongs(); }); }

TK_EXPORT int32_t tk_select_subsong(tk_engine *h, int32_t subsong) {
    TK_NEED_MOD(h);
    return guarded([&]() -> int32_t {
        if (subsong < -1 || subsong >= h->mod->get_num_subsongs()) return TK_E_RANGE;
        h->mod->select_subsong(subsong);
        h->mod->snd().LoopPattern(OpenMPT::PATTERNINDEX_INVALID);
        h->ended = false;
        h->frames_played = 0;
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_get_subsong(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_selected_subsong(); }); }

TK_EXPORT int32_t tk_seek_seconds(tk_engine *h, double seconds) {
    TK_NEED_MOD(h);
    if (!(seconds >= 0.0)) return TK_E_ARG;
    return guarded([&]() -> int32_t {
        const double at = h->mod->set_position_seconds(seconds);
        h->ended = false;
        h->frames_played = static_cast<uint64_t>(at * h->rate);
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_set_position(tk_engine *h, int32_t order, int32_t row) {
    TK_NEED_MOD(h);
    return guarded([&]() -> int32_t {
        if (order < 0 || order >= h->mod->get_num_orders() || row < 0) return TK_E_RANGE;
        const int32_t pattern = h->mod->get_order_pattern(order);
        if (pattern < 0 || pattern >= h->mod->get_num_patterns() || row >= h->mod->get_pattern_num_rows(pattern)) return TK_E_RANGE;
        const double at = h->mod->set_position_order_row(order, row);
        h->ended = false;
        h->frames_played = static_cast<uint64_t>(at * h->rate);
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_get_string(tk_engine *h, int32_t key) {
    if (key == TK_STR_EXTENSIONS) return guarded([&] { return put_string(join(openmpt::module_impl::get_supported_extensions(), ';')); });
    TK_NEED_MOD(h);
    return guarded([&]() -> int32_t {
        tk_module &m = *h->mod;
        switch (key) {
        case TK_STR_TITLE: return put_string(m.get_metadata("title"));
        case TK_STR_TYPE: return put_string(m.get_metadata("type"));
        case TK_STR_TYPE_LONG: return put_string(m.get_metadata("type_long"));
        case TK_STR_TRACKER: return put_string(m.get_metadata("tracker"));
        case TK_STR_ARTIST: return put_string(m.get_metadata("artist"));
        case TK_STR_MESSAGE: return put_string(m.get_metadata("message"));
        case TK_STR_SAMPLE_NAMES: return put_string(join(m.get_sample_names(), '\n'));
        case TK_STR_INSTRUMENT_NAMES: return put_string(join(m.get_instrument_names(), '\n'));
        case TK_STR_SUBSONG_NAMES: return put_string(join(m.get_subsong_names(), '\n'));
        case TK_STR_WARNINGS: return put_string(m.get_metadata("warnings"));
        case TK_STR_MISSING_FILES: return put_string(std::string());
        default: return TK_E_ARG;
        }
    });
}

TK_EXPORT int32_t tk_set_ctl(tk_engine *h, int32_t ctl, int32_t value) {
    if (!h || ctl < TK_CTL_LOOP || ctl > TK_CTL_GAIN_MB) return TK_E_ARG;
    if (!valid_ctl(ctl, value)) return TK_E_RANGE;
    switch (ctl) {
    case TK_CTL_LOOP: h->loop = value; break;
    case TK_CTL_AMIGA_FILTER: h->filter = value; break;
    case TK_CTL_STEREO_SEPARATION: h->separation = value; break;
    case TK_CTL_MAX_SECONDS: h->max_seconds = value; break;
    default: h->gain_mb = value; break;
    }
    return guarded([&]() -> int32_t {
        if (h->mod) aurago_tk::apply_settings(*h, *h->mod, false);
        if (h->jam) aurago_tk::apply_settings(*h, *h->jam, true);
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_get_ctl(tk_engine *h, int32_t ctl) {
    if (!h) return TK_CTL_INVALID;
    switch (ctl) {
    case TK_CTL_LOOP: return h->loop;
    case TK_CTL_AMIGA_FILTER: return h->filter;
    case TK_CTL_STEREO_SEPARATION: return h->separation;
    case TK_CTL_MAX_SECONDS: return h->max_seconds;
    case TK_CTL_GAIN_MB: return h->gain_mb;
    default: return TK_CTL_INVALID;
    }
}

TK_EXPORT int32_t tk_set_channel_mute(tk_engine *h, int32_t channel, int32_t mute) {
    TK_NEED_MOD(h);
    return guarded([&]() -> int32_t {
        if (channel < 0 || channel >= h->mod->get_num_channels()) return TK_E_RANGE;
        h->mod->set_channel_mute_status(channel, mute != 0);
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_probe(const uint8_t *data, int32_t len) {
    if (!data || len <= 0) return TK_E_ARG;
    return guarded([&] {
        return openmpt::module_impl::probe_file_header(openmpt::probe_file_header_flags_default2, data,
            static_cast<std::size_t>(len), static_cast<std::uint64_t>(len));
    });
}

TK_EXPORT int32_t tk_get_num_orders(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_num_orders(); }); }

TK_EXPORT int32_t tk_get_order_pattern(tk_engine *h, int32_t order) {
    TK_NEED_MOD(h);
    return guarded([&]() -> int32_t {
        if (order < 0 || order >= h->mod->get_num_orders()) return TK_E_RANGE;
        return h->mod->get_order_pattern(order);
    });
}

TK_EXPORT int32_t tk_get_num_patterns(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_num_patterns(); }); }

TK_EXPORT int32_t tk_get_pattern_rows(tk_engine *h, int32_t pattern) {
    TK_NEED_MOD(h);
    return guarded([&]() -> int32_t {
        if (pattern < 0 || pattern >= h->mod->get_num_patterns()) return TK_E_RANGE;
        return h->mod->get_pattern_num_rows(pattern);
    });
}

TK_EXPORT int32_t tk_format_pattern(tk_engine *h, int32_t pattern) {
    TK_NEED_MOD(h);
    return guarded([&]() -> int32_t {
        tk_module &m = *h->mod;
        if (pattern < 0 || pattern >= m.get_num_patterns()) return TK_E_RANGE;
        const int32_t rows = m.get_pattern_num_rows(pattern);
        const int32_t chans = m.get_num_channels();
        std::string out;
        for (int32_t r = 0; r < rows; ++r) {
            if (r) out += '\n';
            for (int32_t c = 0; c < chans; ++c) {
                if (c) out += '|';
                out += m.format_pattern_row_channel(pattern, r, c, 0, true);
            }
        }
        return put_string(out);
    });
}

} // extern "C"
