/* -------------------------------------------------------
   editor.js — Monaco Editor Integration (with Hash Sharing)
   ------------------------------------------------------- 
*/

'use strict';

const EditorManager = {
  editor: null,
  monacoReady: false,
  _autoCompileTimer: null,
  _lastCompileCode: '',

  /* ── Multi-file state ── */
  files: {},
  activeFile: null,
  _fileStates: {},
  _contextTarget: null,

  /* ── Interactive Debugger state ── */
  _breakpoints: new Set(),
  _pausedLine: null,
  _dbgDecorationIds: [],

  /* ── 8085 / 8051 Hex Code Viewer state ── */
  _hexMode: false,
  _hexViewFormat: 'listing',
  _lastHexData: null,
  _hexEventsBound: false,

  DEFAULT_CODE: `void setup() {

}

void loop() {

}`,

  BLINK_STARTER_CODE: `void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(500);
  digitalWrite(13, LOW);
  delay(500);
}`,

  STM32_DEFAULT_CODE: `#include "stm32f7xx.h"

void SystemClock_Config(void);

int main(void) {
  HAL_Init();
  SystemClock_Config();

  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOIEN;

  GPIOI->MODER |= (1 << (1 * 2));

  while (1) {
    GPIOI->ODR |= (1 << 1);
    HAL_Delay(500);
    GPIOI->ODR &= ~(1 << 1);
    HAL_Delay(500);
  }
}

void SystemClock_Config(void) {
}`,

  I8085_DEFAULT_CODE: `; Intel 8085 - Blink LED on PB.5
; LED toggles every ~500ms

        MVI A, 20H       ; Enable PB5 output
        OUT 00H          ; Configure PB as output

LOOP:   MVI A, 20H       ; Set PB5 HIGH
        OUT 01H          ; Write to PB
        MVI B, FFH       ; Delay counter
DLY1:   MVI C, FFH
DLY2:   DCR C
        JNZ DLY2
        DCR B
        JNZ DLY1

        MVI A, 00H       ; Set PB5 LOW
        OUT 01H          ; Write to PB
        MVI B, FFH
DLY3:   MVI C, FFH
DLY4:   DCR C
        JNZ DLY4
        DCR B
        JNZ DLY3

        JMP LOOP         ; Repeat`,

  I8051_DEFAULT_CODE: `; Intel 8051 - Blink LED on P1.7
; LED toggles every ~500ms

        ORG 0000H

LOOP:   CLR P1.7         ; LED ON (active low)
        ACALL DELAY
        SETB P1.7        ; LED OFF
        ACALL DELAY
        SJMP LOOP

DELAY:  MOV R2, #0FFH
DL1:    MOV R3, #0FFH
DL2:    DJNZ R3, DL2
        DJNZ R2, DL1
        RET
        END`,

  _getDefaultCode() {
    const board = window.App?.canvas?.getBoardInst?.()?.type || window.App?.sim?.board || 'arduino_uno';
    if (board === 'stm32f746_disco') return this.STM32_DEFAULT_CODE;
    if (board === 'intel_8085') return this.I8085_DEFAULT_CODE;
    if (board === 'intel_8051') return this.I8051_DEFAULT_CODE;
    return this.DEFAULT_CODE;
  },

  init() {
    const isMobile = window.matchMedia('(max-width: 768px)').matches;

    if (isMobile) {
      this._initMobileEditor();
      return;
    }

    if (typeof require !== 'function' || typeof require.config !== 'function') {
      console.error('Monaco loader not available');
      this._initFallback();
      return;
    }

    require(['vs/editor/editor.main'], () => {
      this._registerArduinoLanguage();
      this._registerAsmLanguage();
      this._createEditor();
      this.monacoReady = true;

      const hashLoaded = this.loadFromUrlHash();
      this.loadSavedTheme();
      this._listenSystemThemeChanges();
      this._bindHexViewerEvents();

      if (window.App) window.App.onEditorReady(hashLoaded);
      this.syncHexModeTab();
    }, (err) => {
      console.error('Monaco failed to load, falling back to plain text editor:', err);
      this._initFallback();
    });
  },

  _registerArduinoLanguage() {
    monaco.languages.register({ id: 'arduino' });

    monaco.languages.setMonarchTokensProvider('arduino', {
      keywords: [
        'void', 'int', 'long', 'float', 'double', 'byte', 'boolean', 'bool',
        'char', 'String', 'unsigned', 'const', 'return', 'if', 'else',
        'for', 'while', 'do', 'switch', 'case', 'break', 'continue',
        'struct', 'class', 'new', 'delete', 'true', 'false',
        'uint8_t', 'uint16_t', 'uint32_t', 'int8_t', 'int16_t', 'int32_t',
        'volatile', 'static', 'extern', 'inline',
      ],
      arduino_constants: [
        'HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP', 'LED_BUILTIN',
        'A0', 'A1', 'A2', 'A3', 'A4', 'A5',
        'D2', 'D4', 'D12', 'D13', 'D14', 'D15', 'D18', 'D19', 'D21', 'D22', 'D23', 'D25', 'D26', 'D27', 'D32', 'D33',
        'PI', 'TWO_PI', 'HALF_PI', 'DEG_TO_RAD', 'RAD_TO_DEG',
        'RISING', 'FALLING', 'CHANGE',
        'HEX', 'DEC', 'OCT', 'BIN',
      ],
      arduino_functions: [
        'setup', 'loop',
        'pinMode', 'digitalWrite', 'digitalRead', 'analogWrite', 'analogRead',
        'delay', 'delayMicroseconds', 'millis', 'micros',
        'tone', 'noTone', 'pulseIn',
        'attachInterrupt', 'detachInterrupt',
        'map', 'constrain', 'random', 'randomSeed',
        'abs', 'min', 'max', 'sqrt', 'pow', 'sin', 'cos', 'tan',
        'ledcSetup', 'ledcAttachPin', 'ledcAttach', 'ledcDetach', 'ledcWrite', 'ledcWriteTone', 'ledcWriteNote', 'ledcFade', 'hallRead', 'touchRead', 'temperatureRead', 'analogReadMilliVolts', 'analogSetAttenuation', 'analogReadResolution', 'timerBegin', 'timerAttachInterrupt', 'timerAlarm', 'esp_timer_get_time', 'RTC_DATA_ATTR',
        'Serial', 'Servo', 'LiquidCrystal', 'Wire',
      ],
      arduino_library_classes: (() => {
        const cls = ['DHT', 'SimpleBME280', 'Adafruit_VL53L0X', 'Adafruit_SSD1306', 'Adafruit_ILI9341', 'Adafruit_GFX'];
        if (window.ArduinoLibs) {
          for (const lib of Object.values(window.ArduinoLibs)) {
            if (lib.classes) cls.push(...lib.classes);
          }
        }
        return cls;
      })(),
      tokenizer: {
        root: [
          [/\/\/.*$/, 'comment'],
          [/\/\*/, 'comment', '@block_comment'],
          [/#[^\n]*/, 'preprocessor'],
          [/"([^"\\]|\\.)*"/, 'string'],
          [/'([^'\\]|\\.)*'/, 'string'],
          [/\b\d+\.?\d*[fF]?\b/, 'number'],
          [/\b0x[0-9a-fA-F]+\b/, 'number.hex'],
          [/\b0b[01]+\b/, 'number.binary'],
          [/\b(HIGH|LOW|INPUT|OUTPUT|INPUT_PULLUP|LED_BUILTIN|A[0-5]|D\d+|HEX|DEC|OCT|BIN|RISING|FALLING|CHANGE|PI|TWO_PI|HALF_PI)\b/, 'constant'],
          [/\b(void|int|long|float|double|byte|boolean|bool|char|String|unsigned|const|return|if|else|for|while|do|switch|case|break|continue|true|false|static|volatile|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t)\b/, 'keyword'],
          [/\b(setup|loop|pinMode|digitalWrite|digitalRead|analogWrite|analogRead|delay|delayMicroseconds|millis|micros|tone|noTone|pulseIn|map|constrain|random|randomSeed|ledcSetup|ledcAttachPin|ledcAttach|ledcDetach|ledcWrite|ledcWriteTone|ledcWriteNote|ledcFade|hallRead|touchRead|temperatureRead|analogReadMilliVolts|analogSetAttenuation|analogReadResolution|timerBegin|timerAttachInterrupt|timerAlarm|esp_timer_get_time|Serial|Servo|LiquidCrystal|Wire|LittleFS|SPIFFS|MDNS)\b/, 'arduino-api'],
          [/\b(DHT|SimpleBME280|Adafruit_VL53L0X|Adafruit_SSD1306|Adafruit_ILI9341|Adafruit_GFX|NeoPixel|FastLED|MFRC522|NewPing|Stepper|TinyGPS|ArduinoJson|WiFiClient|PubSubClient|WebServer|SoftwareSerial)\b/, 'arduino-api'],
          [/[a-zA-Z_]\w*/, 'identifier'],
        ],
        block_comment: [
          [/[^/*]+/, 'comment'],
          [/\*\//, 'comment', '@pop'],
          [/[/*]/, 'comment'],
        ],
      }
    });

    monaco.languages.setLanguageConfiguration('arduino', {
      comments: { lineComment: '//', blockComment: ['/*', '*/'] },
      brackets: [['(', ')'], ['{', '}'], ['[', ']']],
      autoClosingPairs: [
        { open: '(', close: ')' }, { open: '{', close: '}' },
        { open: '[', close: ']' }, { open: '"', close: '"' },
        { open: "'", close: "'" },
      ],
      indentationRules: {
        increaseIndentPattern: /.*\{[^}"']*$/,
        decreaseIndentPattern: /^\s*\}/,
      },
    });

    // Register completions for Arduino & C/C++ (dynamic — context, board, circuit, symbols & library aware)
    const arduinoCompletionProvider = {
      triggerCharacters: ['.', '#', '>', ':', '<', '"', '('],
      provideCompletionItems(model, position) {
        return EditorManager._provideArduinoCompletions(model, position);
      }
    };
    monaco.languages.registerCompletionItemProvider('arduino', arduinoCompletionProvider);
    monaco.languages.registerCompletionItemProvider('cpp', arduinoCompletionProvider);

    if (typeof monaco.languages.registerSignatureHelpProvider === 'function') {
      const signatureHelpProvider = {
        signatureHelpTriggerCharacters: ['(', ','],
        signatureHelpRetriggerCharacters: [','],
        provideSignatureHelp(model, position) {
          return EditorManager._provideArduinoSignatureHelp(model, position);
        }
      };
      monaco.languages.registerSignatureHelpProvider('arduino', signatureHelpProvider);
      monaco.languages.registerSignatureHelpProvider('cpp', signatureHelpProvider);
    }

    // Register hover documentation for Arduino APIs and libraries
    monaco.languages.registerHoverProvider('arduino', {
      provideHover(model, position) {
        const word = model.getWordAtPosition(position);
        if (!word) return null;

        const w = word.word;
        const lineContent = (typeof model.getLineContent === 'function') ? (model.getLineContent(position.lineNumber) || '') : '';

        // Code-to-Canvas Pin Cross-Probing (Phase 2)
        const isPinToken = /^(A\d+|D\d+|GPIO\d+|\d+|LED_BUILTIN|SDA|SCL)$/i.test(w);
        const isPinFunc = /^(pinMode|digitalWrite|digitalRead|analogRead|analogWrite)$/.test(w);

        let probeToken = null;
        if (isPinToken) {
          probeToken = w;
        } else if (isPinFunc) {
          const match = lineContent.match(new RegExp(w + '\\s*\\(\\s*([^,\\)\\s]+)'));
          if (match && match[1]) {
            probeToken = match[1].replace(/['"]/g, '');
          }
        }

        const canvas = window.CircuitCanvas || (window.App && window.App.canvas);
        let pinTooltip = null;
        if (probeToken && canvas && typeof canvas.getPinConnections === 'function') {
          const pinInfo = canvas.getPinConnections(probeToken);
          if (pinInfo) {
            let md = `### 🔌 ${pinInfo.pinLabel} (${pinInfo.boardName})\n\n`;
            md += `- **Type:** \`${pinInfo.pinType}\`\n`;
            md += `- **Configured Mode:** \`${pinInfo.pinMode}\`\n`;
            if (pinInfo.connectedComponents && pinInfo.connectedComponents.length > 0) {
              md += `- **Connected Hardware:**\n`;
              for (const c of pinInfo.connectedComponents) {
                md += `  - **${c.name}** (pin \`${c.pinLabel}\`) via *${c.wireColor}* wire\n`;
              }
            } else {
              md += `- **Connected Hardware:** *No wires connected*\n`;
            }
            pinTooltip = md;
          }
        }

        const docs = {
          pinMode: '**pinMode(pin, mode)**\n\nConfigures the specified pin to behave either as an input or an output.',
          digitalWrite: '**digitalWrite(pin, value)**\n\nWrites a `HIGH` or a `LOW` value to a digital pin.',
          digitalRead: '**digitalRead(pin)**\n\nReads the value from a specified digital pin (`HIGH` or `LOW`).',
          analogRead: '**analogRead(pin)**\n\nReads the value from the specified analog pin.',
          analogWrite: '**analogWrite(pin, value)**\n\nWrites an analog value (PWM wave) to a pin.',
          delay: '**delay(ms)**\n\nPauses the program for the amount of time (in milliseconds) specified.',
          millis: '**millis()**\n\nReturns the number of milliseconds since the Arduino board began running.',
          micros: '**micros()**\n\nReturns the number of microseconds since the Arduino board began running.',
          map: '**map(value, fromLow, fromHigh, toLow, toHigh)**\n\nRemaps a number from one range to another.',
          constrain: '**constrain(value, low, high)**\n\nConstrains a number to be within a range.',
          random: '**random(max)** or **random(min, max)**\n\nGenerate a random long integer.',
          tone: '**tone(pin, frequency, duration)**\n\nGenerates a square wave of the specified frequency.',
          noTone: '**noTone(pin)**\n\nStops the tone generated on a pin.',
          pulseIn: '**pulseIn(pin, value, timeout)**\n\nReads a pulse (either HIGH or LOW) on a pin.',
        };

        // Check library runtime methods
        if (window.ArduinoLibs) {
          for (const [libName, lib] of Object.entries(window.ArduinoLibs)) {
            if (lib.runtime) {
              try {
                const rt = lib.runtime({ _getPlugins: () => window.ArduinoLibs || {} });
                if (rt && typeof rt === 'object') {
                  for (const [methodName, methodFn] of Object.entries(rt)) {
                    if (typeof methodFn === 'function' && !docs[methodName]) {
                      docs[methodName] = `**${methodName}()**\n\nMethod from ${libName} library.`;
                    }
                  }
                }
              } catch (e) { /* plugin may need canvas */ }
            }
            if (lib.classes) {
              for (const cls of lib.classes) {
                if (!docs[cls]) {
                  docs[cls] = `**${cls}**\n\nClass from ${libName} library. Use \`new ${cls}()\` to create an instance.`;
                }
              }
            }
          }
        }

        if (pinTooltip) {
          if (docs[w]) {
            pinTooltip += `\n\n---\n\n${docs[w]}`;
          }
          return { contents: [{ value: pinTooltip }] };
        }

        if (docs[w]) {
          return { contents: [{ value: docs[w] }] };
        }
        return null;
      }
    });

    // Custom formatter for Arduino language
    this._registerArduinoFormatter();

    // Dark Theme
    monaco.editor.defineTheme('arduino-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '5a6676', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'cc99cd' },
        { token: 'constant', foreground: 'f7c948' },
        { token: 'string', foreground: '7ec699' },
        { token: 'number', foreground: 'f08d49' },
        { token: 'preprocessor', foreground: 'cc9966' },
        { token: 'arduino-api', foreground: '6fb3d2', fontStyle: 'bold' },
        { token: 'variable', foreground: '79c0ff' },
        { token: 'identifier', foreground: 'e6edf3' },
      ],
      colors: {
        'editor.background': '#0d1117',
        'editor.foreground': '#e6edf3',
        'editor.lineHighlightBackground': '#161b22',
        'editorCursor.foreground': '#00979c',
        'editor.selectionBackground': '#264f78',
        'editorLineNumber.foreground': '#484f58',
      }
    });

    // Light Theme
    monaco.editor.defineTheme('arduino-light', {
      base: 'vs',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '6a7b8c', fontStyle: 'italic' },
        { token: 'keyword', foreground: '9b59b6' },
        { token: 'constant', foreground: 'e67e22' },
        { token: 'string', foreground: '27ae60' },
        { token: 'number', foreground: 'd35400' },
        { token: 'preprocessor', foreground: '8e44ad' },
        { token: 'arduino-api', foreground: '2980b9', fontStyle: 'bold' },
        { token: 'variable', foreground: '1a6091' },
        { token: 'identifier', foreground: '2c3e50' },
      ],
      colors: {
        'editor.background': '#fafbfc',
        'editor.foreground': '#2c3e50',
        'editor.lineHighlightBackground': '#f0f2f5',
        'editorCursor.foreground': '#00979c',
        'editor.selectionBackground': '#c8d6e5',
        'editorLineNumber.foreground': '#8395a7',
        'editor.overviewRulerBorder': '#e1e4e8',
        'editorGutter.background': '#fafbfc',
      }
    });
  },

  /**
   * Register custom formatter for Arduino language
   * This provides Format Document and Format Selection functionality
   */
  _registerArduinoFormatter() {
    const formatArduinoCode = (code, options = {}) => {
      const tabSize = options.tabSize || 2;
      const insertSpaces = options.insertSpaces !== false;
      const indent = insertSpaces ? ' '.repeat(tabSize) : '\t';

      let lines = code.split('\n');
      let formattedLines = [];
      let indentLevel = 0;
      let inBlockComment = false;

      for (let i = 0; i < lines.length; i++) {
        let line = lines[i];
        let trimmed = line.trim();

        if (trimmed === '') {
          formattedLines.push('');
          continue;
        }

        if (trimmed.startsWith('#') || trimmed.startsWith('//')) {
          formattedLines.push(trimmed);
          continue;
        }

        if (trimmed.startsWith('/*')) {
          inBlockComment = true;
          formattedLines.push(trimmed);
          continue;
        }
        if (trimmed.endsWith('*/')) {
          inBlockComment = false;
          formattedLines.push(trimmed);
          continue;
        }
        if (inBlockComment) {
          formattedLines.push(trimmed);
          continue;
        }

        let currentIndent = indentLevel;

        if (trimmed.startsWith('}')) {
          currentIndent = Math.max(0, indentLevel - 1);
        }

        let formattedLine = indent.repeat(currentIndent) + trimmed;

        if (trimmed.includes('{') && !trimmed.includes('}')) {
          indentLevel++;
        }
        if (trimmed.includes('}') && !trimmed.includes('{')) {
          indentLevel = Math.max(0, indentLevel - 1);
        }

        formattedLines.push(formattedLine);
      }

      return formattedLines.join('\n');
    };

    monaco.languages.registerDocumentFormattingEditProvider('arduino', {
      provideDocumentFormattingEdits(model, options) {
        const code = model.getValue();
        const formattedCode = formatArduinoCode(code, options);

        return [{
          range: model.getFullModelRange(),
          text: formattedCode
        }];
      }
    });

    monaco.languages.registerDocumentRangeFormattingEditProvider('arduino', {
      provideDocumentRangeFormattingEdits(model, range, options) {
        const selectedCode = model.getValueInRange(range);
        const formattedCode = formatArduinoCode(selectedCode, options);

        return [{
          range: range,
          text: formattedCode
        }];
      }
    });
  },

  _registerAsmLanguage() {
    monaco.languages.register({ id: 'asm' });

    monaco.languages.setMonarchTokensProvider('asm', {
      tokenizer: {
        root: [
          [/;.*$/, 'comment'],
          [/\/\*/, 'comment', '@block_comment'],
          [/\b(ORG|EQU|DB|DW|DD|DS|END|INCLUDE|PROC|ENDP|SEGMENT|ENDS|ASSUME|PUBLIC|EXTERN|TITLE|MACRO|ENDM|LOCAL|IF|ELSE|ENDIF|IFDEF|IFNDEF)\b/, 'preprocessor'],
          [/\b(MOV|MOVC|MOVX|MOVB|MOVW|MVI|LDA|STA|LHLD|SHLD|LXI|LDAX|STAX|LD|LDI|LDIR|LDD|LDDR|XCHG|XCHD|EX|EXX|PUSH|POP|PUSHA|POPA|PUSHF|POPF)\b/, 'keyword'],
          [/\b(ADD|ADDL|ADDW|ADI|ADC|ACI|SUB|SUBL|SUBB|SUI|SBB|SBI|MUL|MULB|IMUL|DIV|DIVB|IDIV|INC|INCW|INR|DEC|DECW|DCR|INX|DCX|DAD|NEG|DA)\b/, 'keyword'],
          [/\b(AND|ANA|ANI|ANL|OR|ORA|ORI|ORL|XOR|XRA|XRI|XRL|NOT|CPL|CMP|CPI|CMPB|CMPS|CP|CPIR|CPD|CPDR|TEST|BTST|BIT|SET|RES)\b/, 'keyword'],
          [/\b(SHL|SHR|SAL|SAR|ROL|ROR|RCL|RCR|RLC|RRC|RAL|RAR|RL|RR|SLA|SRL|SWAP|SHLD|SHRD)\b/, 'keyword'],
          [/\b(JMP|JE|JNE|JZ|JNZ|JC|JNC|JO|JNO|JS|JNS|JP|JM|JB|JBE|JA|JAE|JG|JGE|JL|JLE|JPE|JPO|JCXZ|JECXZ|JR|LOOP|LOOPE|LOOPNE|LOOPZ|LOOPNZ|SJMP|LJMP|AJMP|CJNE|DJNZ)\b/, 'keyword'],
          [/\b(CALL|RET|RETF|RETI|RETN|LCALL|ACALL|SCALL|CZ|CNZ|CC|CNC|CPE|CPO|RNZ|RZ|RC|RNC|RP|RM|RPE|RPO)\b/, 'keyword'],
          [/\b(CLD|STD|CLC|STC|CMC|CLI|STI|CLTS|CLD|STD|REP|REPE|REPNE|REPNZ|REPZ|SCAS|SCASB|SCASW|STOS|STOSB|STOSW|LODS|LODSB|LODSW|MOVS|MOVSB|MOVSW|NOP|HLT|HALT|WAIT|ESC|LOCK|PAUSE|WFI|SEI|DI|EI)\b/, 'keyword'],
          [/\b(OUT|IN|OUTB|INB|INT|INT3|INTO|IRET|IRETI|TRAP|SWI|SVC|SYSCALL|SYSENTER|IM)\b/, 'keyword'],
          [/\b(XLAT|XLATB|LEA|LES|LDS|LEAW|BOUND|ENTER|LEAVE|SETB|CLR|JB|JBC|CHS)\b/, 'keyword'],
          [/\b(HIGH|LOW|INPUT|OUTPUT|P1|P2|P3)\b/, 'constant'],
          [/\b(PSW|ACC|DPTR|PC)\b/, 'variable'],
          [/\b([ABC]CC?|[ABCDE]X|[ABCD]L?|[ABCD]H|[AB]H|[AB]L|AL|AH|BL|BH|CL|CH|DL|DH|SI|DI|BP|SP|IP|CS|DS|ES|SS|FS|GS|R[0-7]|XMM[0-9]+|YMM[0-9]+|ZMM[0-9]+|ST[0-7]|MM[0-7])\b/, 'variable'],
          [/\b(P[0-3]|P[0-7])\b/, 'variable'],
          [/\b(AX|BX|CX|DX|EAX|EBX|ECX|EDX|ESI|EDI|EBP|ESP|EIP|RAX|RBX|RCX|RDX|RSI|RDI|RBP|RSP|RIP|EFLAGS|RFLAGS)\b/, 'variable'],
          [/\b0[xX][0-9a-fA-F]+\b/, 'number'],
          [/\b0[0-7]+[qQoO]\b/, 'number'],
          [/\b[0-9a-fA-F]+[hH]\b/, 'number'],
          [/\b[0-9]+[bB]\b/, 'number'],
          [/\b\d+\b/, 'number'],
          [/"([^"\\]|\\.)*"/, 'string'],
          [/'([^'\\]|\\.)*'/, 'string'],
          [/^\s*[A-Za-z_]\w*\s*:/, 'identifier'],
          [/[A-Za-z_]\w*/, 'identifier'],
        ],
        block_comment: [
          [/[^/*]+/, 'comment'],
          [/\*\//, 'comment', '@pop'],
          [/[/*]/, 'comment'],
        ],
      }
    });

    monaco.languages.registerCompletionItemProvider('python', {
      triggerCharacters: ['.'],
      provideCompletionItems: (model, position) => EditorManager._providePythonCompletions(model, position)
    });

    monaco.languages.registerCompletionItemProvider('asm', {
      triggerCharacters: [',', ' '],
      provideCompletionItems: (model, position) => EditorManager._provideAsmCompletions(model, position)
    });

    monaco.languages.setLanguageConfiguration('asm', {
      comments: { lineComment: ';' },
      brackets: [['(', ')']],
      autoClosingPairs: [
        { open: '(', close: ')' },
        { open: '[', close: ']' },
        { open: '"', close: '"' },
      ],
    });
  },

  _createEditor() {
    const container = document.getElementById('editor-container');
    if (!container) return;

    this.editor = monaco.editor.create(container, {
      value: '',
      language: 'arduino',
      theme: 'arduino-dark',
      fontSize: 15,
      fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace",
      fontLigatures: true,
      lineNumbers: 'on',
      glyphMargin: true,
      minimap: { enabled: true, scale: 0.8 },
      scrollBeyondLastLine: false,
      automaticLayout: true,
      folding: true,
      tabSize: 2,
      insertSpaces: true,
      mouseWheelZoom: true,
      cursorBlinking: 'smooth',
      cursorSmoothCaretAnimation: 'on',
      smoothScrolling: true,
      quickSuggestions: { other: true, comments: false, strings: true },
      suggestOnTriggerCharacters: true,
      snippetSuggestions: 'inline',
      tabCompletion: 'on',
      parameterHints: { enabled: true },
      suggest: {
        filterGraceful: true,
        snippetsPreventQuickSuggestions: false,
        showMethods: true,
        showFunctions: true,
        showConstructors: true,
        showFields: true,
        showVariables: true,
        showClasses: true,
        showStructs: true,
        showSnippets: true,
        showConstants: true,
        showKeywords: true,
      },
    });

    container.addEventListener('wheel', (e) => {
      if (e.ctrlKey) {
        e.preventDefault();
        const currentSize = this.editor.getOption(monaco.editor.EditorOption.fontSize);
        const newSize = e.deltaY < 0 ? currentSize + 1 : currentSize - 1;
        const clampedSize = Math.max(8, Math.min(32, newSize));
        this.editor.updateOptions({ fontSize: clampedSize });
      }
    }, { passive: false });

    // Cursor position display and clear pin cross-probing highlight
    this.editor.onDidChangeCursorPosition(e => {
      const pos = document.getElementById('editor-cursor');
      if (pos) pos.textContent = `Ln ${e.position.lineNumber}, Col ${e.position.column}`;
      const cv = window.CircuitCanvas || (window.App && window.App.canvas);
      if (cv && typeof cv.clearPinHighlight === 'function') {
        cv.clearPinHighlight();
      }
    });

    if (typeof this.editor.onMouseLeave === 'function') {
      this.editor.onMouseLeave(() => {
        const cv = window.CircuitCanvas || (window.App && window.App.canvas);
        if (cv && typeof cv.clearPinHighlight === 'function') {
          cv.clearPinHighlight();
        }
      });
    }

    // Auto-save on change & auto-clear compilation error markers
    this.editor.onDidChangeModelContent(() => {
      this.clearErrors();

      if (window.StorageManager) window.StorageManager.markDirty();
      clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(() => {
        if (window.CircuitCanvas && window.StorageManager && window.App) {
          const projectName = window.App.getProjectName ? window.App.getProjectName() : 'Untitled Project';
          window.StorageManager.autoSave(this.getAllFiles(), window.CircuitCanvas.serialize(), projectName);
        }
      }, 2000);

      this._autoCompile();
    });

    // Click Monaco gutter (glyphMargin or line number) to toggle a debugger breakpoint
    if (typeof this.editor.onMouseDown === 'function') {
      this.editor.onMouseDown((e) => {
        const targetType = e?.target?.type;
        const gutterGlyph = monaco?.editor?.MouseTargetType?.GUTTER_GLYPH_MARGIN ?? 2;
        const gutterLine = monaco?.editor?.MouseTargetType?.GUTTER_LINE_NUMBERS ?? 3;
        if (targetType === gutterGlyph || targetType === gutterLine) {
          const ln = e?.target?.position?.lineNumber;
          if (ln) this.toggleBreakpoint(ln);
        }
      });
    }

    // Keyboard Shortcuts
    this.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyR, () => {
      if (window.App) window.App.run();
    });
    this.editor.addCommand(monaco.KeyCode.F5, () => {
      if (window.App) window.App.run();
    });
    this.editor.addCommand(monaco.KeyCode.F6, () => {
      if (window.App) window.App.stop();
    });
    if (monaco.KeyCode?.F8 !== undefined) {
      this.editor.addCommand(monaco.KeyCode.F8, () => {
        window.App?.debugContinue?.();
      });
    }
    if (monaco.KeyCode?.F9 !== undefined) {
      this.editor.addCommand(monaco.KeyCode.F9, () => {
        const ln = this.editor?.getPosition?.()?.lineNumber;
        if (ln) this.toggleBreakpoint(ln);
      });
    }
    if (monaco.KeyCode?.F10 !== undefined) {
      this.editor.addCommand(monaco.KeyCode.F10, () => {
        window.App?.debugStepOver?.();
      });
    }

    // Format Document Shortcut (Shift+Alt+F)
    this.editor.addCommand(monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF, () => {
      this.formatCode(false);
    });

    // Command Palette Shortcut (Ctrl+K / Cmd+K)
    this.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyK, () => {
      window.App?._openCommandPalette?.();
    });

    // Copy Shareable URL Shortcut (Ctrl+Shift+S)
    this.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyS, async () => {
      const shareUrl = this.getShareableUrl();
      if (shareUrl) {
        await navigator.clipboard.writeText(shareUrl);
        if (window.App && window.App.showToast) {
          window.App.showToast("Shareable project URL copied to clipboard!");
        } else {
          alert("Shareable project URL copied to clipboard!");
        }
      }
    });

    // Theme Toggle Shortcut (Ctrl+Shift+T)
    this.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyT, () => {
      this.toggleTheme();
      const theme = this.editor._themeService?._theme?.themeName || 'arduino-dark';
      if (window.App && window.App.showToast) {
        window.App.showToast(`Theme switched to ${theme.replace('arduino-', '')} mode`);
      }
    });

    // Initialize the file system
    this._initFileSystem();
  },

  _initFallback() {
    const container = document.getElementById('editor-container');
    if (!container) return;
    const ta = document.createElement('textarea');
    ta.value = this._getDefaultCode();
    ta.style.cssText = `width:100%;height:100%;background:#0d1117;color:#e6edf3;font-family:'JetBrains Mono',monospace;font-size:13px;padding:12px;border:none;outline:none;resize:none;`;
    container.appendChild(ta);
    this._fallbackTA = ta;
    const sketchName = this._getDefaultSketchName();
    this.files = {};
    this._fileStates = {};
    this._openTabs = new Set();
    this.activeFile = sketchName;
    this.files[sketchName] = { content: ta.value, model: null };
    this._fileStates[sketchName] = { cursor: { lineNumber: 1, column: 1 }, scrollTop: 0 };
    this._bindHexViewerEvents();
    if (window.App) window.App.onEditorReady(this.loadFromUrlHash());
    this.syncHexModeTab();
  },

  /* Mobile-optimized code editor with quick character toolbar */
  _initMobileEditor() {
    const container = document.getElementById('editor-container');
    if (!container) return;

    // Quick insertion toolbar for special characters
    const helperBar = document.createElement('div');
    helperBar.setAttribute('aria-label', 'Code insertion shortcuts');
    helperBar.style.cssText = 'display:flex;gap:6px;padding:6px;background:var(--bg-panel,#161b22);border-bottom:1px solid var(--border-subtle,#21262d);overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;flex-shrink:0;min-height:52px;align-items:center;order:0;';

    const symbols = ['{', '}', '(', ')', ';', '=', 'HIGH', 'LOW', 'INPUT', 'OUTPUT'];
    symbols.forEach(symbol => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = symbol;
      btn.title = `Insert ${symbol}`;
      btn.setAttribute('aria-label', `Insert ${symbol}`);
      btn.style.cssText = 'background:var(--bg-hover,#21262d);color:var(--text-primary,#e6edf3);border:1px solid var(--border,#30363d);min-height:40px;min-width:40px;padding:6px 10px;border-radius:6px;font-family:"JetBrains Mono",monospace;font-size:13px;cursor:pointer;flex-shrink:0;touch-action:manipulation;';
      btn.onclick = (e) => {
        e.preventDefault();
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        ta.value = ta.value.substring(0, start) + symbol + ta.value.substring(end);
        ta.selectionStart = ta.selectionEnd = start + symbol.length;
        ta.focus();
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      };
      helperBar.appendChild(btn);
    });

    const suggestBar = document.createElement('div');
    suggestBar.className = 'mobile-suggest-bar';
    suggestBar.setAttribute('aria-label', 'Code auto-suggestions');
    suggestBar.style.cssText = 'display:none;gap:6px;padding:5px 8px;background:var(--bg-root,#0d1117);border-bottom:1px solid var(--border-subtle,#21262d);overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;flex-shrink:0;align-items:center;order:1;';
    this._mobileSuggestBar = suggestBar;

    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'display:flex;flex:1;min-height:0;width:100%;overflow:hidden;background:var(--bg-input,#0d1117);order:2;';

    const gutter = document.createElement('div');
    gutter.style.cssText = 'width:40px;padding:12px 4px 12px 8px;text-align:right;color:var(--text-secondary,#7d8590);font-family:"JetBrains Mono",monospace;font-size:16px;line-height:1.5;overflow:hidden;user-select:none;flex-shrink:0;background:var(--bg-input,#0d1117);border-right:1px solid var(--border-subtle,#21262d);';
    gutter.id = 'mobile-line-numbers';

    const codePane = document.createElement('div');
    codePane.style.cssText = 'position:relative;flex:1;min-width:0;min-height:0;overflow:hidden;background:var(--bg-input,#0d1117);';

    const highlight = document.createElement('pre');
    highlight.className = 'mobile-code-highlight';
    highlight.setAttribute('aria-hidden', 'true');
    highlight.style.cssText = 'position:absolute;top:0;left:0;margin:0;padding:12px;font-family:"JetBrains Mono",monospace;font-size:16px;line-height:1.5;white-space:pre;tab-size:2;pointer-events:none;transform-origin:top left;min-height:100%;';
    const highlightCode = document.createElement('code');
    highlight.appendChild(highlightCode);

    const ta = document.createElement('textarea');
    ta.value = this._getDefaultCode();
    ta.spellcheck = false;
    ta.autocomplete = 'off';
    ta.autocorrect = 'off';
    ta.autocapitalize = 'off';
    ta.setAttribute('aria-label', 'Arduino code editor');
    ta.style.cssText = `position:absolute;inset:0;width:100%;height:100%;background:transparent;color:transparent;-webkit-text-fill-color:transparent;caret-color:var(--text-primary,#e6edf3);font-family:'JetBrains Mono',monospace;font-size:16px;padding:12px;border:none;outline:none;resize:none;tab-size:2;white-space:pre;line-height:1.5;overflow:auto;-webkit-overflow-scrolling:touch;`;

    wrapper.appendChild(gutter);
    codePane.appendChild(highlight);
    codePane.appendChild(ta);
    wrapper.appendChild(codePane);
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    container.style.minHeight = '0';
    container.appendChild(helperBar);
    container.appendChild(wrapper);
    container.appendChild(suggestBar);

    this._fallbackTA = ta;

    const updateLineNumbers = () => {
      const lines = ta.value.split('\n').length;
      gutter.innerHTML = Array.from({ length: lines }, (_, i) => `<div style="height:1.6em">${i + 1}</div>`).join('');
    };
    const updateHighlight = () => {
      highlightCode.innerHTML = this._highlightMobileCode(ta.value);
      highlight.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`;
    };
    const updateMobileSuggestions = () => {
      const items = this._getMobileSuggestions(ta.value, ta.selectionStart ?? ta.value.length, this.activeFile);
      suggestBar.innerHTML = '';
      if (Array.isArray(suggestBar.children) && (typeof Node === 'undefined' || !(suggestBar instanceof Node))) {
        suggestBar.children.length = 0;
      }
      if (!items.length) {
        suggestBar.style.display = 'none';
        return;
      }
      suggestBar.style.display = 'flex';
      for (const item of items) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'mobile-suggest-chip';
        chip.textContent = item.label;
        chip.title = item.detail || item.doc || item.label;
        chip.setAttribute('aria-label', `Insert suggestion ${item.label}`);
        chip.style.cssText = 'background:rgba(0,151,156,0.14);color:var(--accent-bright,#4dd0e1);border:1px solid rgba(0,151,156,0.38);min-height:36px;padding:4px 10px;border-radius:16px;font-family:"JetBrains Mono",monospace;font-size:12px;cursor:pointer;flex-shrink:0;touch-action:manipulation;white-space:nowrap;';
        chip.onclick = (e) => {
          e.preventDefault();
          this._applyMobileSuggestion(ta, item);
          updateMobileSuggestions();
        };
        suggestBar.appendChild(chip);
      }
    };
    updateLineNumbers();
    updateHighlight();

    ta.addEventListener('input', () => {
      updateLineNumbers();
      updateHighlight();
      updateMobileSuggestions();
    });
    ta.addEventListener('keyup', () => updateMobileSuggestions());
    ta.addEventListener('click', () => updateMobileSuggestions());
    ta.addEventListener('scroll', () => {
      gutter.scrollTop = ta.scrollTop;
      updateHighlight();
    });

    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        ta.value = ta.value.substring(0, start) + '  ' + ta.value.substring(end);
        ta.selectionStart = ta.selectionEnd = start + 2;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const lineStart = ta.value.lastIndexOf('\n', start - 1) + 1;
        const currentLine = ta.value.slice(lineStart, start);
        const indent = currentLine.match(/^\s*/)[0];
        const extraIndent = currentLine.trimEnd().endsWith('{') ? '  ' : '';
        const insertion = `\n${indent}${extraIndent}`;
        ta.value = ta.value.slice(0, start) + insertion + ta.value.slice(end);
        ta.selectionStart = ta.selectionEnd = start + insertion.length;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });

    ta.addEventListener('input', () => {
      if (this.activeFile && this.files[this.activeFile]) {
        this.files[this.activeFile].content = ta.value;
      }
      if (window.StorageManager) window.StorageManager.markDirty();
      clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(() => {
        if (window.CircuitCanvas && window.StorageManager && window.App) {
          const projectName = window.App.getProjectName ? window.App.getProjectName() : 'Untitled Project';
          const files = this.activeFile ? { [this.activeFile]: ta.value } : { [this._getDefaultSketchName()]: ta.value };
          window.StorageManager.autoSave(files, window.CircuitCanvas.serialize(), projectName);
        }
      }, 2000);
    });

    this.monacoReady = false;
    const sketchName2 = this._getDefaultSketchName();
    this.files = {};
    this._fileStates = {};
    this._openTabs = new Set();
    this.activeFile = sketchName2;
    this.files[sketchName2] = { content: ta.value, model: null };
    this._fileStates[sketchName2] = { cursor: { lineNumber: 1, column: 1 }, scrollTop: 0 };
    this._bindHexViewerEvents();
    if (window.App) window.App.onEditorReady(this.loadFromUrlHash());
    this.syncHexModeTab();
  },

  _highlightMobileCode(source) {
    const keywords = new Set([
      'void', 'int', 'long', 'float', 'double', 'byte', 'boolean', 'bool',
      'char', 'String', 'unsigned', 'const', 'return', 'if', 'else', 'for',
      'while', 'do', 'switch', 'case', 'break', 'continue', 'struct', 'class',
      'true', 'false', 'static', 'volatile',
    ]);
    const constants = new Set([
      'HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP', 'LED_BUILTIN',
      'RISING', 'FALLING', 'CHANGE', 'HEX', 'DEC', 'OCT', 'BIN',
    ]);
    const functions = new Set([
      'setup', 'loop', 'pinMode', 'digitalWrite', 'digitalRead', 'analogWrite',
      'analogRead', 'delay', 'delayMicroseconds', 'millis', 'micros', 'tone',
      'noTone', 'pulseIn', 'attachInterrupt', 'detachInterrupt', 'map',
      'constrain', 'random', 'randomSeed', 'Serial', 'Serial1', 'Serial2',
    ]);
    const tokenPattern = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|0[xX][\da-fA-F]+|\b\d+(?:\.\d+)?[fF]?\b|\b[A-Za-z_]\w*\b)/g;
    const escapeHtml = value => value.replace(/[&<>"]/g, char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
    })[char]);

    return source.split(tokenPattern).map(token => {
      if (!token) return '';
      let type = '';
      if (token.startsWith('//') || token.startsWith('/*')) type = 'comment';
      else if (token.startsWith('#')) type = 'preprocessor';
      else if (token.startsWith('"') || token.startsWith("'")) type = 'string';
      else if (/^(?:0[xX][\da-fA-F]+|\d)/.test(token)) type = 'number';
      else if (constants.has(token)) type = 'constant';
      else if (keywords.has(token)) type = 'keyword';
      else if (functions.has(token)) type = 'function';
      const escaped = escapeHtml(token);
      return type ? `<span class="mobile-token-${type}">${escaped}</span>` : escaped;
    }).join('');
  },

  /* ---------------------------------------------------------
                          Multi-file System
    --------------------------------------------------------- */

  _getLanguageForFile(name) {
    if (name.endsWith('.py')) return 'python';
    if (name.endsWith('.asm') || name.endsWith('.s')) return 'asm';
    if (name.endsWith('.c') || name.endsWith('.cpp') || name.endsWith('.h')) {
      if (window.Intel8051C && name === 'sketch.c') {
        const active = window.App?.canvas?.getBoardInst?.()?.type || window.App?.sim?.board;
        if (active === 'intel_8051') {
          const content = this.files?.[name]?.content || this.getActiveContent?.() || '';
          if (window.Intel8051C.sniff(content)) return 'arduino';
        }
      }
      return 'cpp';
    }
    if (name.endsWith('.ino')) return 'arduino';
    return 'plaintext';
  },

  _getDefaultSketchName() {
    const board = window.App?.canvas?.getBoardInst?.()?.type || window.App?.sim?.board || 'arduino_uno';
    if (board === 'intel_8085') return 'sketch.asm';
    if (board === 'intel_8051') {
      const content = this.files?.['sketch.c']?.content || this.files?.['sketch.asm']?.content || '';
      if (window.Intel8051C && window.Intel8051C.sniff(content)) return 'sketch.c';
      return 'sketch.asm';
    }
    if (board === 'stm32f746_disco' || board === 'lpc2148') return 'sketch.c';
    if (this.files?.['main.py']) return 'main.py';
    return 'sketch.ino';
  },

  _getFileExt(name) {
    const dot = name.lastIndexOf('.');
    return dot >= 0 ? name.substring(dot + 1) : '';
  },

  _initFileSystem() {
    const existingFiles = this.files && Object.keys(this.files).length > 0 ? { ...this.files } : null;
    this.files = {};
    this._fileStates = {};
    this._openTabs = new Set();
    if (existingFiles) {
      for (const [name, entry] of Object.entries(existingFiles)) {
        const lang = this._getLanguageForFile(name);
        const model = monaco.editor.createModel(entry.content || '', lang);
        this.files[name] = { content: entry.content || '', model };
        this._fileStates[name] = { cursor: { lineNumber: 1, column: 1 }, scrollTop: 0 };
        this._openTabs.add(name);
      }
      const first = Object.keys(this.files)[0];
      this.activeFile = first || null;
      if (first) this.editor.setModel(this.files[first].model);
    } else {
      this.createFile(this._getDefaultSketchName(), this._getDefaultCode(), true);
    }
    this._renderFileExplorer();
    this._renderTabs();
    this._bindFileEvents();
  },

  createFile(name, content = '', activate = false) {
    if (this.files[name]) return this.files[name].model;
    const lang = this._getLanguageForFile(name);
    const model = monaco.editor.createModel(content, lang);
    this.files[name] = { content, model };
    this._fileStates[name] = { cursor: { lineNumber: 1, column: 1 }, scrollTop: 0 };
    if (!this._openTabs) this._openTabs = new Set();
    if (activate) {
      this._openTabs.add(name);
      this.openFile(name);
    }
    this._renderFileExplorer();
    this._renderTabs();
    return model;
  },

  openFile(name) {
    if (!this.files[name]) return;
    if (this.activeFile && this.files[this.activeFile]) {
      this._saveFileState(this.activeFile);
    }
    this.activeFile = name;
    if (!this._openTabs) this._openTabs = new Set();
    this._openTabs.add(name);
    if (this.editor && this.files[name].model) {
      this.editor.setModel(this.files[name].model);
      this._restoreFileState(name);
    }
    this._renderFileExplorer();
    this._renderTabs();
    this.clearErrors();
    this.syncHexModeTab();
  },

  renameFile(oldName, newName) {
    if (!this.files[oldName] || oldName === newName) return false;
    if (this.files[newName]) return false;
    if (!/\.(ino|h|cpp|c|asm|s|py)$/i.test(newName)) return false;

    const entry = this.files[oldName];
    const state = this._fileStates[oldName];
    delete this.files[oldName];
    delete this._fileStates[oldName];

    const lang = this._getLanguageForFile(newName);
    if (entry.model) monaco.editor.setModelLanguage(entry.model, lang);
    this.files[newName] = entry;
    this._fileStates[newName] = state || { cursor: { lineNumber: 1, column: 1 }, scrollTop: 0 };

    if (this.activeFile === oldName) this.activeFile = newName;

    this._renderFileExplorer();
    this._renderTabs();
    if (window.StorageManager) window.StorageManager.markDirty();
    this.syncHexModeTab();
    return true;
  },

  deleteFile(name) {
    const keys = Object.keys(this.files);
    if (keys.length <= 1) return false;
    if (!this.files[name]) return false;

    const model = this.files[name].model;
    delete this.files[name];
    delete this._fileStates[name];
    this._openTabs?.delete(name);
    if (model) model.dispose();

    if (this.activeFile === name) {
      const remaining = Object.keys(this.files);
      this.openFile(remaining[0]);
    } else {
      this._renderFileExplorer();
      this._renderTabs();
    }
    if (window.StorageManager) window.StorageManager.markDirty();
    return true;
  },

  renameSketchFile(newName) {
    const oldName = Object.keys(this.files).find(n => /^sketch\.(ino|asm|c)$/i.test(n));
    if (!oldName || oldName === newName) return false;
    return this.renameFile(oldName, newName);
  },

  getAllFiles() {
    const result = {};
    for (const [name, entry] of Object.entries(this.files)) {
      result[name] = entry.model ? entry.model.getValue() : (entry.content || '');
    }
    return result;
  },

  getActiveFileName() {
    return this.activeFile;
  },

  getCombinedCode() {
    const names = Object.keys(this.files);
    // If working in Python mode or active file is a .py file
    if (this.activeFile && this.activeFile.endsWith('.py')) {
      const e = this.files[this.activeFile];
      return e ? (e.model ? e.model.getValue() : (e.content || '')) : '';
    }
    const pyNames = names.filter(n => n.endsWith('.py')).sort();
    const hasCpp = names.some(n => n.endsWith('.ino') || n.endsWith('.cpp') || n.endsWith('.c') || n.endsWith('.asm'));
    if (pyNames.length > 0 && !hasCpp) {
      const mainName = pyNames.includes('main.py') ? 'main.py' : pyNames[0];
      const e = this.files[mainName];
      return e ? (e.model ? e.model.getValue() : (e.content || '')) : '';
    }
    const parts = [];
    const headerNames = names.filter(n => n.endsWith('.h')).sort();
    const cppNames = names.filter(n => n.endsWith('.cpp') || n.endsWith('.c')).sort();
    const asmNames = names.filter(n => n.endsWith('.asm') || n.endsWith('.s')).sort();
    const inoNames = names.filter(n => n.endsWith('.ino')).sort();

    const getContent = (n) => {
      const e = this.files[n];
      return e.model ? e.model.getValue() : (e.content || '');
    };

    for (const n of headerNames) parts.push(getContent(n));
    for (const n of cppNames) parts.push(getContent(n));
    for (const n of asmNames) parts.push(getContent(n));
    for (const n of inoNames) parts.push(getContent(n));

    return parts.join('\n\n');
  },

  getCode() {
    if (this.activeFile && this.files[this.activeFile]) {
      const entry = this.files[this.activeFile];
      if (entry.model) return entry.model.getValue();
      return entry.content || '';
    }
    if (this.editor) return this.editor.getValue();
    if (this._fallbackTA) return this._fallbackTA.value;
    return '';
  },

  setCode(code) {
    if (this.activeFile && this.files[this.activeFile]) {
      const entry = this.files[this.activeFile];
      if (entry.model) {
        entry.model.setValue(code);
        this.editor.revealLine(1);
      } else {
        entry.content = code;
      }
    } else if (this.editor) {
      this.editor.setValue(code);
      this.editor.revealLine(1);
    } else if (this._fallbackTA) {
      this._fallbackTA.value = code;
    }
    if (this._fallbackTA) {
      this._fallbackTA.value = code;
      this._fallbackTA.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (this._hexMode) this.renderHexCode();
  },

  loadFiles(filesObj, activateName) {
    // Remove files not present in the new set
    for (const name of Object.keys(this.files)) {
      if (!(name in filesObj)) {
        const model = this.files[name].model;
        delete this.files[name];
        delete this._fileStates[name];
        this._openTabs?.delete(name);
        if (model) model.dispose();
      }
    }

    for (const [name, content] of Object.entries(filesObj)) {
      if (this.files[name]) {
        if (this.files[name].model) {
          this.files[name].model.setValue(content);
        } else {
          this.files[name].content = content;
        }
      } else {
        if (this.monacoReady) {
          this.createFile(name, content, false);
        } else {
          this.files[name] = { content, model: null };
          this._fileStates[name] = { cursor: { lineNumber: 1, column: 1 }, scrollTop: 0 };
        }
      }
      this._openTabs?.add(name);
    }
    const target = activateName || Object.keys(this.files)[0];
    if (target && this.files[target]) {
      if (this.monacoReady) {
        this.openFile(target);
      } else {
        this.activeFile = target;
        if (this._fallbackTA) {
          this._fallbackTA.value = this.files[target].content || '';
          this._fallbackTA.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
    }
    this._renderFileExplorer();
    this._renderTabs();
    this.syncHexModeTab();
  },

  _saveFileState(name) {
    if (!name || !this.files[name] || !this.editor) return;
    const cursor = this.editor.getPosition();
    const scrollTop = this.editor.getScrollTop();
    this._fileStates[name] = { cursor: cursor || { lineNumber: 1, column: 1 }, scrollTop };
  },

  _restoreFileState(name) {
    if (!this.editor) return;
    const state = this._fileStates[name];
    if (state) {
      this.editor.setPosition(state.cursor);
      this.editor.setScrollTop(state.scrollTop);
    }
  },

  /* ── File Explorer UI ── */
  _renderFileExplorer() {
    const list = document.getElementById('file-explorer-list');
    if (!list) return;
    list.innerHTML = '';

    const names = Object.keys(this.files).sort((a, b) => {
      const aMain = (a.endsWith('.ino') || a.endsWith('.asm') || a.endsWith('.s') || a === 'main.py' || a.endsWith('.py')) ? 0 : 1;
      const bMain = (b.endsWith('.ino') || b.endsWith('.asm') || b.endsWith('.s') || b === 'main.py' || b.endsWith('.py')) ? 0 : 1;
      if (aMain !== bMain) return aMain - bMain;
      return a.localeCompare(b);
    });

    for (const name of names) {
      const ext = this._getFileExt(name);
      const item = document.createElement('div');
      item.className = 'file-item' + (name === this.activeFile ? ' active' : '');
      item.dataset.name = name;

      item.innerHTML = `
        <span class="file-item-icon ${ext}">${ext}</span>
        <span class="file-item-name">${this._escHtml(name)}</span>
        <input class="file-item-rename" type="text" value="${this._escHtml(name)}" spellcheck="false" />
        <span class="file-item-actions">
          <button class="file-item-action file-item-delete-btn" title="Delete">&times;</button>
        </span>
      `;

      item.addEventListener('click', (e) => {
        if (e.target.closest('.file-item-delete-btn') || e.target.closest('.file-item-rename')) return;
        this.openFile(name);
      });

      item.addEventListener('dblclick', (e) => {
        if (e.target.closest('.file-item-delete-btn')) return;
        this._startRename(name, item);
      });

      item.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this._showFileContextMenu(e, name);
      });

      const deleteBtn = item.querySelector('.file-item-delete-btn');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this._confirmDeleteFile(name);
        });
      }

      const renameInput = item.querySelector('.file-item-rename');
      if (renameInput) {
        renameInput.addEventListener('blur', () => this._finishRename(name, item, renameInput));
        renameInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') renameInput.blur();
          if (e.key === 'Escape') { renameInput.value = name; renameInput.blur(); }
        });
      }

      list.appendChild(item);
    }
  },

  _startRename(name, itemEl) {
    itemEl.classList.add('file-item-renaming');
    const input = itemEl.querySelector('.file-item-rename');
    if (input) {
      input.value = name;
      input.focus();
      const dot = name.lastIndexOf('.');
      if (dot > 0) input.setSelectionRange(0, dot);
      else input.select();
    }
  },

  _finishRename(oldName, itemEl, input) {
    itemEl.classList.remove('file-item-renaming');
    const newName = (input.value || '').trim();
    if (!newName || newName === oldName) return;
    if (!/\.(ino|h|cpp|c|asm|s|py)$/i.test(newName)) {
      if (window.App && window.App.showToast) window.App.showToast('File must end with .ino, .h, .cpp, .c, .asm, .s, or .py', 'warning');
      return;
    }
    if (this.files[newName]) {
      if (window.App && window.App.showToast) window.App.showToast('A file with that name already exists', 'warning');
      return;
    }
    this.renameFile(oldName, newName);
  },

  _confirmDeleteFile(name) {
    const keys = Object.keys(this.files);
    if (keys.length <= 1) {
      if (window.App && window.App.showToast) window.App.showToast('Cannot delete the last file', 'warning');
      return;
    }
    const doDelete = () => {
      this.deleteFile(name);
      if (window.App && window.App.showToast) window.App.showToast(`"${name}" deleted`, 'info');
    };
    if (window.App && window.App.showConfirm) {
      window.App.showConfirm(`Delete "${name}"?`, 'This cannot be undone.', doDelete);
    } else {
      if (confirm(`Delete "${name}"?`)) doDelete();
    }
  },

  /* ── Tab Bar UI ── */
  _renderTabs() {
    const tabsEl = document.getElementById('editor-tabs');
    if (!tabsEl) return;
    tabsEl.innerHTML = '';
    if (!this._openTabs) this._openTabs = new Set();

    const names = Object.keys(this.files).filter(n => this._openTabs.has(n)).sort((a, b) => {
      const aMain = (a.endsWith('.ino') || a.endsWith('.asm') || a.endsWith('.s') || a === 'main.py' || a.endsWith('.py')) ? 0 : 1;
      const bMain = (b.endsWith('.ino') || b.endsWith('.asm') || b.endsWith('.s') || b === 'main.py' || b.endsWith('.py')) ? 0 : 1;
      if (aMain !== bMain) return aMain - bMain;
      return a.localeCompare(b);
    });

    for (const name of names) {
      const ext = this._getFileExt(name);
      const tab = document.createElement('div');
      tab.className = 'editor-tab' + (name === this.activeFile ? ' active' : '');
      tab.dataset.name = name;
      tab.innerHTML = `
        <span class="editor-tab-icon ${ext}">${ext}</span>
        <span class="editor-tab-name">${this._escHtml(name)}</span>
        <button class="editor-tab-close" title="Close">&times;</button>
      `;

      tab.addEventListener('click', (e) => {
        if (e.target.closest('.editor-tab-close')) return;
        this.openFile(name);
      });

      const closeBtn = tab.querySelector('.editor-tab-close');
      if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this._openTabs.delete(name);
          if (name === this.activeFile) {
            const remaining = names.filter(n => n !== name);
            if (remaining.length > 0) this.openFile(remaining[0]);
          }
          this._renderTabs();
        });
      }

      tabsEl.appendChild(tab);
    }
  },

  /* ── File Context Menu ── */
  _showFileContextMenu(e, name) {
    this._contextTarget = name;
    const menu = document.getElementById('file-context-menu');
    if (!menu) return;
    menu.classList.remove('hidden');
    menu.style.left = `${e.clientX}px`;
    menu.style.top = `${e.clientY}px`;

    const rect = menu.getBoundingClientRect();
    if (rect.right > window.innerWidth) menu.style.left = `${window.innerWidth - rect.width - 4}px`;
    if (rect.bottom > window.innerHeight) menu.style.top = `${window.innerHeight - rect.height - 4}px`;
  },

  _hideFileContextMenu() {
    const menu = document.getElementById('file-context-menu');
    if (menu) menu.classList.add('hidden');
    this._contextTarget = null;
  },

  _bindFileEvents() {
    const newFileBtn = document.getElementById('btn-new-file');
    if (newFileBtn) {
      newFileBtn.addEventListener('click', () => this._promptNewFile());
    }

    const ctxRename = document.getElementById('ctx-file-rename');
    if (ctxRename) {
      ctxRename.addEventListener('click', () => {
        if (this._contextTarget) {
          const item = document.querySelector(`.file-item[data-name="${CSS.escape(this._contextTarget)}"]`);
          if (item) this._startRename(this._contextTarget, item);
        }
        this._hideFileContextMenu();
      });
    }

    const ctxDelete = document.getElementById('ctx-file-delete');
    if (ctxDelete) {
      ctxDelete.addEventListener('click', () => {
        if (this._contextTarget) this._confirmDeleteFile(this._contextTarget);
        this._hideFileContextMenu();
      });
    }

    document.addEventListener('click', () => this._hideFileContextMenu());

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        this._promptNewFile();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        const tag = document.activeElement?.tagName;
        const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.closest?.('.monaco-editor');
        if (!inInput) {
          e.preventDefault();
          if (this.activeFile) this._confirmDeleteFile(this.activeFile);
        }
      }
      if (e.key === 'F2' && !e.ctrlKey && !e.metaKey) {
        const tag = document.activeElement?.tagName;
        const inInput = tag === 'INPUT' || tag === 'TEXTAREA';
        if (!inInput && this.activeFile) {
          e.preventDefault();
          const item = document.querySelector(`.file-item[data-name="${CSS.escape(this.activeFile)}"]`);
          if (item) this._startRename(this.activeFile, item);
        }
      }
    });

    // File explorer collapse toggle
    const toggleBtn = document.getElementById('btn-toggle-file-explorer');
    const expandBtn = document.getElementById('btn-expand-file-explorer');
    const fileExplorer = document.getElementById('file-explorer');
    const resizer = document.getElementById('file-explorer-resizer');

    const setCollapsed = (collapsed) => {
      if (fileExplorer) fileExplorer.classList.toggle('collapsed', collapsed);
      if (document.body) document.body.classList.toggle('file-explorer-collapsed', collapsed);
      if (resizer) resizer.style.display = collapsed ? 'none' : '';
      if (toggleBtn) {
        toggleBtn.title = collapsed ? 'Expand File Explorer' : 'Collapse File Explorer';
        toggleBtn.innerHTML = collapsed
          ? '<svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M4.646 1.646a.5.5 0 0 1 .708 0l6 6a.5.5 0 0 1 0 .708l-6 6a.5.5 0 0 1-.708-.708L10.293 8 4.646 2.354a.5.5 0 0 1 0-.708z"/></svg>'
          : '<svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M11.354 1.646a.5.5 0 0 1 0 .708L5.707 8l5.647 5.646a.5.5 0 0 1-.708.708l-6-6a.5.5 0 0 1 0-.708l6-6a.5.5 0 0 1 .708 0z"/></svg>';
      }
      if (this.editor) setTimeout(() => this.editor.layout(), 250);
    };

    this.toggleFileExplorer = (collapsed) => {
      if (typeof collapsed === 'boolean') {
        setCollapsed(collapsed);
      } else {
        setCollapsed(!fileExplorer?.classList.contains('collapsed'));
      }
    };

    if (toggleBtn && fileExplorer) {
      toggleBtn.addEventListener('click', () => setCollapsed(!fileExplorer.classList.contains('collapsed')));
    }
    if (expandBtn && fileExplorer) {
      expandBtn.addEventListener('click', () => setCollapsed(false));
    }

    // Hide / collapse file explorer by default
    setCollapsed(true);

    // File explorer resize handle
    if (resizer && fileExplorer) {
      resizer.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const startX = e.clientX;
        const startW = fileExplorer.getBoundingClientRect().width;
        const minW = 100;
        const maxW = 350;
        const onMove = (ev) => {
          let w = startW + (ev.clientX - startX);
          w = Math.max(minW, Math.min(maxW, w));
          fileExplorer.style.width = `${w}px`;
        };
        const onUp = () => {
          document.removeEventListener('pointermove', onMove);
          document.removeEventListener('pointerup', onUp);
          resizer.classList.remove('dragging');
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          if (this.editor) this.editor.layout();
        };
        resizer.classList.add('dragging');
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
      });
    }
  },

  _promptNewFile() {
    const def = this._getDefaultSketchName();
    const isPyActive = (this.activeFile && this.activeFile.endsWith('.py')) || def.endsWith('.py');
    const ext = isPyActive ? '.py' : (def.endsWith('.asm') ? '.asm' : def.endsWith('.c') ? '.c' : '.ino');
    let name = 'new_file' + ext;
    let counter = 1;
    while (this.files[name]) {
      name = `new_file_${counter}${ext}`;
      counter++;
    }
    this.createFile(name, '', true);
    this._renderFileExplorer();
    this._renderTabs();
    const item = document.querySelector(`.file-item[data-name="${CSS.escape(name)}"]`);
    if (item) {
      setTimeout(() => this._startRename(name, item), 50);
    }
  },

  _escHtml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  },

  /**
   * Format code in the editor
   * @param {boolean} selectionOnly - If true, format only selected text
   */
  formatCode(selectionOnly = false) {
    if (!this.editor || !this.monacoReady) {
      if (window.App && window.App.showToast) {
        window.App.showToast('Editor not ready', 'warning');
      }
      return;
    }

    try {
      const action = selectionOnly ?
        'editor.action.formatSelection' :
        'editor.action.formatDocument';

      const actionObj = this.editor.getAction(action);

      if (actionObj) {
        actionObj.run().then(() => {
          if (window.App && window.App.showToast) {
            window.App.showToast(selectionOnly ? 'Selection formatted' : 'Document formatted');
          }
        }).catch((err) => {
          console.error('Formatting error:', err);
          if (window.App && window.App.showToast) {
            window.App.showToast('Formatting failed', 'error');
          }
        });
      } else {
        const model = this.editor.getModel();
        if (model) {
          const code = model.getValue();
          const formatted = this._formatArduinoCode(code);
          model.setValue(formatted);
          if (window.App && window.App.showToast) {
            window.App.showToast('Document formatted (manual)');
          }
        }
      }
    } catch (err) {
      console.error('Formatting error:', err);
      if (window.App && window.App.showToast) {
        window.App.showToast('Formatting failed', 'error');
      }
    }
  },

  _formatArduinoCode(code) {
    const lines = code.split('\n');
    const formatted = [];
    let indentLevel = 0;
    const indent = '  ';

    for (let line of lines) {
      const trimmed = line.trim();

      if (trimmed === '') {
        formatted.push('');
        continue;
      }

      if (trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
        formatted.push(trimmed);
        continue;
      }

      if (trimmed.startsWith('}')) {
        indentLevel = Math.max(0, indentLevel - 1);
      }

      formatted.push(indent.repeat(indentLevel) + trimmed);

      if (trimmed.endsWith('{') && !trimmed.includes('//')) {
        indentLevel++;
      }
    }

    return formatted.join('\n');
  },

  getShareableUrl() {
    const circuitData = window.CircuitCanvas ? window.CircuitCanvas.serialize() : null;
    const payload = {
      v: 2,
      files: this.getAllFiles(),
      circuit: circuitData
    };

    try {
      const jsonString = JSON.stringify(payload);
      const encoded = btoa(encodeURIComponent(jsonString).replace(/%([0-9A-F]{2})/g,
        (_, p1) => String.fromCharCode('0x' + p1)
      ));
      return `${window.location.origin}${window.location.pathname}#project=${encoded}`;
    } catch (err) {
      console.error("Failed to generate share URL:", err);
      return null;
    }
  },

  loadFromUrlHash() {
    if (!this.monacoReady) return false;
    const hash = window.location.hash;
    if (!hash.includes('#project=')) return false;

    try {
      const base64Data = hash.split('#project=')[1];
      const jsonString = decodeURIComponent(
        Array.prototype.map.call(atob(base64Data), c =>
          '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)
        ).join('')
      );

      const payload = JSON.parse(jsonString);

      if (payload.files && typeof payload.files === 'object') {
        this.loadFiles(payload.files);
      } else if (payload.code) {
        this.loadFiles({ [this._getDefaultSketchName()]: payload.code });
      }

      if (payload.circuit && window.CircuitCanvas && window.CircuitCanvas.deserialize) {
        window.CircuitCanvas.deserialize(payload.circuit);
      }

      console.log("ArduSim project successfully restored from URL hash.");
      return true;
    } catch (err) {
      console.error("Failed to parse project from URL hash:", err);
      return false;
    }
  },

  toggleTheme() {
    if (!this.editor || !this.monacoReady) return;

    const currentTheme = this.editor._themeService?._theme?.themeName || 'arduino-dark';
    const newTheme = currentTheme === 'arduino-dark' ? 'arduino-light' : 'arduino-dark';

    this.editor.updateOptions({
      theme: newTheme,
      cursorBlinking: 'smooth',
      cursorSmoothCaretAnimation: 'on'
    });

    localStorage.setItem('ardusim-theme', newTheme);
    this.updateThemeButtonUI(newTheme);

    if (window.App && window.App.onThemeChange) {
      window.App.onThemeChange(newTheme);
    }

    return newTheme;
  },

  updateThemeButtonUI(theme) {
    const btn = document.getElementById('btn-theme');
    if (!btn) return;

    if (theme === 'arduino-light') {
      btn.innerHTML = '🌙';
      btn.title = 'Switch to Dark Theme';
      btn.classList.add('light-mode');
      btn.classList.remove('dark-mode');
    } else {
      btn.innerHTML = '☀️';
      btn.title = 'Switch to Light Theme';
      btn.classList.add('dark-mode');
      btn.classList.remove('light-mode');
    }

    document.body.classList.toggle('light-theme', theme === 'arduino-light');
    document.body.classList.toggle('dark-theme', theme !== 'arduino-light');
  },

  loadSavedTheme() {
    if (!this.editor || !this.monacoReady) return;

    let savedTheme = localStorage.getItem('ardusim-theme');

    if (!savedTheme || savedTheme === 'dark') {
      savedTheme = 'arduino-dark';
    } else if (savedTheme === 'light') {
      savedTheme = 'arduino-light';
    } else if (savedTheme !== 'arduino-dark' && savedTheme !== 'arduino-light') {
      savedTheme = this.detectSystemTheme();
    }

    this.editor.updateOptions({ theme: savedTheme });
    localStorage.setItem('ardusim-theme', savedTheme);
    this.updateThemeButtonUI(savedTheme);

    return savedTheme;
  },

  detectSystemTheme() {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'arduino-dark';
    } else {
      return 'arduino-light';
    }
  },

  _listenSystemThemeChanges() {
    if (window.matchMedia) {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      mediaQuery.addEventListener('change', (e) => {
        if (!localStorage.getItem('ardusim-theme')) {
          const newTheme = e.matches ? 'arduino-dark' : 'arduino-light';
          if (this.editor && this.monacoReady) {
            this.editor.updateOptions({ theme: newTheme });
            this.updateThemeButtonUI(newTheme);
          }
        }
      });
    }
  },

  setTheme(dark) {
    if (this.editor && this.monacoReady) {
      const theme = dark ? 'arduino-dark' : 'arduino-light';
      this.editor.updateOptions({ theme });
      localStorage.setItem('ardusim-theme', theme);
      this.updateThemeButtonUI(theme);
    }
  },

  getAction(actionId) {
    if (!this.editor || !this.monacoReady) return null;
    return this.editor.getAction(actionId);
  },

  showError(line, msg) {
    if (!this.editor) return;
    const model = this.editor.getModel();
    if (!model) return;
    monaco.editor.setModelMarkers(model, 'ardusim', [{
      severity: monaco.MarkerSeverity.Error,
      startLineNumber: line || 1,
      startColumn: 1,
      endLineNumber: line || 1,
      endColumn: 100,
      message: msg,
    }]);
    this._showErrorPanel(line, msg);
  },

  showDiagnostics(diagnostics) {
    if (!Array.isArray(diagnostics) || diagnostics.length === 0) return;
    if (this.editor && window.monaco) {
      const model = this.editor.getModel();
      if (model) {
        const markers = diagnostics.map((d) => ({
          severity: d.severity === 'warning'
            ? monaco.MarkerSeverity.Warning
            : d.severity === 'note'
              ? monaco.MarkerSeverity.Info
              : monaco.MarkerSeverity.Error,
          startLineNumber: Math.max(1, Number(d.line) || 1),
          startColumn: Math.max(1, Number(d.column) || 1),
          endLineNumber: Math.max(1, Number(d.line) || 1),
          endColumn: Math.max(100, (Number(d.column) || 1) + 20),
          message: d.message || 'Compiler error',
        }));
        monaco.editor.setModelMarkers(model, 'ardusim', markers);
      }
    }
    const firstErr = diagnostics.find((d) => d.severity === 'error') || diagnostics[0];
    if (firstErr) {
      this._showErrorPanel(firstErr.line || 1, firstErr.message || 'Compilation error');
    }
  },

  clearErrors() {
    if (!this.editor) return;
    const model = this.editor.getModel();
    if (model) monaco.editor.setModelMarkers(model, 'ardusim', []);
    this._hideErrorPanel();
  },

  _showErrorPanel(line, msg) {
    const panel = document.getElementById('editor-error-panel');
    const textEl = document.getElementById('editor-error-text');
    if (!panel || !textEl) return;
    const prefix = line > 0 ? `Line ${line}: ` : '';
    textEl.textContent = prefix + msg;
    panel.style.display = '';
    if (!this._errorCloseBound) {
      this._errorCloseBound = true;
      const btn = document.getElementById('editor-error-close');
      if (btn) btn.addEventListener('click', () => this.clearErrors());
    }
  },

  _hideErrorPanel() {
    const panel = document.getElementById('editor-error-panel');
    if (panel) panel.style.display = 'none';
  },

  /**
   * Auto-compile code on editor changes (debounced).
   * Validates syntax and shows errors as Monaco markers.
   */
  _autoCompile() {
    if (!window.App || !window.App.sim) return;
    if (window.App.isRunning) return;

    clearTimeout(this._autoCompileTimer);
    this._autoCompileTimer = setTimeout(() => this._doAutoCompile(), 800);
  },

  async _doAutoCompile() {
    const code = this.getCombinedCode();
    if (!code || code === this._lastCompileCode) return;
    this._lastCompileCode = code;

    try {
      const sim = window.App.sim;
      const board = window.App.canvas && window.App.canvas.getBoardInst ? (window.App.canvas.getBoardInst()?.type || 'arduino_uno') : (window.App.sim?.board || 'arduino_uno');
      sim.setBoard(board);

      if (this.activeFile === 'sketch.ino' && window.MicroPython && window.monaco) {
        const isPy = window.MicroPython.sniff(code);
        const currentLang = this.files?.['sketch.ino']?.model?.getLanguageId?.();
        if (isPy && currentLang !== 'python') {
          monaco.editor.setModelLanguage(this.files['sketch.ino'].model, 'python');
        } else if (!isPy && currentLang === 'python') {
          monaco.editor.setModelLanguage(this.files['sketch.ino'].model, 'arduino');
        }
      }

      const result = await sim.compile(code, { fromAutoCompile: true });

      if (result.ok) {
        this.clearErrors();
      } else {
        this._showCompileError(result.error, result.rawError);
      }
    } catch (err) {
      // Silently ignore — don't show transient errors during typing
    }
  },

  _showCompileError(errorMsg, rawError) {
    const { line, message } = this._extractLineFromError(errorMsg, rawError);

    if (line > 0) {
      this.showError(line, message);
    } else {
      this._showErrorPanel(0, message);
    }
  },

  _extractLineFromError(errorMsg, rawError) {
    let line = 0;
    let message = errorMsg || 'Unknown error';

    // Try to extract line from stack trace (compiled JS line)
    if (rawError && rawError.stack) {
      const m = rawError.stack.match(/<anonymous>:(\d+)(?::\d+)?/);
      if (m) {
        const compiledLine = parseInt(m[1], 10) - 1;
        if (compiledLine > 0) {
          line = this._mapCompiledLineToSource(compiledLine);
        }
      }
    }

    // Fallback: extract "line N" from error message
    if (line === 0) {
      const lineMatch = errorMsg.match(/line\s+(\d+)/i);
      if (lineMatch) line = parseInt(lineMatch[1], 10);
    }

    return { line, message };
  },

  /**
   * Best-effort mapping: compiled JS line → original Arduino source line.
   * The transpiler adds ~6-8 preamble lines (#define comments, preprocessor
   * stripping, constant replacements). We scan the original source for a
   * distinctive token near the error region.
   */
  _mapCompiledLineToSource(compiledLine) {
    const code = this.getCode();
    if (!code) return compiledLine;
    const srcLines = code.split('\n');

    // Heuristic: the transpiler strips comments and preprocessor lines,
    // so the compiled line count is <= source line count. Use a simple
    // ratio mapping and adjust for preprocessor/comment lines.
    const preprocessorOffset = srcLines.filter(l => {
      const t = l.trim();
      return t.startsWith('#') || t.startsWith('//') || t.startsWith('/*') || t.startsWith('*');
    }).length;

    const estimated = Math.max(1, compiledLine - Math.floor(preprocessorOffset * 0.3));
    return Math.min(estimated, srcLines.length);
  },

  /**
   * Detect the type of a variable or built-in singleton from source code.
   * Supports constructors, pointers, templates, assignments, chained members, and global singletons.
   */
  _detectVarType(code, varName) {
    if (!varName) return null;

    const SINGLETONS = {
      ESP: 'ESP',
      Serial: 'Serial',
      Serial1: 'Serial',
      Serial2: 'Serial',
      Serial3: 'Serial',
      SerialBT: 'BluetoothSerial',
      WiFi: 'WiFi',
      Wire: 'Wire',
      Wire1: 'Wire',
      SPI: 'SPI',
      SD: 'SD',
      LittleFS: 'LittleFS',
      SPIFFS: 'LittleFS',
      EEPROM: 'EEPROM',
      MDNS: 'ESPmDNS',
      BLEDevice: 'BLEDevice',
      FastLED: 'FastLED',
      Zigbee: 'Zigbee',
      Ethernet: 'Ethernet',
      LoRa: 'LoRa',
    };
    if (SINGLETONS[varName]) return SINGLETONS[varName];

    // Chained member expressions like "gps.location" or "WiFi.softAPIP()"
    if (varName.includes('.')) {
      const lower = varName.toLowerCase();
      if (lower.endsWith('.location')) return 'TinyGPSLocation';
      if (lower.endsWith('.date')) return 'TinyGPSDate';
      if (lower.endsWith('.time')) return 'TinyGPSTime';
      if (lower.endsWith('.speed')) return 'TinyGPSSpeed';
      if (lower.endsWith('.course')) return 'TinyGPSCourse';
      if (lower.endsWith('.altitude')) return 'TinyGPSAltitude';
      if (lower.endsWith('.satellites')) return 'TinyGPSInteger';
      if (lower.endsWith('ip()')) return 'IPAddress';
    }

    const searchCode = this._getMergedProjectCode(code);
    if (!searchCode) return null;

    const escaped = varName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const declPatterns = [
      // Template types: StaticJsonDocument<256> doc;
      new RegExp(`\\b([A-Za-z_]\\w*)\\s*<[^>]+>\\s*\\*?\\s*${escaped}\\s*(?:\\(|=|;|\\[)`),
      // Standard / constructor / pointer declarations: Type var(...), Type *var = ..., Type var;
      new RegExp(`(?:^|[;{}()\\n])\\s*(?:static\\s+|const\\s+|volatile\\s+|extern\\s+|struct\\s+)?([A-Za-z_]\\w*)\\s*(?:\\*\\s*|&\\s*|\\s+)${escaped}\\s*(?:\\(|=|;|,|\\[)`),
    ];

    const NON_TYPES = new Set([
      'return', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'new',
      'delete', 'sizeof', 'typeof', 'typedef', 'using', 'struct', 'class', 'enum',
    ]);

    for (const pat of declPatterns) {
      const m = pat.exec(searchCode);
      if (m && m[1] && !NON_TYPES.has(m[1])) {
        return m[1];
      }
    }
    return null;
  },

  _getMergedProjectCode(currentCode) {
    const parts = [];
    if (currentCode) parts.push(currentCode);
    if (this.files && typeof this.files === 'object') {
      for (const entry of Object.values(this.files)) {
        const txt = entry?.model ? entry.model.getValue() : entry?.content;
        if (txt && txt !== currentCode) parts.push(txt);
      }
    }
    return parts.join('\n');
  },

  _extractUserStructs(code) {
    const structs = {};
    if (!code) return structs;
    const re = /\b(?:struct|class)\s+([A-Za-z_]\w*)\s*\{([^}]*)\}/g;
    let m;
    while ((m = re.exec(code)) !== null) {
      const structName = m[1];
      const body = m[2];
      const members = [];
      const fieldRe = /(?:^|[;\n])\s*(?:const\s+|unsigned\s+)?([A-Za-z_]\w*(?:\s*\*+)?)\s+([A-Za-z_]\w*)(?:\s*\[[^\]]*\])?(?:\s*=[^;]*)?\s*;/g;
      let fm;
      while ((fm = fieldRe.exec(body)) !== null) {
        members.push({
          name: fm[2],
          snippet: fm[2],
          detail: `${fm[1]} ${structName}::${fm[2]}`,
          doc: `Field of struct ${structName}`,
          isField: true,
        });
      }
      if (members.length > 0) structs[structName] = members;
    }
    return structs;
  },

  _extractCodeSymbols(code) {
    const merged = this._getMergedProjectCode(code);
    if (!merged) return [];

    const seen = new Set();
    const symbols = [];
    const KEYWORDS = new Set([
      'setup', 'loop', 'if', 'else', 'for', 'while', 'do', 'switch', 'case',
      'return', 'break', 'continue', 'sizeof', 'typeof', 'true', 'false',
    ]);

    // #define macros
    const defRe = /^[ \t]*#define\s+([A-Za-z_]\w*)(?:\(([^)]*)\))?[ \t]*([^\r\n]*)/gm;
    let m;
    while ((m = defRe.exec(merged)) !== null) {
      const name = m[1];
      if (seen.has(name)) continue;
      seen.add(name);
      if (m[2] !== undefined) {
        const params = m[2].split(',').map((p, i) => `\${${i + 1}:${p.trim()}}`).filter(Boolean).join(', ');
        symbols.push({
          label: name,
          kindKey: 'Function',
          insertText: `${name}(${params})`,
          isSnippet: true,
          detail: `#define ${name}(${m[2]})`,
          doc: `Macro: ${m[3].trim() || name}`,
          sortPriority: '12',
        });
      } else {
        symbols.push({
          label: name,
          kindKey: 'Constant',
          insertText: name,
          detail: `#define ${name} ${m[3].trim()}`.trim(),
          doc: `User-defined macro constant`,
          sortPriority: '12',
        });
      }
    }

    // struct / enum definitions
    const typeDefRe = /\b(struct|enum|class)\s+([A-Za-z_]\w*)/g;
    while ((m = typeDefRe.exec(merged)) !== null) {
      const name = m[2];
      if (seen.has(name)) continue;
      seen.add(name);
      symbols.push({
        label: name,
        kindKey: m[1] === 'enum' ? 'Enum' : 'Struct',
        insertText: name,
        detail: `${m[1]} ${name}`,
        doc: `User-defined ${m[1]}`,
        sortPriority: '14',
      });
    }

    // Function definitions: ReturnType funcName(params) { ... }
    const funcRe = /^[ \t]*(?:static\s+|inline\s+)?(?:unsigned\s+)?([A-Za-z_]\w*\*?)\s+([A-Za-z_]\w*)\s*\(([^;{}]*)\)\s*\{/gm;
    while ((m = funcRe.exec(merged)) !== null) {
      const retType = m[1];
      const fnName = m[2];
      const rawParams = m[3].trim();
      if (KEYWORDS.has(fnName) || seen.has(fnName)) continue;
      seen.add(fnName);
      let snippet = `${fnName}()`;
      if (rawParams && rawParams !== 'void') {
        const argSnippets = rawParams.split(',').map((p, idx) => {
          const tokens = p.trim().split(/\s+/);
          const argName = tokens[tokens.length - 1].replace(/[*&[\]]/g, '') || `arg${idx + 1}`;
          return `\${${idx + 1}:${argName}}`;
        });
        snippet = `${fnName}(${argSnippets.join(', ')})`;
      }
      symbols.push({
        label: fnName,
        kindKey: 'Function',
        insertText: snippet,
        isSnippet: true,
        detail: `${retType} ${fnName}(${rawParams})`,
        doc: `Sketch function`,
        sortPriority: '10',
      });
    }

    // Variable / object declarations
    const varRe = /(?:^|[;\n])\s*(?:static\s+|const\s+|volatile\s+|unsigned\s+)?([A-Za-z_]\w*(?:<[^>]+>)?\*?)\s+([A-Za-z_]\w*)\s*(?:=|;|\[|\([^)]*\)\s*;)/gm;
    while ((m = varRe.exec(merged)) !== null) {
      const typeName = m[1];
      const varName = m[2];
      if (KEYWORDS.has(varName) || KEYWORDS.has(typeName) || seen.has(varName)) continue;
      seen.add(varName);
      symbols.push({
        label: varName,
        kindKey: 'Variable',
        insertText: varName,
        detail: `${typeName} ${varName}`,
        doc: `Variable of type ${typeName}`,
        sortPriority: '11',
      });
    }

    return symbols;
  },

  _getBoardType() {
    return window.App?.canvas?.getBoardInst?.()?.type ||
      window.CircuitCanvas?.getBoardInst?.()?.type ||
      window.App?._selectedBoard ||
      window.App?.sim?.board ||
      'arduino_uno';
  },

  _getConnectedCircuitPins() {
    const results = [];
    try {
      const canvas = window.CircuitCanvas || window.App?.canvas;
      if (!canvas || !Array.isArray(canvas.components) || !Array.isArray(canvas.wires)) return results;
      const board = typeof canvas.getBoardInst === 'function' ? canvas.getBoardInst() : null;
      if (!board) return results;
      const defs = window.ArduinoComponents?.COMPONENT_DEFS || {};
      const byPin = new Map();

      for (const wire of canvas.wires) {
        if (!wire?.from || !wire?.to) continue;
        let boardPinId = null;
        let peer = null;
        if (wire.from.instId === board.id) {
          boardPinId = wire.from.pinId;
          peer = wire.to;
        } else if (wire.to.instId === board.id) {
          boardPinId = wire.to.pinId;
          peer = wire.from;
        }
        if (!boardPinId || !peer) continue;
        const comp = canvas.components.find(c => c.id === peer.instId);
        if (!comp) continue;
        const cDef = defs[comp.type];
        const compLabel = comp.props?.label || cDef?.name || comp.type;
        const cleanPin = String(boardPinId).replace(/^D(\d+)$/i, '$1');
        if (!byPin.has(cleanPin)) byPin.set(cleanPin, new Set());
        byPin.get(cleanPin).add(`${compLabel} (${peer.pinId})`);
      }

      for (const [pin, targets] of byPin.entries()) {
        results.push({ pin, connectedTo: Array.from(targets).join(', ') });
      }
    } catch (e) { /* read-only best effort */ }
    return results;
  },

  _getIncludeHeaders() {
    const headers = new Set([
      '<Arduino.h>', '<Wire.h>', '<SPI.h>', '<EEPROM.h>', '<SD.h>', '<LittleFS.h>',
      '<SPIFFS.h>', '<Servo.h>', '<ESP32Servo.h>', '<Stepper.h>', '<LiquidCrystal.h>',
      '<LiquidCrystal_I2C.h>', '<DHT.h>', '<Adafruit_GFX.h>', '<Adafruit_SSD1306.h>',
      '<Adafruit_ILI9341.h>', '<Adafruit_NeoPixel.h>', '<FastLED.h>', '<Adafruit_BME280.h>',
      '<Adafruit_BMP280.h>', '<Adafruit_MPU6050.h>', '<Adafruit_VL53L0X.h>', '<Adafruit_Sensor.h>',
      '<Adafruit_INA219.h>', '<Adafruit_CCS811.h>', '<Adafruit_MCP4725.h>', '<WiFi.h>',
      '<WiFiClient.h>', '<WiFiServer.h>', '<WebServer.h>', '<HTTPClient.h>', '<PubSubClient.h>',
      '<ArduinoJson.h>', '<BLEDevice.h>', '<BLEServer.h>', '<BluetoothSerial.h>', '<ESPmDNS.h>',
      '<esp_now.h>', '<esp_sleep.h>', '<esp_camera.h>', '<Preferences.h>', '<Ticker.h>',
      '<LoRa.h>', '<MFRC522.h>', '<NewPing.h>', '<OneWire.h>', '<DallasTemperature.h>',
      '<HX711.h>', '<BH1750.h>', '<TM1637Display.h>', '<TinyGPS++.h>', '<U8g2lib.h>',
      '<TFT_eSPI.h>', '<DFRobotDFPlayerMini.h>', '<IRremote.h>', '<SoftwareSerial.h>',
      '<WebSocketsServer.h>', '<WebSocketsClient.h>', '<mcp_can.h>', '<freertos/FreeRTOS.h>',
      '<freertos/task.h>', '<math.h>', '<stdint.h>', '<stdio.h>', '<string.h>', '"stm32f7xx.h"',
    ]);
    if (window.ArduinoLibs) {
      for (const lib of Object.values(window.ArduinoLibs)) {
        if (Array.isArray(lib?.includes)) {
          for (const inc of lib.includes) headers.add(inc);
        }
      }
    }
    return Array.from(headers).sort();
  },

  _getCompletionKind(kindKey) {
    const K = (typeof monaco !== 'undefined' && monaco?.languages?.CompletionItemKind) || {};
    const fallbacks = {
      Method: 0, Function: 1, Constructor: 2, Field: 3, Variable: 4,
      Class: 5, Struct: 6, Interface: 7, Module: 8, Property: 9,
      Event: 10, Operator: 11, Unit: 12, Value: 13, Constant: 14,
      Enum: 15, EnumMember: 16, Keyword: 17, Text: 18, Color: 19,
      File: 20, Reference: 21, Folder: 24, Snippet: 27,
    };
    return K[kindKey] !== undefined ? K[kindKey] : (K.Function !== undefined ? K.Function : fallbacks[kindKey] ?? 1);
  },

  _buildCoreArduinoItems(board) {
    const isEsp32 = /^(esp32|pico2w)/.test(board);
    const isStm32 = board === 'stm32f746_disco';
    const base = [
      // Snippets
      { label: 'setup', kindKey: 'Snippet', insertText: 'void setup() {\n\t${1:// setup code}\n}', isSnippet: true, detail: 'void setup()', doc: 'Runs once when the microcontroller starts or resets', p: '05' },
      { label: 'loop', kindKey: 'Snippet', insertText: 'void loop() {\n\t${1:// main loop code}\n}', isSnippet: true, detail: 'void loop()', doc: 'Runs repeatedly after setup() finishes', p: '05' },
      { label: 'for', kindKey: 'Snippet', insertText: 'for (int ${1:i} = 0; ${1:i} < ${2:10}; ${1:i}++) {\n\t${3}\n}', isSnippet: true, detail: 'for loop', doc: 'Standard counting for-loop', p: '08' },
      { label: 'while', kindKey: 'Snippet', insertText: 'while (${1:condition}) {\n\t${2}\n}', isSnippet: true, detail: 'while loop', doc: 'Repeat while condition is true', p: '08' },
      { label: 'dowhile', kindKey: 'Snippet', insertText: 'do {\n\t${1}\n} while (${2:condition});', isSnippet: true, detail: 'do...while loop', doc: 'Execute at least once while condition holds', p: '09' },
      { label: 'if', kindKey: 'Snippet', insertText: 'if (${1:condition}) {\n\t${2}\n}', isSnippet: true, detail: 'if statement', doc: 'Conditional branch', p: '08' },
      { label: 'ifelse', kindKey: 'Snippet', insertText: 'if (${1:condition}) {\n\t${2}\n} else {\n\t${3}\n}', isSnippet: true, detail: 'if / else branch', doc: 'Conditional if-else block', p: '08' },
      { label: 'switch', kindKey: 'Snippet', insertText: 'switch (${1:var}) {\n\tcase ${2:0}:\n\t\t${3:break;}\n\tdefault:\n\t\tbreak;\n}', isSnippet: true, detail: 'switch-case block', doc: 'Multi-branch switch statement', p: '09' },
      { label: 'struct', kindKey: 'Snippet', insertText: 'struct ${1:Data} {\n\t${2:int value;}\n};', isSnippet: true, detail: 'struct definition', doc: 'Define a custom data structure', p: '12' },
      { label: 'enum', kindKey: 'Snippet', insertText: 'enum ${1:State} {\n\t${2:STATE_IDLE},\n\t${3:STATE_ACTIVE}\n};', isSnippet: true, detail: 'enum definition', doc: 'Define named integer constants', p: '12' },
      { label: 'millis_timer', kindKey: 'Snippet', insertText: 'static unsigned long ${1:lastMs} = 0;\nif (millis() - ${1:lastMs} >= ${2:1000}) {\n\t${1:lastMs} = millis();\n\t${3}\n}', isSnippet: true, detail: 'Non-blocking millis() timer', doc: 'Execute code periodically without blocking delay()', p: '11' },
      { label: 'isr', kindKey: 'Snippet', insertText: 'volatile bool ${1:flag} = false;\nvoid ${2:onInterrupt}() {\n\t${1:flag} = true;\n}', isSnippet: true, detail: 'Interrupt Service Routine', doc: 'Minimal ISR setting a volatile flag', p: '15' },
      { label: '#define', kindKey: 'Snippet', insertText: '#define ${1:NAME} ${2:value}', isSnippet: true, detail: 'Preprocessor macro', doc: 'Define a constant or macro', p: '15' },
      { label: '#ifdef', kindKey: 'Snippet', insertText: '#ifdef ${1:SYMBOL}\n${2}\n#endif', isSnippet: true, detail: 'Conditional compile', doc: 'Compile block only if symbol is defined', p: '16' },

      // Core Arduino I/O & Time
      { label: 'pinMode', kindKey: 'Function', insertText: 'pinMode(${1:pin}, ${2:OUTPUT});', isSnippet: true, detail: 'void pinMode(uint8_t pin, uint8_t mode)', doc: 'Configure a pin as INPUT, OUTPUT, INPUT_PULLUP, or INPUT_PULLDOWN', p: '02' },
      { label: 'digitalWrite', kindKey: 'Function', insertText: 'digitalWrite(${1:pin}, ${2:HIGH});', isSnippet: true, detail: 'void digitalWrite(uint8_t pin, uint8_t val)', doc: 'Write HIGH or LOW to a digital output pin', p: '02' },
      { label: 'digitalRead', kindKey: 'Function', insertText: 'digitalRead(${1:pin})', isSnippet: true, detail: 'int digitalRead(uint8_t pin)', doc: 'Read HIGH (1) or LOW (0) from a digital pin', p: '02' },
      { label: 'analogWrite', kindKey: 'Function', insertText: 'analogWrite(${1:pin}, ${2:128});', isSnippet: true, detail: 'void analogWrite(uint8_t pin, int val)', doc: 'Write a PWM duty cycle (0-255) to a PWM-capable pin', p: '03' },
      { label: 'analogRead', kindKey: 'Function', insertText: 'analogRead(${1:A0})', isSnippet: true, detail: 'int analogRead(uint8_t pin)', doc: 'Read analog voltage (0-1023 on AVR, 0-4095 on ESP32/STM32)', p: '03' },
      { label: 'analogReadResolution', kindKey: 'Function', insertText: 'analogReadResolution(${1:12});', isSnippet: true, detail: 'void analogReadResolution(uint8_t bits)', doc: 'Set ADC resolution in bits (e.g. 10 or 12)', p: '06' },
      { label: 'analogWriteResolution', kindKey: 'Function', insertText: 'analogWriteResolution(${1:8});', isSnippet: true, detail: 'void analogWriteResolution(uint8_t bits)', doc: 'Set PWM analogWrite resolution in bits', p: '06' },
      { label: 'delay', kindKey: 'Function', insertText: 'delay(${1:1000});', isSnippet: true, detail: 'void delay(unsigned long ms)', doc: 'Pause program execution for ms milliseconds', p: '02' },
      { label: 'delayMicroseconds', kindKey: 'Function', insertText: 'delayMicroseconds(${1:100});', isSnippet: true, detail: 'void delayMicroseconds(unsigned int us)', doc: 'Pause program execution for us microseconds', p: '05' },
      { label: 'millis', kindKey: 'Function', insertText: 'millis()', isSnippet: true, detail: 'unsigned long millis()', doc: 'Milliseconds elapsed since board boot', p: '03' },
      { label: 'micros', kindKey: 'Function', insertText: 'micros()', isSnippet: true, detail: 'unsigned long micros()', doc: 'Microseconds elapsed since board boot', p: '04' },
      { label: 'tone', kindKey: 'Function', insertText: 'tone(${1:pin}, ${2:1000}, ${3:200});', isSnippet: true, detail: 'void tone(uint8_t pin, unsigned int freq, unsigned long duration)', doc: 'Generate a square-wave tone on a pin', p: '05' },
      { label: 'noTone', kindKey: 'Function', insertText: 'noTone(${1:pin});', isSnippet: true, detail: 'void noTone(uint8_t pin)', doc: 'Stop tone generation on a pin', p: '06' },
      { label: 'pulseIn', kindKey: 'Function', insertText: 'pulseIn(${1:pin}, ${2:HIGH}, ${3:30000})', isSnippet: true, detail: 'unsigned long pulseIn(pin, state, timeout)', doc: 'Measure duration of a HIGH or LOW pulse in microseconds', p: '06' },
      { label: 'shiftOut', kindKey: 'Function', insertText: 'shiftOut(${1:dataPin}, ${2:clockPin}, ${3:MSBFIRST}, ${4:val});', isSnippet: true, detail: 'void shiftOut(dataPin, clockPin, bitOrder, val)', doc: 'Shift out a byte one bit at a time (e.g. 74HC595)', p: '08' },
      { label: 'shiftIn', kindKey: 'Function', insertText: 'shiftIn(${1:dataPin}, ${2:clockPin}, ${3:MSBFIRST})', isSnippet: true, detail: 'uint8_t shiftIn(dataPin, clockPin, bitOrder)', doc: 'Shift in a byte one bit at a time (e.g. 74HC165)', p: '08' },
      { label: 'attachInterrupt', kindKey: 'Function', insertText: 'attachInterrupt(digitalPinToInterrupt(${1:pin}), ${2:isr}, ${3:RISING});', isSnippet: true, detail: 'void attachInterrupt(interrupt, ISR, mode)', doc: 'Attach an interrupt handler (RISING, FALLING, CHANGE)', p: '05' },
      { label: 'detachInterrupt', kindKey: 'Function', insertText: 'detachInterrupt(digitalPinToInterrupt(${1:pin}));', isSnippet: true, detail: 'void detachInterrupt(interrupt)', doc: 'Disable interrupt on the given pin', p: '07' },
      { label: 'digitalPinToInterrupt', kindKey: 'Function', insertText: 'digitalPinToInterrupt(${1:pin})', isSnippet: true, detail: 'int digitalPinToInterrupt(uint8_t pin)', doc: 'Convert pin number to external interrupt number', p: '06' },
      { label: 'interrupts', kindKey: 'Function', insertText: 'interrupts();', isSnippet: true, detail: 'void interrupts()', doc: 'Re-enable global interrupts', p: '12' },
      { label: 'noInterrupts', kindKey: 'Function', insertText: 'noInterrupts();', isSnippet: true, detail: 'void noInterrupts()', doc: 'Disable global interrupts for critical sections', p: '12' },

      // Math & Bitwise
      { label: 'map', kindKey: 'Function', insertText: 'map(${1:value}, ${2:0}, ${3:1023}, ${4:0}, ${5:255})', isSnippet: true, detail: 'long map(value, fromLow, fromHigh, toLow, toHigh)', doc: 'Re-map a number from one range to another', p: '04' },
      { label: 'constrain', kindKey: 'Function', insertText: 'constrain(${1:x}, ${2:min}, ${3:max})', isSnippet: true, detail: 'constrain(x, min, max)', doc: 'Clamp value x between min and max', p: '04' },
      { label: 'min', kindKey: 'Function', insertText: 'min(${1:a}, ${2:b})', isSnippet: true, detail: 'min(a, b)', doc: 'Return the smaller of two values', p: '07' },
      { label: 'max', kindKey: 'Function', insertText: 'max(${1:a}, ${2:b})', isSnippet: true, detail: 'max(a, b)', doc: 'Return the larger of two values', p: '07' },
      { label: 'abs', kindKey: 'Function', insertText: 'abs(${1:x})', isSnippet: true, detail: 'abs(x)', doc: 'Absolute value of x', p: '07' },
      { label: 'pow', kindKey: 'Function', insertText: 'pow(${1:base}, ${2:exponent})', isSnippet: true, detail: 'double pow(base, exponent)', doc: 'Raise base to exponent power', p: '09' },
      { label: 'sqrt', kindKey: 'Function', insertText: 'sqrt(${1:x})', isSnippet: true, detail: 'double sqrt(x)', doc: 'Square root of x', p: '09' },
      { label: 'sq', kindKey: 'Function', insertText: 'sq(${1:x})', isSnippet: true, detail: 'sq(x)', doc: 'Square of x (x * x)', p: '10' },
      { label: 'sin', kindKey: 'Function', insertText: 'sin(${1:rad})', isSnippet: true, detail: 'double sin(rad)', doc: 'Sine of angle in radians', p: '10' },
      { label: 'cos', kindKey: 'Function', insertText: 'cos(${1:rad})', isSnippet: true, detail: 'double cos(rad)', doc: 'Cosine of angle in radians', p: '10' },
      { label: 'tan', kindKey: 'Function', insertText: 'tan(${1:rad})', isSnippet: true, detail: 'double tan(rad)', doc: 'Tangent of angle in radians', p: '10' },
      { label: 'atan2', kindKey: 'Function', insertText: 'atan2(${1:y}, ${2:x})', isSnippet: true, detail: 'double atan2(y, x)', doc: 'Arc tangent of y/x in radians', p: '11' },
      { label: 'random', kindKey: 'Function', insertText: 'random(${1:min}, ${2:max})', isSnippet: true, detail: 'long random(min, max)', doc: 'Generate pseudo-random number in [min, max)', p: '06' },
      { label: 'randomSeed', kindKey: 'Function', insertText: 'randomSeed(${1:analogRead(A0)});', isSnippet: true, detail: 'void randomSeed(unsigned long seed)', doc: 'Initialize pseudo-random number generator', p: '09' },
      { label: 'bitRead', kindKey: 'Function', insertText: 'bitRead(${1:x}, ${2:n})', isSnippet: true, detail: 'uint8_t bitRead(x, n)', doc: 'Read bit n of x', p: '11' },
      { label: 'bitWrite', kindKey: 'Function', insertText: 'bitWrite(${1:x}, ${2:n}, ${3:b});', isSnippet: true, detail: 'void bitWrite(x, n, b)', doc: 'Write bit b (0 or 1) at position n of x', p: '11' },
      { label: 'bitSet', kindKey: 'Function', insertText: 'bitSet(${1:x}, ${2:n});', isSnippet: true, detail: 'void bitSet(x, n)', doc: 'Set bit n of x to 1', p: '11' },
      { label: 'bitClear', kindKey: 'Function', insertText: 'bitClear(${1:x}, ${2:n});', isSnippet: true, detail: 'void bitClear(x, n)', doc: 'Clear bit n of x to 0', p: '11' },
      { label: 'bit', kindKey: 'Function', insertText: 'bit(${1:n})', isSnippet: true, detail: 'unsigned long bit(n)', doc: 'Compute value of bit n (1 << n)', p: '12' },
      { label: 'lowByte', kindKey: 'Function', insertText: 'lowByte(${1:x})', isSnippet: true, detail: 'uint8_t lowByte(x)', doc: 'Extract least significant byte', p: '12' },
      { label: 'highByte', kindKey: 'Function', insertText: 'highByte(${1:x})', isSnippet: true, detail: 'uint8_t highByte(x)', doc: 'Extract most significant byte of a word', p: '12' },

      // Serial & Global Object Shortcuts
      { label: 'Serial', kindKey: 'Module', insertText: 'Serial', detail: 'HardwareSerial', doc: 'Primary UART serial communication object', p: '03' },
      { label: 'Serial.begin', kindKey: 'Method', insertText: 'Serial.begin(${1:115200});', isSnippet: true, detail: 'void Serial.begin(baud)', doc: 'Initialize Serial port at given baud rate', p: '02' },
      { label: 'Serial.println', kindKey: 'Method', insertText: 'Serial.println(${1:value});', isSnippet: true, detail: 'size_t Serial.println(val)', doc: 'Print value followed by newline to Serial Monitor', p: '02' },
      { label: 'Serial.print', kindKey: 'Method', insertText: 'Serial.print(${1:value});', isSnippet: true, detail: 'size_t Serial.print(val)', doc: 'Print value to Serial Monitor', p: '02' },
      { label: 'Serial.printf', kindKey: 'Method', insertText: 'Serial.printf("${1:%d\\n}", ${2:val});', isSnippet: true, detail: 'size_t Serial.printf(fmt, ...)', doc: 'Print formatted string to Serial Monitor', p: '04' },
      { label: 'Serial.available', kindKey: 'Method', insertText: 'Serial.available()', isSnippet: true, detail: 'int Serial.available()', doc: 'Number of bytes ready to read from Serial RX', p: '04' },
      { label: 'Serial.read', kindKey: 'Method', insertText: 'Serial.read()', isSnippet: true, detail: 'int Serial.read()', doc: 'Read next incoming byte from Serial RX', p: '04' },
      { label: 'Serial.readStringUntil', kindKey: 'Method', insertText: "Serial.readStringUntil('${1:\\n}')", isSnippet: true, detail: 'String Serial.readStringUntil(terminator)', doc: 'Read String up to terminator character', p: '06' },
      { label: 'Wire', kindKey: 'Module', insertText: 'Wire', detail: 'TwoWire (I2C)', doc: 'Hardware I2C master/slave interface', p: '07' },
      { label: 'SPI', kindKey: 'Module', insertText: 'SPI', detail: 'SPIClass', doc: 'Hardware SPI bus interface', p: '08' },
      { label: 'EEPROM', kindKey: 'Module', insertText: 'EEPROM', detail: 'EEPROMClass', doc: 'Non-volatile byte storage', p: '09' },
      { label: 'SD', kindKey: 'Module', insertText: 'SD', detail: 'SDClass', doc: 'SD card filesystem interface', p: '09' },
      { label: 'LittleFS', kindKey: 'Module', insertText: 'LittleFS', detail: 'LittleFSFS', doc: 'Flash filesystem (ESP32 / Pico)', p: '09' },
      { label: 'WiFi', kindKey: 'Module', insertText: 'WiFi', detail: 'WiFiClass', doc: 'ESP32 / Pico 2W Wi-Fi controller', p: isEsp32 ? '04' : '12' },
      { label: 'ESP', kindKey: 'Module', insertText: 'ESP', detail: 'EspClass', doc: 'ESP32 system helpers (heap, chip info, restart)', p: isEsp32 ? '05' : '14' },

      // ESP32 APIs
      { label: 'ledcSetup', kindKey: 'Function', insertText: 'ledcSetup(${1:channel}, ${2:5000}, ${3:8});', isSnippet: true, detail: 'double ledcSetup(channel, freq, resolution)', doc: 'Configure ESP32 LEDC PWM channel (Arduino core v2)', p: isEsp32 ? '04' : '16' },
      { label: 'ledcAttachPin', kindKey: 'Function', insertText: 'ledcAttachPin(${1:pin}, ${2:channel});', isSnippet: true, detail: 'void ledcAttachPin(pin, channel)', doc: 'Bind GPIO pin to LEDC PWM channel', p: isEsp32 ? '04' : '16' },
      { label: 'ledcAttach', kindKey: 'Function', insertText: 'ledcAttach(${1:pin}, ${2:5000}, ${3:8});', isSnippet: true, detail: 'bool ledcAttach(pin, freq, resolution)', doc: 'Attach pin directly to LEDC PWM (Arduino ESP32 core v3)', p: isEsp32 ? '04' : '16' },
      { label: 'ledcWrite', kindKey: 'Function', insertText: 'ledcWrite(${1:pinOrCh}, ${2:duty});', isSnippet: true, detail: 'bool ledcWrite(pinOrCh, duty)', doc: 'Set LEDC PWM duty cycle', p: isEsp32 ? '04' : '16' },
      { label: 'ledcWriteTone', kindKey: 'Function', insertText: 'ledcWriteTone(${1:pinOrCh}, ${2:freq});', isSnippet: true, detail: 'double ledcWriteTone(pinOrCh, freq)', doc: 'Output square wave tone via LEDC', p: isEsp32 ? '06' : '18' },
      { label: 'ledcFade', kindKey: 'Function', insertText: 'ledcFade(${1:pinOrCh}, ${2:startDuty}, ${3:targetDuty}, ${4:fadeMs});', isSnippet: true, detail: 'bool ledcFade(pinOrCh, startDuty, targetDuty, fadeMs)', doc: 'Hardware PWM fade transition', p: isEsp32 ? '06' : '18' },
      { label: 'touchRead', kindKey: 'Function', insertText: 'touchRead(${1:T0})', isSnippet: true, detail: 'uint16_t touchRead(pin)', doc: 'Read ESP32 capacitive touch sensor value', p: isEsp32 ? '06' : '18' },
      { label: 'hallRead', kindKey: 'Function', insertText: 'hallRead()', isSnippet: true, detail: 'int hallRead()', doc: 'Read ESP32 internal Hall effect sensor', p: isEsp32 ? '08' : '20' },
      { label: 'temperatureRead', kindKey: 'Function', insertText: 'temperatureRead()', isSnippet: true, detail: 'float temperatureRead()', doc: 'Read ESP32 internal temperature sensor (°C)', p: isEsp32 ? '08' : '20' },
      { label: 'analogReadMilliVolts', kindKey: 'Function', insertText: 'analogReadMilliVolts(${1:pin})', isSnippet: true, detail: 'uint32_t analogReadMilliVolts(pin)', doc: 'Read calibrated ADC voltage in mV (ESP32)', p: isEsp32 ? '06' : '18' },
      { label: 'timerBegin', kindKey: 'Function', insertText: 'timerBegin(${1:1000000});', isSnippet: true, detail: 'hw_timer_t* timerBegin(freqHz)', doc: 'Initialize ESP32 hardware timer', p: isEsp32 ? '07' : '19' },
      { label: 'timerAttachInterrupt', kindKey: 'Function', insertText: 'timerAttachInterrupt(${1:timer}, &${2:onTimer});', isSnippet: true, detail: 'void timerAttachInterrupt(timer, fn)', doc: 'Attach interrupt callback to ESP32 hardware timer', p: isEsp32 ? '07' : '19' },
      { label: 'timerAlarm', kindKey: 'Function', insertText: 'timerAlarm(${1:timer}, ${2:1000000}, ${3:true}, ${4:0});', isSnippet: true, detail: 'void timerAlarm(timer, alarmVal, autoreload, reloadCount)', doc: 'Configure ESP32 hardware timer alarm period', p: isEsp32 ? '07' : '19' },
      { label: 'esp_timer_get_time', kindKey: 'Function', insertText: 'esp_timer_get_time()', isSnippet: true, detail: 'int64_t esp_timer_get_time()', doc: 'Microseconds since boot (ESP-IDF high-res timer)', p: isEsp32 ? '07' : '19' },
      { label: 'esp_sleep_enable_timer_wakeup', kindKey: 'Function', insertText: 'esp_sleep_enable_timer_wakeup(${1:1000000});', isSnippet: true, detail: 'esp_err_t esp_sleep_enable_timer_wakeup(time_in_us)', doc: 'Schedule RTC timer wakeup from deep/light sleep (microseconds)', p: isEsp32 ? '06' : '19' },
      { label: 'esp_sleep_enable_ext0_wakeup', kindKey: 'Function', insertText: 'esp_sleep_enable_ext0_wakeup(${1:GPIO_NUM_33}, ${2:1});', isSnippet: true, detail: 'esp_err_t esp_sleep_enable_ext0_wakeup(gpio_num, level)', doc: 'Enable EXT0 RTC pin wakeup from deep sleep', p: isEsp32 ? '07' : '20' },
      { label: 'esp_deep_sleep_start', kindKey: 'Function', insertText: 'esp_deep_sleep_start();', isSnippet: true, detail: 'void esp_deep_sleep_start()', doc: 'Enter ESP32 deep sleep mode (resets CPU on wakeup)', p: isEsp32 ? '06' : '19' },
      { label: 'esp_light_sleep_start', kindKey: 'Function', insertText: 'esp_light_sleep_start();', isSnippet: true, detail: 'esp_err_t esp_light_sleep_start()', doc: 'Enter ESP32 light sleep mode (resumes execution on wakeup)', p: isEsp32 ? '07' : '20' },
      { label: 'esp_sleep_get_wakeup_cause', kindKey: 'Function', insertText: 'esp_sleep_get_wakeup_cause()', isSnippet: true, detail: 'esp_sleep_wakeup_cause_t esp_sleep_get_wakeup_cause()', doc: 'Get reason ESP32 woke from deep sleep', p: isEsp32 ? '07' : '20' },
      { label: 'esp_now_init', kindKey: 'Function', insertText: 'esp_now_init()', isSnippet: true, detail: 'esp_err_t esp_now_init()', doc: 'Initialize ESP-NOW peer-to-peer wireless protocol', p: isEsp32 ? '08' : '20' },
      { label: 'esp_now_add_peer', kindKey: 'Function', insertText: 'esp_now_add_peer(&${1:peerInfo});', isSnippet: true, detail: 'esp_err_t esp_now_add_peer(peer)', doc: 'Register an ESP-NOW peer MAC address', p: isEsp32 ? '09' : '21' },
      { label: 'esp_now_send', kindKey: 'Function', insertText: 'esp_now_send(${1:macAddress}, (uint8_t *)&${2:data}, sizeof(${2:data}));', isSnippet: true, detail: 'esp_err_t esp_now_send(peer_addr, data, len)', doc: 'Send payload over ESP-NOW', p: isEsp32 ? '09' : '21' },
      { label: 'esp_restart', kindKey: 'Function', insertText: 'esp_restart();', isSnippet: true, detail: 'void esp_restart()', doc: 'Restart ESP32 via ESP-IDF', p: isEsp32 ? '08' : '20' },
      { label: 'xTaskCreate', kindKey: 'Function', insertText: 'xTaskCreate(${1:taskFn}, "${2:TaskName}", ${3:2048}, ${4:NULL}, ${5:1}, ${6:NULL});', isSnippet: true, detail: 'BaseType_t xTaskCreate(fn, name, stack, param, prio, handle)', doc: 'Create a FreeRTOS task', p: isEsp32 ? '08' : '21' },
      { label: 'xTaskCreatePinnedToCore', kindKey: 'Function', insertText: 'xTaskCreatePinnedToCore(${1:taskFn}, "${2:TaskName}", ${3:4096}, ${4:NULL}, ${5:1}, ${6:NULL}, ${7:1});', isSnippet: true, detail: 'BaseType_t xTaskCreatePinnedToCore(..., coreID)', doc: 'Create FreeRTOS task pinned to Core 0 or Core 1', p: isEsp32 ? '08' : '21' },
      { label: 'vTaskDelay', kindKey: 'Function', insertText: 'vTaskDelay(pdMS_TO_TICKS(${1:100}));', isSnippet: true, detail: 'void vTaskDelay(ticksToDelay)', doc: 'Yield current FreeRTOS task for given ticks', p: isEsp32 ? '08' : '21' },
      { label: 'pdMS_TO_TICKS', kindKey: 'Function', insertText: 'pdMS_TO_TICKS(${1:100})', isSnippet: true, detail: 'TickType_t pdMS_TO_TICKS(ms)', doc: 'Convert milliseconds to FreeRTOS ticks', p: isEsp32 ? '09' : '22' },
      { label: 'deserializeJson', kindKey: 'Function', insertText: 'deserializeJson(${1:doc}, ${2:jsonInput})', isSnippet: true, detail: 'DeserializationError deserializeJson(doc, input)', doc: 'Parse JSON text into an ArduinoJson JsonDocument', p: '10' },
      { label: 'serializeJson', kindKey: 'Function', insertText: 'serializeJson(${1:doc}, ${2:Serial});', isSnippet: true, detail: 'size_t serializeJson(doc, output)', doc: 'Serialize ArduinoJson document to Stream or String', p: '10' },
      { label: 'snprintf', kindKey: 'Function', insertText: 'snprintf(${1:buf}, sizeof(${1:buf}), "${2:%s}", ${3:arg});', isSnippet: true, detail: 'int snprintf(buf, size, fmt, ...)', doc: 'Format text safely into a char buffer', p: '10' },

      // Keywords & Types
      { label: 'void', kindKey: 'Keyword', insertText: 'void', detail: 'Type', doc: 'Empty / no return value type', p: '20' },
      { label: 'int', kindKey: 'Keyword', insertText: 'int', detail: 'Type (integer)', doc: 'Signed integer', p: '20' },
      { label: 'unsigned long', kindKey: 'Keyword', insertText: 'unsigned long', detail: 'Type (32-bit unsigned)', doc: 'Ideal for millis() / micros() timestamps', p: '20' },
      { label: 'float', kindKey: 'Keyword', insertText: 'float', detail: 'Type (floating-point)', doc: 'Single-precision floating point number', p: '20' },
      { label: 'double', kindKey: 'Keyword', insertText: 'double', detail: 'Type (double precision)', doc: 'Double-precision floating point number', p: '21' },
      { label: 'bool', kindKey: 'Keyword', insertText: 'bool', detail: 'Type (boolean)', doc: 'Boolean true or false', p: '20' },
      { label: 'boolean', kindKey: 'Keyword', insertText: 'boolean', detail: 'Arduino type (bool)', doc: 'Arduino alias for bool', p: '21' },
      { label: 'byte', kindKey: 'Keyword', insertText: 'byte', detail: 'Arduino type (uint8_t)', doc: 'Unsigned 8-bit number (0-255)', p: '21' },
      { label: 'char', kindKey: 'Keyword', insertText: 'char', detail: 'Type (8-bit character)', doc: 'Signed 8-bit character', p: '21' },
      { label: 'String', kindKey: 'Class', insertText: 'String', detail: 'Arduino String class', doc: 'Dynamic text string object', p: '18' },
      { label: 'uint8_t', kindKey: 'Keyword', insertText: 'uint8_t', detail: 'Type (0..255)', doc: 'Unsigned 8-bit fixed integer', p: '21' },
      { label: 'uint16_t', kindKey: 'Keyword', insertText: 'uint16_t', detail: 'Type (0..65535)', doc: 'Unsigned 16-bit fixed integer', p: '21' },
      { label: 'uint32_t', kindKey: 'Keyword', insertText: 'uint32_t', detail: 'Type (32-bit unsigned)', doc: 'Unsigned 32-bit fixed integer', p: '21' },
      { label: 'int32_t', kindKey: 'Keyword', insertText: 'int32_t', detail: 'Type (32-bit signed)', doc: 'Signed 32-bit fixed integer', p: '22' },
      { label: 'size_t', kindKey: 'Keyword', insertText: 'size_t', detail: 'Unsigned size type', doc: 'Size / byte count type', p: '22' },
      { label: 'const', kindKey: 'Keyword', insertText: 'const', detail: 'Qualifier', doc: 'Read-only constant declaration', p: '20' },
      { label: 'static', kindKey: 'Keyword', insertText: 'static', detail: 'Storage class', doc: 'Preserve variable value across function calls', p: '21' },
      { label: 'volatile', kindKey: 'Keyword', insertText: 'volatile', detail: 'Qualifier', doc: 'Prevent compiler optimization (required for ISR shared variables)', p: '22' },
      { label: 'RTC_DATA_ATTR', kindKey: 'Keyword', insertText: 'RTC_DATA_ATTR', detail: 'ESP32 attribute', doc: 'Keep variable in RTC memory across deep sleep cycles', p: isEsp32 ? '12' : '24' },
      { label: 'return', kindKey: 'Keyword', insertText: 'return', detail: 'Keyword', doc: 'Return from function', p: '20' },
      { label: 'sizeof', kindKey: 'Keyword', insertText: 'sizeof(${1:x})', isSnippet: true, detail: 'Operator', doc: 'Return size of type or variable in bytes', p: '22' },

      // Constants
      { label: 'HIGH', kindKey: 'Constant', insertText: 'HIGH', detail: 'Constant (1)', doc: 'Logic HIGH voltage level (5V / 3.3V)', p: '04' },
      { label: 'LOW', kindKey: 'Constant', insertText: 'LOW', detail: 'Constant (0)', doc: 'Logic LOW voltage level (0V / GND)', p: '04' },
      { label: 'INPUT', kindKey: 'Constant', insertText: 'INPUT', detail: 'Pin mode', doc: 'Configure pin as high-impedance digital input', p: '04' },
      { label: 'OUTPUT', kindKey: 'Constant', insertText: 'OUTPUT', detail: 'Pin mode', doc: 'Configure pin as digital output driver', p: '04' },
      { label: 'INPUT_PULLUP', kindKey: 'Constant', insertText: 'INPUT_PULLUP', detail: 'Pin mode', doc: 'Configure pin as input with internal pull-up resistor', p: '04' },
      { label: 'INPUT_PULLDOWN', kindKey: 'Constant', insertText: 'INPUT_PULLDOWN', detail: 'Pin mode (ESP32/Pico)', doc: 'Configure pin as input with internal pull-down resistor', p: '07' },
      { label: 'LED_BUILTIN', kindKey: 'Constant', insertText: 'LED_BUILTIN', detail: 'Board onboard LED pin', doc: 'Pin number of the onboard status LED', p: '04' },
      { label: 'RISING', kindKey: 'Constant', insertText: 'RISING', detail: 'Interrupt trigger', doc: 'Trigger interrupt on LOW -> HIGH transition', p: '10' },
      { label: 'FALLING', kindKey: 'Constant', insertText: 'FALLING', detail: 'Interrupt trigger', doc: 'Trigger interrupt on HIGH -> LOW transition', p: '10' },
      { label: 'CHANGE', kindKey: 'Constant', insertText: 'CHANGE', detail: 'Interrupt trigger', doc: 'Trigger interrupt on any pin level change', p: '10' },
      { label: 'PI', kindKey: 'Constant', insertText: 'PI', detail: '3.14159265', doc: 'Mathematical constant π', p: '15' },
      { label: 'WIFI_STA', kindKey: 'Constant', insertText: 'WIFI_STA', detail: 'Wi-Fi Station mode', doc: 'Connect ESP32/Pico as a Wi-Fi client', p: isEsp32 ? '09' : '19' },
      { label: 'WIFI_AP', kindKey: 'Constant', insertText: 'WIFI_AP', detail: 'Wi-Fi Access Point mode', doc: 'Host a soft-AP Wi-Fi network', p: isEsp32 ? '10' : '20' },
      { label: 'WIFI_AP_STA', kindKey: 'Constant', insertText: 'WIFI_AP_STA', detail: 'Wi-Fi AP + Station', doc: 'Dual AP and Station mode', p: isEsp32 ? '11' : '21' },
      { label: 'WL_CONNECTED', kindKey: 'Constant', insertText: 'WL_CONNECTED', detail: 'Constant (3)', doc: 'WiFi.status() value when connected', p: isEsp32 ? '09' : '19' },
      { label: 'SSD1306_SWITCHCAPVCC', kindKey: 'Constant', insertText: 'SSD1306_SWITCHCAPVCC', detail: 'OLED power mode', doc: 'Generate display voltage from 3.3V internally', p: '14' },
      { label: 'SSD1306_WHITE', kindKey: 'Constant', insertText: 'SSD1306_WHITE', detail: 'Color (1)', doc: 'OLED monochrome pixel ON', p: '14' },
      { label: 'SSD1306_BLACK', kindKey: 'Constant', insertText: 'SSD1306_BLACK', detail: 'Color (0)', doc: 'OLED monochrome pixel OFF', p: '14' },
      { label: 'DHT11', kindKey: 'Constant', insertText: 'DHT11', detail: 'Sensor model', doc: 'DHT11 temperature/humidity sensor type', p: '15' },
      { label: 'DHT22', kindKey: 'Constant', insertText: 'DHT22', detail: 'Sensor model', doc: 'DHT22 / AM2302 temperature/humidity sensor type', p: '15' },
      { label: 'MSBFIRST', kindKey: 'Constant', insertText: 'MSBFIRST', detail: 'Bit order', doc: 'Most Significant Bit first', p: '16' },
      { label: 'LSBFIRST', kindKey: 'Constant', insertText: 'LSBFIRST', detail: 'Bit order', doc: 'Least Significant Bit first', p: '16' },
      { label: 'HEX', kindKey: 'Constant', insertText: 'HEX', detail: 'Base 16', doc: 'Print number in hexadecimal format', p: '16' },
      { label: 'BIN', kindKey: 'Constant', insertText: 'BIN', detail: 'Base 2', doc: 'Print number in binary format', p: '16' },
      { label: 'true', kindKey: 'Keyword', insertText: 'true', detail: 'Boolean', doc: 'Logical true', p: '20' },
      { label: 'false', kindKey: 'Keyword', insertText: 'false', detail: 'Boolean', doc: 'Logical false', p: '20' },
      { label: 'NULL', kindKey: 'Constant', insertText: 'NULL', detail: 'Null pointer (0)', doc: 'Null pointer constant', p: '21' },
    ];

    if (isStm32) {
      base.push(
        { label: 'HAL_Init', kindKey: 'Function', insertText: 'HAL_Init();', isSnippet: true, detail: 'HAL_StatusTypeDef HAL_Init()', doc: 'Initialize STM32Cube HAL library', p: '01' },
        { label: 'HAL_Delay', kindKey: 'Function', insertText: 'HAL_Delay(${1:500});', isSnippet: true, detail: 'void HAL_Delay(uint32_t Delay)', doc: 'Delay in milliseconds using SysTick', p: '01' },
        { label: 'HAL_GetTick', kindKey: 'Function', insertText: 'HAL_GetTick()', isSnippet: true, detail: 'uint32_t HAL_GetTick()', doc: 'Current SysTick tick value in milliseconds', p: '02' },
        { label: 'HAL_GPIO_WritePin', kindKey: 'Function', insertText: 'HAL_GPIO_WritePin(${1:GPIOI}, ${2:GPIO_PIN_1}, ${3:GPIO_PIN_SET});', isSnippet: true, detail: 'void HAL_GPIO_WritePin(GPIOx, GPIO_Pin, PinState)', doc: 'Set or reset an STM32 GPIO pin', p: '01' },
        { label: 'HAL_GPIO_ReadPin', kindKey: 'Function', insertText: 'HAL_GPIO_ReadPin(${1:GPIOI}, ${2:GPIO_PIN_11})', isSnippet: true, detail: 'GPIO_PinState HAL_GPIO_ReadPin(GPIOx, GPIO_Pin)', doc: 'Read input state of an STM32 GPIO pin', p: '01' },
        { label: 'HAL_GPIO_TogglePin', kindKey: 'Function', insertText: 'HAL_GPIO_TogglePin(${1:GPIOI}, ${2:GPIO_PIN_1});', isSnippet: true, detail: 'void HAL_GPIO_TogglePin(GPIOx, GPIO_Pin)', doc: 'Toggle output state of an STM32 GPIO pin', p: '01' },
        { label: 'HAL_GPIO_Init', kindKey: 'Function', insertText: 'HAL_GPIO_Init(${1:GPIOI}, &${2:GPIO_InitStruct});', isSnippet: true, detail: 'void HAL_GPIO_Init(GPIOx, GPIO_Init)', doc: 'Initialize GPIO pins according to GPIO_InitTypeDef', p: '02' },
        { label: 'HAL_UART_Transmit', kindKey: 'Function', insertText: 'HAL_UART_Transmit(&${1:huart1}, ${2:data}, ${3:len}, ${4:HAL_MAX_DELAY});', isSnippet: true, detail: 'HAL_StatusTypeDef HAL_UART_Transmit(huart, pData, Size, Timeout)', doc: 'Transmit data over STM32 UART', p: '02' },
        { label: 'HAL_UART_Receive', kindKey: 'Function', insertText: 'HAL_UART_Receive(&${1:huart1}, ${2:rxBuf}, ${3:len}, ${4:100});', isSnippet: true, detail: 'HAL_StatusTypeDef HAL_UART_Receive(huart, pData, Size, Timeout)', doc: 'Receive data over STM32 UART', p: '02' },
        { label: 'GPIO_PIN_SET', kindKey: 'Constant', insertText: 'GPIO_PIN_SET', detail: '1 (HIGH)', doc: 'STM32 HAL pin high state', p: '02' },
        { label: 'GPIO_PIN_RESET', kindKey: 'Constant', insertText: 'GPIO_PIN_RESET', detail: '0 (LOW)', doc: 'STM32 HAL pin low state', p: '02' },
      );
    }

    // Board-specific analog & digital pins
    const analogCount = board === 'arduino_mega' ? 16 : board === 'arduino_nano' ? 8 : 6;
    for (let i = 0; i < analogCount; i++) {
      base.push({ label: `A${i}`, kindKey: 'Constant', insertText: `A${i}`, detail: `Analog pin A${i}`, doc: `Analog input channel A${i}`, p: '14' });
    }
    if (board === 'arduino_mega') {
      ['Serial1', 'Serial2', 'Serial3'].forEach(s => {
        base.push({ label: s, kindKey: 'Module', insertText: s, detail: 'HardwareSerial', doc: `Hardware UART port ${s}`, p: '06' });
      });
    }

    return base;
  },

  _provideArduinoCompletions(model, position) {
    const textUntilPosition = model.getValueInRange({
      startLineNumber: position.lineNumber,
      startColumn: 1,
      endLineNumber: position.lineNumber,
      endColumn: position.column,
    });
    const word = model.getWordUntilPosition(position);
    const range = {
      startLineNumber: position.lineNumber,
      endLineNumber: position.lineNumber,
      startColumn: word.startColumn,
      endColumn: word.endColumn,
    };
    const fullCode = typeof model.getValue === 'function' ? model.getValue() : '';

    // 1. #include <...> or #include "..." context
    const incMatch = textUntilPosition.match(/^\s*#\s*include\s*([<"])([^>"]*)$/);
    if (incMatch) {
      const openQuote = incMatch[1];
      const closeQuote = openQuote === '<' ? '>' : '"';
      const typed = incMatch[2] || '';
      const incRange = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: position.column - typed.length,
        endColumn: position.column,
      };
      const headers = this._getIncludeHeaders();
      return {
        suggestions: headers.map((h, idx) => {
          const clean = h.replace(/^[<"]|[>"]$/g, '');
          return {
            label: h,
            filterText: clean,
            kind: this._getCompletionKind('File'),
            insertText: clean + closeQuote,
            detail: 'Library Header',
            documentation: `Include ${h}`,
            sortText: `00_${String(idx).padStart(3, '0')}_${clean}`,
            range: incRange,
          };
        }),
      };
    }

    // 2. Member completion: obj. , obj.partial , ptr->partial , gps.location.partial
    const memberMatch = textUntilPosition.match(/([A-Za-z_]\w*(?:\([^)]*\))?(?:\.[A-Za-z_]\w*(?:\([^)]*\))?)*)\s*(?:\.|->)\s*(\w*)$/);
    if (memberMatch) {
      const targetExpr = memberMatch[1];
      const memberPrefix = memberMatch[2] || '';
      const memberRange = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: position.column - memberPrefix.length,
        endColumn: position.column,
      };
      const varType = this._detectVarType(fullCode, targetExpr);
      if (varType) {
        const methods = this._getInstanceMethods(varType, fullCode);
        if (methods && methods.length) {
          return {
            suggestions: methods.map((m, idx) => ({
              label: m.name,
              kind: this._getCompletionKind(m.isField ? 'Field' : 'Method'),
              insertTextRules: 4,
              insertText: m.snippet || `${m.name}($1)`,
              detail: m.detail || `${varType}.${m.name}`,
              documentation: m.doc || '',
              sortText: `00_${String(idx).padStart(3, '0')}_${m.name}`,
              range: memberRange,
            })),
          };
        }
      }
      return { suggestions: [] };
    }

    const suggestions = [];
    const seenLabels = new Set();
    const pushItem = (item) => {
      if (!item || !item.label || seenLabels.has(item.label)) return;
      seenLabels.add(item.label);
      const entry = {
        label: item.label,
        kind: this._getCompletionKind(item.kindKey || 'Function'),
        insertText: item.insertText || item.label,
        detail: item.detail || '',
        documentation: item.doc || item.documentation || '',
        sortText: `${item.p || item.sortPriority || '10'}_${item.label}`,
        range,
      };
      if (item.isSnippet || /\$\{\d+|\$\d/.test(entry.insertText)) {
        entry.insertTextRules = 4;
      }
      suggestions.push(entry);
    };

    // 3. Function-argument context awareness (boost relevant constants & wired circuit pins!)
    if (/\bpinMode\s*\([^,)]*,\s*\w*$/.test(textUntilPosition)) {
      ['OUTPUT', 'INPUT', 'INPUT_PULLUP', 'INPUT_PULLDOWN'].forEach((c, i) => {
        pushItem({ label: c, kindKey: 'Constant', insertText: c, detail: 'Recommended pinMode', doc: `Set pin mode to ${c}`, p: `00_${i}` });
      });
    } else if (/\bdigitalWrite\s*\([^,)]*,\s*\w*$/.test(textUntilPosition)) {
      ['HIGH', 'LOW'].forEach((c, i) => {
        pushItem({ label: c, kindKey: 'Constant', insertText: c, detail: 'Logic level', doc: `Write ${c} to pin`, p: `00_${i}` });
      });
    } else if (/\battachInterrupt\s*\([^)]*,\s*[^,)]*,\s*\w*$/.test(textUntilPosition)) {
      ['RISING', 'FALLING', 'CHANGE', 'LOW', 'HIGH'].forEach((c, i) => {
        pushItem({ label: c, kindKey: 'Constant', insertText: c, detail: 'Interrupt mode', doc: `Trigger interrupt on ${c}`, p: `00_${i}` });
      });
    } else if (/\bWiFi\.mode\s*\(\s*\w*$/.test(textUntilPosition)) {
      ['WIFI_STA', 'WIFI_AP', 'WIFI_AP_STA'].forEach((c, i) => {
        pushItem({ label: c, kindKey: 'Constant', insertText: c, detail: 'Wi-Fi mode', doc: `Configure WiFi as ${c}`, p: `00_${i}` });
      });
    } else if (/\bSerial\d*\.begin\s*\(\s*\d*$/.test(textUntilPosition)) {
      ['115200', '9600', '57600', '38400', '230400'].forEach((b, i) => {
        pushItem({ label: b, kindKey: 'Constant', insertText: b, detail: `${b} baud`, doc: `Standard serial baud rate ${b} bps`, p: `00_${i}` });
      });
    }

    // Connected pins from CircuitCanvas (boosted inside pin calls, always helpful everywhere)
    const inPinArg = /\b(?:pinMode|digitalWrite|digitalRead|analogRead|analogWrite|tone|noTone|pulseIn|ledcAttach|ledcAttachPin)\s*\(\s*\w*$/.test(textUntilPosition);
    const connectedPins = this._getConnectedCircuitPins();
    for (const cp of connectedPins) {
      pushItem({
        label: cp.pin,
        kindKey: 'Constant',
        insertText: cp.pin,
        detail: `Wired: ${cp.connectedTo}`,
        doc: `Pin ${cp.pin} connected on canvas to ${cp.connectedTo}`,
        p: inPinArg ? '00' : '07',
      });
    }

    // 4. User-defined variables, functions, macros, structs across project files
    const userSymbols = this._extractCodeSymbols(fullCode);
    for (const sym of userSymbols) pushItem(sym);

    // 5. Core Arduino + Board-aware APIs, keywords, snippets, constants
    const board = this._getBoardType();
    for (const item of this._buildCoreArduinoItems(board)) pushItem(item);

    // 6. Dynamic library classes & #include hints from window.ArduinoLibs
    if (window.ArduinoLibs) {
      for (const [libName, lib] of Object.entries(window.ArduinoLibs)) {
        if (Array.isArray(lib?.classes)) {
          for (const cls of lib.classes) {
            pushItem({
              label: cls,
              kindKey: 'Class',
              insertText: `${cls} \${1:obj}` + (lib.constructor ? '($2);' : ';'),
              isSnippet: true,
              detail: `${libName} class`,
              doc: `Construct a ${cls} instance (${libName} library)`,
              p: '13',
            });
          }
        }
        if (Array.isArray(lib?.includes)) {
          for (const inc of lib.includes) {
            pushItem({
              label: `#include ${inc}`,
              kindKey: 'Snippet',
              insertText: `#include ${inc}`,
              detail: `${libName} header`,
              doc: `Include ${libName} library header`,
              p: '17',
            });
          }
        }
      }
    }

    return { suggestions };
  },

  _getSignatureTable() {
    return {
      pinMode: { label: 'pinMode(uint8_t pin, uint8_t mode)', doc: 'Configure a digital pin as INPUT, OUTPUT, INPUT_PULLUP, or INPUT_PULLDOWN', params: [{ label: 'pin', doc: 'Board pin number (e.g. 13, A0, LED_BUILTIN)' }, { label: 'mode', doc: 'OUTPUT, INPUT, INPUT_PULLUP, or INPUT_PULLDOWN' }] },
      digitalWrite: { label: 'digitalWrite(uint8_t pin, uint8_t val)', doc: 'Write HIGH or LOW to a digital output pin', params: [{ label: 'pin', doc: 'Output pin number' }, { label: 'val', doc: 'HIGH (1) or LOW (0)' }] },
      digitalRead: { label: 'digitalRead(uint8_t pin)', doc: 'Read digital state (HIGH or LOW)', params: [{ label: 'pin', doc: 'Input pin number' }] },
      analogWrite: { label: 'analogWrite(uint8_t pin, int value)', doc: 'Write a PWM duty cycle to a pin', params: [{ label: 'pin', doc: 'PWM-capable pin number' }, { label: 'value', doc: 'Duty cycle (0 to 255)' }] },
      analogRead: { label: 'analogRead(uint8_t pin)', doc: 'Read analog ADC value from a pin', params: [{ label: 'pin', doc: 'Analog pin (e.g. A0)' }] },
      delay: { label: 'delay(unsigned long ms)', doc: 'Pause execution for ms milliseconds', params: [{ label: 'ms', doc: 'Duration in milliseconds' }] },
      delayMicroseconds: { label: 'delayMicroseconds(unsigned int us)', doc: 'Pause execution for us microseconds', params: [{ label: 'us', doc: 'Duration in microseconds' }] },
      tone: { label: 'tone(uint8_t pin, unsigned int freq, unsigned long duration)', doc: 'Play a square-wave tone on a buzzer/speaker pin', params: [{ label: 'pin', doc: 'Output pin' }, { label: 'freq', doc: 'Frequency in Hz' }, { label: 'duration', doc: 'Optional duration in ms' }] },
      pulseIn: { label: 'pulseIn(uint8_t pin, uint8_t state, unsigned long timeout)', doc: 'Measure pulse width in microseconds', params: [{ label: 'pin', doc: 'Input pin' }, { label: 'state', doc: 'HIGH or LOW' }, { label: 'timeout', doc: 'Timeout in microseconds' }] },
      map: { label: 'map(long value, long fromLow, long fromHigh, long toLow, long toHigh)', doc: 'Linearly re-map value from one range to another', params: [{ label: 'value', doc: 'Input number' }, { label: 'fromLow', doc: 'Source lower bound' }, { label: 'fromHigh', doc: 'Source upper bound' }, { label: 'toLow', doc: 'Target lower bound' }, { label: 'toHigh', doc: 'Target upper bound' }] },
      constrain: { label: 'constrain(x, min, max)', doc: 'Clamp value x within [min, max]', params: [{ label: 'x', doc: 'Input value' }, { label: 'min', doc: 'Lower limit' }, { label: 'max', doc: 'Upper limit' }] },
      attachInterrupt: { label: 'attachInterrupt(int interrupt, void (*ISR)(void), int mode)', doc: 'Attach interrupt handler to a pin', params: [{ label: 'interrupt', doc: 'Use digitalPinToInterrupt(pin)' }, { label: 'ISR', doc: 'Callback function name' }, { label: 'mode', doc: 'RISING, FALLING, or CHANGE' }] },
      ledcSetup: { label: 'ledcSetup(uint8_t chan, double freq, uint8_t bit_num)', doc: 'Configure ESP32 LEDC PWM channel', params: [{ label: 'chan', doc: 'Channel 0-15' }, { label: 'freq', doc: 'PWM frequency in Hz' }, { label: 'bit_num', doc: 'Resolution in bits (1-16)' }] },
      ledcAttach: { label: 'ledcAttach(uint8_t pin, uint32_t freq, uint8_t resolution)', doc: 'Attach pin directly to ESP32 LEDC PWM', params: [{ label: 'pin', doc: 'GPIO pin' }, { label: 'freq', doc: 'PWM frequency in Hz' }, { label: 'resolution', doc: 'Resolution in bits (1-16)' }] },
      ledcWrite: { label: 'ledcWrite(uint8_t pinOrChan, uint32_t duty)', doc: 'Write LEDC PWM duty cycle', params: [{ label: 'pinOrChan', doc: 'Pin (v3) or Channel (v2)' }, { label: 'duty', doc: 'Duty cycle value' }] },
      xTaskCreatePinnedToCore: { label: 'xTaskCreatePinnedToCore(fn, name, stackSize, param, priority, handle, core)', doc: 'Spawn a FreeRTOS task pinned to Core 0 or 1', params: [{ label: 'fn', doc: 'Task function pointer' }, { label: 'name', doc: 'Human-readable name' }, { label: 'stackSize', doc: 'Stack bytes (e.g. 4096)' }, { label: 'param', doc: 'Task argument (or NULL)' }, { label: 'priority', doc: 'Task priority (1+)' }, { label: 'handle', doc: 'Optional TaskHandle_t*' }, { label: 'core', doc: 'CPU core (0 or 1)' }] },
    };
  },

  _provideArduinoSignatureHelp(model, position) {
    const textUntil = model.getValueInRange({
      startLineNumber: Math.max(1, position.lineNumber - 2),
      startColumn: 1,
      endLineNumber: position.lineNumber,
      endColumn: position.column,
    });

    // Walk backward to find unmatched '(' and count top-level commas
    let depth = 0;
    let activeParam = 0;
    let openIdx = -1;
    for (let i = textUntil.length - 1; i >= 0; i--) {
      const ch = textUntil[i];
      if (ch === ')' || ch === ']') depth++;
      else if (ch === '(' || ch === '[') {
        if (depth === 0 && ch === '(') {
          openIdx = i;
          break;
        }
        depth = Math.max(0, depth - 1);
      } else if (ch === ',' && depth === 0) {
        activeParam++;
      }
    }
    if (openIdx < 0) return null;

    const beforeParen = textUntil.slice(0, openIdx).trimEnd();
    const memberCall = beforeParen.match(/([A-Za-z_]\w*)\s*(?:\.|->)\s*([A-Za-z_]\w*)$/);
    const fullCode = typeof model.getValue === 'function' ? model.getValue() : '';
    let sig = null;

    if (memberCall) {
      const varType = this._detectVarType(fullCode, memberCall[1]);
      const methods = varType ? this._getInstanceMethods(varType, fullCode) : null;
      const m = methods?.find(item => item.name === memberCall[2]);
      if (m) {
        const cleanSnippet = (m.snippet || `${m.name}()`).replace(/\$\{\d+:([^}]+)\}/g, '$1').replace(/\$\d+/g, '');
        const inner = cleanSnippet.match(/\(([^)]*)\)/)?.[1] || '';
        const params = inner ? inner.split(',').map(p => ({ label: p.trim(), doc: '' })) : [];
        sig = {
          label: `${varType}.${cleanSnippet}`,
          doc: m.doc || '',
          params,
        };
      }
    } else {
      const fnMatch = beforeParen.match(/([A-Za-z_]\w*)$/);
      if (fnMatch) {
        sig = this._getSignatureTable()[fnMatch[1]] || null;
      }
    }

    if (!sig) return null;
    return {
      value: {
        signatures: [{
          label: sig.label,
          documentation: sig.doc,
          parameters: (sig.params || []).map(p => ({ label: p.label, documentation: p.doc })),
        }],
        activeSignature: 0,
        activeParameter: Math.min(activeParam, Math.max(0, (sig.params?.length || 1) - 1)),
      },
      dispose() {},
    };
  },

  _providePythonCompletions(model, position) {
    const word = model.getWordUntilPosition(position);
    const range = {
      startLineNumber: position.lineNumber,
      endLineNumber: position.lineNumber,
      startColumn: word.startColumn,
      endColumn: word.endColumn,
    };
    const textUntil = model.getValueInRange({
      startLineNumber: position.lineNumber,
      startColumn: 1,
      endLineNumber: position.lineNumber,
      endColumn: position.column,
    });
    const code = typeof model.getValue === 'function' ? model.getValue() : '';
    const suggestions = [];

    // Dot completions in MicroPython
    const dotMatch = textUntil.match(/([A-Za-z_]\w*)\.\w*$/);
    if (dotMatch) {
      const target = dotMatch[1];
      const pyMethods = {
        time: [
          { label: 'sleep', insertText: 'sleep(${1:0.5})', doc: 'Sleep for seconds' },
          { label: 'sleep_ms', insertText: 'sleep_ms(${1:500})', doc: 'Sleep for milliseconds' },
          { label: 'sleep_us', insertText: 'sleep_us(${1:100})', doc: 'Sleep for microseconds' },
          { label: 'ticks_ms', insertText: 'ticks_ms()', doc: 'Current millisecond tick counter' },
          { label: 'ticks_diff', insertText: 'ticks_diff(${1:t1}, ${2:t0})', doc: 'Compute signed tick difference' },
        ],
        utime: [
          { label: 'sleep', insertText: 'sleep(${1:0.5})', doc: 'Sleep for seconds' },
          { label: 'sleep_ms', insertText: 'sleep_ms(${1:500})', doc: 'Sleep for milliseconds' },
          { label: 'ticks_ms', insertText: 'ticks_ms()', doc: 'Millisecond tick counter' },
        ],
        machine: [
          { label: 'Pin', insertText: 'Pin(${1:25}, Pin.${2:OUT})', doc: 'GPIO Pin object' },
          { label: 'PWM', insertText: 'PWM(Pin(${1:15}), freq=${2:1000})', doc: 'Hardware PWM controller' },
          { label: 'ADC', insertText: 'ADC(Pin(${1:26}))', doc: 'Analog-to-Digital Converter' },
          { label: 'I2C', insertText: 'I2C(${1:0}, scl=Pin(${2:5}), sda=Pin(${3:4}))', doc: 'Hardware/Soft I2C bus' },
          { label: 'SPI', insertText: 'SPI(${1:0}, baudrate=${2:1000000})', doc: 'SPI bus controller' },
          { label: 'UART', insertText: 'UART(${1:0}, baudrate=${2:115200})', doc: 'Hardware UART port' },
          { label: 'Timer', insertText: 'Timer(${1:-1})', doc: 'Hardware timer' },
        ],
        Pin: [
          { label: 'OUT', insertText: 'OUT', doc: 'Digital output direction' },
          { label: 'IN', insertText: 'IN', doc: 'Digital input direction' },
          { label: 'PULL_UP', insertText: 'PULL_UP', doc: 'Internal pull-up resistor' },
          { label: 'PULL_DOWN', insertText: 'PULL_DOWN', doc: 'Internal pull-down resistor' },
          { label: 'IRQ_RISING', insertText: 'IRQ_RISING', doc: 'Interrupt on rising edge' },
          { label: 'IRQ_FALLING', insertText: 'IRQ_FALLING', doc: 'Interrupt on falling edge' },
        ],
      };

      // Also check instance variables like led = Pin(...), pwm = PWM(...), adc = ADC(...)
      const varEsc = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const assignM = code.match(new RegExp(`\\b${varEsc}\\s*=\\s*(?:machine\\.)?(Pin|PWM|ADC|I2C|SPI|UART|NeoPixel)\\b`));
      const instanceMethods = {
        Pin: [
          { label: 'value', insertText: 'value(${1})', doc: 'Get or set pin logic level (0 or 1)' },
          { label: 'on', insertText: 'on()', doc: 'Drive pin HIGH (1)' },
          { label: 'off', insertText: 'off()', doc: 'Drive pin LOW (0)' },
          { label: 'toggle', insertText: 'toggle()', doc: 'Invert current pin state' },
          { label: 'irq', insertText: 'irq(trigger=Pin.${1:IRQ_RISING}, handler=${2:callback})', doc: 'Attach interrupt handler' },
        ],
        PWM: [
          { label: 'freq', insertText: 'freq(${1:1000})', doc: 'Set PWM frequency in Hz' },
          { label: 'duty_u16', insertText: 'duty_u16(${1:32768})', doc: 'Set 16-bit duty cycle (0-65535)' },
          { label: 'deinit', insertText: 'deinit()', doc: 'Stop PWM output' },
        ],
        ADC: [
          { label: 'read_u16', insertText: 'read_u16()', doc: 'Read unsigned 16-bit ADC value (0-65535)' },
        ],
        I2C: [
          { label: 'scan', insertText: 'scan()', doc: 'Scan I2C bus and return found addresses' },
          { label: 'writeto', insertText: 'writeto(${1:addr}, ${2:buf})', doc: 'Write bytes to I2C address' },
          { label: 'readfrom', insertText: 'readfrom(${1:addr}, ${2:nbytes})', doc: 'Read bytes from I2C address' },
        ],
        UART: [
          { label: 'write', insertText: 'write(${1:data})', doc: 'Write bytes/string to UART' },
          { label: 'read', insertText: 'read(${1:nbytes})', doc: 'Read bytes from UART' },
          { label: 'any', insertText: 'any()', doc: 'Check characters waiting in RX buffer' },
        ],
        NeoPixel: [
          { label: 'fill', insertText: 'fill((${1:255}, ${2:0}, ${3:0}))', doc: 'Set all pixels to RGB tuple' },
          { label: 'write', insertText: 'write()', doc: 'Push RGB buffer to NeoPixel strip' },
        ],
      };

      const list = pyMethods[target] || (assignM && instanceMethods[assignM[1]]);
      if (list) {
        return {
          suggestions: list.map(m => ({
            label: m.label,
            kind: this._getCompletionKind('Method'),
            insertText: m.insertText,
            insertTextRules: m.insertText.includes('$') ? 4 : undefined,
            documentation: m.doc,
            range,
          })),
        };
      }
    }

    const basePy = [
      { label: 'from machine import Pin', kindKey: 'Snippet', insertText: 'from machine import Pin\n' },
      { label: 'from machine import Pin, PWM', kindKey: 'Snippet', insertText: 'from machine import Pin, PWM\n' },
      { label: 'from machine import Pin, ADC', kindKey: 'Snippet', insertText: 'from machine import Pin, ADC\n' },
      { label: 'import time', kindKey: 'Snippet', insertText: 'import time\n' },
      { label: 'Pin', kindKey: 'Class', insertText: 'Pin(${1:25}, Pin.${2:OUT})', doc: 'MicroPython GPIO Pin' },
      { label: 'PWM', kindKey: 'Class', insertText: 'PWM(Pin(${1:15}), freq=${2:1000})', doc: 'MicroPython PWM output' },
      { label: 'ADC', kindKey: 'Class', insertText: 'ADC(Pin(${1:26}))', doc: 'MicroPython ADC input' },
      { label: 'time.sleep', kindKey: 'Function', insertText: 'time.sleep(${1:0.5})', doc: 'Sleep for seconds' },
      { label: 'time.sleep_ms', kindKey: 'Function', insertText: 'time.sleep_ms(${1:500})', doc: 'Sleep for milliseconds' },
      { label: 'time.ticks_ms', kindKey: 'Function', insertText: 'time.ticks_ms()', doc: 'Current millisecond tick' },
      { label: 'print', kindKey: 'Function', insertText: 'print(${1})', doc: 'Print to Serial Monitor' },
      { label: 'while True', kindKey: 'Snippet', insertText: 'while True:\n    ${1:pass}', doc: 'Infinite main loop' },
      { label: 'def', kindKey: 'Snippet', insertText: 'def ${1:func_name}(${2}):\n    ${3:pass}', doc: 'Define a Python function' },
      { label: 'for', kindKey: 'Snippet', insertText: 'for ${1:i} in range(${2:10}):\n    ${3:pass}', doc: 'Range loop' },
      { label: 'if', kindKey: 'Snippet', insertText: 'if ${1:condition}:\n    ${2:pass}', doc: 'Conditional block' },
      { label: 'try', kindKey: 'Snippet', insertText: 'try:\n    ${1}\nexcept Exception as e:\n    ${2:print(e)}', doc: 'Exception handling block' },
    ];
    for (const item of basePy) {
      suggestions.push({
        label: item.label,
        kind: this._getCompletionKind(item.kindKey),
        insertText: item.insertText,
        insertTextRules: item.insertText.includes('$') ? 4 : undefined,
        documentation: item.doc || '',
        range,
      });
    }

    // Extract Python defs & variables from active code
    const pyDefRe = /^[ \t]*def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/gm;
    let m;
    while ((m = pyDefRe.exec(code)) !== null) {
      suggestions.push({
        label: m[1],
        kind: this._getCompletionKind('Function'),
        insertText: `${m[1]}(${m[2] ? '${1}' : ''})`,
        insertTextRules: 4,
        documentation: `Function def ${m[1]}(${m[2]})`,
        range,
      });
    }
    const pyVarRe = /^[ \t]*([A-Za-z_]\w*)\s*=/gm;
    const seenPy = new Set();
    while ((m = pyVarRe.exec(code)) !== null) {
      if (!seenPy.has(m[1])) {
        seenPy.add(m[1]);
        suggestions.push({
          label: m[1],
          kind: this._getCompletionKind('Variable'),
          insertText: m[1],
          documentation: 'Local Python variable',
          range,
        });
      }
    }

    return { suggestions };
  },

  _provideAsmCompletions(model, position) {
    const word = model.getWordUntilPosition(position);
    const range = {
      startLineNumber: position.lineNumber,
      endLineNumber: position.lineNumber,
      startColumn: word.startColumn,
      endColumn: word.endColumn,
    };
    const board = this._getBoardType();
    const is8051 = board === 'intel_8051';
    const mnemonics = is8051 ? [
      ['MOV', 'MOV ${1:A}, ${2:#00H}', 'Move byte data'],
      ['MVI', 'MOV ${1:A}, #${2:00H}', 'Load immediate (8051 MOV)'],
      ['SETB', 'SETB ${1:P1.7}', 'Set bit HIGH'],
      ['CLR', 'CLR ${1:P1.7}', 'Clear bit LOW / clear A'],
      ['CPL', 'CPL ${1:P1.7}', 'Complement bit or Accumulator'],
      ['INC', 'INC ${1:A}', 'Increment register/direct'],
      ['DEC', 'DEC ${1:A}', 'Decrement register/direct'],
      ['ADD', 'ADD A, ${1:R0}', 'Add operand to Accumulator'],
      ['SUBB', 'SUBB A, ${1:R0}', 'Subtract with borrow'],
      ['ANL', 'ANL ${1:A}, ${2:#0FH}', 'Bitwise AND'],
      ['ORL', 'ORL ${1:A}, ${2:#0FH}', 'Bitwise OR'],
      ['XRL', 'XRL ${1:A}, ${2:#0FFH}', 'Bitwise XOR'],
      ['SJMP', 'SJMP ${1:LOOP}', 'Short relative jump'],
      ['AJMP', 'AJMP ${1:LABEL}', 'Absolute jump (2KB page)'],
      ['LJMP', 'LJMP ${1:LABEL}', 'Long 16-bit jump'],
      ['ACALL', 'ACALL ${1:SUB}', 'Absolute subroutine call'],
      ['LCALL', 'LCALL ${1:SUB}', 'Long subroutine call'],
      ['RET', 'RET', 'Return from subroutine'],
      ['RETI', 'RETI', 'Return from interrupt'],
      ['DJNZ', 'DJNZ ${1:R2}, ${2:LOOP}', 'Decrement and jump if not zero'],
      ['CJNE', 'CJNE ${1:A}, ${2:#00H}, ${3:LABEL}', 'Compare and jump if not equal'],
      ['JNZ', 'JNZ ${1:LABEL}', 'Jump if Accumulator != 0'],
      ['JZ', 'JZ ${1:LABEL}', 'Jump if Accumulator == 0'],
      ['JB', 'JB ${1:P1.0}, ${2:LABEL}', 'Jump if bit set'],
      ['JNB', 'JNB ${1:P1.0}, ${2:LABEL}', 'Jump if bit clear'],
      ['ORG', 'ORG ${1:0000H}', 'Set origin address'],
      ['EQU', 'EQU ${1:VALUE}', 'Define constant symbol'],
      ['DB', 'DB ${1:00H}', 'Define byte table'],
      ['END', 'END', 'End of assembly source'],
    ] : [
      ['MVI', 'MVI ${1:A}, ${2:00H}', 'Move immediate 8-bit value to register'],
      ['MOV', 'MOV ${1:A}, ${2:B}', 'Copy register to register'],
      ['LXI', 'LXI ${1:H}, ${2:2000H}', 'Load 16-bit immediate to register pair'],
      ['LDA', 'LDA ${1:2000H}', 'Load Accumulator direct from memory'],
      ['STA', 'STA ${1:2000H}', 'Store Accumulator direct to memory'],
      ['ADD', 'ADD ${1:B}', 'Add register to Accumulator'],
      ['ADI', 'ADI ${1:01H}', 'Add immediate to Accumulator'],
      ['SUB', 'SUB ${1:B}', 'Subtract register from Accumulator'],
      ['SUI', 'SUI ${1:01H}', 'Subtract immediate from Accumulator'],
      ['INR', 'INR ${1:A}', 'Increment register'],
      ['DCR', 'DCR ${1:C}', 'Decrement register'],
      ['INX', 'INX ${1:H}', 'Increment 16-bit register pair'],
      ['DCX', 'DCX ${1:H}', 'Decrement 16-bit register pair'],
      ['ANA', 'ANA ${1:B}', 'Logical AND with Accumulator'],
      ['ORA', 'ORA ${1:B}', 'Logical OR with Accumulator'],
      ['XRA', 'XRA ${1:A}', 'Logical XOR with Accumulator'],
      ['CMP', 'CMP ${1:B}', 'Compare register with Accumulator'],
      ['CPI', 'CPI ${1:00H}', 'Compare immediate with Accumulator'],
      ['JMP', 'JMP ${1:LOOP}', 'Unconditional jump'],
      ['JZ', 'JZ ${1:LABEL}', 'Jump if Zero flag set'],
      ['JNZ', 'JNZ ${1:LABEL}', 'Jump if Zero flag clear'],
      ['JC', 'JC ${1:LABEL}', 'Jump if Carry flag set'],
      ['JNC', 'JNC ${1:LABEL}', 'Jump if Carry flag clear'],
      ['CALL', 'CALL ${1:SUB}', 'Call subroutine'],
      ['RET', 'RET', 'Return from subroutine'],
      ['OUT', 'OUT ${1:01H}', 'Write Accumulator to I/O port'],
      ['IN', 'IN ${1:00H}', 'Read I/O port into Accumulator'],
      ['PUSH', 'PUSH ${1:H}', 'Push register pair onto stack'],
      ['POP', 'POP ${1:H}', 'Pop register pair from stack'],
      ['HLT', 'HLT', 'Halt CPU execution'],
      ['NOP', 'NOP', 'No operation'],
      ['ORG', 'ORG ${1:0000H}', 'Set program origin address'],
      ['DB', 'DB ${1:00H}', 'Define byte data'],
      ['END', 'END', 'End of assembly program'],
    ];

    const suggestions = mnemonics.map(([label, snippet, doc]) => ({
      label,
      kind: this._getCompletionKind('Keyword'),
      insertText: snippet,
      insertTextRules: snippet.includes('$') ? 4 : undefined,
      detail: 'ASM Instruction',
      documentation: doc,
      range,
    }));

    // Add labels defined in current ASM file
    const code = typeof model.getValue === 'function' ? model.getValue() : '';
    const labelRe = /^[ \t]*([A-Za-z_]\w*)\s*:/gm;
    let m;
    while ((m = labelRe.exec(code)) !== null) {
      suggestions.push({
        label: m[1],
        kind: this._getCompletionKind('Reference'),
        insertText: m[1],
        detail: 'ASM Label',
        documentation: `Jump/call target label ${m[1]}`,
        range,
      });
    }

    return { suggestions };
  },

  /**
   * Get instance methods / fields for a library class type or user struct.
   * Returns an array of { name, snippet, detail, doc, isField? } objects, or null.
   */
  _getInstanceMethods(typeName, code = '') {
    if (code) {
      const userStructs = this._extractUserStructs(this._getMergedProjectCode(code));
      if (userStructs[typeName]) return userStructs[typeName];
    }

    const METHOD_MAP = {
      ESP: [
        { name: 'restart', snippet: 'restart()', doc: 'Restart the ESP microcontroller' },
        { name: 'reset', snippet: 'reset()', doc: 'Reset the ESP microcontroller' },
        { name: 'getFreeHeap', snippet: 'getFreeHeap()', doc: 'Get available free heap memory in bytes' },
        { name: 'getHeapSize', snippet: 'getHeapSize()', doc: 'Get total heap size in bytes' },
        { name: 'getMinFreeHeap', snippet: 'getMinFreeHeap()', doc: 'Get lowest level of free heap since boot' },
        { name: 'getMaxAllocHeap', snippet: 'getMaxAllocHeap()', doc: 'Get largest allocable block in bytes' },
        { name: 'getChipRevision', snippet: 'getChipRevision()', doc: 'Get chip revision' },
        { name: 'getChipModel', snippet: 'getChipModel()', doc: 'Get chip model string' },
        { name: 'getChipCores', snippet: 'getChipCores()', doc: 'Get number of CPU cores' },
        { name: 'getCpuFreqMHz', snippet: 'getCpuFreqMHz()', doc: 'Get CPU frequency in MHz' },
        { name: 'getCycleCount', snippet: 'getCycleCount()', doc: 'Get CPU cycle count' },
        { name: 'getFlashChipSize', snippet: 'getFlashChipSize()', doc: 'Get flash chip size in bytes' },
        { name: 'getFlashChipSpeed', snippet: 'getFlashChipSpeed()', doc: 'Get flash chip speed in Hz' },
        { name: 'getPsramSize', snippet: 'getPsramSize()', doc: 'Get PSRAM size in bytes' },
        { name: 'getSdkVersion', snippet: 'getSdkVersion()', doc: 'Get ESP-IDF SDK version string' },
        { name: 'getEfuseMac', snippet: 'getEfuseMac()', doc: 'Get 64-bit MAC address' },
        { name: 'deepSleep', snippet: 'deepSleep(${1:timeUs})', doc: 'Enter deep sleep for specified microseconds' },
      ],
      Serial: [
        { name: 'begin', snippet: 'begin(${1:115200});', doc: 'Initialize UART serial port at given baud rate' },
        { name: 'print', snippet: 'print(${1:value});', doc: 'Print data without trailing newline' },
        { name: 'println', snippet: 'println(${1:value});', doc: 'Print data followed by newline' },
        { name: 'printf', snippet: 'printf("${1:%s\\n}", ${2:arg});', doc: 'Print formatted string (printf style)' },
        { name: 'write', snippet: 'write(${1:byteVal});', doc: 'Write raw byte or buffer' },
        { name: 'available', snippet: 'available()', doc: 'Get number of bytes available to read' },
        { name: 'read', snippet: 'read()', doc: 'Read next incoming byte (-1 if empty)' },
        { name: 'readString', snippet: 'readString()', doc: 'Read incoming characters into a String' },
        { name: 'readStringUntil', snippet: "readStringUntil('${1:\\n}')", doc: 'Read String until terminator char' },
        { name: 'parseInt', snippet: 'parseInt()', doc: 'Parse next integer from Serial input' },
        { name: 'parseFloat', snippet: 'parseFloat()', doc: 'Parse next float from Serial input' },
        { name: 'peek', snippet: 'peek()', doc: 'Peek at next incoming byte without consuming it' },
        { name: 'flush', snippet: 'flush();', doc: 'Wait for outgoing serial data transmission' },
        { name: 'end', snippet: 'end();', doc: 'Disable serial communication' },
      ],
      HardwareSerial: null, // aliased below
      String: [
        { name: 'length', snippet: 'length()', doc: 'Return string length in characters' },
        { name: 'charAt', snippet: 'charAt(${1:index})', doc: 'Return character at index' },
        { name: 'substring', snippet: 'substring(${1:from}, ${2:to})', doc: 'Extract substring slice' },
        { name: 'indexOf', snippet: 'indexOf("${1:substr}")', doc: 'Find first index of substring (-1 if not found)' },
        { name: 'lastIndexOf', snippet: 'lastIndexOf("${1:substr}")', doc: 'Find last index of substring' },
        { name: 'startsWith', snippet: 'startsWith("${1:prefix}")', doc: 'Check if string starts with prefix' },
        { name: 'endsWith', snippet: 'endsWith("${1:suffix}")', doc: 'Check if string ends with suffix' },
        { name: 'equals', snippet: 'equals(${1:other})', doc: 'Compare string equality' },
        { name: 'equalsIgnoreCase', snippet: 'equalsIgnoreCase(${1:other})', doc: 'Case-insensitive string equality' },
        { name: 'toInt', snippet: 'toInt()', doc: 'Convert string to long integer' },
        { name: 'toFloat', snippet: 'toFloat()', doc: 'Convert string to float' },
        { name: 'toUpperCase', snippet: 'toUpperCase();', doc: 'Convert characters to uppercase in place' },
        { name: 'toLowerCase', snippet: 'toLowerCase();', doc: 'Convert characters to lowercase in place' },
        { name: 'trim', snippet: 'trim();', doc: 'Remove leading and trailing whitespace' },
        { name: 'replace', snippet: 'replace("${1:from}", "${2:to}");', doc: 'Replace occurrences of substring' },
        { name: 'c_str', snippet: 'c_str()', doc: 'Get null-terminated const char* pointer' },
        { name: 'isEmpty', snippet: 'isEmpty()', doc: 'Return true if string length is 0' },
      ],
      WiFi: [
        { name: 'begin', snippet: 'begin(${1:ssid}, ${2:password});', doc: 'Connect to Wi-Fi network (SSID, password)' },
        { name: 'mode', snippet: 'mode(${1:WIFI_STA});', doc: 'Set Wi-Fi mode (WIFI_STA, WIFI_AP, WIFI_AP_STA)' },
        { name: 'status', snippet: 'status()', doc: 'Get connection status (WL_CONNECTED when ready)' },
        { name: 'localIP', snippet: 'localIP()', doc: 'Get assigned local IPAddress' },
        { name: 'softAP', snippet: 'softAP(${1:ssid}, ${2:password});', doc: 'Start Wi-Fi Access Point' },
        { name: 'softAPIP', snippet: 'softAPIP()', doc: 'Get Access Point IPAddress' },
        { name: 'macAddress', snippet: 'macAddress()', doc: 'Get Wi-Fi MAC address string' },
        { name: 'RSSI', snippet: 'RSSI()', doc: 'Get signal strength in dBm' },
        { name: 'SSID', snippet: 'SSID(${1:networkItem})', doc: 'Get connected SSID or scanned network SSID' },
        { name: 'scanNetworks', snippet: 'scanNetworks()', doc: 'Scan available Wi-Fi networks and return count' },
        { name: 'disconnect', snippet: 'disconnect(${1:false});', doc: 'Disconnect from current Wi-Fi AP' },
        { name: 'reconnect', snippet: 'reconnect()', doc: 'Reconnect to previous AP' },
        { name: 'gatewayIP', snippet: 'gatewayIP()', doc: 'Get gateway IPAddress' },
        { name: 'subnetMask', snippet: 'subnetMask()', doc: 'Get subnet mask' },
        { name: 'dnsIP', snippet: 'dnsIP()', doc: 'Get DNS server IPAddress' },
      ],
      WiFiClient: [
        { name: 'connect', snippet: 'connect(${1:host}, ${2:port})', doc: 'Connect TCP client to host:port' },
        { name: 'connected', snippet: 'connected()', doc: 'Return true if TCP connection is open' },
        { name: 'available', snippet: 'available()', doc: 'Return bytes available to read' },
        { name: 'read', snippet: 'read()', doc: 'Read next byte from socket' },
        { name: 'readStringUntil', snippet: "readStringUntil('${1:\\n}')", doc: 'Read String up to terminator' },
        { name: 'print', snippet: 'print(${1:data});', doc: 'Send text over TCP connection' },
        { name: 'println', snippet: 'println(${1:data});', doc: 'Send line over TCP connection' },
        { name: 'write', snippet: 'write(${1:buf}, ${2:len});', doc: 'Send raw bytes' },
        { name: 'stop', snippet: 'stop();', doc: 'Close TCP connection' },
        { name: 'flush', snippet: 'flush();', doc: 'Flush write buffer' },
      ],
      WiFiServer: [
        { name: 'begin', snippet: 'begin();', doc: 'Start TCP server listening' },
        { name: 'available', snippet: 'available()', doc: 'Check for incoming connected WiFiClient' },
        { name: 'accept', snippet: 'accept()', doc: 'Accept incoming client connection' },
        { name: 'print', snippet: 'print(${1:data});', doc: 'Broadcast text to all clients' },
        { name: 'println', snippet: 'println(${1:data});', doc: 'Broadcast line to all clients' },
        { name: 'stop', snippet: 'stop();', doc: 'Stop listening server' },
      ],
      WebServer: [
        { name: 'begin', snippet: 'begin();', doc: 'Start HTTP WebServer' },
        { name: 'handleClient', snippet: 'handleClient();', doc: 'Process pending HTTP requests inside loop()' },
        { name: 'on', snippet: 'on("${1:/}", ${2:handleRoot});', doc: 'Register HTTP route handler' },
        { name: 'onNotFound', snippet: 'onNotFound(${1:handleNotFound});', doc: 'Register 404 fallback handler' },
        { name: 'send', snippet: 'send(${1:200}, "${2:text/html}", ${3:html});', doc: 'Send HTTP response (status, contentType, body)' },
        { name: 'arg', snippet: 'arg("${1:name}")', doc: 'Get query/form parameter value by name' },
        { name: 'hasArg', snippet: 'hasArg("${1:name}")', doc: 'Check if HTTP request has argument' },
        { name: 'method', snippet: 'method()', doc: 'Get HTTP request method (HTTP_GET, HTTP_POST...)' },
        { name: 'uri', snippet: 'uri()', doc: 'Get requested URI path' },
      ],
      HTTPClient: [
        { name: 'begin', snippet: 'begin(${1:url});', doc: 'Configure target HTTP URL' },
        { name: 'addHeader', snippet: 'addHeader("${1:Content-Type}", "${2:application/json}");', doc: 'Add custom HTTP header' },
        { name: 'setTimeout', snippet: 'setTimeout(${1:5000});', doc: 'Set HTTP read timeout in milliseconds' },
        { name: 'setAuthorization', snippet: 'setAuthorization("${1:user}", "${2:password}");', doc: 'Set HTTP Basic Authentication credentials' },
        { name: 'GET', snippet: 'GET()', doc: 'Send HTTP GET request and return status code' },
        { name: 'POST', snippet: 'POST(${1:payload})', doc: 'Send HTTP POST request with body' },
        { name: 'PUT', snippet: 'PUT(${1:payload})', doc: 'Send HTTP PUT request' },
        { name: 'PATCH', snippet: 'PATCH(${1:payload})', doc: 'Send HTTP PATCH request' },
        { name: 'DELETE', snippet: 'DELETE()', doc: 'Send HTTP DELETE request' },
        { name: 'sendRequest', snippet: 'sendRequest("${1:POST}", ${2:payload})', doc: 'Send custom HTTP method request' },
        { name: 'getString', snippet: 'getString()', doc: 'Read full response body as String' },
        { name: 'getSize', snippet: 'getSize()', doc: 'Get response Content-Length in bytes' },
        { name: 'header', snippet: 'header("${1:Content-Type}")', doc: 'Get response header value by name or index' },
        { name: 'connected', snippet: 'connected()', doc: 'Check if connection is active' },
        { name: 'errorToString', snippet: 'errorToString(${1:httpCode})', doc: 'Convert negative error code to human-readable string' },
        { name: 'end', snippet: 'end();', doc: 'Release HTTP connection resources' },
      ],
      PubSubClient: [
        { name: 'setServer', snippet: 'setServer(${1:mqttServer}, ${2:1883});', doc: 'Set MQTT broker host and port' },
        { name: 'setCallback', snippet: 'setCallback(${1:callback});', doc: 'Set message arrival callback' },
        { name: 'connect', snippet: 'connect("${1:clientId}")', doc: 'Connect to MQTT broker' },
        { name: 'connected', snippet: 'connected()', doc: 'Return true if connected to broker' },
        { name: 'state', snippet: 'state()', doc: 'Return MQTT client state code' },
        { name: 'publish', snippet: 'publish("${1:topic}", ${2:payload});', doc: 'Publish message to MQTT topic' },
        { name: 'subscribe', snippet: 'subscribe("${1:topic}");', doc: 'Subscribe to MQTT topic' },
        { name: 'loop', snippet: 'loop();', doc: 'Process incoming MQTT packets (call in loop())' },
        { name: 'disconnect', snippet: 'disconnect();', doc: 'Disconnect from MQTT broker' },
      ],
      Ethernet: [
        { name: 'begin', snippet: 'begin(${1:mac});', doc: 'Initialize Ethernet via DHCP or static IP' },
        { name: 'localIP', snippet: 'localIP()', doc: 'Get assigned local IPAddress' },
        { name: 'linkStatus', snippet: 'linkStatus()', doc: 'Check Ethernet PHY link status' },
        { name: 'maintain', snippet: 'maintain()', doc: 'Renew DHCP lease' },
      ],
      EEPROM: [
        { name: 'begin', snippet: 'begin(${1:512});', doc: 'Initialize EEPROM flash size (ESP32)' },
        { name: 'read', snippet: 'read(${1:address})', doc: 'Read single byte from EEPROM address' },
        { name: 'write', snippet: 'write(${1:address}, ${2:value});', doc: 'Write byte to EEPROM address' },
        { name: 'update', snippet: 'update(${1:address}, ${2:value});', doc: 'Write byte only if changed' },
        { name: 'get', snippet: 'get(${1:address}, ${2:data});', doc: 'Read multi-byte struct/type from EEPROM' },
        { name: 'put', snippet: 'put(${1:address}, ${2:data});', doc: 'Write multi-byte struct/type to EEPROM' },
        { name: 'commit', snippet: 'commit();', doc: 'Commit buffered changes to flash (ESP32)' },
      ],
      SPI: [
        { name: 'begin', snippet: 'begin();', doc: 'Initialize hardware SPI bus' },
        { name: 'transfer', snippet: 'transfer(${1:data})', doc: 'Send and receive 1 byte over SPI' },
        { name: 'beginTransaction', snippet: 'beginTransaction(SPISettings(${1:1000000}, MSBFIRST, SPI_MODE0));', doc: 'Start SPI transaction with settings' },
        { name: 'endTransaction', snippet: 'endTransaction();', doc: 'End SPI transaction' },
        { name: 'end', snippet: 'end();', doc: 'Disable SPI bus' },
        { name: 'setBitOrder', snippet: 'setBitOrder(${1:MSBFIRST});', doc: 'Set SPI bit order' },
        { name: 'setDataMode', snippet: 'setDataMode(${1:SPI_MODE0});', doc: 'Set SPI clock polarity/phase mode' },
      ],
      SD: [
        { name: 'begin', snippet: 'begin(${1:csPin})', doc: 'Mount SD card on SPI CS pin' },
        { name: 'open', snippet: 'open("${1:/data.txt}", ${2:FILE_WRITE})', doc: 'Open file for reading or writing' },
        { name: 'exists', snippet: 'exists("${1:/data.txt}")', doc: 'Check if file or directory exists' },
        { name: 'remove', snippet: 'remove("${1:/data.txt}")', doc: 'Delete a file' },
        { name: 'mkdir', snippet: 'mkdir("${1:/dir}")', doc: 'Create a directory' },
        { name: 'rmdir', snippet: 'rmdir("${1:/dir}")', doc: 'Remove an empty directory' },
      ],
      LittleFS: [
        { name: 'begin', snippet: 'begin(${1:true})', doc: 'Mount LittleFS (pass true to format on fail)' },
        { name: 'open', snippet: 'open("${1:/config.json}", "${2:r}")', doc: 'Open file in "r", "w", or "a" mode' },
        { name: 'exists', snippet: 'exists("${1:/config.json}")', doc: 'Check if path exists in LittleFS' },
        { name: 'remove', snippet: 'remove("${1:/file.txt}")', doc: 'Delete file' },
        { name: 'rename', snippet: 'rename("${1:/old.txt}", "${2:/new.txt}")', doc: 'Rename/move file' },
        { name: 'mkdir', snippet: 'mkdir("${1:/dir}")', doc: 'Create directory' },
        { name: 'totalBytes', snippet: 'totalBytes()', doc: 'Get total filesystem size in bytes' },
        { name: 'usedBytes', snippet: 'usedBytes()', doc: 'Get used filesystem space in bytes' },
        { name: 'format', snippet: 'format()', doc: 'Format LittleFS partition' },
        { name: 'end', snippet: 'end();', doc: 'Unmount LittleFS' },
      ],
      File: [
        { name: 'available', snippet: 'available()', doc: 'Bytes remaining to read from file' },
        { name: 'read', snippet: 'read()', doc: 'Read next byte from file' },
        { name: 'readString', snippet: 'readString()', doc: 'Read entire file contents as String' },
        { name: 'readStringUntil', snippet: "readStringUntil('${1:\\n}')", doc: 'Read line/token until delimiter' },
        { name: 'print', snippet: 'print(${1:data});', doc: 'Write text to file' },
        { name: 'println', snippet: 'println(${1:data});', doc: 'Write line to file' },
        { name: 'write', snippet: 'write(${1:byteVal});', doc: 'Write raw byte to file' },
        { name: 'size', snippet: 'size()', doc: 'Get file size in bytes' },
        { name: 'name', snippet: 'name()', doc: 'Get file name' },
        { name: 'close', snippet: 'close();', doc: 'Close file and flush writes' },
        { name: 'isDirectory', snippet: 'isDirectory()', doc: 'Return true if entry is a directory' },
        { name: 'openNextFile', snippet: 'openNextFile()', doc: 'Open next file inside directory' },
      ],
      Preferences: [
        { name: 'begin', snippet: 'begin("${1:namespace}", ${2:false});', doc: 'Open NVS namespace (false = read/write, true = read-only)' },
        { name: 'end', snippet: 'end();', doc: 'Close NVS namespace' },
        { name: 'clear', snippet: 'clear();', doc: 'Erase all keys in current namespace' },
        { name: 'remove', snippet: 'remove("${1:key}");', doc: 'Delete single key' },
        { name: 'putInt', snippet: 'putInt("${1:key}", ${2:value});', doc: 'Store 32-bit signed int in NVS' },
        { name: 'getInt', snippet: 'getInt("${1:key}", ${2:0})', doc: 'Retrieve signed int from NVS' },
        { name: 'putFloat', snippet: 'putFloat("${1:key}", ${2:value});', doc: 'Store float in NVS' },
        { name: 'getFloat', snippet: 'getFloat("${1:key}", ${2:0.0})', doc: 'Retrieve float from NVS' },
        { name: 'putBool', snippet: 'putBool("${1:key}", ${2:true});', doc: 'Store boolean in NVS' },
        { name: 'getBool', snippet: 'getBool("${1:key}", ${2:false})', doc: 'Retrieve boolean from NVS' },
        { name: 'putString', snippet: 'putString("${1:key}", ${2:value});', doc: 'Store String in NVS' },
        { name: 'getString', snippet: 'getString("${1:key}", "${2:}")', doc: 'Retrieve String from NVS' },
        { name: 'isKey', snippet: 'isKey("${1:key}")', doc: 'Check if key exists in namespace' },
      ],
      ESPmDNS: [
        { name: 'begin', snippet: 'begin("${1:esp32}")', doc: 'Start mDNS responder (<name>.local)' },
        { name: 'addService', snippet: 'addService("${1:http}", "${2:tcp}", ${3:80});', doc: 'Advertise mDNS service port' },
        { name: 'queryService', snippet: 'queryService("${1:http}", "${2:tcp}")', doc: 'Discover mDNS services on network' },
        { name: 'hostname', snippet: 'hostname(${1:idx})', doc: 'Get discovered service hostname' },
        { name: 'IP', snippet: 'IP(${1:idx})', doc: 'Get discovered service IPAddress' },
        { name: 'port', snippet: 'port(${1:idx})', doc: 'Get discovered service port' },
        { name: 'end', snippet: 'end();', doc: 'Stop mDNS responder' },
      ],
      BluetoothSerial: [
        { name: 'begin', snippet: 'begin("${1:ESP32_BT}");', doc: 'Start Classic Bluetooth SPP with device name' },
        { name: 'available', snippet: 'available()', doc: 'Check bytes available over Bluetooth' },
        { name: 'read', snippet: 'read()', doc: 'Read byte from Bluetooth SPP' },
        { name: 'readString', snippet: 'readString()', doc: 'Read String from Bluetooth SPP' },
        { name: 'print', snippet: 'print(${1:text});', doc: 'Send text over Bluetooth' },
        { name: 'println', snippet: 'println(${1:text});', doc: 'Send line over Bluetooth' },
        { name: 'write', snippet: 'write(${1:val});', doc: 'Send byte over Bluetooth' },
        { name: 'hasClient', snippet: 'hasClient()', doc: 'Check if a Bluetooth peer is connected' },
        { name: 'end', snippet: 'end();', doc: 'Stop Bluetooth Serial' },
      ],
      BLEDevice: [
        { name: 'init', snippet: 'init("${1:ESP32_BLE}");', doc: 'Initialize BLE stack with device name' },
        { name: 'createServer', snippet: 'createServer()', doc: 'Create BLEServer instance' },
        { name: 'getAdvertising', snippet: 'getAdvertising()', doc: 'Get BLEAdvertising controller' },
        { name: 'startAdvertising', snippet: 'startAdvertising();', doc: 'Begin BLE advertisement packets' },
      ],
      BLEServer: [
        { name: 'createService', snippet: 'createService(${1:SERVICE_UUID})', doc: 'Create a GATT BLEService' },
        { name: 'setCallbacks', snippet: 'setCallbacks(${1:callbacks});', doc: 'Set connect/disconnect server callbacks' },
        { name: 'getAdvertising', snippet: 'getAdvertising()', doc: 'Get BLEAdvertising controller' },
      ],
      BLEService: [
        { name: 'createCharacteristic', snippet: 'createCharacteristic(${1:CHAR_UUID}, ${2:BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY})', doc: 'Add characteristic to BLE service' },
        { name: 'start', snippet: 'start();', doc: 'Start the GATT service' },
      ],
      BLECharacteristic: [
        { name: 'setValue', snippet: 'setValue(${1:val});', doc: 'Update characteristic value' },
        { name: 'getValue', snippet: 'getValue()', doc: 'Read characteristic value' },
        { name: 'notify', snippet: 'notify();', doc: 'Send BLE notification to subscribed client' },
        { name: 'setCallbacks', snippet: 'setCallbacks(${1:callbacks});', doc: 'Register read/write callbacks' },
      ],
      LoRa: [
        { name: 'begin', snippet: 'begin(${1:433E6})', doc: 'Initialize LoRa radio at frequency (e.g. 433E6, 868E6, 915E6)' },
        { name: 'beginPacket', snippet: 'beginPacket();', doc: 'Start composing a LoRa packet' },
        { name: 'print', snippet: 'print(${1:data});', doc: 'Append text to LoRa TX packet' },
        { name: 'println', snippet: 'println(${1:data});', doc: 'Append line to LoRa TX packet' },
        { name: 'write', snippet: 'write(${1:byteVal});', doc: 'Append raw byte to LoRa TX packet' },
        { name: 'endPacket', snippet: 'endPacket();', doc: 'Transmit queued LoRa packet' },
        { name: 'parsePacket', snippet: 'parsePacket()', doc: 'Check if a LoRa packet was received (returns size)' },
        { name: 'available', snippet: 'available()', doc: 'Remaining bytes in received packet' },
        { name: 'read', snippet: 'read()', doc: 'Read next byte of received packet' },
        { name: 'packetRssi', snippet: 'packetRssi()', doc: 'Get RSSI (dBm) of last received packet' },
        { name: 'packetSnr', snippet: 'packetSnr()', doc: 'Get SNR (dB) of last received packet' },
        { name: 'setTxPower', snippet: 'setTxPower(${1:17});', doc: 'Set TX power in dBm (2-20)' },
        { name: 'setSpreadingFactor', snippet: 'setSpreadingFactor(${1:7});', doc: 'Set LoRa spreading factor (6-12)' },
      ],
      LiquidCrystal: [
        { name: 'begin', snippet: 'begin(${1:16}, ${2:2});', doc: 'Initialize the LCD (cols, rows)' },
        { name: 'setCursor', snippet: 'setCursor(${1:col}, ${2:row});', doc: 'Set the cursor position' },
        { name: 'print', snippet: 'print(${1:text});', doc: 'Print text to the LCD' },
        { name: 'println', snippet: 'println(${1:text});', doc: 'Print text with newline' },
        { name: 'write', snippet: 'write(${1:char});', doc: 'Write a single character' },
        { name: 'clear', snippet: 'clear();', doc: 'Clear the LCD screen' },
        { name: 'home', snippet: 'home();', doc: 'Move cursor to home position (0,0)' },
        { name: 'noDisplay', snippet: 'noDisplay();', doc: 'Turn off the display' },
        { name: 'display', snippet: 'display();', doc: 'Turn on the display' },
        { name: 'noBacklight', snippet: 'noBacklight();', doc: 'Turn off the backlight' },
        { name: 'backlight', snippet: 'backlight();', doc: 'Turn on the backlight' },
        { name: 'autoscroll', snippet: 'autoscroll();', doc: 'Enable autoscroll' },
        { name: 'noAutoscroll', snippet: 'noAutoscroll();', doc: 'Disable autoscroll' },
        { name: 'createChar', snippet: 'createChar(${1:location}, ${2:charmap});', doc: 'Create a custom 5x8 character' },
      ],
      LiquidCrystal_I2C: [
        { name: 'init', snippet: 'init();', doc: 'Initialize the I2C LCD' },
        { name: 'begin', snippet: 'begin(${1:16}, ${2:2});', doc: 'Initialize the LCD (cols, rows)' },
        { name: 'setBacklight', snippet: 'setBacklight(${1:1});', doc: 'Set backlight on/off' },
        { name: 'setCursor', snippet: 'setCursor(${1:col}, ${2:row});', doc: 'Set the cursor position' },
        { name: 'print', snippet: 'print(${1:text});', doc: 'Print text to the LCD' },
        { name: 'write', snippet: 'write(${1:char});', doc: 'Write a single character' },
        { name: 'clear', snippet: 'clear();', doc: 'Clear the LCD screen' },
        { name: 'home', snippet: 'home();', doc: 'Move cursor to home position' },
        { name: 'backlight', snippet: 'backlight();', doc: 'Turn on the backlight' },
        { name: 'noBacklight', snippet: 'noBacklight();', doc: 'Turn off the backlight' },
        { name: 'createChar', snippet: 'createChar(${1:location}, ${2:charmap});', doc: 'Create custom 5x8 character' },
      ],
      Servo: [
        { name: 'attach', snippet: 'attach(${1:pin});', doc: 'Attach the servo to a pin' },
        { name: 'write', snippet: 'write(${1:angle});', doc: 'Set servo angle (0-180 degrees)' },
        { name: 'writeMicroseconds', snippet: 'writeMicroseconds(${1:1500});', doc: 'Set pulse width in microseconds' },
        { name: 'read', snippet: 'read()', doc: 'Read the current servo angle' },
        { name: 'attached', snippet: 'attached()', doc: 'Check if the servo is attached' },
        { name: 'detach', snippet: 'detach();', doc: 'Detach the servo' },
      ],
      DHT: [
        { name: 'begin', snippet: 'begin();', doc: 'Initialize the DHT sensor' },
        { name: 'readTemperature', snippet: 'readTemperature(${1})', doc: 'Read temperature (no arg=Celsius, true=Fahrenheit)' },
        { name: 'readHumidity', snippet: 'readHumidity()', doc: 'Read relative humidity (%)' },
        { name: 'computeHeatIndex', snippet: 'computeHeatIndex(${1:temp}, ${2:humidity}, ${3:false})', doc: 'Compute heat index' },
      ],
      Adafruit_SSD1306: [
        { name: 'begin', snippet: 'begin(${1:SSD1306_SWITCHCAPVCC}, ${2:0x3C})', doc: 'Initialize OLED display' },
        { name: 'clearDisplay', snippet: 'clearDisplay();', doc: 'Clear the display buffer' },
        { name: 'display', snippet: 'display();', doc: 'Push buffer to screen' },
        { name: 'drawPixel', snippet: 'drawPixel(${1:x}, ${2:y}, ${3:SSD1306_WHITE});', doc: 'Draw a single pixel' },
        { name: 'drawLine', snippet: 'drawLine(${1:x0}, ${2:y0}, ${3:x1}, ${4:y1}, ${5:SSD1306_WHITE});', doc: 'Draw a line' },
        { name: 'drawRect', snippet: 'drawRect(${1:x}, ${2:y}, ${3:w}, ${4:h}, ${5:SSD1306_WHITE});', doc: 'Draw rectangle outline' },
        { name: 'fillRect', snippet: 'fillRect(${1:x}, ${2:y}, ${3:w}, ${4:h}, ${5:SSD1306_WHITE});', doc: 'Draw filled rectangle' },
        { name: 'drawCircle', snippet: 'drawCircle(${1:x0}, ${2:y0}, ${3:r}, ${4:SSD1306_WHITE});', doc: 'Draw circle outline' },
        { name: 'fillCircle', snippet: 'fillCircle(${1:x0}, ${2:y0}, ${3:r}, ${4:SSD1306_WHITE});', doc: 'Draw filled circle' },
        { name: 'setCursor', snippet: 'setCursor(${1:x}, ${2:y});', doc: 'Set cursor position' },
        { name: 'setTextColor', snippet: 'setTextColor(${1:SSD1306_WHITE});', doc: 'Set text color' },
        { name: 'setTextSize', snippet: 'setTextSize(${1:1});', doc: 'Set text scale factor' },
        { name: 'print', snippet: 'print(${1:text});', doc: 'Print text at cursor' },
        { name: 'println', snippet: 'println(${1:text});', doc: 'Print text with newline' },
        { name: 'invertDisplay', snippet: 'invertDisplay(${1:true});', doc: 'Invert display colors' },
      ],
      Adafruit_ILI9341: [
        { name: 'begin', snippet: 'begin();', doc: 'Initialize the TFT display' },
        { name: 'setRotation', snippet: 'setRotation(${1:1});', doc: 'Set display rotation (0-3)' },
        { name: 'fillScreen', snippet: 'fillScreen(${1:ILI9341_BLACK});', doc: 'Fill entire screen with color' },
        { name: 'drawPixel', snippet: 'drawPixel(${1:x}, ${2:y}, ${3:color});', doc: 'Draw a single pixel' },
        { name: 'drawLine', snippet: 'drawLine(${1:x0}, ${2:y0}, ${3:x1}, ${4:y1}, ${5:color});', doc: 'Draw a line' },
        { name: 'drawRect', snippet: 'drawRect(${1:x}, ${2:y}, ${3:w}, ${4:h}, ${5:color});', doc: 'Draw rectangle outline' },
        { name: 'fillRect', snippet: 'fillRect(${1:x}, ${2:y}, ${3:w}, ${4:h}, ${5:color});', doc: 'Draw filled rectangle' },
        { name: 'drawCircle', snippet: 'drawCircle(${1:x0}, ${2:y0}, ${3:r}, ${4:color});', doc: 'Draw circle outline' },
        { name: 'fillCircle', snippet: 'fillCircle(${1:x0}, ${2:y0}, ${3:r}, ${4:color});', doc: 'Draw filled circle' },
        { name: 'setCursor', snippet: 'setCursor(${1:x}, ${2:y});', doc: 'Set text cursor position' },
        { name: 'setTextColor', snippet: 'setTextColor(${1:ILI9341_WHITE}, ${2:ILI9341_BLACK});', doc: 'Set foreground and background text color' },
        { name: 'setTextSize', snippet: 'setTextSize(${1:2});', doc: 'Set text size' },
        { name: 'print', snippet: 'print(${1:text});', doc: 'Print text' },
        { name: 'println', snippet: 'println(${1:text});', doc: 'Print text with newline' },
        { name: 'width', snippet: 'width()', doc: 'Get display width' },
        { name: 'height', snippet: 'height()', doc: 'Get display height' },
      ],
      Adafruit_GFX: [
        { name: 'fillScreen', snippet: 'fillScreen(${1:color});', doc: 'Fill screen with color' },
        { name: 'drawPixel', snippet: 'drawPixel(${1:x}, ${2:y}, ${3:color});', doc: 'Draw pixel' },
        { name: 'drawLine', snippet: 'drawLine(${1:x0}, ${2:y0}, ${3:x1}, ${4:y1}, ${5:color});', doc: 'Draw line' },
        { name: 'drawRect', snippet: 'drawRect(${1:x}, ${2:y}, ${3:w}, ${4:h}, ${5:color});', doc: 'Draw rectangle' },
        { name: 'fillRect', snippet: 'fillRect(${1:x}, ${2:y}, ${3:w}, ${4:h}, ${5:color});', doc: 'Fill rectangle' },
        { name: 'drawCircle', snippet: 'drawCircle(${1:x0}, ${2:y0}, ${3:r}, ${4:color});', doc: 'Draw circle' },
        { name: 'fillCircle', snippet: 'fillCircle(${1:x0}, ${2:y0}, ${3:r}, ${4:color});', doc: 'Fill circle' },
        { name: 'setCursor', snippet: 'setCursor(${1:x}, ${2:y});', doc: 'Set cursor position' },
        { name: 'setTextColor', snippet: 'setTextColor(${1:color});', doc: 'Set text color' },
        { name: 'setTextSize', snippet: 'setTextSize(${1:size});', doc: 'Set text size' },
        { name: 'print', snippet: 'print(${1:text});', doc: 'Print text' },
        { name: 'println', snippet: 'println(${1:text});', doc: 'Print text with newline' },
      ],
      TFT_eSPI: [
        { name: 'init', snippet: 'init();', doc: 'Initialize TFT_eSPI driver' },
        { name: 'fillScreen', snippet: 'fillScreen(${1:TFT_BLACK});', doc: 'Clear screen to color' },
        { name: 'setRotation', snippet: 'setRotation(${1:1});', doc: 'Rotate display (0-3)' },
        { name: 'setCursor', snippet: 'setCursor(${1:x}, ${2:y});', doc: 'Set print cursor' },
        { name: 'setTextColor', snippet: 'setTextColor(${1:TFT_WHITE}, ${2:TFT_BLACK});', doc: 'Set text fg/bg color' },
        { name: 'setTextSize', snippet: 'setTextSize(${1:2});', doc: 'Set font multiplier' },
        { name: 'drawString', snippet: 'drawString("${1:Hello}", ${2:x}, ${3:y});', doc: 'Draw string at coordinates' },
        { name: 'println', snippet: 'println(${1:text});', doc: 'Print line' },
        { name: 'fillRect', snippet: 'fillRect(${1:x}, ${2:y}, ${3:w}, ${4:h}, ${5:color});', doc: 'Draw filled rectangle' },
        { name: 'fillCircle', snippet: 'fillCircle(${1:x}, ${2:y}, ${3:r}, ${4:color});', doc: 'Draw filled circle' },
      ],
      U8g2: [
        { name: 'begin', snippet: 'begin();', doc: 'Initialize U8g2 OLED display' },
        { name: 'clearBuffer', snippet: 'clearBuffer();', doc: 'Clear frame buffer' },
        { name: 'sendBuffer', snippet: 'sendBuffer();', doc: 'Send buffer to display' },
        { name: 'setFont', snippet: 'setFont(${1:u8g2_font_ncenB08_tr});', doc: 'Select U8g2 font' },
        { name: 'drawStr', snippet: 'drawStr(${1:0}, ${2:16}, "${3:Hello}");', doc: 'Draw string at (x, y)' },
        { name: 'setCursor', snippet: 'setCursor(${1:0}, ${2:16});', doc: 'Set print cursor' },
        { name: 'print', snippet: 'print(${1:text});', doc: 'Print text at cursor' },
        { name: 'drawBox', snippet: 'drawBox(${1:x}, ${2:y}, ${3:w}, ${4:h});', doc: 'Draw filled box' },
        { name: 'drawFrame', snippet: 'drawFrame(${1:x}, ${2:y}, ${3:w}, ${4:h});', doc: 'Draw rectangle frame' },
        { name: 'drawCircle', snippet: 'drawCircle(${1:x}, ${2:y}, ${3:r});', doc: 'Draw circle outline' },
      ],
      Adafruit_NeoPixel: [
        { name: 'begin', snippet: 'begin();', doc: 'Initialize NeoPixel strip' },
        { name: 'show', snippet: 'show();', doc: 'Update LEDs with buffer colors' },
        { name: 'setPixelColor', snippet: 'setPixelColor(${1:i}, ${2:strip.Color(255, 0, 0)});', doc: 'Set pixel color' },
        { name: 'getPixelColor', snippet: 'getPixelColor(${1:i})', doc: 'Get packed RGB color of pixel i' },
        { name: 'setBrightness', snippet: 'setBrightness(${1:128});', doc: 'Set brightness (0-255)' },
        { name: 'Color', snippet: 'Color(${1:255}, ${2:0}, ${3:0})', doc: 'Pack RGB components into 32-bit color' },
        { name: 'numPixels', snippet: 'numPixels()', doc: 'Get LED count' },
        { name: 'clear', snippet: 'clear();', doc: 'Turn off all pixels in buffer' },
      ],
      FastLED: [
        { name: 'addLeds', snippet: 'addLeds<NEOPIXEL, ${1:DATA_PIN}>(${2:leds}, ${3:NUM_LEDS});', doc: 'Register LED array with FastLED' },
        { name: 'show', snippet: 'show();', doc: 'Push LED colors to strip' },
        { name: 'setBrightness', snippet: 'setBrightness(${1:128});', doc: 'Set master brightness (0-255)' },
        { name: 'clear', snippet: 'clear();', doc: 'Clear all LEDs to black' },
        { name: 'delay', snippet: 'delay(${1:ms});', doc: 'Delay while refreshing LEDs' },
      ],
      TM1637Display: [
        { name: 'setBrightness', snippet: 'setBrightness(${1:0x0f});', doc: 'Set 7-segment display brightness (0-7 / 0x0f)' },
        { name: 'showNumberDec', snippet: 'showNumberDec(${1:num}, ${2:false});', doc: 'Display integer on 4-digit TM1637' },
        { name: 'showNumberDecEx', snippet: 'showNumberDecEx(${1:num}, ${2:0b01000000}, ${3:true});', doc: 'Display number with colon dots' },
        { name: 'setSegments', snippet: 'setSegments(${1:segments});', doc: 'Write raw segment bytes' },
        { name: 'clear', snippet: 'clear();', doc: 'Clear all 4 digits' },
      ],
      NewPing: [
        { name: 'ping_cm', snippet: 'ping_cm()', doc: 'Measure ultrasonic distance in cm' },
        { name: 'ping_in', snippet: 'ping_in()', doc: 'Measure distance in inches' },
        { name: 'ping_median', snippet: 'ping_median(${1:5})', doc: 'Median echo time over N pings' },
        { name: 'ping', snippet: 'ping()', doc: 'Measure echo round-trip in us' },
        { name: 'convert_cm', snippet: 'convert_cm(${1:us})', doc: 'Convert microseconds to cm' },
      ],
      Wire: [
        { name: 'begin', snippet: 'begin(${1});', doc: 'Initialize I2C bus' },
        { name: 'beginTransmission', snippet: 'beginTransmission(${1:0x3C});', doc: 'Begin I2C write to 7-bit address' },
        { name: 'write', snippet: 'write(${1:val});', doc: 'Queue byte for I2C transmission' },
        { name: 'endTransmission', snippet: 'endTransmission(${1:true})', doc: 'Finish I2C write and return status' },
        { name: 'requestFrom', snippet: 'requestFrom(${1:0x68}, ${2:6});', doc: 'Request bytes from I2C slave' },
        { name: 'read', snippet: 'read()', doc: 'Read byte from I2C RX buffer' },
        { name: 'available', snippet: 'available()', doc: 'Bytes available in I2C RX buffer' },
        { name: 'setClock', snippet: 'setClock(${1:400000});', doc: 'Set I2C bus clock frequency in Hz' },
      ],
      Stepper: [
        { name: 'setSpeed', snippet: 'setSpeed(${1:60});', doc: 'Set motor speed in RPM' },
        { name: 'step', snippet: 'step(${1:200});', doc: 'Step motor by N steps (signed for direction)' },
      ],
      TB6600: [
        { name: 'setSpeed', snippet: 'setSpeed(${1:200});', doc: 'Set step speed (steps/sec)' },
        { name: 'moveSteps', snippet: 'moveSteps(${1:200});', doc: 'Move stepper N steps' },
        { name: 'enable', snippet: 'enable();', doc: 'Enable stepper driver' },
        { name: 'disable', snippet: 'disable();', doc: 'Disable stepper driver' },
        { name: 'stop', snippet: 'stop();', doc: 'Stop stepper motion' },
      ],
      SimpleBME280: [
        { name: 'begin', snippet: 'begin()', doc: 'Initialize BME280/BMP280 sensor' },
        { name: 'readTemperature', snippet: 'readTemperature()', doc: 'Read temperature (°C)' },
        { name: 'readHumidity', snippet: 'readHumidity()', doc: 'Read relative humidity (%)' },
        { name: 'readPressure', snippet: 'readPressure()', doc: 'Read atmospheric pressure (Pa)' },
        { name: 'readAltitude', snippet: 'readAltitude(${1:1013.25})', doc: 'Estimate altitude in meters' },
      ],
      Adafruit_MPU6050: [
        { name: 'begin', snippet: 'begin()', doc: 'Initialize MPU6050 IMU sensor' },
        { name: 'getEvent', snippet: 'getEvent(&${1:a}, &${2:g}, &${3:temp});', doc: 'Read accel, gyro, and temperature events' },
        { name: 'setAccelerometerRange', snippet: 'setAccelerometerRange(${1:MPU6050_RANGE_8_G});', doc: 'Configure accelerometer range' },
        { name: 'setGyroRange', snippet: 'setGyroRange(${1:MPU6050_RANGE_500_DEG});', doc: 'Configure gyroscope range' },
      ],
      Adafruit_CCS811: [
        { name: 'begin', snippet: 'begin()', doc: 'Initialize CCS811 air quality sensor' },
        { name: 'available', snippet: 'available()', doc: 'Check if new CO2/TVOC sample is ready' },
        { name: 'readData', snippet: 'readData()', doc: 'Read latest sensor sample (returns false on success)' },
        { name: 'geteCO2', snippet: 'geteCO2()', doc: 'Get equivalent CO2 in ppm' },
        { name: 'getTVOC', snippet: 'getTVOC()', doc: 'Get Total VOC in ppb' },
      ],
      MAX30105: [
        { name: 'begin', snippet: 'begin()', doc: 'Initialize MAX30102/MAX30105 optical sensor' },
        { name: 'setup', snippet: 'setup();', doc: 'Apply default LED/sampling configuration' },
        { name: 'getIR', snippet: 'getIR()', doc: 'Read IR channel PPG value' },
        { name: 'getRed', snippet: 'getRed()', doc: 'Read Red channel PPG value' },
        { name: 'check', snippet: 'check()', doc: 'Poll FIFO for samples' },
      ],
      PulseOximeter: [
        { name: 'begin', snippet: 'begin()', doc: 'Initialize MAX30100 PulseOximeter' },
        { name: 'update', snippet: 'update();', doc: 'Update pulse/SpO2 calculation (call frequently in loop())' },
        { name: 'getHeartRate', snippet: 'getHeartRate()', doc: 'Get calculated BPM' },
        { name: 'getSpO2', snippet: 'getSpO2()', doc: 'Get SpO2 saturation percentage' },
        { name: 'setOnBeatDetectedCallback', snippet: 'setOnBeatDetectedCallback(${1:onBeatDetected});', doc: 'Register heartbeat callback' },
      ],
      BH1750: [
        { name: 'begin', snippet: 'begin()', doc: 'Initialize BH1750 ambient light sensor' },
        { name: 'readLightLevel', snippet: 'readLightLevel()', doc: 'Read illuminance in lux' },
      ],
      Adafruit_INA219: [
        { name: 'begin', snippet: 'begin()', doc: 'Initialize INA219 current/power monitor' },
        { name: 'getBusVoltage_V', snippet: 'getBusVoltage_V()', doc: 'Read load bus voltage (V)' },
        { name: 'getShuntVoltage_mV', snippet: 'getShuntVoltage_mV()', doc: 'Read signed shunt voltage (mV)' },
        { name: 'getCurrent_mA', snippet: 'getCurrent_mA()', doc: 'Read bidirectional current (mA)' },
        { name: 'getPower_mW', snippet: 'getPower_mW()', doc: 'Read load power (mW)' },
        { name: 'setCalibration_32V_2A', snippet: 'setCalibration_32V_2A()', doc: 'Calibrate for 32V, ±3.2A range (100µA LSB)' },
        { name: 'setCalibration_32V_1A', snippet: 'setCalibration_32V_1A()', doc: 'Calibrate for 32V, ±1A high-res range (40µA LSB)' },
        { name: 'setCalibration_16V_400mA', snippet: 'setCalibration_16V_400mA()', doc: 'Calibrate for 16V, ±400mA precision range' },
        { name: 'powerSave', snippet: 'powerSave(${1:true})', doc: 'Enter or exit INA219 power-down mode' },
        { name: 'success', snippet: 'success()', doc: 'Return true if powered and conversion had no overflow' },
        { name: 'getOverflow', snippet: 'getOverflow()', doc: 'Return true if bus voltage or shunt voltage overflowed' },
        { name: 'getEnergy_mWh', snippet: 'getEnergy_mWh()', doc: 'Read accumulated energy (mWh)' },
        { name: 'getCharge_mAh', snippet: 'getCharge_mAh()', doc: 'Read accumulated charge (mAh)' },
        { name: 'resetCounters', snippet: 'resetCounters()', doc: 'Reset accumulated mWh and mAh counters' },
      ],
      HX711: [
        { name: 'begin', snippet: 'begin(${1:doutPin}, ${2:sckPin});', doc: 'Initialize HX711 load-cell amplifier' },
        { name: 'is_ready', snippet: 'is_ready()', doc: 'Check if HX711 conversion is ready' },
        { name: 'tare', snippet: 'tare(${1:10});', doc: 'Zero out the scale reading' },
        { name: 'set_scale', snippet: 'set_scale(${1:2280.0});', doc: 'Set calibration factor' },
        { name: 'get_units', snippet: 'get_units(${1:10})', doc: 'Read calibrated weight averaged over N readings' },
        { name: 'read', snippet: 'read()', doc: 'Read raw 24-bit signed ADC value' },
      ],
      OneWire: [
        { name: 'reset', snippet: 'reset()', doc: 'Reset 1-Wire bus' },
        { name: 'select', snippet: 'select(${1:addr});', doc: 'Select device by 8-byte ROM address' },
        { name: 'write', snippet: 'write(${1:cmd});', doc: 'Write byte to 1-Wire bus' },
        { name: 'read', snippet: 'read()', doc: 'Read byte from 1-Wire bus' },
        { name: 'search', snippet: 'search(${1:addr})', doc: 'Find next 1-Wire device' },
      ],
      DallasTemperature: [
        { name: 'begin', snippet: 'begin();', doc: 'Initialize DS18B20 temperature sensors' },
        { name: 'requestTemperatures', snippet: 'requestTemperatures();', doc: 'Start temperature conversion on all sensors' },
        { name: 'getTempCByIndex', snippet: 'getTempCByIndex(${1:0})', doc: 'Read Celsius temperature for sensor index' },
        { name: 'getTempFByIndex', snippet: 'getTempFByIndex(${1:0})', doc: 'Read Fahrenheit temperature for sensor index' },
        { name: 'getDeviceCount', snippet: 'getDeviceCount()', doc: 'Get number of DS18B20 devices found' },
      ],
      RtcDS3231: [
        { name: 'Begin', snippet: 'Begin();', doc: 'Initialize DS3231 RTC module' },
        { name: 'GetDateTime', snippet: 'GetDateTime()', doc: 'Get current RtcDateTime' },
        { name: 'SetDateTime', snippet: 'SetDateTime(${1:compiled});', doc: 'Set RTC date and time' },
        { name: 'GetTemperature', snippet: 'GetTemperature()', doc: 'Read DS3231 onboard temperature' },
        { name: 'IsDateTimeValid', snippet: 'IsDateTimeValid()', doc: 'Check if RTC retained valid time' },
      ],
      RtcDateTime: [
        { name: 'Year', snippet: 'Year()', doc: 'Get 4-digit year' },
        { name: 'Month', snippet: 'Month()', doc: 'Get month (1-12)' },
        { name: 'Day', snippet: 'Day()', doc: 'Get day of month (1-31)' },
        { name: 'Hour', snippet: 'Hour()', doc: 'Get hour (0-23)' },
        { name: 'Minute', snippet: 'Minute()', doc: 'Get minute (0-59)' },
        { name: 'Second', snippet: 'Second()', doc: 'Get second (0-59)' },
      ],
      Adafruit_VL53L0X: [
        { name: 'begin', snippet: 'begin()', doc: 'Initialize the VL53L0X ToF sensor' },
        { name: 'rangingTest', snippet: 'rangingTest(&${1:measure}, ${2:false});', doc: 'Measure distance into VL53L0X_RangingMeasurementData_t' },
        { name: 'readRange', snippet: 'readRange()', doc: 'Read distance in millimeters' },
      ],
      MFRC522: [
        { name: 'PCD_Init', snippet: 'PCD_Init();', doc: 'Initialize MFRC522 RFID reader' },
        { name: 'PICC_IsNewCardPresent', snippet: 'PICC_IsNewCardPresent()', doc: 'Check if a new RFID card is near the reader' },
        { name: 'PICC_ReadCardSerial', snippet: 'PICC_ReadCardSerial()', doc: 'Read card UID bytes' },
        { name: 'PICC_HaltA', snippet: 'PICC_HaltA();', doc: 'Halt communication with current RFID tag' },
      ],
      TinyGPS: [
        { name: 'encode', snippet: 'encode(${1:c})', doc: 'Feed NMEA byte to GPS parser' },
        { name: 'is_Valid', snippet: 'is_Valid()', doc: 'Check if GPS fix is valid' },
        { name: 'f_get_position', snippet: 'f_get_position(&${1:flat}, &${2:flon});', doc: 'Get latitude and longitude' },
        { name: 'satellites', snippet: 'satellites()', doc: 'Get visible satellites count' },
      ],
      TinyGPSPlus: [
        { name: 'encode', snippet: 'encode(${1:c})', doc: 'Feed incoming NMEA character to parser' },
        { name: 'location', snippet: 'location', isField: true, doc: 'GPS coordinate object (.lat(), .lng(), .isValid())' },
        { name: 'date', snippet: 'date', isField: true, doc: 'GPS date object (.year(), .month(), .day())' },
        { name: 'time', snippet: 'time', isField: true, doc: 'GPS UTC time object (.hour(), .minute(), .second())' },
        { name: 'speed', snippet: 'speed', isField: true, doc: 'GPS speed (.kmph(), .mps())' },
        { name: 'altitude', snippet: 'altitude', isField: true, doc: 'GPS altitude (.meters())' },
        { name: 'satellites', snippet: 'satellites', isField: true, doc: 'Satellite count (.value())' },
      ],
      TinyGPSLocation: [
        { name: 'lat', snippet: 'lat()', doc: 'Latitude in degrees' },
        { name: 'lng', snippet: 'lng()', doc: 'Longitude in degrees' },
        { name: 'isValid', snippet: 'isValid()', doc: 'True if location fix is valid' },
        { name: 'isUpdated', snippet: 'isUpdated()', doc: 'True if updated since last read' },
      ],
      SoftwareSerial: [
        { name: 'begin', snippet: 'begin(${1:9600});', doc: 'Set software serial baud rate' },
        { name: 'available', snippet: 'available()', doc: 'Check bytes available to read' },
        { name: 'read', snippet: 'read()', doc: 'Read next byte' },
        { name: 'write', snippet: 'write(${1:value});', doc: 'Write byte' },
        { name: 'print', snippet: 'print(${1:text});', doc: 'Print text' },
        { name: 'println', snippet: 'println(${1:text});', doc: 'Print text with newline' },
        { name: 'listen', snippet: 'listen();', doc: 'Enable receiving on this instance' },
      ],
      Ticker: [
        { name: 'attach', snippet: 'attach(${1:1.0}, ${2:callback});', doc: 'Schedule repeating callback every N seconds' },
        { name: 'attach_ms', snippet: 'attach_ms(${1:500}, ${2:callback});', doc: 'Schedule repeating callback every N milliseconds' },
        { name: 'once', snippet: 'once(${1:2.0}, ${2:callback});', doc: 'Schedule single callback after N seconds' },
        { name: 'once_ms', snippet: 'once_ms(${1:500}, ${2:callback});', doc: 'Schedule single callback after N milliseconds' },
        { name: 'detach', snippet: 'detach();', doc: 'Stop scheduled Ticker timer' },
        { name: 'active', snippet: 'active()', doc: 'Check if Ticker is active' },
      ],
      DFRobotDFPlayerMini: [
        { name: 'begin', snippet: 'begin(${1:mySoftwareSerial})', doc: 'Initialize DFPlayer Mini over Serial' },
        { name: 'volume', snippet: 'volume(${1:20});', doc: 'Set volume (0-30)' },
        { name: 'play', snippet: 'play(${1:1});', doc: 'Play MP3 track by number' },
        { name: 'next', snippet: 'next();', doc: 'Skip to next track' },
        { name: 'previous', snippet: 'previous();', doc: 'Return to previous track' },
        { name: 'pause', snippet: 'pause();', doc: 'Pause playback' },
        { name: 'start', snippet: 'start();', doc: 'Resume playback' },
        { name: 'stop', snippet: 'stop();', doc: 'Stop playback' },
      ],
      PulseSensorPlayground: [
        { name: 'analogInput', snippet: 'analogInput(${1:PULSE_PIN});', doc: 'Set analog pin connected to Pulse Sensor' },
        { name: 'setThreshold', snippet: 'setThreshold(${1:550});', doc: 'Set beat detection threshold' },
        { name: 'begin', snippet: 'begin()', doc: 'Start pulse sensor sampling' },
        { name: 'sawStartOfBeat', snippet: 'sawStartOfBeat()', doc: 'Return true if new heartbeat was detected' },
        { name: 'getBeatsPerMinute', snippet: 'getBeatsPerMinute()', doc: 'Get measured heart rate in BPM' },
      ],
      StaticJsonDocument: [
        { name: 'clear', snippet: 'clear();', doc: 'Reset JSON document' },
        { name: 'containsKey', snippet: 'containsKey("${1:key}")', doc: 'Check if JSON key exists' },
        { name: 'size', snippet: 'size()', doc: 'Get number of keys/elements' },
        { name: 'isNull', snippet: 'isNull()', doc: 'Check if JSON value is null' },
        { name: 'createNestedArray', snippet: 'createNestedArray("${1:key}")', doc: 'Create nested JSON array' },
        { name: 'createNestedObject', snippet: 'createNestedObject("${1:key}")', doc: 'Create nested JSON object' },
      ],
      CoapClient: [
        { name: 'get', snippet: 'get("${1:/path}")', doc: 'CoAP GET request' },
        { name: 'put', snippet: 'put("${1:/path}", ${2:data})', doc: 'CoAP PUT request' },
        { name: 'post', snippet: 'post("${1:/path}", ${2:data})', doc: 'CoAP POST request' },
        { name: 'delete', snippet: 'delete("${1:/path}")', doc: 'CoAP DELETE request' },
        { name: 'loop', snippet: 'loop()', doc: 'Poll for responses' },
      ],
      CoapServer: [
        { name: 'add_resource', snippet: 'add_resource("${1:/path}", ${2:handlerFn})', doc: 'Add CoAP resource handler' },
        { name: 'start', snippet: 'start()', doc: 'Start CoAP server' },
      ],
      IPAddress: [
        { name: 'toString', snippet: 'toString()', doc: 'Format IP address as dotted String (e.g. "192.168.4.1")' },
      ],
    };

    // Aliases
    METHOD_MAP.HardwareSerial = METHOD_MAP.Serial;
    METHOD_MAP.ESP32Servo = METHOD_MAP.Servo;
    METHOD_MAP.EthernetClient = METHOD_MAP.WiFiClient;
    METHOD_MAP.EthernetServer = METHOD_MAP.WiFiServer;
    METHOD_MAP.ESP8266WebServer = METHOD_MAP.WebServer;
    METHOD_MAP.AsyncWebServer = METHOD_MAP.WebServer;
    METHOD_MAP.Adafruit_BME280 = METHOD_MAP.SimpleBME280;
    METHOD_MAP.Adafruit_BMP280 = METHOD_MAP.SimpleBME280;
    METHOD_MAP.BME280 = METHOD_MAP.SimpleBME280;
    METHOD_MAP.VL53L0X = METHOD_MAP.Adafruit_VL53L0X;
    METHOD_MAP.MAX30100 = METHOD_MAP.MAX30105;
    METHOD_MAP.DynamicJsonDocument = METHOD_MAP.StaticJsonDocument;
    METHOD_MAP.JsonDocument = METHOD_MAP.StaticJsonDocument;
    METHOD_MAP.SPIFFS = METHOD_MAP.LittleFS;
    METHOD_MAP.SPIClass = METHOD_MAP.SPI;

    if (METHOD_MAP[typeName]) return METHOD_MAP[typeName];
    if (typeName && typeName.startsWith('U8G2_')) return METHOD_MAP.U8g2;

    // Only explicit graphics display subclasses fall back to Adafruit_GFX
    const GFX_SUBCLASSES = new Set([
      'Adafruit_SSD1306', 'Adafruit_ILI9341', 'Adafruit_GFX',
      'TFT_eSPI', 'MatrixPanel_I2S_DMA',
    ]);
    if (GFX_SUBCLASSES.has(typeName)) return METHOD_MAP.Adafruit_GFX;

    return null;
  },

  _createTextModelAdapter(code, cursorOffset) {
    const safeOffset = Math.max(0, Math.min(cursorOffset, code.length));
    const lines = code.split('\n');
    let remaining = safeOffset;
    let lineNumber = 1;
    let column = 1;
    for (let i = 0; i < lines.length; i++) {
      if (remaining <= lines[i].length) {
        lineNumber = i + 1;
        column = remaining + 1;
        break;
      }
      remaining -= lines[i].length + 1;
    }

    const lineText = lines[lineNumber - 1] || '';
    const beforeCursorOnLine = lineText.slice(0, column - 1);
    const wordMatch = beforeCursorOnLine.match(/[A-Za-z_]\w*$/);
    const word = wordMatch ? wordMatch[0] : '';
    const startColumn = column - word.length;

    const model = {
      getValue: () => code,
      getLineContent: (ln) => lines[ln - 1] || '',
      getWordUntilPosition: () => ({ word, startColumn, endColumn: column }),
      getValueInRange: (r) => {
        const slice = lines.slice(r.startLineNumber - 1, r.endLineNumber);
        if (!slice.length) return '';
        if (slice.length === 1) return slice[0].slice(r.startColumn - 1, r.endColumn - 1);
        slice[0] = slice[0].slice(r.startColumn - 1);
        slice[slice.length - 1] = slice[slice.length - 1].slice(0, r.endColumn - 1);
        return slice.join('\n');
      },
    };
    return { model, position: { lineNumber, column }, beforeCursorOnLine, word };
  },

  _formatMobileInsertText(snippet) {
    const cleaned = String(snippet || '').replace(/\t/g, '  ');
    let firstSpan = null;
    let out = '';
    let i = 0;
    while (i < cleaned.length) {
      if (cleaned[i] === '$' && cleaned[i + 1] === '{') {
        const endBrace = cleaned.indexOf('}', i + 2);
        if (endBrace !== -1) {
          const inner = cleaned.slice(i + 2, endBrace);
          const colonIdx = inner.indexOf(':');
          const placeholder = colonIdx !== -1 ? inner.slice(colonIdx + 1) : '';
          const start = out.length;
          out += placeholder;
          if (!firstSpan) firstSpan = { start, end: out.length };
          i = endBrace + 1;
          continue;
        }
      } else if (cleaned[i] === '$' && /\d/.test(cleaned[i + 1] || '')) {
        if (!firstSpan) firstSpan = { start: out.length, end: out.length };
        i += 2;
        continue;
      }
      out += cleaned[i];
      i++;
    }
    return { text: out, selection: firstSpan };
  },

  _getMobileSuggestions(code, cursorPos, fileName = null, limit = 8) {
    if (typeof code !== 'string') return [];
    const { model, position, beforeCursorOnLine, word } = this._createTextModelAdapter(code, cursorPos);
    const hasMemberTrigger = /(?:[A-Za-z_]\w*)\s*(?:\.|->)\s*\w*$/.test(beforeCursorOnLine);
    const hasIncludeTrigger = /^\s*#\s*include\s*[<"][^>"]*$/.test(beforeCursorOnLine);
    const hasArgTrigger = /\b(?:pinMode|digitalWrite|attachInterrupt|WiFi\.mode|Serial\d*\.begin)\s*\([^)]*,\s*\w*$|\b(?:WiFi\.mode|Serial\d*\.begin)\s*\(\s*\w*$/.test(beforeCursorOnLine);

    if (!word && !hasMemberTrigger && !hasIncludeTrigger && !hasArgTrigger) {
      return [];
    }

    const lang = fileName ? this._getLanguageForFile(fileName) : 'arduino';
    const providerRes = lang === 'python'
      ? this._providePythonCompletions(model, position)
      : lang === 'asm'
        ? this._provideAsmCompletions(model, position)
        : this._provideArduinoCompletions(model, position);

    const all = providerRes?.suggestions || [];
    const query = (hasIncludeTrigger
      ? (beforeCursorOnLine.match(/[<"]([^>"]*)$/)?.[1] || '')
      : word
    ).toLowerCase();

    const filtered = all.filter(s => {
      const target = (s.filterText || s.label || '').toLowerCase();
      if (!query) return true;
      return target.startsWith(query) || target.includes(query);
    });

    filtered.sort((a, b) => {
      const al = (a.filterText || a.label || '').toLowerCase();
      const bl = (b.filterText || b.label || '').toLowerCase();
      const aExact = al.startsWith(query) ? 0 : 1;
      const bExact = bl.startsWith(query) ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      return String(a.sortText || al).localeCompare(String(b.sortText || bl));
    });

    return filtered.slice(0, limit).map(item => ({
      label: item.label,
      insertText: item.insertText || item.label,
      detail: item.detail || '',
      doc: item.documentation || '',
      replaceLength: query.length,
    }));
  },

  _applyMobileSuggestion(ta, item) {
    if (!ta || !item) return;
    const pos = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? pos;
    const replaceStart = Math.max(0, pos - (item.replaceLength || 0));
    const { text, selection } = this._formatMobileInsertText(item.insertText || item.label);
    ta.value = ta.value.slice(0, replaceStart) + text + ta.value.slice(end);
    if (selection) {
      ta.selectionStart = replaceStart + selection.start;
      ta.selectionEnd = replaceStart + selection.end;
    } else {
      ta.selectionStart = ta.selectionEnd = replaceStart + text.length;
    }
    ta.focus();
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  },

  /* ── Interactive Debugger Gutter & Decorations ── */
  toggleBreakpoint(line) {
    const ln = parseInt(line, 10);
    if (!Number.isFinite(ln) || ln <= 0) return false;
    if (!(this._breakpoints instanceof Set)) this._breakpoints = new Set();

    let added;
    if (this._breakpoints.has(ln)) {
      this._breakpoints.delete(ln);
      added = false;
    } else {
      this._breakpoints.add(ln);
      added = true;
    }

    if (window.App?.sim?.setBreakpoints) {
      window.App.sim.setBreakpoints(this.getBreakpoints());
    }
    this._refreshDebugDecorations();
    window.App?._refreshDebuggerUI?.();
    return added;
  },

  getBreakpoints() {
    return Array.from(this._breakpoints || []).sort((a, b) => a - b);
  },

  clearBreakpoints() {
    if (this._breakpoints) this._breakpoints.clear();
    if (window.App?.sim?.clearBreakpoints) {
      window.App.sim.clearBreakpoints();
    }
    this._refreshDebugDecorations();
    window.App?._refreshDebuggerUI?.();
  },

  setPausedLine(line) {
    const ln = parseInt(line, 10);
    this._pausedLine = (Number.isFinite(ln) && ln > 0) ? ln : null;
    this._refreshDebugDecorations();
    if (this._pausedLine && this.editor?.revealLineInCenter) {
      this.editor.revealLineInCenter(this._pausedLine);
    }
  },

  revealLine(line) {
    const ln = parseInt(line, 10);
    if (!Number.isFinite(ln) || ln <= 0) return;
    if (this.editor) {
      this.editor.revealLineInCenter?.(ln);
      this.editor.setPosition?.({ lineNumber: ln, column: 1 });
      this.editor.focus?.();
    } else if (this._fallbackTA) {
      const lines = this._fallbackTA.value.split('\n');
      let offset = 0;
      for (let i = 0; i < Math.min(ln - 1, lines.length); i++) offset += lines[i].length + 1;
      this._fallbackTA.focus?.();
      this._fallbackTA.setSelectionRange?.(offset, offset);
    }
  },

  _refreshDebugDecorations() {
    if (!this.editor || typeof this.editor.deltaDecorations !== 'function') return;
    const decs = [];
    const RangeCtor = typeof monaco !== 'undefined' && monaco?.Range;
    const makeRange = (ln) => RangeCtor ? new RangeCtor(ln, 1, ln, 1) : { startLineNumber: ln, startColumn: 1, endLineNumber: ln, endColumn: 1 };

    for (const bp of this.getBreakpoints()) {
      decs.push({
        range: makeRange(bp),
        options: {
          isWholeLine: true,
          className: 'dbg-breakpoint-line',
          glyphMarginClassName: 'dbg-breakpoint-glyph',
          glyphMarginHoverMessage: { value: `Breakpoint at line ${bp} (click to remove)` },
        },
      });
    }

    if (this._pausedLine) {
      decs.push({
        range: makeRange(this._pausedLine),
        options: {
          isWholeLine: true,
          className: 'dbg-paused-line',
          glyphMarginClassName: 'dbg-paused-glyph',
          glyphMarginHoverMessage: { value: `Debugger paused at line ${this._pausedLine}` },
        },
      });
    }

    this._dbgDecorationIds = this.editor.deltaDecorations(this._dbgDecorationIds || [], decs);
  },

  /* ---------------------------------------------------------
                  8085 / 8051 Hex Code Tab & Viewer
     --------------------------------------------------------- */

  _isAsmHexBoard(board) {
    return board === 'intel_8085' || board === 'intel_8051';
  },

  _bindHexViewerEvents() {
    if (this._hexEventsBound) return;
    const hexTab = document.getElementById('editor-mode-hex');
    const mobileHexBtn = document.getElementById('btn-mobile-hex');
    const viewer = document.getElementById('asm-hex-viewer');
    if (!hexTab && !mobileHexBtn && !viewer) return;
    this._hexEventsBound = true;

    hexTab?.addEventListener('click', () => this.setHexMode(true));
    mobileHexBtn?.addEventListener('click', () => this.setHexMode(!this._hexMode));

    viewer?.querySelectorAll('.asm-hex-view-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fmt = btn.dataset.hexView || 'listing';
        this._hexViewFormat = fmt;
        viewer.querySelectorAll('.asm-hex-view-btn').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
        });
        this._renderHexContent();
      });
    });

    document.getElementById('btn-asm-hex-copy')?.addEventListener('click', () => this._copyHexOutput());
    document.getElementById('btn-asm-hex-download')?.addEventListener('click', () => this._downloadHexFile());

    document.getElementById('asm-hex-content')?.addEventListener('click', (e) => {
      const row = e.target.closest('.asm-hex-row[data-line]');
      if (!row || this._lastHexData?.compiledFromC) return;
      const line = parseInt(row.dataset.line, 10);
      if (!Number.isFinite(line) || line <= 0) return;
      this.setHexMode(false);
      this.revealLine(line);
    });
  },

  syncHexModeTab() {
    this._bindHexViewerEvents();
    const board = this._getBoardType();
    const onBoard1 = (window.App?._activeBoard ?? 0) === 0;
    const showHexTab = this._isAsmHexBoard(board) && onBoard1;

    const hexTab = document.getElementById('editor-mode-hex');
    if (hexTab) hexTab.hidden = !showHexTab;

    const mobileHexBtn = document.getElementById('btn-mobile-hex');
    if (mobileHexBtn) mobileHexBtn.hidden = !showHexTab;

    if (!showHexTab && this._hexMode) {
      this.setHexMode(false);
      return;
    }

    this._updateFooterLanguage(board);
    if (showHexTab && this._hexMode) {
      this.renderHexCode();
    }
  },

  _updateFooterLanguage(board) {
    const footerLang = document.getElementById('editor-lang');
    if (!footerLang) return;
    const plcMode = window.App?.plcEditor?.program?.mode;
    if (plcMode === 'ladder' || plcMode === 'st') return;

    if (this._hexMode && this._isAsmHexBoard(board)) {
      footerLang.textContent = board === 'intel_8085' ? 'Intel 8085 Machine Hex' : 'Intel 8051 Machine Hex';
      return;
    }
    if (board === 'intel_8085') {
      footerLang.textContent = 'Intel 8085 Assembly';
    } else if (board === 'intel_8051') {
      const code = this.getCode() || '';
      const isC = Boolean(window.Intel8051C && window.Intel8051C.sniff(code));
      footerLang.textContent = isC ? 'Intel 8051 C (C51)' : 'Intel 8051 Assembly';
    } else if (board === 'stm32f746_disco' || board === 'lpc2148') {
      footerLang.textContent = 'C / Embedded';
    } else if (this.activeFile?.endsWith('.py')) {
      footerLang.textContent = 'MicroPython';
    } else {
      footerLang.textContent = 'Arduino C++';
    }
  },

  setHexMode(enabled, { skipPlcReset = false } = {}) {
    const board = this._getBoardType();
    const canEnable = Boolean(enabled) && this._isAsmHexBoard(board) && (window.App?._activeBoard ?? 0) === 0;

    if (canEnable && !skipPlcReset) {
      const plcMode = window.App?.plcEditor?.program?.mode;
      if (plcMode === 'ladder' || plcMode === 'st') {
        window.App.plcEditor.setMode('code', { markDirty: false });
      }
    }

    this._hexMode = canEnable;

    const hexTab = document.getElementById('editor-mode-hex');
    const codeTab = document.getElementById('editor-mode-code');
    const mobileHexBtn = document.getElementById('btn-mobile-hex');
    const editorContainer = document.getElementById('editor-container');
    const editorTabs = document.getElementById('editor-tabs');
    const hexViewer = document.getElementById('asm-hex-viewer');
    const formatButton = document.getElementById('btn-format-code');

    const plcVisualMode = window.App?.plcEditor?.program?.mode === 'ladder' || window.App?.plcEditor?.program?.mode === 'st';
    if (hexTab) {
      hexTab.classList.toggle('active', canEnable);
      hexTab.setAttribute('aria-selected', String(canEnable));
    }
    if (codeTab && !plcVisualMode) {
      codeTab.classList.toggle('active', !canEnable);
      codeTab.setAttribute('aria-selected', String(!canEnable));
    }
    if (mobileHexBtn) {
      mobileHexBtn.classList.toggle('active', canEnable);
      mobileHexBtn.textContent = canEnable ? 'Code' : 'Hex';
    }
    if (editorContainer) editorContainer.hidden = canEnable;
    if (editorTabs) editorTabs.hidden = canEnable;
    if (hexViewer) hexViewer.hidden = !canEnable;
    if (formatButton && !plcVisualMode) {
      formatButton.style.display = canEnable ? 'none' : '';
    }

    this._updateFooterLanguage(board);

    if (canEnable) {
      this.renderHexCode();
    } else {
      this.editor?.layout?.();
    }
  },

  _assembleForHexView(board, code) {
    if (board === 'intel_8085') {
      if (typeof window.Intel8085Assembler === 'undefined') {
        return { board, archLabel: 'Intel 8085', compiledFromC: false, error: 'Intel 8085 assembler not loaded.' };
      }
      const result = window.Intel8085Assembler.assemble(code || '');
      return { board, archLabel: 'Intel 8085', compiledFromC: false, result };
    }
    if (board === 'intel_8051') {
      let asmCode = code || '';
      let compiledFromC = false;
      if (typeof window.Intel8051C !== 'undefined' && window.Intel8051C.sniff(asmCode)) {
        compiledFromC = true;
        const cr = window.Intel8051C.compile(asmCode);
        if (cr.error) {
          return {
            board,
            archLabel: 'Intel 8051 (C51)',
            compiledFromC: true,
            result: {
              code: new Uint8Array(),
              errors: [{ line: cr.line || 1, message: cr.error }],
              labels: {},
              entryPoint: 0,
              segments: [],
              listing: [],
            },
          };
        }
        asmCode = cr.asm;
      }
      if (typeof window.Intel8051Assembler === 'undefined') {
        return { board, archLabel: 'Intel 8051', compiledFromC, error: 'Intel 8051 assembler not loaded.' };
      }
      const result = window.Intel8051Assembler.assemble(asmCode);
      return {
        board,
        archLabel: compiledFromC ? 'Intel 8051 (C51 → ASM)' : 'Intel 8051',
        compiledFromC,
        result,
      };
    }
    return { board, archLabel: board, compiledFromC: false, error: 'Select Intel 8085 or Intel 8051 to view hex code.' };
  },

  _getNormalizedSegments(result) {
    if (!result) return [];
    if (Array.isArray(result.segments) && result.segments.length > 0) {
      return result.segments.filter(s => s && s.data && s.data.length > 0);
    }
    const raw = Array.from(result.code || []);
    if (raw.length === 0) return [];
    return [{ addr: result.entryPoint || 0, data: raw }];
  },

  _formatIntelHex(segments) {
    const hex2 = (n) => (n & 0xFF).toString(16).toUpperCase().padStart(2, '0');
    const hex4 = (n) => (n & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
    const records = [];
    for (const seg of segments) {
      const data = seg.data || [];
      for (let i = 0; i < data.length; i += 16) {
        const chunk = data.slice(i, i + 16);
        const addr = (seg.addr + i) & 0xFFFF;
        const len = chunk.length;
        let sum = len + ((addr >> 8) & 0xFF) + (addr & 0xFF);
        let payload = '';
        for (const b of chunk) {
          const byte = b & 0xFF;
          sum += byte;
          payload += hex2(byte);
        }
        const cksum = ((~sum + 1) & 0xFF);
        records.push(`:${hex2(len)}${hex4(addr)}00${payload}${hex2(cksum)}`);
      }
    }
    records.push(':00000001FF');
    return records.join('\n');
  },

  _formatHexDump(segments) {
    if (!segments.length) return '';
    const hex2 = (n) => (n & 0xFF).toString(16).toUpperCase().padStart(2, '0');
    const hex4 = (n) => (n & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
    const out = [];
    for (let s = 0; s < segments.length; s++) {
      const seg = segments[s];
      const data = seg.data || [];
      if (segments.length > 1 || seg.addr !== 0) {
        out.push(`; Segment ORG ${hex4(seg.addr)}H (${data.length} byte${data.length === 1 ? '' : 's'})`);
      }
      for (let i = 0; i < data.length; i += 16) {
        const chunk = data.slice(i, i + 16);
        const addr = hex4(seg.addr + i);
        const hexParts = [];
        let ascii = '';
        for (let c = 0; c < 16; c++) {
          if (c === 8) hexParts.push('');
          if (c < chunk.length) {
            const b = chunk[c] & 0xFF;
            hexParts.push(hex2(b));
            ascii += (b >= 32 && b <= 126) ? String.fromCharCode(b) : '.';
          } else {
            hexParts.push('  ');
            ascii += ' ';
          }
        }
        out.push(`${addr}:  ${hexParts.join(' ')}  |${ascii}|`);
      }
      if (s < segments.length - 1) out.push('');
    }
    return out.join('\n');
  },

  _formatListingText(listing) {
    if (!listing || !listing.length) return '';
    const hex2 = (n) => (n & 0xFF).toString(16).toUpperCase().padStart(2, '0');
    const hex4 = (n) => (n & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
    return listing.map((row) => {
      const ln = String(row.line).padStart(3, ' ');
      const addr = row.addr !== null && row.addr !== undefined ? hex4(row.addr) : '    ';
      const bytes = (row.bytes || []).map(hex2).join(' ').padEnd(11, ' ');
      return `${ln}  ${addr}  ${bytes}  ${row.source || ''}`;
    }).join('\n');
  },

  _highlightAsmSource(src) {
    const raw = String(src || '');
    const semi = raw.indexOf(';');
    if (semi < 0) return this._escHtml(raw);
    const codePart = raw.slice(0, semi);
    const cmtPart = raw.slice(semi);
    return `${this._escHtml(codePart)}<span class="asm-hex-cmt">${this._escHtml(cmtPart)}</span>`;
  },

  renderHexCode() {
    const board = this._getBoardType();
    const code = this.getCombinedCode() || this.getCode() || '';
    const assembled = this._assembleForHexView(board, code);

    const archEl = document.getElementById('asm-hex-arch');
    const statsEl = document.getElementById('asm-hex-stats');
    const errEl = document.getElementById('asm-hex-errors');

    if (archEl) archEl.textContent = assembled.archLabel;

    if (assembled.error) {
      this._lastHexData = null;
      if (statsEl) statsEl.textContent = 'Unavailable';
      if (errEl) {
        errEl.hidden = false;
        errEl.textContent = assembled.error;
      }
      this._renderHexContent();
      return;
    }

    const res = assembled.result || {};
    const segments = this._getNormalizedSegments(res);
    const totalBytes = segments.reduce((sum, s) => sum + s.data.length, 0);
    const errors = Array.isArray(res.errors) ? res.errors : [];
    const entryHex = (res.entryPoint || 0).toString(16).toUpperCase().padStart(4, '0');

    this._lastHexData = {
      board,
      archLabel: assembled.archLabel,
      compiledFromC: assembled.compiledFromC,
      totalBytes,
      entryPoint: res.entryPoint || 0,
      listing: Array.isArray(res.listing) ? res.listing : [],
      segments,
      labels: res.labels || {},
      errors,
      dumpText: this._formatHexDump(segments),
      ihexText: this._formatIntelHex(segments),
      listingText: this._formatListingText(res.listing || []),
    };

    if (statsEl) {
      const errNote = errors.length ? ` · ${errors.length} error${errors.length === 1 ? '' : 's'}` : '';
      statsEl.textContent = `${totalBytes} byte${totalBytes === 1 ? '' : 's'} · ORG ${entryHex}H${errNote}`;
    }
    if (errEl) {
      if (errors.length > 0) {
        errEl.hidden = false;
        errEl.textContent = errors.map(e => `Line ${e.line}: ${e.message}`).join('\n');
      } else {
        errEl.hidden = true;
        errEl.textContent = '';
      }
    }

    this._renderHexContent();
  },

  _renderHexContent() {
    const contentEl = document.getElementById('asm-hex-content');
    if (!contentEl) return;

    const data = this._lastHexData;
    if (!data) {
      contentEl.innerHTML = '<div class="asm-hex-empty">No machine code generated.</div>';
      return;
    }

    const hex2 = (n) => (n & 0xFF).toString(16).toUpperCase().padStart(2, '0');
    const hex4 = (n) => (n & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');

    if (this._hexViewFormat === 'dump') {
      if (!data.segments.length) {
        contentEl.innerHTML = '<div class="asm-hex-empty">No machine bytes emitted yet. Write assembly instructions in the Code tab.</div>';
        return;
      }
      contentEl.innerHTML = `<pre class="asm-hex-dump">${this._escHtml(data.dumpText)}</pre>`;
      return;
    }

    if (this._hexViewFormat === 'ihex') {
      if (!data.segments.length) {
        contentEl.innerHTML = '<div class="asm-hex-empty">No machine bytes emitted yet. Write assembly instructions in the Code tab.</div>';
        return;
      }
      contentEl.innerHTML = `<pre class="asm-hex-ihex">${this._escHtml(data.ihexText)}</pre>`;
      return;
    }

    // Default: Listing view (Line | Address | Hex Code | Assembly Source)
    const errLines = new Set((data.errors || []).map(e => e.line));
    if (!data.listing.length) {
      contentEl.innerHTML = '<div class="asm-hex-empty">Editor is empty. Write assembly instructions in the Code tab to inspect their hex opcodes.</div>';
      return;
    }

    const rowsHtml = data.listing.map((row) => {
      const bytesStr = (row.bytes || []).map(hex2).join(' ');
      const addrStr = row.addr !== null && row.addr !== undefined ? hex4(row.addr) : '';
      const isEmpty = !bytesStr && !addrStr && !(row.source || '').trim();
      const isErr = errLines.has(row.line);
      const cls = `asm-hex-row${isEmpty ? ' is-empty' : ''}${isErr ? ' is-error' : ''}`;
      return `<tr class="${cls}" data-line="${row.line}" title="${data.compiledFromC ? '' : 'Click to jump to line in Code tab'}">
        <td class="asm-hex-col-ln">${row.line}</td>
        <td class="asm-hex-col-addr">${addrStr}</td>
        <td class="asm-hex-col-bytes">${this._escHtml(bytesStr)}</td>
        <td class="asm-hex-col-src">${this._highlightAsmSource(row.source)}</td>
      </tr>`;
    }).join('');

    const labelEntries = Object.entries(data.labels || {});
    const symbolsHtml = labelEntries.length > 0
      ? `<div class="asm-hex-symbols"><span class="asm-hex-symbols-title">Symbols</span>${labelEntries
        .map(([name, addr]) => `<span class="asm-hex-sym"><span class="asm-hex-sym-name">${this._escHtml(name)}</span><span class="asm-hex-sym-addr">${hex4(addr)}H</span></span>`)
        .join('')}</div>`
      : '';

    contentEl.innerHTML = `
      <table class="asm-hex-table" aria-label="Assembly to Hex Code listing">
        <thead>
          <tr>
            <th class="asm-hex-col-ln">Ln</th>
            <th class="asm-hex-col-addr">Addr</th>
            <th class="asm-hex-col-bytes">Hex Code</th>
            <th class="asm-hex-col-src">Assembly</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      ${symbolsHtml}
    `;
  },

  async _copyHexOutput() {
    const data = this._lastHexData;
    if (!data) return;
    let text = '';
    let label = 'Hex code';
    if (this._hexViewFormat === 'ihex') {
      text = data.ihexText;
      label = 'Intel HEX';
    } else if (this._hexViewFormat === 'dump') {
      text = data.dumpText;
      label = 'Hex dump';
    } else {
      text = data.listingText;
      label = 'Hex listing';
    }
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      window.App?.showToast?.(`${label} copied to clipboard`, 'success');
    } catch {
      window.App?.showToast?.('Failed to copy hex output', 'warning');
    }
  },

  _downloadHexFile() {
    const data = this._lastHexData;
    if (!data || !data.segments.length) {
      window.App?.showToast?.('No machine hex bytes to download', 'warning');
      return;
    }
    const base = (this.activeFile || 'program').replace(/\.[^.]+$/, '');
    const filename = `${base}.hex`;
    const blob = new Blob([data.ihexText + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    window.App?.showToast?.(`Downloaded ${filename}`, 'success');
  },

  dispose() {
    if (this.editor) {
      this.editor.dispose();
      this.editor = null;
    }
    for (const entry of Object.values(this.files)) {
      if (entry.model) entry.model.dispose();
    }
    this.files = {};
    this._fileStates = {};
    this._openTabs = new Set();
    if (this._fallbackTA) {
      this._fallbackTA.remove();
      this._fallbackTA = null;
    }
  }
};

window.EditorManager = EditorManager;