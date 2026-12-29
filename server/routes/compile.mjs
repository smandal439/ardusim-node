import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  FIRMWARE_BOARDS,
  getFirmwareBoardConfig,
  isEsp32FirmwareBoard,
} from '../../shared/firmwareBoards.mjs';
import {
  resolveArduinoCliPath,
  resolveArduinoDataDir,
  resolveArduinoUserDir,
  resolveQemuBinary,
} from '../utils/toolchains.mjs';

const VALID_FQBN_RE = /^[a-zA-Z0-9_.-]+:[a-zA-Z0-9_.-]+:[a-zA-Z0-9_.-]+(?::[a-zA-Z0-9_=.,-]+)?$/;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9_.-]+\.(ino|h|hpp|c|cpp)$/i;
const VALID_FLASH_ID_RE = /^[a-f0-9]{16,64}$/;
const VALID_LIB_QUERY_RE = /^[a-zA-Z0-9 _.-]{1,80}$/;
const VALID_LIB_NAME_RE = /^[a-zA-Z0-9 _.+()/-]{1,100}$/;
const VALID_LIB_VER_RE = /^[a-zA-Z0-9._+-]{1,32}$/;
const MAX_CACHE_ENTRIES = 64;
const MAX_DISK_ARTIFACTS = 128;
const MAX_FLASH_ENTRIES = 64;
const COMPILE_TIMEOUT_MS = 120_000;
const ESP32_COMPILE_TIMEOUT_MS = 480_000;
const LIB_OP_TIMEOUT_MS = 120_000;
const STATUS_CACHE_TTL_MS = 30_000;
const ESP32_FLASH_SIZE_BYTES = 4 * 1024 * 1024;
const ESP32_WRAP_FLAGS = [
  '-Wl,--wrap=pinMode',
  '-Wl,--wrap=digitalWrite',
  '-Wl,--wrap=digitalRead',
  '-Wl,--wrap=analogWrite',
  '-Wl,--wrap=analogRead',
  '-Wl,--wrap=ledcAttach',
  '-Wl,--wrap=ledcAttachChannel',
  '-Wl,--wrap=ledcWrite',
  '-Wl,--wrap=ledcWriteTone',
  '-Wl,--wrap=ledcDetach',
  '-Wl,--wrap=pulseIn',
  '-Wl,--wrap=pulseInLong',
].join(' ');

const ESP32_I2C_WRAP_FLAGS = [
  '-Wl,--wrap=i2cInit',
  '-Wl,--wrap=i2cDeinit',
  '-Wl,--wrap=i2cIsInit',
  '-Wl,--wrap=i2cSetClock',
  '-Wl,--wrap=i2cGetClock',
  '-Wl,--wrap=i2cWrite',
  '-Wl,--wrap=i2cRead',
  '-Wl,--wrap=i2cWriteReadNonStop',
].join(' ');

const ESP32_WIFI_WRAP_FLAGS = [
  '-Wl,--wrap=esp_phy_enable',
  '-Wl,--wrap=esp_phy_disable',
  '-Wl,--wrap=esp_wifi_init',
  '-Wl,--wrap=esp_wifi_deinit',
  '-Wl,--wrap=esp_wifi_set_storage',
  '-Wl,--wrap=esp_wifi_set_mode',
  '-Wl,--wrap=esp_wifi_get_mode',
  '-Wl,--wrap=esp_wifi_start',
  '-Wl,--wrap=esp_wifi_stop',
  '-Wl,--wrap=esp_wifi_connect',
  '-Wl,--wrap=esp_wifi_disconnect',
  '-Wl,--wrap=esp_wifi_set_config',
  '-Wl,--wrap=esp_wifi_get_config',
  '-Wl,--wrap=esp_wifi_set_ps',
  '-Wl,--wrap=esp_wifi_get_ps',
  '-Wl,--wrap=esp_wifi_set_bandwidth',
  '-Wl,--wrap=esp_wifi_get_channel',
  '-Wl,--wrap=esp_wifi_set_channel',
  '-Wl,--wrap=esp_wifi_scan_start',
  '-Wl,--wrap=esp_wifi_scan_stop',
  '-Wl,--wrap=esp_wifi_scan_get_ap_num',
  '-Wl,--wrap=esp_wifi_scan_get_ap_records',
  '-Wl,--wrap=esp_wifi_get_mac',
  '-Wl,--wrap=esp_wifi_sta_get_ap_info',
  '-Wl,--wrap=esp_wifi_sta_get_rssi',
  '-Wl,--wrap=esp_wifi_set_default_wifi_sta_handlers',
  '-Wl,--wrap=esp_wifi_set_default_wifi_ap_handlers',
  '-Wl,--wrap=esp_wifi_clear_default_wifi_driver_and_handlers',
  '-Wl,--wrap=esp_netif_attach_wifi_station',
  '-Wl,--wrap=esp_netif_attach_wifi_ap',
].join(' ');

