'use strict';

/**
 * js/libraries/micropython.js — Native MicroPython Engine for ArduSim
 *
 * Implements:
 *   1. MicroPython sniffing (detects Python / MicroPython scripts).
 *   2. Python 3 lexer & parser tailored for microcontroller scripts
 *      (indentation tracking, loops, functions, f-strings, expressions).
 *   3. Async JavaScript code generator yielding on loops and awaiting delays.
 *   4. MicroPython hardware runtime:
 *      - `machine` module: Pin, PWM, ADC, Timer
 *      - `time` / `utime` module: sleep, sleep_ms, sleep_us, ticks_ms, ticks_us, ticks_diff, time
 *      - `math`, `random`, `sys` modules
 *      - Built-in functions: print (routed to Serial Monitor), range, len, abs, min, max, sum, round, etc.
 */

window.MicroPython = (function () {
  const KEYWORDS = new Set([
    'and', 'as', 'assert', 'break', 'class', 'continue', 'def', 'del',
    'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if',
    'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass',
    'raise', 'return', 'try', 'while', 'with', 'yield', 'True', 'False', 'None'
  ]);

  /* ──────────────────────────────────────────────────────────
     1. SNIFFER
     ────────────────────────────────────────────────────────── */

  function sniff(src) {
    if (!src || typeof src !== 'string') return false;
    // Exclude C/C++ or ASM obvious markers
    if (/^\s*(#include\b|void\s+(setup|loop|main)\s*\(|class\s+\w+\s*:\s*public\b|ORG\s+00|;\s*Intel)/m.test(src)) {
      return false;
    }
    // 1. Python imports
    if (/(?:^|\n)\s*(?:from\s+(?:machine|time|utime|math|random|sys)\s+import|import\s+(?:machine|time|utime|math|random|sys|network))\b/.test(src)) {
      return true;
    }
    // 2. MicroPython hardware constructs: Pin(..., Pin.OUT), Pin('LED'...), PWM(..., ADC(..., time.sleep(
    if (/\bPin\s*\(\s*(?:['"]?[A-Za-z0-9_]+['"]?\s*,\s*Pin\.(?:OUT|IN|OPEN_DRAIN)|['"]LED['"]|\d+)/.test(src)) {
      return true;
    }
    if (/\b(?:time|utime)\.sleep(?:_ms|_us)?\s*\(/.test(src)) {
      return true;
    }
    if (/\bnetwork\.(?:WLAN|STA_IF|AP_IF)\b/.test(src) || /\bwlan\.(?:connect|status|ifconfig|active)\b/.test(src)) {
      return true;
    }
    if (/\b(?:machine\.)?UART\s*\(/.test(src) || /\buart\.(?:write|read|readline|readinto|any|init|deinit)\s*\(/.test(src)) {
      return true;
    }
    if (/\b(?:while\s+True\s*:|while\s+1\s*:)/.test(src) && !/[;{}]/.test(src)) {
      return true;
    }
    // 3. General Python signatures: def foo(): with colon at end of line and indented body
    if (/(?:^|\n)\s*def\s+[a-zA-Z_]\w*\s*\([^)]*\)\s*:\s*(?:\n|$)/.test(src)) {
      return true;
    }
    return false;
  }

  /* ──────────────────────────────────────────────────────────
     2. LEXER
     ────────────────────────────────────────────────────────── */

  function lex(src) {
    const tokens = [];
    const lines = src.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const indentStack = [0];
    let parenDepth = 0;

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const rawLine = lines[lineIdx];
      const lineNum = lineIdx + 1;

      // Count leading spaces/tabs
      let col = 0;
      while (col < rawLine.length && (rawLine[col] === ' ' || rawLine[col] === '\t')) {
        col++;
      }

      const restOfLine = rawLine.slice(col);
      // Skip empty or comment-only lines
      if (!restOfLine || restOfLine.startsWith('#')) {
        continue;
      }

      // Check indentation at top-level parentheses
      if (parenDepth === 0) {
        let indentWidth = 0;
        for (let i = 0; i < col; i++) {
          indentWidth += rawLine[i] === '\t' ? 4 : 1;
        }

        const currentIndent = indentStack[indentStack.length - 1];
        if (indentWidth > currentIndent) {
          indentStack.push(indentWidth);
          tokens.push({ type: 'INDENT', value: indentWidth, line: lineNum, col: 1 });
        } else if (indentWidth < currentIndent) {
          while (indentStack.length > 1 && indentStack[indentStack.length - 1] > indentWidth) {
            indentStack.pop();
            tokens.push({ type: 'DEDENT', value: indentStack[indentStack.length - 1], line: lineNum, col: 1 });
          }
          if (indentStack[indentStack.length - 1] !== indentWidth) {
            const err = new Error(`IndentationError: unindent does not match any outer indentation level at line ${lineNum}`);
            err.line = lineNum;
            throw err;
          }
        }
      }

      // Scan tokens on this line
      let pos = col;
      while (pos < rawLine.length) {
        const ch = rawLine[pos];

        if (ch === ' ' || ch === '\t') {
          pos++;
          continue;
        }

        if (ch === '#') {
          break; // Comment to end of line
        }

        if (ch === '\\' && pos === rawLine.length - 1) {
          pos++;
          break; // Line continuation
        }

        // Strings: triple-quoted or single/double quoted (with optional f/r/b prefix)
        if (ch === '"' || ch === "'" || ((ch === 'f' || ch === 'F' || ch === 'r' || ch === 'R' || ch === 'b' || ch === 'B') && (rawLine[pos + 1] === '"' || rawLine[pos + 1] === "'"))) {
          let prefix = '';
          if (ch !== '"' && ch !== "'") {
            prefix = ch.toLowerCase();
            pos++;
          }
          const quoteChar = rawLine[pos];
          const isTriple = rawLine.slice(pos, pos + 3) === quoteChar.repeat(3);
          const delimiter = isTriple ? quoteChar.repeat(3) : quoteChar;
          pos += delimiter.length;

          let strVal = '';
          const startLine = lineNum;
          let closed = false;

          if (isTriple) {
            while (lineIdx < lines.length) {
              const currentLine = lines[lineIdx];
              const endIdx = currentLine.indexOf(delimiter, pos);
              if (endIdx !== -1) {
                strVal += currentLine.slice(pos, endIdx);
                pos = endIdx + 3;
                closed = true;
                break;
              } else {
                strVal += currentLine.slice(pos) + '\n';
                lineIdx++;
                pos = 0;
              }
            }
          } else {
            while (pos < rawLine.length) {
              const c = rawLine[pos];
              if (c === '\\') {
                if (pos + 1 < rawLine.length) {
                  const nextC = rawLine[pos + 1];
                  if (nextC === 'n') strVal += '\n';
                  else if (nextC === 't') strVal += '\t';
                  else if (nextC === 'r') strVal += '\r';
                  else if (nextC === '\\') strVal += '\\';
                  else if (nextC === quoteChar) strVal += quoteChar;
                  else strVal += '\\' + nextC;
                  pos += 2;
                  continue;
                }
              } else if (c === quoteChar) {
                pos++;
                closed = true;
                break;
              } else {
                strVal += c;
                pos++;
              }
            }
          }

          if (!closed) {
            const err = new Error(`SyntaxError: EOL while scanning string literal at line ${startLine}`);
            err.line = startLine;
            throw err;
          }

          tokens.push({
            type: 'STRING',
            value: strVal,
            isFString: prefix.includes('f'),
            isRaw: prefix.includes('r'),
            line: startLine,
            col: pos
          });
          continue;
        }

        // Numbers: hex, binary, float, integer
        if (/\d/.test(ch) || (ch === '.' && /\d/.test(rawLine[pos + 1] || ''))) {
          let numStr = '';
          const startCol = pos + 1;
          if (ch === '0' && (rawLine[pos + 1] === 'x' || rawLine[pos + 1] === 'X')) {
            numStr += rawLine.slice(pos, pos + 2);
            pos += 2;
            while (pos < rawLine.length && /[0-9a-fA-F_]/.test(rawLine[pos])) {
              if (rawLine[pos] !== '_') numStr += rawLine[pos];
              pos++;
            }
          } else if (ch === '0' && (rawLine[pos + 1] === 'b' || rawLine[pos + 1] === 'B')) {
            numStr += rawLine.slice(pos, pos + 2);
            pos += 2;
            while (pos < rawLine.length && /[01_]/.test(rawLine[pos])) {
              if (rawLine[pos] !== '_') numStr += rawLine[pos];
              pos++;
            }
          } else {
            let hasDot = false;
            let hasExp = false;
            while (pos < rawLine.length) {
              const c = rawLine[pos];
              if (c === '.') {
                if (hasDot || hasExp) break;
                hasDot = true;
                numStr += c;
                pos++;
              } else if (c === 'e' || c === 'E') {
                if (hasExp) break;
                hasExp = true;
                numStr += c;
                pos++;
                if (rawLine[pos] === '+' || rawLine[pos] === '-') {
                  numStr += rawLine[pos];
                  pos++;
                }
              } else if (/\d/.test(c)) {
                numStr += c;
                pos++;
              } else if (c === '_') {
                pos++;
              } else {
                break;
              }
            }
          }
          tokens.push({ type: 'NUMBER', value: Number(numStr), raw: numStr, line: lineNum, col: startCol });
          continue;
        }

        // Identifiers and Keywords
        if (/[a-zA-Z_]/.test(ch)) {
          let idStr = '';
          const startCol = pos + 1;
          while (pos < rawLine.length && /[a-zA-Z0-9_]/.test(rawLine[pos])) {
            idStr += rawLine[pos];
            pos++;
          }
          if (KEYWORDS.has(idStr)) {
            tokens.push({ type: 'KEYWORD', value: idStr, line: lineNum, col: startCol });
          } else {
            tokens.push({ type: 'IDENTIFIER', value: idStr, line: lineNum, col: startCol });
          }
          continue;
        }

        // Operators & delimiters
        const twoChar = rawLine.slice(pos, pos + 2);
        const threeChar = rawLine.slice(pos, pos + 3);

        if (['**=', '//=', '<<=', '>>='].includes(threeChar)) {
          tokens.push({ type: 'OP', value: threeChar, line: lineNum, col: pos + 1 });
          pos += 3;
          continue;
        }

        if (['==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**', '//', '<<', '>>', '->'].includes(twoChar)) {
          tokens.push({ type: 'OP', value: twoChar, line: lineNum, col: pos + 1 });
          pos += 2;
          continue;
        }

        if (['+', '-', '*', '/', '%', '&', '|', '^', '~', '<', '>', '=', ':', ',', '.', ';', '(', ')', '[', ']', '{', '}'].includes(ch)) {
          if (ch === '(' || ch === '[' || ch === '{') parenDepth++;
          if (ch === ')' || ch === ']' || ch === '}') parenDepth = Math.max(0, parenDepth - 1);

          tokens.push({
            type: ['(', ')', '[', ']', '{', '}', ':', ',', ';', '.'].includes(ch) ? 'PUNCT' : 'OP',
            value: ch,
            line: lineNum,
            col: pos + 1
          });
          pos++;
          continue;
        }

        const err = new Error(`SyntaxError: invalid character '${ch}' at line ${lineNum}, col ${pos + 1}`);
        err.line = lineNum;
        throw err;
      }

      if (parenDepth === 0 && tokens.length > 0 && tokens[tokens.length - 1].type !== 'NEWLINE' && tokens[tokens.length - 1].type !== 'INDENT') {
        tokens.push({ type: 'NEWLINE', value: '\n', line: lineNum, col: rawLine.length });
      }
    }

    while (indentStack.length > 1) {
      indentStack.pop();
      tokens.push({ type: 'DEDENT', value: indentStack[indentStack.length - 1], line: lines.length, col: 1 });
    }

    tokens.push({ type: 'EOF', value: '', line: lines.length, col: 1 });
    return tokens;
  }

  /* ──────────────────────────────────────────────────────────
     3. PARSER
     ────────────────────────────────────────────────────────── */

  function parse(tokens) {
    let index = 0;

    function peek() { return tokens[index] || { type: 'EOF', value: '' }; }
    function is(type, val) {
      const tok = peek();
      if (tok.type !== type) return false;
      if (val !== undefined && tok.value !== val) return false;
      return true;
    }
    function match(type, val) {
      if (is(type, val)) {
        return tokens[index++];
      }
      return null;
    }
    function consume(type, val) {
      const tok = match(type, val);
      if (!tok) {
        const cur = peek();
        const exp = val !== undefined ? `'${val}'` : type;
        const err = new Error(`SyntaxError: expected ${exp} but found '${cur.value || cur.type}' at line ${cur.line || 0}`);
        err.line = cur.line || 0;
        throw err;
      }
      return tok;
    }

    function parseModule() {
      const body = [];
      while (!is('EOF')) {
        while (match('NEWLINE')) { /* skip blank lines */ }
        if (is('EOF')) break;
        body.push(parseStatement());
      }
      return { type: 'Module', body };
    }

    function parseSuite() {
      consume('PUNCT', ':');
      if (match('NEWLINE')) {
        consume('INDENT');
        const stmts = [];
        while (!is('DEDENT') && !is('EOF')) {
          while (match('NEWLINE')) { /* skip blank lines */ }
          if (is('DEDENT') || is('EOF')) break;
          stmts.push(parseStatement());
        }
        consume('DEDENT');
        return stmts;
      } else {
        const stmt = parseStatement();
        return [stmt];
      }
    }

    function parseStatement() {
      while (match('NEWLINE')) { /* skip blank lines */ }
      const cur = peek();

      if (cur.type === 'KEYWORD') {
        switch (cur.value) {
          case 'import': {
            consume('KEYWORD', 'import');
            const names = [];
            do {
              let name = consume('IDENTIFIER').value;
              while (match('PUNCT', '.')) {
                name += '.' + consume('IDENTIFIER').value;
              }
              let alias = null;
              if (match('KEYWORD', 'as')) {
                alias = consume('IDENTIFIER').value;
              }
              names.push({ name, alias });
            } while (match('PUNCT', ','));
            match('NEWLINE');
            return { type: 'ImportStmt', names, line: cur.line };
          }
          case 'from': {
            consume('KEYWORD', 'from');
            let mod = consume('IDENTIFIER').value;
            while (match('PUNCT', '.')) {
              mod += '.' + consume('IDENTIFIER').value;
            }
            consume('KEYWORD', 'import');
            const hasParen = match('PUNCT', '(');
            const names = [];
            do {
              const name = consume('IDENTIFIER').value;
              let alias = null;
              if (match('KEYWORD', 'as')) {
                alias = consume('IDENTIFIER').value;
              }
              names.push({ name, alias });
            } while (match('PUNCT', ','));
            if (hasParen) consume('PUNCT', ')');
            match('NEWLINE');
            return { type: 'FromImportStmt', module: mod, names, line: cur.line };
          }
          case 'def': {
            consume('KEYWORD', 'def');
            const name = consume('IDENTIFIER').value;
            consume('PUNCT', '(');
            const params = [];
            if (!is('PUNCT', ')')) {
              do {
                if (match('OP', '*')) {
                  const pName = consume('IDENTIFIER').value;
                  params.push({ name: pName, isRest: true });
                } else {
                  const pName = consume('IDENTIFIER').value;
                  let defVal = null;
                  if (match('OP', '=')) {
                    defVal = parseExpr();
                  }
                  params.push({ name: pName, defaultValue: defVal });
                }
              } while (match('PUNCT', ',') && !is('PUNCT', ')'));
            }
            consume('PUNCT', ')');
            const body = parseSuite();
            return { type: 'DefStmt', name, params, body, line: cur.line };
          }
          case 'while': {
            consume('KEYWORD', 'while');
            const test = parseExpr();
            const body = parseSuite();
            let alternate = null;
            if (match('KEYWORD', 'else')) {
              alternate = parseSuite();
            }
            return { type: 'WhileStmt', test, body, alternate, line: cur.line };
          }
          case 'for': {
            consume('KEYWORD', 'for');
            const target = parseTarget();
            consume('KEYWORD', 'in');
            const iter = parseExpr();
            const body = parseSuite();
            return { type: 'ForStmt', target, iter, body, line: cur.line };
          }
          case 'if': {
            consume('KEYWORD', 'if');
            const test = parseExpr();
            const consequent = parseSuite();
            const elifBlocks = [];
            while (match('KEYWORD', 'elif')) {
              const elifTest = parseExpr();
              const elifBody = parseSuite();
              elifBlocks.push({ test: elifTest, body: elifBody });
            }
            let alternate = null;
            if (match('KEYWORD', 'else')) {
              alternate = parseSuite();
            }
            return { type: 'IfStmt', test, consequent, elifBlocks, alternate, line: cur.line };
          }
          case 'return': {
            consume('KEYWORD', 'return');
            let value = null;
            if (!is('NEWLINE') && !is('DEDENT') && !is('EOF')) {
              value = parseExpr();
            }
            match('NEWLINE');
            return { type: 'ReturnStmt', value, line: cur.line };
          }
          case 'break':
            consume('KEYWORD', 'break');
            match('NEWLINE');
            return { type: 'BreakStmt', line: cur.line };
          case 'continue':
            consume('KEYWORD', 'continue');
            match('NEWLINE');
            return { type: 'ContinueStmt', line: cur.line };
          case 'pass':
            consume('KEYWORD', 'pass');
            match('NEWLINE');
            return { type: 'PassStmt', line: cur.line };
          case 'raise': {
            consume('KEYWORD', 'raise');
            let expr = null;
            if (!is('NEWLINE') && !is('DEDENT') && !is('EOF')) {
              expr = parseExpr();
            }
            match('NEWLINE');
            return { type: 'RaiseStmt', expr, line: cur.line };
          }
          case 'try': {
            consume('KEYWORD', 'try');
            const body = parseSuite();
            const handlers = [];
            while (match('KEYWORD', 'except')) {
              let exType = null;
              let exName = null;
              if (!is('PUNCT', ':')) {
                exType = parseExpr();
                if (match('KEYWORD', 'as')) {
                  exName = consume('IDENTIFIER').value;
                }
              }
              const handlerBody = parseSuite();
              handlers.push({ type: exType, name: exName, body: handlerBody });
            }
            let finalBody = null;
            if (match('KEYWORD', 'finally')) {
              finalBody = parseSuite();
            }
            return { type: 'TryStmt', body, handlers, finalBody, line: cur.line };
          }
        }
      }

      // Assignment or expression statement
      const expr = parseExpr();
      if (is('OP') && ['=', '+=', '-=', '*=', '/=', '//=', '%=', '**=', '&=', '|=', '^=', '<<=', '>>='].includes(peek().value)) {
        const op = consume('OP').value;
        const right = parseExpr();
        match('NEWLINE');
        return { type: 'AssignStmt', target: expr, op, value: right, line: cur.line };
      }

      match('NEWLINE');
      return { type: 'ExprStmt', expr, line: cur.line };
    }

    function parseTarget() {
      const first = consume('IDENTIFIER').value;
      if (match('PUNCT', ',')) {
        const targets = [first];
        do {
          targets.push(consume('IDENTIFIER').value);
        } while (match('PUNCT', ','));
        return { type: 'TupleTarget', targets };
      }
      return { type: 'SimpleTarget', name: first };
    }

    /* ── Expressions (Precedence Climbing) ── */

    function parseExpr() {
      return parseTernary();
    }

    function parseTernary() {
      const expr = parseBoolOr();
      if (match('KEYWORD', 'if')) {
        const test = parseBoolOr();
        consume('KEYWORD', 'else');
        const alt = parseTernary();
        return { type: 'TernaryExpr', consequent: expr, test, alternate: alt, line: expr.line };
      }
      return expr;
    }

    function parseBoolOr() {
      let left = parseBoolAnd();
      while (match('KEYWORD', 'or')) {
        const right = parseBoolAnd();
        left = { type: 'BinaryExpr', op: 'or', left, right, line: left.line };
      }
      return left;
    }

    function parseBoolAnd() {
      let left = parseBoolNot();
      while (match('KEYWORD', 'and')) {
        const right = parseBoolNot();
        left = { type: 'BinaryExpr', op: 'and', left, right, line: left.line };
      }
      return left;
    }

    function parseBoolNot() {
      if (match('KEYWORD', 'not')) {
        const arg = parseBoolNot();
        return { type: 'UnaryExpr', op: 'not', argument: arg, line: arg.line };
      }
      return parseComparison();
    }

    function parseComparison() {
      let left = parseBitOr();
      while (true) {
        let op = null;
        if (is('OP', '==') || is('OP', '!=') || is('OP', '<') || is('OP', '<=') || is('OP', '>') || is('OP', '>=')) {
          op = consume('OP').value;
        } else if (match('KEYWORD', 'is')) {
          op = match('KEYWORD', 'not') ? 'is not' : 'is';
        } else if (match('KEYWORD', 'in')) {
          op = 'in';
        } else if (match('KEYWORD', 'not')) {
          consume('KEYWORD', 'in');
          op = 'not in';
        }
        if (!op) break;
        const right = parseBitOr();
        left = { type: 'BinaryExpr', op, left, right, line: left.line };
      }
      return left;
    }

    function parseBitOr() {
      let left = parseBitXor();
      while (match('OP', '|')) {
        const right = parseBitXor();
        left = { type: 'BinaryExpr', op: '|', left, right, line: left.line };
      }
      return left;
    }

    function parseBitXor() {
      let left = parseBitAnd();
      while (match('OP', '^')) {
        const right = parseBitAnd();
        left = { type: 'BinaryExpr', op: '^', left, right, line: left.line };
      }
      return left;
    }

    function parseBitAnd() {
      let left = parseShift();
      while (match('OP', '&')) {
        const right = parseShift();
        left = { type: 'BinaryExpr', op: '&', left, right, line: left.line };
      }
      return left;
    }

    function parseShift() {
      let left = parseAddSub();
      while (is('OP', '<<') || is('OP', '>>')) {
        const op = consume('OP').value;
        const right = parseAddSub();
        left = { type: 'BinaryExpr', op, left, right, line: left.line };
      }
      return left;
    }

    function parseAddSub() {
      let left = parseMulDiv();
      while (is('OP', '+') || is('OP', '-')) {
        const op = consume('OP').value;
        const right = parseMulDiv();
        left = { type: 'BinaryExpr', op, left, right, line: left.line };
      }
      return left;
    }

    function parseMulDiv() {
      let left = parseUnary();
      while (is('OP', '*') || is('OP', '/') || is('OP', '//') || is('OP', '%')) {
        const op = consume('OP').value;
        const right = parseUnary();
        left = { type: 'BinaryExpr', op, left, right, line: left.line };
      }
      return left;
    }

    function parseUnary() {
      if (is('OP', '+') || is('OP', '-') || is('OP', '~')) {
        const op = consume('OP').value;
        const arg = parseUnary();
        return { type: 'UnaryExpr', op, argument: arg, line: arg.line };
      }
      return parsePower();
    }

    function parsePower() {
      const left = parsePrimary();
      if (match('OP', '**')) {
        const right = parseUnary();
        return { type: 'BinaryExpr', op: '**', left, right, line: left.line };
      }
      return left;
    }

    function parsePrimary() {
      let expr = null;
      const cur = peek();

      if (cur.type === 'NUMBER') {
        const tok = consume('NUMBER');
        expr = { type: 'Literal', value: tok.value, raw: tok.raw, line: tok.line };
      } else if (cur.type === 'STRING') {
        const tok = consume('STRING');
        if (tok.isFString) {
          expr = { type: 'FStringLiteral', value: tok.value, line: tok.line };
        } else {
          expr = { type: 'Literal', value: tok.value, raw: JSON.stringify(tok.value), line: tok.line };
        }
      } else if (cur.type === 'KEYWORD') {
        if (cur.value === 'True') {
          consume('KEYWORD', 'True');
          expr = { type: 'Literal', value: true, raw: 'true', line: cur.line };
        } else if (cur.value === 'False') {
          consume('KEYWORD', 'False');
          expr = { type: 'Literal', value: false, raw: 'false', line: cur.line };
        } else if (cur.value === 'None') {
          consume('KEYWORD', 'None');
          expr = { type: 'Literal', value: null, raw: 'null', line: cur.line };
        }
      } else if (cur.type === 'IDENTIFIER') {
        const tok = consume('IDENTIFIER');
        expr = { type: 'Identifier', name: tok.value, line: tok.line };
      } else if (match('PUNCT', '(')) {
        if (match('PUNCT', ')')) {
          expr = { type: 'TupleExpr', elements: [], line: cur.line };
        } else {
          const inner = parseExpr();
          if (match('PUNCT', ',')) {
            const elements = [inner];
            while (!is('PUNCT', ')') && !is('EOF')) {
              elements.push(parseExpr());
              if (!match('PUNCT', ',')) break;
            }
            consume('PUNCT', ')');
            expr = { type: 'TupleExpr', elements, line: cur.line };
          } else {
            consume('PUNCT', ')');
            expr = inner;
          }
        }
      } else if (match('PUNCT', '[')) {
        const elements = [];
        if (!is('PUNCT', ']')) {
          do {
            elements.push(parseExpr());
          } while (match('PUNCT', ',') && !is('PUNCT', ']'));
        }
        consume('PUNCT', ']');
        expr = { type: 'ListExpr', elements, line: cur.line };
      } else if (match('PUNCT', '{')) {
        const entries = [];
        if (!is('PUNCT', '}')) {
          do {
            const key = parseExpr();
            consume('PUNCT', ':');
            const val = parseExpr();
            entries.push({ key, val });
          } while (match('PUNCT', ',') && !is('PUNCT', '}'));
        }
        consume('PUNCT', '}');
        expr = { type: 'DictExpr', entries, line: cur.line };
      }

      if (!expr) {
        const err = new Error(`SyntaxError: unexpected token '${cur.value || cur.type}' at line ${cur.line || 0}`);
        err.line = cur.line || 0;
        throw err;
      }

      // Parse trailers: calls, property access, indexing
      while (true) {
        if (match('PUNCT', '(')) {
          const args = [];
          const kwargs = {};
          if (!is('PUNCT', ')')) {
            do {
              if (peek().type === 'IDENTIFIER' && tokens[index + 1] && tokens[index + 1].type === 'OP' && tokens[index + 1].value === '=') {
                const kwName = consume('IDENTIFIER').value;
                consume('OP', '=');
                kwargs[kwName] = parseExpr();
              } else {
                args.push(parseExpr());
              }
            } while (match('PUNCT', ',') && !is('PUNCT', ')'));
          }
          consume('PUNCT', ')');
          expr = { type: 'CallExpr', callee: expr, args, kwargs, line: expr.line };
        } else if (match('PUNCT', '.')) {
          const prop = consume('IDENTIFIER').value;
          expr = { type: 'MemberExpr', object: expr, property: prop, computed: false, line: expr.line };
        } else if (match('PUNCT', '[')) {
          const indexExpr = parseExpr();
          consume('PUNCT', ']');
          expr = { type: 'MemberExpr', object: expr, property: indexExpr, computed: true, line: expr.line };
        } else {
          break;
        }
      }

      return expr;
    }

    return parseModule();
  }

  /* ──────────────────────────────────────────────────────────
     4. CODE GENERATOR (AST → ASYNC JAVASCRIPT)
     ────────────────────────────────────────────────────────── */

  function codegen(ast) {
    const declaredVars = new Set();
    const defaultMods = ['machine', 'time', 'utime', 'math', 'random', 'sys', 'network', 'Pin', 'PWM', 'ADC', 'Timer', 'UART'];
    defaultMods.forEach(v => declaredVars.add(v));

    function findAssignedVars(stmts) {
      for (const stmt of stmts) {
        if (stmt.type === 'AssignStmt') {
          if (stmt.target.type === 'Identifier') declaredVars.add(stmt.target.name);
          else if (stmt.target.type === 'SimpleTarget') declaredVars.add(stmt.target.name);
          else if (stmt.target.type === 'TupleTarget') stmt.target.targets.forEach(t => declaredVars.add(t));
        } else if (stmt.type === 'ImportStmt') {
          stmt.names.forEach(n => declaredVars.add(n.alias || n.name.split('.').pop()));
        } else if (stmt.type === 'FromImportStmt') {
          stmt.names.forEach(n => declaredVars.add(n.alias || n.name));
        } else if (stmt.type === 'DefStmt') {
          declaredVars.add(stmt.name);
          if (stmt.body) findAssignedVars(stmt.body);
        } else if (stmt.type === 'ForStmt') {
          if (stmt.target.type === 'SimpleTarget') declaredVars.add(stmt.target.name);
          else if (stmt.target.type === 'TupleTarget') stmt.target.targets.forEach(t => declaredVars.add(t));
          if (stmt.body) findAssignedVars(stmt.body);
        } else if (stmt.type === 'WhileStmt') {
          if (stmt.body) findAssignedVars(stmt.body);
        } else if (stmt.type === 'IfStmt') {
          if (stmt.consequent) findAssignedVars(stmt.consequent);
          if (stmt.elifBlocks) stmt.elifBlocks.forEach(eb => findAssignedVars(eb.body));
          if (stmt.alternate) findAssignedVars(stmt.alternate);
        }
      }
    }

    findAssignedVars(ast.body);

    function genExpr(node) {
      if (!node) return 'null';
      switch (node.type) {
        case 'Literal':
          return node.raw !== undefined ? node.raw : JSON.stringify(node.value);
        case 'FStringLiteral': {
          let result = '`';
          const val = node.value;
          let i = 0;
          const len = val.length;

          while (i < len) {
            if (val[i] === '{' && val[i + 1] === '{') {
              result += '{';
              i += 2;
            } else if (val[i] === '}' && val[i + 1] === '}') {
              result += '}';
              i += 2;
            } else if (val[i] === '{') {
              let depth = 1;
              let j = i + 1;
              let inQuote = null;
              while (j < len && depth > 0) {
                const c = val[j];
                if (inQuote) {
                  if (c === '\\') j++;
                  else if (c === inQuote) inQuote = null;
                } else {
                  if (c === '"' || c === "'") inQuote = c;
                  else if (c === '{') depth++;
                  else if (c === '}') depth--;
                }
                j++;
              }
              const exprCode = val.slice(i + 1, j - 1);
              i = j;

              // Handle format specifier if present (e.g. {val:.2f})
              let code = exprCode.trim();
              let formatSpec = null;
              let parenDepth = 0;
              let colonIdx = -1;
              for (let k = 0; k < code.length; k++) {
                const ch = code[k];
                if (ch === '(' || ch === '[' || ch === '{') parenDepth++;
                else if (ch === ')' || ch === ']' || ch === '}') parenDepth--;
                else if (ch === ':' && parenDepth === 0) {
                  colonIdx = k;
                  break;
                }
              }
              if (colonIdx !== -1) {
                formatSpec = code.slice(colonIdx + 1).trim();
                code = code.slice(0, colonIdx).trim();
              }

              let jsExpr;
              try {
                const toks = lex(code);
                const mod = parse(toks);
                if (mod && mod.body && mod.body.length > 0 && mod.body[0].expr) {
                  jsExpr = genExpr(mod.body[0].expr);
                } else {
                  jsExpr = code;
                }
              } catch (e) {
                jsExpr = code.replace(/([a-zA-Z0-9_().]+)\s*\/\/\s*([a-zA-Z0-9_().]+)/g, 'Math.floor(($1) / ($2))');
              }

              if (formatSpec) {
                const mFixed = formatSpec.match(/^\.(\d+)f$/);
                if (mFixed) jsExpr = `Number(${jsExpr}).toFixed(${mFixed[1]})`;
                const mPad = formatSpec.match(/^0?(\d+)d$/);
                if (mPad) jsExpr = `String(Math.floor(${jsExpr})).padStart(${mPad[1]}, '0')`;
                if (formatSpec === 'x' || formatSpec === 'X') jsExpr = `Number(${jsExpr}).toString(16)${formatSpec === 'X' ? '.toUpperCase()' : ''}`;
                if (formatSpec === 'b') jsExpr = `Number(${jsExpr}).toString(2)`;
              }

              result += `\${${jsExpr}}`;
            } else {
              const c = val[i];
              if (c === '\\') result += '\\\\';
              else if (c === '`') result += '\\`';
              else if (c === '$') result += '\\$';
              else if (c === '\n') result += '\\n';
              else if (c === '\r') result += '\\r';
              else if (c === '\t') result += '\\t';
              else result += c;
              i++;
            }
          }

          result += '`';
          return result;
        }
        case 'Identifier':
          return node.name;
        case 'MemberExpr':
          if (node.computed) {
            return `${genExpr(node.object)}[${genExpr(node.property)}]`;
          }
          return `${genExpr(node.object)}.${node.property}`;
        case 'CallExpr': {
          const calleeStr = genExpr(node.callee);
          const argsList = node.args.map(genExpr);
          if (Object.keys(node.kwargs || {}).length > 0) {
            const kwEntries = Object.entries(node.kwargs).map(([k, v]) => `${JSON.stringify(k)}: ${genExpr(v)}`);
            argsList.push(`{ ${kwEntries.join(', ')} }`);
          }
          return `(await ${calleeStr}(${argsList.join(', ')}))`;
        }
        case 'BinaryExpr': {
          const l = genExpr(node.left);
          const r = genExpr(node.right);
          switch (node.op) {
            case 'and': return `(${l} && ${r})`;
            case 'or': return `(${l} || ${r})`;
            case 'is': return `(${l} === ${r})`;
            case 'is not': return `(${l} !== ${r})`;
            case 'in': return `(__rt.inOp(${l}, ${r}))`;
            case 'not in': return `(!__rt.inOp(${l}, ${r}))`;
            case '//': return `Math.floor((${l}) / (${r}))`;
            case '**': return `Math.pow(${l}, ${r})`;
            default: return `(${l} ${node.op} ${r})`;
          }
        }
        case 'UnaryExpr': {
          const arg = genExpr(node.argument);
          if (node.op === 'not') return `(!${arg})`;
          return `(${node.op}${arg})`;
        }
        case 'TernaryExpr':
          return `(${genExpr(node.test)} ? ${genExpr(node.consequent)} : ${genExpr(node.alternate)})`;
        case 'ListExpr':
          return `[${node.elements.map(genExpr).join(', ')}]`;
        case 'TupleExpr':
          return `[${node.elements.map(genExpr).join(', ')}]`;
        case 'DictExpr': {
          const entries = node.entries.map(e => `[${genExpr(e.key)}]: ${genExpr(e.val)}`);
          return `({ ${entries.join(', ')} })`;
        }
        default:
          return 'null';
      }
    }

    function genStmt(stmt, indent = '  ') {
      switch (stmt.type) {
        case 'ImportStmt': {
          return stmt.names.map(n => {
            const modName = n.name;
            const alias = n.alias || modName.split('.').pop();
            return `${indent}${alias} = __rt.modules[${JSON.stringify(modName)}];`;
          }).join('\n');
        }
        case 'FromImportStmt': {
          const mod = stmt.module;
          return stmt.names.map(n => {
            const alias = n.alias || n.name;
            return `${indent}${alias} = __rt.modules[${JSON.stringify(mod)}]?.[${JSON.stringify(n.name)}];`;
          }).join('\n');
        }
        case 'AssignStmt': {
          const valStr = genExpr(stmt.value);
          if (stmt.target.type === 'SimpleTarget' || stmt.target.type === 'Identifier') {
            const name = stmt.target.name;
            if (stmt.op === '=') return `${indent}${name} = ${valStr};`;
            return `${indent}${name} ${stmt.op} ${valStr};`;
          }
          if (stmt.target.type === 'TupleTarget') {
            const names = stmt.target.targets.join(', ');
            return `${indent}[${names}] = ${valStr};`;
          }
          const tgtStr = genExpr(stmt.target);
          if (stmt.op === '=') return `${indent}${tgtStr} = ${valStr};`;
          return `${indent}${tgtStr} ${stmt.op} ${valStr};`;
        }
        case 'ExprStmt':
          return `${indent}${genExpr(stmt.expr)};`;
        case 'WhileStmt': {
          const testStr = genExpr(stmt.test);
          const bodyStmts = stmt.body.map(s => genStmt(s, indent + '  ')).join('\n');
          return `${indent}while (${testStr}) {\n${indent}  await __rt.yieldCheck();\n${bodyStmts}\n${indent}}`;
        }
        case 'ForStmt': {
          const iterStr = genExpr(stmt.iter);
          let targetDecl = '';
          if (stmt.target.type === 'SimpleTarget') targetDecl = stmt.target.name;
          else if (stmt.target.type === 'TupleTarget') targetDecl = `[${stmt.target.targets.join(', ')}]`;
          const bodyStmts = stmt.body.map(s => genStmt(s, indent + '  ')).join('\n');
          return `${indent}for (${targetDecl} of __rt.iter(${iterStr})) {\n${indent}  await __rt.yieldCheck();\n${bodyStmts}\n${indent}}`;
        }
        case 'IfStmt': {
          let out = `${indent}if (${genExpr(stmt.test)}) {\n`;
          out += stmt.consequent.map(s => genStmt(s, indent + '  ')).join('\n') + `\n${indent}}`;
          if (stmt.elifBlocks) {
            for (const eb of stmt.elifBlocks) {
              out += ` else if (${genExpr(eb.test)}) {\n`;
              out += eb.body.map(s => genStmt(s, indent + '  ')).join('\n') + `\n${indent}}`;
            }
          }
          if (stmt.alternate) {
            out += ` else {\n`;
            out += stmt.alternate.map(s => genStmt(s, indent + '  ')).join('\n') + `\n${indent}}`;
          }
          return out;
        }
        case 'DefStmt': {
          const pList = stmt.params.map(p => {
            if (p.isRest) return `...${p.name}`;
            if (p.defaultValue) return `${p.name} = ${genExpr(p.defaultValue)}`;
            return p.name;
          }).join(', ');
          const body = stmt.body.map(s => genStmt(s, indent + '  ')).join('\n');
          return `${indent}${stmt.name} = async function(${pList}) {\n${body}\n${indent}};`;
        }
        case 'ReturnStmt':
          return `${indent}return ${stmt.value ? genExpr(stmt.value) : ''};`;
        case 'BreakStmt':
          return `${indent}break;`;
        case 'ContinueStmt':
          return `${indent}continue;`;
        case 'PassStmt':
          return `${indent}/* pass */`;
        case 'RaiseStmt':
          if (stmt.expr) {
            return `${indent}throw ${genExpr(stmt.expr)};`;
          }
          return `${indent}throw __err;`;
        case 'TryStmt': {
          let out = `${indent}try {\n`;
          out += stmt.body.map(s => genStmt(s, indent + '  ')).join('\n') + `\n${indent}} catch (__err) {\n`;
          if (stmt.handlers && stmt.handlers.length > 0) {
            const h = stmt.handlers[0];
            if (h.name) out += `${indent}  let ${h.name} = __err;\n`;
            out += h.body.map(s => genStmt(s, indent + '  ')).join('\n') + '\n';
          }
          out += `${indent}}`;
          if (stmt.finalBody) {
            out += ` finally {\n`;
            out += stmt.finalBody.map(s => genStmt(s, indent + '  ')).join('\n') + `\n${indent}}`;
          }
          return out;
        }
        default:
          return `${indent}/* unsupported stmt */`;
      }
    }

    const declHeader = declaredVars.size > 0 ? `  let ${Array.from(declaredVars).join(', ')};\n` : '';
    const initDefaults = `  machine = __rt.modules.machine;\n  time = __rt.modules.time;\n  utime = __rt.modules.utime;\n  math = __rt.modules.math;\n  random = __rt.modules.random;\n  sys = __rt.modules.sys;\n  Pin = machine.Pin;\n  PWM = machine.PWM;\n  ADC = machine.ADC;\n  Timer = machine.Timer;\n  UART = machine.UART;\n`;
    const stmtsCode = ast.body.map(s => genStmt(s, '  ')).join('\n');

    return `// Compiled by ArduSim MicroPython Engine\nreturn async function runMicroPython(__rt) {\n  const { print, range, len, abs, min, max, sum, round, int, float, str, bool, list, dict, bytes, bytearray, ord, chr, RuntimeError, ValueError, TypeError, Exception, KeyError, IndexError, OSError } = __rt.builtins;\n\n${declHeader}\n${initDefaults}\n${stmtsCode}\n};`;
  }

  /* ──────────────────────────────────────────────────────────
     5. HARDWARE RUNTIME BRIDGE
     ────────────────────────────────────────────────────────── */

  function resolvePinNumber(id, board) {
    if (typeof id === 'number') return id;
    if (typeof id === 'string') {
      const trimmed = id.trim();
      if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10);
      const upper = trimmed.toUpperCase();
      if (upper === 'LED' || upper === 'LED_BUILTIN') {
        if (board === 'pico2w') return 25;
        if (board === 'esp32_devkit_v1') return 2;
        if (board === 'esp32_s3') return 48;
        if (board === 'esp32_c3') return 8;
        return 13;
      }
      const gp = upper.match(/^GP(\d+)$/);
      if (gp) return parseInt(gp[1], 10);
      const d = upper.match(/^D(\d+)$/);
      if (d) return parseInt(d[1], 10);
      const gpio = upper.match(/^GPIO(\d+)$/);
      if (gpio) return parseInt(gpio[1], 10);
      const a = upper.match(/^A(\d+)$/);
      if (a) {
        const num = parseInt(a[1], 10);
        if (board === 'pico2w') return 26 + num;
        return 14 + num;
      }
    }
    if (id && (typeof id === 'object' || typeof id === 'function') && id._gpio !== undefined) {
      return id._gpio;
    }
    return 0;
  }

  function createRuntime(sim) {
    const board = sim.board || 'arduino_uno';

    // ── Pin Class ──
    function Pin(id, mode, pull, value) {
      if (!(this instanceof Pin)) {
        return new Pin(id, mode, pull, value);
      }
      this._id = id;
      this._gpio = resolvePinNumber(id, board);
      this._mode = mode !== undefined ? mode : Pin.IN;
      this._pull = pull !== undefined ? pull : -1;

      this.init(this._mode, this._pull, value);

      // Return callable function proxy so `led(1)` or `led()` works just like in MicroPython
      const self = this;
      const fn = function (v) {
        return self.value(v);
      };
      Object.setPrototypeOf(fn, Pin.prototype);
      Object.assign(fn, this);
      return fn;
    }

    Pin.IN = 0;
    Pin.OUT = 1;
    Pin.OPEN_DRAIN = 2;
    Pin.PULL_UP = 1;
    Pin.PULL_DOWN = 2;
    Pin.IRQ_RISING = 1;
    Pin.IRQ_FALLING = 2;
    Pin.IRQ_LOW_LEVEL = 4;
    Pin.IRQ_HIGH_LEVEL = 8;

    Pin.prototype.init = function (mode, pull, value) {
      if (mode !== undefined && mode !== null) this._mode = mode;
      if (pull !== undefined && pull !== null) this._pull = pull;

      const key = `pin_${this._gpio}`;
      if (this._mode === Pin.OUT) {
        sim.pinModes[key] = 'OUTPUT';
      } else {
        sim.pinModes[key] = this._pull === Pin.PULL_UP ? 'INPUT_PULLUP' : (this._pull === Pin.PULL_DOWN ? 'INPUT_PULLDOWN' : 'INPUT');
      }

      if (value !== undefined && value !== null) {
        this.value(value);
      }
    };

    Pin.prototype.value = function (v) {
      const key = `pin_${this._gpio}`;
      if (v !== undefined) {
        const numVal = v ? 1 : 0;
        sim.pinStates[key] = numVal ? 255 : 0;
        if (sim._emitPinChange) sim._emitPinChange(key, numVal ? 255 : 0);
        return undefined;
      }
      return (sim.pinStates[key] || 0) > 0 ? 1 : 0;
    };

    Pin.prototype.on = function () { this.value(1); };
    Pin.prototype.off = function () { this.value(0); };
    Pin.prototype.high = function () { this.value(1); };
    Pin.prototype.low = function () { this.value(0); };
    Pin.prototype.toggle = function () {
      const cur = this.value();
      this.value(cur ? 0 : 1);
    };

    Pin.prototype.irq = function (handler, trigger) {
      this._irqHandler = handler;
      const trig = trigger || (Pin.IRQ_RISING | Pin.IRQ_FALLING);
      const mode = (trig === Pin.IRQ_RISING) ? 'RISING' : (trig === Pin.IRQ_FALLING ? 'FALLING' : 'CHANGE');
      if (sim.attachInterrupt) {
        sim.attachInterrupt(this._gpio, () => {
          if (typeof this._irqHandler === 'function') {
            this._irqHandler(this);
          }
        }, mode);
      }
    };

    // ── PWM Class ──
    function PWM(pin, freq = 1000, duty_u16 = 0) {
      if (!(this instanceof PWM)) {
        return new PWM(pin, freq, duty_u16);
      }
      this._gpio = resolvePinNumber(pin, board);
      this._freq = freq;
      this._duty_u16 = duty_u16;
      sim.pinModes[`pin_${this._gpio}`] = 'OUTPUT';
      if (duty_u16 > 0) this.duty_u16(duty_u16);
    }

    PWM.prototype.freq = function (f) {
      if (f !== undefined) { this._freq = f; return undefined; }
      return this._freq;
    };

    PWM.prototype.duty_u16 = function (val) {
      if (val !== undefined) {
        this._duty_u16 = Math.max(0, Math.min(65535, Math.round(val)));
        const duty8 = Math.round((this._duty_u16 * 255) / 65535);
        const key = `pin_${this._gpio}`;
        sim.pinStates[key] = duty8;
        if (sim._emitPinChange) sim._emitPinChange(key, duty8);
        return undefined;
      }
      return this._duty_u16;
    };

    PWM.prototype.duty_ns = function (ns) {
      if (ns !== undefined) {
        const periodNs = 1e9 / this._freq;
        return this.duty_u16(Math.round((ns / periodNs) * 65535));
      }
      const periodNs = 1e9 / this._freq;
      return Math.round((this._duty_u16 / 65535) * periodNs);
    };

    PWM.prototype.deinit = function () {
      this.duty_u16(0);
    };

    // ── ADC Class ──
    function ADC(pin) {
      if (!(this instanceof ADC)) {
        return new ADC(pin);
      }
      this._gpio = resolvePinNumber(pin, board);
      sim.pinModes[`pin_${this._gpio}`] = 'INPUT';
    }

    ADC.prototype.read_u16 = function () {
      const key = `pin_${this._gpio}`;
      const val = sim.pinStates[key] !== undefined ? sim.pinStates[key] : 0;
      // ArduSim analog values are 0-1023 (or 0-255)
      const normalized = val > 255 ? val / 1023 : val / 255;
      return Math.min(65535, Math.round(normalized * 65535));
    };

    // ── Timer Class ──
    function Timer(id = -1) {
      if (!(this instanceof Timer)) {
        return new Timer(id);
      }
      this._id = id;
      this._intervalId = null;
      this._timeoutId = null;
    }
    Timer.ONE_SHOT = 0;
    Timer.PERIODIC = 1;

    Timer.prototype.init = function ({ period = 1000, mode = Timer.PERIODIC, callback = null } = {}) {
      this.deinit();
      if (!callback) return;
      if (mode === Timer.ONE_SHOT) {
        this._timeoutId = setTimeout(() => {
          if (sim.isRunning) callback(this);
        }, period);
      } else {
        this._intervalId = setInterval(() => {
          if (sim.isRunning) callback(this);
          else this.deinit();
        }, period);
      }
    };

    Timer.prototype.deinit = function () {
      if (this._intervalId) { clearInterval(this._intervalId); this._intervalId = null; }
      if (this._timeoutId) { clearTimeout(this._timeoutId); this._timeoutId = null; }
    };

    // Support .decode(), .strip(), .startswith(), .endswith() on strings for MicroPython bytes compatibility
    if (!String.prototype.decode) {
      String.prototype.decode = function (_enc) { return this.toString(); };
    }
    if (!String.prototype.strip) {
      String.prototype.strip = function () { return this.trim(); };
    }
    if (!String.prototype.startswith) {
      String.prototype.startswith = function (prefix) { return this.startsWith(prefix); };
    }
    if (!String.prototype.endswith) {
      String.prototype.endswith = function (suffix) { return this.endsWith(suffix); };
    }

    // ── PyBytes helper ──
    function toPyBytes(str) {
      if (str === null || str === undefined) return null;
      return String(str);
    }

    // ── UART Class (MicroPython hardware serial for Pico / RP2040 / RP2350) ──
    function UART(id = 0, ...rest) {
      if (!(this instanceof UART)) {
        return new UART(id, ...rest);
      }
      this._id = typeof id === 'number' ? id : (parseInt(id, 10) || 0);
      this._rxBuf = [];
      this._baudrate = 9600;
      this._bits = 8;
      this._parity = null;
      this._stop = 1;
      this._timeout = 1000;
      this._rxPin = this._id === 1 ? 5 : 1;
      this._txPin = this._id === 1 ? 4 : 0;

      this.init(...rest);
    }

    UART.prototype.init = function (baudrate, bits, parity, stop, tx, rx, ...extra) {
      let kwargs = null;
      const allArgs = [baudrate, bits, parity, stop, tx, rx, ...extra].filter(a => a !== undefined);
      if (allArgs.length > 0 && typeof allArgs[allArgs.length - 1] === 'object' && allArgs[allArgs.length - 1] !== null && !allArgs[allArgs.length - 1]._gpio && !Array.isArray(allArgs[allArgs.length - 1])) {
        kwargs = allArgs[allArgs.length - 1];
      }

      if (kwargs) {
        if (kwargs.baudrate !== undefined) this._baudrate = kwargs.baudrate;
        else if (kwargs.baud !== undefined) this._baudrate = kwargs.baud;
        if (kwargs.bits !== undefined) this._bits = kwargs.bits;
        if (kwargs.parity !== undefined) this._parity = kwargs.parity;
        if (kwargs.stop !== undefined) this._stop = kwargs.stop;
        if (kwargs.timeout !== undefined) this._timeout = kwargs.timeout;
        if (kwargs.tx !== undefined) tx = kwargs.tx;
        if (kwargs.rx !== undefined) rx = kwargs.rx;
      }

      if (typeof baudrate === 'number') this._baudrate = baudrate;
      if (typeof bits === 'number') this._bits = bits;
      if (parity !== undefined && typeof parity !== 'object') this._parity = parity;
      if (typeof stop === 'number') this._stop = stop;

      if (board === 'pico2w' || board === 'pico') {
        if (this._id === 1) {
          this._txPin = tx !== undefined ? resolvePinNumber(tx, board) : 4;
          this._rxPin = rx !== undefined ? resolvePinNumber(rx, board) : 5;
        } else {
          this._txPin = tx !== undefined ? resolvePinNumber(tx, board) : 0;
          this._rxPin = rx !== undefined ? resolvePinNumber(rx, board) : 1;
        }
      } else if (board === 'esp32_devkit_v1' || board === 'esp32_s3' || board === 'esp32_c3') {
        if (this._id === 1) {
          this._txPin = tx !== undefined ? resolvePinNumber(tx, board) : 9;
          this._rxPin = rx !== undefined ? resolvePinNumber(rx, board) : 10;
        } else if (this._id === 2) {
          this._txPin = tx !== undefined ? resolvePinNumber(tx, board) : 17;
          this._rxPin = rx !== undefined ? resolvePinNumber(rx, board) : 16;
        } else {
          this._txPin = tx !== undefined ? resolvePinNumber(tx, board) : 1;
          this._rxPin = rx !== undefined ? resolvePinNumber(rx, board) : 3;
        }
      } else {
        this._txPin = tx !== undefined ? resolvePinNumber(tx, board) : 1;
        this._rxPin = rx !== undefined ? resolvePinNumber(rx, board) : 0;
      }

      if (sim.pinModes) {
        sim.pinModes['pin_' + this._txPin] = 'OUTPUT';
        sim.pinModes['pin_' + this._rxPin] = 'INPUT';
      }
      if (sim.pinStates) {
        sim.pinStates['pin_' + this._txPin] = 1;
      }

      sim._uartChannels = sim._uartChannels || {};
      sim._uartChannels[this._rxPin] = this;
      sim._uartChannels['GP' + this._rxPin] = this;
      sim._uartChannels['pin_' + this._rxPin] = this;
      sim._uartChannels[this._id] = this;

      const parsedBaud = Number(this._baudrate);
      if (Number.isFinite(parsedBaud) && parsedBaud > 0 && (this._id === 0 || sim.serialBaud == null)) {
        sim.serialBaud = Math.round(parsedBaud);
      }

      if (sim._serialLog) {
        sim._serialLog(`[Pico UART${this._id}] Initialized at ${this._baudrate} baud (TX=GP${this._txPin}, RX=GP${this._rxPin})\n`, 'system');
      }
    };

    UART.prototype.deinit = function () {
      this._rxBuf = [];
      if (sim._uartChannels) {
        delete sim._uartChannels[this._rxPin];
        delete sim._uartChannels['GP' + this._rxPin];
        delete sim._uartChannels['pin_' + this._rxPin];
        delete sim._uartChannels[this._id];
      }
      if (sim._serialLog) {
        sim._serialLog(`[Pico UART${this._id}] Deinitialized\n`, 'system');
      }
    };

    UART.prototype.any = function () {
      let count = this._rxBuf.length;
      if (this._id === 0 && sim.serialInputBuffer && sim.serialInputBuffer.length > 0) {
        count += sim.serialInputBuffer.length;
      }
      return count;
    };

    UART.prototype.read = function (nbytes) {
      const avail = this.any();
      if (avail === 0) return null;

      const toRead = (nbytes !== undefined && nbytes !== null && nbytes > 0)
        ? Math.min(nbytes, avail)
        : avail;

      let result = '';
      while (result.length < toRead && this._rxBuf.length > 0) {
        result += this._rxBuf.shift();
      }
      if (this._id === 0 && sim.serialInputBuffer && result.length < toRead) {
        while (result.length < toRead && sim.serialInputBuffer.length > 0) {
          result += sim.serialInputBuffer.shift();
        }
      }

      return toPyBytes(result);
    };

    UART.prototype.readline = function () {
      let str = this._rxBuf.join('');
      if (this._id === 0 && sim.serialInputBuffer && sim.serialInputBuffer.length > 0) {
        str += sim.serialInputBuffer.join('');
      }
      if (str.length === 0) return null;

      const idx = str.indexOf('\n');
      if (idx !== -1) {
        return this.read(idx + 1);
      } else {
        return this.read();
      }
    };

    UART.prototype.readinto = function (buf, nbytes) {
      if (!buf || typeof buf.length !== 'number') return 0;
      const avail = this.any();
      if (avail === 0) return null;

      const maxBytes = (nbytes !== undefined && nbytes !== null)
        ? Math.min(nbytes, buf.length)
        : buf.length;
      const count = Math.min(maxBytes, avail);

      const bytes = this.read(count);
      if (!bytes) return 0;
      for (let i = 0; i < bytes.length; i++) {
        buf[i] = bytes.charCodeAt(i);
      }
      return bytes.length;
    };

    UART.prototype.write = function (data) {
      let text = '';
      if (typeof data === 'string') {
        text = data;
      } else if (typeof data === 'number') {
        text = String.fromCharCode(data & 0xff);
      } else if (Array.isArray(data) || (data && typeof data === 'object' && typeof data.length === 'number')) {
        for (let i = 0; i < data.length; i++) {
          const item = data[i];
          text += typeof item === 'number' ? String.fromCharCode(item & 0xff) : String(item);
        }
      } else {
        text = String(data != null ? data : '');
      }

      if (sim._serialLog) {
        sim._serialLog(text, 'data');
      }

      const txPin = this._txPin;
      const k = 'pin_' + txPin;
      if (sim.pinStates) {
        sim.pinStates[k] = 1;
      }
      if (sim._emitPinChange) {
        sim._emitPinChange(k, 1);
      }

      if (typeof window !== 'undefined' && window.NetworkPacketBus) {
        window.NetworkPacketBus.routeWiredSerial(sim, 'GP' + txPin, text);
      }

      return text.length;
    };

    UART.prototype.sendbreak = function () {
    };

    UART.prototype.flush = function () {
    };

    // ── Modules ──
    const machine = {
      Pin,
      PWM,
      ADC,
      Timer,
      UART
    };

    const time = {
      sleep: async function (sec) {
        if (!sim.isRunning) throw new Error('SIMULATION_STOPPED');
        const ms = Math.max(1, Math.round((sec || 0) * 1000));
        sim.simTime = (sim.simTime || 0) + ms;
        sim._iterSinceDelay = 0;
        if (typeof sim._delayPromise === 'function') {
          await sim._delayPromise(ms / (sim.speed || 1));
        } else {
          await new Promise(r => setTimeout(r, Math.min(ms, 50)));
        }
        if (!sim.isRunning) throw new Error('SIMULATION_STOPPED');
      },
      sleep_ms: async function (ms) {
        if (!sim.isRunning) throw new Error('SIMULATION_STOPPED');
        const delayMs = Math.max(1, Math.round(ms || 0));
        sim.simTime = (sim.simTime || 0) + delayMs;
        sim._iterSinceDelay = 0;
        if (typeof sim._delayPromise === 'function') {
          await sim._delayPromise(delayMs / (sim.speed || 1));
        } else {
          await new Promise(r => setTimeout(r, Math.min(delayMs, 50)));
        }
        if (!sim.isRunning) throw new Error('SIMULATION_STOPPED');
      },
      sleep_us: async function (us) {
        if (!sim.isRunning) throw new Error('SIMULATION_STOPPED');
        const ms = Math.max(1, Math.round((us || 0) / 1000));
        sim.simTime = (sim.simTime || 0) + ms;
        sim._iterSinceDelay = 0;
        if (typeof sim._delayPromise === 'function') {
          await sim._delayPromise(ms / (sim.speed || 1));
        } else {
          await new Promise(r => setTimeout(r, Math.min(ms, 50)));
        }
        if (!sim.isRunning) throw new Error('SIMULATION_STOPPED');
      },
      ticks_ms: function () {
        return Math.floor(sim.simTime || 0);
      },
      ticks_us: function () {
        return Math.floor((sim.simTime || 0) * 1000);
      },
      ticks_diff: function (t1, t2) {
        return (t1 - t2);
      },
      time: function () {
        return Math.floor((sim.simTime || 0) / 1000);
      }
    };

    const mathModule = {
      sin: Math.sin, cos: Math.cos, tan: Math.tan,
      asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
      sqrt: Math.sqrt, pow: Math.pow, exp: Math.exp, log: Math.log, log10: Math.log10,
      floor: Math.floor, ceil: Math.ceil, trunc: Math.trunc,
      pi: Math.PI, e: Math.E,
      radians: deg => deg * (Math.PI / 180),
      degrees: rad => rad * (180 / Math.PI)
    };

    const randomModule = {
      random: () => Math.random(),
      randint: (a, b) => Math.floor(Math.random() * (b - a + 1)) + a,
      choice: arr => arr && arr.length > 0 ? arr[Math.floor(Math.random() * arr.length)] : null,
      uniform: (a, b) => a + Math.random() * (b - a)
    };

    const sysModule = {
      version: '3.4.0 (MicroPython for ArduSim)',
      platform: board === 'pico2w' ? 'rp2' : ((board === 'esp32_devkit_v1' || board === 'esp32_s3' || board === 'esp32_c3') ? 'esp32' : 'arduino')
    };

    // ── Exception Classes ──
    function createExceptionClass(name) {
      function PyErr(msg) {
        if (!(this instanceof PyErr)) return new PyErr(msg);
        this.name = name;
        this.message = msg || '';
        if (Error.captureStackTrace) Error.captureStackTrace(this, PyErr);
      }
      PyErr.prototype = Object.create(Error.prototype);
      PyErr.prototype.constructor = PyErr;
      PyErr.prototype.toString = function () {
        return `${this.name}: ${this.message}`;
      };
      return PyErr;
    }

    const RuntimeError = createExceptionClass('RuntimeError');
    const ValueError = createExceptionClass('ValueError');
    const TypeError = createExceptionClass('TypeError');
    const ExceptionClass = createExceptionClass('Exception');
    const KeyError = createExceptionClass('KeyError');
    const IndexError = createExceptionClass('IndexError');
    const OSError = createExceptionClass('OSError');

    // ── Network Module (WLAN Wi-Fi simulation) ──
    function _getBoardCenter() {
      const canvas = typeof window !== 'undefined' ? window.CircuitCanvas : null;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      if (typeof canvas.getBoardInstByIndex === 'function' && sim && sim.boardIndex !== undefined) {
        const b = canvas.getBoardInstByIndex(sim.boardIndex);
        if (b) {
          const bw = b.width || (b.type === 'pico2w' ? 130 : 120);
          const bh = b.height || (b.type === 'pico2w' ? 280 : 120);
          return { x: b.x + bw / 2, y: b.y + bh / 2 };
        }
      }
      if (typeof canvas.getBoardInst === 'function') {
        const b = canvas.getBoardInst();
        if (b) {
          const bw = b.width || (b.type === 'pico2w' ? 130 : 120);
          const bh = b.height || (b.type === 'pico2w' ? 280 : 120);
          return { x: b.x + bw / 2, y: b.y + bh / 2 };
        }
      }
      const targetBoard = (sim && sim.board) || 'pico2w';
      for (let i = 0; i < canvas.components.length; i++) {
        const c = canvas.components[i];
        if (c.type === targetBoard || c.type === 'pico2w' || c.type === 'esp32_devkit_v1' || c.type === 'esp32_s3' || c.type === 'esp32_c3') {
          const cw = c.width || (c.type === 'pico2w' ? 130 : 120);
          const ch = c.height || (c.type === 'pico2w' ? 280 : 120);
          return { x: c.x + cw / 2, y: c.y + ch / 2 };
        }
      }
      return null;
    }

    function _findHotspot(ssid) {
      const canvas = typeof window !== 'undefined' ? window.CircuitCanvas : null;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      for (let i = 0; i < canvas.components.length; i++) {
        const c = canvas.components[i];
        if (c.type === 'wifi_module' && c.props && c.props.ssid === ssid) {
          return c;
        }
      }
      return null;
    }

    function _calcRSSI(txPower, boardCx, boardCy, apX, apY, apW, apH) {
      const dx = (apX + (apW || 80) / 2) - boardCx;
      const dy = (apY + (apH || 80) / 2) - boardCy;
      const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const p0 = (txPower <= 0 ? txPower : txPower - 50);
      const rssi = p0 - (20 * Math.log10(dist / 10));
      return Math.max(-95, Math.min(-30, Math.round(rssi)));
    }

    function _clientIpFromGateway(gw, boardIndex) {
      if (!gw || typeof gw !== 'string') return '192.168.4.' + (105 + (Number(boardIndex) || 0));
      const parts = gw.split('.');
      if (parts.length !== 4) return '192.168.4.' + (105 + (Number(boardIndex) || 0));
      parts[3] = String(105 + (Number(boardIndex) || 0));
      return parts.join('.');
    }

    function _genBSSID(id) {
      let hash = 0;
      const str = String(id || 'wifi_1');
      for (let i = 0; i < str.length; i++) {
        hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
      }
      const h = (hash >>> 0).toString(16).padStart(8, '0');
      return '02:' + h.slice(0, 2) + ':' + h.slice(2, 4) + ':' + h.slice(4, 6) + ':00:01';
    }

    function _securityToAuthType(security) {
      if (!security || security === 'OPEN') return 0;
      if (security === 'WEP') return 1;
      if (security === 'WPA-PSK') return 2;
      if (security === 'WPA2-PSK') return 3;
      if (security === 'WPA/WPA2-PSK') return 4;
      if (security === 'WPA3-PSK') return 5;
      return 3;
    }

    class WLAN {
      constructor(interfaceId = 0) {
        this.interfaceId = interfaceId;
        this._active = false;
        this._status = 0; // STAT_IDLE
        this._ssid = '';
        this._password = '';
        this._ip = '0.0.0.0';
        this._subnet = '0.0.0.0';
        this._gateway = '0.0.0.0';
        this._dns = '0.0.0.0';
        this._rssi = 0;
        this._connectTimer = null;
        this._connectedHotspot = null;
      }

      active(val) {
        if (val !== undefined) {
          this._active = Boolean(val);
          if (!this._active) {
            this.disconnect();
          }
          return this._active;
        }
        return this._active;
      }

      connect(ssid, password) {
        this._ssid = ssid || '';
        this._password = password || '';
        this._status = 1; // STAT_CONNECTING
        if (sim) {
          sim._wifiConnecting = true;
          sim._wifiConnected = false;
          sim.wifiConnected = false;
        }
        if (this._connectTimer) clearTimeout(this._connectTimer);

        const connectDelay = Math.max(20, Math.round(150 / (sim?.speed || 1)));
        this._connectTimer = setTimeout(() => {
          this._connectTimer = null;
          const hotspot = _findHotspot(this._ssid);
          if (!hotspot) {
            this._status = -2; // STAT_NO_AP_FOUND
            this._connectedHotspot = null;
            this._rssi = 0;
            if (sim) {
              sim._wifiConnected = false;
              sim.wifiConnected = false;
              sim._wifiConnecting = false;
              if (sim._serialLog) sim._serialLog(`[Pico Wi-Fi] SSID not found: "${this._ssid}"\n`, 'system');
            }
            return;
          }

          const sec = (hotspot.props && hotspot.props.security) || 'WPA2-PSK';
          const expectedPass = (hotspot.props && hotspot.props.password) || '';
          if (sec !== 'OPEN' && expectedPass !== this._password) {
            this._status = -3; // STAT_WRONG_PASSWORD
            this._connectedHotspot = null;
            this._rssi = 0;
            if (sim) {
              sim._wifiConnected = false;
              sim.wifiConnected = false;
              sim._wifiConnecting = false;
              if (sim._serialLog) sim._serialLog(`[Pico Wi-Fi] Wrong password for "${this._ssid}"\n`, 'system');
            }
            return;
          }

          // Hotspot found and credentials matched!
          const bIdx = (sim && sim.boardIndex) || 0;
          const gw = (hotspot.props && hotspot.props.ipAddress) || '192.168.4.1';
          const clientIP = _clientIpFromGateway(gw, bIdx);
          this._ip = clientIP;
          this._gateway = gw;
          this._subnet = '255.255.255.0';
          this._dns = gw;
          this._status = 3; // STAT_GOT_IP
          this._connectedHotspot = hotspot;

          // Calculate initial RSSI based on physical distance on canvas
          const boardCenter = _getBoardCenter();
          const txPower = (hotspot.props && hotspot.props.txPower) ?? 20;
          if (boardCenter) {
            this._rssi = _calcRSSI(txPower, boardCenter.x, boardCenter.y,
              hotspot.x, hotspot.y, hotspot.width || 80, hotspot.height || 80);
          } else {
            this._rssi = -50;
          }

          if (sim) {
            sim._wifiConnected = true;
            sim.wifiConnected = true;
            sim._wifiConnecting = false;
            sim._wifiClientIP = clientIP;
            sim._wifiSSID = this._ssid;
            if (sim._serialLog) sim._serialLog(`[Pico Wi-Fi] Connected to "${this._ssid}"! IP: ${clientIP} (RSSI: ${this._rssi} dBm)\n`, 'system');
          }

          if (hotspot._state && hotspot._state.clients) {
            const clientKey = bIdx === 0 ? 'pico2w' : ('pico2w_' + bIdx);
            hotspot._state.clients.set(clientKey, { ip: clientIP, rssi: this._rssi, time: Date.now() });
            if (typeof hotspot._state.lastTxTime !== 'undefined') hotspot._state.lastTxTime = Date.now();
          }
        }, connectDelay);
      }

      disconnect() {
        this._status = 0; // STAT_IDLE
        if (this._connectTimer) {
          clearTimeout(this._connectTimer);
          this._connectTimer = null;
        }
        if (this._connectedHotspot && this._connectedHotspot._state && this._connectedHotspot._state.clients) {
          const bIdx = (sim && sim.boardIndex) || 0;
          this._connectedHotspot._state.clients.delete(bIdx === 0 ? 'pico2w' : ('pico2w_' + bIdx));
        }
        this._connectedHotspot = null;
        this._rssi = 0;
        if (sim) {
          sim._wifiConnected = false;
          sim.wifiConnected = false;
          sim._wifiConnecting = false;
          sim._wifiClientIP = null;
          sim._wifiSSID = null;
          if (sim._serialLog) sim._serialLog('[Pico Wi-Fi] Disconnected\n', 'system');
        }
      }

      status(param) {
        if (param === 'rssi') {
          if (!this.isconnected() || !this._ssid) return 0;
          const hotspot = this._connectedHotspot || _findHotspot(this._ssid);
          if (!hotspot) return -90;
          const boardCenter = _getBoardCenter();
          if (!boardCenter) return this._rssi || -50;
          const txPower = (hotspot.props && hotspot.props.txPower) ?? 20;
          this._rssi = _calcRSSI(txPower, boardCenter.x, boardCenter.y,
            hotspot.x, hotspot.y, hotspot.width || 80, hotspot.height || 80);
          return this._rssi;
        }
        if (param === 'stations') {
          if (this.interfaceId === 1 && this._connectedHotspot && this._connectedHotspot._state && this._connectedHotspot._state.clients) {
            const list = [];
            this._connectedHotspot._state.clients.forEach((c, k) => {
              list.push([k, c.ip || '0.0.0.0']);
            });
            return list;
          }
          return [];
        }
        return this._status;
      }

      isconnected() {
        return this._status === 3;
      }

      ifconfig(config) {
        if (config && Array.isArray(config) && config.length >= 4) {
          this._ip = String(config[0]);
          this._subnet = String(config[1]);
          this._gateway = String(config[2]);
          this._dns = String(config[3]);
        }
        return [this._ip, this._subnet, this._gateway, this._dns];
      }

      config(param) {
        if (param === 'mac') {
          const canvas = typeof window !== 'undefined' ? window.CircuitCanvas : null;
          if (canvas) {
            const b = typeof canvas.getBoardInstByIndex === 'function'
              ? canvas.getBoardInstByIndex(sim?.boardIndex || 0)
              : (typeof canvas.getBoardInst === 'function' ? canvas.getBoardInst() : null);
            if (b && b.props && b.props.mac) return b.props.mac;
          }
          return '28:cd:c1:00:11:22';
        }
        if (param === 'ssid') return this._ssid;
        if (param === 'channel') return this._connectedHotspot ? (this._connectedHotspot.props?.channel || 6) : 6;
        if (param === 'security') return this._connectedHotspot ? (this._connectedHotspot.props?.security || 'WPA2-PSK') : 'OPEN';
        return null;
      }

      scan() {
        const canvas = typeof window !== 'undefined' ? window.CircuitCanvas : null;
        if (canvas && Array.isArray(canvas.components)) {
          const boardCenter = _getBoardCenter();
          const results = [];
          for (let j = 0; j < canvas.components.length; j++) {
            const c = canvas.components[j];
            if (c.type === 'wifi_module' && c.props) {
              const txPower = c.props.txPower ?? 20;
              const rssi = boardCenter
                ? _calcRSSI(txPower, boardCenter.x, boardCenter.y, c.x, c.y, c.width || 80, c.height || 80)
                : -45;
              const bssid = _genBSSID(c.id);
              const channel = c.props.channel || 6;
              const authType = _securityToAuthType(c.props.security);
              const hidden = !!c.props.hidden;
              results.push([c.props.ssid || '', bssid, channel, rssi, authType, hidden]);
            }
          }
          if (results.length > 0) return results;
        }
        return [
          ['ArduSim_Network', '28:cd:c1:00:11:22', 1, -45, 3, false],
          ['Home_WiFi', 'a0:20:a6:12:34:56', 6, -60, 4, false],
          ['Lab_Guest', 'c4:e9:84:78:90:ab', 11, -72, 4, false]
        ];
      }
    }

    const networkModule = {
      STA_IF: 0,
      AP_IF: 1,
      STAT_IDLE: 0,
      STAT_CONNECTING: 1,
      STAT_WRONG_PASSWORD: -3,
      STAT_NO_AP_FOUND: -2,
      STAT_CONNECT_FAIL: -1,
      STAT_GOT_IP: 3,
      CYW43_LINK_DOWN: 0,
      CYW43_LINK_JOIN: 1,
      CYW43_LINK_NOET: -2,
      CYW43_LINK_BADAUTH: -3,
      CYW43_LINK_NONET: -2,
      CYW43_LINK_FAIL: -1,
      CYW43_LINK_UP: 3,
      WLAN: function (interfaceId) {
        return new WLAN(interfaceId);
      }
    };

    // ── Yield / Throttle helper ──
    let _lastYield = performance.now();
    let _yieldCount = 0;
    async function yieldCheck() {
      if (!sim.isRunning) throw new Error('SIMULATION_STOPPED');
      if (sim.isPaused) {
        await new Promise(resolve => { sim._resumeResolve = resolve; });
        _lastYield = performance.now();
      }
      _yieldCount++;
      if (_yieldCount % 50 === 0 || performance.now() - _lastYield > 16) {
        _yieldCount = 0;
        await new Promise(r => setTimeout(r, 0));
        _lastYield = performance.now();
      }
    }

    // ── Built-in Functions ──
    function pyPrint(...args) {
      const formatted = args.map(a => {
        if (a === null) return 'None';
        if (a === true) return 'True';
        if (a === false) return 'False';
        if (a instanceof String) return String(a);
        if (typeof a === 'object') {
          try { return JSON.stringify(a); } catch { return String(a); }
        }
        return String(a);
      }).join(' ');
      sim._serialLog(formatted + '\n', 'output');
    }

    function range(start, stop, step) {
      if (stop === undefined) { stop = start; start = 0; }
      if (step === undefined) step = 1;
      const res = [];
      if (step > 0) {
        for (let i = start; i < stop; i += step) res.push(i);
      } else if (step < 0) {
        for (let i = start; i > stop; i += step) res.push(i);
      }
      return res;
    }

    function inOp(item, container) {
      if (Array.isArray(container) || typeof container === 'string') {
        return container.includes(item);
      }
      if (container && typeof container === 'object') {
        return item in container;
      }
      return false;
    }

    function iter(obj) {
      if (Array.isArray(obj)) return obj;
      if (typeof obj === 'string') return obj.split('');
      if (obj && typeof obj === 'object') return Object.keys(obj);
      return [];
    }

    return {
      modules: {
        machine,
        time,
        utime: time,
        math: mathModule,
        random: randomModule,
        sys: sysModule,
        network: networkModule
      },
      builtins: {
        print: pyPrint,
        range,
        len: x => x ? (x.length !== undefined ? x.length : Object.keys(x).length) : 0,
        abs: Math.abs,
        min: (...args) => Array.isArray(args[0]) ? Math.min(...args[0]) : Math.min(...args),
        max: (...args) => Array.isArray(args[0]) ? Math.max(...args[0]) : Math.max(...args),
        sum: arr => Array.isArray(arr) ? arr.reduce((a, b) => a + b, 0) : 0,
        round: (x, n) => n !== undefined ? Number(x.toFixed(n)) : Math.round(x),
        int: (x, base) => parseInt(x, base || 10),
        float: x => parseFloat(x),
        str: x => x === null ? 'None' : (x === true ? 'True' : (x === false ? 'False' : String(x))),
        bool: x => Boolean(x),
        list: x => Array.isArray(x) ? [...x] : (typeof x === 'string' ? x.split('') : Object.keys(x || {})),
        dict: x => ({ ...x }),
        UART,
        bytes: val => {
          if (val === null || val === undefined) return toPyBytes('');
          if (typeof val === 'string') return toPyBytes(val);
          if (Array.isArray(val) || (val && typeof val === 'object' && typeof val.length === 'number')) {
            let s = '';
            for (let i = 0; i < val.length; i++) {
              const c = val[i];
              s += typeof c === 'number' ? String.fromCharCode(c & 0xff) : String(c);
            }
            return toPyBytes(s);
          }
          if (typeof val === 'number') return toPyBytes('\0'.repeat(Math.max(0, val)));
          return toPyBytes(String(val));
        },
        bytearray: val => {
          if (val === null || val === undefined) return [];
          if (typeof val === 'string') return val.split('').map(c => c.charCodeAt(0));
          if (Array.isArray(val)) return [...val];
          if (typeof val === 'number') return new Array(Math.max(0, val)).fill(0);
          return [];
        },
        ord: c => typeof c === 'string' && c.length > 0 ? c.charCodeAt(0) : Number(c || 0),
        chr: n => String.fromCharCode(Number(n || 0) & 0xff),
        RuntimeError,
        ValueError,
        TypeError,
        Exception: ExceptionClass,
        KeyError,
        IndexError,
        OSError
      },
      yieldCheck,
      inOp,
      iter
    };
  }

  /* ──────────────────────────────────────────────────────────
     6. COMPILE FUNCTION
     ────────────────────────────────────────────────────────── */

  function compile(src, sim) {
    try {
      const tokens = lex(src);
      const ast = parse(tokens);
      const jsCode = codegen(ast);

      // Create runner function: new Function returns runMicroPython(__rt)
      const factory = new Function(jsCode);
      const runFn = factory();

      return {
        ok: true,
        compiledJs: jsCode,
        ast,
        runtime: {
          run: async function (activeSim) {
            const rt = createRuntime(activeSim || sim);
            return await runFn(rt);
          }
        }
      };
    } catch (err) {
      return {
        ok: false,
        error: err.message || String(err),
        line: err.line || 1
      };
    }
  }

  return {
    sniff,
    lex,
    parse,
    codegen,
    createRuntime,
    compile
  };
})();
