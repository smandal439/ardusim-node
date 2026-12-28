#!/usr/bin/env python3
"""
scripts/generate_tutorial_videos.py
Automated ArduSim tutorial video studio.

Drives the live ArduSim web app in headless Chrome via CDP while capturing
real interactive circuits, oscilloscope traces, AI Copilot, ERC checks,
heatmap flows, and interactive debugger steps, synchronized to Windows TTS
voiceover tracks and encoded as 720p H.264/AAC MP4 videos in docs/videos/.

Usage:
  python scripts/generate_tutorial_videos.py            # render all 5 videos
  python scripts/generate_tutorial_videos.py --only 01  # render matching id
"""

from __future__ import annotations

import asyncio
import base64
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import wave
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Coroutine

import websockets

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "docs" / "videos"
CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
SERVER_PORT = 3199
CDP_PORT = 9299
VIEW_W = 1280
VIEW_H = 720


@dataclass
class Scene:
    title: str
    subtitle: str
    narration: str
    keys: list[str] = field(default_factory=list)
    setup_js: str = ""
    mid_js: str = ""
    cursor_target: str | tuple[int, int] | None = None
    click_target: bool = False
    spotlight_selector: str | None = None
    min_extra_sec: float = 0.65


OVERLAY_INIT_JS = r"""
(() => {
  if (window.__ardusimVidStudio) return;
  const style = document.createElement('style');
  style.id = '__vid_studio_css';
  style.textContent = `
    #__vid_hud_top {
      position: fixed; top: 52px; left: 50%; transform: translateX(-50%);
      z-index: 999990; display: flex; align-items: center; gap: 10px;
      background: rgba(10, 15, 28, 0.90); border: 1px solid rgba(0, 229, 255, 0.48);
      border-radius: 999px; padding: 5px 15px; color: #f8fafc;
      font-family: 'Segoe UI', Inter, sans-serif; font-size: 12.5px;
      box-shadow: 0 8px 26px rgba(0,0,0,0.55); pointer-events: none;
      backdrop-filter: blur(8px);
    }
    #__vid_badge {
      background: linear-gradient(135deg, #0ea5e9, #06b6d4); color: #04121f;
      font-weight: 800; font-size: 11px; padding: 2px 9px; border-radius: 999px;
      letter-spacing: 0.4px; text-transform: uppercase; white-space: nowrap;
    }
    #__vid_step_title { font-weight: 700; color: #e2e8f0; }
    #__vid_keys { display: flex; gap: 5px; margin-left: 4px; }
    .__vid_key {
      background: rgba(255,255,255,0.12); border: 1px solid rgba(255,255,255,0.28);
      border-radius: 5px; padding: 1px 7px; font-family: Consolas, monospace;
      font-size: 11px; font-weight: 700; color: #67e8f9;
    }
    #__vid_caption_bar {
      position: fixed; bottom: 18px; left: 50%; transform: translateX(-50%);
      z-index: 999990; max-width: 860px; min-width: 440px; text-align: center;
      background: rgba(7, 11, 20, 0.91); border: 1px solid rgba(56, 189, 248, 0.35);
      border-radius: 12px; padding: 10px 20px; color: #f1f5f9;
      font-family: 'Segoe UI', Inter, sans-serif; font-size: 15px; font-weight: 500;
      line-height: 1.4; box-shadow: 0 12px 32px rgba(0,0,0,0.65); pointer-events: none;
    }
    #__vid_spotlight {
      position: fixed; z-index: 999985; border: 2.5px solid #00e5ff;
      border-radius: 10px; box-shadow: 0 0 0 9999px rgba(4, 8, 18, 0.32), 0 0 18px rgba(0, 229, 255, 0.75);
      pointer-events: none; transition: all 0.35s cubic-bezier(0.22, 1, 0.36, 1);
      display: none;
    }
    #__vid_cursor {
      position: fixed; left: 640px; top: 360px; width: 22px; height: 22px;
      z-index: 999999; pointer-events: none;
      transform: translate(-3px, -3px);
      transition: left 0.42s cubic-bezier(0.22, 1, 0.36, 1), top 0.42s cubic-bezier(0.22, 1, 0.36, 1);
      filter: drop-shadow(0 3px 6px rgba(0,0,0,0.7));
    }
    .__vid_ripple {
      position: fixed; z-index: 999998; width: 12px; height: 12px;
      border-radius: 50%; border: 3px solid #00e5ff; pointer-events: none;
      transform: translate(-50%, -50%) scale(0.4); opacity: 1;
      transition: transform 0.45s ease-out, opacity 0.45s ease-out;
    }
  `;
  document.head.appendChild(style);

  const hud = document.createElement('div');
  hud.id = '__vid_hud_top';
  hud.innerHTML = `<span id="__vid_badge">ArduSim</span><span id="__vid_step_title"></span><span id="__vid_keys"></span>`;
  document.body.appendChild(hud);

  const cap = document.createElement('div');
  cap.id = '__vid_caption_bar';
  document.body.appendChild(cap);

  const spot = document.createElement('div');
  spot.id = '__vid_spotlight';
  document.body.appendChild(spot);

  const cur = document.createElement('div');
  cur.id = '__vid_cursor';
  cur.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none">
    <path d="M4 2L20 11L12.5 13.5L9.5 21L4 2Z" fill="#00e5ff" stroke="#06101d" stroke-width="2" stroke-linejoin="round"/>
  </svg>`;
  document.body.appendChild(cur);

  window.__ardusimVidStudio = {
    setScene(badgeText, titleText, subtitleText, keys = []) {
      document.getElementById('__vid_badge').textContent = badgeText;
      document.getElementById('__vid_step_title').textContent = titleText;
      document.getElementById('__vid_caption_bar').textContent = subtitleText;
      const kw = document.getElementById('__vid_keys');
      kw.innerHTML = '';
      for (const k of keys) {
        const span = document.createElement('span');
        span.className = '__vid_key';
        span.textContent = k;
        kw.appendChild(span);
      }
    },
    spotlight(selector) {
      const s = document.getElementById('__vid_spotlight');
      if (!selector) { s.style.display = 'none'; return; }
      const el = document.querySelector(selector);
      if (!el) { s.style.display = 'none'; return; }
      const r = el.getBoundingClientRect();
      if (!r || r.width < 2 || r.height < 2) { s.style.display = 'none'; return; }
      s.style.display = 'block';
      s.style.left = Math.max(2, r.left - 5) + 'px';
      s.style.top = Math.max(2, r.top - 5) + 'px';
      s.style.width = (r.width + 10) + 'px';
      s.style.height = (r.height + 10) + 'px';
    },
    moveCursor(target) {
      let x = 640, y = 360;
      if (Array.isArray(target)) { x = target[0]; y = target[1]; }
      else if (typeof target === 'string') {
        const el = document.querySelector(target);
        if (el) {
          const r = el.getBoundingClientRect();
          x = r.left + r.width / 2;
          y = r.top + r.height / 2;
        }
      }
      cur.style.left = x + 'px';
      cur.style.top = y + 'px';
      return { x, y };
    },
    ripple(x, y) {
      const d = document.createElement('div');
      d.className = '__vid_ripple';
      d.style.left = x + 'px';
      d.style.top = y + 'px';
      document.body.appendChild(d);
      requestAnimationFrame(() => {
        d.style.transform = 'translate(-50%, -50%) scale(3.4)';
        d.style.opacity = '0';
      });
      setTimeout(() => d.remove(), 500);
    },
    canvasPinClient(instId, pinId) {
      const cc = window.CircuitCanvas;
      if (!cc) return null;
      const wp = cc._getPinWorldPos(instId, pinId);
      if (!wp) return null;
      const r = cc.canvas.getBoundingClientRect();
      return {
        x: r.left + wp.x * cc.zoom + cc.panX,
        y: r.top + wp.y * cc.zoom + cc.panY,
      };
    }
  };
})();
"""


