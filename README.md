# iban-mod97-fast

[![make.fun bounty](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/yovmiar19/iban-mod97-fast/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/yovmiar19/iban-mod97-fast/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

Fastest bulk IBAN checksum validator in Node: `main.ts` reads one candidate
IBAN per line from `/input/<id>.in` and writes `<CC> VALID` / `<CC> INVALID`
(or `XX INVALID` when fewer than two leading ASCII letters remain after
stripping spaces) per line to `/output/<id>.out`.

An IBAN is valid when, after removing spaces and upper-casing, it is
15–34 characters, matches `^[A-Z]{2}\d{2}[A-Z0-9]+$`, and the ISO 13616
rearrangement (first four characters moved to the end, letters as 10–35)
is congruent to 1 mod 97.

## How it is fast

- One pass over the input bytes; no regex, no BigInt, no per-line strings.
- The body of each line is consumed two bytes at a time through a
  65536-entry pair table built at startup, packing each pair's decimal
  multiplier, appended value, and stripped-character count.
- The mod-97 remainder is carried in a plain number and reduced only
  past 9e11, keeping every intermediate an exact integer below 2^53.
- The first four characters are applied in closed form at end of line
  (`body * 10^6 + head`, with `10^6 mod 97 = 27`).
- Answers are written as raw bytes into one preallocated buffer.

Verified against the public examples (brief, edges, and the ~95k-line
practice test) byte-for-byte, plus a 91k-line randomized oracle fuzz
covering valid IBANs, single errors, odd lengths, punctuation, letters
outside A-Z, empty lines, and special check digits.
