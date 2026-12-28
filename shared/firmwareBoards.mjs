/**
 * Shared board-to-FQBN & firmware emulator capability registry.
 */

export const FIRMWARE_BOARDS = Object.freeze({
  arduino_uno: Object.freeze({
    id: 'arduino_uno',
    label: 'Arduino Uno (ATmega328P)',
    fqbn: 'arduino:avr:uno',
    arch: 'avr',
    mcu: 'atmega328p',
    clockHz: 16_000_000,
    artifactExt: 'hex',
    emulator: 'avr8js',
    emulatorSupported: true,
  }),
  arduino_nano: Object.freeze({
    id: 'arduino_nano',
    label: 'Arduino Nano (ATmega328P)',
    fqbn: 'arduino:avr:nano',
    arch: 'avr',
    mcu: 'atmega328p',
    clockHz: 16_000_000,
    artifactExt: 'hex',
    emulator: 'avr8js',
    emulatorSupported: true,
  }),
  industrial_plc: Object.freeze({
    id: 'industrial_plc',
    label: 'Ardu-PLC 328 (ATmega328P)',
    fqbn: 'arduino:avr:uno',
    arch: 'avr',
    mcu: 'atmega328p',
    clockHz: 16_000_000,
    artifactExt: 'hex',
    emulator: 'avr8js',
    emulatorSupported: true,
  }),
  esp32_devkit_v1: Object.freeze({
    id: 'esp32_devkit_v1',
    label: 'ESP32 DevKit V1',
    fqbn: 'esp32:esp32:esp32:FlashMode=dio,FlashFreq=40',
    arch: 'xtensa-esp32',
    mcu: 'esp32',
    qemuMachine: 'esp32',
    clockHz: 240_000_000,
    artifactExt: 'bin',
    emulator: 'qemu-esp32',
    emulatorSupported: true,
  }),
  esp32_s3: Object.freeze({
    id: 'esp32_s3',
    label: 'ESP32-S3 DevKitC',
    fqbn: 'esp32:esp32:esp32s3:FlashMode=dio',
    arch: 'xtensa-esp32s3',
    mcu: 'esp32s3',
    qemuMachine: 'esp32s3',
    clockHz: 240_000_000,
    artifactExt: 'bin',
    emulator: 'qemu-esp32s3',
    emulatorSupported: true,
  }),
  esp32_c3: Object.freeze({
    id: 'esp32_c3',
    label: 'ESP32-C3 SuperMini',
    fqbn: 'esp32:esp32:esp32c3:FlashMode=dio',
    arch: 'riscv32-esp32c3',
    mcu: 'esp32c3',
    qemuMachine: 'esp32c3',
    clockHz: 160_000_000,
    artifactExt: 'bin',
    emulator: 'qemu-esp32c3',
    emulatorSupported: true,
  }),
  esp32_cam: Object.freeze({
    id: 'esp32_cam',
    label: 'ESP32-CAM (AI-Thinker)',
    fqbn: 'esp32:esp32:esp32cam:FlashMode=dio,FlashFreq=40',
    arch: 'xtensa-esp32',
    mcu: 'esp32',
    qemuMachine: 'esp32',
    clockHz: 240_000_000,
    artifactExt: 'bin',
    emulator: 'qemu-esp32',
    emulatorSupported: true,
  }),
  pico2w: Object.freeze({
    id: 'pico2w',
    label: 'Raspberry Pi Pico 2 W',
    fqbn: 'rp2040:rp2040:rpipicow',
    arch: 'rp2040',
    mcu: 'rp2040',
    clockHz: 133_000_000,
    artifactExt: 'bin',
    emulator: 'rp2040js',
    emulatorSupported: false,
  }),
  stm32f746_disco: Object.freeze({
    id: 'stm32f746_disco',
    label: 'STM32F746G-DISCO',
    fqbn: 'STMicroelectronics:stm32:Disco',
    arch: 'arm-cortex-m7',
    mcu: 'stm32f746ng',
    clockHz: 216_000_000,
    artifactExt: 'bin',
    emulator: 'cortex-m',
    emulatorSupported: false,
  }),
  teensy41: Object.freeze({
    id: 'teensy41',
    label: 'Teensy 4.1',
    fqbn: 'teensy:avr:teensy41',
    arch: 'arm-cortex-m7',
    mcu: 'imxrt1062',
    clockHz: 600_000_000,
    artifactExt: 'hex',
    emulator: 'cortex-m',
    emulatorSupported: false,
  }),
});

export function getFirmwareBoardConfig(boardId) {
  return FIRMWARE_BOARDS[boardId] || null;
}

export function isAvrFirmwareBoard(boardId) {
  const cfg = FIRMWARE_BOARDS[boardId];
  return Boolean(cfg && cfg.arch === 'avr' && cfg.emulatorSupported);
}

export function isEsp32FirmwareBoard(boardId) {
  const cfg = FIRMWARE_BOARDS[boardId];
  return Boolean(cfg && (cfg.arch.startsWith('xtensa-esp32') || cfg.arch.startsWith('riscv32-esp32')) && cfg.emulatorSupported);
}

export function isFirmwareSupportedBoard(boardId) {
  const cfg = FIRMWARE_BOARDS[boardId];
  return Boolean(cfg && cfg.emulatorSupported);
}
