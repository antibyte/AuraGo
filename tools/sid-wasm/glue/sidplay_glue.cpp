// SPDX-License-Identifier: GPL-2.0-or-later
// sidplay_glue.cpp - sidplay.wasm: the common and sd_sp_* ABI over libsidplayfp 3.1.2 with the reSIDfp builder.
// C++ exceptions never cross the ABI: every export catches (...).
#include <new>
#include <cstring>
#include <cstdio>
#include <string>
#include <vector>
#include "sidplayfp/sidplayfp.h"
#include "sidplayfp/SidTune.h"
#include "sidplayfp/SidTuneInfo.h"
#include "sidplayfp/SidConfig.h"
#include "sidplayfp/SidInfo.h"
#include "builders/residfp-builder/residfp.h"
#include "sidtune/SidTuneBase.h"
#include "sd_abi.h"
#include "sd_common.h"
#include "sd_vfs.h"

#define SP_CYCLES 3000                     // events per sidplayfp::play() call
#define SP_FIFO (SD_MAX_FRAMES + 4096)     // stereo frames
#define SP_MIX 4096
#define SP_IDLE_LIMIT 10000                // play() calls without samples before the song counts as over
#define SP_EXTENSIONS "sid,psid,rsid,mus,str,prg,p00"
#define SP_VERSION "libsidplayfp 3.1.2, libresidfp 1.3.0"

struct sd_handle {
    int32_t rate;
    sidplayfp* engine;
    ReSIDfpBuilder* builder;
    SidTune* tune;
    bool loaded, playing, ended, is_psid, has_kernal, has_basic;
    int32_t subtune;
    int64_t pos, end_frame;
    int32_t model, clock, filter, curve6581, range6581, curve8580, digi, length_ms;
    int32_t mute[SD_MAX_SIDS][3];
    uint8_t kernal[8192];
    uint8_t basic[8192];
    float out[SD_MAX_FRAMES * 2];
    uint8_t regs[SD_MAX_SIDS * SD_REG_BYTES];
    short fifo[SP_FIFO * 2];
    int32_t fifo_len;
    short mix[SP_MIX * 2];
};

static void sp_fill_config(sd_handle* h, SidConfig& cfg)
{
    cfg.frequency = (uint_least32_t)h->rate;
    cfg.samplingMethod = SD_SAMPLING_RESAMPLE ? SidConfig::RESAMPLE_INTERPOLATE : SidConfig::INTERPOLATE;
    cfg.powerOnDelay = 0;
    cfg.sidEmulation = h->builder;
    cfg.defaultC64Model = h->clock == 2 ? SidConfig::NTSC : SidConfig::PAL;
    cfg.forceC64Model = h->clock != 0;
    cfg.defaultSidModel = h->model == 2 ? SidConfig::MOS8580 : SidConfig::MOS6581;
    cfg.forceSidModel = h->model != 0;
    cfg.digiBoost = h->digi != 0;
}

static void sp_apply_curves(sd_handle* h)
{
    h->builder->filter6581Curve(h->curve6581 / 1000.0);
    h->builder->filter6581Range(h->range6581 / 1000.0);
    h->builder->filter8580Curve(h->curve8580 / 1000.0);
}

static void sp_after_start(sd_handle* h)
{
    unsigned int n = h->engine->installedSIDs();
    h->engine->initMixer(true);
    for (unsigned int s = 0; s < n && s < SD_MAX_SIDS; s++) {
        h->engine->filter(s, h->filter != 0);
        for (unsigned int v = 0; v < 3; v++) h->engine->mute(s, v, h->mute[s][v] != 0);   // true mutes (sidemu::voice)
    }
    h->fifo_len = 0;
    h->pos = 0;
    h->ended = false;
    memset(h->regs, 0, sizeof h->regs);
}

static int32_t sp_restart(sd_handle* h)
{
    h->tune->selectSong((unsigned int)h->subtune + 1);
    if (!h->engine->load(h->tune)) { sd_error_set(h->engine->error()); return SD_E_FORMAT; }
    sp_after_start(h);
    return SD_OK;
}

static int32_t sp_reconfigure(sd_handle* h)
{
    SidConfig cfg;
    sp_fill_config(h, cfg);
    if (!h->engine->config(cfg)) { sd_error_set(h->engine->error()); return SD_E_INTERNAL; }
    return h->loaded ? sp_restart(h) : SD_OK;
}

