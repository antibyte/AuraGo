/* SPDX-License-Identifier: MIT */
/* sd_common.h - helpers shared by the three SID engines (plan 1): io buffer, last error text. */
#ifndef SD_COMMON_H
#define SD_COMMON_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
/* 1 = RESAMPLE_INTERPOLATE (reSIDfp RESAMPLE) in both engines; 0 = INTERPOLATE (DECIMATE). Plan 0 section 3a. */
#define SD_SAMPLING_RESAMPLE 1
int32_t     sd_io_set(const void* data, int32_t len);
int32_t     sd_io_str(const char* s);
int32_t     sd_io_latin1(const char* s, int32_t max);
void        sd_error_set(const char* text);
const char* sd_error_get(void);
#ifdef __cplusplus
}
#endif
#endif
