/* SPDX-License-Identifier: GPL-2.0-only */
/* goatexport_glue.c - goatexport.wasm (licence decision L1): handle, load, controls, strings and sd_gt_export
 * over relocator() (greloc.c with -DGT2RELOC). greloc.c and src/asm/*.c are compiled with -Dexit=sd_gt_exit;
 * sd_gt_exit longjmps back into sd_gt_export (-sSUPPORT_LONGJMP=wasm). With SD_GT_SJLJ=0 it calls exit(),
 * which reaches proc_exit and the JS shim's SdError(EXIT). */
#include <setjmp.h>
#include "goattrk2.h"
#include "sd_abi.h"
#include "sd_common.h"
#include "sd_vfs.h"
#include "goat_check.h"
#include "sd_players.h"

#ifndef SD_GT_SJLJ
#define SD_GT_SJLJ 1
#endif
#define GX_VERSION "GoatTracker 2.77 relocator"

extern char packedsongname[MAX_PATHNAME];
extern FILE *STDOUT, *STDERR;

struct sd_handle { int32_t model; int32_t clock; int32_t loaded; int32_t poisoned; char ident[5]; };

static sd_handle* g_live = NULL;
static volatile int g_exited = 0;
static volatile int g_exit_code = 0;
#if SD_GT_SJLJ
static jmp_buf g_jmp;
static volatile int g_jmp_armed = 0;
#endif

_Noreturn void sd_gt_exit(int code)
{
    g_exited = 1;
    g_exit_code = code;
#if SD_GT_SJLJ
    if (g_jmp_armed) longjmp(g_jmp, 1);
#endif
    exit(code);
}

int32_t sd_engine_id(void) { return SD_ENGINE_GOATEXPORT; }

sd_handle* sd_create(int32_t rate)
{
    sd_handle* h;
    if (rate < SD_MIN_RATE || rate > SD_MAX_RATE || g_live) return NULL;
    h = (sd_handle*)calloc(1, sizeof *h);
    if (!h) return NULL;
    h->model = 1; h->clock = 1;
    multiplier = 1; adparam = 0x0f00; finevibrato = 1; optimizepulse = 1; optimizerealtime = 1; sidmodel = 0; ntsc = 0;
    clearsong(1, 1, 1, 1, 1);
    memcpy(h->ident, "GTS5", 5);
    g_live = h;
    return h;
}

void sd_destroy(sd_handle* h)
{
    if (!h) return;
    if (h == g_live) g_live = NULL;
    sd_vfs_clear();
    free(h);
}

int32_t sd_gt_load(sd_handle* h, const uint8_t* data, int32_t len)
{
    int32_t rc;
    if (!h) return SD_E_ARG;
    if (h->poisoned) return SD_E_STATE;   /* an exit trap left the relocator globals half-run */
    rc = gt_load_bytes(data, len, h->ident);
    if (rc == SD_OK) h->loaded = 1;
    return rc;
}