static void sp_unload(sd_handle* h)
{
    if (h->engine) h->engine->load(nullptr);
    delete h->tune;
    h->tune = nullptr;
    h->loaded = false;
    h->playing = false;
}

static void sp_free(sd_handle* h)
{
    sp_unload(h);
    delete h->engine;
    delete h->builder;
    delete h;
}

static void sp_loader(const char* fileName, std::vector<uint8_t>& buffer)
{
    int32_t len = 0;
    const uint8_t* data = sd_vfs_get(fileName, &len);
    if (!data || len <= 0) throw libsidplayfp::loadError("SID file not found");
    buffer.assign(data, data + len);
}

// lowercase base name; tune.sid when empty; .sid appended when there is no dot (SidTuneBase::createNewFileName needs one)
static void sp_name(const char* name, char* out, size_t cap)
{
    const char* b = name ? name : "";
    for (const char* p = b; *p; p++) if (*p == '/' || *p == '\\') b = p + 1;
    size_t n = strlen(b);
    const char* dot = strrchr(b, '.');
    if (n == 0) snprintf(out, cap, "tune.sid");
    else if (n + (dot ? 0 : 4) >= cap) snprintf(out, cap, "tune%s", dot && strlen(dot) + 5 < cap ? dot : ".sid");
    else snprintf(out, cap, dot ? "%s" : "%s.sid", b);
    for (char* p = out; *p; p++) if (*p >= 'A' && *p <= 'Z') *p = (char)(*p - 'A' + 'a');
}

static void sp_companion(const char* fname, char* out, size_t cap)
{
    const char* dot = strrchr(fname, '.');
    int stem = dot ? (int)(dot - fname) : (int)strlen(fname);
    snprintf(out, cap, "%.*s.str", stem, fname);
}

static int32_t sp_fill(sd_handle* h, int32_t want)
{
    int idle = 0;
    while (h->fifo_len < want) {
        int n = h->engine->play(SP_CYCLES);
        if (n < 0) break;                                    // CPU halt or no tune: the song is over
        if (n == 0) { if (++idle > SP_IDLE_LIMIT) break; continue; }
        idle = 0;
        if (n > SP_MIX) n = SP_MIX;
        unsigned int m = h->engine->mix(h->mix, (unsigned int)n);
        int32_t fr = (int32_t)(m / 2);
        if (fr > SP_FIFO - h->fifo_len) fr = SP_FIFO - h->fifo_len;
        memcpy(h->fifo + h->fifo_len * 2, h->mix, sizeof(short) * 2 * (size_t)fr);
        h->fifo_len += fr;
    }
    return h->fifo_len < want ? h->fifo_len : want;
}

static void sp_regs(sd_handle* h)
{
    unsigned int n = h->engine->installedSIDs();
    for (unsigned int s = 0; s < SD_MAX_SIDS; s++) {
        uint8_t* r = h->regs + s * SD_REG_BYTES;
        uint8_t tmp[32];
        if (s < n && h->engine->getSidStatus(s, tmp)) memcpy(r, tmp, 32);
        else memset(r, 0, 32);
        memset(r + 0x19, 0, SD_REG_BYTES - 0x19);
    }
}

extern "C" int32_t sd_engine_id(void) { return SD_ENGINE_SIDPLAY; }

extern "C" sd_handle* sd_create(int32_t rate)
{
    if (rate < SD_MIN_RATE || rate > SD_MAX_RATE) return nullptr;
    sd_handle* h = nullptr;
    try {
        h = new (std::nothrow) sd_handle();
        if (!h) return nullptr;
        h->rate = rate;
        h->filter = 1; h->curve6581 = 500; h->range6581 = 500; h->curve8580 = 500;
        h->engine = new sidplayfp();
        h->builder = new ReSIDfpBuilder("AuraGo");
        h->builder->combinedWaveformsStrength(SidConfig::AVERAGE);
        sp_apply_curves(h);
        SidConfig cfg;
        sp_fill_config(h, cfg);
        if (!h->engine->config(cfg)) { sp_free(h); return nullptr; }
        return h;
    } catch (...) {
        if (h) sp_free(h);
        return nullptr;
    }
}

