import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

describe('View Modes & Fullscreen Full Height (No Blank Bottom Portion)', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');

  describe('HTML markup in View dropdown', () => {
    it('contains buttons for single panel focus (Code, Circuit, Serial)', () => {
      expect(html).toContain('id="btn-view-code"');
      expect(html).toContain('id="btn-view-circuit"');
      expect(html).toContain('id="btn-view-serial"');
    });

    it('contains buttons for Fullscreen modes in View menu', () => {
      expect(html).toContain('id="btn-view-fullscreen-canvas"');
      expect(html).toContain('id="btn-view-fullscreen-editor"');
    });
  });

  describe('CSS rules eliminate bottom gap in view and fullscreen modes', () => {
    it('ensures body.view-code sets main-layout bottom to 0 !important', () => {
      expect(css).toMatch(/body\.view-code\s+\.main-layout\s*\{[^}]*bottom:\s*0\s*!important/);
    });

    it('ensures body.view-circuit sets main-layout bottom to 0 !important', () => {
      expect(css).toMatch(/body\.view-circuit\s+\.main-layout\s*\{[^}]*bottom:\s*0\s*!important/);
    });

    it('ensures body.canvas-fullscreen sets main-layout top and bottom to 0 !important', () => {
      expect(css).toMatch(/body\.canvas-fullscreen\s+\.main-layout\s*\{[^}]*top:\s*0\s*!important/);
      expect(css).toMatch(/body\.canvas-fullscreen\s+\.main-layout\s*\{[^}]*bottom:\s*0\s*!important/);
    });

    it('ensures body.editor-fullscreen sets main-layout top and bottom to 0 !important', () => {
      expect(css).toMatch(/body\.editor-fullscreen\s+\.main-layout\s*\{[^}]*top:\s*0\s*!important/);
      expect(css).toMatch(/body\.editor-fullscreen\s+\.main-layout\s*\{[^}]*bottom:\s*0\s*!important/);
    });

    it('ensures panel-canvas and panel-editor take 100% width and height in full modes', () => {
      expect(css).toMatch(/body\.view-circuit\s+\.panel-canvas\s*\{[^}]*flex:\s*1\s+1\s+100%\s*!important/);
      expect(css).toMatch(/body\.view-code\s+\.panel-editor\s*\{[^}]*flex:\s*1\s+1\s+100%\s*!important/);
      expect(css).toMatch(/body\.canvas-fullscreen\s+\.panel-canvas\s*\{[^}]*flex:\s*1\s+1\s+100%\s*!important/);
      expect(css).toMatch(/body\.editor-fullscreen\s+\.panel-editor\s*\{[^}]*flex:\s*1\s+1\s+100%\s*!important/);
    });
  });

  describe('JS App Methods for View & Fullscreen', () => {
    it('app.js defines _setView, _toggleCanvasFullscreen, and _toggleEditorFullscreen', () => {
      const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
      expect(appJs).toContain('_setView(view)');
      expect(appJs).toContain('_toggleCanvasFullscreen()');
      expect(appJs).toContain('_toggleEditorFullscreen()');
      expect(appJs).toContain('btn-view-fullscreen-canvas');
      expect(appJs).toContain('btn-view-fullscreen-editor');
      expect(appJs).toContain('mainLayout.style.bottom = \'\'');
    });
  });
});
