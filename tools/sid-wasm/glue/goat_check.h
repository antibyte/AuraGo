/* SPDX-License-Identifier: GPL-2.0-only */
/* goat_check.h - .sng bounds check, VFS load and subtune count (goat.wasm and goatexport.wasm). */
#ifndef GOAT_CHECK_H
#define GOAT_CHECK_H
#include <stdint.h>
const char* gt_check_song(const uint8_t* data, int32_t len);
int32_t     gt_load_bytes(const uint8_t* data, int32_t len, char ident[5]);
int         gt_subtune_count(void);
#endif
