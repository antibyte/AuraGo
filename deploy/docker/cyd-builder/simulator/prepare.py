"""Generate esp32sim board factories from the same profiles as cyd-build."""
import json
from pathlib import Path
import sys


def replace(src, old, new):
    if src.count(old) != 1:
        raise RuntimeError("unexpected upstream layout: " + old)
    return src.replace(old, new)


def classic(board):
    d, t = board["display"], board["touch"]
    w, h = d["width"], d["height"]
    src = Path("esp32/src/board/cyd.rs").read_text().split("#[cfg(test)]")[0]
    src = replace(src, "LCD_W: usize = 320", f"LCD_W: usize = {w}")
    src = replace(src, "LCD_H: usize = 240", f"LCD_H: usize = {h}")
    src = replace(src, "DcsPanel::new(240, 320)", "DcsPanel::new(LCD_H, LCD_W)")
    src = replace(src, "PIN_LCD_BL: u8 = 21", f'PIN_LCD_BL: u8 = {d["pins"]["bl"]}')
    # The glass on the offset-1 panels is mounted opposite the CYD v1.
    if d["offset_rotation"] == 1:
        src = replace(src, "let mut px = if landscape(p)", """
        let y = h - 1 - y;
        let mut px = if landscape(p)""")
    if t["bus"] == "spi":
        return src
    # The I2C controller is shared by the two Xtensa models. Reuse the
    # register implementations without introducing a chip dependency.
    touch = Path("esp32s3/src/i2c.rs").read_text()
    touch = touch[touch.index("pub use esp_soc::devices::TouchState;"):].split("#[cfg(test)]")[0]
    src += "\nuse esp_periph::i2c::I2cDevice;\n" + touch
    src = replace(src, "pub touch: Xpt2046,", "pub touch: Xpt2046, state: std::sync::Arc<std::sync::Mutex<TouchState>>,")
    src = replace(src, "touch: Xpt2046::default(),", "touch: Xpt2046::default(), state: Default::default(),")
    src = replace(src, "PIN_TOUCH_IRQ: u8 = 36", f'PIN_TOUCH_IRQ: u8 = {t["pins"]["int"]}')
    src = replace(src, "PIN_TOUCH_CS: u8 = 33", "PIN_TOUCH_CS: u8 = 255")
    if t["driver"] == "GT911":
        src = src.replace("!self.touch.down", "{ let t = self.state.lock().unwrap(); !t.down && !t.seen }")
        src = replace(src, "if a == 0x814e { tl.observe(); }", "if a == 0x814e { tl.observe(); if !tl.down { tl.seen = false; } }")
    device = ("Cst820::new(self.state.clone())" if t["driver"] == "CST820" else
              "Gt911::new(self.state.clone(), LCD_H as u16, LCD_W as u16)")
    coords = ("LCD_H as u16 - 1 - y, x" if t.get("offset_rotation") != 2 else
              "y, LCD_W as u16 - 1 - x")
    return replace(src, "self.touch.down = down;\n    }", f"""self.touch.down = down;
        self.state.lock().unwrap().update({coords}, down);
    }}
    fn i2c_devices(&mut self) -> Vec<(u8, u8, Box<dyn I2cDevice>)> {{
        vec![(1, {t["i2c_addr"]}, Box::new({device}))]
    }}""")


