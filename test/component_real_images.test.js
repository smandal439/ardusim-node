import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const IMG_DIR = path.join(ROOT, 'img', 'components');

describe('Real Images for Components', () => {
  describe('Generated component PNG asset files', () => {
    it('contains real PNG image assets in img/components directory', () => {
      expect(fs.existsSync(IMG_DIR)).toBe(true);
      const files = fs.readdirSync(IMG_DIR).filter(f => f.endsWith('.png'));
      expect(files.length).toBeGreaterThanOrEqual(100);
    });

    it('contains images for core microcontrollers and development boards', () => {
      const boards = ['arduino_uno.png', 'arduino_nano.png', 'esp32_devkit_v1.png', 'pico2w.png', 'teensy41.png'];
      for (const b of boards) {
        const filePath = path.join(IMG_DIR, b);
        expect(fs.existsSync(filePath), `Missing image ${b}`).toBe(true);
        expect(fs.statSync(filePath).size).toBeGreaterThan(200);
      }
    });

    it('contains images for primary sensors, passives, and actuators', () => {
      const items = ['breadboard.png', 'resistor.png', 'hcsr04.png', 'servo.png', 'dht11.png', 'pir.png', 'potentiometer.png', 'push_button.png', 'lcd1602.png', 'oled_ssd1306.png'];
      for (const item of items) {
        const filePath = path.join(IMG_DIR, item);
        expect(fs.existsSync(filePath), `Missing image ${item}`).toBe(true);
        expect(fs.statSync(filePath).size).toBeGreaterThan(200);
      }
    });
  });

  describe('ComponentSvg preview helper integration', () => {
    const codeSvg = fs.readFileSync(path.join(ROOT, 'js/components/component-svg.js'), 'utf8');
    const fn = new Function('window', `${codeSvg}\nreturn window.ComponentSvg;`);
    const ComponentSvg = fn({ ArduinoComponents: {} });

    it('exposes getImagePath and getPreviewHtml methods', () => {
      expect(typeof ComponentSvg.getImagePath).toBe('function');
      expect(typeof ComponentSvg.getPreviewHtml).toBe('function');
    });

    it('returns valid image path for component id', () => {
      expect(ComponentSvg.getImagePath('arduino_uno')).toBe('img/components/arduino_uno.png');
      expect(ComponentSvg.getImagePath('hcsr04')).toBe('img/components/hcsr04.png');
    });

    it('generates composite HTML with real img and graceful SVG fallback', () => {
      const html = ComponentSvg.getPreviewHtml('arduino_uno', { name: 'Arduino Uno R3' });
      expect(html).toContain('class="comp-real-img"');
      expect(html).toContain('src="img/components/arduino_uno.png"');
      expect(html).toContain('loading="lazy"');
      expect(html).toContain('class="comp-svg-wrap"');
      expect(html).toContain('class="comp-svg-preview"');
    });
  });

  describe('CSS rules for real images across UI sections', () => {
    const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');

    it('defines styles for .comp-real-img in sidebar component drawer', () => {
      expect(css).toContain('.comp-icon .comp-real-img');
    });

    it('defines styles for .comp-real-img in guide cards and detail sheets', () => {
      expect(css).toContain('.gc-card-preview .comp-real-img');
      expect(css).toContain('.gc-detail-preview .comp-real-img');
    });
  });
});
