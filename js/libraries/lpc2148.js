/**
 * LPC2148 Register-Level Plugin for ArduSim
 *
 * Provides authentic NXP LPC2148 ARM7TDMI-S register definitions, C-to-JS
 * transpilation, and peripheral runtime simulation:
 *   - GPIO (IO0/IO1) & Fast GPIO (FIO0/FIO1)
 *   - Pin Connect Block (PINSEL0, PINSEL1, PINSEL2)
 *   - UART0 & UART1 (TX/RX, DLAB, LSR, FCR, IER, IIR)
 *   - Timer0 & Timer1 (TCR, TC, PR, PC, MCR, MR0..3, IR, EMR)
 *   - PWM (PWMTCR, PWMPR, PWMMCR, PWMMR0..6, PWMPCR, PWMLER)
 *   - 10-bit ADC0 (AD0CR bitmask channel select, BURST, AD0GDR, AD0DR0..7, AD0STAT)
 *   - 10-bit DAC (DACR -> P0.25/AOUT 0..3.3V + DSO sub-frame history)
 *   - SPI0 (S0SPCR/S0CR, S0SPSR/S0SR, S0SPDR/S0DR, S0SPCCR/S0CPSR)
 *   - I2C0 (I2C0CONSET, I2C0CONCLR, I2C0STAT, I2C0DAT, I2C0SCLL, I2C0SCLH)
 *   - VIC (VICIntEnable, VICIntEnClr, VICVectAddr0..15, VICVectCntl0..15, IRQ dispatch)
 *   - PLL & VPBDIV, Watchdog Timer (WDT), and Real-Time Clock (RTC)
 */
