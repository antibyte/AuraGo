// SPDX-License-Identifier: MIT
// AuraGo Synth Studio tracker: the ProTracker edit glue. Mirrors the JS MOD model into the loaded
// CSoundFile (cells, orders, samples, initial tempo) and runs the jam module for note preview.
#include "openmpt_glue.hpp"

#include <algorithm>
#include <array>
#include <cstring>
#include <initializer_list>

using aurago_tk::tk_module;
using OpenMPT::CSoundFile;
using OpenMPT::ModCommand;
using OpenMPT::ModSample;

namespace {

ModCommand cell_from(const std::array<std::uint8_t, 4> &data) {
    ModCommand m;
    const auto [command, param] = CSoundFile::ReadMODPatternEntry(data, m);
    if (command || param) CSoundFile::ConvertModCommand(m, command, param);
    return m;
}

// Re-decodes every pattern up to the highest order byte with plain ProTracker semantics, so the
// engine matches the JS model regardless of libopenmpt's load heuristics.
void reconvert(CSoundFile &s, const std::vector<std::uint8_t> &b, const aurago_tk::layout &lay) {
    uint32_t maxp = 0;
    for (uint32_t i = 0; i < 128; ++i) maxp = std::max<uint32_t>(maxp, b[lay.orders_at + i]);
    const std::size_t pat_bytes = std::size_t(64) * 4 * lay.channels;
    for (uint32_t p = 0; p <= maxp; ++p) {
        const std::size_t base = lay.patterns_at + p * pat_bytes;
        if (base + pat_bytes > b.size()) break;
        const auto pi = static_cast<OpenMPT::PATTERNINDEX>(p);
        if (!s.Patterns.IsValidPat(pi)) continue;
        auto &pat = s.Patterns[pi];
        if (pat.GetNumRows() != 64 || pat.GetNumChannels() != lay.channels) continue;
        for (uint32_t r = 0; r < 64; ++r) {
            for (uint32_t c = 0; c < lay.channels; ++c) {
                const std::size_t o = base + (std::size_t(r) * lay.channels + c) * 4;
                *pat.GetpModCommand(static_cast<OpenMPT::ROWINDEX>(r), static_cast<OpenMPT::CHANNELINDEX>(c)) = cell_from({b[o], b[o + 1], b[o + 2], b[o + 3]});
            }
        }
    }
}

void normalize(CSoundFile &s, const aurago_tk::layout &lay) {
    s.m_playBehaviour.reset(OpenMPT::kMODVBlankTiming);
    if (lay.channels == 4 && lay.samples == 31) {
        s.m_SongFlags.set(OpenMPT::SONG_AMIGALIMITS);
        s.m_SongFlags.set(OpenMPT::SONG_PT_MODE);
        s.m_SongFlags.set(OpenMPT::SONG_ISAMIGA);
        s.m_playBehaviour.set(OpenMPT::kMODSampleSwap);
        s.m_playBehaviour.set(OpenMPT::kMODOutOfRangeNoteDelay);
        s.m_playBehaviour.set(OpenMPT::kMODTempoOnSecondTick);
        s.m_playBehaviour.set(OpenMPT::kMODIgnorePanning);
        s.m_playBehaviour.set(OpenMPT::kMODOneShotLoops);
    }
}

void stop_sample_voices(CSoundFile &s, const ModSample *target) {
    for (auto &chn : s.m_PlayState.Chn) {
        if (chn.pModSample == target) {
            chn.nLength = 0;
            chn.pCurrentSample = nullptr;
        }
    }
}

void fill_header(OpenMPT::MODSampleHeader &hd, const std::uint8_t *name, int32_t name_len, int32_t len,
                 int32_t loop_start, int32_t loop_length, int32_t volume, int32_t finetune) {
    std::memset(&hd, 0, sizeof(hd));
    if (name && name_len > 0) std::memcpy(hd.name, name, static_cast<std::size_t>(std::min<int32_t>(name_len, 22)));
    hd.length = static_cast<std::uint16_t>(len / 2);
    hd.finetune = static_cast<std::uint8_t>(finetune & 0x0F);
    hd.volume = static_cast<std::uint8_t>(volume);
    hd.loopStart = static_cast<std::uint16_t>(loop_start / 2);
    hd.loopLength = static_cast<std::uint16_t>(loop_length > 2 ? loop_length / 2 : 1);
}

int32_t check_slot(const tk_engine &h, int32_t slot) {
    if (slot < 1 || slot > static_cast<int32_t>(h.mod->snd().GetNumSamples())) return TK_E_RANGE;
    return TK_OK;
}

int32_t check_sample_args(int32_t len, int32_t loop_start, int32_t loop_length, int32_t volume, int32_t finetune) {
    if (len < 0 || len > 131070 || (len & 1)) return TK_E_ARG;
    if (loop_start < 0 || loop_length < 0 || (loop_start & 1) || (loop_length & 1) || loop_start > 131070 || loop_length > 131070) return TK_E_ARG;
    if (volume < 0 || volume > 64 || finetune < -8 || finetune > 7) return TK_E_RANGE;
    return TK_OK;
}

int32_t set_sample_in(CSoundFile &s, int32_t slot, const std::int8_t *pcm, const OpenMPT::MODSampleHeader &hd) {
    ModSample &smp = s.GetSample(static_cast<OpenMPT::SAMPLEINDEX>(slot));
    stop_sample_voices(s, &smp);
    OpenMPT::ReadMODSample(hd, smp, s.m_szNames[slot], s.GetNumChannels() == 4);
    smp.uFlags.reset(OpenMPT::CHN_16BIT | OpenMPT::CHN_STEREO);
    if (smp.nLength) {
        if (!smp.AllocateSample()) {
            smp.nLength = 0;
            return TK_E_NOMEM;
        }
        std::memcpy(smp.sample8(), pcm, smp.nLength);
        smp.PrecomputeLoops(s, false);
    }
    return TK_OK;
}

void set_props_in(CSoundFile &s, int32_t slot, const OpenMPT::MODSampleHeader &hd) {
    ModSample &smp = s.GetSample(static_cast<OpenMPT::SAMPLEINDEX>(slot));
    ModSample probe(OpenMPT::MOD_TYPE_MOD);
    hd.ConvertToMPT(probe, s.GetNumChannels() == 4);
    smp.nVolume = probe.nVolume;
    smp.nFineTune = probe.nFineTune;
    smp.SetLoop(probe.nLoopStart, probe.nLoopEnd, probe.uFlags[OpenMPT::CHN_LOOP], false, s);
}

} // namespace