def synthesize_wav_batch(items: list[tuple[Path, str]]) -> dict[Path, float]:
    """Use Windows SAPI SpeechSynthesizer once in PowerShell to render crisp WAV narration."""
    lines = [
        "Add-Type -AssemblyName System.Speech",
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer",
        "$voices = $s.GetInstalledVoices() | ForEach-Object { $_.VoiceInfo.Name }",
        "if ($voices -contains 'Microsoft Zira Desktop') { $s.SelectVoice('Microsoft Zira Desktop') }",
        "$s.Rate = 1",
    ]
    for wav_path, text in items:
        safe_txt = text.replace("'", "''")
        safe_path = str(wav_path).replace("'", "''")
        lines.append(f"$s.SetOutputToWaveFile('{safe_path}')")
        lines.append(f"$s.Speak('{safe_txt}')")
    lines.append("$s.SetOutputToDefaultAudioDevice(); $s.Dispose()")

    ps_file = items[0][0].parent / "_tts_batch.ps1"
    ps_file.write_text("\n".join(lines), encoding="utf-8")
    subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ps_file)],
        check=True,
    )

    durations: dict[Path, float] = {}
    for wav_path, _ in items:
        with wave.open(str(wav_path), "rb") as wf:
            durations[wav_path] = wf.getnframes() / float(wf.getframerate())
    return durations