def s3(board):
    d, t = board["display"], board["touch"]
    w, h = d["width"], d["height"]
    src = Path("esp32s3/src/board/waveshare_lcd4b.rs").read_text()
    src = replace(src, "w: 480, h: 480, frame: vec![0; 480 * 480]",
                  f"w: {w}, h: {h}, frame: vec![0; {w} * {h}]")
    a, b = src.index("        vec!["), src.index("    fn lcd_frame")
    src = src[:a] + f"""        vec![(1, {t["i2c_addr"]}, Box::new(Gt911::new(self.touch_state.clone(), {w}, {h})))]
    }}
""" + src[b:]
    irq = t["pins"]["int"]
    if irq >= 0:
        src = replace(src, "    fn touch(", f"""
    fn touch_irq(&self) -> Option<(u8, bool)> {{
        let t = self.touch_state.lock().unwrap();
        Some(({irq}, !t.down && !t.seen))
    }}
    fn input_levels(&self) -> Vec<(u8, bool)> {{ vec![self.touch_irq().unwrap()] }}
    fn touch(""")
    if t.get("offset_rotation") == 2:
        src = replace(src, ".update(x, y, down)", f".update({w-1} - x.min({w-1}), {h-1} - y.min({h-1}), down)")
    if d["bus"] == "rgb":
        src = replace(src, "u16::from_le_bytes", "u16::from_be_bytes")
    if d["driver"] == "NV3041A":
        src = replace(src, "pub gpio_events:", "header: Vec<u8>, dcs: esp_soc::devices::DcsPanel, pub gpio_events:")
        src = replace(src, "gpio_events: 0,", f"header: Vec::new(), dcs: esp_soc::devices::DcsPanel::new({w}, {h}), gpio_events: 0,")
        src = replace(src, "self.gpio_events += changes.len() as u64;", f"""
        self.gpio_events += changes.len() as u64;
        if changes.iter().any(|&(pin, high)| pin == {d['pins']['cs']} && !high) {{ self.header.clear(); }}
        """)
        src = src[:src.index("    fn lcd_frame")] + """
    // NV3041A QSPI headers carry the DCS register between two padding bytes.
    fn spi_transfer(&mut self, host: u8, tx: &[u8], n: usize) -> Vec<u8> {
        if host == 2 {
            // LovyanGFX clocks the four header bytes separately while CS
            // stays asserted, followed by one or more quad data transfers.
            for &byte in tx {
                if self.header.len() < 4 {
                    self.header.push(byte);
                    if self.header.len() == 4 && matches!(self.header[0], 0x02|0x32) {
                        self.dcs.dc = false;
                        self.dcs.byte(self.header[2]);
                        self.dcs.dc = true;
                    }
                } else {
                    self.dcs.byte(byte);
                }
            }
        }
        vec![0xff; n]
    }
    fn display(&self) -> Option<(u32, u32, Vec<u16>, u64)> {
        let mut visible = self.dcs.gram.clone();
        visible.reverse();
        Some((self.w, self.h, visible, self.display_version()))
    }
    fn display_version(&self) -> u64 { self.dcs.pixels_written + self.dcs.state_changes }
    fn display_frames(&self) -> u64 { self.dcs.frames }
""" + src[src.index("    fn touch"):]
    return src