(function () {
  var R = {
    // Legacy GPIO
    IO0PIN: 0xE0028000, IO0SET: 0xE0028004, IO0DIR: 0xE0028008, IO0CLR: 0xE002800C,
    IO1PIN: 0xE0029000, IO1SET: 0xE0029004, IO1DIR: 0xE0029008, IO1CLR: 0xE002900C,
    // Fast GPIO
    FIO0DIR: 0x3FFFC000, FIO0MASK: 0x3FFFC010, FIO0PIN: 0x3FFFC014, FIO0SET: 0x3FFFC018, FIO0CLR: 0x3FFFC01C,
    FIO1DIR: 0x3FFFC020, FIO1MASK: 0x3FFFC030, FIO1PIN: 0x3FFFC034, FIO1SET: 0x3FFFC038, FIO1CLR: 0x3FFFC03C,
    // Pin Connect Block
    PINSEL0: 0xE002C000, PINSEL1: 0xE002C004, PINSEL2: 0xE002C014,
    // UART0 (note: RBR/THR/DLL share 0xE000C000; DLM/IER share 0xE000C004; IIR/FCR share 0xE000C008)
    U0RBR: 0xE000C000, U0THR: 0xE000C000, U0DLL: 0xE000C000,
    U0DLM: 0xE000C004, U0IER: 0xE000C004, U0IIR: 0xE000C008, U0FCR: 0xE000C008,
    U0LCR: 0xE000C00C, U0LSR: 0xE000C014, U0TER: 0xE000C030,
    // UART1
    U1RBR: 0xE0010000, U1THR: 0xE0010000, U1DLL: 0xE0010000,
    U1DLM: 0xE0010004, U1IER: 0xE0010004, U1IIR: 0xE0010008, U1FCR: 0xE0010008,
    U1LCR: 0xE001000C, U1LSR: 0xE0010014, U1TER: 0xE0010030,
    // Timer0
    T0IR: 0xE0004000, T0TCR: 0xE0004004, T0TC: 0xE0004008, T0PR: 0xE000400C,
    T0PC: 0xE0004010, T0MCR: 0xE0004014, T0MR0: 0xE0004018, T0MR1: 0xE000401C,
    T0MR2: 0xE0004020, T0MR3: 0xE0004024, T0CCR: 0xE0004028, T0CR0: 0xE000402C,
    T0EMR: 0xE000403C,
    // Timer1
    T1IR: 0xE0008000, T1TCR: 0xE0008004, T1TC: 0xE0008008, T1PR: 0xE000800C,
    T1PC: 0xE0008010, T1MCR: 0xE0008014, T1MR0: 0xE0008018, T1MR1: 0xE000801C,
    T1MR2: 0xE0008020, T1MR3: 0xE0008024, T1CCR: 0xE0008028, T1CR0: 0xE000802C,
    T1EMR: 0xE000803C,
    // PWM
    PWMIR: 0xE0014000, PWMTCR: 0xE0014004, PWMTC: 0xE0014008, PWMPR: 0xE001400C,
    PWMPC: 0xE0014010, PWMMCR: 0xE0014014, PWMMR0: 0xE0014018, PWMMR1: 0xE001401C,
    PWMMR2: 0xE0014020, PWMMR3: 0xE0014024, PWMMR4: 0xE0014040, PWMMR5: 0xE0014044,
    PWMMR6: 0xE0014048, PWMPCR: 0xE001404C, PWMLER: 0xE0014050,
    // ADC0
    AD0CR: 0xE0034000, AD0GDR: 0xE0034004, AD0INTEN: 0xE003400C,
    AD0DR0: 0xE0034010, AD0DR1: 0xE0034014, AD0DR2: 0xE0034018, AD0DR3: 0xE003401C,
    AD0DR4: 0xE0034020, AD0DR5: 0xE0034024, AD0DR6: 0xE0034028, AD0DR7: 0xE003402C,
    AD0STAT: 0xE0034030,
    // DAC
    DACR: 0xE000C500,
    // SPI0 (both short and NXP S0SP* names)
    S0CR: 0xE0020000, S0SPCR: 0xE0020000,
    S0SR: 0xE0020004, S0SPSR: 0xE0020004,
    S0DR: 0xE0020008, S0SPDR: 0xE0020008,
    S0SPCCR: 0xE002000C, S0CPSR: 0xE0020010,
    // I2C0
    I2C0CONSET: 0xE001C000, I2C0STAT: 0xE001C004, I2C0DAT: 0xE001C008,
    I2C0ADR: 0xE001C00C, I2C0SCLL: 0xE001C010, I2C0SCLH: 0xE001C014,
    I2C0CONCLR: 0xE001C018,
    // System Control / PLL / External Interrupts
    PLLCON: 0xE01FC080, PLLCFG: 0xE01FC084, PLLSTAT: 0xE01FC088, PLLFEED: 0xE01FC08C,
    PCONP: 0xE01FC0C4, VPBDIV: 0xE01FC100,
    EXTINT: 0xE01FC140, EXTMODE: 0xE01FC148, EXTPOLAR: 0xE01FC14C,
    SCS: 0xE01FC1A0,
    PCLKSEL0: 0xE001C1A4, PCLKSEL1: 0xE001C1A8,
    // Watchdog
    WDMOD: 0xE0000000, WDTC: 0xE0000004, WDFEED: 0xE0000008, WDTV: 0xE000000C,
    // RTC
    ILR: 0xE0024000, CTC: 0xE0024004, CCR: 0xE0024008, CIIR: 0xE002400C, AMR: 0xE0024010,
    CTIME0: 0xE0024014, CTIME1: 0xE0024018, CTIME2: 0xE002401C,
    SEC: 0xE0024020, MIN: 0xE0024024, HOUR: 0xE0024028, DOM: 0xE002402C,
    DOW: 0xE0024030, DOY: 0xE0024034, MONTH: 0xE0024038, YEAR: 0xE002403C,
    // VIC
    VICIRQStatus: 0xFFFFF000, VICFIQStatus: 0xFFFFF004, VICRawIntr: 0xFFFFF008,
    VICIntSelect: 0xFFFFF00C, VICIntEnable: 0xFFFFF010, VICIntEnClr: 0xFFFFF014,
    VICSoftInt: 0xFFFFF018, VICSoftIntClear: 0xFFFFF01C,
    VICVectAddr: 0xFFFFF030, VICDefVectAddr: 0xFFFFF034
  };
  for (var _vi = 0; _vi < 16; _vi++) {
    R['VICVectAddr' + _vi] = 0xFFFFF100 + _vi * 4;
    R['VICVectCntl' + _vi] = 0xFFFFF200 + _vi * 4;
  }

  var constants = Object.assign({}, R, {
    LED1: 12,
    LED2: 13,
    LED3: 14,
    LED4: 15,
    LSR_DR: 0x01,
    LSR_THRE: 0x20,
    LSR_TEMT: 0x40,
    ADC_CR_START: (1 << 24),
    ADC_CR_BURST: (1 << 16),
    ADC_CR_PDN: (1 << 21),
    PINSEL0_TXD0: (1 << 0),
    PINSEL0_RXD0: (1 << 2),
    PINSEL0_TXD1: (1 << 4),
    PINSEL0_RXD1: (1 << 6),
    PINSEL0_SCK0: (1 << 8),
    PINSEL0_MISO0: (1 << 10),
    PINSEL0_MOSI0: (1 << 12),
    PINSEL0_SSEL0: (1 << 14),
  });

  var regNames = Object.keys(R).sort(function (a, b) { return b.length - a.length; });
  var regPat = '\\b(' + regNames.join('|') + ')\\b';
  function _hx(name) { return '0x' + (R[name] >>> 0).toString(16); }

  window.ArduinoLibs = window.ArduinoLibs || {};
  window.ArduinoLibs['LPC2148'] = {
    classes: [],
    includes: [],
    priority: 2,
    constants: constants,

    transpile: [
      [/\b__irq\b/g, ''],
      [/\b__attribute__\s*\(\([^)]*\)\)/g, ''],
      [/\b(?<!function\s)delay_ms\s*\(/g, 'await delay('],
      [/\b(?<!function\s)delay_us\s*\(/g, 'await delayMicroseconds('],

      // Compound assignments: REG |=/&=/^=/<</>>=/&=~ EXPR
      [new RegExp(regPat + '\\s*\\|=\\s*([^;/]+)', 'g'),
       function (m, r, v) { return '_regW(' + _hx(r) + ', _regR(' + _hx(r) + ') | (' + v.trim() + '))'; }],
      [new RegExp(regPat + '\\s*&=\\s*~\\s*\\(([^)]+)\\)', 'g'),
       function (m, r, v) { return '_regW(' + _hx(r) + ', _regR(' + _hx(r) + ') & ~(' + v + '))'; }],
      [new RegExp(regPat + '\\s*&=\\s*~\\s*(\\S+)', 'g'),
       function (m, r, v) { return '_regW(' + _hx(r) + ', _regR(' + _hx(r) + ') & ~(' + v + '))'; }],
      [new RegExp(regPat + '\\s*&=\\s*([^;/]+)', 'g'),
       function (m, r, v) { return '_regW(' + _hx(r) + ', _regR(' + _hx(r) + ') & (' + v.trim() + '))'; }],
      [new RegExp(regPat + '\\s*\\^=\\s*([^;/]+)', 'g'),
       function (m, r, v) { return '_regW(' + _hx(r) + ', _regR(' + _hx(r) + ') ^ (' + v.trim() + '))'; }],
      [new RegExp(regPat + '\\s*<<=\\s*([^;/]+)', 'g'),
       function (m, r, v) { return '_regW(' + _hx(r) + ', _regR(' + _hx(r) + ') << (' + v.trim() + '))'; }],
      [new RegExp(regPat + '\\s*>>=\\s*([^;/]+)', 'g'),
       function (m, r, v) { return '_regW(' + _hx(r) + ', _regR(' + _hx(r) + ') >> (' + v.trim() + '))'; }],

      // Simple assignment: REG = EXPR (negative lookahead skips ==)
      [new RegExp(regPat + '\\s*=(?!=)\\s*([^;/]+)', 'g'),
       function (m, r, v) { return '_regW(' + _hx(r) + ', (' + v.trim() + '))'; }],

      // Register reads (rvalue) — only if not already inside _regW/_regR
      [new RegExp('(?<!_reg[WR]\\()' + regPat, 'g'),
       function (m, r) { return R[r] >= 0x10000 ? '_regR(' + _hx(r) + ')' : _hx(r); }],

      // Pointer-based register access
      [/\*\s*\(\s*\(\s*volatile\s+(?:unsigned\s+)?(?:long|int|short|char)\s*\*\s*\)\s*(0x[0-9A-Fa-f]+)\s*\)\s*=(?!=)\s*([^;]+)/g,
       '_regW($1, ($2))'],
      [/\*\s*\(\s*\(\s*volatile\s+(?:unsigned\s+)?(?:long|int|short|char)\s*\*\s*\)\s*(0x[0-9A-Fa-f]+)\s*\)/g,
       '_regR($1)'],
    ],

    runtime: function (self) {
      var regs = {};
      // Default reset register values
      regs[0xE0028000] = 0; // IO0PIN
      regs[0xE0028008] = 0; // IO0DIR
      regs[0xE0029000] = 0; // IO1PIN
      regs[0xE0029008] = 0; // IO1DIR
      regs[0x3FFFC010] = 0; // FIO0MASK
      regs[0x3FFFC030] = 0; // FIO1MASK
      regs[0xE000C008] = 0x01; // U0IIR (no pending int)
      regs[0xE0010008] = 0x01; // U1IIR
      regs[0xE000C030] = 0x80; // U0TER (TXEN=1)
      regs[0xE0010030] = 0x80; // U1TER (TXEN=1)
      regs[0xE002C000] = 0; // PINSEL0
      regs[0xE002C004] = 0; // PINSEL1
      regs[0xE001C004] = 0xF8; // I2C0STAT (idle)
      regs[0xE002000C] = 8; // S0SPCCR
      regs[0xE01FC080] = 0; // PLLCON
      regs[0xE01FC084] = 0; // PLLCFG
      regs[0xE01FC088] = 0x0400; // PLLSTAT (PLOCK=1 default in sim)
      regs[0xE01FC0C4] = 0xFFFFFFFF; // PCONP
      regs[0xE01FC100] = 0; // VPBDIV (1/4 = 15 MHz)
      // Default RTC values (2026-01-01 12:00:00)
      regs[0xE0024020] = 0;    // SEC
      regs[0xE0024024] = 0;    // MIN
      regs[0xE0024028] = 12;   // HOUR
      regs[0xE002402C] = 1;    // DOM
      regs[0xE0024030] = 4;    // DOW
      regs[0xE0024034] = 1;    // DOY
      regs[0xE0024038] = 1;    // MONTH
      regs[0xE002403C] = 2026; // YEAR

      self._dacVoltages = {};
      var _ccInit = typeof window !== 'undefined' ? window.CircuitCanvas : null;
      if (_ccInit && Array.isArray(_ccInit.components)) {
        _ccInit.components.forEach(function (c) {
          if (c.type === 'lpc2148') c._dacHistory = [];
        });
      }

      var cclkHz = 60000000;
      var pclkHz = 15000000;
      var pllFeedPrev = 0;
      var wdtFeedPrev = 0;
      var wdtSubMs = 0;
      var rtcSubMs = 0;
      var lastSimMs = self.simTime || 0;
      var timerFract = { 0xE0004000: 0, 0xE0008000: 0, 0xE0014000: 0 };
      var s0srReadAfterSpif = false;
      var irqInProgress = {};
      var uartDll = [0, 0];
      var uartDlm = [0, 0];

      // I2C0 state machine state
      var i2cState = {
        con: 0,
        addr: 0,
        txBuf: [],
        rxQueue: [],
        regPtr: 0,
      };

      function _updateClocks() {
        var pllStat = regs[0xE01FC088] || 0;
        var msel = pllStat & 0x1F;
        var pllActive = (pllStat & (1 << 8)) && (pllStat & (1 << 9));
        cclkHz = pllActive ? (12000000 * (msel + 1)) : 60000000;
        var vpb = (regs[0xE01FC100] || 0) & 0x03;
        if (vpb === 1) pclkHz = cclkHz;
        else if (vpb === 2) pclkHz = Math.floor(cclkHz / 2);
        else pclkHz = Math.floor(cclkHz / 4);
      }

      function _syncUartBaud(idx) {
        var div = ((uartDlm[idx] & 0xFF) << 8) | (uartDll[idx] & 0xFF);
        if (div <= 0) return;
        var fdrAddr = idx === 0 ? 0xE000C028 : 0xE0010028;
        var fdr = regs[fdrAddr] || 0;
        var mul = (fdr >> 4) & 0x0F;
        var divAdd = fdr & 0x0F;
        var fdrFactor = (mul > 0 && divAdd > 0) ? (mul / (mul + divAdd)) : 1;
        var rawBaud = (pclkHz * fdrFactor) / (16 * div);
        var stdBauds = [300, 1200, 2400, 4800, 9600, 14400, 19200, 28800, 38400, 57600, 115200];
        var best = null;
        var bestErr = Infinity;
        for (var i = 0; i < stdBauds.length; i++) {
          var err = Math.abs(rawBaud - stdBauds[i]) / stdBauds[i];
          if (err < bestErr) { bestErr = err; best = stdBauds[i]; }
        }
        if (best !== null && bestErr <= 0.035 && (idx === 0 || self.serialBaud == null)) {
          self.serialBaud = best;
        }
      }

      function _uartHandler(ch) {
        if (self._serialLog) self._serialLog(String.fromCharCode(ch));
      }

      function _uartHasRx(idx) {
        var buf = idx === 0 ? self._lpc2148_uart0_rx : self._lpc2148_uart1_rx;
        if (buf && buf.length > 0) return true;
        if (self.serialInputBuffer && self.serialInputBuffer.length > 0) return true;
        return false;
      }

      function _uartPopRx(idx) {
        var buf = idx === 0 ? self._lpc2148_uart0_rx : self._lpc2148_uart1_rx;
        if (buf && buf.length > 0) return buf.shift();
        if (self.serialInputBuffer && self.serialInputBuffer.length > 0) {
          return self.serialInputBuffer.shift().charCodeAt(0);
        }
        return 0;
      }

      function _syncPortPin(port, bit, v) {
        var k = 'pin_P' + port + '_' + bit;
        self.pinStates[k] = v;
        if (port === 0) self.pinStates['pin_' + bit] = v;
        self._emitPinChange(k, v);
      }

      function _syncPortDir(port, dirVal, mask) {
        var startBit = port === 0 ? 0 : 16;
        var ps0 = regs[0xE002C000] || 0;
        var ps1 = regs[0xE002C004] || 0;
        for (var b = startBit; b < 32; b++) {
          if (mask && (mask & (1 << b))) continue;
          if (port === 0) {
            var psVal = b < 16 ? ((ps0 >>> (b * 2)) & 0x03) : ((ps1 >>> ((b - 16) * 2)) & 0x03);
            if (psVal !== 0) continue; // Preserve peripheral function (SPI/I2C/UART/PWM/ADC/DAC)
            if (b === 25 && self._dacVoltages && self._dacVoltages['pin_25'] !== undefined) continue;
          }
          var mode = (dirVal & (1 << b)) ? 'OUTPUT' : 'INPUT';
          self.pinModes['pin_P' + port + '_' + b] = mode;
          if (port === 0) self.pinModes['pin_' + b] = mode;
        }
      }

      function _syncPortPinsValue(port, val, mask) {
        var startBit = port === 0 ? 0 : 16;
        for (var b = startBit; b < 32; b++) {
          if (mask && (mask & (1 << b))) continue;
          var nv = (val & (1 << b)) ? 1 : 0;
          var k = 'pin_P' + port + '_' + b;
          if (self.pinStates[k] !== nv) {
            _syncPortPin(port, b, nv);
          }
        }
      }

      function _readPortPins(port) {
        var basePin = port === 0 ? 0xE0028000 : 0xE0029000;
        var baseDir = port === 0 ? 0xE0028008 : 0xE0029008;
        var val = regs[basePin] || 0;
        var dir = regs[baseDir] || 0;
        var _sim = typeof window !== 'undefined' ? window.ArduinoSim : null;
        var startBit = port === 0 ? 0 : 16;
        for (var bit = startBit; bit < 32; bit++) {
          if (dir & (1 << bit)) continue; // driven output already reflected in regs[basePin]
          if (port === 0 && bit === 25 && self.pinModes['pin_25'] === 'DAC') continue;
          var pk = 'pin_P' + port + '_' + bit;
          var ps = self.pinStates[pk];
          if (ps === undefined && port === 0) ps = self.pinStates['pin_' + bit];
          if ((!ps || ps <= 0) && _sim && _sim.pinStates) {
            var gp = _sim.pinStates[pk] || (port === 0 ? _sim.pinStates['pin_' + bit] : 0);
            if (gp && gp > 0) ps = gp;
          }
          if (ps && ps > 0) val |= (1 << bit);
          else val &= ~(1 << bit);
        }
        regs[basePin] = val >>> 0;
        return regs[basePin];
      }

      function _fireIrq(irqNum) {
        var bit = 1 << irqNum;
        regs[0xFFFFF008] = (regs[0xFFFFF008] || 0) | bit; // VICRawIntr
        var en = regs[0xFFFFF010] || 0;
        if (!(en & bit)) return;
        if (irqInProgress[irqNum]) return;
        regs[0xFFFFF000] = (regs[0xFFFFF000] || 0) | bit; // VICIRQStatus

        var isr = null;
        for (var slot = 0; slot < 16; slot++) {
          var cntl = regs[0xFFFFF200 + slot * 4] || 0;
          if ((cntl & 0x20) && (cntl & 0x1F) === irqNum) {
            isr = regs[0xFFFFF100 + slot * 4];
            break;
          }
        }
        if (typeof isr !== 'function') isr = regs[0xFFFFF034]; // VICDefVectAddr
        if (typeof isr === 'function') {
          irqInProgress[irqNum] = true;
          try {
            var res = isr();
            if (res && typeof res.then === 'function') {
              res.then(function () { irqInProgress[irqNum] = false; }, function () { irqInProgress[irqNum] = false; });
            } else {
              irqInProgress[irqNum] = false;
            }
          } catch (_e) {
            irqInProgress[irqNum] = false;
          }
        }
      }

      function _stepTimerBlock(base, irqNum, deltaMs) {
        var tcr = regs[base + 0x04] || 0;
        if (!(tcr & 1) || deltaMs <= 0) return;
        var pr = (regs[base + 0x0C] || 0) >>> 0;
        var ticksFloat = (deltaMs * (pclkHz / 1000)) + (timerFract[base] || 0);
        var pclkTicks = Math.floor(ticksFloat);
        timerFract[base] = ticksFloat - pclkTicks;
        if (pclkTicks <= 0) return;

        var totalPc = (regs[base + 0x10] || 0) + pclkTicks;
        var div = pr + 1;
        var tcInc = Math.floor(totalPc / div);
        regs[base + 0x10] = totalPc % div;
        if (tcInc <= 0) return;

        var prevTc = regs[base + 0x08] || 0;
        var nextTc = prevTc + tcInc;
        var mcr = regs[base + 0x14] || 0;
        var mrOffsets = [0x18, 0x1C, 0x20, 0x24];
        var didReset = false;

        for (var mi = 0; mi < 4; mi++) {
          var mrVal = regs[base + mrOffsets[mi]] || 0;
          if (mrVal > 0 && prevTc < mrVal && nextTc >= mrVal) {
            var shift = mi * 3;
            if (mcr & (1 << shift)) { // MRxI: Interrupt
              regs[base] = (regs[base] || 0) | (1 << mi);
              if (irqNum !== null) _fireIrq(irqNum);
            }
            if (mcr & (1 << (shift + 1))) { // MRxR: Reset
              nextTc = mrVal > 0 ? (nextTc % mrVal) : 0;
              didReset = true;
            }
            if (mcr & (1 << (shift + 2))) { // MRxS: Stop
              regs[base + 0x04] = tcr & ~1;
              nextTc = mrVal;
            }
          }
        }
        regs[base + 0x08] = (didReset ? nextTc : nextTc) >>> 0;
      }

      function _advanceRtc(deltaMs) {
        if (!((regs[0xE0024008] || 0) & 1) || deltaMs <= 0) return; // CCR bit 0 = CLKEN
        rtcSubMs += deltaMs;
        if (rtcSubMs < 1000) return;
        var addSec = Math.floor(rtcSubMs / 1000);
        rtcSubMs %= 1000;
        var sec = (regs[0xE0024020] || 0) + addSec;
        var min = regs[0xE0024024] || 0;
        var hr = regs[0xE0024028] || 0;
        var dom = regs[0xE002402C] || 1;
        var dow = regs[0xE0024030] || 0;
        var doy = regs[0xE0024034] || 1;
        var mon = regs[0xE0024038] || 1;
        var yr = regs[0xE002403C] || 2026;
        while (sec >= 60) { sec -= 60; min++; }
        while (min >= 60) { min -= 60; hr++; }
        while (hr >= 24) { hr -= 24; dom++; dow = (dow + 1) % 7; doy++; }
        var dim = [31, (yr % 4 === 0 && (yr % 100 !== 0 || yr % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
        while (dom > (dim[(mon - 1) % 12] || 31)) {
          dom -= (dim[(mon - 1) % 12] || 31);
          mon++;
          if (mon > 12) { mon = 1; yr++; doy = 1; }
        }
        regs[0xE0024020] = sec;
        regs[0xE0024024] = min;
        regs[0xE0024028] = hr;
        regs[0xE002402C] = dom;
        regs[0xE0024030] = dow;
        regs[0xE0024034] = doy;
        regs[0xE0024038] = mon;
        regs[0xE002403C] = yr;
      }

      function _advanceWdt(deltaMs) {
        var wdmod = regs[0xE0000000] || 0;
        if (!(wdmod & 1) || deltaMs <= 0) return; // WDEN
        wdtSubMs += deltaMs;
        var ticks = Math.floor(wdtSubMs * (pclkHz / 4000)); // WDT clock = PCLK / 4
        if (ticks <= 0) return;
        wdtSubMs = 0;
        var tv = (regs[0xE000000C] || 0) - ticks;
        if (tv <= 0) {
          regs[0xE000000C] = 0;
          regs[0xE0000000] = wdmod | 0x04; // WDTOF
          if (wdmod & 0x02) { // WDRESET
            if (self._serialLog) self._serialLog('[LPC2148] Watchdog timeout reset!\n', 'system');
            if (typeof self.reset === 'function') self.reset();
          } else {
            _fireIrq(0);
          }
        } else {
          regs[0xE000000C] = tv >>> 0;
        }
      }

      function _advancePeripherals(virtualMs) {
        var now = self.simTime || 0;
        var deltaMs = Math.max(0, now - lastSimMs);
        lastSimMs = now;
        if (virtualMs && virtualMs > 0) {
          self.simTime = now + virtualMs;
          lastSimMs = self.simTime;
          deltaMs += virtualMs;
        }
        if (deltaMs <= 0) return;
        _stepTimerBlock(0xE0004000, 4, deltaMs);
        _stepTimerBlock(0xE0008000, 5, deltaMs);
        _stepTimerBlock(0xE0014000, 8, deltaMs);
        _advanceRtc(deltaMs);
        _advanceWdt(deltaMs);
      }

      // PWM1..PWM6 -> LPC2148 GPIO pins (P0.0, P0.7, P0.1, P0.8, P0.21, P0.9)
      var PWM_PIN_MAP = { 1: 0, 2: 7, 3: 1, 4: 8, 5: 21, 6: 9 };
      var PWM_MR_ADDR = { 1: 0xE001401C, 2: 0xE0014020, 3: 0xE0014024, 4: 0xE0014040, 5: 0xE0014044, 6: 0xE0014048 };
      function _updatePwmOutputs() {
        var tcr = regs[0xE0014004] || 0;
        if (!(tcr & 0x09)) return; // Counter + PWM enable
        var pcr = regs[0xE001404C] || 0;
        var mr0 = regs[0xE0014018] || 0;
        if (mr0 <= 0) return;
        for (var ch = 1; ch <= 6; ch++) {
          if (!(pcr & (1 << (8 + ch)))) continue;
          var pin = PWM_PIN_MAP[ch];
          var mr = regs[PWM_MR_ADDR[ch]] || 0;
          var duty = Math.max(0, Math.min(255, Math.round((mr / mr0) * 255)));
          self.pinModes['pin_P0_' + pin] = 'PWM';
          self.pinModes['pin_' + pin] = 'PWM';
          self.pinStates['pin_P0_' + pin] = duty;
          self.pinStates['pin_' + pin] = duty;
          self._emitPinChange('pin_P0_' + pin, duty);
        }
      }

      function _sampleAdcChannel(ch) {
        var pinId = 'P0_' + (26 + ch);
        var adc = 0;
        var cc = typeof window !== 'undefined' ? window.CircuitCanvas : null;
        var boardInst = cc && cc.components
          ? (typeof cc.getBoardInstByIndex === 'function'
              ? cc.getBoardInstByIndex(self.boardIndex || 0)
              : cc.components.find(function (c) { return c.type === 'lpc2148'; }))
          : null;
        if (boardInst && cc) {
          var v = cc.engine && typeof cc.engine.getVoltageAtPin === 'function'
            ? cc.engine.getVoltageAtPin(boardInst.id, pinId)
            : null;
          if (v !== null && Number.isFinite(v) && (v > 0 || (cc.wires && cc.wires.some(function (w) {
            return (w.from.instId === boardInst.id && w.from.pinId === pinId) ||
                   (w.to.instId === boardInst.id && w.to.pinId === pinId);
          })))) {
            adc = Math.max(0, Math.min(1023, Math.round((v / 3.3) * 1023)));
          } else if (typeof cc._readAnalogInput === 'function') {
            adc = Math.max(0, Math.min(1023, Math.round(cc._readAnalogInput(boardInst.id, pinId))));
          }
        } else {
          var raw = self.pinStates['pin_P0_' + (26 + ch)];
          if (raw === undefined) raw = self.pinStates['pin_' + (26 + ch)] || 0;
          adc = Math.max(0, Math.min(1023, Math.round(raw <= 3.3 && raw > 0 ? (raw / 3.3) * 1023 : raw)));
        }
        var res = ((adc & 0x3FF) << 6) | ((ch & 0x07) << 24) | (1 << 31);
        regs[0xE0034004] = res >>> 0;
        regs[0xE0034010 + ch * 4] = res >>> 0;
        regs[0xE0034030] = (regs[0xE0034030] || 0) | (1 << ch);
        if ((regs[0xE003400C] || 0) & (1 << ch)) _fireIrq(18);
        return res >>> 0;
      }

      function _spiTransfer(byteVal) {
        var tx = byteVal & 0xFF;
        var rx = 0;
        // Clock 8 bits MSB-first on P0.7 (SCK0), P0.9 (MOSI0), P0.8 (MISO0)
        for (var i = 7; i >= 0; i--) {
          _syncPortPin(0, 7, 0);
          _syncPortPin(0, 9, (tx >> i) & 1);
          _syncPortPin(0, 7, 1);
          var miso = self.pinStates['pin_P0_8'] || self.pinStates['pin_8'] || 0;
          rx = (rx << 1) | (miso ? 1 : 0);
        }
        _syncPortPin(0, 7, 0);
        regs[0xE0020004] = (regs[0xE0020004] || 0) | 0x80; // SPIF
        s0srReadAfterSpif = false;
        regs[0xE0020008] = rx & 0xFF;
      }

      function _i2cFetchReadBytes(addr, count) {
        if (addr === 0x68) {
          var cc = typeof window !== 'undefined' ? window.CircuitCanvas : null;
          var comps = (cc && Array.isArray(cc.components)) ? cc.components : [];
          var hasMpu = comps.some(function (c) { return c.type === 'mpu6050'; });
          var hasDs = comps.some(function (c) { return c.type === 'ds3231'; });
          if (hasDs && (!hasMpu || (i2cState.regPtr >= 0x00 && i2cState.regPtr <= 0x13)) && typeof self._ds3231ReadRegs === 'function') {
            return self._ds3231ReadRegs(i2cState.regPtr, count);
          }
          if (typeof self._mpuReadRegs === 'function') {
            return self._mpuReadRegs(i2cState.regPtr, count);
          }
        }
        if (addr === 0x23) {
          var cc2 = typeof window !== 'undefined' ? window.CircuitCanvas : null;
          var bh = cc2 && cc2.components ? cc2.components.find(function (c) { return c.type === 'bh1750'; }) : null;
          var lux = bh ? ((bh.runtimeState && bh.runtimeState.lux !== undefined) ? bh.runtimeState.lux : (bh.props ? bh.props.lux : 400)) : 400;
          var rawLux = Math.max(0, Math.min(65535, Math.round(lux * 1.2)));
          return [(rawLux >> 8) & 0xFF, rawLux & 0xFF];
        }
        return [0, 0, 0, 0, 0, 0];
      }

      function _i2cHandleConSet(val) {
        i2cState.con |= (val & 0x7C);
        if (val & 0x20) { // STA
          var curStat = regs[0xE001C004] || 0xF8;
          regs[0xE001C004] = (curStat === 0xF8) ? 0x08 : 0x10;
          i2cState.con |= 0x08; // SI
          i2cState.txBuf = [];
        }
        if (val & 0x10) { // STO
          i2cState.con &= ~0x10;
          regs[0xE001C004] = 0xF8;
          i2cState.rxQueue = [];
        }
        regs[0xE001C000] = i2cState.con;
      }

      function _i2cHandleConClr(val) {
        i2cState.con &= ~(val & 0x7C);
        regs[0xE001C000] = i2cState.con;
        if (!(val & 0x08)) return; // SIC (Clear SI)

        var st = regs[0xE001C004] || 0xF8;
        var dat = regs[0xE001C008] || 0;
        if (st === 0x08 || st === 0x10) {
          i2cState.addr = (dat >> 1) & 0x7F;
          var isRead = (dat & 1) !== 0;
          if (isRead) {
            i2cState.rxQueue = _i2cFetchReadBytes(i2cState.addr, 14);
            regs[0xE001C004] = 0x40; // SLA+R ACK
          } else {
            i2cState.txBuf = [];
            regs[0xE001C004] = 0x18; // SLA+W ACK
          }
          i2cState.con |= 0x08; // SI
        } else if (st === 0x18 || st === 0x28) {
          i2cState.txBuf.push(dat & 0xFF);
          if (i2cState.addr === 0x68 && i2cState.txBuf.length === 1) {
            i2cState.regPtr = dat & 0xFF;
            self._wireRegPtr = i2cState.regPtr;
          }
          regs[0xE001C004] = 0x28; // Data byte transmitted, ACK
          i2cState.con |= 0x08;
        } else if (st === 0x40 || st === 0x50) {
          regs[0xE001C008] = (i2cState.rxQueue.length > 0 ? i2cState.rxQueue.shift() : 0) & 0xFF;
          regs[0xE001C004] = (i2cState.con & 0x04) ? 0x50 : 0x58; // AA -> ACK else NACK
          i2cState.con |= 0x08;
        }
        regs[0xE001C000] = i2cState.con;
      }

      function _readReg(addr) {
        addr = addr >>> 0;
        if (regs[addr] === undefined) regs[addr] = 0;

        // GPIO / FIO reads
        if (addr === 0xE0028000) return _readPortPins(0);
        if (addr === 0x3FFFC014) return _readPortPins(0) & (~(regs[0x3FFFC010] || 0));
        if (addr === 0xE0029000) return _readPortPins(1);
        if (addr === 0x3FFFC034) return _readPortPins(1) & (~(regs[0x3FFFC030] || 0));

        // UART0 / UART1 LSR & RBR & IIR
        if (addr === 0xE000C014) return (regs[addr] | 0x60 | (_uartHasRx(0) ? 0x01 : 0)) >>> 0;
        if (addr === 0xE0010014) return (regs[addr] | 0x60 | (_uartHasRx(1) ? 0x01 : 0)) >>> 0;
        if (addr === 0xE000C000) return ((regs[0xE000C00C] || 0) & 0x80) ? regs[0xE000C000] : _uartPopRx(0);
        if (addr === 0xE0010000) return ((regs[0xE001000C] || 0) & 0x80) ? regs[0xE0010000] : _uartPopRx(1);
        if (addr === 0xE000C008) return (_uartHasRx(0) && ((regs[0xE000C004] || 0) & 1)) ? 0x04 : 0x01;
        if (addr === 0xE0010008) return (_uartHasRx(1) && ((regs[0xE0010004] || 0) & 1)) ? 0x04 : 0x01;

        // Timer0 / Timer1 / PWM / WDT / RTC reads advance simulated time delta
        if (addr === 0xE0004000 || addr === 0xE0004008 || addr === 0xE0008000 || addr === 0xE0008008 ||
            addr === 0xE0014000 || addr === 0xE0014008 || addr === 0xE000000C ||
            (addr >= 0xE0024000 && addr <= 0xE002403C)) {
          var activeTimerPoll = ((addr === 0xE0004000 || addr === 0xE0004008) && ((regs[0xE0004004] || 0) & 1)) ||
                                ((addr === 0xE0008000 || addr === 0xE0008008) && ((regs[0xE0008004] || 0) & 1));
          var nowMs = self.simTime || 0;
          var vStep = (activeTimerPoll && nowMs === lastSimMs) ? 0.05 : 0;
          _advancePeripherals(vStep);
          if (addr === 0xE0024014) { // CTIME0
            return ((regs[0xE0024020] || 0) & 0x3F) | (((regs[0xE0024024] || 0) & 0x3F) << 8) |
                   (((regs[0xE0024028] || 0) & 0x1F) << 16) | (((regs[0xE0024030] || 0) & 0x07) << 24);
          }
          if (addr === 0xE0024018) { // CTIME1
            return ((regs[0xE002402C] || 1) & 0x1F) | (((regs[0xE0024038] || 1) & 0x0F) << 8) |
                   (((regs[0xE002403C] || 2026) & 0xFFF) << 16);
          }
          if (addr === 0xE002401C) return (regs[0xE0024034] || 1) & 0xFFF; // CTIME2
          return regs[addr] >>> 0;
        }

        // ADC0 reads: if BURST mode enabled, refresh live conversion
        if (addr === 0xE0034004 || (addr >= 0xE0034010 && addr <= 0xE003402C)) {
          var adcr = regs[0xE0034000] || 0;
          if (adcr & (1 << 16)) {
            var sel = adcr & 0xFF;
            for (var ch = 0; ch < 8; ch++) {
              if (sel & (1 << ch)) _sampleAdcChannel(ch);
            }
          }
          return regs[addr] >>> 0;
        }

        // SPI0 status & data (track SPIF clear sequence)
        if (addr === 0xE0020004) {
          if (regs[addr] & 0x80) s0srReadAfterSpif = true;
          return regs[addr] >>> 0;
        }
        if (addr === 0xE0020008) {
          if (s0srReadAfterSpif) {
            regs[0xE0020004] &= ~0x80;
            s0srReadAfterSpif = false;
          }
          return regs[addr] >>> 0;
        }

        return regs[addr] >>> 0;
      }

      function _writeReg(addr, val) {
        addr = addr >>> 0;

        // VIC vector address registers may receive JS function references
        if (addr >= 0xFFFFF100 && addr <= 0xFFFFF13C) { regs[addr] = val; return; }
        if (addr === 0xFFFFF034) { regs[addr] = val; return; }
        if (addr === 0xFFFFF030) { regs[0xFFFFF000] = 0; regs[0xFFFFF008] = 0; return; }
        if ((addr === 0xE000C000 || addr === 0xE0010000) && typeof val === 'string') {
          val = val.length > 0 ? val.charCodeAt(0) : 0;
        }

        var prevReg = regs[addr] || 0;
        val = val >>> 0;
        regs[addr] = val;

        // Legacy GPIO Port 0
        if (addr === 0xE0028004) { // IO0SET
          regs[0xE0028000] = ((regs[0xE0028000] || 0) | val) >>> 0;
          for (var b = 0; b < 32; b++) if (val & (1 << b)) _syncPortPin(0, b, 1);
        } else if (addr === 0xE002800C) { // IO0CLR
          regs[0xE0028000] = ((regs[0xE0028000] || 0) & ~val) >>> 0;
          for (var b2 = 0; b2 < 32; b2++) if (val & (1 << b2)) _syncPortPin(0, b2, 0);
        } else if (addr === 0xE0028000) { // IO0PIN
          _syncPortPinsValue(0, val, 0);
        } else if (addr === 0xE0028008) { // IO0DIR
          _syncPortDir(0, val, 0);
        }
        // Fast GPIO Port 0
        else if (addr === 0x3FFFC000) { regs[0xE0028008] = val; _syncPortDir(0, val, regs[0x3FFFC010] || 0); }
        else if (addr === 0x3FFFC014) {
          var m0 = regs[0x3FFFC010] || 0;
          regs[0xE0028000] = (((regs[0xE0028000] || 0) & m0) | (val & ~m0)) >>> 0;
          _syncPortPinsValue(0, val, m0);
        } else if (addr === 0x3FFFC018) {
          var s0 = val & ~(regs[0x3FFFC010] || 0);
          regs[0xE0028000] = ((regs[0xE0028000] || 0) | s0) >>> 0;
          for (var fb0 = 0; fb0 < 32; fb0++) if (s0 & (1 << fb0)) _syncPortPin(0, fb0, 1);
        } else if (addr === 0x3FFFC01C) {
          var c0 = val & ~(regs[0x3FFFC010] || 0);
          regs[0xE0028000] = ((regs[0xE0028000] || 0) & ~c0) >>> 0;
          for (var fc0 = 0; fc0 < 32; fc0++) if (c0 & (1 << fc0)) _syncPortPin(0, fc0, 0);
        }
        // Legacy & Fast GPIO Port 1
        else if (addr === 0xE0029004) {
          regs[0xE0029000] = ((regs[0xE0029000] || 0) | val) >>> 0;
          for (var b5 = 16; b5 < 32; b5++) if (val & (1 << b5)) _syncPortPin(1, b5, 1);
        } else if (addr === 0xE002900C) {
          regs[0xE0029000] = ((regs[0xE0029000] || 0) & ~val) >>> 0;
          for (var b6 = 16; b6 < 32; b6++) if (val & (1 << b6)) _syncPortPin(1, b6, 0);
        } else if (addr === 0xE0029000) {
          _syncPortPinsValue(1, val, 0);
        } else if (addr === 0xE0029008) {
          _syncPortDir(1, val, 0);
        } else if (addr === 0x3FFFC020) {
          regs[0xE0029008] = val; _syncPortDir(1, val, regs[0x3FFFC030] || 0);
        } else if (addr === 0x3FFFC034) {
          var m1 = regs[0x3FFFC030] || 0;
          regs[0xE0029000] = (((regs[0xE0029000] || 0) & m1) | (val & ~m1)) >>> 0;
          _syncPortPinsValue(1, val, m1);
        } else if (addr === 0x3FFFC038) {
          var s1 = val & ~(regs[0x3FFFC030] || 0);
          regs[0xE0029000] = ((regs[0xE0029000] || 0) | s1) >>> 0;
          for (var fb1 = 16; fb1 < 32; fb1++) if (s1 & (1 << fb1)) _syncPortPin(1, fb1, 1);
        } else if (addr === 0x3FFFC03C) {
          var c1 = val & ~(regs[0x3FFFC030] || 0);
          regs[0xE0029000] = ((regs[0xE0029000] || 0) & ~c1) >>> 0;
          for (var fc1 = 16; fc1 < 32; fc1++) if (c1 & (1 << fc1)) _syncPortPin(1, fc1, 0);
        }
        // UART0 & UART1
        else if (addr === 0xE000C000) {
          if ((regs[0xE000C00C] || 0) & 0x80) uartDll[0] = val & 0xFF;
          else _uartHandler(val & 0xFF);
        } else if (addr === 0xE0010000) {
          if ((regs[0xE001000C] || 0) & 0x80) uartDll[1] = val & 0xFF;
          else _uartHandler(val & 0xFF);
        } else if (addr === 0xE000C004) {
          if ((regs[0xE000C00C] || 0) & 0x80) uartDlm[0] = val & 0xFF;
        } else if (addr === 0xE0010004) {
          if ((regs[0xE001000C] || 0) & 0x80) uartDlm[1] = val & 0xFF;
        } else if (addr === 0xE000C00C) {
          if (!(val & 0x80)) _syncUartBaud(0);
        } else if (addr === 0xE001000C) {
          if (!(val & 0x80)) _syncUartBaud(1);
        } else if (addr === 0xE000C008) {
          if (val & 0x02) self._lpc2148_uart0_rx = [];
        } else if (addr === 0xE0010008) {
          if (val & 0x02) self._lpc2148_uart1_rx = [];
        }
        // Timer0 / Timer1 / PWM control & interrupt clear (write-1-to-clear)
        else if (addr === 0xE0004000 || addr === 0xE0008000 || addr === 0xE0014000) {
          regs[addr] = (prevReg & ~val) >>> 0;
        }
        // PWM update triggers
        else if (addr === 0xE0014004) {
          if (val & 2) { regs[0xE0014008] = 0; regs[0xE0014010] = 0; }
          _updatePwmOutputs();
        } else if (addr === 0xE001404C || addr === 0xE0014050) {
          _updatePwmOutputs();
        }
        // Timer0 / Timer1 TCR reset bit
        else if (addr === 0xE0004004) {
          if (val & 2) { regs[0xE0004008] = 0; regs[0xE0004010] = 0; timerFract[0xE0004000] = 0; }
          lastSimMs = self.simTime || 0;
        } else if (addr === 0xE0008004) {
          if (val & 2) { regs[0xE0008008] = 0; regs[0xE0008010] = 0; timerFract[0xE0008000] = 0; }
          lastSimMs = self.simTime || 0;
        }
        // ADC0 Control
        else if (addr === 0xE0034000) {
          if ((val & (1 << 21)) && ((val & (1 << 24)) || (val & (1 << 16)))) {
            var sel = val & 0xFF;
            var startedAny = false;
            for (var ch = 0; ch < 8; ch++) {
              if (sel & (1 << ch)) {
                _sampleAdcChannel(ch);
                startedAny = true;
              }
            }
            if (!startedAny) _sampleAdcChannel(val & 0x07);
          }
        }
        // DAC
        else if (addr === 0xE000C500) {
          var dac = (val >> 6) & 0x3FF;
          var vOut = (dac / 1023) * 3.3;
          var pwm8 = Math.round((dac / 1023) * 255);
          self.pinModes['pin_P0_25'] = 'DAC';
          self.pinModes['pin_25'] = 'DAC';
          if (!self._dacVoltages) self._dacVoltages = {};
          self._dacVoltages['pin_P0_25'] = vOut;
          self._dacVoltages['pin_25'] = vOut;
          self.pinStates['pin_P0_25'] = pwm8;
          self.pinStates['pin_25'] = pwm8;
          self.pinStates['pin_DAC'] = dac;
          self._emitPinChange('pin_P0_25', pwm8);
          self._emitPinChange('pin_25', pwm8);
          self._emitPinChange('pin_DAC', dac);

          var cc = typeof window !== 'undefined' ? window.CircuitCanvas : null;
          if (cc && cc.components && typeof self.simTime === 'number' && Number.isFinite(self.simTime)) {
            var boardInst = typeof cc.getBoardInstByIndex === 'function'
              ? cc.getBoardInstByIndex(self.boardIndex || 0)
              : cc.components.find(function (c) { return c.type === 'lpc2148'; });
            if (boardInst && boardInst.type === 'lpc2148') {
              var tSec = self.simTime / 1000;
              if (!boardInst._dacHistory) boardInst._dacHistory = [];
              var hist = boardInst._dacHistory;
              var last = hist.length > 0 ? hist[hist.length - 1] : null;
              if (last && tSec < last.t) hist.length = 0;
              var prev = hist.length > 0 ? hist[hist.length - 1] : null;
              if (!prev || Math.abs(vOut - prev.v) > 1e-6 || (tSec - prev.t) >= 0.0005) {
                hist.push({ t: tSec, v: vOut });
                if (hist.length > 4096) hist.splice(0, hist.length - 4096);
              }
            }
          }
        }
        // SPI0 data write triggers 8-bit transfer
        else if (addr === 0xE0020008) {
          _spiTransfer(val);
        }
        // I2C0 control/data
        else if (addr === 0xE001C000) {
          _i2cHandleConSet(val);
        } else if (addr === 0xE001C018) {
          _i2cHandleConClr(val);
        }
        // PINSEL0 & PINSEL1
        else if (addr === 0xE002C000) {
          for (var pn = 0; pn < 16; pn++) {
            var func = (val >> (pn * 2)) & 0x03;
            var pk = 'pin_P0_' + pn;
            if (func === 0) {
              var dm = ((regs[0xE0028008] || 0) & (1 << pn)) ? 'OUTPUT' : 'INPUT';
              self.pinModes[pk] = dm;
              self.pinModes['pin_' + pn] = dm;
            } else {
              var alt = 'ALT' + func;
              self.pinModes[pk] = alt;
              self.pinModes['pin_' + pn] = alt;
            }
          }
        } else if (addr === 0xE002C004) {
          for (var pn1 = 0; pn1 < 16; pn1++) {
            var pinIdx = 16 + pn1;
            var f1 = (val >> (pn1 * 2)) & 0x03;
            var pk1 = 'pin_P0_' + pinIdx;
            if (pinIdx === 25 && f1 === 2) {
              self.pinModes[pk1] = 'DAC';
              self.pinModes['pin_25'] = 'DAC';
            } else if (f1 === 0) {
              var dm1 = ((regs[0xE0028008] || 0) & (1 << pinIdx)) ? 'OUTPUT' : 'INPUT';
              self.pinModes[pk1] = dm1;
              self.pinModes['pin_' + pinIdx] = dm1;
            } else {
              var alt1 = 'ALT' + f1;
              self.pinModes[pk1] = alt1;
              self.pinModes['pin_' + pinIdx] = alt1;
            }
          }
        }
        // PLLFEED & VPBDIV
        else if (addr === 0xE01FC08C) {
          if (pllFeedPrev === 0xAA && (val & 0xFF) === 0x55) {
            var pcon = regs[0xE01FC080] || 0;
            var pcfg = regs[0xE01FC084] || 0;
            regs[0xE01FC088] = (pcfg & 0x7F) | ((pcon & 1) << 8) | ((pcon & 2) << 8) | (1 << 10);
            _updateClocks();
          }
          pllFeedPrev = val & 0xFF;
        } else if (addr === 0xE01FC100) {
          _updateClocks();
        }
        // Watchdog feed & control
        else if (addr === 0xE0000008) {
          if (wdtFeedPrev === 0xAA && (val & 0xFF) === 0x55) {
            regs[0xE000000C] = regs[0xE0000004] || 0xFF;
          }
          wdtFeedPrev = val & 0xFF;
        }
        // VIC Enable / Disable
        else if (addr === 0xFFFFF010) {
          regs[0xFFFFF010] = (regs[0xFFFFF010] || 0) | val;
        } else if (addr === 0xFFFFF014) {
          regs[0xFFFFF010] = (regs[0xFFFFF010] || 0) & ~val;
        } else if (addr === 0xFFFFF018) {
          for (var si = 0; si < 32; si++) if (val & (1 << si)) _fireIrq(si);
        }
      }

      // Fix write-1-to-clear on T0IR/T1IR/PWMIR (must preserve existing flags before clearing)
      function _writeRegWrapped(addr, val) {
        var uaddr = addr >>> 0;
        if (uaddr === 0xE0004000 || uaddr === 0xE0008000 || uaddr === 0xE0014000) {
          regs[uaddr] = ((regs[uaddr] || 0) & ~(val >>> 0)) >>> 0;
          return;
        }
        if (uaddr === 0xE001C000 || uaddr === 0xE001C018) {
          if (uaddr === 0xE001C000) _i2cHandleConSet(val >>> 0);
          else _i2cHandleConClr(val >>> 0);
          return;
        }
        if (uaddr === 0xFFFFF010) {
          regs[0xFFFFF010] = ((regs[0xFFFFF010] || 0) | (val >>> 0)) >>> 0;
          return;
        }
        if (uaddr === 0xFFFFF014) {
          regs[0xFFFFF010] = ((regs[0xFFFFF010] || 0) & ~(val >>> 0)) >>> 0;
          return;
        }
        _writeReg(addr, val);
      }

      function _getLpcRegisters() {
        _advancePeripherals(0);
        return {
          IO0PIN: _readPortPins(0),
          IO0DIR: regs[0xE0028008] || 0,
          IO0SET: regs[0xE0028004] || 0,
          IO0CLR: regs[0xE002800C] || 0,
          IO1PIN: _readPortPins(1),
          IO1DIR: regs[0xE0029008] || 0,
          PINSEL0: regs[0xE002C000] || 0,
          PINSEL1: regs[0xE002C004] || 0,
          T0TC: regs[0xE0004008] || 0,
          T0MR0: regs[0xE0004018] || 0,
          T0IR: regs[0xE0004000] || 0,
          AD0GDR: regs[0xE0034004] || 0,
          DACR: regs[0xE000C500] || 0,
          U0LSR: _readReg(0xE000C014),
          S0SPSR: regs[0xE0020004] || 0,
          I2C0STAT: regs[0xE001C004] || 0xF8,
          PLLSTAT: regs[0xE01FC088] || 0,
          VPBDIV: regs[0xE01FC100] || 0,
          VICIRQStatus: regs[0xFFFFF000] || 0,
          RTC: (((regs[0xE0024028] || 0) & 0xFF) << 16) | (((regs[0xE0024024] || 0) & 0xFF) << 8) | ((regs[0xE0024020] || 0) & 0xFF),
          WDTV: regs[0xE000000C] || 0,
        };
      }

      self._lpc2148_getRegisters = _getLpcRegisters;

      return {
        _regR: _readReg,
        _regW: _writeRegWrapped,
        _lpc2148_getRegisters: _getLpcRegisters,
      };
    },
  };
})();
