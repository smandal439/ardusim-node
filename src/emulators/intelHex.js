/**
 * Intel HEX parser for AVR / ARM firmware images.
 */

export function parseIntelHex(hexText, flashSizeBytes = 0x8000) {
  if (typeof hexText !== 'string' || !hexText.trim()) {
    throw new Error('Empty Intel HEX input');
  }

  const progBytes = new Uint8Array(flashSizeBytes);
  let upperAddr = 0;
  let maxByteAddr = 0;
  let sawEof = false;

  const lines = hexText.split(/\r?\n/);
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx].trim();
    if (!line) continue;
    if (!line.startsWith(':')) {
      throw new Error(`Invalid Intel HEX line ${lineIdx + 1}: missing ':'`);
    }
    if (line.length < 11 || (line.length - 1) % 2 !== 0) {
      throw new Error(`Invalid Intel HEX line ${lineIdx + 1}: malformed length`);
    }

    const byteCount = parseInt(line.slice(1, 3), 16);
    const addr = parseInt(line.slice(3, 7), 16);
    const recordType = parseInt(line.slice(7, 9), 16);
    const expectedLen = 11 + byteCount * 2;
    if (line.length !== expectedLen) {
      throw new Error(`Invalid Intel HEX line ${lineIdx + 1}: byte count mismatch`);
    }

    let checksumSum = byteCount + (addr >> 8) + (addr & 0xff) + recordType;
    const dataBytes = new Uint8Array(byteCount);
    for (let i = 0; i < byteCount; i++) {
      const b = parseInt(line.slice(9 + i * 2, 11 + i * 2), 16);
      dataBytes[i] = b;
      checksumSum += b;
    }
    const fileChecksum = parseInt(line.slice(9 + byteCount * 2, 11 + byteCount * 2), 16);
    if (((checksumSum + fileChecksum) & 0xff) !== 0) {
      throw new Error(`Invalid Intel HEX checksum on line ${lineIdx + 1}`);
    }

    if (recordType === 0x00) {
      const baseAddr = upperAddr + addr;
      for (let i = 0; i < byteCount; i++) {
        const dest = baseAddr + i;
        if (dest < flashSizeBytes) {
          progBytes[dest] = dataBytes[i];
          if (dest + 1 > maxByteAddr) maxByteAddr = dest + 1;
        }
      }
    } else if (recordType === 0x01) {
      sawEof = true;
      break;
    } else if (recordType === 0x02 && byteCount === 2) {
      upperAddr = ((dataBytes[0] << 8) | dataBytes[1]) << 4;
    } else if (recordType === 0x04 && byteCount === 2) {
      upperAddr = ((dataBytes[0] << 8) | dataBytes[1]) << 16;
    }
  }

  if (!sawEof && maxByteAddr === 0) {
    throw new Error('Intel HEX contains no program data');
  }

  const progMem = new Uint16Array(progBytes.buffer);
  return { progMem, byteCount: maxByteAddr };
}

export function isIntelHexText(text) {
  if (typeof text !== 'string') return false;
  const firstLine = text.trimStart().split(/\r?\n/, 1)[0]?.trim() || '';
  return /^:[0-9a-fA-F]{10,}$/.test(firstLine);
}