def generate(profiles):
    for chip, alias, model, generator in (
            ("esp32", '"cyd" | "esp32-2432s028"', "Cyd", classic),
            ("esp32s3", '"waveshare-lcd4b" | "lcd4b"', "WaveshareLcd4b", s3)):
        root = Path(chip, "src/board")
        path = root / "mod.rs"
        src = path.read_text()
        arms = []
        for i, board in enumerate(profiles):
            if board["chip"].lower().replace("-", "") != chip:
                continue
            name = f"aurago{i}"
            (root / (name + ".rs")).write_text(generator(board))
            src += f"\n#[allow(dead_code)] mod {name};\n"
            arms.append(f'  "{board["id"]}" => Some(Box::new({name}::{model}::new())),')
        if not arms:
            raise RuntimeError("no profiles for " + chip)
        key = alias + " =>"
        original = next(line.strip()[len(key):].strip().rstrip(",") for line in src.splitlines() if key in line)
        path.write_text(replace(src, key + " " + original, key + """ match std::env::var("CYD_SIM_BOARD").unwrap_or_default().as_str() {
""" + "\n".join(arms) + '\n  "" => ' + original + ',\n  _ => None,\n}'))
    # GT911 asserts INT for both the contact and its release. Otherwise
    # LovyanGFX retains the last reported point indefinitely on IRQ boards.
    i2c = Path("esp32s3/src/i2c.rs")
    i2c.write_text(replace(i2c.read_text(), "if a == 0x814e { tl.observe(); }",
                            "if a == 0x814e { tl.observe(); if !tl.down { tl.seen = false; } }"))
    # S3's generic input path updates the I2C device but does not propagate
    # a discrete INT pin. Drive the level on both web and scripted touches.
    soc = Path("esp32s3/src/soc.rs")
    src = soc.read_text()
    for event in ("touch_at(self.cycles, x, y, down)", "touch_contact(self.cycles, id, x, y, down)"):
        call = "self.board." + event + ";"
        src = replace(src, call, call + """
        if let Some((pin, level)) = self.board.touch_irq() { self.gpio_set_input(pin, level); }""")
    soc.write_text(src)
    # After the GT911 wakeup pulse the host releases INT to the controller.
    # A guest read of 0x814e can change the line without a new pointer event.
    # Sample its current level at GPIO_IN, independently of the output latch.
    for chip, address, marker in (
            ("esp32", "0x3ff4_403c", "let w = if a == WDEV_RND {"),
            ("esp32s3", "0x6000_403c", "if a >> 12 == 0x60028 { return self.sdmmc_read(addr); }")):
        bus = Path(chip, "src/bus.rs")
        sample = """
        if a == ADDRESS {
            if let Some((pin, level)) = self.board.touch_irq() {
                if pin < 32 {
                    let word = self.periph.read32(a);
                    return (word & !(1u32 << pin)) | ((level as u32) << pin);
                }
            }
        }
        """.replace("ADDRESS", address)
        bus.write_text(replace(bus.read_text(), marker, sample + marker))
    # In full duplex ESP32 clocks the read for MOSI_DLEN bits. LovyanGFX
    # leaves MISO_DLEN at zero for the 57-byte XPT2046 sample train.
    spi = Path("esp32/src/spi.rs")
    spi.write_text(replace(spi.read_text(), "let pin = self.regs.read(0x34);", """
        let rx_len = if user & 1 != 0 && user & USER_MISO != 0 && mosi_len > 0 {
            mosi_len
        } else { rx_len };
        let pin = self.regs.read(0x34);"""))
    # IDF 4 primes the LCD with a zero-length i80 transaction before
    # switching to continuous RGB. Complete it and latch TRANS_DONE.
    lcd = Path("esp32s3/src/periph.rs")
    lcd.write_text(replace(lcd.read_text(), "let was = self.lcd_running(); self.lcd_user = v;", """
                      let was = self.lcd_running();
                      self.lcd_user = v;
                      if v & (1 << 27) != 0 && self.lcd_ctrl & (1 << 31) == 0 {
                          self.lcd_user &= !(1 << 27);
                          self.int_raw |= 1 << 1;
                      }"""))
    # A running RGB timing generator emits VSYNC even when GDMA has not
    # supplied the first frame yet. LovyanGFX installs its restart descriptor
    # in that interrupt. Clock the missing pixels as black during underflow.
    dma = Path("esp32s3/src/bus/dma.rs")
    # Do not let a large CPU step read into the next scan before the VSYNC
    # handler restarts DMA. Its descriptor already skips the 17 FIFO pixels.
    src = replace(dma.read_text(), "if due < 512 { return; }", """
        if due < 512 { return; }
        let due = due.min(frame_bytes - self.periph.lcd_cam.lcd_line.len());""")
    dma.write_text(replace(src, "while self.periph.lcd_cam.lcd_line.len() >= frame_bytes {", """
        if n < due {
            let line = &mut self.periph.lcd_cam.lcd_line;
            line.resize(line.len() + (due - n).min(frame_bytes), 0);
        }
        while self.periph.lcd_cam.lcd_line.len() >= frame_bytes {"""))
    # Even interactive runs have no container network. Only a granted TCP
    # destination reaches the private, per-run stdio relay on loopback.
    path = Path("esp-soc/src/nat/std_transport.rs")
    src = replace(path.read_text(), "let pending = connect(SocketAddr::V4(dst))?;", """
        if std::env::var("CYD_SIM_TARGET").ok()?.parse::<SocketAddrV4>().ok()? != dst { return None; }
        let pending = connect("127.0.0.1:8792".parse().ok()?)?;""")
    start = src.index("    fn udp_open(")
    end = src.index("    fn udp_send(", start)
    path.write_text(src[:start] + """    fn udp_open(&mut self, _dst: SocketAddrV4) -> io::Result<FlowId> {
        Err(io::Error::from(ErrorKind::PermissionDenied))
    }
""" + src[end:])


if __name__ == "__main__":
    generate([json.loads(f.read_text()) for f in sorted(Path(sys.argv[1]).glob("*.json"))])
