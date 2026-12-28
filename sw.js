/* ═══════════════════════════════════════════════════════
   sw.js — Service Worker for ArduSim PWA
   ═══════════════════════════════════════════════════════ */

const CACHE_NAME = 'ardusim-v111';

// Compute base path dynamically so the SW works on both root domains
// (ardusim.app) and GitHub Pages subpaths (/Online-Circuit-Simulator/).
const BASE = self.registration.scope.replace(/\/[^/]*$/, '/');
const STATIC_ASSETS = [
  '',
  'css/bluetooth-phone.css',
  'css/gsm-phone.css',
  'css/remote.css',
  'css/style.css',
  'docs/ArduSim_Guide.html',
  'index.html',
  'js/ai.js',
  'js/api.js',
  'js/app.js',
  'js/auth.js',
  'js/bluetooth-controller.js',
  'js/canvas.js',
  'js/components/actuators.js',
  'js/components/audio.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/components/communication.js',
  'js/components/component-svg.js',
  'js/components/dso.js',
  'js/components/function_generator.js',
  'js/components/ic_8255.js',
  'js/components/ics.js',
  'js/components/input.js',
  'js/components/logic_tag.js',
  'js/components/multimeter.js',
  'js/components/output.js',
  'js/components/passive.js',
  'js/components/power.js',
  'js/components/probe.js',
  'js/components/sensors.js',
  'js/dso-fullscreen.js',
  'js/dsp.js',
  'js/editor.js',
  'js/electrical.js',
  'js/examples-index.json',
  'js/firebase-config.js',
  'js/gsm-controller.js',
  'js/guide.js',
  'js/hardware_bridge.js',
  'js/libraries/adafruit_bmp280.js',
  'js/libraries/adafruit_gfx.js',
  'js/libraries/adafruit_ili9341.js',
  'js/libraries/adafruit_mpu6050.js',
  'js/libraries/adafruit_ssd1306.js',
  'js/libraries/adafruit_tcs34725.js',
  'js/libraries/adafruitsensor.js',
  'js/libraries/arduinojson.js',
  'js/libraries/bh1750.js',
  'js/libraries/ble.js',
  'js/libraries/bluetoothserial.js',
  'js/libraries/bme280.js',
  'js/libraries/ccs811.js',
  'js/libraries/coap.js',
  'js/libraries/coap_simple.js',
  'js/libraries/cpp_types.js',
  'js/libraries/dallastemperature.js',
  'js/libraries/dfplayer.js',
  'js/libraries/dht.js',
  'js/libraries/ds3231.js',
  'js/libraries/eeprom.js',
  'js/libraries/esp32servo.js',
  'js/libraries/esp_camera.js',
  'js/libraries/esp_mdns.js',
  'js/libraries/espnow.js',
  'js/libraries/ethernet.js',
  'js/libraries/fastled.js',
  'js/libraries/fm_transmitter.js',
  'js/libraries/freertos.js',
  'js/libraries/gsm.js',
  'js/libraries/httpclient.js',
  'js/libraries/hub75.js',
  'js/libraries/hx711.js',
  'js/libraries/i2s.js',
  'js/libraries/ina219.js',
  'js/libraries/intel8051.js',
  'js/libraries/intel8051_assembler.js',
  'js/libraries/intel8051_c.js',
  'js/libraries/intel8051_emulator.js',
  'js/libraries/intel8085.js',
  'js/libraries/intel8085_assembler.js',
  'js/libraries/intel8085_emulator.js',
  'js/libraries/irremote.js',
  'js/libraries/liquidcrystal.js',
  'js/libraries/liquidcrystal_i2c.js',
  'js/libraries/littlefs.js',
  'js/libraries/lora.js',
  'js/libraries/lpc2148.js',
  'js/libraries/math.js',
  'js/libraries/max3010x.js',
  'js/libraries/max6675.js',
  'js/libraries/mcp4725.js',
  'js/libraries/mcp_can.js',
  'js/libraries/mfrc522.js',
  'js/libraries/micropython.js',
  'js/libraries/mpu9250.js',
  'js/libraries/neopixel.js',
  'js/libraries/newping.js',
  'js/libraries/onewire.js',
  'js/libraries/preferences.js',
  'js/libraries/pubsubclient.js',
  'js/libraries/pulsesensor.js',
  'js/libraries/sd.js',
  'js/libraries/serial.js',
  'js/libraries/servo.js',
  'js/libraries/sevensegment.js',
  'js/libraries/softwareserial.js',
  'js/libraries/spi.js',
  'js/libraries/stepper.js',
  'js/libraries/stm32f746_hal.js',
  'js/libraries/tb6600.js',
  'js/libraries/tea5767.js',
  'js/libraries/tft_espi.js',
  'js/libraries/ticker.js',
  'js/libraries/tinygps.js',
  'js/libraries/tm1637.js',
  'js/libraries/u8g2.js',
  'js/libraries/vl53l0x.js',
  'js/libraries/webserver.js',
  'js/libraries/websockets.js',
  'js/libraries/wifi.js',
  'js/libraries/wire.js',
  'js/libraries/zigbee.js',
  'js/logic-analyzer.js',
  'js/network_bus.js',
  'js/network_topology.js',
  'js/oscilloscope.js',
  'js/output.js',
  'js/plc-hmi.js',
  'js/plc.js',
  'js/plotter.js',
  'js/remote-control.js',
  'js/remote.js',
  'js/safetyChecker.js',
  'js/serial_monitor.js',
  'js/sharing.js',
  'js/simulator.js',
  'js/storage.js',
  'js/subcircuits.js',
  'js/thumbnails.js',
  'js/transistor-curves.js',
  'js/utils.js',
  'js/web-browser.js',
  'remote.html',
].map(p => BASE + p);