extern "C" void sd_destroy(sd_handle* h)
{
    if (!h) return;
    try { sp_free(h); } catch (...) {}
}

extern "C" int32_t sd_sp_set_roms(sd_handle* h, const uint8_t* kernal, int32_t kernal_len, const uint8_t* basic, int32_t basic_len)
{
    if (!h) return SD_E_ARG;
    if ((kernal_len != 0 && kernal_len != 8192) || (basic_len != 0 && basic_len != 8192)) return SD_E_ARG;
    if ((kernal_len && !kernal) || (basic_len && !basic)) return SD_E_ARG;
    h->has_kernal = kernal_len == 8192;
    if (h->has_kernal) memcpy(h->kernal, kernal, 8192);
    h->has_basic = basic_len == 8192;
    if (h->has_basic) memcpy(h->basic, basic, 8192);
    return SD_OK;
}

extern "C" int32_t sd_sp_load(sd_handle* h, const uint8_t* data, int32_t len, const uint8_t* companion, int32_t companion_len, const char* name)
{
    if (!h || !data || len <= 0 || companion_len < 0 || (companion_len > 0 && !companion)) return SD_E_ARG;
    if (len > SD_IO_BYTES || companion_len > SD_IO_BYTES) return SD_E_RANGE;
    try {
        char fname[SD_VFS_MAX_NAME], cname[SD_VFS_MAX_NAME];
        sp_unload(h);
        sp_name(name, fname, sizeof fname);
        sd_vfs_clear();
        if (sd_vfs_put(fname, data, len) != SD_OK) return SD_E_NOMEM;
        if (companion_len > 0) {
            sp_companion(fname, cname, sizeof cname);
            if (sd_vfs_put(cname, companion, companion_len) != SD_OK) { sd_vfs_clear(); return SD_E_NOMEM; }
        }
        SidTune* tune = new SidTune(sp_loader, fname, nullptr, true);
        sd_vfs_clear();
        if (!tune->getStatus()) {
            sd_error_set(tune->statusString());
            delete tune;
            return SD_E_FORMAT;
        }
        h->tune = tune;
        h->is_psid = len >= 4 && (memcmp(data, "PSID", 4) == 0 || memcmp(data, "RSID", 4) == 0);
        h->engine->setRoms(h->has_kernal ? h->kernal : nullptr, h->has_basic ? h->basic : nullptr, nullptr);
        const SidTuneInfo* info = tune->getInfo();
        h->subtune = info && info->startSong() > 0 ? (int32_t)info->startSong() - 1 : 0;
        h->loaded = true;   /* sp_restart needs it; every failure below unloads again */
        try {
            if (sp_restart(h) != SD_OK) { sp_unload(h); return SD_E_FORMAT; }
        } catch (...) {
            sp_unload(h);
            sd_vfs_clear();
            return SD_E_INTERNAL;
        }
        h->playing = false;
        sd_error_set("");
        return SD_OK;
    } catch (...) {
        sd_vfs_clear();
        return SD_E_INTERNAL;
    }
}

extern "C" int32_t sd_render(sd_handle* h, int32_t frames)
{
    if (!h || frames < 1 || frames > SD_MAX_FRAMES) return SD_E_ARG;
    try {
        if (!h->loaded || !h->playing || h->ended) {
            memset(h->out, 0, sizeof(float) * 2 * (size_t)frames);
            if (h->loaded) sp_regs(h);
            /* a short count is only for LENGTH_MS; a natural end (halt, idle limit) keeps returning silence */
            return h->ended && h->end_frame > 0 && h->pos >= h->end_frame ? 0 : frames;
        }
        int32_t want = frames;
        if (h->end_frame > 0) {
            int64_t left = h->end_frame - h->pos;
            if (left < want) want = left < 0 ? 0 : (int32_t)left;
        }
        int32_t got = sp_fill(h, want);
        for (int32_t i = 0; i < got * 2; i++) h->out[i] = h->fifo[i] / 32768.0f;
        if (got < frames) memset(h->out + got * 2, 0, sizeof(float) * 2 * (size_t)(frames - got));
        memmove(h->fifo, h->fifo + got * 2, sizeof(short) * 2 * (size_t)(h->fifo_len - got));
        h->fifo_len -= got;
        h->pos += got;
        if ((h->end_frame > 0 && h->pos >= h->end_frame) || got < want) h->ended = true;
        sp_regs(h);
        return got < want ? frames : got;   /* natural end: the rest is zero-filled, the full count returned */
    } catch (...) {
        return SD_E_INTERNAL;
    }
}