const ARDUSIM_QEMU_BRIDGE_CPP = `#include <Arduino.h>
#include "driver/uart.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#if defined(__XTENSA__)
#include "esp_freertos_hooks.h"
extern "C" uint32_t esp_rom_get_cpu_ticks_per_us();

// Under QEMU without icount, CCOUNT can advance past CCOMPARE0 during boot,
// stalling FreeRTOS ticks for a full 32-bit wrap (~17.9s @ 240 MHz) on first delay().
static bool IRAM_ATTR qemuSyncTickTimer() {
  uint32_t ticksPerUs = esp_rom_get_cpu_ticks_per_us();
  if (ticksPerUs == 0) ticksPerUs = 240;
  uint32_t tickCycles = (ticksPerUs * 1000000U) / configTICK_RATE_HZ;
  uint32_t maxAhead = tickCycles * 4U;
  uint32_t ps = portSET_INTERRUPT_MASK_FROM_ISR();
  uint32_t cc = 0;
  uint32_t cmp0 = 0;
  asm volatile("rsr %0, ccount" : "=a"(cc));
  asm volatile("rsr %0, ccompare0" : "=a"(cmp0));
  if ((uint32_t)(cmp0 - cc) > maxAhead) {
    uint32_t next = cc + tickCycles;
    asm volatile("wsr %0, ccompare0; esync" :: "a"(next));
  }
  portCLEAR_INTERRUPT_MASK_FROM_ISR(ps);
  return true;
}

__attribute__((constructor)) static void registerQemuTickFix() {
  for (UBaseType_t cpu = 0; cpu < portNUM_PROCESSORS; cpu++) {
    esp_register_freertos_idle_hook_for_cpu(qemuSyncTickTimer, cpu);
  }
}
#endif

extern "C" {
  void __real_pinMode(uint8_t pin, uint8_t mode);
  void __real_digitalWrite(uint8_t pin, uint8_t val);
  int __real_digitalRead(uint8_t pin);
  void __real_analogWrite(uint8_t pin, int value);
  int __real_analogRead(uint8_t pin);
  bool __real_ledcAttach(uint8_t pin, uint32_t freq, uint8_t resolution);
  bool __real_ledcAttachChannel(uint8_t pin, uint32_t freq, uint8_t resolution, uint8_t channel);
  bool __real_ledcWrite(uint8_t pin, uint32_t duty);
  uint32_t __real_ledcWriteTone(uint8_t pin, uint32_t freq);
  bool __real_ledcDetach(uint8_t pin);
  unsigned long __real_pulseIn(uint8_t pin, uint8_t state, unsigned long timeout);
  unsigned long __real_pulseInLong(uint8_t pin, uint8_t state, unsigned long timeout);
}

static volatile bool g_uart1Ready = false;
static volatile int8_t g_lastDigitalOut[64];
static volatile bool g_pinIsOutput[64];
static volatile int8_t g_virtPinState[64];
static volatile bool g_hasVirtPinState[64];
static volatile int16_t g_virtAdcValue[64];
static volatile bool g_hasVirtAdcValue[64];
static volatile uint32_t g_virtPulseUs[64];
static volatile bool g_hasVirtPulseUs[64];
static volatile uint32_t g_ledcFreq[64];
static volatile uint8_t g_ledcRes[64];
static char g_rxBuf[256];
static int g_rxLen = 0;
static volatile bool g_i2cReadReady = false;
static volatile bool g_i2cReadOk = false;
static uint8_t g_i2cReadBuf[64];
static volatile int g_i2cReadLen = 0;

static int hexNibble(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

static void ensureUart1() {
  if (g_uart1Ready) return;
  for (int i = 0; i < 64; i++) {
    g_lastDigitalOut[i] = -1;
  }
  uart_config_t cfg = {};
  cfg.baud_rate = 115200;
  cfg.data_bits = UART_DATA_8_BITS;
  cfg.parity = UART_PARITY_DISABLE;
  cfg.stop_bits = UART_STOP_BITS_1;
  cfg.flow_ctrl = UART_HW_FLOWCTRL_DISABLE;
  uart_param_config(UART_NUM_1, &cfg);
  if (uart_driver_install(UART_NUM_1, 512, 0, 0, NULL, 0) == ESP_OK) {
    g_uart1Ready = true;
  }
}

static void sendTelemetry(const char *msg) {
  if (!msg || xPortInIsrContext()) return;
  ensureUart1();
  if (!g_uart1Ready) return;
  uart_write_bytes(UART_NUM_1, msg, strlen(msg));
}

static void handleUart1Line(const char *line) {
  if (!line || !line[0] || line[1] != ':') return;
  const char kind = line[0];
  if (kind == 'R') {
    const char *hex = line + 2;
    if (strcmp(hex, "ERR") == 0) {
      g_i2cReadOk = false;
      g_i2cReadLen = 0;
      g_i2cReadReady = true;
      return;
    }
    int count = 0;
    for (int i = 0; hex[i] && hex[i + 1] && count < (int)sizeof(g_i2cReadBuf); i += 2) {
      int hi = hexNibble(hex[i]);
      int lo = hexNibble(hex[i + 1]);
      if (hi < 0 || lo < 0) break;
      g_i2cReadBuf[count++] = (uint8_t)((hi << 4) | lo);
    }
    g_i2cReadLen = count;
    g_i2cReadOk = count > 0;
    g_i2cReadReady = true;
    return;
  }
  if (kind != 'I' && kind != 'A' && kind != 'H') return;
  const char *sep = strchr(line + 2, ':');
  if (!sep) return;
  int pin = atoi(line + 2);
  int val = atoi(sep + 1);
  if (pin < 0 || pin >= 64) return;
  if (kind == 'I') {
    g_virtPinState[pin] = val ? 1 : 0;
    g_hasVirtPinState[pin] = true;
  } else if (kind == 'H') {
    g_virtPulseUs[pin] = val > 0 ? (uint32_t)val : 0;
    g_hasVirtPulseUs[pin] = val > 0;
  } else {
    if (val < 0) val = 0;
    if (val > 4095) val = 4095;
    g_virtAdcValue[pin] = (int16_t)val;
    g_hasVirtAdcValue[pin] = true;
  }
}

static void pollUart1() {
  if (xPortInIsrContext()) return;
  ensureUart1();
  if (!g_uart1Ready) return;
  uint8_t ch = 0;
  while (uart_read_bytes(UART_NUM_1, &ch, 1, 0) > 0) {
    if (ch == '\\n' || ch == '\\r') {
      if (g_rxLen > 0) {
        g_rxBuf[g_rxLen] = '\\0';
        handleUart1Line(g_rxBuf);
        g_rxLen = 0;
      }
    } else if (g_rxLen < (int)sizeof(g_rxBuf) - 1) {
      g_rxBuf[g_rxLen++] = (char)ch;
    } else {
      g_rxLen = 0;
    }
  }
}

extern "C" void ardusim_uart1_send(const char *msg) {
  sendTelemetry(msg);
}

extern "C" bool ardusim_uart1_i2c_read(uint16_t addr, uint8_t reg, uint8_t *buf, size_t len, uint32_t timeoutMs) {
  if (!buf || len == 0 || len > sizeof(g_i2cReadBuf) || xPortInIsrContext()) return false;
  ensureUart1();
  if (!g_uart1Ready) return false;
  g_i2cReadReady = false;
  g_i2cReadOk = false;
  g_i2cReadLen = 0;
  char cmd[32];
  snprintf(cmd, sizeof(cmd), "I2R:%02X:%02X:%u\\n", (unsigned)(addr & 0x7F), (unsigned)reg, (unsigned)len);
  uart_write_bytes(UART_NUM_1, cmd, strlen(cmd));
  uint32_t waitMs = timeoutMs > 200 ? 200 : (timeoutMs < 30 ? 30 : timeoutMs);
  TickType_t deadline = xTaskGetTickCount() + pdMS_TO_TICKS(waitMs);
  while (!g_i2cReadReady && (int32_t)(deadline - xTaskGetTickCount()) > 0) {
    pollUart1();
    if (g_i2cReadReady) break;
    vTaskDelay(1);
  }
  if (!g_i2cReadReady || !g_i2cReadOk || g_i2cReadLen < (int)len) return false;
  memcpy(buf, g_i2cReadBuf, len);
  return true;
}

extern "C" void __wrap_pinMode(uint8_t pin, uint8_t mode) {
  if (pin < 64) {
    g_lastDigitalOut[pin] = -1;
    g_pinIsOutput[pin] = (mode & 0x02) != 0;
  }
  char buf[32];
  snprintf(buf, sizeof(buf), "M:%u:%u\\n", (unsigned)pin, (unsigned)mode);
  sendTelemetry(buf);
  __real_pinMode(pin, mode);
}

extern "C" void __wrap_digitalWrite(uint8_t pin, uint8_t val) {
  int b = val ? 1 : 0;
  if (pin >= 64 || g_lastDigitalOut[pin] != b) {
    if (pin < 64) g_lastDigitalOut[pin] = (int8_t)b;
    char buf[32];
    snprintf(buf, sizeof(buf), "P:%u:%d\\n", (unsigned)pin, b);
    sendTelemetry(buf);
  }
  __real_digitalWrite(pin, val);
}

extern "C" int __wrap_digitalRead(uint8_t pin) {
  pollUart1();
  int realVal = __real_digitalRead(pin);
  if (pin < 64) {
    if (g_hasVirtPinState[pin]) return g_virtPinState[pin];
    if (g_pinIsOutput[pin] && g_lastDigitalOut[pin] >= 0) return g_lastDigitalOut[pin];
  }
  return realVal;
}

extern "C" void __wrap_analogWrite(uint8_t pin, int value) {
  int clamped = value < 0 ? 0 : (value > 255 ? 255 : value);
  if (pin < 64) g_lastDigitalOut[pin] = -1;
  char buf[32];
  snprintf(buf, sizeof(buf), "W:%u:%d\\n", (unsigned)pin, clamped);
  sendTelemetry(buf);
  __real_analogWrite(pin, value);
}

extern "C" int __wrap_analogRead(uint8_t pin) {
  pollUart1();
  if (pin < 64 && g_hasVirtAdcValue[pin]) {
    return g_virtAdcValue[pin];
  }
  return __real_analogRead(pin);
}

extern "C" bool __wrap_ledcAttach(uint8_t pin, uint32_t freq, uint8_t resolution) {
  if (pin < 64) {
    g_ledcFreq[pin] = freq;
    g_ledcRes[pin] = resolution;
  }
  return __real_ledcAttach(pin, freq, resolution);
}

extern "C" bool __wrap_ledcAttachChannel(uint8_t pin, uint32_t freq, uint8_t resolution, uint8_t channel) {
  if (pin < 64) {
    g_ledcFreq[pin] = freq;
    g_ledcRes[pin] = resolution;
  }
  return __real_ledcAttachChannel(pin, freq, resolution, channel);
}

extern "C" bool __wrap_ledcWrite(uint8_t pin, uint32_t duty) {
  if (pin < 64) {
    uint8_t res = g_ledcRes[pin] > 0 && g_ledcRes[pin] <= 20 ? g_ledcRes[pin] : 8;
    uint32_t maxDuty = (1UL << res) - 1UL;
    if (maxDuty == 0) maxDuty = 255;
    uint32_t freq = g_ledcFreq[pin];
    if (freq >= 30 && freq <= 100 && duty > 0) {
      double dutyUs = ((double)duty / (double)maxDuty) * (1000000.0 / (double)freq);
      if (dutyUs >= 450.0 && dutyUs <= 2600.0) {
        int angle = (int)(((dutyUs - 544.0) / (2400.0 - 544.0)) * 180.0 + 0.5);
        if (angle < 0) angle = 0;
        if (angle > 180) angle = 180;
        char buf[32];
        snprintf(buf, sizeof(buf), "S:%u:%d\\n", (unsigned)pin, angle);
        sendTelemetry(buf);
        return __real_ledcWrite(pin, duty);
      }
    }
    int pwm255 = (int)((duty * 255UL) / maxDuty);
    if (pwm255 < 0) pwm255 = 0;
    if (pwm255 > 255) pwm255 = 255;
    char buf[32];
    snprintf(buf, sizeof(buf), "W:%u:%d\\n", (unsigned)pin, pwm255);
    sendTelemetry(buf);
  }
  return __real_ledcWrite(pin, duty);
}

extern "C" uint32_t __wrap_ledcWriteTone(uint8_t pin, uint32_t freq) {
  if (pin < 64) {
    g_ledcFreq[pin] = freq;
    char buf[32];
    snprintf(buf, sizeof(buf), "T:%u:%u\\n", (unsigned)pin, (unsigned)freq);
    sendTelemetry(buf);
  }
  return __real_ledcWriteTone(pin, freq);
}

extern "C" bool __wrap_ledcDetach(uint8_t pin) {
  if (pin < 64) {
    g_ledcFreq[pin] = 0;
    g_ledcRes[pin] = 0;
    char buf[32];
    snprintf(buf, sizeof(buf), "T:%u:0\\n", (unsigned)pin);
    sendTelemetry(buf);
  }
  return __real_ledcDetach(pin);
}

extern "C" unsigned long __wrap_pulseIn(uint8_t pin, uint8_t state, unsigned long timeout) {
  pollUart1();
  if (pin < 64 && g_hasVirtPulseUs[pin] && state) {
    uint32_t us = g_virtPulseUs[pin];
    if (us > 0 && us <= timeout) return (unsigned long)us;
    return 0;
  }
  return __real_pulseIn(pin, state, timeout);
}

extern "C" unsigned long __wrap_pulseInLong(uint8_t pin, uint8_t state, unsigned long timeout) {
  pollUart1();
  if (pin < 64 && g_hasVirtPulseUs[pin] && state) {
    uint32_t us = g_virtPulseUs[pin];
    if (us > 0 && us <= timeout) return (unsigned long)us;
    return 0;
  }
  return __real_pulseInLong(pin, state, timeout);
}
`;

const ARDUSIM_QEMU_I2C_BRIDGE_CPP = `#include <Arduino.h>
#include "esp32-hal-i2c.h"
#include <stdio.h>

extern "C" {
  void ardusim_uart1_send(const char *msg);
  bool ardusim_uart1_i2c_read(uint16_t addr, uint8_t reg, uint8_t *buf, size_t len, uint32_t timeoutMs);
}

static bool g_i2cInited[2] = {false, false};
static uint32_t g_i2cFreq[2] = {100000, 100000};
static uint8_t g_i2cReg[128] = {0};

extern "C" esp_err_t __wrap_i2cInit(uint8_t i2c_num, int8_t sda, int8_t scl, uint32_t clk_speed) {
  (void)sda; (void)scl;
  if (i2c_num < 2) {
    g_i2cInited[i2c_num] = true;
    if (clk_speed > 0) g_i2cFreq[i2c_num] = clk_speed;
  }
  return ESP_OK;
}

extern "C" esp_err_t __wrap_i2cDeinit(uint8_t i2c_num) {
  if (i2c_num < 2) g_i2cInited[i2c_num] = false;
  return ESP_OK;
}

extern "C" bool __wrap_i2cIsInit(uint8_t i2c_num) {
  return i2c_num < 2 ? g_i2cInited[i2c_num] : false;
}

extern "C" esp_err_t __wrap_i2cSetClock(uint8_t i2c_num, uint32_t frequency) {
  if (i2c_num < 2 && frequency > 0) g_i2cFreq[i2c_num] = frequency;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_i2cGetClock(uint8_t i2c_num, uint32_t *frequency) {
  if (frequency) *frequency = (i2c_num < 2) ? g_i2cFreq[i2c_num] : 100000;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_i2cWrite(uint8_t i2c_num, uint16_t address, const uint8_t *buff, size_t size, uint32_t timeOutMillis) {
  (void)i2c_num; (void)timeOutMillis;
  uint8_t a = (uint8_t)(address & 0x7F);
  if (size == 1 && buff) {
    g_i2cReg[a] = buff[0];
  }
  static char msg[2200];
  int pos = snprintf(msg, sizeof(msg), "I2W:%02X:", (unsigned)a);
  size_t limit = size > 1032 ? 1032 : size;
  for (size_t i = 0; i < limit && pos < (int)sizeof(msg) - 3; i++) {
    pos += snprintf(msg + pos, sizeof(msg) - pos, "%02X", (unsigned)buff[i]);
  }
  if (pos < (int)sizeof(msg) - 1) {
    msg[pos++] = '\\n';
    msg[pos] = '\\0';
  }
  ardusim_uart1_send(msg);
  return ESP_OK;
}

extern "C" esp_err_t __wrap_i2cRead(uint8_t i2c_num, uint16_t address, uint8_t *buff, size_t size, uint32_t timeOutMillis, size_t *readCount) {
  (void)i2c_num;
  uint8_t a = (uint8_t)(address & 0x7F);
  if (readCount) *readCount = 0;
  if (!buff || size == 0) return ESP_OK;
  if (!ardusim_uart1_i2c_read(a, g_i2cReg[a], buff, size, timeOutMillis)) {
    return ESP_FAIL;
  }
  if (readCount) *readCount = size;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_i2cWriteReadNonStop(uint8_t i2c_num, uint16_t address, const uint8_t *wbuff, size_t wsize, uint8_t *rbuff, size_t rsize, uint32_t timeOutMillis, size_t *readCount) {
  (void)i2c_num;
  uint8_t a = (uint8_t)(address & 0x7F);
  if (wsize >= 1 && wbuff) g_i2cReg[a] = wbuff[0];
  if (readCount) *readCount = 0;
  if (!rbuff || rsize == 0) return ESP_OK;
  if (!ardusim_uart1_i2c_read(a, g_i2cReg[a], rbuff, rsize, timeOutMillis)) {
    return ESP_FAIL;
  }
  if (readCount) *readCount = rsize;
  return ESP_OK;
}
`;

