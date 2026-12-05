/* SPDX-License-Identifier: GPL-2.0-or-later */
#ifndef _UADE_COMPILERSUPPORT_H_
#define _UADE_COMPILERSUPPORT_H_
#define likely(x) __builtin_expect(!!(x), 1)
#define unlikely(x) __builtin_expect(!!(x), 0)
#endif
