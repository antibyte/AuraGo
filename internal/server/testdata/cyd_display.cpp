// Colour and touch targets for CYD Creator simulator acceptance.
#include "ui.h"
#include "board_config.h"

static void report(lv_event_t *event) {
  const auto code = lv_event_get_code(event);
  if (code != LV_EVENT_PRESSED && code != LV_EVENT_RELEASED) return;
  auto *input = lv_indev_active();
  if (!input) return;
  lv_point_t pt;
  lv_indev_get_point(input, &pt);
  cyd::log::info("target %s %d %d", code == LV_EVENT_PRESSED ? "down" : "up",
                 (int)pt.x, (int)pt.y);
}

static void target(lv_obj_t *screen, int x, int y, int width, int height, uint32_t color) {
  auto *box = lv_obj_create(screen);
  lv_obj_remove_style_all(box);
  lv_obj_remove_flag(box, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_size(box, width, height);
  lv_obj_set_pos(box, x, y);
  lv_obj_set_style_bg_color(box, lv_color_hex(color), 0);
  lv_obj_set_style_bg_opa(box, LV_OPA_COVER, 0);
}

void app_setup() {
  auto *screen = lv_screen_active();
  lv_obj_remove_style_all(screen);
  lv_obj_set_style_bg_color(screen, lv_color_hex(0x102030), 0);
  lv_obj_set_style_bg_opa(screen, LV_OPA_COVER, 0);
  lv_obj_remove_flag(screen, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_add_flag(screen, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_event_cb(screen, report, LV_EVENT_ALL, nullptr);
  constexpr int w = CYD_SCREEN_W, h = CYD_SCREEN_H;
  target(screen, 0, 0, 36, 36, 0xff0000);
  target(screen, w - 36, 0, 36, 36, 0x00ff00);
  target(screen, 0, h - 36, 36, 36, 0x0000ff);
  target(screen, w - 36, h - 36, 36, 36, 0xffff00);
  target(screen, w / 2 - 9, h / 2 - 9, 18, 18, 0xff00ff);
}
void app_loop() {}
