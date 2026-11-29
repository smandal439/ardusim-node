import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(__dirname, '..');

describe('Auto-Save Status in Simulation Status Bar', () => {
  it('verifies #autosave-status is located in #sim-statusbar and not inside the navbar header in index.html', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

    // Extract header section
    const headerMatch = html.match(/<header[\s\S]*?<\/header>/);
    expect(headerMatch).not.toBeNull();
    const headerContent = headerMatch[0];

    // Extract sim-statusbar section until MAIN LAYOUT
    const statusbarMatch = html.match(/<div class="sim-statusbar" id="sim-statusbar">([\s\S]*?)<\/div>\s*<!-- -+ MAIN LAYOUT/);
    expect(statusbarMatch).not.toBeNull();
    const statusbarContent = statusbarMatch[1];

    // Must NOT be in the header (navbar)
    expect(headerContent).not.toContain('id="autosave-status"');

    // MUST be in the sim-statusbar
    expect(statusbarContent).toContain('id="autosave-status"');
    expect(statusbarContent).toContain('class="autosave-status"');
  });

  it('verifies css/style.css defines layout rules for .sim-statusbar .autosave-status', () => {
    const css = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');

    expect(css).toMatch(/\.sim-statusbar\s+\.autosave-status\s*\{[^}]*margin-left:\s*auto/);
  });

  it('StorageManager._updateAutoSaveStatus updates the autosave-status element', () => {
    let textContent = '';
    let title = '';

    const mockElement = {
      set textContent(v) { textContent = v; },
      get textContent() { return textContent; },
      set title(v) { title = v; },
      get title() { return title; }
    };

    const mockDoc = {
      getElementById(id) {
        if (id === 'autosave-status') return mockElement;
        return null;
      }
    };

    const mockWindow = {
      document: mockDoc,
      localStorage: {
        getItem() { return null; },
        setItem() {}
      }
    };

    const context = vm.createContext({
      window: mockWindow,
      document: mockDoc,
      localStorage: mockWindow.localStorage,
      Date: global.Date,
      String: global.String,
      console
    });

    const storageCode = fs.readFileSync(path.join(ROOT, 'js', 'storage.js'), 'utf8');
    vm.runInContext(storageCode, context);

    const sm = context.window.StorageManager;
    expect(sm).toBeDefined();

    // Set savedAt time to 15:30:45 local time
    const fakeTime = new Date(2026, 10, 15, 15, 30, 45).getTime();
    sm._lastSavedAt = fakeTime;
    sm._updateAutoSaveStatus();

    expect(textContent).toBe('Auto-saved 15:30:45');
    expect(title).toContain('Last auto-saved at');
  });

  it('StorageManager.autoLoad sets _lastSavedAt and updates status if savedAt is present in project', () => {
    let textContent = '';
    let title = '';

    const mockElement = {
      set textContent(v) { textContent = v; },
      get textContent() { return textContent; },
      set title(v) { title = v; },
      get title() { return title; }
    };

    const mockDoc = {
      getElementById(id) {
        if (id === 'autosave-status') return mockElement;
        return null;
      }
    };

    const savedTime = new Date(2026, 10, 15, 12, 0, 0).getTime();
    const storedProject = {
      version: 2,
      name: 'AutoSaved Circuit',
      savedAt: savedTime,
      files: { 'sketch.ino': 'void setup() {}' },
      circuit: { components: [], wires: [] }
    };

    const mockWindow = {
      document: mockDoc,
      localStorage: {
        getItem(k) {
          if (k === 'ardusim_project') {
            return JSON.stringify(storedProject);
          }
          return null;
        },
        setItem() {}
      }
    };

    const context = vm.createContext({
      window: mockWindow,
      document: mockDoc,
      localStorage: mockWindow.localStorage,
      Date: global.Date,
      String: global.String,
      JSON: global.JSON,
      console
    });

    const storageCode = fs.readFileSync(path.join(ROOT, 'js', 'storage.js'), 'utf8');
    vm.runInContext(storageCode, context);

    const sm = context.window.StorageManager;
    const project = sm.autoLoad();

    expect(project).toBeDefined();
    expect(sm._lastSavedAt).toBe(savedTime);
    expect(textContent).toBe('Auto-saved 12:00:00');
  });
});
