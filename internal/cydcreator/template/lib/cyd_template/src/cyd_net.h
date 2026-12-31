// cyd_net.h - network clients with a wall-clock deadline per request.
//
// HTTPClient limits only single waits: it reads a body while connected() with
// no time limit, so a server that goes silent or drips bytes would hold the one
// worker task (app requests, heartbeat, OTA) forever. These clients look closed
// once the deadline has passed, which ends every loop inside HTTPClient. The
// socket itself is closed by the client's destructor.
#pragma once
#include <Arduino.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>

namespace cyd {
namespace net {

struct Deadline {
  uint32_t start;  // millis()
  uint32_t budget_ms;
  bool hit;  // set once the client refused something because time was up
  bool expired() {
    if (!hit && millis() - start >= budget_ms) hit = true;  // wrap-safe
    return hit;
  }
};

template <class Base>
class DeadlineClient : public Base {
 public:
  explicit DeadlineClient(Deadline& deadline) : deadline_(deadline) {}
  using Base::connect;
  using Base::read;

  // No further connect: call it once the pin of this connection is verified.
  void seal() { sealed_ = true; }

  // HTTPClient connects again whenever connected() is false (redirect hops too).
  int connect(const char* host, uint16_t port, int32_t timeout_ms) override {
    if (sealed_ || cut()) {
      this->stop();
      return 0;
    }
    return Base::connect(host, port, timeout_ms);
  }
  int available() override { return cut() ? 0 : Base::available(); }
  uint8_t connected() override { return cut() ? 0 : Base::connected(); }
  int read(uint8_t* buf, size_t size) override {
    int n = cut() ? -1 : Base::read(buf, size);
    // Stream's timed reads poll without a pause; let the idle task run.
    if (n <= 0 && size > 0) delay(1);
    return n;
  }

 private:
  bool cut() {
    if (!deadline_.expired()) return false;
    this->Stream::setTimeout(0);  // a readBytes/readStringUntil in progress gives up at once
    return true;
  }
  Deadline& deadline_;
  bool sealed_ = false;
};

}  // namespace net
}  // namespace cyd
