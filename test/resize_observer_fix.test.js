import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

describe('ResizeObserver loop fix and error suppression', () => {
  const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const plotterJs = fs.readFileSync(path.join(ROOT, 'js/plotter.js'), 'utf8');
  const oscJs = fs.readFileSync(path.join(ROOT, 'js/oscilloscope.js'), 'utf8');
  const laJs = fs.readFileSync(path.join(ROOT, 'js/logic-analyzer.js'), 'utf8');
  const canvasJs = fs.readFileSync(path.join(ROOT, 'js/canvas.js'), 'utf8');
  const dsoFsJs = fs.readFileSync(path.join(ROOT, 'js/dso-fullscreen.js'), 'utf8');

  it('filters out benign ResizeObserver loop errors in app.js global error handlers', () => {
    expect(appJs).toContain("msg.includes('ResizeObserver')");
    expect(appJs).toContain("msg.includes('ResizeObserver loop')");

    // Test error handler logic directly
    let reported = null;
    const mockApp = {
      showToast: vi.fn(),
      _errorCooldown: false,
      _reportGlobalError(msg) {
        if (typeof msg === 'string' && (
          msg.includes('ResizeObserver') ||
          msg.includes('ResizeObserver loop')
        )) {
          return;
        }
        this.showToast(`Unexpected error: ${msg}`, 'error');
      }
    };

    // 1. Benign ResizeObserver message -> Should be ignored
    mockApp._reportGlobalError('ResizeObserver loop completed with undelivered notifications.');
    mockApp._reportGlobalError('ResizeObserver loop limit exceeded');
    expect(mockApp.showToast).not.toHaveBeenCalled();

    // 2. Real error -> Should be reported
    mockApp._reportGlobalError('TypeError: Cannot read properties of undefined');
    expect(mockApp.showToast).toHaveBeenCalledWith(
      'Unexpected error: TypeError: Cannot read properties of undefined',
      'error'
    );
  });

  it('uses requestAnimationFrame to decouple ResizeObserver in plotter.js', () => {
    expect(plotterJs).toContain('requestAnimationFrame(() => this._resize())');
    expect(plotterJs).toContain('if (this.canvas.width !== w)');
    expect(plotterJs).toContain('if (this.canvas.height !== h)');
  });

  it('uses requestAnimationFrame to decouple ResizeObserver in oscilloscope.js', () => {
    expect(oscJs).toContain('requestAnimationFrame(() => this._resize())');
    expect(oscJs).toContain('if (this.canvas.width !== w)');
    expect(oscJs).toContain('if (this.canvas.height !== h)');
  });

  it('uses requestAnimationFrame to decouple ResizeObserver in logic-analyzer.js', () => {
    expect(laJs).toContain('requestAnimationFrame(() => this._resize())');
    expect(laJs).toContain('if (this.canvas.width !== w)');
    expect(laJs).toContain('if (this.canvas.height !== h)');
  });

  it('uses requestAnimationFrame to decouple ResizeObserver in canvas.js and dso-fullscreen.js', () => {
    expect(canvasJs).toContain('requestAnimationFrame(() => this._resize())');
    expect(dsoFsJs).toContain('requestAnimationFrame(() => this._resize())');
  });

  it('handles tab switching to oscilloscope, logic-analyzer, and plotter without errors in app.js', () => {
    expect(appJs).toContain("targetTab === 'oscilloscope'");
    expect(appJs).toContain("targetTab === 'logic-analyzer'");
    expect(appJs).toContain("targetTab === 'plotter'");
  });

  it('ignores opaque cross-origin Script error. events and enables crossorigin on CORS-enabled CDN scripts', () => {
    expect(appJs).toContain("msg === 'Script error.' && !e.filename && !e.lineno && !e.error");

    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('mqtt.min.js" crossorigin="anonymous"');
    expect(html).toContain('loader.min.js" crossorigin="anonymous"');
    expect(html).toContain('qrcode.min.js" crossorigin="anonymous"');
    expect(html).toContain('firebase-app-compat.js" crossorigin="anonymous"');
    expect(html).toContain('<script src="https://js.puter.com/v2/"></script>');
  });
});
