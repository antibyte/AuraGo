/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: read-only files for uadecore and libuade. The eagleplayer bundle
 (uade-players.bin, format TKUADEP1) is mounted at /uade. Companion files (TFMX smpl.* and
 others) are matched by base name, case-insensitively. Names a player asks for that nobody
 supplied are collected for TK_STR_MISSING_FILES. All UADE units compile with
 -Dfopen=tk_uade_fopen. */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <uade/uade.h>
#include "uade_tk.h"

#define TK_VFS_NAME_MAX 256
#define TK_VFS_MISSING_MAX 16

struct tk_vfs_entry {
  char *path; /* bundle: "/uade/<name>"; companion: base name */
  uint8_t *data;
  size_t size;
  int companion;
};

static struct tk_vfs_entry *g_entries;
static size_t g_count;
static size_t g_cap;
static int g_bundle;
static char g_song_name[TK_VFS_NAME_MAX];
static const uint8_t *g_song_data;
static size_t g_song_size;
static char g_missing[TK_VFS_MISSING_MAX][TK_VFS_NAME_MAX];
static size_t g_missing_count;
static char g_missing_text[TK_VFS_MISSING_MAX * TK_VFS_NAME_MAX];

static int ieq(const char *a, const char *b) { return strcasecmp(a, b) == 0; }

static const char *base_name(const char *p) {
  const char *b = p;
  for (const char *s = p; *s; ++s) {
      if (*s == '/' || *s == '\\' || *s == ':') b = s + 1;
  }
  return b;
}

static uint32_t le16(const uint8_t *b) { return (uint32_t)b[0] | ((uint32_t)b[1] << 8); }
static uint32_t le32(const uint8_t *b) { return le16(b) | (le16(b + 2) << 16); }

static int add_entry(const char *path, const uint8_t *data, size_t size, int companion) {
  if (g_count == g_cap) {
      const size_t cap = g_cap ? g_cap * 2 : 256;
      struct tk_vfs_entry *grown = (struct tk_vfs_entry *)realloc(g_entries, cap * sizeof *grown);
      if (!grown) return -1;
      g_entries = grown;
      g_cap = cap;
  }
  struct tk_vfs_entry *e = &g_entries[g_count];
  e->path = strdup(path);
  e->data = (uint8_t *)malloc(size ? size : 1);
  if (!e->path || !e->data) {
      free(e->path);
      free(e->data);
      return -1;
  }
  if (size) memcpy(e->data, data, size);
  e->size = size;
  e->companion = companion;
  ++g_count;
  return 0;
}

static void drop_entry(size_t i) {
  free(g_entries[i].path);
  free(g_entries[i].data);
  g_entries[i] = g_entries[--g_count];
}

static void drop_where(int companion) {
  for (size_t i = g_count; i-- > 0;) {
      if (g_entries[i].companion == companion) drop_entry(i);
  }
}

static int bundle_fail(void) {
  drop_where(0);
  return -1;
}

int tk_vfs_load_bundle(const uint8_t *data, size_t size) {
  drop_where(0);
  g_bundle = 0;
  if (!data || size < 12 || memcmp(data, "TKUADEP1", 8) != 0) return -1;
  const uint32_t count = le32(data + 8);
  size_t off = 12;
  for (uint32_t i = 0; i < count; ++i) {
      if (off + 2 > size) return bundle_fail();
      const size_t nl = le16(data + off);
      off += 2;
      if (nl == 0 || nl > TK_VFS_NAME_MAX - 8 || off + nl + 8 > size) return bundle_fail();
      char path[TK_VFS_NAME_MAX];
      snprintf(path, sizeof path, "%s/%.*s", TK_UADE_BASE, (int)nl, (const char *)(data + off));
      off += nl;
      const uint32_t at = le32(data + off);
      const uint32_t len = le32(data + off + 4);
      off += 8;
      if (at > size || len > size - at) return bundle_fail();
      if (add_entry(path, data + at, len, 0)) return bundle_fail();
  }
  g_bundle = 1;
  return 0;
}

