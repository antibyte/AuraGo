/* SPDX-License-Identifier: GPL-2.0-only */
/* goat_check.c - loadsong() trusts every count in a .sng file. This walks the file first and rejects
 * counts that would write outside the song arrays (gcommon.h limits), then loads through the VFS. */
#include "goattrk2.h"
#include "sd_abi.h"
#include "sd_common.h"
#include "sd_vfs.h"
#include "goat_check.h"

typedef struct { const uint8_t* p; int32_t len; int32_t pos; } gt_rd;

static int rd_byte(gt_rd* r, int* out) { if (r->pos >= r->len) return 0; *out = r->p[r->pos++]; return 1; }
static int rd_skip(gt_rd* r, int32_t n) { if (n < 0 || r->len - r->pos < n) return 0; r->pos += n; return 1; }

/* Order list rule, from gplay.c sequencer() (lines 959-1010). The player consumes a list as entries of
 *   [TRANSDOWN..0xFE]  optional, one only (gplay.c:977-981, then songptr++)
 *   [REPEAT..0xDF]     optional, one only (gplay.c:983-988, then songptr++)
 *   pattern < MAX_PATT mandatory           (gplay.c:990-1002; >= MAX_PATT only stops the song and falls back to 0)
 * and LOOPSONG 0xFF at index len is followed by the restart position (gplay.c:970-976; restart >= len stops
 * the song). A list is accepted when it is a sequence of such entries, with restart < len (len > 0) or
 * restart == 0 (len == 0, an unused list). len = entries before the 0xFF terminator. Returns 0 when valid. */
int gt_order_check(const uint8_t* list, int32_t len, int32_t restart)
{
    int32_t i = 0;
    if (len < 0 || len > MAX_SONGLEN) return 1;
    if (len == 0 ? restart != 0 : (restart < 0 || restart >= len)) return 1;
    while (i < len) {
        if (list[i] >= TRANSDOWN && list[i] < LOOPSONG) { if (++i >= len) return 1; }
        if (list[i] >= REPEAT && list[i] < TRANSDOWN) { if (++i >= len) return 1; }
        if (list[i] >= MAX_PATT) return 1;
        i++;
    }
    return 0;
}

/* One pattern row (not the ENDPATT row): the player indexes freqtbl[] with note-FIRSTNOTE and instr[] with the
 * instrument byte, and tone portamento keeps note-FIRSTNOTE in an unsigned char (gplay.c:350, 576, 807). */
int gt_row_check(int note, int ins, int cmd)
{
    return (note >= FIRSTNOTE && note <= KEYON && ins >= 0 && ins < MAX_INSTR && cmd >= 0 && cmd <= CMD_SETTEMPO) ? 0 : 1;
}

/* GTS!: 31 instruments (24 header bytes, then the wave table), patterns of 3-byte rows, 256 filter bytes. */
static const char* gt_check_v1(gt_rd* r)
{
    int i, d, n, amount;
    for (i = 1; i < 32; i++) {
        if (r->len - r->pos < 24) return "truncated instruments";
        if (r->p[r->pos + 6] > 63) return "bad filter step";
        n = r->p[r->pos + 7] / 2;
        r->pos += 24;
        if (!rd_skip(r, n * 2)) return "truncated wave table";
    }
    if (!rd_byte(r, &amount)) return "truncated patterns";
    if (amount > MAX_PATT) return "too many patterns";
    for (i = 0; i < amount; i++) {
        if (!rd_byte(r, &n)) return "truncated patterns";
        for (d = 0; d < n / 3; d++) {
            if (r->len - r->pos < 3) return "truncated patterns";
            if ((r->p[r->pos + 1] & 7) == 5 && r->p[r->pos + 2] > 63) return "bad filter step";
            r->pos += 3;
        }
    }
    if (r->len - r->pos < 256) return "truncated filter table";
    for (i = 0; i < 64; i++) if (r->p[r->pos + i * 4 + 3] > 63) return "bad filter step";
    return NULL;
}

