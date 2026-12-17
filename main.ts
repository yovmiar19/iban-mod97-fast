// Bulk IBAN checksum validator (ISO 13616 mod-97), one pass over bytes.
//
// Why it is fast:
// - The body of each line is consumed two bytes at a time through a
//   65536-entry pair table built at startup. Each entry packs the pair's
//   decimal multiplier (1, 10, 100, 1000 or 10000), the value it appends
//   (digits as themselves, letters as 10-35, spaces as nothing) and how
//   many stripped characters it holds. Pairs touching a newline or a
//   byte that can never appear in an IBAN are left as 0, which drops
//   back to a byte loop for the tail of the line.
// - The running remainder lives in a plain number, reduced mod 97 only
//   once it passes 9e11, so every intermediate stays an exact integer
//   below 2^53 (9e11 * 10000 + 3535 < 2^53). No BigInt, no regex,
//   no per-line strings or arrays.
// - The first four characters are applied at end of line in closed
//   form: the rearranged number is body * 10^6 + head, and
//   10^6 mod 97 = 27, so one multiply replaces re-appending them.
// - Answers are written as raw bytes into one preallocated buffer.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const name = readdirSync('/input')[0];
const buf = readFileSync('/input/' + name);
const len = buf.length;

// Byte -> value: digits 0-9, letters 110-135 (100 + their 10-35 value,
// both cases folded together), everything else -1.
const val = new Int16Array(256).fill(-1);
for (let d = 0; d < 10; d++) val[48 + d] = d;
for (let a = 0; a < 26; a++) {
  val[65 + a] = 110 + a;
  val[97 + a] = 110 + a;
}

// Pair table: code = multiplier << 14 | appended value << 2 | char count.
// Only pairs of IBAN bytes and spaces get an entry; the rest stay 0.
const pair = new Int32Array(65536);
{
  const bytes = [];
  const muls = [];
  const adds = [];
  const counts = [];
  for (let b = 0; b < 256; b++) {
    const c = val[b];
    if (c >= 100) { bytes.push(b); muls.push(100); adds.push(c - 100); counts.push(1); }
    else if (c >= 0) { bytes.push(b); muls.push(10); adds.push(c); counts.push(1); }
  }
  bytes.push(32); muls.push(1); adds.push(0); counts.push(0);
  for (let x = 0; x < bytes.length; x++) {
    const mx = muls[x];
    const ax = adds[x];
    const nx = counts[x];
    const row = bytes[x];
    for (let y = 0; y < bytes.length; y++) {
      const my = muls[y];
      pair[row | (bytes[y] << 8)] =
        ((mx * my) << 14) | ((ax * my + adds[y]) << 2) | (nx + counts[y]);
    }
  }
}

let out = Buffer.allocUnsafe(len + 64);
let o = 0;
let i = 0;

