import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { buildPlaybackRoute } from '@/utils/routePlayback';
import { loadPlaybackTiming } from '@/utils/playbackTiming';
import { pathForRun, titleForRun, type Activity } from '@/utils/utils';
import type { CampusTrip } from '@/utils/campusCommute';
import RoutePlayer, { controlClass, type PlaybackTrack } from './RoutePlayer';

const COLORS = [
  '#d6e65d',
  '#67e8f9',
  '#fda4af',
  '#c4b5fd',
  '#fbbf24',
  '#86efac',
  '#f9a8d4',
  '#93c5fd',
];

const SELECTION_COLUMNS = [
  { id: 'shown', label: '显示' },
  { id: 'played', label: '播放' },
] as const;

const updateSelection = (
  previous: Set<number>,
  id: number,
  checked: boolean
) => {
  const next = new Set(previous);
  if (checked) next.add(id);
  else next.delete(id);
  return next;
};

export default function PlaybackPanel({
  activities,
  selectedActivities,
  selectedTrip,
}: {
  activities: Activity[];
  selectedActivities: Activity[];
  selectedTrip?: CampusTrip;
}) {
  const selectedActivity =
    selectedActivities.length === 1 ? selectedActivities[0] : undefined;
  const [year, setYear] = useState(() => {
    const firstYear = selectedActivities[0]?.start_date_local.slice(0, 4);
    return firstYear &&
      selectedActivities.every((run) =>
        run.start_date_local.startsWith(firstYear)
      )
      ? firstYear
      : 'all';
  });
  const [month, setMonth] = useState('all');
  const eligible = useMemo(
    () =>
      activities
        .filter((activity) => activity.summary_polyline)
        .sort((a, b) => b.start_date_local.localeCompare(a.start_date_local)),
    [activities]
  );
  const byId = useMemo(
    () => new Map(eligible.map((activity) => [activity.run_id, activity])),
    [eligible]
  );
  const years = useMemo(
    () =>
      [
        ...new Set(
          eligible.map((activity) => activity.start_date_local.slice(0, 4))
        ),
      ].filter((entry) => /^\d{4}$/.test(entry)),
    [eligible]
  );
  const options = useMemo(
    () =>
      eligible.filter(
        (activity) =>
          (year === 'all' || activity.start_date_local.startsWith(year)) &&
          (month === 'all' || activity.start_date_local.slice(5, 7) === month)
      ),
    [eligible, year, month]
  );

  const [selection, setSelection] = useState(() => {
    const initial = selectedActivities.length
      ? selectedActivities
      : eligible.slice(0, 1);
    const ids = initial
      .map(({ run_id }) => run_id)
      .filter((id) => byId.has(id));
    return { shown: new Set(ids), played: new Set(ids) };
  });
  const selectActivity = (
    id: number,
    column: 'shown' | 'played',
    checked: boolean
  ) => {
    setSelection(({ shown, played }) => {
      if (column === 'shown') {
        return {
          shown: updateSelection(shown, id, checked),
          played:
            !checked && played.has(id)
              ? updateSelection(played, id, false)
              : played,
        };
      }
      return {
        shown:
          checked && !shown.has(id) ? updateSelection(shown, id, true) : shown,
        played: updateSelection(played, id, checked),
      };
    });
  };

  const shown = useMemo(
    () =>
      [...selection.shown].flatMap((id, index): PlaybackTrack[] => {
        const activity = byId.get(id);
        if (!activity) return [];
        const trip =
          selectedTrip?.activity.run_id === id ? selectedTrip : undefined;
        const points = pathForRun(activity);
        // Keep the original samples within the clip so stops retain their timestamps.
        const first = trip?.segmentIndexes[0][0] ?? 0;
        const last = trip?.segmentIndexes.at(-1)?.at(-1) ?? points.length - 1;
        const coordinates = trip ? points.slice(first, last + 1) : points;
        return [
          {
            activity,
            title: titleForRun(activity),
            color: COLORS[index % COLORS.length],
            coordinates,
            clip: trip
              ? {
                  first,
                  last,
                  fraction:
                    activity.distance > 0
                      ? Math.min(1, trip.distance / activity.distance)
                      : 1,
                }
              : undefined,
          },
        ];
      }),
    [byId, selectedTrip, selection.shown]
  );
  const shownById = useMemo(
    () => new Map(shown.map((track) => [track.activity.run_id, track])),
    [shown]
  );
  const [profiles, setProfiles] = useState(new Map<number, number[] | null>());
  const profileCache = useRef(new Map<number, number[] | null>());
  useEffect(() => {
    const controller = new AbortController();
    for (const id of selection.played) {
      const activity = byId.get(id);
      if (!activity || profileCache.current.has(id)) continue;
      void loadPlaybackTiming(activity, controller.signal).then((times) => {
        if (controller.signal.aborted) return;
        profileCache.current.set(id, times);
        setProfiles(new Map(profileCache.current));
      });
    }
    return () => controller.abort();
  }, [byId, selection.played]);

  const shownOnMap = useMemo(
    () => shown.filter(({ coordinates }) => coordinates.length > 1),
    [shown]
  );
  const playing = useMemo(
    () =>
      shownOnMap.flatMap((track) => {
        if (!selection.played.has(track.activity.run_id)) return [];
        const route = buildPlaybackRoute(track.coordinates);
        return route ? [{ track, route }] : [];
      }),
    [shownOnMap, selection.played]
  );

  return (
    <section className="space-y-4 text-neutral-100" aria-label="动态路线回放">
      {selectedTrip && selection.shown.has(selectedTrip.activity.run_id) && (
        <p className="text-sm text-lime-200">
          第 {selectedTrip.part} 段通勤 ·{' '}
          {selectedTrip.direction === 'north'
            ? '玉泉 → 紫金港'
            : '紫金港 → 玉泉'}
        </p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm text-neutral-300">
          年份
          <select
            className={controlClass}
            value={year}
            onChange={(event) => setYear(event.target.value)}
          >
            <option value="all">全部年份</option>
            {years.map((entry) => (
              <option key={entry}>{entry}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm text-neutral-300">
          月份
          <select
            className={controlClass}
            value={month}
            onChange={(event) => setMonth(event.target.value)}
          >
            <option value="all">全部月份</option>
            {Array.from({ length: 12 }, (_, index) => (
              <option key={index} value={String(index + 1).padStart(2, '0')}>
                {index + 1} 月
              </option>
            ))}
          </select>
        </label>
        {selectedActivity && (
          <Link
            to={'/?activity=' + selectedActivity.run_id}
            className="pb-2 text-sm text-lime-300 hover:underline"
          >
            在地图中查看原活动
          </Link>
        )}
      </div>
      <div className="overflow-hidden rounded-lg border border-slate-700">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-700 px-3 py-2 text-sm">
          <span role="status" className="mr-1 tabular-nums text-slate-200">
            显示 {selection.shown.size} 条 · 播放 {selection.played.size} 条
          </span>
          <button
            type="button"
            className="rounded border border-slate-600 px-2 py-1 hover:border-slate-400"
            onClick={() =>
              setSelection(({ shown, played }) => ({
                shown: new Set([
                  ...shown,
                  ...options.map(({ run_id }) => run_id),
                ]),
                played,
              }))
            }
            disabled={!options.length}
          >
            显示当前列表全部
          </button>
          <button
            type="button"
            className="rounded border border-slate-600 px-2 py-1 hover:border-slate-400 disabled:opacity-50"
            disabled={!selection.shown.size}
            onClick={() =>
              setSelection({ shown: new Set(), played: new Set() })
            }
          >
            清空选择
          </button>
        </div>
        <div className="max-h-56 overflow-y-auto">
          <table className="w-full text-sm" aria-label="回放活动列表">
            <thead className="sticky top-0 z-10 bg-neutral-900 text-neutral-300">
              <tr>
                <th scope="col" className="px-3 py-1.5 text-left font-medium">
                  轨迹
                </th>
                {SELECTION_COLUMNS.map(({ id, label }) => (
                  <th
                    key={id}
                    scope="col"
                    className="w-14 px-2 py-1.5 text-center font-medium"
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {options.map((activity) => {
                const id = activity.run_id;
                const shownTrack = shownById.get(id);
                const title = shownTrack?.title ?? titleForRun(activity);
                const date = activity.start_date_local
                  .slice(0, 16)
                  .replace('T', ' ');
                return (
                  <tr key={id} className="h-11">
                    <th
                      scope="row"
                      className="px-3 py-1.5 text-left font-normal"
                    >
                      <span
                        className="mr-2 inline-block size-2 rounded-full"
                        style={{ backgroundColor: shownTrack?.color }}
                        aria-hidden="true"
                      />
                      <span>{title}</span>{' '}
                      <span className="text-xs text-neutral-400">
                        {date} · {(activity.distance / 1000).toFixed(1)} km
                      </span>
                    </th>
                    {SELECTION_COLUMNS.map(({ id: column, label }) => (
                      <td key={column} className="relative min-w-[48px] p-0">
                        <label className="absolute inset-0 flex cursor-pointer items-center justify-center focus-within:bg-neutral-800 hover:bg-neutral-800">
                          <input
                            type="checkbox"
                            className="size-4 cursor-pointer"
                            aria-label={label + ' ' + title + ' ' + date}
                            checked={selection[column].has(id)}
                            onChange={(event) =>
                              selectActivity(id, column, event.target.checked)
                            }
                          />
                        </label>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!options.length && (
            <p className="p-3 text-sm text-neutral-400">当前筛选没有轨迹。</p>
          )}
        </div>
      </div>
      <RoutePlayer
        shown={shownOnMap}
        playing={playing}
        selection={selection.played}
        profiles={profiles}
      />
    </section>
  );
}
