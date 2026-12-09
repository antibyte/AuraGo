/* SPDX-License-Identifier: GPL-2.0-only */
/* goat_glue.c - goat.wasm: the common and sd_gt_* ABI (except sd_gt_export) over the GoatTracker 2.77 core.
 * playroutine() runs every clock/framerate cycles; after each call all 25 sidreg[] bytes are written in
 * sid_getorder() order with SIDWRITEDELAY cycles after each write (gsid.cpp), then the rest is clocked. */
#include "goattrk2.h"
#include "sd_abi.h"
#include "sd_common.h"
#include "sd_vfs.h"
#include "sd_residfp.h"
#include "goat_check.h"

#define GT_PAL_CLOCK  985248
#define GT_NTSC_CLOCK 1022727
#define GT_CHUNK      2000
#define GT_FIFO       (SD_MAX_FRAMES + 2048)
#define GT_SCRATCH    1024
#define GT_VERSION    "GoatTracker 2.77, libresidfp 1.3.0"

extern int songinit;
extern int psnum;
extern int startpattpos;
extern unsigned char filterptr;

static const unsigned char sidorder[NUMSIDREGS] = {
    0x15,0x16,0x18,0x17, 0x05,0x06,0x02,0x03,0x00,0x01,0x04,
    0x0c,0x0d,0x09,0x0a,0x07,0x08,0x0b, 0x13,0x14,0x10,0x11,0x0e,0x0f,0x12 };
static const unsigned char altsidorder[NUMSIDREGS] = {
    0x15,0x16,0x18,0x17, 0x04,0x00,0x01,0x02,0x03,0x05,0x06,
    0x0b,0x07,0x08,0x09,0x0a,0x0c,0x0d, 0x12,0x0e,0x0f,0x10,0x11,0x13,0x14 };

struct sd_handle {
    int32_t rate;
    sd_rf* rf;
    float out[SD_MAX_FRAMES * 2];
    uint8_t regs[SD_MAX_SIDS * SD_REG_BYTES];
    int32_t state[SD_GT_STATE_INTS];
    short fifo[GT_FIFO];
    int32_t fifo_len;
    short scratch[GT_SCRATCH];
    int64_t until_frame;   /* cycles left before the next playroutine() */
    int64_t frame_acc;     /* fractional cycle accumulator, units of 1/framerate cycles */
    int32_t subtune;
    int32_t ended;
    int64_t pos;           /* frames rendered while playing, since the play start */
    int64_t end_frame;     /* 0 = endless */
    int32_t mute[3];
    char ident[5];
    int32_t loaded;        /* a song was loaded or built through the setters; sd_get_info needs it */
    int32_t model, clock, filter, curve6581, range6581, curve8580, length_ms;
};

static sd_handle* g_live = NULL;

static int32_t gt_clock_hz(sd_handle* h) { return h->clock == 2 ? GT_NTSC_CLOCK : GT_PAL_CLOCK; }
static int32_t gt_framerate(sd_handle* h) { int32_t base = h->clock == 2 ? 60 : 50; return multiplier ? base * (int32_t)multiplier : base / 2; }
static int gt_playing(void) { return songinit != PLAY_STOPPED && songinit != PLAY_STOP; }
static int gt_empty(int sub) { return !songlen[sub][0] || !songlen[sub][1] || !songlen[sub][2]; }

static void gt_write_reg(sd_handle* h, int reg, unsigned char value)
{
    unsigned char v = value;
    h->regs[reg] = value;
    if ((reg == 0x04 || reg == 0x0b || reg == 0x12) && h->mute[reg / 7]) v &= 0x0e;
    if (reg == 0x17 && !h->filter) v &= 0xf0;
    sd_rf_write(h->rf, reg, v);
}

static void gt_clock(sd_handle* h, int32_t cycles)
{
    int32_t n = sd_rf_clock(h->rf, cycles, h->scratch);
    if (n > GT_FIFO - h->fifo_len) n = GT_FIFO - h->fifo_len;
    if (n > 0) { memcpy(h->fifo + h->fifo_len, h->scratch, sizeof(short) * (size_t)n); h->fifo_len += n; }
}

