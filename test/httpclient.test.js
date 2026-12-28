import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

function setupEnv() {
  global.window = {
    ArduinoLibs: {},
    ArduinoComponents: { COMPONENT_DEFS: {} },
    CircuitCanvas: null,
    CppTypes: {
      getTypePattern() {
        return 'void|bool|char|int|float|double|long|short|byte|boolean|unsigned|signed|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|ssize_t';
      },
      getFullTypeRegex() {
        const pattern = this.getTypePattern();
        return new RegExp('(?:const\\s+)?(?:unsigned\\s+)?(?:' + pattern + ')\\s*\\*?\\s*', 'g');
      },
    },
  };

  eval(fs.readFileSync(path.join(ROOT, 'js', 'simulator.js'), 'utf8'));
  for (const file of ['math.js', 'serial.js', 'wifi.js', 'httpclient.js']) {
    eval(fs.readFileSync(path.join(ROOT, 'js', 'libraries', file), 'utf8'));
  }
}

describe('HTTPClient library plugin', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    setupEnv();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('runs the ESP32 ntfy.sh gas sensor sketch with indented HTTPClient, addHeader, and POST', async () => {
    const fetchMock = vi.fn(async (_url, _opts) => ({
      status: 200,
      headers: new Map([['content-type', 'application/json'], ['content-length', '18']]),
      text: async () => '{"id":"alert123"}',
    }));
    global.fetch = fetchMock;

    window.CircuitCanvas = {
      components: [
        { type: 'wifi_module', x: 0, y: 0, width: 80, height: 80, props: { ssid: 'ArduSim_Network', password: 'password123', ipAddress: '192.168.1.1' } },
      ],
    };

    const sim = new window.ArduinoSimulator();
    const logs = [];
    sim._serialLog = (m) => logs.push(String(m));
    sim._wifiConnected = true;
    sim._wifiClientIP = '192.168.1.105';
    sim.pinStates['pin_34'] = 750;

    // Speed up delays for unit test
    const code = `
#include <WiFi.h>
#include <HTTPClient.h>

const char* ssid = "ArduSim_Network";
const char* password = "password123";

int gas_detect_threshold = 500;
int relay_pin = 14;
int led_normal = 13;
int led_danger = 12;

const char* ntfy_url = "https://ntfy.sh/gassensor_sfic_pp";

void sendAlert(String title, String message, String priority) {
  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    http.begin(ntfy_url);

    http.addHeader("Title", title);
    http.addHeader("Priority", priority);
    http.addHeader("Tags", "warning");

    int httpResponseCode = http.POST(message);
    Serial.print("Notification sent, HTTP response: ");
    Serial.println(httpResponseCode);

    http.end();
  } else {
    Serial.println("WiFi disconnected");
  }
}

void setup() {
  Serial.begin(115200);
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(10);
  }
  Serial.println("Connected to WiFi");
  pinMode(2, INPUT);
  pinMode(relay_pin, OUTPUT);
  pinMode(led_danger, OUTPUT);
  pinMode(led_normal, OUTPUT);
}

void loop() {
  if (analogRead(34) > gas_detect_threshold) {
    Serial.println("Smoke/ Gas detected");
    sendAlert("ESP32 Alert", "Smoke/ Gas detected", "high");
    digitalWrite(led_normal, LOW);
    digitalWrite(led_danger, HIGH);
    digitalWrite(relay_pin, LOW);
  } else {
    digitalWrite(led_normal, HIGH);
    digitalWrite(led_danger, LOW);
    digitalWrite(relay_pin, HIGH);
  }
}
`;

    const compiled = await sim.compile(code);
    expect(compiled.ok).toBe(true);

    // Override delay to be instant after compile
    const { vals, fn } = sim._compiledCtx;
    sim._a.delay = async () => {};
    const sketch = fn(...vals);

    await sketch.setup();
    sim._wifiConnected = true;
    await sketch.loop();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [reqUrl, reqOpts] = fetchMock.mock.calls[0];
    expect(reqUrl).toBe('https://ntfy.sh/gassensor_sfic_pp');
    expect(reqOpts.method).toBe('POST');
    expect(reqOpts.headers).toEqual({
      Title: 'ESP32 Alert',
      Priority: 'high',
      Tags: 'warning',
    });
    expect(reqOpts.body).toBe('Smoke/ Gas detected');

    const output = logs.join('');
    expect(output).toContain('Smoke/ Gas detected');
    expect(output).toContain('Notification sent, HTTP response: 200');
  });

  it('supports arbitrary variable names, GET/PUT/PATCH/DELETE/sendRequest, headers, auth, and getString()', async () => {
    const fetchMock = vi.fn(async (url, opts) => ({
      status: opts.method === 'DELETE' ? 204 : 200,
      headers: new Map([['content-type', 'application/json'], ['x-custom', 'abc']]),
      text: async () => JSON.stringify({ method: opts.method, url }),
    }));
    global.fetch = fetchMock;

    const sim = new window.ArduinoSimulator();
    const logs = [];
    sim._serialLog = (m) => logs.push(String(m));

    const code = `
#include <HTTPClient.h>

void setup() {
  Serial.begin(115200);
  HTTPClient rest;
  rest.begin("https://api.example.com/items");
  rest.setTimeout(3000);
  rest.setAuthorization("alice", "secret");
  rest.addHeader("Content-Type", "application/json");
  rest.addHeader("content-type", "text/plain");
  int getCode = rest.GET();
  Serial.println("GET:" + String(getCode));
  Serial.println("BODY:" + rest.getString());
  Serial.println("HDR:" + rest.header("X-Custom"));
  Serial.println("HAS:" + String(rest.hasHeader("content-type")));
  Serial.println("SIZE:" + String(rest.getSize()));

  int putCode = rest.PUT("updated");
  int patchCode = rest.PATCH("patched");
  int delCode = rest.DELETE();
  int custCode = rest.sendRequest("POST", "custom");
  Serial.println("CODES:" + String(putCode) + "," + String(patchCode) + "," + String(delCode) + "," + String(custCode));
  Serial.println("ERR:" + HTTPClient::errorToString(-1));
  rest.end();
}
void loop() {}
`;

    const compiled = await sim.compile(code);
    expect(compiled.ok).toBe(true);
    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);
    await sketch.setup();

    const output = logs.join('');
    expect(output).toContain('GET:200');
    expect(output).toContain('"method":"GET"');
    expect(output).toContain('HDR:abc');
    expect(output).toContain('HAS:true');
    expect(output).toContain('CODES:200,200,204,200');
    expect(output).toContain('ERR:connection refused');

    const firstHeaders = fetchMock.mock.calls[0][1].headers;
    expect(firstHeaders['content-type']).toBe('text/plain');
    expect(firstHeaders['Content-Type']).toBeUndefined();
    expect(firstHeaders.Authorization).toBe('Basic YWxpY2U6c2VjcmV0');
  });

  it('supports begin(host, port, uri, https) and begin(WiFiClient, url) overloads', async () => {
    const fetchMock = vi.fn(async (_url) => ({
      status: 201,
      headers: new Map(),
      text: async () => 'created',
    }));
    global.fetch = fetchMock;

    const sim = new window.ArduinoSimulator();
    const logs = [];
    sim._serialLog = (m) => logs.push(String(m));

    const code = `
#include <WiFi.h>
#include <HTTPClient.h>

void setup() {
  Serial.begin(115200);
  WiFiClient client;
  HTTPClient hc = HTTPClient();
  hc.begin(client, "https://example.org/hook");
  int c1 = hc.POST("a");

  hc.begin("iot.example.org", 8443, "v1/data", true);
  int c2 = hc.GET();
  Serial.println(String(c1) + ":" + String(c2));
  hc.end();
}
void loop() {}
`;

    const compiled = await sim.compile(code);
    expect(compiled.ok).toBe(true);
    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);
    await sketch.setup();

    expect(fetchMock.mock.calls[0][0]).toBe('https://example.org/hook');
    expect(fetchMock.mock.calls[1][0]).toBe('https://iot.example.org:8443/v1/data');
    expect(logs.join('')).toContain('201:201');
  });

  it('returns negative error codes on Wi-Fi disconnection, network errors, and timeouts', async () => {
    const sim = new window.ArduinoSimulator();
    const logs = [];
    sim._serialLog = (m) => logs.push(String(m));

    // 1. Network error -> -1
    global.fetch = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    const compiled = await sim.compile(`
#include <HTTPClient.h>
void setup() {
  Serial.begin(115200);
  HTTPClient http;
  http.begin("https://unreachable.invalid/test");
  Serial.println("NET:" + String(http.POST("x")));
}
void loop() {}
`);
    expect(compiled.ok).toBe(true);
    let sketch = compiled.ok ? sim._compiledCtx.fn(...sim._compiledCtx.vals) : null;
    await sketch.setup();
    expect(logs.join('')).toContain('NET:-1');

    // 2. AbortError timeout -> -11
    logs.length = 0;
    global.fetch = vi.fn(async () => {
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      throw err;
    });
    sketch = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await sketch.setup();
    expect(logs.join('')).toContain('NET:-11');

    // 3. Explicit Wi-Fi connection failure -> -1 without calling fetch
    logs.length = 0;
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy;
    sim._wifiBeginAttempted = true;
    sim._wifiConnected = false;
    sketch = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await sketch.setup();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(logs.join('')).toContain('NET:-1');
  });

  it('preserves synthetic PCM stream fallback for audio stream URLs and does not rewrite strings/comments', async () => {
    global.fetch = vi.fn(async () => ({ status: 200, headers: new Map() }));

    const sim = new window.ArduinoSimulator();
    const logs = [];
    sim._serialLog = (m) => logs.push(String(m));

    const code = `
#include <HTTPClient.h>
void setup() {
  Serial.begin(115200);
  // http.GET() in comment should stay untouched
  Serial.println("Literal http.POST() text");
  HTTPClient http;
  http.begin("http://162.244.80.118:9460/stream.mp3");
  int code = http.GET();
  WiFiClient* stream = http.getStreamPtr();
  uint8_t buf[64];
  int n = stream->readBytes(buf, sizeof(buf));
  Serial.println("RADIO:" + String(code) + ":" + String(n));
  http.end();
}
void loop() {}
`;
    const compiled = await sim.compile(code);
    expect(compiled.ok).toBe(true);
    const sketch = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await sketch.setup();

    const output = logs.join('');
    expect(output).toContain('Literal http.POST() text');
    expect(output).toContain('RADIO:200:64');
  });

  it('falls back to /api/http-proxy when browser fetch() fails due to CORS/network error', async () => {
    window.location = { protocol: 'http:' };

    const fetchMock = vi.fn(async (reqUrl, reqOpts) => {
      if (reqUrl === 'https://ntfy.sh/gassensor_sfic') {
        throw new TypeError('Failed to fetch');
      }
      if (reqUrl === '/api/http-proxy') {
        const parsed = JSON.parse(reqOpts.body);
        expect(parsed.url).toBe('https://ntfy.sh/gassensor_sfic');
        expect(parsed.method).toBe('POST');
        expect(parsed.headers).toEqual({ Title: 'ESP32 Alert', Priority: 'high', Tags: 'warning' });
        expect(parsed.body).toBe('Smoke/Gas detected');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 200,
            headers: [['content-type', 'application/json'], ['x-ntfy', 'ok']],
            body: '{"id":"proxy123"}',
          }),
        };
      }
      throw new Error('Unexpected fetch URL: ' + reqUrl);
    });
    global.fetch = fetchMock;

    const sim = new window.ArduinoSimulator();
    const logs = [];
    sim._serialLog = (m) => logs.push(String(m));
    sim._wifiConnected = true;

    const compiled = await sim.compile(`
#include <WiFi.h>
#include <HTTPClient.h>
void setup() {
  Serial.begin(115200);
  HTTPClient http;
  http.begin("https://ntfy.sh/gassensor_sfic");
  http.addHeader("Title", "ESP32 Alert");
  http.addHeader("Priority", "high");
  http.addHeader("Tags", "warning");
  int code = http.POST("Smoke/Gas detected");
  Serial.println("CODE:" + String(code));
  Serial.println("BODY:" + http.getString());
  Serial.println("HDR:" + http.header("x-ntfy"));
  http.end();
}
void loop() {}
`);
    expect(compiled.ok).toBe(true);
    const sketch = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await sketch.setup();

    const output = logs.join('');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(output).toContain('-> 200 (17 bytes) (via proxy)');
    expect(output).toContain('CODE:200');
    expect(output).toContain('BODY:{"id":"proxy123"}');
    expect(output).toContain('HDR:ok');
  });

  it('returns -1 with guidance when both direct fetch and /api/http-proxy are unavailable', async () => {
    window.location = { protocol: 'https:' };

    global.fetch = vi.fn(async (reqUrl) => {
      if (reqUrl === '/api/http-proxy') {
        return { ok: false, status: 404, json: async () => ({ error: 'Not found' }) };
      }
      throw new TypeError('Failed to fetch');
    });

    const sim = new window.ArduinoSimulator();
    const logs = [];
    sim._serialLog = (m) => logs.push(String(m));

    const compiled = await sim.compile(`
#include <HTTPClient.h>
void setup() {
  Serial.begin(115200);
  HTTPClient http;
  http.begin("https://ntfy.sh/gassensor_sfic");
  Serial.println("CODE:" + String(http.POST("hi")));
}
void loop() {}
`);
    expect(compiled.ok).toBe(true);
    const sketch = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await sketch.setup();

    const output = logs.join('');
    expect(output).toContain('CODE:-1');
    expect(output).toContain('run local ArduSim server for HTTP proxy');
  });
});