const OFFLINE_PAGE = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ArduSim — Offline</title>
<style>body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#0d1117;color:#c9d1d9;text-align:center}div{max-width:400px}h1{font-size:1.5rem;margin-bottom:.5rem}p{color:#8b949e;font-size:.9rem}</style>
</head>
<body><div><h1>You are offline</h1><p>ArduSim needs a network connection to load. Please check your internet connection and try again.</p></div></body>
</html>`;

// Install: cache static assets
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch(() => {
        // Cache what we can, ignore failures
        return Promise.allSettled(
          STATIC_ASSETS.map((url) => cache.add(url).catch(() => {}))
        );
      });
    }).then(() => self.skipWaiting())
  );
});

// Activate: clean old caches
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch: network-first for API, cache-first for static
self.addEventListener('fetch', (e) => {
  // Never intercept or cache live audio/video streams or non-GET requests
  if (e.request.method !== 'GET' || e.request.destination === 'audio' || e.request.destination === 'video') {
    return;
  }
  const url = new URL(e.request.url);

  // API calls: network first — never cache API responses
  if (url.pathname.startsWith('/radio/') || url.pathname.startsWith('/ws/')) return;
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(fetch(e.request).catch(() => new Response('{"error":"Network error"}', { status: 503, headers: { 'Content-Type': 'application/json' } })));
    return;
  }

  // CDN resources (Monaco, fonts): cache-first
  if (url.hostname !== location.hostname) {
    e.respondWith(
      caches.match(e.request).then((cached) => {
        return cached || fetch(e.request).then((resp) => {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(e.request, clone));
          return resp;
        });
      })
    );
    return;
  }

  // Static assets: network first with HTTP cache revalidation, cache fallback
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then((resp) => {
      if (resp.ok) {
        const clone = resp.clone();
        caches.open(CACHE_NAME).then((c) => c.put(e.request, clone));
      }
      return resp;
    }).catch(() => {
      return caches.match(e.request).then((cached) => {
        if (cached) return cached;
        if (e.request.mode === 'navigate') {
          return new Response(OFFLINE_PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }
      });
    })
  );
});