const char* gt_check_song(const uint8_t* data, int32_t len)
{
    gt_rd r = { data, len, 4 };
    int ver, amount, i, c, d, n, t;
    if (!data || len < 4 || memcmp(data, "GTS", 3) != 0) return "not a GoatTracker song";
    ver = data[3];
    if (ver != '!' && (ver < '2' || ver > '5')) return "unsupported GoatTracker song version";
    if (!rd_skip(&r, 3 * MAX_STR) || !rd_byte(&r, &amount)) return "truncated song header";
    if (amount > MAX_SONGS) return "too many subtunes";
    for (i = 0; i < amount; i++)
        for (c = 0; c < MAX_CHN; c++) {
            if (!rd_byte(&r, &n)) return "truncated order list";
            if (n < 1) return "bad order list";
            if (r.len - r.pos < n + 1) return "truncated order list";
            /* n = entries + 1: n bytes ending in 0xFF, then the restart byte */
            if (r.p[r.pos + n - 1] != LOOPSONG || gt_order_check(r.p + r.pos, n - 1, r.p[r.pos + n])) return "bad order list";
            r.pos += n + 1;
        }
    if (ver == '!') return gt_check_v1(&r);
    if (!rd_byte(&r, &amount)) return "truncated instruments";
    if (amount > MAX_INSTR - 1) return "too many instruments";
    if (!rd_skip(&r, amount * 25)) return "truncated instruments";
    for (t = 0; t < (ver == '2' ? MAX_TABLES - 1 : MAX_TABLES); t++)
        if (!rd_byte(&r, &n) || !rd_skip(&r, 2 * n)) return "truncated tables";
    if (!rd_byte(&r, &amount)) return "truncated patterns";
    if (amount > MAX_PATT) return "too many patterns";
    for (i = 0; i < amount; i++) {
        if (!rd_byte(&r, &n)) return "truncated patterns";
        if (n > MAX_PATTROWS + 1) return "pattern too long";
        /* GTS2 converts commands over n*4 rows of 4 bytes, i.e. up to 16*n bytes from the pattern start */
        if (ver == '2' && i * (MAX_PATTROWS * 4 + 4) + n * 16 > MAX_PATT * (MAX_PATTROWS * 4 + 4)) return "pattern too long";
        if (r.len - r.pos < n * 4) return "truncated patterns";
        if (n > 0 && r.p[r.pos + (n - 1) * 4] != ENDPATT) return "pattern without end mark";
        /* rows after the first ENDPATT are never played (countpatternlengths) */
        for (d = 0; d < n && r.p[r.pos + d * 4] != ENDPATT; d++)
            if (gt_row_check(r.p[r.pos + d * 4], r.p[r.pos + d * 4 + 1], r.p[r.pos + d * 4 + 2])) return "bad pattern row";
        r.pos += n * 4;
    }
    return NULL;
}

int32_t gt_load_bytes(const uint8_t* data, int32_t len, char ident[5])
{
    const char* err;
    int32_t rc;
    if (!data || len < 0) return SD_E_ARG;
    if (len > SD_IO_BYTES) return SD_E_RANGE;
    err = gt_check_song(data, len);
    if (err) { sd_error_set(err); return SD_E_FORMAT; }
    rc = sd_vfs_put("song.sng", data, len);
    if (rc != SD_OK) return rc;
    strcpy(songfilename, "song.sng");
    loadedsongfilename[0] = 0;
    loadsong();
    sd_vfs_remove("song.sng");
    if (strcmp(loadedsongfilename, "song.sng") != 0) { sd_error_set("loadsong failed"); return SD_E_FORMAT; }
    memcpy(ident, data, 4);
    ident[4] = 0;
    sd_error_set("");
    return SD_OK;
}

/* savesong(): the highest subtune whose three order lists are non-empty, plus 1 (at least 1) */
int gt_subtune_count(void)
{
    int c;
    countpatternlengths();
    for (c = MAX_SONGS - 1; c > 0; c--)
        if (songlen[c][0] && songlen[c][1] && songlen[c][2]) break;
    return c + 1;
}
