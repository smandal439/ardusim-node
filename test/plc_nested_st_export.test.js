import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

beforeAll(() => {
  global.window = {};
  const code = readSrc('js/plc.js');
  new Function('window', code)(global.window);
});

describe('PLC Nested Branches, Structured Text & PLCopen XML Export', () => {
  it('compiles nested parallel branches (up to 3 levels) into valid Arduino C++', () => {
    const { generateArduinoCode, normalizeProgram } = global.window.PLCLadder;
    const prog = normalizeProgram({
      mode: 'ladder',
      rungs: [
        {
          elements: [
            {
              type: 'BRANCH',
              paths: [
                [
                  { type: 'NO', input: 'I0_0' },
                  {
                    type: 'BRANCH',
                    paths: [
                      [{ type: 'NO', input: 'I0_1' }],
                      [{ type: 'NO', input: 'M0_0' }],
                    ],
                  },
                ],
                [{ type: 'NO', input: 'I0_2' }],
              ],
            },
          ],
          output: 'Q0_0',
        },
      ],
    });
    expect(prog.rungs).toHaveLength(1);
    const cpp = generateArduinoCode(prog);
    expect(cpp).toContain('_plcBranch0');
    expect(cpp).toContain('_plcBranch1');
  });

  it('exports ladder rungs to valid IEC 61131-3 ST and round-trips through generateArduinoCodeFromST', () => {
    const { ladderToST, generateArduinoCodeFromST, exportPLCopenXML } = global.window.PLCLadder;
    const prog = {
      mode: 'ladder',
      rungs: [
        {
          comment: 'Seal-in motor control',
          elements: [
            {
              type: 'BRANCH',
              paths: [
                [{ type: 'NO', input: 'I0_0' }],
                [{ type: 'NO', input: 'Q0_0' }],
              ],
            },
            { type: 'NC', input: 'I0_1' },
          ],
          output: 'Q0_0',
        },
      ],
    };

    const st = ladderToST(prog);
    expect(st).toContain('PROGRAM ArduSimPLC');
    expect(st).toContain('Q0.0 := ((I0.0) OR (Q0.0)) AND NOT I0.1;');
    expect(st).toContain('END_PROGRAM');

    const cpp = generateArduinoCodeFromST(st);
    expect(cpp).toContain('digitalWrite(8');

    const xml = exportPLCopenXML(prog, 'MotorControl');
    expect(xml).toContain('http://www.plcopen.org/xml/tc6_0201');
    expect(xml).toContain('<pou name="Main" pouType="program">');
    expect(xml).toContain('Q0.0 := ((I0.0) OR (Q0.0)) AND NOT I0.1;');
  });
});
