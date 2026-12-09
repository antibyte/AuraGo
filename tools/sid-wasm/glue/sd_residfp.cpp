// SPDX-License-Identifier: GPL-2.0-or-later
// sd_residfp.cpp - reSIDfp for goat.wasm with the same settings as libsidplayfp's residfp builder:
// AVERAGE combined waveforms, RESAMPLE (= RESAMPLE_INTERPOLATE) sampling, filter curves value/1000.0.
#include "residfp/residfp.h"
#include "sd_common.h"
#include "sd_residfp.h"

#define SD_RF_METHOD (SD_SAMPLING_RESAMPLE ? reSIDfp::RESAMPLE : reSIDfp::DECIMATE)

struct sd_rf {
    reSIDfp::residfp sid;
    int32_t rate;
};

extern "C" sd_rf* sd_rf_create(int32_t clock_hz, int32_t rate)
{
    sd_rf* rf = nullptr;
    try {
        rf = new sd_rf();
        rf->rate = rate;
        rf->sid.setCombinedWaveforms(reSIDfp::AVERAGE);
        rf->sid.setChipModel(reSIDfp::MOS6581);
        rf->sid.input(0);
        if (!rf->sid.setSamplingParameters((double)clock_hz, SD_RF_METHOD, (double)rate)) { delete rf; return nullptr; }
        rf->sid.reset();
        return rf;
    } catch (...) {
        delete rf;
        return nullptr;
    }
}

extern "C" void sd_rf_destroy(sd_rf* rf) { delete rf; }

extern "C" int32_t sd_rf_set_clock(sd_rf* rf, int32_t clock_hz)
{
    try { return rf->sid.setSamplingParameters((double)clock_hz, SD_RF_METHOD, (double)rf->rate) ? 0 : -1; }
    catch (...) { return -1; }
}

extern "C" int32_t sd_rf_set_model(sd_rf* rf, int32_t model8580)
{
    try { return rf->sid.setChipModel(model8580 ? reSIDfp::CSG8580 : reSIDfp::MOS6581) ? 0 : -1; }
    catch (...) { return -1; }
}

extern "C" void sd_rf_set_curves(sd_rf* rf, int32_t curve6581, int32_t range6581, int32_t curve8580)
{
    try {
        rf->sid.setFilter6581Curve(curve6581 / 1000.0);
        rf->sid.setFilter6581Range(range6581 / 1000.0);
        rf->sid.setFilter8580Curve(curve8580 / 1000.0);
    } catch (...) {}
}

extern "C" void sd_rf_write(sd_rf* rf, int32_t reg, int32_t value)
{
    try { rf->sid.write(reg & 0x1f, (unsigned char)value); } catch (...) {}
}

extern "C" int32_t sd_rf_clock(sd_rf* rf, int32_t cycles, short* out)
{
    try { return cycles > 0 ? rf->sid.clock((unsigned int)cycles, out) : 0; }
    catch (...) { return 0; }
}
