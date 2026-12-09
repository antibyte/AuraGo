/* SPDX-License-Identifier: MIT */
#ifndef SD_ABI_H
#define SD_ABI_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
#define SD_ABI_VERSION     1
#define SD_ENGINE_SIDPLAY  1
#define SD_ENGINE_GOAT     2
#define SD_ENGINE_GOATEXPORT 3
#define SD_MAX_FRAMES      4096     /* frames per sd_render call */
#define SD_IO_BYTES        1048576  /* sd_io_ptr buffer; also the largest accepted input file */
#define SD_MIN_RATE        8000
#define SD_MAX_RATE        192000
#define SD_MAX_SIDS        3
#define SD_REG_BYTES       32       /* per SID in sd_regs_ptr */
#define SD_MAX_MS          900000
#define SD_CTL_INVALID     INT32_MIN
/* return codes */
#define SD_OK              0
#define SD_E_ARG          -1
#define SD_E_NOMEM        -2
#define SD_E_FORMAT       -3
#define SD_E_STATE        -4
#define SD_E_RANGE        -5
#define SD_E_UNSUPPORTED  -6
#define SD_E_EXPORT       -7
#define SD_E_INTERNAL     -8
/* sd_get_info keys */
#define SD_INFO_SUBTUNES        1
#define SD_INFO_START_SUBTUNE   2   /* 0-based */
#define SD_INFO_SUBTUNE         3   /* current, 0-based */
#define SD_INFO_SIDS            4
#define SD_INFO_LOAD_ADDR       5
#define SD_INFO_INIT_ADDR       6
#define SD_INFO_PLAY_ADDR       7
#define SD_INFO_CLOCK           8   /* header: 0 unknown, 1 PAL, 2 NTSC, 3 any */
#define SD_INFO_MODEL1          9   /* header: 0 unknown, 1 6581, 2 8580, 3 any */
#define SD_INFO_MODEL2         10
#define SD_INFO_MODEL3         11
#define SD_INFO_SID2_ADDR      12
#define SD_INFO_SID3_ADDR      13
#define SD_INFO_COMPAT         14   /* 0 C64, 1 PSID, 2 R64, 3 BASIC */
#define SD_INFO_SPEED          15   /* current subtune: 0 VBI, 60 CIA (libsidplayfp songSpeed) */
#define SD_INFO_POSITION_MS    16   /* since the subtune start */
#define SD_INFO_EFF_CLOCK      17   /* in use: 1 PAL, 2 NTSC */
#define SD_INFO_EFF_MODEL      18   /* in use for SID 1: 1 6581, 2 8580 */
/* sd_get_string keys */
#define SD_STR_TITLE       1
#define SD_STR_AUTHOR      2
#define SD_STR_RELEASED    3   /* goat: the copyright field */
#define SD_STR_FORMAT      4
#define SD_STR_ERROR       5   /* last load/export error text */
#define SD_STR_MD5         6   /* full-file MD5, 32 lowercase hex; PSID/RSID only */
#define SD_STR_COMMENT     7   /* lines joined by '\n' */
#define SD_STR_EXTENSIONS  8   /* comma list without dots; h may be NULL */
#define SD_STR_VERSION     9
/* controls */
#define SD_CTL_MODEL            1
#define SD_CTL_CLOCK            2
#define SD_CTL_FILTER           3
#define SD_CTL_CURVE_6581       4
#define SD_CTL_RANGE_6581       5
#define SD_CTL_CURVE_8580       6
#define SD_CTL_DIGI_BOOST       7
#define SD_CTL_LENGTH_MS        8
#define SD_CTL_GT_MULTIPLIER    9
#define SD_CTL_GT_ADPARAM      10
#define SD_CTL_GT_FINEVIB      11
#define SD_CTL_GT_OPT_PULSE    12
#define SD_CTL_GT_OPT_REALTIME 13
/* goat */
#define SD_GT_FORMAT_SID   0
#define SD_GT_FORMAT_PRG   1
#define SD_GT_STATE_INTS   22
typedef struct sd_handle sd_handle;
/* common */
int32_t    sd_abi_version(void);
int32_t    sd_engine_id(void);
void*      sd_alloc(int32_t bytes);
void       sd_free(void* p);
uint8_t*   sd_io_ptr(void);
sd_handle* sd_create(int32_t rate);
void       sd_destroy(sd_handle* h);
int32_t    sd_render(sd_handle* h, int32_t frames);
float*     sd_out_ptr(sd_handle* h);
uint8_t*   sd_regs_ptr(sd_handle* h);
int32_t    sd_set_playing(sd_handle* h, int32_t playing);
int32_t    sd_is_ended(sd_handle* h);
int32_t    sd_select_subtune(sd_handle* h, int32_t subtune);
int32_t    sd_get_info(sd_handle* h, int32_t key);
int32_t    sd_get_string(sd_handle* h, int32_t key);
int32_t    sd_set_ctl(sd_handle* h, int32_t ctl, int32_t value);
int32_t    sd_get_ctl(sd_handle* h, int32_t ctl);
int32_t    sd_set_voice_mute(sd_handle* h, int32_t sid, int32_t voice, int32_t mute);
/* sidplay.wasm */
int32_t sd_sp_set_roms(sd_handle* h, const uint8_t* kernal, int32_t kernal_len, const uint8_t* basic, int32_t basic_len);
int32_t sd_sp_load(sd_handle* h, const uint8_t* data, int32_t len, const uint8_t* companion, int32_t companion_len, const char* name);
/* goat.wasm */
int32_t sd_gt_load(sd_handle* h, const uint8_t* data, int32_t len);
int32_t sd_gt_save(sd_handle* h);
int32_t sd_gt_set_cell(sd_handle* h, int32_t pattern, int32_t row, int32_t note, int32_t instr, int32_t cmd, int32_t data);
int32_t sd_gt_set_order(sd_handle* h, int32_t subtune, int32_t voice, const uint8_t* list, int32_t len, int32_t restart);
int32_t sd_gt_set_instr(sd_handle* h, int32_t slot, const uint8_t* record, int32_t len);
int32_t sd_gt_set_table(sd_handle* h, int32_t table, int32_t index, int32_t left, int32_t right);
int32_t sd_gt_play_song(sd_handle* h, int32_t subtune, int32_t order, int32_t row);
int32_t sd_gt_play_patterns(sd_handle* h, int32_t subtune, int32_t p0, int32_t p1, int32_t p2, int32_t row);
int32_t sd_gt_jam(sd_handle* h, int32_t voice, int32_t note, int32_t instr);
int32_t sd_gt_release(sd_handle* h, int32_t voice);
const int32_t* sd_gt_state_ptr(sd_handle* h);
int32_t sd_gt_pass_ms(sd_handle* h, int32_t subtune);
/* goatexport.wasm only (licence decision L1) */
int32_t sd_gt_export(sd_handle* h, int32_t format, int32_t player_addr, int32_t zero_page, int32_t options);
#ifdef __cplusplus
}
#endif
#endif