static void gt_frame(sd_handle* h)
{
    const unsigned char* order = adparam >= 0xf000 ? altsidorder : sidorder;
    int32_t fr = gt_framerate(h);
    int64_t fc;
    int i;
    playroutine();
    for (i = 0; i < NUMSIDREGS; i++) {
        gt_write_reg(h, order[i], sidreg[order[i]]);
        gt_clock(h, SIDWRITEDELAY);
    }
    h->frame_acc += gt_clock_hz(h);
    fc = h->frame_acc / fr;
    h->frame_acc -= fc * fr;
    h->until_frame += fc - NUMSIDREGS * SIDWRITEDELAY;
}

static void gt_fill(sd_handle* h, int32_t frames)
{
    while (h->fifo_len < frames) {
        int32_t step;
        if (h->until_frame <= 0) { gt_frame(h); continue; }
        step = h->until_frame > GT_CHUNK ? GT_CHUNK : (int32_t)h->until_frame;
        gt_clock(h, step);
        h->until_frame -= step;
    }
}

/* writes n of the next frames as stereo floats, zero-fills the rest, drops frames samples from the fifo */
static void gt_take(sd_handle* h, int32_t frames, int32_t n)
{
    int32_t i;
    for (i = 0; i < frames; i++) {
        float v = i < n ? h->fifo[i] / 32768.0f : 0.0f;
        h->out[2 * i] = v;
        h->out[2 * i + 1] = v;
    }
    memmove(h->fifo, h->fifo + frames, sizeof(short) * (size_t)(h->fifo_len - frames));
    h->fifo_len -= frames;
}

static void gt_state(sd_handle* h)
{
    int32_t* s = h->state;
    unsigned t = chn[0].tempo;
    int c;
    s[0] = gt_playing();
    s[1] = h->subtune;
    s[2] = filterptr;
    s[3] = t >= 2 ? (int32_t)t + 1 : (int32_t)t;
    for (c = 0; c < MAX_CHN; c++) {
        CHN* cp = &chn[c];
        int32_t* v = s + 4 + 6 * c;
        int len = songlen[psnum][c];
        int sp = cp->songptr;
        int plen = pattlen[cp->pattnum];
        int order = sp > 0 ? sp - 1 : 0;
        int row;
        if (sp > 0 && songorder[psnum][c][sp - 1] >= REPEAT && songorder[psnum][c][sp - 1] < TRANSDOWN) order = sp;
        if (order >= len) order = len > 0 ? len - 1 : 0;
        row = cp->pattptr == 0x7fffffff ? plen - 1 : (int)(cp->pattptr / 4) - 1;
        if (row >= plen) row = plen - 1;
        if (row < 0) row = 0;
        v[0] = order; v[1] = cp->pattnum; v[2] = row;
        v[3] = cp->ptr[WTBL]; v[4] = cp->ptr[PTBL]; v[5] = cp->instr;
    }
}

static void gt_reset_play(void) { initchannels(); songinit = PLAY_STOP; playroutine(); }
static void gt_reset_counters(sd_handle* h) { h->pos = 0; h->ended = 0; }
static void gt_start(sd_handle* h) { gt_reset_counters(h); h->until_frame = 0; h->frame_acc = 0; }

int32_t sd_engine_id(void) { return SD_ENGINE_GOAT; }

sd_handle* sd_create(int32_t rate)
{
    sd_handle* h;
    if (rate < SD_MIN_RATE || rate > SD_MAX_RATE || g_live) return NULL;
    h = (sd_handle*)calloc(1, sizeof *h);
    if (!h) return NULL;
    h->rate = rate;
    h->model = 1; h->clock = 1; h->filter = 1;
    h->curve6581 = 500; h->range6581 = 500; h->curve8580 = 500;
    multiplier = 1; adparam = 0x0f00; finevibrato = 1; optimizepulse = 1; optimizerealtime = 1; sidmodel = 0; ntsc = 0;
    h->rf = sd_rf_create(GT_PAL_CLOCK, rate);
    if (!h->rf) { free(h); return NULL; }
    sd_rf_set_curves(h->rf, 500, 500, 500);
    memset(sidreg, 0, sizeof sidreg);
    clearsong(1, 1, 1, 1, 1);
    gt_reset_play();
    memcpy(h->ident, "GTS5", 5);
    gt_state(h);
    g_live = h;
    return h;
}