namespace aurago_tk {

int32_t prepare_editor(tk_module &mod, const std::vector<std::uint8_t> &b, layout &lay, std::unique_ptr<tk_module> &jam) {
    layout l;
    const std::string type = mod.get_metadata("type");
    if (type == "mod" && b.size() >= 1084) {
        const char *tag = reinterpret_cast<const char *>(b.data() + 1080);
        if (!std::memcmp(tag, "M.K.", 4) || !std::memcmp(tag, "M!K!", 4)) l = layout{4, 31, 952, 1084};
        else if (!std::memcmp(tag, "6CHN", 4)) l = layout{6, 31, 952, 1084};
        else if (!std::memcmp(tag, "8CHN", 4)) l = layout{8, 31, 952, 1084};
        else return TK_E_NOT_EDITABLE;
    } else if (type == "stk" && b.size() >= 600) {
        l = layout{4, 15, 472, 600};
    } else {
        return TK_E_NOT_EDITABLE;
    }
    CSoundFile &s = mod.snd();
    if (s.GetNumChannels() != l.channels) return TK_E_NOT_EDITABLE;
    reconvert(s, b, l);
    normalize(s, l);
    jam = make_module(b);
    CSoundFile &j = jam->snd();
    normalize(j, l);
    const auto idx = static_cast<OpenMPT::PATTERNINDEX>(j.Patterns.Size());
    if (!j.Patterns.Insert(idx, 64)) return TK_E_NOMEM;
    j.LoopPattern(idx, 0);
    lay = l;
    return TK_OK;
}

} // namespace aurago_tk