const ARDUSIM_QEMU_WIFI_BRIDGE_CPP = `#include <Arduino.h>
#include <esp_err.h>
#include <esp_event.h>
#include <esp_netif.h>
#include <esp_wifi.h>
#include <esp_wifi_default.h>
#include <lwip/ip_addr.h>
#include <string.h>

static bool g_wifiInited = false;
static bool g_wifiStarted = false;
static wifi_mode_t g_wifiMode = WIFI_MODE_NULL;
static wifi_ps_type_t g_wifiPs = WIFI_PS_NONE;
static wifi_config_t g_staCfg = {};
static wifi_config_t g_apCfg = {};
static uint8_t g_primaryChan = 6;
static const uint8_t g_staMac[6] = {0x24, 0x6F, 0x28, 0xAA, 0xBB, 0xCC};
static const uint8_t g_apMac[6] = {0x24, 0x6F, 0x28, 0xAA, 0xBB, 0xCD};

extern "C" void __wrap_esp_phy_enable(void) {}
extern "C" void __wrap_esp_phy_disable(void) {}

extern "C" esp_err_t __wrap_esp_wifi_init(const wifi_init_config_t *config) {
  (void)config;
  g_wifiInited = true;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_deinit(void) {
  g_wifiInited = false;
  g_wifiStarted = false;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_set_storage(wifi_storage_t storage) {
  (void)storage;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_set_mode(wifi_mode_t mode) {
  g_wifiMode = mode;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_get_mode(wifi_mode_t *mode) {
  if (mode) *mode = g_wifiMode;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_set_config(wifi_interface_t interface, wifi_config_t *conf) {
  if (!conf) return ESP_ERR_INVALID_ARG;
  if (interface == WIFI_IF_STA) memcpy(&g_staCfg, conf, sizeof(wifi_config_t));
  else if (interface == WIFI_IF_AP) memcpy(&g_apCfg, conf, sizeof(wifi_config_t));
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_get_config(wifi_interface_t interface, wifi_config_t *conf) {
  if (!conf) return ESP_ERR_INVALID_ARG;
  if (interface == WIFI_IF_STA) memcpy(conf, &g_staCfg, sizeof(wifi_config_t));
  else if (interface == WIFI_IF_AP) memcpy(conf, &g_apCfg, sizeof(wifi_config_t));
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_start(void) {
  if (!g_wifiInited) g_wifiInited = true;
  g_wifiStarted = true;
  if (g_wifiMode == WIFI_MODE_NULL) g_wifiMode = WIFI_MODE_STA;
  if (g_wifiMode == WIFI_MODE_STA || g_wifiMode == WIFI_MODE_APSTA) {
    esp_event_post(WIFI_EVENT, WIFI_EVENT_STA_START, NULL, 0, portMAX_DELAY);
  }
  if (g_wifiMode == WIFI_MODE_AP || g_wifiMode == WIFI_MODE_APSTA) {
    esp_event_post(WIFI_EVENT, WIFI_EVENT_AP_START, NULL, 0, portMAX_DELAY);
  }
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_stop(void) {
  g_wifiStarted = false;
  esp_event_post(WIFI_EVENT, WIFI_EVENT_STA_STOP, NULL, 0, portMAX_DELAY);
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_connect(void) {
  if (!g_wifiStarted) __wrap_esp_wifi_start();
  wifi_event_sta_connected_t ev = {};
  size_t ssidLen = strnlen((const char *)g_staCfg.sta.ssid, sizeof(ev.ssid));
  memcpy(ev.ssid, g_staCfg.sta.ssid, ssidLen);
  ev.ssid_len = (uint8_t)ssidLen;
  memcpy(ev.bssid, g_apMac, 6);
  ev.channel = g_primaryChan;
  ev.authmode = WIFI_AUTH_WPA2_PSK;
  esp_event_post(WIFI_EVENT, WIFI_EVENT_STA_CONNECTED, &ev, sizeof(ev), portMAX_DELAY);

  esp_netif_t *sta = esp_netif_get_handle_from_ifkey("WIFI_STA_DEF");
  if (sta) {
    esp_netif_ip_info_t ipInfo = {};
    IP4_ADDR(&ipInfo.ip, 192, 168, 1, 100);
    IP4_ADDR(&ipInfo.gw, 192, 168, 1, 1);
    IP4_ADDR(&ipInfo.netmask, 255, 255, 255, 0);
    esp_netif_dhcpc_stop(sta);
    esp_netif_set_ip_info(sta, &ipInfo);
    ip_event_got_ip_t got = {};
    got.esp_netif = sta;
    got.ip_info = ipInfo;
    got.ip_changed = true;
    esp_event_post(IP_EVENT, IP_EVENT_STA_GOT_IP, &got, sizeof(got), portMAX_DELAY);
  }
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_disconnect(void) {
  wifi_event_sta_disconnected_t ev = {};
  ev.reason = WIFI_REASON_ASSOC_LEAVE;
  esp_event_post(WIFI_EVENT, WIFI_EVENT_STA_DISCONNECTED, &ev, sizeof(ev), portMAX_DELAY);
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_set_ps(wifi_ps_type_t type) {
  g_wifiPs = type;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_get_ps(wifi_ps_type_t *type) {
  if (type) *type = g_wifiPs;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_set_bandwidth(wifi_interface_t ifx, wifi_bandwidth_t bw) {
  (void)ifx; (void)bw;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_get_channel(uint8_t *primary, wifi_second_chan_t *second) {
  if (primary) *primary = g_primaryChan;
  if (second) *second = WIFI_SECOND_CHAN_NONE;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_set_channel(uint8_t primary, wifi_second_chan_t second) {
  (void)second;
  g_primaryChan = primary;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_scan_start(const wifi_scan_config_t *config, bool block) {
  (void)config; (void)block;
  wifi_event_sta_scan_done_t done = {};
  done.status = 0;
  done.number = 1;
  done.scan_id = 1;
  esp_event_post(WIFI_EVENT, WIFI_EVENT_SCAN_DONE, &done, sizeof(done), portMAX_DELAY);
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_scan_stop(void) { return ESP_OK; }

extern "C" esp_err_t __wrap_esp_wifi_scan_get_ap_num(uint16_t *number) {
  if (number) *number = 1;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_scan_get_ap_records(uint16_t *number, wifi_ap_record_t *ap_records) {
  if (!number || !ap_records || *number == 0) return ESP_OK;
  memset(&ap_records[0], 0, sizeof(wifi_ap_record_t));
  memcpy(ap_records[0].bssid, g_apMac, 6);
  strcpy((char *)ap_records[0].ssid, "ArduSimNet");
  ap_records[0].primary = 6;
  ap_records[0].rssi = -45;
  ap_records[0].authmode = WIFI_AUTH_WPA2_PSK;
  *number = 1;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_get_mac(wifi_interface_t ifx, uint8_t mac[6]) {
  if (mac) memcpy(mac, ifx == WIFI_IF_AP ? g_apMac : g_staMac, 6);
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_sta_get_ap_info(wifi_ap_record_t *ap_info) {
  if (!ap_info) return ESP_ERR_INVALID_ARG;
  memset(ap_info, 0, sizeof(wifi_ap_record_t));
  memcpy(ap_info->bssid, g_apMac, 6);
  strncpy((char *)ap_info->ssid, (const char *)g_staCfg.sta.ssid, sizeof(ap_info->ssid) - 1);
  ap_info->primary = g_primaryChan;
  ap_info->rssi = -45;
  ap_info->authmode = WIFI_AUTH_WPA2_PSK;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_sta_get_rssi(int *rssi) {
  if (rssi) *rssi = -45;
  return ESP_OK;
}

extern "C" esp_err_t __wrap_esp_wifi_set_default_wifi_sta_handlers(void) { return ESP_OK; }
extern "C" esp_err_t __wrap_esp_wifi_set_default_wifi_ap_handlers(void) { return ESP_OK; }
extern "C" esp_err_t __wrap_esp_wifi_clear_default_wifi_driver_and_handlers(void *esp_netif) { (void)esp_netif; return ESP_OK; }
extern "C" esp_err_t __wrap_esp_netif_attach_wifi_station(esp_netif_t *esp_netif) { (void)esp_netif; return ESP_OK; }
extern "C" esp_err_t __wrap_esp_netif_attach_wifi_ap(esp_netif_t *esp_netif) { (void)esp_netif; return ESP_OK; }
`;

