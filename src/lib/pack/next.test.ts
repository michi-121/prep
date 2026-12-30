import { describe, expect, it } from 'vitest';

import { practiseNext, type Weak } from './next';

const today = new Date(2026, 11, 30);
const weak = (id: string, tone: Weak['tone']): Weak => ({ id, text: id, tone, exercise: `${id}.1` });
const entry = (title: string, examDate: string | null, w: Weak[], started = true) => ({
  pack: { title, examDate },
  weak: w,
  started,
});
const ids = (list: { id: string }[]) => list.map((n) => n.id);

describe('practiseNext', () => {
  it('puts the nearest exam first, and what went wrong before what was not tried', () => {
    const list = practiseNext(
      [
        entry('Law', '2027-01-20', [weak('L1', 'wrong')]),
        entry('Maths', '2027-01-02', [weak('M1', 'none'), weak('M2', 'wrong')]),
      ],
      4,
      today,
    );
    expect(ids(list)).toEqual(['M2', 'M1', 'L1']);
    expect(list[0].pack.title).toBe('Maths');
  });

  it('leaves out exams that are over and packs never started, whatever their date', () => {
    const packs = [
      entry('Over', '2026-12-29', [weak('O1', 'wrong')]),
      entry('Put away', null, [weak('P1', 'none')], false),
      entry('Going', null, [weak('G1', 'partly')]),
      entry('Today', '2026-12-30', [weak('T1', 'none')], false),
    ];
    expect(ids(practiseNext(packs, 4, today))).toEqual(['G1']);
  });

  it('takes at most two from a pack, and no more than asked for', () => {
    const many = ['1', '2', '3'].map((n) => weak(n, 'wrong'));
    const packs = [entry('A', '2027-01-01', many), entry('B', '2027-01-05', many), entry('C', '2027-01-09', many)];
    expect(practiseNext(packs, 4, today).map((n) => n.pack.title)).toEqual(['A', 'A', 'B', 'B']);
  });
});
