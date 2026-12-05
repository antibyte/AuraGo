/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: OS layer of the in-process port, replacing unixsupport.c. "Spawning"
 uadecore resets the pipes and tells uade_core.c to (re)start the in-process core. */
#include <stddef.h>
#include <string.h>
#include <sys/types.h>
#include <uade/uadeipc.h>
#include <uade/unixsupport.h>
#include "uade_tk.h"

char *uade_dirname(char *dst, char *src, size_t maxlen) {
  if (maxlen == 0) return dst;
  size_t n = strlen(src);
  if (n >= maxlen) n = maxlen - 1;
  memcpy(dst, src, n);
  dst[n] = 0;
  char *slash = strrchr(dst, '/');
  if (!slash) {
      if (maxlen >= 2) { dst[0] = '.'; dst[1] = 0; }
  } else if (slash == dst) {
      dst[1] = 0;
  } else {
      *slash = 0;
  }
  return dst;
}

int uade_find_amiga_file(char *realname, size_t maxlen, const char *aname, const char *playerdir) {
  (void)realname; (void)maxlen; (void)aname; (void)playerdir;
  return -1; /* Amiga file requests go through tk_uade_request_file() */
}

void uade_arch_kill_and_wait_uadecore(struct uade_ipc *ipc, pid_t *uadepid) {
  (void)ipc;
  if (uadepid) *uadepid = 0;
  tk_pipe_reset();
}

int uade_arch_spawn(struct uade_ipc *ipc, pid_t *uadepid, const char *uadename, const int *keep_fds) {
  (void)uadename; (void)keep_fds;
  tk_pipe_reset();
  uade_set_peer(ipc, 1, TK_FD_TO_FRONT, TK_FD_TO_CORE);
  if (uadepid) *uadepid = 1;
  tk_uade_core_spawned();
  return 0;
}

int uade_filesize(size_t *size, const char *pathname) {
  const long n = tk_vfs_size(pathname);
  if (n < 0) return -1;
  if (size) *size = (size_t)n;
  return 0;
}