void sd_destroy(sd_handle* h)
{
    if (!h) return;
    if (h == g_live) g_live = NULL;
    sd_rf_destroy(h->rf);
    sd_vfs_clear();
    free(h);
}

int32_t sd_render(sd_handle* h, int32_t frames)
{
    int32_t n = frames;
    if (!h || frames < 1 || frames > SD_MAX_FRAMES) return SD_E_ARG;
    if (h->ended) {
        memset(h->out, 0, sizeof(float) * 2 * (size_t)frames);
        gt_state(h);
        return 0;
    }
    gt_fill(h, frames);
    if (gt_playing() && h->end_frame > 0) {
        int64_t left = h->end_frame - h->pos;
        if (left < n) n = left < 0 ? 0 : (int32_t)left;
    }
    gt_take(h, frames, n);
    if (gt_playing()) {
        h->pos += n;
        if (h->end_frame > 0 && h->pos >= h->end_frame) { h->ended = 1; stopsong(); }
    }
    gt_state(h);
    return n;
}

float* sd_out_ptr(sd_handle* h) { return h ? h->out : NULL; }
uint8_t* sd_regs_ptr(sd_handle* h) { return h ? h->regs : NULL; }
const int32_t* sd_gt_state_ptr(sd_handle* h) { return h ? h->state : NULL; }
int32_t sd_is_ended(sd_handle* h) { return h ? h->ended : SD_E_ARG; }

int32_t sd_gt_play_song(sd_handle* h, int32_t subtune, int32_t order, int32_t row)
{
    int c;
    if (!h) return SD_E_ARG;
    if (subtune < 0 || subtune >= MAX_SONGS || order < -1 || order >= MAX_SONGLEN || row < 0 || row >= MAX_PATTROWS) return SD_E_RANGE;
    countpatternlengths();
    if (gt_empty(subtune)) return SD_E_STATE;
    h->subtune = subtune;
    for (c = 0; c < MAX_CHN; c++) {
        esend[c] = 0;
        espos[c] = order < 0 ? 0 : (order < songlen[subtune][c] ? order : songlen[subtune][c] - 1);
    }
    if (order < 0) initsong(subtune, PLAY_BEGINNING);
    else initsongpos(subtune, PLAY_POS, row);
    gt_start(h);
    return SD_OK;
}

int32_t sd_gt_play_patterns(sd_handle* h, int32_t subtune, int32_t p0, int32_t p1, int32_t p2, int32_t row)
{
    int c;
    if (!h) return SD_E_ARG;
    if (subtune < 0 || subtune >= MAX_SONGS || p0 < 0 || p0 >= MAX_PATT || p1 < 0 || p1 >= MAX_PATT || p2 < 0 || p2 >= MAX_PATT
        || row < 0 || row >= MAX_PATTROWS) return SD_E_RANGE;
    countpatternlengths();
    if (gt_empty(subtune)) return SD_E_STATE;
    for (c = 0; c < MAX_CHN; c++) { esend[c] = 0; espos[c] = 0; }
    epnum[0] = p0; epnum[1] = p1; epnum[2] = p2;
    h->subtune = subtune;
    initsongpos(subtune, PLAY_PATTERN, row);
    gt_start(h);
    return SD_OK;
}

int32_t sd_set_playing(sd_handle* h, int32_t playing)
{
    if (!h) return SD_E_ARG;
    if (!playing) { stopsong(); return SD_OK; }
    if (!gt_playing() || h->ended) return sd_gt_play_song(h, h->subtune, -1, 0);
    return SD_OK;
}

int32_t sd_select_subtune(sd_handle* h, int32_t subtune)
{
    if (!h) return SD_E_ARG;
    if (subtune < 0 || subtune >= MAX_SONGS) return SD_E_RANGE;
    stopsong();
    h->subtune = subtune;
    gt_reset_counters(h);
    gt_state(h);
    return SD_OK;
}