class CDPClient:
    def __init__(self, ws_url: str):
        self.ws_url = ws_url
        self.ws = None
        self._id = 0
        self._pending: dict[int, asyncio.Future] = {}
        self._recv_task = None

    async def __aenter__(self):
        self.ws = await websockets.connect(self.ws_url, max_size=32 * 1024 * 1024)
        self._recv_task = asyncio.create_task(self._reader())
        return self

    async def __aexit__(self, *args):
        if self._recv_task:
            self._recv_task.cancel()
        if self.ws:
            await self.ws.close()

    async def _reader(self):
        try:
            async for raw in self.ws:
                msg = json.loads(raw)
                cid = msg.get("id")
                if cid and cid in self._pending:
                    fut = self._pending.pop(cid)
                    if "error" in msg:
                        fut.set_exception(RuntimeError(str(msg["error"])))
                    else:
                        fut.set_result(msg.get("result", {}))
        except asyncio.CancelledError:
            pass

    async def call(self, method: str, params: dict | None = None) -> dict:
        self._id += 1
        cid = self._id
        fut = asyncio.get_event_loop().create_future()
        self._pending[cid] = fut
        await self.ws.send(json.dumps({"id": cid, "method": method, "params": params or {}}))
        return await fut

    async def eval_js(self, expr: str) -> Any:
        res = await self.call(
            "Runtime.evaluate",
            {"expression": expr, "awaitPromise": True, "returnByValue": True},
        )
        return res.get("result", {}).get("value")

    async def screenshot_jpg(self, path: Path) -> None:
        res = await self.call("Page.captureScreenshot", {"format": "jpeg", "quality": 92})
        path.write_bytes(base64.b64decode(res["data"]))


