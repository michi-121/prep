// Above the packs: the objectives to practise next (lib/pack/next.ts), each a
// way to the exercise for it. Not there when all is right or nothing was made.

import { ExamDate } from '@/components/ExamDate';
import Link from '@/components/Link';
import type { NextUp } from '@/lib/pack/next';
import type { PackRow } from '@/lib/store/packs';

const WHY = { wrong: 'mostly wrong so far', partly: 'partly right so far', none: 'not tried yet' };

export function PractiseNext({ list }: { list: NextUp<PackRow>[] }) {
  if (list.length === 0) return null;
  return (
    <section className="nx fx-appear" aria-labelledby="practise-next">
      <div className="rt-label" id="practise-next">
        practise next
      </div>
      <ul className="pp-panel nx__list">
        {list.map(({ id, text, tone, exercise, pack }) => (
          <li key={`${pack.id} ${id}`}>
            <Link
              href={`/packs/${pack.id}/exercises?to=${encodeURIComponent(exercise)}`}
              className="nx__row"
              title={`${text} (${WHY[tone]})`}
            >
              <span className={`cv-dot is-${tone}`} role="img" aria-label={WHY[tone]} />
              <span className="nx__what" lang={pack.language === 'auto' ? undefined : pack.language}>
                {text}
              </span>
              <span className="nx__pack">
                {pack.title}
                {pack.examDate && ' · '}
                <ExamDate date={pack.examDate} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
