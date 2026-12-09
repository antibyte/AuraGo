/* SPDX-License-Identifier: GPL-2.0-or-later */
/* sd_vfs.h - in-memory files (STANDALONE_WASM has no path_open). GoatTracker sources are compiled with
 * -Dfopen=sd_vfs_fopen -Dfclose=sd_vfs_fclose. Reads use fmemopen and writes use open_memstream, so
 * fread/fwrite/fseek/ftell/fgetc stay the libc ones. Names are base names, compared case-insensitively. */
#ifndef SD_VFS_H
#define SD_VFS_H
#include <stdio.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
#define SD_VFS_MAX_FILES 8
#define SD_VFS_MAX_NAME  64
int32_t        sd_vfs_put(const char* name, const uint8_t* data, int32_t len);
const uint8_t* sd_vfs_get(const char* name, int32_t* len);
void           sd_vfs_remove(const char* name);
void           sd_vfs_clear(void);
FILE*          sd_vfs_fopen(const char* name, const char* mode);
int            sd_vfs_fclose(FILE* f);
#ifdef __cplusplus
}
#endif
#endif
