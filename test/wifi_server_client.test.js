import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');

function setupEnvironment() {
  global.window = {
    ArduinoLibs: {},
    ArduinoComponents: { COMPONENT_DEFS: {} },
    CircuitCanvas: null,
    CppTypes: null,
    App: null,
  };
  global.window.parent = global.window;

  eval(fs.readFileSync(path.join(root, 'js', 'libraries', 'cpp_types.js'), 'utf8'));
  eval(fs.readFileSync(path.join(root, 'js', 'simulator.js'), 'utf8'));
  eval(fs.readFileSync(path.join(root, 'js', 'libraries', 'serial.js'), 'utf8'));
  eval(fs.readFileSync(path.join(root, 'js', 'libraries', 'wifi.js'), 'utf8'));
  eval(fs.readFileSync(path.join(root, 'js', 'libraries', 'webserver.js'), 'utf8'));
}

const USER_ESP32_SKETCH = `#include <WiFi.h>

// Replace with your network credentials
const char* ssid = "ArduSim_Network";
const char* password = "password123";

// Set web server port number to 80
WiFiServer server(80);

// Variable to store the HTTP request
String header;

// Auxiliar variables to store the current output state
String output26State = "off";
String output27State = "off";

// Assign output variables to GPIO pins
const int output26 = 26;
const int output27 = 27;

// Current time
unsigned long currentTime = millis();
// Previous time
unsigned long previousTime = 0;
// Define timeout time in milliseconds (example: 2000ms = 2s)
const long timeoutTime = 2000;

void setup() {
  Serial.begin(115200);
// Initialize the output variables as outputs
  pinMode(output26, OUTPUT);
  pinMode(output27, OUTPUT);
// Set outputs to LOW
  digitalWrite(output26, LOW);
  digitalWrite(output27, LOW);

// Connect to Wi-Fi network with SSID and password
  Serial.print("Connecting to ");
  Serial.println(ssid);
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
// Print local IP address and start web server
  Serial.println("");
  Serial.println("WiFi connected.");
  Serial.println("IP address: ");
  Serial.println(WiFi.localIP());
  server.begin();
}

void loop(){
  WiFiClient client = server.available();   // Listen for incoming clients

  if (client) {                             // If a new client connects,
    currentTime = millis();
    previousTime = currentTime;
    Serial.println("New Client.");          // print a message out in the serial port
    String currentLine = "";                // make a String to hold incoming data from the client
    while (client.connected() && currentTime - previousTime <= timeoutTime) {  // loop while the client's connected
      currentTime = millis();
      if (client.available()) {             // if there's bytes to read from the client,
        char c = client.read();             // read a byte, then
        Serial.write(c);                    // print it out the serial monitor
        header += c;
        if (c == '\\n') {                    // if the byte is a newline character
// if the current line is blank, you got two newline characters in a row.
// that's the end of the client HTTP request, so send a response:
          if (currentLine.length() == 0) {
// HTTP headers always start with a response code (e.g. HTTP/1.1 200 OK)
// and a content-type so the client knows what's coming, then a blank line:
            client.println("HTTP/1.1 200 OK");
            client.println("Content-type:text/html");
            client.println("Connection: close");
            client.println();

// turns the GPIOs on and off
            if (header.indexOf("GET /26/on") >= 0) {
              Serial.println("GPIO 26 on");
              output26State = "on";
              digitalWrite(output26, HIGH);
            } else if (header.indexOf("GET /26/off") >= 0) {
              Serial.println("GPIO 26 off");
              output26State = "off";
              digitalWrite(output26, LOW);
            } else if (header.indexOf("GET /27/on") >= 0) {
              Serial.println("GPIO 27 on");
              output27State = "on";
              digitalWrite(output27, HIGH);
            } else if (header.indexOf("GET /27/off") >= 0) {
              Serial.println("GPIO 27 off");
              output27State = "off";
              digitalWrite(output27, LOW);
            }

// Display the HTML web page
            client.println("<!DOCTYPE html><html>");
            client.println("<head><meta name=\\"viewport\\" content=\\"width=device-width, initial-scale=1\\">");
            client.println("<link rel=\\"icon\\" href=\\"data:,\\">");
// CSS to style the on/off buttons
            client.println("<style>html { font-family: Helvetica; display: inline-block; margin: 0px auto; text-align: center;}");
            client.println(".button { background-color: #4CAF50; border: none; color: white; padding: 16px 40px;");
              client.println("text-decoration: none; font-size: 30px; margin: 2px; cursor: pointer;}");
            client.println(".button2 {background-color: #555555;}</style></head>");

// Web Page Heading
            client.println("<body><h1>ESP32 Web Server</h1>");

// Display current state, and ON/OFF buttons for GPIO 26
            client.println("<p>GPIO 26 - State " + output26State + "</p>");
            if (output26State=="off") {
              client.println("<p><a href=\\"/26/on\\"><button class=\\"button\\">ON</button></a></p>");
            } else {
              client.println("<p><a href=\\"/26/off\\"><button class=\\"button button2\\">OFF</button></a></p>");
            }

// Display current state, and ON/OFF buttons for GPIO 27
            client.println("<p>GPIO 27 - State " + output27State + "</p>");
            if (output27State=="off") {
              client.println("<p><a href=\\"/27/on\\"><button class=\\"button\\">ON</button></a></p>");
            } else {
              client.println("<p><a href=\\"/27/off\\"><button class=\\"button button2\\">OFF</button></a></p>");
            }
            client.println("</body></html>");

// The HTTP response ends with another blank line
            client.println();
// Break out of the while loop
            break;
          } else { // if you got a newline, then clear currentLine
            currentLine = "";
          }
        } else if (c != '\\r') {  // if you got anything else but a carriage return character,
          currentLine += c;      // add it to the end of the currentLine
        }
      }
    }
// Clear the header variable
    header = "";
// Close the connection
    client.stop();
    Serial.println("Client disconnected.");
    Serial.println("");
  }
}`;

