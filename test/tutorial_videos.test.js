/**
 * test/tutorial_videos.test.js — verifies the 5 generated HD tutorial videos,
 * standalone playlist HTML, and embedded GuideManager Video Tutorials player.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createFakeEl(id) {
  return {
    id,
    _html: '',
    style: {},
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    set innerHTML(val) { this._html = String(val); },
    get innerHTML() { return this._html; },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
  };
}

describe('ArduSim Tutorial Videos & Embedded Video Guide', () => {
  it('verifies all 5 MP4 video files and standalone playlist exist on disk', () => {
    const playlistHtml = readSrc('docs/videos/index.html');
    const expectedFiles = [
      '01_getting_started_workspace.mp4',
      '02_breadboard_sensors_sliders.mp4',
      '03_instruments_plotter_oscilloscope_logic.mp4',
      '04_ai_copilot_erc_heatmap.mp4',
      '05_debugger_subcircuits_webserial.mp4',
    ];
    for (const file of expectedFiles) {
      const fullPath = path.join(ROOT, 'docs', 'videos', file);
      expect(fs.existsSync(fullPath), `Missing ${file}`).toBe(true);
      const st = fs.statSync(fullPath);
      expect(st.size).toBeGreaterThan(250 * 1024);
      expect(playlistHtml).toContain(file);
    }
  });

  it('exposes GUIDE_VIDEO_TUTORIALS in GuideManagerData with valid video srcs and exampleIds', () => {
    const fakePane = createFakeEl('guide-pane-tutorials');
    const win = {
      ArduinoComponents: { COMPONENT_DEFS: {}, COMPONENT_CATALOG: [] },
      addEventListener() {},
    };
    const doc = {
      getElementById: (id) => (id === 'guide-pane-tutorials' ? fakePane : null),
      querySelectorAll: () => [],
      querySelector: () => null,
      body: { classList: { add() {}, remove() {} } },
    };

    const fn = new Function('window', 'document', `${readSrc('js/guide.js')}\n;return window;`);
    fn(win, doc);

    const vids = win.GuideManagerData?.GUIDE_VIDEO_TUTORIALS;
    expect(Array.isArray(vids)).toBe(true);
    expect(vids.length).toBe(5);

    for (const v of vids) {
      expect(fs.existsSync(path.join(ROOT, v.src)), `Missing video asset ${v.src}`).toBe(true);
      expect(fs.existsSync(path.join(ROOT, 'Examples', `${v.exampleId}.json`)), `Missing example ${v.exampleId}`).toBe(true);
    }

    win.GuideManager._renderTutorials();
    expect(fakePane.innerHTML).toContain('id="gt-video-player"');
    expect(fakePane.innerHTML).toContain('src="docs/videos/01_getting_started_workspace.mp4"');
    expect(fakePane.innerHTML).toContain('data-vid="05_debugger_subcircuits_webserial"');
    expect(fakePane.innerHTML).toContain('Load Circuit in Simulator');

    // Switching active video lesson updates the player source
    win.GuideManager._selectedVideo = '05_debugger_subcircuits_webserial';
    win.GuideManager._renderTutorials();
    expect(fakePane.innerHTML).toContain('src="docs/videos/05_debugger_subcircuits_webserial.mp4"');
  });
});