namespace {

template <typename F>
int32_t guarded_edit(F &&f) {
    try { return f(); }
    catch (const std::bad_alloc &) { return TK_E_NOMEM; }
    catch (const openmpt::exception &) { return TK_E_ARG; }
    catch (...) { return TK_E_INTERNAL; }
}

} // namespace

extern "C" {

TK_EXPORT int32_t tk_mod_set_cell(tk_engine *h, int32_t pattern, int32_t row, int32_t channel, uint32_t word) {
    TK_NEED_EDITOR(h);
    CSoundFile &s = h->mod->snd();
    if (pattern < 0 || pattern >= static_cast<int32_t>(s.Patterns.Size())) return TK_E_RANGE;
    const auto pi = static_cast<OpenMPT::PATTERNINDEX>(pattern);
    if (!s.Patterns.IsValidPat(pi) || row < 0 || row >= static_cast<int32_t>(s.Patterns[pi].GetNumRows())
        || channel < 0 || channel >= static_cast<int32_t>(s.GetNumChannels())) return TK_E_RANGE;
    *s.Patterns[pi].GetpModCommand(static_cast<OpenMPT::ROWINDEX>(row), static_cast<OpenMPT::CHANNELINDEX>(channel)) = cell_from({
        static_cast<std::uint8_t>(word >> 24), static_cast<std::uint8_t>(word >> 16),
        static_cast<std::uint8_t>(word >> 8), static_cast<std::uint8_t>(word)});
    return TK_OK;
}

TK_EXPORT int32_t tk_mod_set_orders(tk_engine *h, const uint8_t *table, int32_t length, int32_t restart) {
    TK_NEED_EDITOR(h);
    if (!table || length < 1 || length > 128 || restart < 0 || restart > 255) return TK_E_ARG;
    CSoundFile &s = h->mod->snd();
    for (int32_t i = 0; i < length; ++i) {
        if (!s.Patterns.IsValidPat(static_cast<OpenMPT::PATTERNINDEX>(table[i]))) return TK_E_RANGE;
    }
    return guarded_edit([&]() -> int32_t {
        auto &seq = s.Order();
        seq.resize(static_cast<OpenMPT::ORDERINDEX>(length));
        for (int32_t i = 0; i < length; ++i) seq[static_cast<std::size_t>(i)] = table[i];
        const bool keep = restart < length && !(restart == 0x78 && s.GetNumChannels() == 4);
        seq.SetRestartPos(static_cast<OpenMPT::ORDERINDEX>(keep ? restart : 0));
        if (h->mod->get_current_order() >= length) {
            h->mod->set_position_order_row(0, 0);
            h->frames_played = 0;
        }
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_mod_set_sample(tk_engine *h, int32_t slot, const int8_t *pcm, int32_t len, int32_t loop_start,
                                    int32_t loop_length, int32_t volume, int32_t finetune, const uint8_t *name, int32_t name_len) {
    TK_NEED_EDITOR(h);
    int32_t rc = check_slot(*h, slot);
    if (rc == TK_OK) rc = check_sample_args(len, loop_start, loop_length, volume, finetune);
    if (rc != TK_OK) return rc;
    if (len > 0 && !pcm) return TK_E_ARG;
    OpenMPT::MODSampleHeader hd;
    fill_header(hd, name, name_len, len, loop_start, loop_length, volume, finetune);
    return guarded_edit([&]() -> int32_t {
        int32_t r = set_sample_in(h->mod->snd(), slot, pcm, hd);
        if (r == TK_OK && h->jam) r = set_sample_in(h->jam->snd(), slot, pcm, hd);
        return r;
    });
}

TK_EXPORT int32_t tk_mod_set_sample_props(tk_engine *h, int32_t slot, int32_t loop_start, int32_t loop_length, int32_t volume, int32_t finetune) {
    TK_NEED_EDITOR(h);
    int32_t rc = check_slot(*h, slot);
    if (rc != TK_OK) return rc;
    const int32_t len = static_cast<int32_t>(h->mod->snd().GetSample(static_cast<OpenMPT::SAMPLEINDEX>(slot)).nLength);
    rc = check_sample_args(len & ~1, loop_start, loop_length, volume, finetune);
    if (rc != TK_OK) return rc;
    OpenMPT::MODSampleHeader hd;
    fill_header(hd, nullptr, 0, len & ~1, loop_start, loop_length, volume, finetune);
    return guarded_edit([&]() -> int32_t {
        set_props_in(h->mod->snd(), slot, hd);
        if (h->jam) set_props_in(h->jam->snd(), slot, hd);
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_mod_set_initial_tempo(tk_engine *h, int32_t speed, int32_t bpm) {
    TK_NEED_EDITOR(h);
    if (speed < 1 || speed > 31 || bpm < 32 || bpm > 255) return TK_E_RANGE;
    return guarded_edit([&]() -> int32_t {
        for (tk_module *m : {h->mod.get(), h->jam.get()}) {
            if (!m) continue;
            m->snd().Order().SetDefaultSpeed(static_cast<uint32_t>(speed));
            m->snd().Order().SetDefaultTempoInt(static_cast<uint32_t>(bpm));
        }
        h->mod->set_current_speed(speed);
        h->mod->set_current_tempo(bpm);
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_mod_play_pattern(tk_engine *h, int32_t pattern, int32_t row) {
    TK_NEED_EDITOR(h);
    CSoundFile &s = h->mod->snd();
    if (pattern < 0) return guarded_edit([&]() -> int32_t { s.LoopPattern(OpenMPT::PATTERNINDEX_INVALID); return TK_OK; });
    if (pattern >= static_cast<int32_t>(s.Patterns.Size())) return TK_E_RANGE;
    const auto pi = static_cast<OpenMPT::PATTERNINDEX>(pattern);
    if (!s.Patterns.IsValidPat(pi) || row < 0 || row >= static_cast<int32_t>(s.Patterns[pi].GetNumRows())) return TK_E_RANGE;
    return guarded_edit([&]() -> int32_t {
        if (h->ended) {
            h->mod->set_position_order_row(0, 0);
            h->ended = false;
            h->frames_played = 0;
        }
        s.LoopPattern(pi, static_cast<OpenMPT::ROWINDEX>(row));
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_mod_play_note(tk_engine *h, int32_t sample, int32_t note, float volume) {
    TK_NEED_EDITOR(h);
    if (!h->jam) return TK_E_STATE;
    if (sample < 1 || sample > static_cast<int32_t>(h->jam->snd().GetNumSamples()) || note < 1 || note > 36) return TK_E_RANGE;
    const double vol = volume >= 0.0f ? std::min(1.0, static_cast<double>(volume)) : 0.0;
    return guarded_edit([&]() -> int32_t {
        const int32_t voice = h->jam->play_note(sample - 1, 47 + note, vol, 0.0);
        h->jam_frames_left = static_cast<uint32_t>(h->rate) * 10u;
        return voice;
    });
}

TK_EXPORT int32_t tk_mod_stop_note(tk_engine *h, int32_t voice) {
    TK_NEED_EDITOR(h);
    if (!h->jam) return TK_E_STATE;
    if (voice < 0 || voice >= static_cast<int32_t>(OpenMPT::MAX_CHANNELS)) return TK_E_RANGE;
    return guarded_edit([&]() -> int32_t { h->jam->stop_note(voice); return TK_OK; });
}

} // extern "C"