export function createEsp32FlashStore(options = {}) {
  const persistent = Boolean(options.persistent);
  const maxEntries = options.maxEntries || MAX_FLASH_ENTRIES;
  const baseDir = options.flashDir
    || path.join(os.tmpdir(), `ardusim-esp32-flash-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
  const entries = new Map();

  function put(flashId, buffer) {
    if (!VALID_FLASH_ID_RE.test(flashId)) {
      throw new Error('Invalid flashId');
    }
    fs.mkdirSync(baseDir, { recursive: true });
    if (entries.size >= maxEntries && !entries.has(flashId)) {
      const oldestId = entries.keys().next().value;
      const oldest = entries.get(oldestId);
      entries.delete(oldestId);
      if (oldest?.filePath) {
        try { fs.rmSync(oldest.filePath, { force: true }); } catch { /* ignore */ }
      }
    }
    const filePath = path.join(baseDir, `${flashId}.merged.bin`);
    fs.writeFileSync(filePath, buffer);
    entries.set(flashId, { filePath, size: buffer.length });
    return filePath;
  }

  function getFlashPath(flashId) {
    if (typeof flashId !== 'string' || !VALID_FLASH_ID_RE.test(flashId)) return null;
    const item = entries.get(flashId);
    if (item && fs.existsSync(item.filePath)) return item.filePath;
    if (persistent) {
      const diskPath = path.join(baseDir, `${flashId}.merged.bin`);
      if (fs.existsSync(diskPath)) {
        try {
          const stat = fs.statSync(diskPath);
          entries.set(flashId, { filePath: diskPath, size: stat.size });
        } catch {
          return null;
        }
        return diskPath;
      }
    }
    return null;
  }

  function clear() {
    entries.clear();
    if (fs.existsSync(baseDir)) {
      try {
        for (const name of fs.readdirSync(baseDir)) {
          if (name.endsWith('.merged.bin')) {
            fs.rmSync(path.join(baseDir, name), { force: true });
          }
        }
      } catch { /* ignore */ }
    }
  }

  function cleanup() {
    entries.clear();
    if (!persistent) {
      try { fs.rmSync(baseDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }

  return { baseDir, persistent, put, getFlashPath, clear, cleanup };
}

function inferEsp32Machine(fqbn) {
  const lower = String(fqbn || '').toLowerCase();
  if (lower.includes('esp32s3')) return 'esp32s3';
  if (lower.includes('esp32c3')) return 'esp32c3';
  return 'esp32';
}

function buildMergedEsp32Flash(outDir, outputs, { machine = 'esp32', ignoreMerged = false } = {}) {
  if (!ignoreMerged) {
    const mergedName = outputs.find((f) => f.toLowerCase().endsWith('.merged.bin'));
    if (mergedName) {
      return fs.readFileSync(path.join(outDir, mergedName));
    }
  }

  const findAppBin = () => outputs.find((f) => {
    const low = f.toLowerCase();
    return low.endsWith('.ino.bin');
  }) || outputs.find((f) => {
    const low = f.toLowerCase();
    return low.endsWith('.bin')
      && !low.includes('bootloader')
      && !low.includes('partitions')
      && !low.includes('merged')
      && !low.includes('boot_app0')
      && !low.includes('srmodels');
  });

  const appName = findAppBin();
  if (!appName) return null;

  const image = Buffer.alloc(ESP32_FLASH_SIZE_BYTES, 0xff);
  const copySection = (fileName, offset) => {
    if (!fileName || !Number.isFinite(offset) || offset < 0 || offset >= image.length) return false;
    const fullPath = path.join(outDir, fileName);
    if (!fs.existsSync(fullPath)) return false;
    const data = fs.readFileSync(fullPath);
    data.copy(image, offset, 0, Math.min(data.length, image.length - offset));
    return true;
  };

  const flashArgsPath = path.join(outDir, 'flash_args');
  let copiedFromFlashArgs = false;
  if (fs.existsSync(flashArgsPath)) {
    try {
      const lines = fs.readFileSync(flashArgsPath, 'utf8').split(/\r?\n/);
      let copiedApp = false;
      for (const line of lines) {
        const m = line.trim().match(/^0x([0-9a-f]+)\s+(\S+)$/i);
        if (!m) continue;
        const offset = Number.parseInt(m[1], 16);
        const fileName = m[2];
        if (copySection(fileName, offset) && fileName.toLowerCase() === appName.toLowerCase()) {
          copiedApp = true;
        }
      }
      copiedFromFlashArgs = copiedApp;
    } catch {
      copiedFromFlashArgs = false;
    }
  }

  if (!copiedFromFlashArgs) {
    const bootloaderName = outputs.find((f) => f.toLowerCase().endsWith('.bootloader.bin'));
    const partitionsName = outputs.find((f) => f.toLowerCase().endsWith('.partitions.bin'));
    const bootApp0Name = outputs.find((f) => f.toLowerCase() === 'boot_app0.bin');
    const bootloaderOffset = (machine === 'esp32s3' || machine === 'esp32c3') ? 0x0 : 0x1000;
    copySection(bootloaderName, bootloaderOffset);
    copySection(partitionsName, 0x8000);
    copySection(bootApp0Name, 0xe000);
    copySection(appName, 0x10000);
  }
  return image;
}

function defaultRunCli(bin, args, timeoutMs = 15_000, spawnOptions = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, {
      windowsHide: true,
      env: spawnOptions.env || process.env,
    });
    const stdoutChunks = [];
    const stderrChunks = [];
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try { proc.kill('SIGKILL'); } catch { /* ignore */ }
    }, timeoutMs);

    proc.stdout.on('data', (c) => stdoutChunks.push(c));
    proc.stderr.on('data', (c) => stderrChunks.push(c));

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      const stdout = Buffer.concat(stdoutChunks).toString('utf8');
      const stderr = Buffer.concat(stderrChunks).toString('utf8');
      if (timedOut) {
        const err = new Error(`arduino-cli timed out after ${timeoutMs} ms`);
        err.code = 'ETIMEDOUT';
        err.stdout = stdout;
        err.stderr = stderr;
        return reject(err);
      }
      return resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

function sanitizeCompileFiles(rawFiles, rawCode) {
  const out = {};
  if (rawFiles && typeof rawFiles === 'object' && !Array.isArray(rawFiles)) {
    for (const [name, content] of Object.entries(rawFiles)) {
      if (typeof name !== 'string' || typeof content !== 'string') continue;
      const clean = name.trim();
      if (!SAFE_FILENAME_RE.test(clean)) {
        throw new Error(`Invalid sketch filename: ${name}`);
      }
      if (content.length > 200_000) {
        throw new Error(`File ${clean} exceeds 200 KB limit`);
      }
      out[clean] = content;
    }
  }

  if (Object.keys(out).length === 0) {
    if (typeof rawCode !== 'string' || !rawCode.trim()) {
      throw new Error('Missing sketch code or files');
    }
    if (rawCode.length > 200_000) {
      throw new Error('Sketch exceeds 200 KB limit');
    }
    out['sketch.ino'] = rawCode;
  }

  const hasIno = Object.keys(out).some((f) => f.toLowerCase().endsWith('.ino'));
  if (!hasIno) {
    const firstKey = Object.keys(out)[0];
    out['sketch.ino'] = out[firstKey];
  }
  return out;
}

/**
 * Parse GCC / arduino-cli stderr lines into structured Monaco diagnostics.
 */
export function parseCompilerDiagnostics(stderrText, sketchDir = '') {
  const diagnostics = [];
  const lines = String(stderrText || '').split(/\r?\n/);
  const normDir = sketchDir ? path.resolve(sketchDir).toLowerCase() : '';

  for (const rawLine of lines) {
    const m = rawLine.match(/^(.+?):(\d+):(?:(\d+):)?\s*(error|fatal error|warning|note):\s*(.+)$/i);
    if (!m) continue;
    let file = m[1].trim();
    if (normDir && file.toLowerCase().startsWith(normDir)) {
      file = path.basename(file);
    } else {
      file = path.basename(file);
    }
    diagnostics.push({
      file,
      line: Math.max(1, parseInt(m[2], 10) || 1),
      column: Math.max(1, parseInt(m[3], 10) || 1),
      severity: m[4].toLowerCase().includes('error') ? 'error' : m[4].toLowerCase(),
      message: m[5].trim(),
    });
  }
  return diagnostics;
}

function ensureDirLink(targetDir, linkPath) {
  try {
    const existing = fs.lstatSync(linkPath);
    if (existing.isSymbolicLink()) {
      try {
        if (path.resolve(fs.realpathSync(linkPath)) === path.resolve(targetDir)) {
          return true;
        }
      } catch { /* broken symlink */ }
    }
    fs.rmSync(linkPath, { recursive: true, force: true });
  } catch { /* does not exist */ }

  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  try {
    fs.symlinkSync(targetDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
    return true;
  } catch {
    return false;
  }
}

function copyFileIfStale(srcPath, destPath) {
  if (!fs.existsSync(srcPath)) return;
  try {
    const srcStat = fs.statSync(srcPath);
    if (fs.existsSync(destPath)) {
      const destStat = fs.statSync(destPath);
      if (destStat.size === srcStat.size && Math.abs(destStat.mtimeMs - srcStat.mtimeMs) < 1000) {
        return;
      }
    }
    fs.copyFileSync(srcPath, destPath);
  } catch { /* ignore */ }
}

/**
 * Create an isolated ARDUINO_DIRECTORIES_DATA directory with a tiny library_index.json
 * and package junctions for only the needed hardware vendor (+ builtin tools).
 */
function ensureIsolatedCliData(cacheDir, vendor, realDataDir) {
  if (!cacheDir || !realDataDir) return null;
  const builtinSrc = path.join(realDataDir, 'packages', 'builtin');
  if (!fs.existsSync(builtinSrc)) return null;

  const isAll = vendor === 'all';
  const vendorList = isAll
    ? (() => {
        try {
          return fs.readdirSync(path.join(realDataDir, 'packages')).filter((name) => name !== 'builtin');
        } catch {
          return [];
        }
      })()
    : [vendor];

  if (!isAll && (!vendor || !fs.existsSync(path.join(realDataDir, 'packages', vendor)))) {
    return null;
  }

  const cliDataDir = path.join(cacheDir, 'cli-data', isAll ? '_all' : vendor);
  const packagesDir = path.join(cliDataDir, 'packages');
  fs.mkdirSync(packagesDir, { recursive: true });

  if (!ensureDirLink(builtinSrc, path.join(packagesDir, 'builtin'))) return null;
  for (const v of vendorList) {
    const vSrc = path.join(realDataDir, 'packages', v);
    if (!fs.existsSync(vSrc)) continue;
    if (!ensureDirLink(vSrc, path.join(packagesDir, v))) return null;
  }

  // Stub library_index.json prevents 63 MB JSON parsing and skips network download
  const libIndexPath = path.join(cliDataDir, 'library_index.json');
  try {
    if (!fs.existsSync(libIndexPath) || fs.statSync(libIndexPath).size > 64) {
      fs.writeFileSync(libIndexPath, '{"libraries":[]}', 'utf8');
    }
  } catch { /* ignore */ }

  const cliYamlPath = path.join(cliDataDir, 'arduino-cli.yaml');
  if (!fs.existsSync(cliYamlPath)) {
    try { fs.writeFileSync(cliYamlPath, 'board_manager:\n  additional_urls: []\n', 'utf8'); } catch { /* ignore */ }
  }

  for (const fileName of ['inventory.yaml', 'package_index.json', 'package_index.json.sig']) {
    copyFileIfStale(path.join(realDataDir, fileName), path.join(cliDataDir, fileName));
  }
  for (const v of vendorList) {
    for (const suffix of ['', '.sig']) {
      const idxName = `package_${v}_index.json${suffix}`;
      copyFileIfStale(path.join(realDataDir, idxName), path.join(cliDataDir, idxName));
    }
  }

  return cliDataDir;
}

function extractIncludesFromSource(src) {
  const out = [];
  const re = /^\s*#\s*include\s*[<"]([^>"]+)[>"]/gm;
  let m;
  while ((m = re.exec(src)) !== null) {
    const raw = m[1].trim().replace(/\\/g, '/');
    if (!raw) continue;
    out.push(raw);
    const base = path.posix.basename(raw);
    if (base && base !== raw) out.push(base);
  }
  return out;
}

function parseLibraryProperties(propPath) {
  const res = { name: '', includes: [], depends: [] };
  if (!fs.existsSync(propPath)) return res;
  try {
    const lines = fs.readFileSync(propPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim().toLowerCase();
      const val = line.slice(eq + 1).trim();
      if (key === 'name') res.name = val;
      else if (key === 'includes' && val) {
        res.includes = val.split(',').map((s) => s.trim()).filter(Boolean);
      } else if (key === 'depends' && val) {
        res.depends = val
          .split(',')
          .map((s) => s.replace(/\([^)]*\)/g, '').trim())
          .filter(Boolean);
      }
    }
  } catch { /* ignore */ }
  return res;
}

/**
 * Indexes user libraries by header name and dependency graph so compiles only
 * expose the libraries actually referenced by the sketch.
 */
function createUserLibIndexer(realUserDir) {
  let cachedIndex = null;

  const invalidate = () => {
    cachedIndex = null;
  };

  const getIndex = () => {
    const libsRoot = realUserDir ? path.join(realUserDir, 'libraries') : null;
    if (!libsRoot || !fs.existsSync(libsRoot)) return null;

    let rootMtime = 0;
    try { rootMtime = fs.statSync(libsRoot).mtimeMs; } catch { return null; }
    if (cachedIndex && cachedIndex.libsRoot === libsRoot && cachedIndex.rootMtime === rootMtime) {
      return cachedIndex;
    }

    const libs = new Map();
    const headerToLibs = new Map();
    const nameToDir = new Map();

    const addHeader = (headerKey, dirName) => {
      const key = headerKey.toLowerCase();
      if (!headerToLibs.has(key)) headerToLibs.set(key, new Set());
      headerToLibs.get(key).add(dirName);
    };

    const scanHeaderDir = (dirPath, prefix, depth, dirName, headerIncludes) => {
      let entries;
      try { entries = fs.readdirSync(dirPath, { withFileTypes: true }); } catch { return; }
      for (const ent of entries) {
        if (ent.isFile() && /\.(h|hpp)$/i.test(ent.name)) {
          const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
          addHeader(rel, dirName);
          addHeader(ent.name, dirName);
          if (depth === 0) {
            try {
              const txt = fs.readFileSync(path.join(dirPath, ent.name), 'utf8');
              for (const inc of extractIncludesFromSource(txt)) {
                headerIncludes.add(inc);
              }
            } catch { /* ignore */ }
          }
        } else if (ent.isDirectory() && depth < 1 && !/^(examples?|docs?|tests?|extras?|\.)/i.test(ent.name)) {
          const nextPrefix = prefix ? `${prefix}/${ent.name}` : ent.name;
          scanHeaderDir(path.join(dirPath, ent.name), nextPrefix, depth + 1, dirName, headerIncludes);
        }
      }
    };

    try {
      const entries = fs.readdirSync(libsRoot, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isDirectory() && !ent.isSymbolicLink()) continue;
        const dirName = ent.name;
        if (dirName.startsWith('.')) continue;
        const libPath = path.join(libsRoot, dirName);
        const props = parseLibraryProperties(path.join(libPath, 'library.properties'));
        const headerIncludes = new Set();

        for (const inc of props.includes) {
          addHeader(inc, dirName);
        }

        const srcDir = path.join(libPath, 'src');
        if (fs.existsSync(srcDir)) {
          scanHeaderDir(srcDir, '', 0, dirName, headerIncludes);
        } else {
          scanHeaderDir(libPath, '', 0, dirName, headerIncludes);
        }

        libs.set(dirName, { dirName, libPath, depends: props.depends, headerIncludes });
        nameToDir.set(dirName.toLowerCase(), dirName);
        nameToDir.set(dirName.toLowerCase().replace(/\s+/g, '_'), dirName);
        if (props.name) {
          nameToDir.set(props.name.toLowerCase(), dirName);
          nameToDir.set(props.name.toLowerCase().replace(/\s+/g, '_'), dirName);
        }
      }
    } catch {
      return null;
    }

    cachedIndex = { libsRoot, rootMtime, libs, headerToLibs, nameToDir };
    return cachedIndex;
  };

  const stageForSketch = (fqbnDir, files) => {
    const idx = getIndex();
    if (!idx || !fqbnDir) return null;

    const needed = new Set();
    const queue = [];
    const enqueueDir = (dirName) => {
      if (!dirName || needed.has(dirName) || !idx.libs.has(dirName)) return;
      needed.add(dirName);
      queue.push(dirName);
    };

    for (const src of Object.values(files)) {
      for (const inc of extractIncludesFromSource(src)) {
        const matched = idx.headerToLibs.get(inc.toLowerCase());
        if (matched) {
          for (const dirName of matched) enqueueDir(dirName);
        }
      }
    }

    while (queue.length > 0) {
      const cur = queue.shift();
      const meta = idx.libs.get(cur);
      if (!meta) continue;
      for (const dep of meta.depends) {
        const depDir = idx.nameToDir.get(dep.toLowerCase())
          || idx.nameToDir.get(dep.toLowerCase().replace(/\s+/g, '_'));
        if (depDir) enqueueDir(depDir);
      }
      for (const inc of meta.headerIncludes) {
        const matched = idx.headerToLibs.get(inc.toLowerCase());
        if (matched) {
          for (const dirName of matched) enqueueDir(dirName);
        }
      }
    }

    const stagedUserDir = path.join(fqbnDir, 'user');
    const stagedLibsDir = path.join(stagedUserDir, 'libraries');
    fs.mkdirSync(stagedLibsDir, { recursive: true });

    try {
      for (const ent of fs.readdirSync(stagedLibsDir, { withFileTypes: true })) {
        if (!needed.has(ent.name)) {
          fs.rmSync(path.join(stagedLibsDir, ent.name), { recursive: true, force: true });
        }
      }
    } catch { /* ignore */ }

    for (const dirName of needed) {
      const target = idx.libs.get(dirName)?.libPath;
      if (!target) continue;
      if (!ensureDirLink(target, path.join(stagedLibsDir, dirName))) {
        return null;
      }
    }

    return stagedUserDir;
  };

  return { invalidate, stageForSketch };
}

/**
 * Incrementally sync sketch files, preserving timestamps on unchanged files so
 * arduino-cli skips recompiling cached bridge/helper translation units.
 */
function syncSketchDir(sketchDir, desiredFiles) {
  fs.mkdirSync(sketchDir, { recursive: true });
  let removedSources = false;

  for (const ent of fs.readdirSync(sketchDir, { withFileTypes: true })) {
    const fullPath = path.join(sketchDir, ent.name);
    if (ent.isDirectory() || !desiredFiles.has(ent.name)) {
      if (/\.(ino|c|cpp|S)$/i.test(ent.name)) removedSources = true;
      try { fs.rmSync(fullPath, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }

  for (const [name, content] of desiredFiles.entries()) {
    const fullPath = path.join(sketchDir, name);
    let unchanged = false;
    if (fs.existsSync(fullPath)) {
      try {
        if (Buffer.isBuffer(content)) {
          const prev = fs.readFileSync(fullPath);
          unchanged = prev.length === content.length && prev.equals(content);
        } else {
          unchanged = fs.readFileSync(fullPath, 'utf8') === content;
        }
      } catch {
        unchanged = false;
      }
    }
    if (!unchanged) {
      fs.writeFileSync(fullPath, content, Buffer.isBuffer(content) ? undefined : 'utf8');
    }
  }

  return { removedSources };
}

function parseCliJsonOutput(stdout) {
  const trimmed = String(stdout || '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

/**
 * Express router for real firmware compilation via arduino-cli (/api/compile).
 */
export function createCompileRouter(options = {}) {
  const router = Router();
  const arduinoCliBin = resolveArduinoCliPath(options.arduinoCliBin);
  const runCli = options.runCli || defaultRunCli;
  const usesDefaultCli = !options.runCli;
  const cacheDir = options.cacheDir || null;
  const artifactsDir = cacheDir ? path.join(cacheDir, 'artifacts') : null;
  const buildCacheRoot = cacheDir ? path.join(cacheDir, 'build') : null;
  const realArduinoDataDir = usesDefaultCli ? resolveArduinoDataDir(options.arduinoDataDir) : null;
  const realArduinoUserDir = usesDefaultCli ? resolveArduinoUserDir(options.arduinoUserDir, realArduinoDataDir) : null;
  const userLibIndexer = createUserLibIndexer(realArduinoUserDir);
  const flashStore = options.flashStore || createEsp32FlashStore({
    flashDir: options.flashDir || (cacheDir ? path.join(cacheDir, 'esp32-flash') : undefined),
    persistent: Boolean(cacheDir),
  });
  const cache = new Map();
  const fqbnLocks = new Map();
  const warmupInFlight = new Set();
  let statusCache = null;
  router.flashStore = flashStore;

  const setMemoryCache = (key, value) => {
    if (cache.size >= MAX_CACHE_ENTRIES && !cache.has(key)) {
      const oldestKey = cache.keys().next().value;
      cache.delete(oldestKey);
    }
    cache.set(key, value);
  };

  const isPayloadReady = (entry) => {
    if (!entry || entry.ok !== true) return false;
    return entry.format !== 'esp32-flash' || Boolean(flashStore.getFlashPath(entry.flashId));
  };

  const readDiskArtifact = (key) => {
    if (!artifactsDir) return null;
    const filePath = path.join(artifactsDir, `${key}.json`);
    if (!fs.existsSync(filePath)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (!isPayloadReady(parsed)) {
        try { fs.rmSync(filePath, { force: true }); } catch { /* ignore */ }
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  };

  const writeDiskArtifact = (key, payload) => {
    if (!artifactsDir || !payload || payload.ok !== true) return;
    try {
      fs.mkdirSync(artifactsDir, { recursive: true });
      const toStore = payload.format === 'esp32-flash'
        ? { ...payload, binaryBase64: undefined }
        : payload;
      fs.writeFileSync(path.join(artifactsDir, `${key}.json`), JSON.stringify(toStore), 'utf8');
      const files = fs.readdirSync(artifactsDir).filter((f) => f.endsWith('.json'));
      if (files.length > MAX_DISK_ARTIFACTS) {
        const sorted = files
          .map((name) => {
            const p = path.join(artifactsDir, name);
            return { p, mtime: fs.statSync(p).mtimeMs };
          })
          .sort((a, b) => a.mtime - b.mtime);
        const excess = sorted.length - MAX_DISK_ARTIFACTS;
        for (let i = 0; i < excess; i++) {
          try { fs.rmSync(sorted[i].p, { force: true }); } catch { /* ignore */ }
        }
      }
    } catch { /* ignore disk cache write errors */ }
  };

  const clearAllCaches = () => {
    cache.clear();
    flashStore.clear?.();
    userLibIndexer.invalidate();
    statusCache = null;
    if (artifactsDir) {
      try { fs.rmSync(artifactsDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  };

  const withFqbnLock = (lockKey, fn) => {
    const prev = fqbnLocks.get(lockKey) || Promise.resolve();
    const run = prev.then(fn, fn);
    const tail = run.catch(() => {});
    fqbnLocks.set(lockKey, tail);
    tail.finally(() => {
      if (fqbnLocks.get(lockKey) === tail) {
        fqbnLocks.delete(lockKey);
      }
    });
    return run;
  };

  const compileLimiter = rateLimit({
    windowMs: 60_000,
    max: options.compileRateLimitMax ?? 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { ok: false, error: 'Compile rate limit exceeded. Try again shortly.' },
  });

  const libLimiter = rateLimit({
    windowMs: 60_000,
    max: options.libRateLimitMax ?? 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: { ok: false, error: 'Library manager rate limit exceeded. Try again shortly.' },
  });

  const normalizeInstalledLibs = (json) => {
    const raw = Array.isArray(json?.installed_libraries) ? json.installed_libraries : [];
    return raw
      .map((entry) => {
        const lib = entry?.library || entry || {};
        return {
          name: String(lib.name || ''),
          version: String(lib.version || ''),
          author: String(lib.author || ''),
          sentence: String(lib.sentence || ''),
          category: String(lib.category || ''),
          architectures: Array.isArray(lib.architectures) ? lib.architectures : [],
          providesIncludes: Array.isArray(lib.provides_includes) ? lib.provides_includes : [],
          installed: true,
        };
      })
      .filter((lib) => lib.name)
      .sort((a, b) => a.name.localeCompare(b.name));
  };

  const normalizeSearchLibs = (json, installedNames = new Set(), query = '') => {
    const qLow = String(query || '').trim().toLowerCase();
    const raw = Array.isArray(json?.libraries) ? json.libraries : [];
    const rank = (name) => {
      const n = name.toLowerCase();
      if (!qLow) return 3;
      if (n === qLow) return 0;
      if (n.startsWith(qLow)) return 1;
      if (n.includes(qLow)) return 2;
      return 3;
    };
    return raw
      .map((item) => {
        const relValues = item?.releases && typeof item.releases === 'object' ? Object.values(item.releases) : [];
        const latest = item?.latest || relValues[relValues.length - 1] || {};
        const name = String(item?.name || '');
        return {
          name,
          version: String(latest.version || ''),
          author: String(latest.author || ''),
          sentence: String(latest.sentence || ''),
          category: String(latest.category || ''),
          architectures: Array.isArray(latest.architectures) ? latest.architectures : [],
          installed: installedNames.has(name),
        };
      })
      .filter((lib) => lib.name)
      .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name))
      .slice(0, 40);
  };

  const listInstalledSafe = async () => {
    const allCliDataDir = usesDefaultCli ? ensureIsolatedCliData(cacheDir, 'all', realArduinoDataDir) : null;
    const spawnOpts = allCliDataDir
      ? { env: { ...process.env, ARDUINO_DIRECTORIES_DATA: allCliDataDir } }
      : undefined;
    const listRes = await runCli(arduinoCliBin, ['lib', 'list', '--format', 'json'], 30_000, spawnOpts);
    if (listRes.code !== 0) {
      throw new Error(listRes.stderr || 'Failed to list installed libraries');
    }
    const listJson = parseCliJsonOutput(listRes.stdout) || {};
    return normalizeInstalledLibs(listJson);
  };

  const handleLibError = (res, err, fallbackMsg) => {
    if (err?.code === 'ENOENT') {
      return res.status(503).json({
        ok: false,
        missingToolchain: true,
        error: 'arduino-cli not found on server PATH.',
      });
    }
    if (err?.code === 'ETIMEDOUT') {
      return res.status(504).json({ ok: false, error: err.message });
    }
    return res.status(500).json({ ok: false, error: err?.message || fallbackMsg });
  };

  const getQemuAvailability = () => ({
    xtensa: Boolean(resolveQemuBinary('xtensa-esp32', options.qemuXtensaBin)),
    riscv32: Boolean(resolveQemuBinary('riscv32-esp32c3', options.qemuRiscv32Bin)),
  });

  router.get('/status', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    const qemu = getQemuAvailability();
    if (statusCache && (Date.now() - statusCache.ts) < STATUS_CACHE_TTL_MS) {
      return res.json({ ...statusCache.payload, qemu });
    }
    try {
      const allCliDataDir = usesDefaultCli ? ensureIsolatedCliData(cacheDir, 'all', realArduinoDataDir) : null;
      const cliEnv = allCliDataDir ? { ...process.env, ARDUINO_DIRECTORIES_DATA: allCliDataDir } : undefined;
      const spawnOpts = cliEnv ? { env: cliEnv } : undefined;
      const [ver, coreRes] = await Promise.all([
        runCli(arduinoCliBin, ['version', '--format', 'json'], 5000, spawnOpts),
        runCli(arduinoCliBin, ['core', 'list', '--format', 'json'], 15_000, spawnOpts).catch(() => null),
      ]);
      if (ver.code !== 0) {
        return res.json({
          available: false,
          error: ver.stderr || 'arduino-cli exited non-zero',
          boards: FIRMWARE_BOARDS,
          qemu,
        });
      }
      const verJson = parseCliJsonOutput(ver.stdout);
      let cores = [];
      if (coreRes && coreRes.code === 0) {
        const coreJson = parseCliJsonOutput(coreRes.stdout);
        if (Array.isArray(coreJson?.platforms)) cores = coreJson.platforms;
        else if (Array.isArray(coreJson)) cores = coreJson;
      }

      const payload = {
        available: true,
        version: verJson?.VersionString || ver.stdout.trim(),
        cores,
        boards: FIRMWARE_BOARDS,
        qemu,
      };
      statusCache = { ts: Date.now(), payload };
      return res.json(payload);
    } catch (err) {
      return res.json({
        available: false,
        missingToolchain: err?.code === 'ENOENT',
        error: err?.code === 'ENOENT'
          ? 'arduino-cli not found on PATH. Install arduino-cli and run `arduino-cli core install arduino:avr`.'
          : (err?.message || 'Unable to check arduino-cli'),
        boards: FIRMWARE_BOARDS,
        qemu,
      });
    }
  });

  const buildCompilePlan = (body) => {
    const boardCfg = getFirmwareBoardConfig(body.board);
    const fqbn = typeof body.fqbn === 'string' && body.fqbn.trim()
      ? body.fqbn.trim()
      : (boardCfg ? boardCfg.fqbn : 'arduino:avr:uno');

    if (!VALID_FQBN_RE.test(fqbn)) {
      const err = new Error(`Invalid FQBN: ${fqbn}`);
      err.statusCode = 400;
      throw err;
    }

    let files;
    try {
      files = sanitizeCompileFiles(body.files, body.code);
    } catch (err) {
      err.statusCode = 400;
      throw err;
    }

    const isEsp32 = isEsp32FirmwareBoard(body.board) || fqbn.startsWith('esp32:');
    const useQemuBridge = isEsp32 && body.qemuBridge !== false;
    const needsI2cBridge = useQemuBridge && Object.values(files).some(
      (src) => /\bWire\b|Wire\.h|TwoWire/.test(src),
    );
    const needsWifiShim = useQemuBridge && Object.values(files).some(
      (src) => /\bWiFi\b|WiFi\.h/.test(src),
    );
    const defaultLedPin = boardCfg?.id === 'esp32_cam'
      ? 4
      : boardCfg?.id === 'esp32_s3'
        ? 48
        : boardCfg?.id === 'esp32_c3'
          ? 8
          : 2;
    const needsLedCompat = isEsp32 && Object.values(files).some(
      (src) => /\b(?:LED_BUILTIN|BUILTIN_LED)\b/.test(src) && !/#\s*define\s+(?:LED_BUILTIN|BUILTIN_LED)\b/.test(src),
    );
    const needsNtpCompat = Object.values(files).some(
      (src) => /\bntpEpoch\s*\(/.test(src) && !/\bntpEpoch\s*\([^)]*\)\s*\{/.test(src),
    );
    const needsCompatHeader = needsLedCompat || needsNtpCompat;

    const hash = crypto.createHash('sha256');
    hash.update(
      fqbn + '\n'
      + (useQemuBridge ? 'qemu-bridge-v4\n' : '')
      + (needsI2cBridge ? 'i2c-bridge-v1\n' : '')
      + (needsWifiShim ? 'wifi-shim-v1\n' : '')
      + (needsLedCompat ? `led-${defaultLedPin}\n` : '')
      + (needsNtpCompat ? 'ntp-compat-v1\n' : ''),
    );
    for (const name of Object.keys(files).sort()) {
      hash.update(name + '\0' + files[name] + '\0');
    }
    const cacheKey = hash.digest('hex');

    const fqbnHash = crypto
      .createHash('sha1')
      .update(`${fqbn}|${useQemuBridge ? 'qemu' : 'std'}`)
      .digest('hex')
      .slice(0, 16);

    return {
      boardCfg,
      fqbn,
      files,
      isEsp32,
      useQemuBridge,
      needsI2cBridge,
      needsWifiShim,
      defaultLedPin,
      needsLedCompat,
      needsNtpCompat,
      needsCompatHeader,
      cacheKey,
      fqbnHash,
    };
  };

  const executeCompilePlan = async (plan) => {
    const {
      boardCfg,
      fqbn,
      files,
      isEsp32,
      useQemuBridge,
      needsI2cBridge,
      needsWifiShim,
      defaultLedPin,
      needsLedCompat,
      needsNtpCompat,
      needsCompatHeader,
      fqbnHash,
    } = plan;

    const usePersistentBuild = Boolean(buildCacheRoot);
    const fqbnDir = usePersistentBuild ? path.join(buildCacheRoot, fqbnHash) : null;
    const workRoot = (!usePersistentBuild || !usesDefaultCli)
      ? fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-build-'))
      : null;
    const sketchDir = usePersistentBuild ? path.join(fqbnDir, 'sketch') : path.join(workRoot, 'sketch');
    const buildPath = usePersistentBuild ? path.join(fqbnDir, 'build') : null;
    const useOutputDir = !usePersistentBuild || !usesDefaultCli;
    const outDir = useOutputDir ? path.join(workRoot, 'out') : null;
    const artifactDir = useOutputDir ? outDir : buildPath;

    if (usePersistentBuild) {
      fs.mkdirSync(buildPath, { recursive: true });
    }
    if (outDir) {
      fs.mkdirSync(outDir, { recursive: true });
    }

    try {
      const desiredFiles = new Map();

      if (needsCompatHeader && !Object.prototype.hasOwnProperty.call(files, 'ardusim_compat.h')) {
        const compatLines = [
          '#pragma once',
          '#include <Arduino.h>',
        ];
        if (needsLedCompat) {
          compatLines.push(
            '#ifndef LED_BUILTIN',
            `#define LED_BUILTIN ${defaultLedPin}`,
            '#define BUILTIN_LED LED_BUILTIN',
            '#endif',
          );
        }
        if (needsNtpCompat) {
          const compileEpoch = Math.floor(Date.now() / 1000);
          compatLines.push(
            '#if defined(ESP32) || defined(ARDUINO_ARCH_ESP32)',
            '#include <time.h>',
            '#endif',
            'static inline unsigned long ntpEpoch() {',
            '#if defined(ESP32) || defined(ARDUINO_ARCH_ESP32)',
            '  time_t now = time(nullptr);',
            '  if (now > 1000000000L) return (unsigned long)now;',
            '#endif',
            `  return (unsigned long)(${compileEpoch}UL + (millis() / 1000UL));`,
            '}',
          );
        }
        compatLines.push('');
        desiredFiles.set('ardusim_compat.h', compatLines.join('\n'));
      }

      for (const [name, content] of Object.entries(files)) {
        const target = name.toLowerCase().endsWith('.ino') && name !== 'sketch.ino'
          ? 'sketch.ino'
          : name;
        const shouldPrependCompat = needsCompatHeader
          && target.toLowerCase().endsWith('.ino')
          && !content.includes('ardusim_compat.h');
        const finalContent = shouldPrependCompat
          ? `#include "ardusim_compat.h"\n#line 1 "${target}"\n${content}`
          : content;
        desiredFiles.set(target, finalContent);
      }

      if (useQemuBridge && !Object.prototype.hasOwnProperty.call(files, 'ardusim_qemu_bridge.cpp')) {
        desiredFiles.set('ardusim_qemu_bridge.cpp', ARDUSIM_QEMU_BRIDGE_CPP);
      }
      if (needsI2cBridge && !Object.prototype.hasOwnProperty.call(files, 'ardusim_qemu_i2c_bridge.cpp')) {
        desiredFiles.set('ardusim_qemu_i2c_bridge.cpp', ARDUSIM_QEMU_I2C_BRIDGE_CPP);
      }
      if (needsWifiShim && !Object.prototype.hasOwnProperty.call(files, 'ardusim_qemu_wifi_bridge.cpp')) {
        desiredFiles.set('ardusim_qemu_wifi_bridge.cpp', ARDUSIM_QEMU_WIFI_BRIDGE_CPP);
      }

      const cachedBootloaderPath = (usePersistentBuild && isEsp32 && usesDefaultCli)
        ? path.join(fqbnDir, 'cached_bootloader.bin')
        : null;
      if (
        cachedBootloaderPath
        && !Object.prototype.hasOwnProperty.call(files, 'bootloader.bin')
        && fs.existsSync(cachedBootloaderPath)
      ) {
        try {
          desiredFiles.set('bootloader.bin', fs.readFileSync(cachedBootloaderPath));
        } catch { /* ignore */ }
      }

      const { removedSources } = syncSketchDir(sketchDir, desiredFiles);
      if (usePersistentBuild && removedSources) {
        try { fs.rmSync(path.join(buildPath, 'sketch'), { recursive: true, force: true }); } catch { /* ignore */ }
      }

      const disableMergeBinHook = isEsp32 && usesDefaultCli;
      if (usePersistentBuild && disableMergeBinHook) {
        try { fs.rmSync(path.join(buildPath, 'sketch.ino.merged.bin'), { force: true }); } catch { /* ignore */ }
      }

      const cliArgs = ['compile', '--fqbn', fqbn];
      if (outDir) {
        cliArgs.push('--output-dir', outDir);
      }
      cliArgs.push('--format', 'json', '-j', '0');
      if (usesDefaultCli) {
        cliArgs.push('--no-color');
      }
      if (buildPath) {
        cliArgs.push('--build-path', buildPath);
      }
      if (useQemuBridge) {
        const wrapParts = [ESP32_WRAP_FLAGS];
        if (needsI2cBridge) wrapParts.push(ESP32_I2C_WRAP_FLAGS);
        if (needsWifiShim) wrapParts.push(ESP32_WIFI_WRAP_FLAGS);
        const wrapStr = wrapParts.join(' ');
        const wrapRspPath = usePersistentBuild ? path.join(fqbnDir, 'wrap.rsp').replace(/\\/g, '/') : null;
        if (usePersistentBuild && usesDefaultCli && wrapRspPath && !/\s/.test(wrapRspPath)) {
          fs.writeFileSync(wrapRspPath, wrapStr, 'utf8');
          cliArgs.push('--build-property', `compiler.c.elf.extra_flags=@${wrapRspPath}`);
        } else {
          cliArgs.push('--build-property', `compiler.c.elf.extra_flags=${wrapStr}`);
        }
      }
      if (disableMergeBinHook) {
        cliArgs.push('--build-property', 'recipe.hooks.objcopy.postobjcopy.3.pattern=');
        cliArgs.push('--build-property', 'recipe.hooks.objcopy.postobjcopy.3.pattern.windows=');
      }
      cliArgs.push(sketchDir);

      const vendor = fqbn.split(':')[0];
      const cliDataDir = usesDefaultCli ? ensureIsolatedCliData(cacheDir, vendor, realArduinoDataDir) : null;
      const stagedUserDir = (usesDefaultCli && usePersistentBuild)
        ? userLibIndexer.stageForSketch(fqbnDir, files)
        : null;

      const buildSpawnOpts = (userDirOverride) => {
        if (!usesDefaultCli) return undefined;
        const env = { ...process.env };
        if (cliDataDir) env.ARDUINO_DIRECTORIES_DATA = cliDataDir;
        if (userDirOverride) env.ARDUINO_DIRECTORIES_USER = userDirOverride;
        return { env };
      };

      const timeoutMs = options.timeoutMs || (isEsp32 ? ESP32_COMPILE_TIMEOUT_MS : COMPILE_TIMEOUT_MS);
      let cliRes = await runCli(arduinoCliBin, cliArgs, timeoutMs, buildSpawnOpts(stagedUserDir));
      let cliJson = parseCliJsonOutput(cliRes.stdout);
      let compilerOut = cliJson?.compiler_out || cliRes.stdout || '';
      let compilerErr = cliJson?.compiler_err || cliRes.stderr || '';

      // Safety fallback: if a sketch references a non-standard user header missed by the fast index,
      // invalidate and retry once with the full user libraries directory.
      if (
        (cliRes.code !== 0 || cliJson?.success === false)
        && stagedUserDir
        && realArduinoUserDir
        && /fatal error:\s*[^:\n]+:\s*No such file or directory/i.test(compilerErr)
      ) {
        userLibIndexer.invalidate();
        cliRes = await runCli(arduinoCliBin, cliArgs, timeoutMs, buildSpawnOpts(realArduinoUserDir));
        cliJson = parseCliJsonOutput(cliRes.stdout);
        compilerOut = cliJson?.compiler_out || cliRes.stdout || '';
        compilerErr = cliJson?.compiler_err || cliRes.stderr || '';
      }

      const diagnostics = parseCompilerDiagnostics(compilerErr, sketchDir);
      if (cliRes.code !== 0 || cliJson?.success === false) {
        const firstDiag = diagnostics.find((d) => d.severity === 'error') || diagnostics[0];
        const summary = firstDiag
          ? `${firstDiag.file}:${firstDiag.line}: ${firstDiag.message}`
          : (compilerErr.trim() || cliJson?.error || 'Compilation failed');
        return {
          ok: false,
          status: 400,
          body: {
            ok: false,
            fqbn,
            error: summary,
            diagnostics,
            stdout: compilerOut,
            stderr: compilerErr,
          },
        };
      }

      if (cachedBootloaderPath && !fs.existsSync(cachedBootloaderPath)) {
        const builtBootloader = path.join(artifactDir, 'sketch.ino.bootloader.bin');
        if (fs.existsSync(builtBootloader)) {
          try { fs.copyFileSync(builtBootloader, cachedBootloaderPath); } catch { /* ignore */ }
        }
      }

      const outputs = fs.existsSync(artifactDir) ? fs.readdirSync(artifactDir) : [];
      const qemuMachine = boardCfg?.qemuMachine || inferEsp32Machine(fqbn);

      return {
        ok: true,
        artifactDir,
        outputs,
        qemuMachine,
        diagnostics,
        compilerOut,
        compilerErr,
        ignoreMerged: disableMergeBinHook,
        cleanup: () => {
          if (workRoot) {
            try { fs.rmSync(workRoot, { recursive: true, force: true }); } catch { /* ignore */ }
          }
        },
      };
    } catch (err) {
      if (workRoot) {
        try { fs.rmSync(workRoot, { recursive: true, force: true }); } catch { /* ignore */ }
      }
      throw err;
    }
  };

  router.post('/warmup', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!buildCacheRoot || !usesDefaultCli) {
      return res.json({ ok: true, status: 'skipped' });
    }
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    let plan;
    try {
      plan = buildCompilePlan({
        board: body.board,
        fqbn: body.fqbn,
        code: 'void setup() {}\nvoid loop() {}\n',
      });
    } catch (err) {
      return res.status(err.statusCode || 400).json({ ok: false, error: err.message });
    }

    const coreArchive = path.join(buildCacheRoot, plan.fqbnHash, 'build', 'core', 'core.a');
    if (fs.existsSync(coreArchive)) {
      return res.json({ ok: true, status: 'ready', fqbn: plan.fqbn });
    }
    if (warmupInFlight.has(plan.fqbnHash)) {
      return res.json({ ok: true, status: 'warming', fqbn: plan.fqbn });
    }

    warmupInFlight.add(plan.fqbnHash);
    withFqbnLock(plan.fqbnHash, async () => {
      try {
        if (!fs.existsSync(coreArchive)) {
          const result = await executeCompilePlan(plan);
          result?.cleanup?.();
        }
      } catch { /* ignore background warmup failure */ }
      finally {
        warmupInFlight.delete(plan.fqbnHash);
      }
    });

    return res.status(202).json({ ok: true, status: 'warming', fqbn: plan.fqbn });
  });

  router.post('/', compileLimiter, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('application/json')) {
      return res.status(415).json({ ok: false, error: 'Unsupported Media Type: expected application/json' });
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ ok: false, error: 'Invalid compile request body' });
    }

    let plan;
    try {
      plan = buildCompilePlan(body);
    } catch (err) {
      return res.status(err.statusCode || 400).json({ ok: false, error: err.message });
    }

    const { boardCfg, fqbn, isEsp32, cacheKey, fqbnHash } = plan;

    const respondCached = (entry) => {
      let binaryBase64 = entry.binaryBase64;
      if (body.includeBinary === true && entry.format === 'esp32-flash' && !binaryBase64) {
        const flashPath = flashStore.getFlashPath(entry.flashId);
        if (flashPath) {
          binaryBase64 = fs.readFileSync(flashPath).toString('base64');
        }
      }
      return res.json({ ...entry, binaryBase64, cached: true });
    };

    const getCachedEntry = () => {
      if (cache.has(cacheKey)) {
        const cached = cache.get(cacheKey);
        if (isPayloadReady(cached)) return cached;
        cache.delete(cacheKey);
      }
      const diskCached = readDiskArtifact(cacheKey);
      if (diskCached) {
        setMemoryCache(cacheKey, diskCached);
        return diskCached;
      }
      return null;
    };

    const hit = getCachedEntry();
    if (hit) {
      return respondCached(hit);
    }

    return withFqbnLock(fqbnHash, async () => {
      const hitAfterWait = getCachedEntry();
      if (hitAfterWait) {
        return respondCached(hitAfterWait);
      }

      let compileRes;
      try {
        compileRes = await executeCompilePlan(plan);
        if (!compileRes.ok) {
          return res.status(compileRes.status).json(compileRes.body);
        }

        const {
          artifactDir,
          outputs,
          qemuMachine,
          diagnostics,
          compilerOut,
          compilerErr,
          ignoreMerged,
        } = compileRes;

        if (isEsp32) {
          const mergedFlash = buildMergedEsp32Flash(artifactDir, outputs, {
            machine: qemuMachine,
            ignoreMerged,
          });
          if (!mergedFlash) {
            return res.status(500).json({
              ok: false,
              fqbn,
              error: 'Compilation succeeded but produced no merged ESP32 flash image',
              stdout: compilerOut,
              stderr: compilerErr,
            });
          }
          flashStore.put(cacheKey, mergedFlash);
          const payload = {
            ok: true,
            cached: false,
            fqbn,
            arch: boardCfg?.arch || (qemuMachine === 'esp32c3' ? 'riscv32-esp32c3' : `xtensa-${qemuMachine}`),
            qemuMachine,
            format: 'esp32-flash',
            flashId: cacheKey,
            flashBytes: mergedFlash.length,
            binaryBase64: body.includeBinary === true ? mergedFlash.toString('base64') : undefined,
            diagnostics,
            stdout: compilerOut,
            stderr: compilerErr,
          };
          setMemoryCache(cacheKey, { ...payload, binaryBase64: undefined });
          writeDiskArtifact(cacheKey, payload);
          return res.json(payload);
        }

        const hexFile = outputs.find((f) => f.toLowerCase().endsWith('.ino.hex') || f.toLowerCase().endsWith('.hex'));
        const binFile = outputs.find((f) => f.toLowerCase().endsWith('.ino.bin') || f.toLowerCase().endsWith('.bin'));
        const uf2File = outputs.find((f) => f.toLowerCase().endsWith('.uf2'));

        if (!hexFile && !binFile && !uf2File) {
          return res.status(500).json({
            ok: false,
            fqbn,
            error: 'Compilation succeeded but produced no .hex/.bin/.uf2 artifact',
            stdout: compilerOut,
            stderr: compilerErr,
          });
        }

        const payload = {
          ok: true,
          cached: false,
          fqbn,
          arch: boardCfg?.arch || (fqbn.startsWith('arduino:avr:') ? 'avr' : 'unknown'),
          format: hexFile ? 'hex' : uf2File ? 'uf2' : 'bin',
          hex: hexFile ? fs.readFileSync(path.join(artifactDir, hexFile), 'utf8') : undefined,
          binaryBase64: !hexFile
            ? fs.readFileSync(path.join(artifactDir, uf2File || binFile)).toString('base64')
            : undefined,
          diagnostics,
          stdout: compilerOut,
          stderr: compilerErr,
        };

        setMemoryCache(cacheKey, payload);
        writeDiskArtifact(cacheKey, payload);
        return res.json(payload);
      } catch (err) {
        if (err?.code === 'ENOENT') {
          return res.status(503).json({
            ok: false,
            missingToolchain: true,
            error: 'arduino-cli not found on server PATH. Install arduino-cli (and `arduino:avr` core) or run a raw Intel HEX directly.',
          });
        }
        if (err?.code === 'ETIMEDOUT') {
          return res.status(504).json({ ok: false, error: err.message });
        }
        return res.status(500).json({ ok: false, error: err?.message || 'Compilation failed' });
      } finally {
        compileRes?.cleanup?.();
      }
    });
  });

  router.get('/libs', libLimiter, async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const libraries = await listInstalledSafe();
      return res.json({ ok: true, libraries });
    } catch (err) {
      return handleLibError(res, err, 'Failed to list libraries');
    }
  });

  router.get('/libs/search', libLimiter, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!VALID_LIB_QUERY_RE.test(q)) {
      return res.status(400).json({ ok: false, error: 'Enter a valid library search query (1-80 alphanumeric/space/._- chars).' });
    }
    try {
      let installed = [];
      try { installed = await listInstalledSafe(); } catch { /* ignore */ }
      const installedNames = new Set(installed.map((l) => l.name));

      let searchRes = await runCli(
        arduinoCliBin,
        ['lib', 'search', q, '--omit-releases-details', '--format', 'json'],
        90_000,
      );
      if (searchRes.code !== 0) {
        await runCli(arduinoCliBin, ['lib', 'update-index'], 90_000).catch(() => null);
        searchRes = await runCli(
          arduinoCliBin,
          ['lib', 'search', q, '--omit-releases-details', '--format', 'json'],
          90_000,
        );
      }
      if (searchRes.code !== 0) {
        return res.status(400).json({
          ok: false,
          error: (searchRes.stderr || 'Library search failed').trim(),
        });
      }
      const json = parseCliJsonOutput(searchRes.stdout) || {};
      return res.json({ ok: true, query: q, libraries: normalizeSearchLibs(json, installedNames, q) });
    } catch (err) {
      return handleLibError(res, err, 'Library search failed');
    }
  });

  router.post('/libs/install', libLimiter, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('application/json')) {
      return res.status(415).json({ ok: false, error: 'Unsupported Media Type: expected application/json' });
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const version = typeof req.body?.version === 'string' ? req.body.version.trim() : '';
    if (!VALID_LIB_NAME_RE.test(name)) {
      return res.status(400).json({ ok: false, error: 'Invalid library name' });
    }
    if (version && !VALID_LIB_VER_RE.test(version)) {
      return res.status(400).json({ ok: false, error: 'Invalid library version' });
    }
    const spec = version ? `${name}@${version}` : name;
    try {
      let instRes = await runCli(arduinoCliBin, ['lib', 'install', spec, '--format', 'json'], LIB_OP_TIMEOUT_MS);
      if (instRes.code !== 0 && /index|not found|refresh/i.test(`${instRes.stderr} ${instRes.stdout}`)) {
        await runCli(arduinoCliBin, ['lib', 'update-index'], 60_000).catch(() => null);
        instRes = await runCli(arduinoCliBin, ['lib', 'install', spec, '--format', 'json'], LIB_OP_TIMEOUT_MS);
      }
      if (instRes.code !== 0) {
        const parsedErr = parseCliJsonOutput(instRes.stdout);
        return res.status(400).json({
          ok: false,
          error: (parsedErr?.error || instRes.stderr || `Failed to install ${spec}`).trim(),
        });
      }
      clearAllCaches();
      const libraries = await listInstalledSafe().catch(() => []);
      return res.json({ ok: true, name, version: version || undefined, libraries });
    } catch (err) {
      return handleLibError(res, err, `Failed to install ${spec}`);
    }
  });

  router.post('/libs/uninstall', libLimiter, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('application/json')) {
      return res.status(415).json({ ok: false, error: 'Unsupported Media Type: expected application/json' });
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!VALID_LIB_NAME_RE.test(name)) {
      return res.status(400).json({ ok: false, error: 'Invalid library name' });
    }
    try {
      const remRes = await runCli(arduinoCliBin, ['lib', 'uninstall', name, '--format', 'json'], 30_000);
      if (remRes.code !== 0) {
        return res.status(400).json({
          ok: false,
          error: (remRes.stderr || `Failed to uninstall ${name}`).trim(),
        });
      }
      clearAllCaches();
      const libraries = await listInstalledSafe().catch(() => []);
      return res.json({ ok: true, name, libraries });
    } catch (err) {
      return handleLibError(res, err, `Failed to uninstall ${name}`);
    }
  });

  return router;
}