describe('WiFiServer & WiFiClient Support (<WiFi.h>)', () => {
  beforeEach(() => {
    setupEnvironment();
  });

  it('registers WiFiServer and WiFiClient classes in WiFi plugin', () => {
    const lib = global.window.ArduinoLibs['WiFi'];
    expect(lib).toBeDefined();
    expect(lib.classes).toContain('WiFiServer');
    expect(lib.classes).toContain('WiFiClient');
    expect(lib.includes).toContain('<WiFi.h>');
  });

  it('transpiles WiFiServer, WiFiClient, and uninitialized String declarations cleanly', () => {
    const sim = new global.window.ArduinoSimulator();
    sim.setBoard('esp32_devkit_v1');
    const js = sim.transpile(USER_ESP32_SKETCH);

    expect(js).toContain('new WiFiServer(80)');
    expect(js).toContain('let header = ""');
    expect(js).toContain('let client = server.available()');
    expect(js).toContain('currentLine.length == 0');
    expect(() => new Function(js)).not.toThrow();
  });

  it('runs the full ESP32 WiFiServer GPIO 26/27 sketch end-to-end with Web Browser navigation', async () => {
    const hotspot = {
      id: 'wifi_1',
      type: 'wifi_module',
      x: 400,
      y: 80,
      props: {
        ssid: 'ArduSim_Network',
        password: 'password123',
        channel: 6,
        ipAddress: '192.168.4.1',
      },
    };
    const board = { id: 'b1', type: 'esp32_devkit_v1', x: 100, y: 80, props: {} };
    global.window.CircuitCanvas = {
      components: [board, hotspot],
      wires: [],
      getBoardInst: () => board,
      getBoardInstByIndex: () => board,
    };

    const sim = new global.window.ArduinoSimulator();
    sim.setBoard('esp32_devkit_v1');
    sim.speed = 100;

    const emittedPages = [];
    const serialLogs = [];
    sim.onWebPage = (resp) => emittedPages.push(resp);
    sim.onSerial = (text) => serialLogs.push(text);
    sim.onWebNavigate = (urlPath) => {
      if (sim._wifiNet && typeof sim._wifiNet._handleWebNavigate === 'function') {
        sim._wifiNet._handleWebNavigate(urlPath);
      }
    };

    const compiled = await sim.compile(USER_ESP32_SKETCH);
    expect(compiled.ok).toBe(true);

    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);
    await sketch.setup();

    expect(sim._wifiConnected).toBe(true);
    expect(sim._wifiClientIP).toBe('192.168.4.105');

    // Wait for initial GET / request queued by server.begin()
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    await sleep(250);
    await sketch.loop();

    expect(emittedPages.length).toBe(1);
    expect(emittedPages[0].code).toBe(200);
    expect(emittedPages[0].type).toBe('text/html');
    expect(emittedPages[0].content).toContain('<h1>ESP32 Web Server</h1>');
    expect(emittedPages[0].content).toContain('GPIO 26 - State off');
    expect(emittedPages[0].content).toContain('href="/26/on"');
    expect(emittedPages[0].content).toContain('GPIO 27 - State off');
    expect(sim.pinStates.pin_26).toBe(0);
    expect(sim.pinStates.pin_27).toBe(0);

    // Simulate clicking GPIO 26 ON button in Web Browser
    sim._emitWebNavigate('/26/on');
    await sketch.loop();

    expect(sim.pinStates.pin_26).toBe(1);
    expect(sim.pinStates.pin_27).toBe(0);
    expect(emittedPages.length).toBe(2);
    expect(emittedPages[1].url).toBe('/26/on');
    expect(emittedPages[1].content).toContain('GPIO 26 - State on');
    expect(emittedPages[1].content).toContain('href="/26/off"');

    // Simulate clicking GPIO 27 ON button
    sim._emitWebNavigate('/27/on');
    await sketch.loop();

    expect(sim.pinStates.pin_26).toBe(1);
    expect(sim.pinStates.pin_27).toBe(1);
    expect(emittedPages.length).toBe(3);
    expect(emittedPages[2].content).toContain('GPIO 27 - State on');

    // Simulate clicking GPIO 26 OFF button
    sim._emitWebNavigate('/26/off');
    await sketch.loop();

    expect(sim.pinStates.pin_26).toBe(0);
    expect(sim.pinStates.pin_27).toBe(1);
    expect(emittedPages[3].content).toContain('GPIO 26 - State off');

    const serialOutput = serialLogs.join('');
    expect(serialOutput).toContain('WiFi connected.');
    expect(serialOutput).toContain('192.168.4.105');
    expect(serialOutput).toContain('GPIO 26 on');
    expect(serialOutput).toContain('GPIO 27 on');
    expect(serialOutput).toContain('GPIO 26 off');
  });

  it('supports outgoing WiFiClient HTTP requests and readStringUntil()', () => {
    const sim = new global.window.ArduinoSimulator();
    const rt = global.window.ArduinoLibs['WiFi'].runtime(sim);
    const client = new rt.WiFiClient();

    expect(client.connect('example.com', 80)).toBe(1);
    expect(client.connected()).toBe(true);

    client.println('GET /status HTTP/1.1');
    client.println('Host: example.com');
    client.println();

    expect(client.available()).toBeGreaterThan(0);
    const statusLine = client.readStringUntil(13); // '\r'
    expect(statusLine).toBe('HTTP/1.1 200 OK');
    const rest = client.readString();
    expect(rest).toContain('Content-Type: text/plain');
    client.stop();
    expect(client.connected()).toBe(false);
  });

  it('fails WiFiClient.connect() when WiFi.begin() failed to connect', () => {
    global.window.CircuitCanvas = { components: [], wires: [] };
    const sim = new global.window.ArduinoSimulator();
    const rt = global.window.ArduinoLibs['WiFi'].runtime(sim);

    rt.wifiBegin('MissingSSID', 'badpass');
    const client = new rt.WiFiClient();
    expect(client.connect('192.168.1.50', 80)).toBe(0);
    expect(client.connected()).toBe(false);
  });

  it('supports peer-to-peer WiFiClient <-> WiFiServer socket communication', () => {
    const simServer = new global.window.ArduinoSimulator();
    const simClient = new global.window.ArduinoSimulator();
    simServer._wifiConnected = true;
    simServer._wifiClientIP = '192.168.4.105';
    simClient._wifiConnected = true;
    simClient._wifiClientIP = '192.168.4.106';

    const rtSrv = global.window.ArduinoLibs['WiFi'].runtime(simServer);
    const rtCli = global.window.ArduinoLibs['WiFi'].runtime(simClient);

    const server = new rtSrv.WiFiServer(8080);
    server.begin();

    const outClient = new rtCli.WiFiClient();
    expect(outClient.connect('192.168.4.105', 8080)).toBe(1);
    outClient.println('PING');

    const inClient = server.available();
    expect(inClient).not.toBeNull();
    expect(inClient.connected()).toBe(true);
    expect(inClient.readStringUntil('\n').trim()).toBe('PING');

    inClient.println('PONG');
    expect(outClient.readStringUntil('\n').trim()).toBe('PONG');

    outClient.stop();
    inClient.stop();
    server.stop();
  });

  it('delegates server.begin() when both <WiFi.h> and <WebServer.h> are included', async () => {
    const sim = new global.window.ArduinoSimulator();
    sim.setBoard('esp32_devkit_v1');
    const code = `
      #include <WiFi.h>
      #include <WebServer.h>
      WiFiServer server(80);
      void setup() {
        server.begin();
      }
      void loop() {}
    `;
    const compiled = await sim.compile(code);
    expect(compiled.ok).toBe(true);
    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);
    await sketch.setup();
    expect(sim._wifiNet.activeServer).toBeDefined();
    expect(sim._wifiNet.activeServer._listening).toBe(true);
  });

  it('routes WebBrowser address bar navigation and refresh through _emitWebNavigate for WiFiServer', () => {
    const mockIframeDoc = { open: vi.fn(), write: vi.fn(), close: vi.fn(), addEventListener: vi.fn() };
    const mockIframe = { contentDocument: mockIframeDoc, contentWindow: { document: mockIframeDoc } };
    const mockAddrBar = { value: '', addEventListener: vi.fn() };
    const mockStatusEl = { textContent: '', style: {} };
    const mockBtn = { addEventListener: vi.fn(), textContent: '', style: {} };
    global.document = {
      getElementById(id) {
        if (id === 'webbrowser-iframe') return mockIframe;
        if (id === 'webbrowser-url') return mockAddrBar;
        if (id === 'webbrowser-status') return mockStatusEl;
        if (id === 'btn-webbrowser-refresh' || id === 'btn-webbrowser-auto' || id === 'btn-webbrowser-clear') return mockBtn;
        return null;
      },
    };

    eval(fs.readFileSync(path.join(root, 'js', 'web-browser.js'), 'utf8'));
    const browser = new global.window.WebBrowserClass();
    const sim = new global.window.ArduinoSimulator();
    const rt = global.window.ArduinoLibs['WiFi'].runtime(sim);
    const server = new rt.WiFiServer(80);
    server.begin();

    sim.onWebNavigate = (p) => sim._wifiNet._handleWebNavigate(p);
    global.window.ArduinoSim = sim;

    browser._navigate('http://192.168.4.105/26/on');
    const c1 = server.available();
    expect(c1).not.toBeNull();
    expect(c1.readString()).toContain('GET /26/on HTTP/1.1');

    browser._lastUrl = '/27/on';
    browser._refresh();
    const c2 = server.available();
    expect(c2).not.toBeNull();
    expect(c2.readString()).toContain('GET /27/on HTTP/1.1');
  });
});
