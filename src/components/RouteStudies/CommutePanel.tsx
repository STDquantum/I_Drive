import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CAMPUSES,
  findCampusTrips,
  groupCampusCorridors,
  type CampusDirection,
  type CampusTrip,
} from '@/utils/campusCommute';
import type { Activity, Coordinate } from '@/utils/utils';

const DIRECTIONS = {
  north: '玉泉 → 紫金港',
  south: '紫金港 → 玉泉',
};

const ACCENTS = ['#b8f5a0', '#80ccf6', '#f7c585', '#d0aefa'];
const MAX_CORRIDORS = ACCENTS.length;
const TRIPS_PER_PAGE = 10;
const formatKm = (meters: number) => (meters / 1000).toFixed(1);

const pathData = (
  segment: Coordinate[],
  project: (_point: Coordinate) => Coordinate
) =>
  segment
    .map((point, i) => {
      const [x, y] = project(point);
      return (i === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1);
    })
    .join(' ');

const CommuteMap = ({
  traces,
  selected,
}: {
  traces: CampusTrip[];
  selected: number | null;
}) => {
  const { yuquan, zijingang } = CAMPUSES;
  const viewWidth = 640;
  const viewHeight = 385;
  const pad = 58;
  let minX = Math.min(yuquan.center[0], zijingang.center[0]);
  let maxX = Math.max(yuquan.center[0], zijingang.center[0]);
  let minY = Math.min(yuquan.center[1], zijingang.center[1]);
  let maxY = Math.max(yuquan.center[1], zijingang.center[1]);
  traces.forEach(({ segments }) =>
    segments.forEach((segment) =>
      segment.forEach(([x, y]) => {
        minX = Math.min(x, minX);
        maxX = Math.max(x, maxX);
        minY = Math.min(y, minY);
        maxY = Math.max(y, maxY);
      })
    )
  );
  const longitudeScale = Math.cos((30.29 * Math.PI) / 180);
  const scale = Math.min(
    (viewWidth - 2 * pad) / ((maxX - minX) * longitudeScale),
    (viewHeight - 2 * pad) / (maxY - minY)
  );
  const middleX = (minX + maxX) / 2;
  const middleY = (minY + maxY) / 2;
  const project = ([x, y]: Coordinate): Coordinate => [
    viewWidth / 2 + (x - middleX) * longitudeScale * scale,
    viewHeight / 2 - (y - middleY) * scale,
  ];

  return (
    <svg
      viewBox={'0 0 ' + viewWidth + ' ' + viewHeight}
      role="img"
      aria-label="玉泉和紫金港之间的候选通勤轨迹"
      className="block w-full"
    >
      <rect width={viewWidth} height={viewHeight} fill="#101619" />
      {Array.from({ length: 12 }, (_, i) => (
        <line
          key={'x' + i}
          x1={i * 60}
          x2={i * 60}
          y1={0}
          y2={viewHeight}
          stroke="#242d32"
        />
      ))}
      {Array.from({ length: 7 }, (_, i) => (
        <line
          key={'y' + i}
          x1={0}
          x2={viewWidth}
          y1={i * 60}
          y2={i * 60}
          stroke="#242d32"
        />
      ))}
      {traces.map(({ segments, activity }, index) => (
        <path
          key={activity.run_id}
          d={segments.map((segment) => pathData(segment, project)).join(' ')}
          stroke={ACCENTS[index]}
          strokeWidth={index === selected ? 4 : 2.5}
          strokeOpacity={selected === null || index === selected ? 0.92 : 0.28}
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="none"
        />
      ))}
      {Object.values(CAMPUSES).map(({ label, center }) => {
        const [x, y] = project(center);
        return (
          <g key={label}>
            <circle
              cx={x}
              cy={y}
              r={7}
              fill="#101619"
              stroke="#e1edf2"
              strokeWidth={2}
            />
            <text
              x={x + 13}
              y={y + 5}
              fill="#e1edf2"
              fontSize={15}
              style={{
                paintOrder: 'stroke',
                stroke: '#101619',
                strokeWidth: 4,
              }}
            >
              {label}
            </text>
          </g>
        );
      })}
      <text x={viewWidth - 46} y={35} fill="#a7bac4" fontSize={14}>
        ↑ 北
      </text>
      <text x={22} y={viewHeight - 18} fill="#a7bac4" fontSize={12}>
        GPS 轨迹示意
      </text>
    </svg>
  );
};

