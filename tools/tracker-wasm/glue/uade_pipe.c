/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: two in-memory pipes between libuade and uadecore, replacing
 unixatomic.c. libuade writes TK_FD_TO_CORE and reads TK_FD_TO_FRONT; uadecore does the
 opposite. A libuade read that finds too few bytes steps the core (tk_uade_core_pump). */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/types.h>
#include <uade/uade.h>
#include <uade/uadeipc.h>
#include <uade/unixatomic.h>
#include "uade_tk.h"

struct tk_pipe {
  uint8_t *buf;
  size_t head, tail, cap;
};

static struct tk_pipe g_pipes[2];
static uint64_t g_written_front;

static struct tk_pipe *pipe_for(int fd) {
  if (fd == TK_FD_TO_CORE) return &g_pipes[0];
  if (fd == TK_FD_TO_FRONT) return &g_pipes[1];
  return NULL;
}

void tk_pipe_reset(void) {
  for (int i = 0; i < 2; ++i) g_pipes[i].head = g_pipes[i].tail = 0;
}

size_t tk_pipe_available(int fd) {
  const struct tk_pipe *p = pipe_for(fd);
  return p ? p->tail - p->head : 0;
}

uint64_t tk_pipe_written(int fd) { return fd == TK_FD_TO_FRONT ? g_written_front : 0; }

static int pipe_append(struct tk_pipe *p, const uint8_t *src, size_t n) {
  if (p->head == p->tail) p->head = p->tail = 0;
  if (p->tail + n > p->cap && p->head > 0) {
      memmove(p->buf, p->buf + p->head, p->tail - p->head);
      p->tail -= p->head;
      p->head = 0;
  }
  if (p->tail + n > p->cap) {
      size_t cap = p->cap ? p->cap : 65536;
      while (cap < p->tail + n) cap *= 2;
      uint8_t *grown = (uint8_t *)realloc(p->buf, cap);
      if (!grown) return -1;
      p->buf = grown;
      p->cap = cap;
  }
  memcpy(p->buf + p->tail, src, n);
  p->tail += n;
  return 0;
}

static uint32_t be32(const uint8_t *b) {
  return ((uint32_t)b[0] << 24) | ((uint32_t)b[1] << 16) | ((uint32_t)b[2] << 8) | (uint32_t)b[3];
}

/* 1 when a complete message of `type` is queued; with first_only it must be the first message. */
static int scan(int fd, uint32_t type, int first_only) {
  const struct tk_pipe *p = pipe_for(fd);
  if (!p) return 0;
  size_t off = p->head;
  while (p->tail - off >= 8) {
      const uint32_t t = be32(p->buf + off);
      const uint32_t size = be32(p->buf + off + 4);
      if (size > UADE_MAX_MESSAGE_SIZE || p->tail - off - 8 < size) return 0;
      if (t == type) return 1;
      if (first_only) return 0;
      off += 8 + (size_t)size;
  }
  return 0;
}

int tk_pipe_has_message(int fd, uint32_t type) { return scan(fd, type, 1); }
int tk_pipe_has_token(int fd) { return scan(fd, (uint32_t)UADE_COMMAND_TOKEN, 0); }

int uade_atomic_close(int fd) { (void)fd; return 0; }
int uade_atomic_dup2(int oldfd, int newfd) { (void)oldfd; return newfd; }

ssize_t uade_atomic_read(int fd, const void *buf, size_t count) {
  struct tk_pipe *p = pipe_for(fd);
  if (!p) return -1;
  if (p->tail - p->head < count && fd == TK_FD_TO_FRONT) tk_uade_core_pump(count);
  if (p->tail - p->head < count) return 0;
  memcpy((void *)buf, p->buf + p->head, count);
  p->head += count;
  return (ssize_t)count;
}

ssize_t uade_atomic_write(int fd, const void *buf, size_t count) {
  struct tk_pipe *p = pipe_for(fd);
  if (!p) return -1;
  if (count && pipe_append(p, (const uint8_t *)buf, count)) return -1;
  if (fd == TK_FD_TO_FRONT) g_written_front += count;
  return (ssize_t)count;
}