int32_t sd_gt_jam(sd_handle* h, int32_t voice, int32_t note, int32_t ins)
{
    if (!h) return SD_E_ARG;
    if (voice < 0 || voice >= MAX_CHN || note < FIRSTNOTE || note > LASTNOTE || ins < 0 || ins >= MAX_INSTR) return SD_E_RANGE;
    playtestnote(note, ins, voice);
    return SD_OK;
}

int32_t sd_gt_release(sd_handle* h, int32_t voice)
{
    if (!h) return SD_E_ARG;
    if (voice < 0 || voice >= MAX_CHN) return SD_E_RANGE;
    releasenote(voice);
    return SD_OK;
}

/* Steps playroutine() without audio until every voice has taken its LOOPSONG jump once. */
int32_t sd_gt_pass_ms(sd_handle* h, int32_t subtune)
{
    int wrapped[MAX_CHN] = { 0, 0, 0 }, pending[MAX_CHN];
    int64_t frames = 0, cap, ms;
    int32_t fr;
    int c;
    if (!h) return SD_E_ARG;
    if (subtune < 0 || subtune >= MAX_SONGS) return SD_E_RANGE;
    countpatternlengths();
    if (gt_empty(subtune)) return SD_E_STATE;
    fr = gt_framerate(h);
    cap = (int64_t)fr * (SD_MAX_MS / 1000);
    for (c = 0; c < MAX_CHN; c++) { espos[c] = 0; esend[c] = 0; }
    h->subtune = subtune;
    initsong(subtune, PLAY_BEGINNING);
    playroutine();                                   /* frame 0: song init */
    while (frames < cap && gt_playing()) {
        for (c = 0; c < MAX_CHN; c++)
            pending[c] = chn[c].pattptr == 0x7fffffff && songorder[subtune][c][chn[c].songptr] == LOOPSONG;
        playroutine();
        frames++;
        for (c = 0; c < MAX_CHN; c++) if (pending[c] && chn[c].pattptr != 0x7fffffff) wrapped[c] = 1;
        if (wrapped[0] && wrapped[1] && wrapped[2]) break;
    }
    stopsong();
    playroutine();
    gt_reset_counters(h);
    ms = frames * 1000 / fr;
    return (int32_t)(ms > SD_MAX_MS ? SD_MAX_MS : ms);
}

int32_t sd_get_info(sd_handle* h, int32_t key)
{
    if (!h || !h->loaded) return SD_CTL_INVALID;
    switch (key) {
    case SD_INFO_SUBTUNES: return gt_subtune_count();
    case SD_INFO_START_SUBTUNE: return 0;
    case SD_INFO_SUBTUNE: return h->subtune;
    case SD_INFO_SIDS: return 1;
    case SD_INFO_LOAD_ADDR: case SD_INFO_INIT_ADDR: case SD_INFO_PLAY_ADDR: case SD_INFO_MODEL2: case SD_INFO_MODEL3:
    case SD_INFO_SID2_ADDR: case SD_INFO_SID3_ADDR: case SD_INFO_COMPAT: case SD_INFO_SPEED: return 0;
    case SD_INFO_CLOCK: case SD_INFO_EFF_CLOCK: return h->clock;
    case SD_INFO_MODEL1: case SD_INFO_EFF_MODEL: return h->model;
    case SD_INFO_POSITION_MS: return (int32_t)(h->pos * 1000 / h->rate);
    default: return SD_CTL_INVALID;
    }
}

int32_t sd_get_string(sd_handle* h, int32_t key)
{
    if (key == SD_STR_EXTENSIONS) return sd_io_str("sng");
    if (key == SD_STR_VERSION) return sd_io_str(GT_VERSION);
    if (!h) return SD_E_ARG;
    switch (key) {
    case SD_STR_TITLE: return sd_io_latin1(songname, MAX_STR);
    case SD_STR_AUTHOR: return sd_io_latin1(authorname, MAX_STR);
    case SD_STR_RELEASED: return sd_io_latin1(copyrightname, MAX_STR);
    case SD_STR_FORMAT: return sd_io_str(h->ident);
    case SD_STR_ERROR: return sd_io_str(sd_error_get());
    case SD_STR_MD5: case SD_STR_COMMENT: return SD_E_UNSUPPORTED;
    default: return SD_E_ARG;
    }
}