int tk_vfs_has_bundle(void) { return g_bundle; }

int tk_vfs_put_companion(const char *name, const uint8_t *data, size_t size) {
  const char *b = base_name(name);
  if (!*b || strlen(b) >= TK_VFS_NAME_MAX) return -1;
  for (size_t i = g_count; i-- > 0;) {
      if (g_entries[i].companion && ieq(g_entries[i].path, b)) drop_entry(i);
  }
  return add_entry(b, data, size, 1);
}

void tk_vfs_clear_companions(void) { drop_where(1); }

void tk_vfs_begin_load(const char *song_name, const uint8_t *data, size_t size) {
  snprintf(g_song_name, sizeof g_song_name, "%s", base_name(song_name ? song_name : ""));
  g_song_data = data;
  g_song_size = size;
  g_missing_count = 0;
}

static void note_missing(const char *b) {
  if (!*b) return;
  for (size_t i = 0; i < g_missing_count; ++i) {
      if (ieq(g_missing[i], b)) return;
  }
  if (g_missing_count < TK_VFS_MISSING_MAX) snprintf(g_missing[g_missing_count++], TK_VFS_NAME_MAX, "%s", b);
}

const char *tk_vfs_missing(size_t *len) {
  size_t o = 0;
  for (size_t i = 0; i < g_missing_count; ++i) {
      const size_t n = strlen(g_missing[i]);
      if (i) g_missing_text[o++] = '\n';
      memcpy(g_missing_text + o, g_missing[i], n);
      o += n;
  }
  *len = o;
  return g_missing_text;
}

static const struct tk_vfs_entry *find_bundle(const char *path) {
  for (size_t i = 0; i < g_count; ++i) {
      if (!g_entries[i].companion && strcmp(g_entries[i].path, path) == 0) return &g_entries[i];
  }
  for (size_t i = 0; i < g_count; ++i) {
      if (!g_entries[i].companion && ieq(g_entries[i].path, path)) return &g_entries[i];
  }
  return NULL;
}

static const struct tk_vfs_entry *find_companion(const char *base) {
  for (size_t i = 0; i < g_count; ++i) {
      if (g_entries[i].companion && ieq(g_entries[i].path, base)) return &g_entries[i];
  }
  return NULL;
}

long tk_vfs_size(const char *path) {
  const struct tk_vfs_entry *e = path ? find_bundle(path) : NULL;
  return e ? (long)e->size : -1;
}

FILE *tk_uade_fopen(const char *path, const char *mode) {
  if (!path || !mode || strchr(mode, 'w') || strchr(mode, 'a') || strchr(mode, '+')) return NULL;
  const struct tk_vfs_entry *e = find_bundle(path);
  if (!e || e->size == 0) return NULL;
  return fmemopen(e->data, e->size, "r");
}

struct uade_file *tk_uade_request_file(const char *name) {
  char path[TK_VFS_NAME_MAX * 2];
  if (!name) return uade_empty_file("");
  if (strncasecmp(name, "ENV:", 4) == 0 || strncasecmp(name, "S:", 2) == 0) {
      const int env = strncasecmp(name, "ENV:", 4) == 0;
      snprintf(path, sizeof path, "%s/players/%s/%s", TK_UADE_BASE, env ? "ENV" : "S", name + (env ? 4 : 2));
      const struct tk_vfs_entry *e = find_bundle(path);
      return e ? uade_file(name, e->data, e->size) : uade_empty_file(name);
  }
  const char *b = base_name(name);
  const struct tk_vfs_entry *c = find_companion(b);
  if (c) return uade_file(name, c->data, c->size);
  if (g_song_data && *b && ieq(b, g_song_name)) return uade_file(name, g_song_data, g_song_size);
  note_missing(b);
  return uade_empty_file(name);
}
