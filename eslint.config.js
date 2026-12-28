'use strict';

const globals = require('globals');

const projectGlobals = {
  roundRect: 'readonly',
  drawSelectionRect: 'readonly',
  drawTftFramebuffer: 'readonly',
  drawOledFramebuffer: 'readonly',
  Component: 'readonly',
  COMPONENT_DEFS: 'readonly',
  COMPONENT_CLASSES: 'readonly',
  PIN_TYPE: 'readonly',
  defComp: 'readonly',
  registerComponent: 'readonly',
  ArduinoSim: 'readonly',
  ArduinoSimulator: 'readonly',
  ArduinoComponents: 'readonly',
  CircuitCanvas: 'readonly',
  App: 'readonly',
  EditorManager: 'readonly',
  SerialMonitor: 'readonly',
  Oscilloscope: 'readonly',
  Plotter: 'readonly',
  LogicAnalyzer: 'readonly',
  Output: 'readonly',
  StorageManager: 'readonly',
  RemoteControl: 'readonly',
  ElectricalEngine: 'readonly',
  QRCode: 'readonly',
  ComponentSvg: 'readonly',
  getInstPinState: 'readonly',
  getInstPinPWM: 'readonly',
  resistorBands: 'readonly',
  formatResistance: 'readonly',
  hexToRgba: 'readonly',
  escapeHtml: 'readonly',
  sensorValue: 'readonly',
  HIGH: 'readonly',
  LOW: 'readonly',
  DSP: 'readonly',
  getNetResistance: 'readonly',
  SafetyChecker: 'readonly',
  ProjectSharer: 'readonly',
  monaco: 'readonly',
  require: 'readonly',
  firebase: 'readonly',
  AuthManager: 'readonly',
};

module.exports = [
  {
    files: ['js/**/*.js'],
    ignores: ['js/lib/**'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {
        ...globals.browser,
        ...globals.worker,
        ...projectGlobals,
      },
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^(sw|sh|posX|posY|vdivX|vdivY|pathR|totalTime|refTotalTime|panelX|brightness|PROBE_CHANNEL_LABELS|COMPONENT_DEFS|getNetResistance)$' }],
      'no-undef': 'error',
      'no-redeclare': 'off',
      'eqeqeq': ['warn', 'smart'],
      'no-constant-condition': 'warn',
      'no-empty': ['warn', { allowEmptyCatch: true }],
      'no-extra-semi': 'error',
      'no-unreachable': 'error',
    },
  },
  {
    files: ['server/**/*.mjs', 'vite.config.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.node,
      },
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-undef': 'error',
      'eqeqeq': ['warn', 'smart'],
      'no-empty': ['warn', { allowEmptyCatch: true }],
    },
  },
  {
    files: ['shared/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-undef': 'error',
      'eqeqeq': ['warn', 'smart'],
    },
  },
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...projectGlobals,
      },
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-undef': 'error',
      'eqeqeq': ['warn', 'smart'],
    },
  },
  {
    files: ['scripts/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
        ...globals.browser,
        ...projectGlobals,
      },
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-undef': 'error',
      'no-redeclare': 'off',
      'eqeqeq': ['warn', 'smart'],
      'no-empty': ['warn', { allowEmptyCatch: true }],
    },
  },
  {
    files: ['test/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.browser,
        ...globals.mocha,
      },
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-undef': 'error',
    },
  },
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'data/**',
      '*.json',
      'sw.js',
      'js/lib/**',
      'js/dso-fullscreen.js',
    ],
  },
];
