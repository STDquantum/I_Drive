import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import CampusStreetPanel from './CampusStreetPanel';
import RouteSelectionBar from './RouteSelectionBar';
import CommuteStreetMap, { type CommuteMapTrace } from './CommuteStreetMap';
import streets from '@/static/campus-streets.json';
import {
  CAMPUSES,
  CAMPUS_BUFFER_OPTIONS,
  DEFAULT_CAMPUS_BUFFER,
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

const ACCENTS = [
  '#b8f5a0',
  '#80ccf6',
  '#f7c585',
  '#d0aefa',
  '#f9a8d4',
  '#67e8d5',
  '#fde68a',
  '#a5b4fc',
  '#fb7185',
  '#38bdf8',
  '#fb923c',
  '#c084fc',
  '#ebeef5',
  '#4ade80',
  '#facc15',
  '#e879f9',
];
const corridorColor = (index: number) =>
  ACCENTS[index] ?? 'hsl(' + ((index * 137.5) % 360) + ', 75%, 68%)';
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

const CommuteDiagram = ({ traces }: { traces: CommuteMapTrace[] }) => {
  const viewWidth = 640;
  const viewHeight = 385;
  const pad = 58;
  const boundary = Object.values(CAMPUSES).flatMap(({ boundary }) => boundary);
  let minX = Math.min(...boundary.map(([x]) => x));
  let maxX = Math.max(...boundary.map(([x]) => x));
  let minY = Math.min(...boundary.map(([, y]) => y));
  let maxY = Math.max(...boundary.map(([, y]) => y));
  traces.forEach(({ trip }) =>
    trip.segments.forEach((segment) =>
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
      aria-label="玉泉和紫金港的校区边界与候选通勤轨迹"
      className="block w-full"
    >
      <rect width={viewWidth} height={viewHeight} fill="#101619" />
      <path
        d={streets
          .map(({ points }) => pathData(points as Coordinate[], project))
          .join(' ')}
        fill="none"
        stroke="#506070"
        strokeWidth={1.2}
      />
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
      {Object.values(CAMPUSES).map(({ label, boundary }) => (
        <path
          key={label}
          d={pathData(boundary, project) + 'Z'}
          fill="#86a6b9"
          fillOpacity={0.14}
          stroke="#8296a5"
          strokeWidth={1.25}
        />
      ))}
      {traces.map(({ trip, color }) => (
        <path
          key={trip.id}
          d={trip.segments
            .map((segment) => pathData(segment, project))
            .join(' ')}
          stroke={color}
          strokeWidth={3}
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
        本地街道简图 · 阴影为校区边界
      </text>
    </svg>
  );
};

const CommutePanel = ({
  activities,
  onPlay,
}: {
  activities: Activity[];
  onPlay: (_trip: CampusTrip, _buffer: number) => void;
}) => {
  const [year, setYear] = useState('all');
  const [direction, setDirection] = useState<'all' | CampusDirection>('all');
  const [buffer, setBuffer] = useState(DEFAULT_CAMPUS_BUFFER);
  const [selectedTrip, setSelectedTrip] = useState<string | null>(null);
  const [overlayCorridors, setOverlayCorridors] = useState(true);
  const [checkedTrips, setCheckedTrips] = useState<Set<string>>(
    () => new Set()
  );
  const mapPanel = useRef<HTMLDivElement>(null);
  const trips = useMemo(
    () => findCampusTrips(activities, { boundaryBuffer: buffer }),
    [activities, buffer]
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
  const repeatedCorridors = useMemo(
    () => corridors.filter(({ trips }) => trips.length > 1),
    [corridors]
  );
  const activeIndex = repeatedCorridors.findIndex(
    ({ representative }) => representative.id === selectedTrip
  );
  const selectedCorridor =
    activeIndex >= 0 ? repeatedCorridors[activeIndex] : undefined;
  const shownTrips = selectedCorridor?.trips ?? filtered;
  const mapTraces = useMemo(() => {
    const selected = shownTrips.filter(({ id }) => checkedTrips.has(id));
    if (selected.length)
      return selected.map((trip, index) => ({
        trip,
        color: corridorColor(index),
      }));
    const traces = repeatedCorridors.map(({ representative }, index) => ({
      trip: representative,
      color: corridorColor(index),
    }));
    return overlayCorridors
      ? traces
      : traces.slice(Math.max(activeIndex, 0), Math.max(activeIndex, 0) + 1);
  }, [
    activeIndex,
    checkedTrips,
    overlayCorridors,
    repeatedCorridors,
    shownTrips,
  ]);
  const sparseCount = filtered.filter((trip) => trip.transects === null).length;
  const activityCount = new Set(filtered.map((trip) => trip.activity.run_id))
    .size;
  const yearlyCounts = new Map<string, number>();
  byDirection.forEach(({ year: tripYear }) =>
    yearlyCounts.set(tripYear, (yearlyCounts.get(tripYear) ?? 0) + 1)
  );

  const resetSelection = () => {
    setSelectedTrip(null);
    setCheckedTrips(new Set());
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
            以两校区实际轮廓判断进出。边界外的容差也计入校区范围，往返分开统计。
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
            校区边界外容差
            <select
              value={buffer}
              onChange={(event) => {
                setBuffer(Number(event.target.value));
                resetSelection();
              }}
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100"
            >
              {CAMPUS_BUFFER_OPTIONS.map((meters) => (
                <option key={meters} value={meters}>
                  {meters === 0 ? '仅校区内' : `${meters} 米`}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div
          ref={mapPanel}
          className="self-start overflow-hidden rounded-xl border border-slate-700 bg-slate-950"
        >
          <CommuteStreetMap
            traces={mapTraces}
            fallback={<CommuteDiagram traces={mapTraces} />}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700 px-3 py-2 text-xs text-slate-300">
            <span>
              {checkedTrips.size
                ? '地图显示 · 已选 ' + checkedTrips.size + ' 条通勤片段'
                : mapTraces.length
                  ? overlayCorridors
                    ? '叠加 ' + mapTraces.length + ' 条重复走廊的代表轨迹'
                    : '地图显示 · 走廊 ' + (Math.max(activeIndex, 0) + 1)
                  : '当前范围没有重复走廊'}
            </span>
            {checkedTrips.size > 0 && (
              <button
                type="button"
                onClick={() => setCheckedTrips(new Set())}
                className="text-sky-200 underline underline-offset-2"
              >
                返回代表轨迹
              </button>
            )}
          </div>
        </div>
        <div className="rounded-xl border border-slate-700 bg-slate-900/50 p-4">
          <div className="grid grid-cols-3 gap-2 border-b border-slate-700 pb-4">
            <div>
              <strong className="block text-2xl tabular-nums">
                {filtered.length}
              </strong>
              <span className="text-xs text-slate-400">
                通勤片段 · {activityCount} 条活动
              </span>
            </div>
            <div>
              <strong className="block text-2xl tabular-nums">
                {repeatedCorridors.length}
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
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              代表轨迹 · {repeatedCorridors.length} 组
            </h3>
            {repeatedCorridors.length > 1 && (
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={overlayCorridors && !checkedTrips.size}
                  onChange={(event) => {
                    setCheckedTrips(new Set());
                    setOverlayCorridors(event.target.checked);
                  }}
                />
                叠加比较
              </label>
            )}
          </div>
          {repeatedCorridors.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">
              当前范围内没有足够密集的走廊记录。可以放宽边界外容差或切换年份。
            </p>
          ) : (
            <ul
              aria-label="重复走廊列表"
              tabIndex={0}
              className="mt-2 max-h-64 space-y-1.5 overflow-y-auto pr-1"
            >
              {repeatedCorridors.map(
                ({ representative, trips: groupTrips }, index) => (
                  <li key={representative.id}>
                    <button
                      type="button"
                      aria-pressed={activeIndex === index}
                      onClick={() => {
                        setCheckedTrips(new Set());
                        setOverlayCorridors(false);
                        setSelectedTrip(
                          activeIndex === index ? null : representative.id
                        );
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-slate-700 px-2.5 py-2 text-left text-sm hover:border-slate-500 aria-pressed:border-slate-300"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full"
                          style={{ background: corridorColor(index) }}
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
            仅列出至少重复经过两次的走廊。采样过疏的片段仍可在列表查看。
          </p>
        </div>
      </div>
      {shownTrips.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-700">
          <RouteSelectionBar
            count={checkedTrips.size}
            onSelectAll={() =>
              setCheckedTrips(new Set(shownTrips.map(({ id }) => id)))
            }
            onClear={() => setCheckedTrips(new Set())}
          />
          <div className="max-h-80 overflow-auto">
            <table className="w-full min-w-[445px] border-separate border-spacing-0 text-left text-sm">
              <caption className="px-4 py-3 text-left font-semibold">
                {selectedCorridor
                  ? '走廊 ' + (activeIndex + 1)
                  : '通勤片段记录'}
              </caption>
              <thead className="sticky -top-px z-10 bg-slate-900 text-xs text-slate-300 [&>tr>th]:border-b [&>tr>th]:border-slate-700">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    选择
                  </th>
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
              <tbody className="[&>tr+tr>td]:border-t [&>tr+tr>td]:border-slate-800">
                {shownTrips.map((trip) => (
                  <tr key={trip.id}>
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label={
                          '选择 ' +
                          trip.activity.start_date_local.slice(0, 10) +
                          ' · ' +
                          DIRECTIONS[trip.direction] +
                          ' · 第 ' +
                          trip.part +
                          ' 段'
                        }
                        checked={checkedTrips.has(trip.id)}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setCheckedTrips((current) => {
                            const next = new Set(current);
                            if (checked) next.add(trip.id);
                            else next.delete(trip.id);
                            return next;
                          });
                        }}
                      />
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {trip.activity.start_date_local.slice(0, 10)}
                      <span className="ml-2 text-xs text-slate-400">
                        第 {trip.part} 段
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {DIRECTIONS[trip.direction]}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {formatKm(trip.distance)} 公里
                      {!trip.transects && (
                        <span className="ml-1 text-xs text-slate-400">
                          采样较疏
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        aria-pressed={
                          checkedTrips.size === 1 && checkedTrips.has(trip.id)
                        }
                        className="mr-3 text-sky-200 underline underline-offset-2"
                        onClick={() => {
                          setCheckedTrips((current) =>
                            current.size === 1 && current.has(trip.id)
                              ? new Set()
                              : new Set([trip.id])
                          );
                          mapPanel.current?.scrollIntoView({ block: 'start' });
                        }}
                      >
                        只看这条
                      </button>
                      <button
                        type="button"
                        className="mr-3 text-lime-200 underline underline-offset-2"
                        onClick={() => onPlay(trip, buffer)}
                      >
                        回放
                      </button>
                      <Link
                        to={'/?activity=' + trip.activity.run_id}
                        className="text-sky-200 underline underline-offset-2"
                      >
                        原图
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <CampusStreetPanel
        trips={filtered}
        onPlay={(trip) => onPlay(trip, buffer)}
      />
    </section>
  );
};

export default CommutePanel;