def define_videos() -> list[dict]:
    return [
        {
            "id": "01_getting_started_workspace",
            "badge": "Lesson 1 of 5",
            "title": "Getting Started: Workspace, Wiring & Simulation",
            "scenes": [
                Scene(
                    title="Workspace Overview",
                    subtitle="Welcome to ArduSim — write Arduino C++ on the left, wire circuits in the center, and inspect live hardware signals below.",
                    narration="Welcome to ArduSim! On the left is your Arduino C plus plus editor, the center holds your interactive circuit canvas, components sit on the right, and live debugging instruments dock along the bottom.",
                    keys=["Editor", "Canvas", "Library"],
                    setup_js="""
                      window.App?.loadExampleById?.('blink');
                      setTimeout(() => { window.EditorManager?.editor?.layout?.(); window.App?.canvas?._resize?.(); window.App?.canvas?.fitView?.(); }, 120);
                    """,
                    cursor_target=(640, 260),
                    spotlight_selector="#canvas-wrapper",
                ),
                Scene(
                    title="Colorful Auto-Routed Wiring",
                    subtitle="Click any pin or hole to start a wire, then click its target. Power, ground, and signals automatically choose distinct high-contrast colors.",
                    narration="Wiring components takes two clicks. Notice how wires always render clearly on top of components with distinct colors for 5 volts, ground, and digital signals.",
                    keys=["Click Pin", "Click Target"],
                    setup_js="""
                      const cc = window.CircuitCanvas;
                      if (cc && cc.wires.length) {
                        cc.selectedWire = cc.wires[0];
                        cc._render();
                      }
                    """,
                    cursor_target=(600, 250),
                    mid_js="""
                      const pt = window.__ardusimVidStudio.canvasPinClient('uno', 'D13') || window.__ardusimVidStudio.canvasPinClient('b1', 'D13');
                      if (pt) window.__ardusimVidStudio.moveCursor([pt.x, pt.y]);
                    """,
                    spotlight_selector="#canvas-wrapper",
                ),
                Scene(
                    title="Compile, Run & Live Serial Monitor",
                    subtitle="Press Run (F5) to compile your sketch and start real-time simulation. Watch the LED glow and Serial output stream live.",
                    narration="Now click Run, or press F5, to compile your Arduino sketch and start the simulation. The LED on pin 13 blinks in real time while Serial println streams directly into the Serial Monitor below.",
                    keys=["F5 Run", "Serial Monitor"],
                    cursor_target="#btn-run",
                    click_target=True,
                    setup_js="document.getElementById('tab-serial')?.click();",
                    mid_js="document.getElementById('btn-run')?.click();",
                    spotlight_selector="#btn-run",
                ),
                Scene(
                    title="Watch Live Hardware Reaction",
                    subtitle="Both the built-in Arduino pin 13 LED and external LED pulse together, while the status bar tracks simulated elapsed time.",
                    narration="Every millisecond is tracked accurately, and you can stop or pause the simulation anytime from the top toolbar.",
                    keys=["F6 Stop", "F7 Pause"],
                    cursor_target="#btn-pause",
                    spotlight_selector="#bottom-panel",
                    min_extra_sec=1.0,
                ),
            ],
        },
        {
            "id": "02_breadboard_sensors_sliders",
            "badge": "Lesson 2 of 5",
            "title": "Breadboards, Sensors & Live Interactive Sliders",
            "scenes": [
                Scene(
                    title="Breadboards & Visible Jumper Wires",
                    subtitle="Drop parts onto a solderless breadboard. Hovering any slot highlights its connected strip, and jumper wires stay clearly visible on top.",
                    narration="ArduSim includes realistic 400 and 170 tie-point breadboards. When you place parts or draw jumper wires between holes, wires render on top of the board so every pin and slot connection stays easy to read.",
                    keys=["Breadboard", "Hover Slot"],
                    setup_js="""
                      document.getElementById('btn-stop')?.click();
                      const cc = window.CircuitCanvas;
                      if (cc) {
                        cc.deserialize({
                          components: [
                            { id: 'b1', type: 'arduino_uno', x: 60, y: 120, rotation: 0, props: { label: 'UNO' } },
                            { id: 'bb1', type: 'breadboard', x: 350, y: 100, rotation: 0, props: {} },
                            { id: 'led1', type: 'led', x: 525, y: 120, rotation: 0, props: { color: '#ff3333' } },
                            { id: 'r1', type: 'resistor', x: 525, y: 210, rotation: 0, props: { value: 220, unit: 'Ω' } }
                          ],
                          wires: [
                            { id: 'w1', from: { instId: 'b1', pinId: 'D13' }, to: { instId: 'bb1', pinId: 'ut10' }, color: '#f59e0b', waypoints: [], routeStyle: 'orthogonal', bezierCtrl: null },
                            { id: 'w2', from: { instId: 'bb1', pinId: 'ub10' }, to: { instId: 'led1', pinId: 'anode' }, color: '#22c55e', waypoints: [], routeStyle: 'orthogonal', bezierCtrl: null },
                            { id: 'w3', from: { instId: 'led1', pinId: 'cathode' }, to: { instId: 'r1', pinId: 'p1' }, color: '#94a3b8', waypoints: [], routeStyle: 'orthogonal', bezierCtrl: null },
                            { id: 'w4', from: { instId: 'r1', pinId: 'p2' }, to: { instId: 'bb1', pinId: 'bn10' }, color: '#3b82f6', waypoints: [], routeStyle: 'orthogonal', bezierCtrl: null },
                            { id: 'w5', from: { instId: 'bb1', pinId: 'bn1' }, to: { instId: 'b1', pinId: 'GND1' }, color: '#334155', waypoints: [], routeStyle: 'orthogonal', bezierCtrl: null }
                          ]
                        });
                        cc.hoveredPin = { inst: cc.components[1], pin: window.ArduinoComponents.COMPONENT_DEFS.breadboard.pins.find(p => p.id === 'ut10') };
                        cc._render();
                        cc.fitView?.();
                      }
                    """,
                    cursor_target=(540, 220),
                    spotlight_selector="#canvas-wrapper",
                ),
                Scene(
                    title="Interactive Sensor Sliders in Real Time",
                    subtitle="Load any sensor project like TDS Water Quality or KY-037 Sound, hit Run, and drag live sliders on the canvas to test thresholds.",
                    narration="Every analog and digital sensor provides live interactive sliders right below the component. Here we load the TDS Water Quality example and sweep total dissolved solids past the alarm threshold while running.",
                    keys=["Live Sliders", "TDS Sensor"],
                    setup_js="""
                      window.App?.loadExampleById?.('tds_water_quality_sensor');
                      window.App?.canvas?.fitView?.();
                      document.getElementById('tab-serial')?.click();
                      setTimeout(() => document.getElementById('btn-run')?.click(), 150);
                    """,
                    mid_js="""
                      const cc = window.CircuitCanvas;
                      const tds = cc?.components?.find(c => c.type === 'tds_sensor');
                      if (tds) {
                        tds.runtimeState = tds.runtimeState || {};
                        tds.runtimeState.tds = 780;
                        tds.props.tds = 780;
                        cc.updateSimState?.();
                      }
                    """,
                    cursor_target=(760, 320),
                    min_extra_sec=1.1,
                ),
                Scene(
                    title="Testing I2C RGB & Actuator Feedback",
                    subtitle="Complex I2C modules like the TCS34725 RGB Color Sensor communicate directly with your Arduino libraries and drive real LEDs.",
                    narration="Complex I2C sensors work out of the box too. You can tune color channels, temperature, magnetic Gauss, or vibration and see connected actuators and Serial telemetry respond instantaneously.",
                    keys=["I2C", "TCS34725"],
                    setup_js="""
                      document.getElementById('btn-stop')?.click();
                      window.App?.loadExampleById?.('tcs34725_rgb_color_sensor');
                      window.App?.canvas?.fitView?.();
                      setTimeout(() => document.getElementById('btn-run')?.click(), 150);
                    """,
                    mid_js="""
                      const cc = window.CircuitCanvas;
                      const tcs = cc?.components?.find(c => c.type === 'tcs34725');
                      if (tcs) {
                        tcs.runtimeState = { red: 40, green: 230, blue: 180, clear: 600, ledOn: 1 };
                        tcs.props.red = 40; tcs.props.green = 230; tcs.props.blue = 180;
                      }
                    """,
                    cursor_target=(720, 290),
                    min_extra_sec=0.9,
                ),
            ],
        },
        {
            "id": "03_instruments_plotter_oscilloscope_logic",
            "badge": "Lesson 3 of 5",
            "title": "Oscilloscope, Serial Plotter & Logic Analyzer",
            "scenes": [
                Scene(
                    title="Running a PWM Waveform Circuit",
                    subtitle="Load a PWM or timer sketch and press Run (F5) to feed live analog and digital signals into the virtual bench instruments.",
                    narration="ArduSim includes built-in lab instruments for inspecting waveforms. Let's load a smooth PWM fade sketch and run it to feed live pin activity.",
                    keys=["F5 Run", "PWM"],
                    setup_js="""
                      document.getElementById('btn-stop')?.click();
                      window.App?.loadExampleById?.('fade_led_pwm');
                      window.App?.canvas?.fitView?.();
                      setTimeout(() => document.getElementById('btn-run')?.click(), 120);
                    """,
                    cursor_target="#btn-run",
                    click_target=True,
                ),
                Scene(
                    title="Oscilloscope (DSO) Trace View",
                    subtitle="Switch to the Oscilloscope tab to view real-time voltage waveforms, trigger edges, and time-base scaling.",
                    narration="Open the Oscilloscope tab in the bottom panel to inspect real-time PWM duty cycles and voltage transitions across your pins.",
                    keys=["Oscilloscope"],
                    cursor_target="#tab-oscilloscope",
                    click_target=True,
                    setup_js="""
                      document.getElementById('tab-oscilloscope')?.click();
                      const bp = document.getElementById('bottom-panel');
                      const ml = document.querySelector('.main-layout');
                      if (bp && ml) { bp.classList.remove('collapsed'); bp.style.height = '240px'; ml.style.bottom = '240px'; }
                    """,
                    spotlight_selector="#bottom-panel",
                    min_extra_sec=1.0,
                ),
                Scene(
                    title="Serial Plotter Real-Time Graphs",
                    subtitle="The Plotter tab graphs numeric values printed via Serial.println(), ideal for tuning sensors and PID loops.",
                    narration="Next, open the Plotter tab to stream live time-series charts from any sensor or analog value printed over Serial.",
                    keys=["Plotter"],
                    cursor_target="#tab-plotter",
                    click_target=True,
                    setup_js="""
                      window.App?.loadExampleById?.('tds_water_quality_sensor');
                      setTimeout(() => { window.App?.canvas?.fitView?.(); document.getElementById('btn-run')?.click(); }, 100);
                      document.getElementById('tab-plotter')?.click();
                    """,
                    spotlight_selector="#tab-plotter",
                    min_extra_sec=1.0,
                ),
                Scene(
                    title="Logic Analyzer & Live Pin Monitor",
                    subtitle="Check multi-channel digital timing in the Logic Analyzer or monitor every digital HIGH/LOW and PWM pin at a glance in Pin Monitor.",
                    narration="Finally, switch between the Logic Analyzer and Pin Monitor to audit every GPIO pin's digital state, PWM ratio, and bus timing at once.",
                    keys=["Logic Analyzer", "Pin Monitor"],
                    cursor_target="#tab-logic-analyzer",
                    click_target=True,
                    setup_js="document.getElementById('tab-logic-analyzer')?.click();",
                    mid_js="document.getElementById('tab-pins')?.click();",
                    spotlight_selector="#bottom-panel",
                    min_extra_sec=0.8,
                ),
            ],
        },
        {
            "id": "04_ai_copilot_erc_heatmap",
            "badge": "Lesson 4 of 5",
            "title": "AI Circuit Copilot, ERC Safety & Power Heatmap",
            "scenes": [
                Scene(
                    title="Prompt-to-Circuit AI Assistant",
                    subtitle="Click the AI button (Ctrl+I) to generate full wired circuits and Arduino code from plain English or ask the AI about any component in your library.",
                    narration="Need help building or debugging a project? Open the AI Assistant from the top toolbar or press Control I. It knows ArduSim's full component library and can generate complete circuits and sketches from plain English.",
                    keys=["Ctrl+I", "AI Copilot"],
                    setup_js="document.getElementById('btn-stop')?.click();",
                    cursor_target="#btn-ai-assistant",
                    click_target=True,
                    mid_js="""
                      document.getElementById('btn-ai-assistant')?.click();
                      const inp = document.getElementById('ai-prompt-input');
                      if (inp) inp.value = 'Build an Arduino blink alert using TCS34725 color sensor and green LED';
                    """,
                    spotlight_selector="#btn-ai-assistant",
                    min_extra_sec=0.9,
                ),
                Scene(
                    title="Pre-Run Electrical Rule Check (ERC)",
                    subtitle="Close AI and click the Electrical Rule Check (Alt+E) before powering up to catch shorts, missing LED resistors, and floating grounds.",
                    narration="Before powering up complex builds, run the Pre-Run Electrical Rule Check using Alt E. It automatically catches short circuits, pin conflicts, and missing LED current-limiting resistors.",
                    keys=["Alt+E", "ERC Safety"],
                    setup_js="""
                      window.App?._closeModal?.();
                      window.App?.loadExampleById?.('acs712_current_sensor');
                      window.App?.canvas?.fitView?.();
                    """,
                    cursor_target="#btn-erc-check",
                    click_target=True,
                    mid_js="document.getElementById('btn-erc-check')?.click();",
                    spotlight_selector="#btn-erc-check",
                    min_extra_sec=1.0,
                ),
                Scene(
                    title="Live Current & Power Heatmap",
                    subtitle="Toggle the Heatmap (Alt+H) and press Run to visualize live milliamps, milliwatts, and overload warnings across every wire and component.",
                    narration="Close the ERC report and toggle the Live Current and Power Heatmap with Alt H. As your circuit runs, ArduSim highlights real current flow in milliamps, thermal load, and animated power traces right on the canvas.",
                    keys=["Alt+H", "Live Heatmap"],
                    setup_js="""
                      window.App?._closeModal?.();
                    """,
                    cursor_target="#btn-toggle-heatmap",
                    click_target=True,
                    mid_js="""
                      const cc = window.CircuitCanvas;
                      if (cc && !cc.heatmapMode) cc.toggleHeatmap();
                      document.getElementById('btn-run')?.click();
                    """,
                    spotlight_selector="#canvas-wrapper",
                    min_extra_sec=1.2,
                ),
            ],
        },
        {
            "id": "05_debugger_subcircuits_webserial",
            "badge": "Lesson 5 of 5",
            "title": "Interactive Debugger, Subcircuits & Hardware Export",
            "scenes": [
                Scene(
                    title="Interactive Breakpoints & Variable Inspector",
                    subtitle="Set a breakpoint with F9, open the Debugger tab, and step line-by-line (F10) while inspecting live variables and hardware pin states.",
                    narration="ArduSim's Interactive Debugger lets you set breakpoints on any line with F9. When execution pauses, inspect live variables, watch expressions, and step line-by-line with F10.",
                    keys=["F9 Breakpoint", "F10 Step", "F8 Continue"],
                    setup_js="""
                      document.getElementById('btn-stop')?.click();
                      window.App?.loadExampleById?.('blink');
                      const bp = document.getElementById('bottom-panel');
                      const ml = document.querySelector('.main-layout');
                      if (bp && ml) { bp.classList.remove('collapsed'); bp.style.height = '240px'; ml.style.bottom = '240px'; }
                      document.getElementById('tab-debugger')?.click();
                      window.App?.debugToggleBreakpoint?.(15);
                    """,
                    cursor_target="#tab-debugger",
                    click_target=True,
                    mid_js="document.getElementById('btn-run')?.click();",
                    spotlight_selector="#bottom-panel",
                    min_extra_sec=1.0,
                ),
                Scene(
                    title="Reusable Custom Subcircuit Modules",
                    subtitle="Select multiple components on the canvas and package them into a Custom Black-Box IC Module you can reuse across any project.",
                    narration="Building large schematics? Select multiple components and pack them into a reusable Custom Subcircuit Module with labeled ports, keeping complex circuits clean and modular.",
                    keys=["Shift+Drag", "Subcircuit"],
                    setup_js="""
                      document.getElementById('btn-stop')?.click();
                      window.App?.canvas?.selectAll?.();
                      const cc = window.CircuitCanvas;
                      if (cc) {
                        cc.components.forEach(c => { if (c.type !== 'arduino_uno') c.selected = true; else c.selected = false; });
                        window.App?.openCreateSubcircuitModal?.();
                      }
                    """,
                    cursor_target=(640, 340),
                    min_extra_sec=0.8,
                ),
                Scene(
                    title="USB WebSerial & Arduino IDE Export",
                    subtitle="Ready for real silicon? Connect your board over USB via WebSerial or open File -> Save as Arduino IDE ZIP to flash directly on real hardware.",
                    narration="When your design is ready for real hardware, connect a physical Arduino or ESP32 over USB via WebSerial, or open File and export a ready-to-compile Arduino IDE and PlatformIO ZIP package.",
                    keys=["Connect USB", "Arduino IDE ZIP"],
                    setup_js="""
                      window.App?._closeModal?.();
                    """,
                    cursor_target="#btn-file-menu",
                    click_target=True,
                    mid_js="document.getElementById('btn-file-menu')?.click();",
                    spotlight_selector="#btn-export-arduino-ide",
                    min_extra_sec=0.9,
                ),
            ],
        },
    ]


