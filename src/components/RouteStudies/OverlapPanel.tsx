import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { type Activity, type Coordinate } from '@/utils/utils';
import {
  analyzeRouteOverlap,
  OVERLAP_AREAS,
  OVERLAP_GRID_METERS,
  type OverlapArea,
  type OverlapSegment,
} from '@/utils/routeOverlap';

const labelClass = 'flex flex-col gap-1 text-sm text-neutral-400';
const selectClass =
  'rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-neutral-100';
const distanceLabel = (value: number) =>
  value >= 1000 ? `${(value / 1000).toFixed(1)} km` : `${Math.round(value)} m`;

const SegmentDiagram = ({
  selected,
  segments,
}: {
  selected: OverlapSegment;
  segments: OverlapSegment[];
}) => {
  const gridId = useId();
  const clipId = useId();
  const width = 640;
  const height = 310;
  const xs = selected.points.map(([lon]) => lon);
  const ys = selected.points.map(([, lat]) => lat);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const longitudeScale = Math.cos((cy * Math.PI) / 180);
  const scale = Math.min(
    (width - 100) /
      Math.max((Math.max(...xs) - Math.min(...xs)) * longitudeScale, 0.002),
    (height - 70) / Math.max(Math.max(...ys) - Math.min(...ys), 0.002)
  );
  const project = ([lon, lat]: Coordinate) => [
    (lon - cx) * longitudeScale * scale + width / 2,
    (cy - lat) * scale + height / 2,
  ];
  const path = (points: Coordinate[]) =>
    points
      .map((point) =>
        project(point)
          .map((n) => n.toFixed(1))
          .join(',')
      )
      .join(' ');
  const markers = [
    selected.points[0],
    selected.points[selected.points.length - 1],
  ].map(project);

  return (
    <figure className="min-w-0 overflow-hidden rounded-xl border border-neutral-800 bg-[#131a20]">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`当前重合路段，${selected.activities} 次活动经过`}
        className="block h-auto w-full bg-[#11171c]"
      >
        <defs>
          <pattern
            id={gridId}
            width="26"
            height="26"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 26 0 L 0 0 L 0 26"
              fill="none"
              stroke="#25333c"
              strokeWidth="1"
            />
          </pattern>
          <clipPath id={clipId}>
            <rect width={width} height={height} />
          </clipPath>
        </defs>
        <rect width={width} height={height} fill={`url(#${gridId})`} />
        <g
          clipPath={`url(#${clipId})`}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {segments
            .filter((segment) => segment.id !== selected.id)
            .map((segment) => (
              <polyline
                key={segment.id}
                points={path(segment.points)}
                stroke="#549393"
                strokeWidth="2.5"
                opacity="0.6"
              />
            ))}
          <polyline
            points={path(selected.points)}
            stroke="#253c37"
            strokeWidth="12"
          />
          <polyline
            points={path(selected.points)}
            stroke="#d9f48b"
            strokeWidth="4"
          />
          {markers.map(([x, y], index) => (
            <circle
              key={index}
              cx={x}
              cy={y}
              r="5"
              fill="#d9f48b"
              stroke="#131a20"
              strokeWidth="2"
            />
          ))}
        </g>
        <g fill="#a9b9c4" textAnchor="middle" fontSize="12">
          <text x={width - 30} y="23">
            北
          </text>
          <path d={`M${width - 30} 28 l-4 9 h8z`} />
        </g>
      </svg>
      <figcaption className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm text-neutral-300">
        <span>
          <span className="mr-2 inline-block h-[3px] w-5 rounded bg-[#d9f48b] align-middle" />
          当前路段{' '}
          <span className="text-neutral-400">
            · {distanceLabel(selected.length)}
          </span>
        </span>
        <Link
          className="rounded px-2 py-1 text-[#d9f48b] underline-offset-4 hover:underline"
          to={`/?activity=${selected.sampleActivity.run_id}`}
        >
          看原始轨迹
        </Link>
      </figcaption>
    </figure>
  );
};

const OverlapPanel = ({ activities }: { activities: Activity[] }) => {
  const [year, setYear] = useState('all');
  const [area, setArea] = useState<OverlapArea>('hangzhou');
  const [selectedId, setSelectedId] = useState<string>();
  const years = useMemo(
    () =>
      [
        ...new Set(
          activities
            .map((activity) => activity.start_date_local.slice(0, 4))
            .filter((value) => /^\d{4}$/.test(value))
        ),
      ]
        .sort()
        .reverse(),
    [activities]
  );
  const result = useMemo(
    () => analyzeRouteOverlap(activities, year, area),
    [activities, year, area]
  );
  const selected =
    result.segments.find((segment) => segment.id === selectedId) ??
    result.segments[0];

  return (
    <section aria-label="重合路段" className="space-y-5 text-neutral-100">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">重合路段</h2>
          <p className="mt-1 text-sm text-neutral-400">
            <strong className="text-neutral-200">{result.considered}</strong>{' '}
            条轨迹纳入统计
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <label className={labelClass}>
            时间
            <select
              className={selectClass}
              value={year}
              onChange={(event) => {
                setYear(event.target.value);
                setSelectedId(undefined);
              }}
            >
              <option value="all">所有时间</option>
              {years.map((value) => (
                <option key={value} value={value}>
                  {value} 年
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            统计范围
            <select
              className={selectClass}
              value={area}
              onChange={(event) => {
                setArea(event.target.value as OverlapArea);
                setSelectedId(undefined);
              }}
            >
              {Object.entries(OVERLAP_AREAS).map(([key, value]) => (
                <option key={key} value={key}>
                  {value.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      {selected ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(15rem,1fr)]">
          <SegmentDiagram selected={selected} segments={result.segments} />
          <ol
            aria-label="按活动次数排序的重合路段"
            className="max-h-80 divide-y divide-neutral-800 overflow-y-auto rounded-xl border border-neutral-800 bg-[#131a20]"
          >
            {result.segments.map((segment, index) => (
              <li key={segment.id}>
                <button
                  type="button"
                  aria-pressed={segment.id === selected.id}
                  onClick={() => setSelectedId(segment.id)}
                  className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-[#243438] aria-pressed:bg-[#243438]"
                >
                  <span className="text-sm">
                    第 {index + 1} 段{' '}
                    <span className="ml-1 text-neutral-400">
                      {distanceLabel(segment.length)}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm tabular-nums">
                    <strong className="text-[#d9f48b]">
                      {segment.activities} 次
                    </strong>{' '}
                    <span className="ml-1 text-neutral-400">
                      {segment.days} 天
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <p
          role="status"
          className="rounded-lg border border-neutral-800 bg-[#131a20] p-4 text-neutral-300"
        >
          当前年份和范围里，未找到在两个不同日期重复经过的路段。
        </p>
      )}
      <p className="text-sm leading-relaxed text-neutral-400">
        按约 {OVERLAP_GRID_METERS}{' '}
        米网格估算，同一条活动经过同段只计一次。排除不足 1
        公里的活动，并跳过短距离漂移和大的定位跳点。并行街道可能合并，可打开原始轨迹核对。
      </p>
    </section>
  );
};

export default OverlapPanel;
