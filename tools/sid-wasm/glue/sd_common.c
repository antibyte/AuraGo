/* SPDX-License-Identifier: MIT */
/* sd_common.c - io buffer, allocation and error text shared by sidplay.wasm, goat.wasm and goatexport.wasm. */
#include <stdlib.h>
#include <string.h>
#include "sd_abi.h"
#include "sd_common.h"

static uint8_t g_io[SD_IO_BYTES];
static char g_error[4096];

int32_t sd_abi_version(void) { return SD_ABI_VERSION; }

void* sd_alloc(int32_t bytes)
{
    if (bytes < 0) return NULL;
    return malloc(bytes > 0 ? (size_t)bytes : 1);
}

void sd_free(void* p) { free(p); }

uint8_t* sd_io_ptr(void) { return g_io; }

int32_t sd_io_set(const void* data, int32_t len)
{
    if (len < 0 || len > SD_IO_BYTES) return SD_E_RANGE;
    if (len > 0) memcpy(g_io, data, (size_t)len);
    return len;
}

int32_t sd_io_str(const char* s)
{
    size_t n = s ? strlen(s) : 0;
    if (n >= SD_IO_BYTES) n = SD_IO_BYTES - 1;
    if (n) memcpy(g_io, s, n);
    g_io[n] = 0;
    return (int32_t)n;
}

/* Latin-1 to UTF-8, up to the first NUL or max input bytes. */
int32_t sd_io_latin1(const char* s, int32_t max)
{
    int32_t n = 0, i;
    for (i = 0; s && i < max && s[i]; i++) {
        unsigned char c = (unsigned char)s[i];
        if (c < 0x80) {
            if (n + 1 >= SD_IO_BYTES) break;
            g_io[n++] = c;
        } else {
            if (n + 2 >= SD_IO_BYTES) break;
            g_io[n++] = (uint8_t)(0xC0 | (c >> 6));
            g_io[n++] = (uint8_t)(0x80 | (c & 0x3F));
        }
    }
    g_io[n] = 0;
    return n;
}

void sd_error_set(const char* text)
{
    size_t n = text ? strlen(text) : 0;
    if (n >= sizeof g_error) n = sizeof g_error - 1;
    if (n) memcpy(g_error, text, n);
    g_error[n] = 0;
}

const char* sd_error_get(void) { return g_error; }