const CommutePanel = ({
  activities,
  onPlay,
}: {
  activities: Activity[];
  onPlay: (_activity: Activity) => void;
}) => {
  const [year, setYear] = useState('all');
  const [direction, setDirection] = useState<'all' | CampusDirection>('all');
  const [radius, setRadius] = useState(1000);
  const [selectedTrip, setSelectedTrip] = useState<number | null>(null);
  const [visibleCount, setVisibleCount] = useState(TRIPS_PER_PAGE);
  const trips = useMemo(
    () => findCampusTrips(activities, radius),
    [activities, radius]
  );
  const years = useMemo(
    () =>
      [
        ...new Set(
          activities.map((activity) => activity.start_date_local.slice(0, 4))
        ),
      ]
        .filter(Boolean)
        .sort()
        .reverse(),
    [activities]
  );
  const byDirection = useMemo(
    () =>
      trips.filter(
        (trip) => direction === 'all' || trip.direction === direction
      ),
    [trips, direction]
  );
  const filtered = useMemo(
    () => byDirection.filter((trip) => year === 'all' || trip.year === year),
    [byDirection, year]
  );
  const corridors = useMemo(() => groupCampusCorridors(filtered), [filtered]);
  const repeatedCount = corridors.filter(
    ({ trips }) => trips.length > 1
  ).length;
  const topCorridors = corridors.slice(0, MAX_CORRIDORS);
  const activeIndex = topCorridors.findIndex(
    ({ representative }) => representative.activity.run_id === selectedTrip
  );
  const selectedCorridor =
    activeIndex >= 0 ? topCorridors[activeIndex] : undefined;
  const shownTrips = selectedCorridor?.trips ?? filtered;
  const sparseCount = filtered.filter((trip) => trip.transects === null).length;
  const yearlyCounts = new Map<string, number>();
  byDirection.forEach(({ year: tripYear }) =>
    yearlyCounts.set(tripYear, (yearlyCounts.get(tripYear) ?? 0) + 1)
  );

  const resetSelection = () => {
    setSelectedTrip(null);
    setVisibleCount(TRIPS_PER_PAGE);
  };

  return (
    <section
      aria-labelledby="campus-commute-heading"
      className="space-y-5 text-slate-100"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="campus-commute-heading" className="text-2xl font-semibold">
            玉泉 ↔ 紫金港
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            按两端 GPS 位置筛选历史记录，看看不同年份走过哪些走廊。
          </p>
        </div>
        <div className="flex flex-wrap gap-2 sm:gap-3">
          <label className="grid gap-1 text-xs text-slate-400">
            年份
            <select
              value={year}
              onChange={(event) => {
                setYear(event.target.value);
                resetSelection();
              }}
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100"
            >
              <option value="all">所有年份</option>
              {years.map((option) => (
                <option key={option} value={option}>
                  {option} 年 · {yearlyCounts.get(option) ?? 0} 条
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs text-slate-400">
            方向
            <select
              value={direction}
              onChange={(event) => {
                setDirection(event.target.value as typeof direction);
                resetSelection();
              }}
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100"
            >
              <option value="all">双向</option>
              {Object.entries(DIRECTIONS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs text-slate-400">
            校区端点半径
            <select
              value={radius}
              onChange={(event) => {
                setRadius(Number(event.target.value));
                resetSelection();
              }}
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100"
            >
              <option value={650}>650 米</option>
              <option value={1000}>1 公里</option>
              <option value={1500}>1.5 公里</option>
            </select>
          </label>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
          <CommuteMap
            traces={topCorridors.map(({ representative }) => representative)}
            selected={activeIndex >= 0 ? activeIndex : null}
          />
        </div>
        <div className="rounded-xl border border-slate-700 bg-slate-900/50 p-4">
          <div className="grid grid-cols-3 gap-2 border-b border-slate-700 pb-4">
            <div>
              <strong className="block text-2xl tabular-nums">
                {filtered.length}
              </strong>
              <span className="text-xs text-slate-400">候选记录</span>
            </div>
            <div>
              <strong className="block text-2xl tabular-nums">
                {repeatedCount}
              </strong>
              <span className="text-xs text-slate-400">重复走廊</span>
            </div>
            <div>
              <strong className="block text-2xl tabular-nums">
                {sparseCount}
              </strong>
              <span className="text-xs text-slate-400">采样较疏</span>
            </div>
          </div>
          <h3 className="mt-4 text-sm font-semibold">
            代表轨迹{corridors.length > MAX_CORRIDORS ? ' · 前四组' : ''}
          </h3>
          {topCorridors.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">
              当前筛选范围内没有足够密集的走廊记录。可以放宽端点半径或切换年份。
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {topCorridors.map(
                ({ representative, trips: groupTrips }, index) => (
                  <li key={representative.activity.run_id}>
                    <button
                      type="button"
                      aria-pressed={activeIndex === index}
                      onClick={() => {
                        setSelectedTrip(
                          activeIndex === index
                            ? null
                            : representative.activity.run_id
                        );
                        setVisibleCount(TRIPS_PER_PAGE);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-slate-700 px-2.5 py-2 text-left text-sm hover:border-slate-500 aria-pressed:border-slate-300"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full"
                          style={{ background: ACCENTS[index] }}
                        />
                        走廊 {index + 1}
                      </span>
                      <span className="tabular-nums text-slate-300">
                        {groupTrips.length} 条 · 代表轨迹{' '}
                        {formatKm(representative.distance)} 公里
                      </span>
                    </button>
                  </li>
                )
              )}
            </ul>
          )}
          <p className="mt-3 text-xs leading-relaxed text-slate-400">
            排除超过 18 公里的长绕行。按三处南北截面归组；GPS 间隔超过 500
            米时断开绘制，推测不了走廊的记录仍计入候选。
          </p>
        </div>
      </div>
      {shownTrips.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-700">
          <table className="w-full min-w-[445px] text-left text-sm">
            <caption className="px-4 py-3 text-left font-semibold">
              {selectedCorridor ? '走廊 ' + (activeIndex + 1) : '候选通勤记录'}
            </caption>
            <thead className="border-y border-slate-700 bg-slate-900/60 text-xs text-slate-300">
              <tr>
                <th scope="col" className="px-4 py-2">
                  日期
                </th>
                <th scope="col" className="px-4 py-2">
                  方向
                </th>
                <th scope="col" className="px-4 py-2">
                  GPS 里程
                </th>
                <th scope="col" className="px-4 py-2">
                  轨迹
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {shownTrips
                .slice(0, visibleCount)
                .map(
                  ({
                    activity,
                    direction: tripDirection,
                    distance,
                    transects,
                  }) => (
                    <tr key={activity.run_id}>
                      <td className="px-4 py-2.5 tabular-nums">
                        {activity.start_date_local.slice(0, 10)}
                      </td>
                      <td className="px-4 py-2.5">
                        {DIRECTIONS[tripDirection]}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">
                        {formatKm(distance)} 公里
                        {!transects && (
                          <span className="ml-1 text-xs text-slate-400">
                            采样较疏
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          className="mr-3 text-lime-200 underline underline-offset-2"
                          onClick={() => onPlay(activity)}
                        >
                          回放
                        </button>
                        <Link
                          to={'/?activity=' + activity.run_id}
                          className="text-sky-200 underline underline-offset-2"
                        >
                          原图
                        </Link>
                      </td>
                    </tr>
                  )
                )}
            </tbody>
          </table>
          {shownTrips.length > visibleCount && (
            <button
              type="button"
              onClick={() => setVisibleCount((count) => count + TRIPS_PER_PAGE)}
              className="m-3 rounded-md border border-slate-600 px-3 py-1.5 text-sm hover:border-slate-300"
            >
              显示更多
            </button>
          )}
        </div>
      )}
    </section>
  );
};

export default CommutePanel;