while (i < len) {
  if (o + 12 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2 + 64);
    out.copy(bigger);
    out = bigger;
  }

  let cc0;
  let cc1;
  let head0;
  let head1;
  let d2;
  let d3;

  // Fast head: the common compact "LLDD" opening, no spaces to skip.
  // Reads past the end yield undefined, which fails every comparison
  // and falls through to the general path below.
  const c0 = val[buf[i]];
  const c1 = val[buf[i + 1]];
  const e2 = val[buf[i + 2]];
  const e3 = val[buf[i + 3]];
  if (c0 >= 100 && c1 >= 100 && e2 >= 0 && e2 <= 9 && e3 >= 0 && e3 <= 9) {
    cc0 = c0 - 45;
    cc1 = c1 - 45;
    head0 = c0 - 100;
    head1 = c1 - 100;
    d2 = e2;
    d3 = e3;
    i += 4;
  } else {
    // General head: skip spaces before each of the first four stripped
    // characters. Fewer than two leading ASCII letters answers
    // "XX INVALID"; a non-digit in the check positions answers
    // "<CC> INVALID". Either way the rest of the line is skipped.
    let b = buf[i];
    while (b === 32) b = buf[++i];
    let c = i < len ? val[b] : -1;
    if (c < 100) {
      out[o] = 88; out[o + 1] = 88; out[o + 2] = 32;
      out[o + 3] = 73; out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65;
      out[o + 7] = 76; out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
      o += 11;
      const nl = buf.indexOf(10, i);
      i = nl < 0 ? len : nl + 1;
      continue;
    }
    cc0 = c - 45;
    head0 = c - 100;

    b = buf[++i];
    while (b === 32) b = buf[++i];
    c = i < len ? val[b] : -1;
    if (c < 100) {
      out[o] = 88; out[o + 1] = 88; out[o + 2] = 32;
      out[o + 3] = 73; out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65;
      out[o + 7] = 76; out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
      o += 11;
      const nl = buf.indexOf(10, i);
      i = nl < 0 ? len : nl + 1;
      continue;
    }
    cc1 = c - 45;
    head1 = c - 100;
    i++;

    b = buf[i];
    while (b === 32) b = buf[++i];
    d2 = i < len ? val[b] : -1;
    if (d2 < 0 || d2 > 9) {
      out[o] = cc0; out[o + 1] = cc1; out[o + 2] = 32;
      out[o + 3] = 73; out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65;
      out[o + 7] = 76; out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
      o += 11;
      const nl = buf.indexOf(10, i);
      i = nl < 0 ? len : nl + 1;
      continue;
    }

    b = buf[++i];
    while (b === 32) b = buf[++i];
    d3 = i < len ? val[b] : -1;
    if (d3 < 0 || d3 > 9) {
      out[o] = cc0; out[o + 1] = cc1; out[o + 2] = 32;
      out[o + 3] = 73; out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65;
      out[o + 7] = 76; out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
      o += 11;
      const nl = buf.indexOf(10, i);
      i = nl < 0 ? len : nl + 1;
      continue;
    }
    i++;
  }

  // Body, two bytes at a time. A 35th stripped character settles the
  // line as invalid, so the rest is skipped unread.
  let n = 4;
  let v = 0;
  let bad = false;
  while (i + 1 < len) {
    const code = pair[buf[i] | (buf[i + 1] << 8)];
    if (code === 0) break;
    i += 2;
    n += code & 3;
    if (n > 34) {
      bad = true;
      const nl = buf.indexOf(10, i);
      i = nl < 0 ? len : nl + 1;
      break;
    }
    v = v * (code >> 14) + ((code >> 2) & 4095);
    if (v > 9e11) v %= 97;
  }
  // Tail: the last byte, or a pair the table left empty (newline,
  // punctuation, a letter outside A-Z), handled one byte at a time.
  if (!bad) {
    while (i < len) {
      const b = buf[i++];
      if (b === 10) break;
      if (b === 32) continue;
      const c = val[b];
      if (c < 0 || ++n > 34) {
        bad = true;
        const nl = buf.indexOf(10, i);
        i = nl < 0 ? len : nl + 1;
        break;
      }
      v = c >= 100 ? v * 100 + (c - 100) : v * 10 + c;
      if (v > 4e13) v %= 97;
    }
  }

  const valid = !bad && n >= 15 &&
    ((v % 97) * 27 + ((head0 * 100 + head1) * 10 + d2) * 10 + d3) % 97 === 1;

  out[o] = cc0;
  out[o + 1] = cc1;
  out[o + 2] = 32;
  if (valid) {
    out[o + 3] = 86; out[o + 4] = 65; out[o + 5] = 76;
    out[o + 6] = 73; out[o + 7] = 68; out[o + 8] = 10;
    o += 9;
  } else {
    out[o + 3] = 73; out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65;
    out[o + 7] = 76; out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
    o += 11;
  }
}

writeFileSync('/output/' + name.slice(0, -3) + '.out', out.subarray(0, o));
