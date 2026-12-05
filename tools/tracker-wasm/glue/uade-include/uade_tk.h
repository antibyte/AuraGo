/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: internal API between the UADE glue files. */
#ifndef AURAGO_UADE_TK_H
#define AURAGO_UADE_TK_H

#include <stddef.h>
#include <stdint.h>
#include <stdio.h>

#define TK_FD_TO_CORE 100  /* libuade writes, uadecore reads */
#define TK_FD_TO_FRONT 101 /* uadecore writes, libuade reads */
#define TK_UADE_BASE "/uade"
#define TK_UADE_BUNDLE_NAME "uade-players.bin"

struct uade_file;

/* uade_pipe.c */
void tk_pipe_reset(void);
size_t tk_pipe_available(int fd);
uint64_t tk_pipe_written(int fd);
int tk_pipe_has_message(int fd, uint32_t type);
int tk_pipe_has_token(int fd);

/* uade_core.c */
int tk_uade_core_pump(size_t need);
void tk_uade_core_spawned(void);
void tk_uade_core_song_defaults(void);
void tk_uade_core_set_output_limit(uint64_t total_bytes);
float tk_uade_channel_level(int channel);
extern unsigned int tk_uade_mute_mask;

/* uade_vfs.c */
int tk_vfs_load_bundle(const uint8_t *data, size_t size);
int tk_vfs_has_bundle(void);
int tk_vfs_put_companion(const char *name, const uint8_t *data, size_t size);
void tk_vfs_clear_companions(void);
void tk_vfs_begin_load(const char *song_name, const uint8_t *data, size_t size);
const char *tk_vfs_missing(size_t *len);
long tk_vfs_size(const char *path);
FILE *tk_uade_fopen(const char *path, const char *mode);
struct uade_file *tk_uade_request_file(const char *name);

#endif