int32_t sd_gt_export(sd_handle* h, int32_t format, int32_t player_addr, int32_t zero_page, int32_t options)
{
    const uint8_t* out;
    int32_t len = 0, rc;
    char* errbuf = NULL;
    size_t errlen = 0;
    if (!h) return SD_E_ARG;
    if (format != SD_GT_FORMAT_SID && format != SD_GT_FORMAT_PRG) return SD_E_RANGE;
    if (player_addr < 0 || player_addr > 0xff00 || (player_addr & 0xff)) return SD_E_RANGE;
    if (zero_page < 0x02 || zero_page > 0xfe) return SD_E_RANGE;
    if (options & ~0x3f8) return SD_E_RANGE;
    if (!h->loaded || h->poisoned) return SD_E_STATE;
    fileformat = format == SD_GT_FORMAT_PRG ? FORMAT_PRG : FORMAT_SID;
    playeradr = player_addr;
    zeropageadr = zero_page;
    playerversion = (unsigned)options;
    sidmodel = h->model == 2;
    ntsc = h->clock == 2;
    strcpy(loadedsongfilename, "song.sng");
    strcpy(packedsongname, format == SD_GT_FORMAT_PRG ? "song.prg" : "song.sid");
    sd_vfs_remove(packedsongname);
    if (sd_vfs_put("player.s", sd_player_s, (int32_t)sd_player_s_len) != SD_OK
        || sd_vfs_put("altplayer.s", sd_altplayer_s, (int32_t)sd_altplayer_s_len) != SD_OK) return SD_E_NOMEM;
    STDERR = open_memstream(&errbuf, &errlen);
    if (!STDERR) return SD_E_NOMEM;
    STDOUT = stdout;
    g_exited = 0;
    g_exit_code = 0;
#if SD_GT_SJLJ
    if (setjmp(g_jmp) == 0) {
        g_jmp_armed = 1;
        relocator();
    }
    g_jmp_armed = 0;
#else
    relocator();
#endif
    fclose(STDERR);
    STDERR = NULL;
    if (g_exited) h->poisoned = 1;
    out = sd_vfs_get(packedsongname, &len);
    if (g_exited || !out || len <= 0) {
        char msg[512];
        if (errbuf && errlen) snprintf(msg, sizeof msg, "%.*s", (int)(errlen < 500 ? errlen : 500), errbuf);
        else if (g_exited) snprintf(msg, sizeof msg, "relocator exit %d", g_exit_code);
        else snprintf(msg, sizeof msg, "relocator wrote no output");
        free(errbuf);
        sd_error_set(msg);
        sd_vfs_remove(packedsongname);
        return SD_E_EXPORT;
    }
    free(errbuf);
    rc = sd_io_set(out, len);
    sd_vfs_remove(packedsongname);
    if (rc >= 0) sd_error_set("");
    return rc;
}

int32_t sd_get_info(sd_handle* h, int32_t key)
{
    if (!h || !h->loaded) return SD_CTL_INVALID;
    switch (key) {
    case SD_INFO_SUBTUNES: return gt_subtune_count();
    case SD_INFO_SIDS: return 1;
    case SD_INFO_CLOCK: return h->clock;
    case SD_INFO_MODEL1: return h->model;
    default: return SD_CTL_INVALID;
    }
}

int32_t sd_get_string(sd_handle* h, int32_t key)
{
    if (key == SD_STR_EXTENSIONS) return sd_io_str("sng");
    if (key == SD_STR_VERSION) return sd_io_str(GX_VERSION);
    if (!h) return SD_E_ARG;
    switch (key) {
    case SD_STR_ERROR: return sd_io_str(sd_error_get());
    case SD_STR_MD5: case SD_STR_COMMENT: return SD_E_UNSUPPORTED;
    case SD_STR_TITLE: case SD_STR_AUTHOR: case SD_STR_RELEASED: case SD_STR_FORMAT:
        if (!h->loaded) return SD_E_STATE;
        if (key == SD_STR_TITLE) return sd_io_latin1(songname, MAX_STR);
        if (key == SD_STR_AUTHOR) return sd_io_latin1(authorname, MAX_STR);
        if (key == SD_STR_RELEASED) return sd_io_latin1(copyrightname, MAX_STR);
        return sd_io_str(h->ident);
    default: return SD_E_ARG;
    }
}

int32_t sd_set_ctl(sd_handle* h, int32_t ctl, int32_t value)
{
    if (!h) return SD_E_ARG;
    switch (ctl) {
    case SD_CTL_MODEL: case SD_CTL_CLOCK:
        if (value < 1 || value > 2) return SD_E_RANGE;
        if (ctl == SD_CTL_MODEL) h->model = value; else h->clock = value;
        return SD_OK;
    case SD_CTL_GT_MULTIPLIER:
        if (value < 0 || value > 16) return SD_E_RANGE;
        multiplier = (unsigned)value;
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
    case SD_CTL_GT_MULTIPLIER: return (int32_t)multiplier;
    case SD_CTL_GT_ADPARAM: return (int32_t)adparam;
    case SD_CTL_GT_FINEVIB: return (int32_t)finevibrato;
    case SD_CTL_GT_OPT_PULSE: return (int32_t)optimizepulse;
    case SD_CTL_GT_OPT_REALTIME: return (int32_t)optimizerealtime;
    default: return SD_CTL_INVALID;
    }
}
