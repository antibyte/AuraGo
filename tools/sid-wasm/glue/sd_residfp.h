/* SPDX-License-Identifier: GPL-2.0-or-later */
/* sd_residfp.h - thin C wrapper over reSIDfp::residfp for goat.wasm. */
#ifndef SD_RESIDFP_H
#define SD_RESIDFP_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef struct sd_rf sd_rf;
sd_rf*  sd_rf_create(int32_t clock_hz, int32_t rate);
void    sd_rf_destroy(sd_rf* rf);
int32_t sd_rf_set_clock(sd_rf* rf, int32_t clock_hz);
int32_t sd_rf_set_model(sd_rf* rf, int32_t model8580);
void    sd_rf_set_curves(sd_rf* rf, int32_t curve6581, int32_t range6581, int32_t curve8580);
void    sd_rf_write(sd_rf* rf, int32_t reg, int32_t value);
int32_t sd_rf_clock(sd_rf* rf, int32_t cycles, short* out);
#ifdef __cplusplus
}
#endif
#endif
