import { useMemo, useState } from 'react';
import type { CampusTrip } from '@/utils/campusCommute';
import { findCampusStreetMatches } from '@/utils/campusStreetMatches';

const CampusStreetPanel = ({
  trips,
  onPlay,
}: {
  trips: CampusTrip[];
  onPlay: (_trip: CampusTrip) => void;
}) => {
  const [selectedName, setSelectedName] = useState('');
  const groups = useMemo(() => findCampusStreetMatches(trips), [trips]);
  const selected = groups.find(({ name }) => name === selectedName);

  return (
    <section
      aria-labelledby="campus-street-heading"
      className="mt-10 border-t border-neutral-700 pt-6"
    >
      <h2
        id="campus-street-heading"
        className="text-xl font-semibold text-neutral-100"
      >
        街道经过记录
      </h2>
      <p className="mt-2 text-sm text-neutral-400">
        随上方年份、方向和校区范围筛选。按通勤片段的走向与街道中心线估算，短暂横穿路口和采样过稀的路段不计入。
      </p>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <ul className="max-h-80 divide-y divide-neutral-800 overflow-y-auto rounded-lg border border-neutral-700 bg-neutral-900">
          {groups.map(({ name, visits }) => (
            <li key={name}>
              <button
                type="button"
                aria-pressed={name === selectedName}
                onClick={() => setSelectedName(name)}
                className="flex w-full items-center justify-between gap-2 px-4 py-2 text-left text-sm text-neutral-200 hover:bg-neutral-800 aria-pressed:text-[#e0ed5e]"
              >
                <span>{name}</span>
                <span className="tabular-nums">{visits.length} 次</span>
              </button>
            </li>
          ))}
          {!groups.length && (
            <li className="p-4 text-sm text-neutral-400">
              当前范围没有匹配到街道。
            </li>
          )}
        </ul>
        <div className="max-h-80 overflow-y-auto rounded-lg border border-neutral-700 bg-neutral-900 p-4">
          {selected ? (
            <>
              <h3 className="font-medium text-neutral-100">
                {selected.name} · {selected.visits.length} 次
              </h3>
              <ul className="mt-2 divide-y divide-neutral-800 text-sm">
                {selected.visits.map(({ trip, meters }) => (
                  <li
                    key={trip.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <span className="tabular-nums">
                      {trip.activity.start_date_local.slice(0, 10)} ·{' '}
                      {trip.direction === 'north' ? '去紫金港' : '去玉泉'} · 约{' '}
                      {Math.round(meters / 10) * 10} 米
                    </span>
                    <button
                      type="button"
                      className="text-[#e0ed5e] hover:underline"
                      onClick={() => onPlay(trip)}
                    >
                      回放
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm text-neutral-400">选择街道查看经过日期。</p>
          )}
        </div>
      </div>
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
        className="mt-2 inline-block text-xs text-neutral-400 hover:underline"
      >
        校区边界和街道数据 © OpenStreetMap 贡献者 · ODbL
      </a>
    </section>
  );
};

export default CampusStreetPanel;