extern "C" float* sd_out_ptr(sd_handle* h) { return h ? h->out : nullptr; }
extern "C" uint8_t* sd_regs_ptr(sd_handle* h) { return h ? h->regs : nullptr; }
extern "C" int32_t sd_is_ended(sd_handle* h) { return h ? (h->ended ? 1 : 0) : SD_E_ARG; }

extern "C" int32_t sd_set_playing(sd_handle* h, int32_t playing)
{
    if (!h) return SD_E_ARG;
    try {
        if (!playing) { h->playing = false; return SD_OK; }
        if (!h->loaded) return SD_E_STATE;
        if (h->ended) { int32_t rc = sp_restart(h); if (rc != SD_OK) return rc; }
        h->playing = true;
        return SD_OK;
    } catch (...) { return SD_E_INTERNAL; }
}

extern "C" int32_t sd_select_subtune(sd_handle* h, int32_t subtune)
{
    if (!h) return SD_E_ARG;
    try {
        if (!h->loaded) return SD_E_STATE;
        if (subtune < 0 || subtune >= (int32_t)h->tune->getInfo()->songs()) return SD_E_RANGE;
        h->subtune = subtune;
        return sp_restart(h);
    } catch (...) { return SD_E_INTERNAL; }
}

extern "C" int32_t sd_get_info(sd_handle* h, int32_t key)
{
    if (!h || !h->loaded) return SD_CTL_INVALID;
    try {
        const SidTuneInfo* ti = h->tune->getInfo();
        if (!ti) return SD_CTL_INVALID;
        switch (key) {
        case SD_INFO_SUBTUNES: return (int32_t)ti->songs();
        case SD_INFO_START_SUBTUNE: return ti->startSong() > 0 ? (int32_t)ti->startSong() - 1 : 0;
        case SD_INFO_SUBTUNE: return h->subtune;
        case SD_INFO_SIDS: return ti->sidChips();
        case SD_INFO_LOAD_ADDR: return ti->loadAddr();
        case SD_INFO_INIT_ADDR: return ti->initAddr();
        case SD_INFO_PLAY_ADDR: return ti->playAddr();
        case SD_INFO_CLOCK: return (int32_t)ti->clockSpeed();
        case SD_INFO_MODEL1: return (int32_t)ti->sidModel(0);
        case SD_INFO_MODEL2: return (int32_t)ti->sidModel(1);
        case SD_INFO_MODEL3: return (int32_t)ti->sidModel(2);
        case SD_INFO_SID2_ADDR: return ti->sidChipBase(1);
        case SD_INFO_SID3_ADDR: return ti->sidChipBase(2);
        case SD_INFO_COMPAT: return (int32_t)ti->compatibility();
        case SD_INFO_SPEED: return ti->songSpeed();
        case SD_INFO_POSITION_MS: return (int32_t)(h->pos * 1000 / h->rate);
        case SD_INFO_EFF_CLOCK: return h->clock ? h->clock : (ti->clockSpeed() == SidTuneInfo::CLOCK_NTSC ? 2 : 1);
        case SD_INFO_EFF_MODEL: return h->engine->info().sidModel(0) == SidTuneInfo::SIDMODEL_8580 ? 2 : 1;
        default: return SD_CTL_INVALID;
        }
    } catch (...) { return SD_CTL_INVALID; }
}

