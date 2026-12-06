// z80asm.test.mjs - known encodings per prefix group, expressions and local labels. Run: node z80asm.test.mjs
import { assemble } from './z80asm.mjs';

const T = [
  // no prefix
  ['nop', '00'], ['ld a,b', '78'], ['ld b,$12', '0612'], ['ld hl,$1234', '213412'], ['ld (hl),a', '77'],
  ['ld a,(hl)', '7E'], ['ld (hl),5', '3605'], ['ld a,($8000)', '3A0080'], ['ld ($8001),hl', '220180'],
  ['ld sp,hl', 'F9'], ['ld a,(de)', '1A'], ['add a,c', '81'], ['add hl,de', '19'], ['sub 3', 'D603'], ['cp (hl)', 'BE'],
  ['and $0F', 'E60F'], ['inc hl', '23'], ['dec b', '05'], ['inc (hl)', '34'], ['push af', 'F5'], ['pop bc', 'C1'],
  ['jp $4000', 'C30040'], ['jp nz,$4000', 'C20040'], ['jp (hl)', 'E9'], ['call 0x1234', 'CD3412'], ['ret c', 'D8'],
  ['rst $38', 'FF'], ['ex de,hl', 'EB'], ["ex af,af'", '08'], ['ex (sp),hl', 'E3'], ['out ($fe),a', 'D3FE'],
  ['in a,($fe)', 'DBFE'], ['rlca', '07'], ['di', 'F3'], ['halt', '76'],
  // CB
  ['rlc b', 'CB00'], ['srl a', 'CB3F'], ['bit 7,(hl)', 'CB7E'], ['set 3,c', 'CBD9'], ['res 0,a', 'CB87'], ['sla (hl)', 'CB26'],
  // ED
  ['neg', 'ED44'], ['im 2', 'ED5E'], ['ldir', 'EDB0'], ['ld a,i', 'ED57'], ['ld ($9000),bc', 'ED430090'], ['ld de,($9000)', 'ED5B0090'],
  ['sbc hl,bc', 'ED42'], ['adc hl,sp', 'ED7A'], ['out (c),d', 'ED51'], ['in b,(c)', 'ED40'], ['retn', 'ED45'], ['otir', 'EDB3'],
  // DD / FD
  ['ld ix,$1234', 'DD213412'], ['ld a,(ix+5)', 'DD7E05'], ['ld (iy-2),b', 'FD70FE'], ['ld (ix+1),$7F', 'DD36017F'],
  ['inc (ix+3)', 'DD3403'], ['add ix,bc', 'DD09'], ['add iy,iy', 'FD29'], ['push ix', 'DDE5'], ['jp (ix)', 'DDE9'],
  ['ld ixh,a', 'DD67'], ['ld a,ixl', 'DD7D'], ['add a,iyh', 'FD84'], ['ld ($9000),ix', 'DD220090'], ['ex (sp),iy', 'FDE3'],
  // DDCB / FDCB
  ['rlc (ix+2)', 'DDCB0206'], ['bit 1,(iy+4)', 'FDCB044E'], ['set 7,(ix-1)', 'DDCBFFFE'], ['res 2,(ix+0)', 'DDCB0096'],
  // relative jumps, expressions
  ['jr $+2', '1800'], ['jr nz,$-2', '20FC'], ['djnz $', '10FE'], ['ld a,1+2*3', '3E07'], ['ld a,(1+2)*3', '3E09'],
  ['ld a,$10|$01', '3E11'], ['ld a,~0&$FF', '3EFF'], ['ld a,1<<3', '3E08'], ['ld a,%1010', '3E0A'], ['ld a,0b11', '3E03'],
  ['ld a,0FFh', '3EFF'], ["ld a,'A'", '3E41'], ['ld a,#1F', '3E1F'], ['ld a,10 % 4', '3E02'],
  ['db 1,2,"AB"', '01024142'], ['dw $1234,5', '34120500'], ['ds 3,7', '070707'],
];

let fail = 0;
const hex = (b) => [...b].map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join('');
for (const [src, want] of T) {
  try {
    const r = assemble('t.asm', () => `    org $8000\n    ${src}\n`);
    const got = hex(r.bin);
    if (got !== want) { fail++; console.log(`FAIL ${src}: got ${got}, want ${want}`); }
  } catch (e) { fail++; console.log(`FAIL ${src}: ${e.message}`); }
}

// labels: forward references, local labels scoped to the previous global label, EQU
{
  const src = `
    org $8000
FOO equ 5+BAR
BAR equ 2
start:
    jp later
.loop: djnz .loop
    ld a,FOO
later:
    jr .l2
.l2: jp .l2
other:
.loop: nop
    jp .loop
`;
  const r = assemble('t.asm', () => src);
  const want = 'C3' + '0680' + '10FE' + '3E07' + '1800' + 'C3' + '0980' + '00' + 'C3' + '0A80';
  const got = hex(r.bin).replace(/^C3(..)(..)/, (m, a, b) => 'C3' + a + b);
  // jp later -> later = $8003+... compute expected from symbols instead of hand counting
  const later = r.symbols.get('later'), l2 = r.symbols.get('later.l2');
  const ok = r.symbols.get('start') === 0x8000 && later === 0x8007 && l2 === 0x8009 && r.symbols.get('start.loop') === 0x8003 &&
    r.symbols.get('other.loop') === 0x800c && hex(r.bin).startsWith('C30780' + '10FE' + '3E07' + '1800');
  if (!ok) { fail++; console.log('FAIL labels', got, want, [...r.symbols]); }
}
console.log(fail ? `${fail} FAILED` : `all ${T.length + 1} cases ok`);
process.exit(fail ? 1 : 0);