int32_t sd_set_ctl(sd_handle* h, int32_t ctl, int32_t value)
{
    if (!h) return SD_E_ARG;
    switch (ctl) {
    case SD_CTL_MODEL:
        if (value < 1 || value > 2) return SD_E_RANGE;
        h->model = value; sidmodel = value == 2;
        sd_rf_set_model(h->rf, value == 2);
        return SD_OK;
    case SD_CTL_CLOCK:
        if (value < 1 || value > 2) return SD_E_RANGE;
        h->clock = value; ntsc = value == 2; h->frame_acc = 0;
        sd_rf_set_clock(h->rf, gt_clock_hz(h));
        return SD_OK;
    case SD_CTL_FILTER:
        if (value < 0 || value > 1) return SD_E_RANGE;
        h->filter = value;
        gt_write_reg(h, 0x17, h->regs[0x17]);
        return SD_OK;
    case SD_CTL_CURVE_6581: case SD_CTL_RANGE_6581: case SD_CTL_CURVE_8580:
        if (value < 0 || value > 1000) return SD_E_RANGE;
        if (ctl == SD_CTL_CURVE_6581) h->curve6581 = value;
        else if (ctl == SD_CTL_RANGE_6581) h->range6581 = value;
        else h->curve8580 = value;
        sd_rf_set_curves(h->rf, h->curve6581, h->range6581, h->curve8580);
        return SD_OK;
    case SD_CTL_LENGTH_MS:
        if (value < 0 || value > SD_MAX_MS) return SD_E_RANGE;
        h->length_ms = value;
        h->end_frame = (int64_t)value * h->rate / 1000;
        gt_reset_counters(h);
        return SD_OK;
    case SD_CTL_GT_MULTIPLIER:
        if (value < 0 || value > 16) return SD_E_RANGE;
        multiplier = (unsigned)value; h->frame_acc = 0;
        return SD_OK;
    case SD_CTL_GT_ADPARAM:
        if (value < 0 || value > 0xffff) return SD_E_RANGE;
        adparam = (unsigned)value;
        return SD_OK;
    case SD_CTL_GT_FINEVIB: case SD_CTL_GT_OPT_PULSE: case SD_CTL_GT_OPT_REALTIME:
        if (value < 0 || value > 1) return SD_E_RANGE;
        if (ctl == SD_CTL_GT_FINEVIB) finevibrato = (unsigned)value;
        else if (ctl == SD_CTL_GT_OPT_PULSE) optimizepulse = (unsigned)value;
        else optimizerealtime = (unsigned)value;
        return SD_OK;
    default: return SD_E_UNSUPPORTED;
    }
}

int32_t sd_get_ctl(sd_handle* h, int32_t ctl)
{
    if (!h) return SD_CTL_INVALID;
    switch (ctl) {
    case SD_CTL_MODEL: return h->model;
    case SD_CTL_CLOCK: return h->clock;
    case SD_CTL_FILTER: return h->filter;
    case SD_CTL_CURVE_6581: return h->curve6581;
    case SD_CTL_RANGE_6581: return h->range6581;
    case SD_CTL_CURVE_8580: return h->curve8580;
    case SD_CTL_LENGTH_MS: return h->length_ms;
    case SD_CTL_GT_MULTIPLIER: return (int32_t)multiplier;
    case SD_CTL_GT_ADPARAM: return (int32_t)adparam;
    case SD_CTL_GT_FINEVIB: return (int32_t)finevibrato;
    case SD_CTL_GT_OPT_PULSE: return (int32_t)optimizepulse;
    case SD_CTL_GT_OPT_REALTIME: return (int32_t)optimizerealtime;
    default: return SD_CTL_INVALID;
    }
}

int32_t sd_set_voice_mute(sd_handle* h, int32_t sid, int32_t voice, int32_t mute)
{
    if (!h) return SD_E_ARG;
    if (sid != 0 || voice < 0 || voice > 2) return SD_E_RANGE;
    h->mute[voice] = mute ? 1 : 0;
    gt_write_reg(h, 4 + 7 * voice, h->regs[4 + 7 * voice]);
    return SD_OK;
}