extern "C" int32_t sd_get_string(sd_handle* h, int32_t key)
{
    try {
        if (key == SD_STR_EXTENSIONS) return sd_io_str(SP_EXTENSIONS);
        if (key == SD_STR_VERSION) return sd_io_str(SP_VERSION);
        if (!h || key < SD_STR_TITLE || key > SD_STR_VERSION) return SD_E_ARG;
        if (key == SD_STR_ERROR) return sd_io_str(sd_error_get());
        if (!h->loaded) return SD_E_STATE;
        const SidTuneInfo* ti = h->tune->getInfo();
        switch (key) {
        case SD_STR_TITLE: case SD_STR_AUTHOR: case SD_STR_RELEASED: {
            unsigned int i = (unsigned int)(key - SD_STR_TITLE);
            return sd_io_latin1(i < ti->numberOfInfoStrings() ? ti->infoString(i) : "", SD_IO_BYTES);
        }
        case SD_STR_FORMAT: return sd_io_str(ti->formatString());
        case SD_STR_MD5: {
            if (!h->is_psid) return SD_E_UNSUPPORTED;
            char md5[SidTune::MD5_LENGTH + 1];
            const char* m = h->tune->createMD5New(md5);
            return m ? sd_io_str(m) : SD_E_INTERNAL;
        }
        case SD_STR_COMMENT: {
            std::string all;
            for (unsigned int i = 0; i < ti->numberOfCommentStrings(); i++) { if (i) all += '\n'; all += ti->commentString(i); }
            return sd_io_latin1(all.c_str(), SD_IO_BYTES);
        }
        default: return SD_E_ARG;
        }
    } catch (...) { return SD_E_INTERNAL; }
}

extern "C" int32_t sd_set_ctl(sd_handle* h, int32_t ctl, int32_t value)
{
    if (!h) return SD_E_ARG;
    try {
        switch (ctl) {
        case SD_CTL_MODEL: case SD_CTL_CLOCK: {
            if (value < 0 || value > 2) return SD_E_RANGE;
            int32_t* slot = ctl == SD_CTL_MODEL ? &h->model : &h->clock;
            if (*slot == value) return SD_OK;
            *slot = value;
            return sp_reconfigure(h);
        }
        case SD_CTL_DIGI_BOOST:
            if (value < 0 || value > 1) return SD_E_RANGE;
            if (h->digi == value) return SD_OK;
            h->digi = value;
            return sp_reconfigure(h);
        case SD_CTL_FILTER:
            if (value < 0 || value > 1) return SD_E_RANGE;
            h->filter = value;
            if (h->loaded)
                for (unsigned int s = 0; s < h->engine->installedSIDs() && s < SD_MAX_SIDS; s++) h->engine->filter(s, value != 0);
            return SD_OK;
        case SD_CTL_CURVE_6581: case SD_CTL_RANGE_6581: case SD_CTL_CURVE_8580:
            if (value < 0 || value > 1000) return SD_E_RANGE;
            if (ctl == SD_CTL_CURVE_6581) h->curve6581 = value;
            else if (ctl == SD_CTL_RANGE_6581) h->range6581 = value;
            else h->curve8580 = value;
            sp_apply_curves(h);
            return SD_OK;
        case SD_CTL_LENGTH_MS:
            if (value < 0 || value > SD_MAX_MS) return SD_E_RANGE;
            h->length_ms = value;
            h->end_frame = (int64_t)value * h->rate / 1000;
            h->pos = 0;
            h->ended = false;
            return SD_OK;
        default: return SD_E_UNSUPPORTED;
        }
    } catch (...) { return SD_E_INTERNAL; }
}

extern "C" int32_t sd_get_ctl(sd_handle* h, int32_t ctl)
{
    if (!h) return SD_CTL_INVALID;
    switch (ctl) {
    case SD_CTL_MODEL: return h->model;
    case SD_CTL_CLOCK: return h->clock;
    case SD_CTL_FILTER: return h->filter;
    case SD_CTL_CURVE_6581: return h->curve6581;
    case SD_CTL_RANGE_6581: return h->range6581;
    case SD_CTL_CURVE_8580: return h->curve8580;
    case SD_CTL_DIGI_BOOST: return h->digi;
    case SD_CTL_LENGTH_MS: return h->length_ms;
    default: return SD_CTL_INVALID;
    }
}

extern "C" int32_t sd_set_voice_mute(sd_handle* h, int32_t sid, int32_t voice, int32_t mute)
{
    if (!h) return SD_E_ARG;
    if (sid < 0 || sid >= SD_MAX_SIDS || voice < 0 || voice > 2) return SD_E_RANGE;
    try {
        h->mute[sid][voice] = mute ? 1 : 0;
        if (h->loaded && (unsigned int)sid < h->engine->installedSIDs()) h->engine->mute((unsigned int)sid, (unsigned int)voice, mute != 0);
        return SD_OK;
    } catch (...) { return SD_E_INTERNAL; }
}
