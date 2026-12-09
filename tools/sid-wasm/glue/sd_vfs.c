/* SPDX-License-Identifier: GPL-2.0-or-later */
/* sd_vfs.c - in-memory file table for the GoatTracker core and libsidplayfp's loader callback. */
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include "sd_abi.h"
#include "sd_vfs.h"
#undef fopen
#undef fclose

typedef struct { char name[SD_VFS_MAX_NAME]; uint8_t* data; int32_t len; } sd_vfs_file;
typedef struct { FILE* f; char name[SD_VFS_MAX_NAME]; char* buf; size_t len; } sd_vfs_writer;

static sd_vfs_file g_files[SD_VFS_MAX_FILES];
static sd_vfs_writer g_writers[SD_VFS_MAX_FILES];

static const char* base_name(const char* name)
{
    const char* b = name;
    const char* p;
    for (p = name; *p; p++) if (*p == '/' || *p == '\\') b = p + 1;
    return b;
}

static sd_vfs_file* find(const char* name)
{
    const char* b = base_name(name);
    int i;
    for (i = 0; i < SD_VFS_MAX_FILES; i++)
        if (g_files[i].data && strcasecmp(g_files[i].name, b) == 0) return &g_files[i];
    return NULL;
}

int32_t sd_vfs_put(const char* name, const uint8_t* data, int32_t len)
{
    const char* b;
    sd_vfs_file* f;
    uint8_t* copy;
    int i;
    if (!name || len < 0 || (len > 0 && !data)) return SD_E_ARG;
    b = base_name(name);
    if (!*b || strlen(b) >= SD_VFS_MAX_NAME) return SD_E_ARG;
    copy = (uint8_t*)malloc(len > 0 ? (size_t)len : 1);
    if (!copy) return SD_E_NOMEM;
    if (len > 0) memcpy(copy, data, (size_t)len);
    f = find(b);
    if (f) free(f->data);
    else {
        for (i = 0; i < SD_VFS_MAX_FILES && !f; i++) if (!g_files[i].data) f = &g_files[i];
        if (!f) { free(copy); return SD_E_NOMEM; }
    }
    strcpy(f->name, b);
    f->data = copy;
    f->len = len;
    return SD_OK;
}

const uint8_t* sd_vfs_get(const char* name, int32_t* len)
{
    sd_vfs_file* f = name ? find(name) : NULL;
    if (len) *len = f ? f->len : 0;
    return f ? f->data : NULL;
}

void sd_vfs_remove(const char* name)
{
    sd_vfs_file* f = name ? find(name) : NULL;
    if (!f) return;
    free(f->data);
    memset(f, 0, sizeof *f);
}

void sd_vfs_clear(void)
{
    int i;
    for (i = 0; i < SD_VFS_MAX_FILES; i++) {
        free(g_files[i].data);
        memset(&g_files[i], 0, sizeof g_files[i]);
    }
}

FILE* sd_vfs_fopen(const char* name, const char* mode)
{
    int i;
    if (!name || !mode) return NULL;
    if (mode[0] == 'r') {
        sd_vfs_file* f = find(name);
        if (!f || f->len <= 0) return NULL;
        return fmemopen(f->data, (size_t)f->len, "rb");
    }
    if (mode[0] == 'w') {
        const char* b = base_name(name);
        if (!*b || strlen(b) >= SD_VFS_MAX_NAME) return NULL;
        for (i = 0; i < SD_VFS_MAX_FILES; i++) {
            sd_vfs_writer* w = &g_writers[i];
            if (w->f) continue;
            w->buf = NULL;
            w->len = 0;
            w->f = open_memstream(&w->buf, &w->len);
            if (!w->f) return NULL;
            strcpy(w->name, b);
            return w->f;
        }
    }
    return NULL;
}

int sd_vfs_fclose(FILE* f)
{
    int i, rc;
    if (!f) return EOF;
    for (i = 0; i < SD_VFS_MAX_FILES; i++) {
        sd_vfs_writer* w = &g_writers[i];
        if (w->f != f) continue;
        rc = fclose(f);
        if (rc == 0 && sd_vfs_put(w->name, (const uint8_t*)w->buf, (int32_t)w->len) != SD_OK) rc = EOF;
        free(w->buf);
        memset(w, 0, sizeof *w);
        return rc;
    }
    return fclose(f);
}