int32_t sd_gt_load(sd_handle* h, const uint8_t* data, int32_t len)
{
    int32_t rc;
    if (!h) return SD_E_ARG;
    stopsong();
    rc = gt_load_bytes(data, len, h->ident);
    gt_reset_play();
    gt_reset_counters(h);
    if (rc == SD_OK) { h->subtune = 0; h->loaded = 1; }
    gt_state(h);
    return rc;
}

int32_t sd_gt_save(sd_handle* h)
{
    const uint8_t* data;
    int32_t len = 0;
    if (!h) return SD_E_ARG;
    sd_vfs_remove("song.sng");
    strcpy(songfilename, "song.sng");
    if (!savesong()) return SD_E_INTERNAL;
    data = sd_vfs_get("song.sng", &len);
    if (!data) return SD_E_INTERNAL;
    len = sd_io_set(data, len);
    sd_vfs_remove("song.sng");
    return len;
}

int32_t sd_gt_set_cell(sd_handle* h, int32_t pat, int32_t row, int32_t note, int32_t ins, int32_t cmd, int32_t data)
{
    if (!h) return SD_E_ARG;
    if (pat < 0 || pat >= MAX_PATT || row < 0 || row >= pattlen[pat] || data < 0 || data > 255
        || gt_row_check(note, ins, cmd)) return SD_E_RANGE;   /* same note/instr/cmd rule as the .sng checker */
    h->loaded = 1;
    pattern[pat][row * 4] = (unsigned char)note;
    pattern[pat][row * 4 + 1] = (unsigned char)ins;
    pattern[pat][row * 4 + 2] = (unsigned char)cmd;
    pattern[pat][row * 4 + 3] = (unsigned char)data;
    return SD_OK;
}

int32_t sd_gt_set_order(sd_handle* h, int32_t subtune, int32_t voice, const uint8_t* list, int32_t len, int32_t restart)
{
    int32_t i;
    if (!h || (len > 0 && !list)) return SD_E_ARG;
    if (subtune < 0 || subtune >= MAX_SONGS || voice < 0 || voice >= MAX_CHN || len < 0 || len > MAX_SONGLEN) return SD_E_RANGE;
    if (len == 0 ? restart != 0 : (restart < 0 || restart >= len)) return SD_E_RANGE;
    for (i = 0; i < len; i++) if (list[i] == LOOPSONG) return SD_E_ARG;
    if (gt_order_check(list, len, restart)) return SD_E_RANGE;   /* TRANS/REPEAT prefixes + pattern < MAX_PATT, see goat_check.c */
    h->loaded = 1;
    memset(songorder[subtune][voice], 0, MAX_SONGLEN + 2);
    if (len) memcpy(songorder[subtune][voice], list, (size_t)len);
    songorder[subtune][voice][len] = LOOPSONG;
    songorder[subtune][voice][len + 1] = (unsigned char)restart;
    countpatternlengths();
    return SD_OK;
}

int32_t sd_gt_set_instr(sd_handle* h, int32_t slot, const uint8_t* rec, int32_t len)
{
    if (!h || !rec) return SD_E_ARG;
    if (slot < 1 || slot >= MAX_INSTR) return SD_E_RANGE;
    if (len != 25) return SD_E_ARG;
    h->loaded = 1;
    instr[slot].ad = rec[0]; instr[slot].sr = rec[1];
    instr[slot].ptr[WTBL] = rec[2]; instr[slot].ptr[PTBL] = rec[3]; instr[slot].ptr[FTBL] = rec[4]; instr[slot].ptr[STBL] = rec[5];
    instr[slot].vibdelay = rec[6]; instr[slot].gatetimer = rec[7]; instr[slot].firstwave = rec[8];
    memcpy(instr[slot].name, rec + 9, MAX_INSTRNAMELEN);
    return SD_OK;
}

int32_t sd_gt_set_table(sd_handle* h, int32_t table, int32_t index, int32_t left, int32_t right)
{
    if (!h) return SD_E_ARG;
    if (table < 0 || table >= MAX_TABLES || index < 0 || index >= MAX_TABLELEN || left < 0 || left > 255 || right < 0 || right > 255) return SD_E_RANGE;
    h->loaded = 1;
    ltable[table][index] = (unsigned char)left;
    rtable[table][index] = (unsigned char)right;
    return SD_OK;
}