async def record_video(spec: dict, work_dir: Path) -> Path:
    vid_id = spec["id"]
    print(f"\n=== Generating Tutorial Video: {vid_id} ===", flush=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    tmp_dir = work_dir / vid_id
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)
    tmp_dir.mkdir(parents=True)

    # 1. Synthesize all scene WAV files upfront so we know exact durations
    tts_items: list[tuple[Path, str]] = []
    for idx, sc in enumerate(spec["scenes"]):
        wav_path = tmp_dir / f"scene_{idx:02d}.wav"
        tts_items.append((wav_path, sc.narration))
    durations = synthesize_wav_batch(tts_items)

    # 2. Launch headless Chrome on clean profile
    chrome_prof = tmp_dir / "chrome_prof"
    chrome_proc = subprocess.Popen(
        [
            CHROME_PATH,
            "--headless=new",
            "--disable-gpu",
            "--no-sandbox",
            f"--user-data-dir={chrome_prof}",
            f"--remote-debugging-port={CDP_PORT}",
            f"--window-size={VIEW_W},{VIEW_H}",
            "--hide-scrollbars",
            f"http://127.0.0.1:{SERVER_PORT}/",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    frames_dir = tmp_dir / "frames"
    frames_dir.mkdir()
    concat_entries: list[tuple[str, float]] = []
    audio_segments: list[Path] = []
    frame_idx = 0

    try:
        ws_url = None
        for _ in range(50):
            try:
                data = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{CDP_PORT}/json").read())
                pages = [p for p in data if p.get("type") == "page" and p.get("webSocketDebuggerUrl")]
                if pages:
                    ws_url = pages[0]["webSocketDebuggerUrl"]
                    break
            except Exception:
                await asyncio.sleep(0.2)
        if not ws_url:
            raise RuntimeError("Failed to connect to Chrome CDP")

        async with CDPClient(ws_url) as cdp:
            await cdp.call("Emulation.setDeviceMetricsOverride", {
                "width": VIEW_W, "height": VIEW_H, "deviceScaleFactor": 1, "mobile": False
            })
            # Wait until ArduSim boots and initializes App + Monaco (or _fallbackTA), then load examples bundle
            for _ in range(100):
                ready = await cdp.eval_js("""
                  (() => {
                    try {
                      localStorage.setItem('ardusim-tour-completed', 'true');
                      localStorage.setItem('ardusim-layout', JSON.stringify({ editorW: 310, compW: 245, bottomH: 200 }));
                    } catch(_) {}
                    const ed = window.EditorManager;
                    const edReady = !!(ed && ((ed.monacoReady && ed.editor) || ed._fallbackTA));
                    const loadingHidden = !document.getElementById('loading-overlay') || document.getElementById('loading-overlay').classList.contains('hidden') || getComputedStyle(document.getElementById('loading-overlay')).display === 'none';
                    return !!(window.App && window.App.canvas && window.ArduinoComponents && edReady && loadingHidden);
                  })()
                """)
                if ready:
                    break
                await asyncio.sleep(0.25)

            # Dismiss Login Gate as Guest, load 306 examples bundle, close tour/guide overlays, expand 3-pane workspace
            await cdp.eval_js("""
              (async () => {
                document.getElementById('gate-btn-guest')?.click();
                document.getElementById('login-gate')?.classList.add('hidden');
                window.App?._endTour?.();
                window.Guide?.close?.();
                document.getElementById('tour-overlay')?.classList.add('hidden');
                await window.App?._loadExamplesDataBundle?.();
                const ep = document.getElementById('panel-editor');
                const cp = document.getElementById('panel-components');
                const bp = document.getElementById('bottom-panel');
                const ml = document.querySelector('.main-layout');
                if (ep) { ep.classList.remove('collapsed'); ep.style.width = '310px'; ep.style.flex = '0 0 auto'; }
                if (cp) { cp.classList.remove('collapsed'); cp.style.width = '245px'; cp.style.flex = '0 0 auto'; }
                if (bp && ml) { bp.classList.remove('collapsed'); bp.style.height = '200px'; ml.style.bottom = '200px'; }
                document.body.classList.remove('bottom-collapsed', 'layout-circuit-focus', 'layout-code-focus');
                document.body.classList.add('layout-default');
                window.App?._refreshPanelToggles?.();
                setTimeout(() => { window.EditorManager?.editor?.layout?.(); window.App?.canvas?._resize?.(); window.App?.canvas?.fitView?.(); }, 100);
              })()
            """)
            await asyncio.sleep(0.75)
            await cdp.eval_js(OVERLAY_INIT_JS)

            for idx, sc in enumerate(spec["scenes"]):
                wav_path = tmp_dir / f"scene_{idx:02d}.wav"
                audio_dur = durations[wav_path]
                target_dur = audio_dur + sc.min_extra_sec

                # Pad scene WAV with trailing silence matching min_extra_sec so total durations align identically
                padded_wav = tmp_dir / f"scene_{idx:02d}_pad.wav"
                subprocess.run(
                    [
                        "ffmpeg", "-y", "-i", str(wav_path),
                        "-af", f"apad=pad_dur={sc.min_extra_sec:.3f}",
                        "-t", f"{target_dur:.3f}",
                        str(padded_wav),
                    ],
                    check=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                audio_segments.append(padded_wav)

                # Configure scene & overlay
                if sc.setup_js:
                    await cdp.eval_js(f"(() => {{ {sc.setup_js} }})()")
                    await asyncio.sleep(0.22)

                meta_js = f"""
                  window.__ardusimVidStudio.setScene(
                    {json.dumps(spec['badge'])},
                    {json.dumps(sc.title)},
                    {json.dumps(sc.subtitle)},
                    {json.dumps(sc.keys)}
                  );
                  window.__ardusimVidStudio.spotlight({json.dumps(sc.spotlight_selector)});
                """
                await cdp.eval_js(meta_js)

                if sc.cursor_target is not None:
                    pos = await cdp.eval_js(f"window.__ardusimVidStudio.moveCursor({json.dumps(sc.cursor_target)})")
                else:
                    pos = None

                # Capture live frames for `target_dur` seconds, firing mid_js & click ripple partway through
                t_start = time.perf_counter()
                prev_t = t_start
                mid_fired = False
                click_fired = False
                scene_frames: list[tuple[str, float]] = []

                while True:
                    now = time.perf_counter()
                    elapsed = now - t_start
                    if elapsed >= target_dur:
                        break

                    if not click_fired and sc.click_target and pos and elapsed >= min(0.75, target_dur * 0.25):
                        click_fired = True
                        await cdp.eval_js(f"window.__ardusimVidStudio.ripple({pos['x']}, {pos['y']})")

                    if not mid_fired and sc.mid_js and elapsed >= min(1.15, target_dur * 0.35):
                        mid_fired = True
                        await cdp.eval_js(f"(() => {{ {sc.mid_js} }})()")

                    frame_name = f"f_{frame_idx:05d}.jpg"
                    frame_path = frames_dir / frame_name
                    await cdp.screenshot_jpg(frame_path)
                    capture_t = time.perf_counter()
                    dt = max(0.033, capture_t - prev_t)
                    if scene_frames:
                        # Assign elapsed dt to the previous frame so timeline represents true wall-clock pacing
                        scene_frames[-1] = (scene_frames[-1][0], dt)
                    scene_frames.append((frame_name, 0.04))
                    prev_t = capture_t
                    frame_idx += 1
                    await asyncio.sleep(0.03)

                # Normalize scene frame durations so their sum matches `target_dur` precisely
                total_scene_time = sum(d for _, d in scene_frames) or 1.0
                scale = target_dur / total_scene_time
                for fn, d in scene_frames:
                    concat_entries.append((fn, d * scale))

                print(f"  Scene {idx+1}/{len(spec['scenes'])}: {sc.title} ({len(scene_frames)} frames, {target_dur:.2f}s)", flush=True)

    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=5)
        except Exception:
            chrome_proc.kill()

    # 3. Assemble video concat manifest & merged WAV audio, then encode MP4
    frames_txt = tmp_dir / "frames.txt"
    txt_lines = []
    for fn, dur in concat_entries:
        txt_lines.append(f"file 'frames/{fn}'")
        txt_lines.append(f"duration {dur:.6f}")
    txt_lines.append(f"file 'frames/{concat_entries[-1][0]}'")
    frames_txt.write_text("\n".join(txt_lines), encoding="utf-8")

    audio_txt = tmp_dir / "audio.txt"
    audio_txt.write_text("\n".join(f"file '{p.name}'" for p in audio_segments), encoding="utf-8")
    merged_wav = tmp_dir / "narration.wav"
    subprocess.run(
        ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(audio_txt), "-c", "copy", str(merged_wav)],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    out_mp4 = OUT_DIR / f"{vid_id}.mp4"
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-f", "concat", "-safe", "0", "-i", str(frames_txt),
            "-i", str(merged_wav),
            "-c:v", "libx264", "-preset", "fast", "-crf", "23",
            "-pix_fmt", "yuv420p", "-r", "24",
            "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2",
            "-movflags", "+faststart", "-shortest",
            str(out_mp4),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    mb = out_mp4.stat().st_size / (1024 * 1024)
    print(f"Saved {out_mp4.relative_to(ROOT)} ({mb:.2f} MB)", flush=True)
    return out_mp4


async def main() -> None:
    only = None
    if "--only" in sys.argv:
        idx = sys.argv.index("--only")
        if idx + 1 < len(sys.argv):
            only = sys.argv[idx + 1].strip()

    videos = define_videos()
    if only:
        videos = [v for v in videos if only in v["id"]]
        if not videos:
            raise SystemExit(f"No video matching '{only}'")

    env = os.environ.copy()
    env["PORT"] = str(SERVER_PORT)
    srv = subprocess.Popen(
        ["node", "server.js"],
        cwd=str(ROOT),
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    work_dir = Path(tempfile.mkdtemp(prefix="ardusim_vid_"))
    try:
        for _ in range(30):
            try:
                if urllib.request.urlopen(f"http://127.0.0.1:{SERVER_PORT}/").status == 200:
                    break
            except Exception:
                await asyncio.sleep(0.2)

        for spec in videos:
            await record_video(spec, work_dir)
    finally:
        srv.terminate()
        try:
            srv.wait(timeout=5)
        except Exception:
            srv.kill()
        shutil.rmtree(work_dir, ignore_errors=True)


if __name__ == "__main__":
    asyncio.run(main())
