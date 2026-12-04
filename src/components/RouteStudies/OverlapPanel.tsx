import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layer, Source } from 'react-map-gl/maplibre';
import type { FeatureCollection, MultiLineString } from 'geojson';
import RouteStudyMap, { studyBounds, type StudyBounds } from './RouteStudyMap';
import { type Activity, type Coordinate } from '@/utils/utils';
import {
  analyzeRouteOverlap,
  overlapSample,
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

const SegmentMap = ({ selected }: { selected: OverlapSegment }) => {
  const { lines, bounds, data } = useMemo(() => {
    const lines = overlapSample(selected);
    const bounds = studyBounds([...selected.points, ...lines.flat()]);
    const data: FeatureCollection<MultiLineString> = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'MultiLineString', coordinates: lines },
        },
      ],
    };
    return { lines, bounds, data };
  }, [selected]);

  return (
    <figure className="min-w-0 overflow-hidden rounded-xl border border-neutral-800 bg-[#131a20]">
      <RouteStudyMap
        bounds={bounds}
        label={'重合路段地图，' + selected.activities + ' 次活动经过'}
        fallback={<SegmentFallback lines={lines} bounds={bounds} />}
      >
        <Source id="overlap-sample" type="geojson" data={data}>
          <Layer
            id="overlap-sample-casing"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': '#182018', 'line-width': 9 }}
          />
          <Layer
            id="overlap-sample-line"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': '#d9f48b', 'line-width': 4.5 }}
          />
        </Source>
      </RouteStudyMap>
      <figcaption className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm text-neutral-300">
        <span>
          <span className="mr-2 inline-block h-[3px] w-5 rounded bg-[#d9f48b] align-middle" />
          GPS 样本 · 重合范围约 {distanceLabel(selected.length)}
        </span>
        <Link
          className="rounded px-2 py-1 text-[#d9f48b] underline-offset-4 hover:underline"
          to={'/?activity=' + selected.sampleActivity.run_id}
        >
          看原始轨迹
        </Link>
      </figcaption>
    </figure>
  );
};

const SegmentFallback = ({
  lines,
  bounds,
}: {
  lines: Coordinate[][];
  bounds: StudyBounds;
}) => {
  const [[west, south], [east, north]] = bounds;
  const midLat = (north + south) / 2;
  const scaleX = Math.cos((midLat * Math.PI) / 180);
  const scale = Math.min(
    540 / ((east - west) * scaleX || 0.0001),
    210 / (north - south || 0.0001)
  );
  return (
    <svg
      viewBox="0 0 640 310"
      role="img"
      aria-label="重合路段的原始 GPS 样本"
      className="block w-full"
    >
      {lines.map((line, index) => (
        <polyline
          key={index}
          points={line
            .map(
              ([lon, lat]) =>
                320 +
                (lon - (west + east) / 2) * scaleX * scale +
                ',' +
                (155 - (lat - midLat) * scale)
            )
            .join(' ')}
          fill="none"
          stroke="#d9f48b"
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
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
          <SegmentMap selected={selected} />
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
        统计哪些小段被不同活动反复经过，同一次活动来回经过只计一次。约{' '}
        {OVERLAP_GRID_METERS} 米网格用于归并相近的 GPS
        记录，地图高亮其中一次的原始走法。相邻平行道路可能会合并，长度也是估算值。
      </p>
    </section>
  );
};

export default OverlapPanel;
