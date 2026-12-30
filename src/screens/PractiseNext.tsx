// Above the packs: the objectives to practise next (lib/pack/next.ts), each a
// way to the exercise for it. It says what it is, and can be put away for the
// day or for good (Settings, packs). Not there when all is right or nothing
// was made.

import { ExamDate } from '@/components/ExamDate';
import Link from '@/components/Link';
import { Presence } from '@/components/motion/Presence';
import { stampNow } from '@/lib/app/native';
import { useSettings } from '@/lib/app/settings';
import type { NextUp } from '@/lib/pack/next';
import type { PackRow } from '@/lib/store/packs';

const WHY = { wrong: 'mostly wrong', partly: 'partly right', none: 'not tried yet' };

const today = () => stampNow().slice(0, 8);

export function PractiseNext({ list }: { list: NextUp<PackRow>[] }) {
  const { settings, save } = useSettings();
  const shown = settings !== null && settings.practiseNext && settings.practiseHiddenOn !== today() && list.length > 0;
  return (
    <Presence when={shown && settings && { list, settings }} motion="fold">
      {({ list, settings }) => (
        <section className="nx fx-appear" aria-labelledby="practise-next">
          <div className="nx__head">
            <div>
              <div className="rt-label" id="practise-next">
                practise next
              </div>
              <p className="nx__about">
                Topics you haven’t got right yet, from packs you started. The nearest exam comes first. Click one to
                practise it.
              </p>
            </div>
            <div className="nx__away">
              <button
                type="button"
                className="rt-btn rt-btn--sm"
                title="Hides this list until tomorrow"
                onClick={() => void save({ ...settings, practiseHiddenOn: today() }).catch(() => {})}
              >
                not today
              </button>
              <button
                type="button"
                className="rt-btn rt-btn--sm"
                title="Hides this list for good. Settings → packs brings it back."
                onClick={() => void save({ ...settings, practiseNext: false }).catch(() => {})}
              >
                turn off
              </button>
            </div>
          </div>
          <ul className="pp-panel nx__list">
            {list.map(({ id, text, tone, exercise, pack }) => (
              <li key={`${pack.id} ${id}`}>
                <Link
                  href={`/packs/${pack.id}/exercises?to=${encodeURIComponent(exercise)}`}
                  className="nx__row"
                  title={text}
                >
                  <span className="nx__what" lang={pack.language === 'auto' ? undefined : pack.language}>
                    {text}
                  </span>
                  <span className="nx__pack">
                    {pack.title}
                    {pack.examDate && ' · '}
                    <ExamDate date={pack.examDate} />
                  </span>
                  <span className="nx__why">
                    <span className={`cv-dot is-${tone}`} aria-hidden="true" />
                    {WHY[tone]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Presence>
  );
}
