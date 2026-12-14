// Shared by the three 64-bit desktop hosts. All supported targets are little-endian.
#pragma once
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
    unsigned char id[16];
    uint32_t compressed;
    uint32_t size;
    char magic[4];
} Footer;

typedef int (*Inflate)(unsigned char *, unsigned long *, const unsigned char *, unsigned long);

// Only the HTML page is compressed. Nothing in it is a path or a native module.
static unsigned char *read_page(FILE *file, Footer *footer, Inflate inflate_page) {
    const uint32_t limit = 128u << 20;
    if (!file || fseek(file, -(long)sizeof(*footer), SEEK_END) ||
        fread(footer, sizeof(*footer), 1, file) != 1 ||
        memcmp(footer->magic, "WBN1", 4) || !footer->size || footer->size > limit ||
        !footer->compressed || footer->compressed > limit + (1u << 20) ||
        fseek(file, -(long)(sizeof(*footer) + footer->compressed), SEEK_END)) return NULL;
    unsigned char *input = (unsigned char *)malloc(footer->compressed);
    unsigned char *page = (unsigned char *)malloc(footer->size + 1);
    unsigned long size = footer->size;
    if (!input || !page || fread(input, footer->compressed, 1, file) != 1 ||
        inflate_page(page, &size, input, footer->compressed) || size != footer->size) {
        free(page);
        page = NULL;
    } else {
        page[size] = 0;
    }
    free(input);
    return page;
}

static void page_origin(char *origin, const Footer *footer) {
    strcpy(origin, "https://wb-");
    for (int i = 0; i < 16; ++i) sprintf(origin + 11 + i * 2, "%02x", footer->id[i]);
    strcat(origin, ".invalid/");
}
