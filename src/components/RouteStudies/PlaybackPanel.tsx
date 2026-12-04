import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  buildPlaybackRoute,
  playbackPosition,
  PLAYBACK_VIEW_BOX,
  type PlaybackRoute,
} from '@/utils/routePlayback';
import { pathForRun, type Activity } from '@/utils/utils';
import type { CampusTrip } from '@/utils/campusCommute';

const ALL_YEARS = 'all';
const DEFAULT_ACTIVITY_LIMIT = 50;
const PLAYBACK_SECONDS = 18;
const PLAYBACK_SPEEDS = [0.5, 1, 2, 4];

const labelForActivity = (activity: Activity) =>
  activity.start_date_local.slice(0, 16).replace('T', ' ') +
  ' · ' +
  (activity.name || '活动 #' + activity.run_id) +
  ' · ' +
  (activity.distance / 1000).toFixed(1) +
  ' km';

const controlClass =
  'rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 hover:border-neutral-500';

const RouteOutline = memo(({ route }: { route: PlaybackRoute }) => (
  <>
    {route.legs.map((leg) => (
      <path
        key={leg.offset}
        d={leg.line}
        fill="none"
        stroke="#52525b"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    ))}
  </>
));

RouteOutline.displayName = 'RouteOutline';

const RoutePlayer = ({ route }: { route: PlaybackRoute }) => {
  const [distance, setDistance] = useState(0);
  const currentDistance = useRef(0);
  const animation = useRef(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const progressLabel = useId();
  const mapTitle = useId();

  const seek = (nextDistance: number) => {
    currentDistance.current = nextDistance;
    setDistance(nextDistance);
  };

  useEffect(() => {
    if (!isPlaying) return;
    let previousTime: number | undefined;

    const tick = (time: number) => {
      const elapsed =
        previousTime === undefined ? 0 : (time - previousTime) / 1000;
      previousTime = time;
      const next = Math.min(
        route.length,
        currentDistance.current +
          (elapsed * speed * route.length) / PLAYBACK_SECONDS
      );
      seek(next);

      if (next < route.length) animation.current = requestAnimationFrame(tick);
      else setIsPlaying(false);
    };

    animation.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animation.current);
  }, [isPlaying, route.length, speed]);

  const [x, y] = playbackPosition(route, distance);
  const [startX, startY] = route.legs[0].points[0];
  const [endX, endY] = route.legs[route.legs.length - 1].points.at(-1)!;
  const percent = Math.round((distance / route.length) * 100);
  const distanceLabel =
    (distance / 1000).toFixed(2) +
    ' / ' +
    (route.length / 1000).toFixed(2) +
    ' km';

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950">
        <svg
          viewBox={PLAYBACK_VIEW_BOX}
          className="block w-full"
          role="img"
          aria-labelledby={mapTitle}
        >
          <title id={mapTitle}>单条活动轨迹，亮线为已播放路段</title>
          <RouteOutline route={route} />
          {route.legs.map((leg) => {
            const painted = Math.min(leg.length, distance - leg.offset);
            return (
              painted > 0 && (
                <path
                  key={leg.offset}
                  d={leg.line}
                  pathLength={leg.length}
                  fill="none"
                  stroke="#d6e65d"
                  strokeWidth={3.6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  strokeDasharray={
                    painted < leg.length
                      ? painted + ' ' + leg.length
                      : undefined
                  }
                />
              )
            );
          })}
          <circle
            cx={startX}
            cy={startY}
            r={5}
            fill="#a3e635"
            stroke="#18181b"
            strokeWidth={2}
          />
          <circle
            cx={endX}
            cy={endY}
            r={5}
            fill="#fb7185"
            stroke="#18181b"
            strokeWidth={2}
          />
          <circle
            cx={x}
            cy={y}
            r={6}
            fill="#fafafa"
            stroke="#18181b"
            strokeWidth={2}
          />
        </svg>
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-neutral-800 px-3 py-2 text-xs text-neutral-400">
          <span>
            <span aria-hidden="true" className="mr-1 text-lime-400">
              ●
            </span>
            起点
          </span>
          <span>
            <span aria-hidden="true" className="mr-1 text-rose-400">
              ●
            </span>
            终点
          </span>
          <span>
            <span aria-hidden="true" className="mr-1 text-neutral-100">
              ●
            </span>
            当前位置
          </span>
          {route.gapCount > 0 && (
            <span>播放时跳过 {route.gapCount} 处断点</span>
          )}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={controlClass}
          onClick={() => {
            if (!isPlaying && currentDistance.current >= route.length) seek(0);
            setIsPlaying(!isPlaying);
          }}
        >
          {isPlaying ? '暂停' : '播放'}
        </button>
        <button
          type="button"
          className={controlClass}
          onClick={() => {
            setIsPlaying(false);
            seek(0);
          }}
        >
          回到起点
        </button>
        <label className="ml-auto flex items-center gap-2 text-sm text-neutral-300">
          播放倍率
          <select
            className={controlClass}
            value={speed}
            onChange={(event) => setSpeed(Number(event.target.value))}
          >
            {PLAYBACK_SPEEDS.map((entry) => (
              <option key={entry} value={entry}>
                {entry}×
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-4">
        <div className="flex flex-wrap justify-between gap-2 text-sm text-neutral-300">
          <label id={progressLabel} htmlFor={progressLabel + '-range'}>
            路线进度
          </label>
          <span className="tabular-nums">
            {percent}% · {distanceLabel}
          </span>
        </div>
        <input
          id={progressLabel + '-range'}
          aria-valuetext={percent + '%，' + distanceLabel}
          type="range"
          min={0}
          max={1000}
          step={1}
          value={Math.round((distance / route.length) * 1000)}
          onChange={(event) =>
            seek((Number(event.target.value) / 1000) * route.length)
          }
          className="mt-2 w-full accent-lime-300"
        />
      </div>
    </>
  );
};

export default function PlaybackPanel({
  activities,
  selectedActivity,
  selectedTrip,
}: {
  activities: Activity[];
  selectedActivity?: Activity;
  selectedTrip?: CampusTrip;
}) {
  const sourceId = selectedActivity?.run_id;
  const [yearOverride, setYearOverride] = useState<{
    sourceId?: number;
    year: string;
  }>();
  const [activityOverride, setActivityOverride] = useState<{
    sourceId?: number;
    id: number;
  }>();
  const year =
    yearOverride?.sourceId === sourceId && yearOverride
      ? yearOverride.year
      : selectedActivity?.start_date_local.slice(0, 4) || ALL_YEARS;
  const overriddenId =
    activityOverride?.sourceId === sourceId ? activityOverride?.id : undefined;

  const eligibleActivities = useMemo(
    () =>
      activities
        .filter(
          (activity) => activity.summary_polyline && activity.distance >= 300
        )
        .sort((a, b) => b.start_date_local.localeCompare(a.start_date_local)),
    [activities]
  );
  const years = useMemo(
    () =>
      Array.from(
        new Set(
          eligibleActivities.map((activity) =>
            activity.start_date_local.slice(0, 4)
          )
        )
      ).filter((entry) => /^\d{4}$/.test(entry)),
    [eligibleActivities]
  );
  const candidates = useMemo(
    () =>
      eligibleActivities
        .filter(
          (activity) =>
            year === ALL_YEARS || activity.start_date_local.startsWith(year)
        )
        .slice(0, DEFAULT_ACTIVITY_LIMIT),
    [eligibleActivities, year]
  );
  const includesSeed =
    selectedActivity &&
    candidates.some((activity) => activity.run_id === sourceId);
  const options =
    selectedActivity && !includesSeed
      ? [selectedActivity, ...candidates]
      : candidates;
  const active =
    options.find((activity) => activity.run_id === overriddenId) ??
    selectedActivity ??
    candidates[0];
  const activeTrip =
    active?.run_id === selectedTrip?.activity.run_id ? selectedTrip : undefined;
  const route = useMemo(() => {
    if (activeTrip) {
      const points = activeTrip.segments.flatMap((segment) => [
        ...segment,
        [NaN, NaN] as [number, number],
      ]);
      return buildPlaybackRoute(points.slice(0, -1));
    }
    return active ? buildPlaybackRoute(pathForRun(active)) : null;
  }, [active, activeTrip]);

  return (
    <section className="space-y-4 text-neutral-100" aria-label="动态路线回放">
      <p className="text-sm text-neutral-400">
        按轨迹距离匀速播放，记录没有逐点时间，无法还原当时的停留或速度变化。
      </p>
      {activeTrip && (
        <p className="text-sm text-lime-200">
          第 {activeTrip.part} 段通勤 ·{' '}
          {activeTrip.direction === 'north' ? '玉泉 → 紫金港' : '紫金港 → 玉泉'}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-[minmax(7rem,auto)_minmax(0,1fr)]">
        <label className="flex min-w-0 flex-col gap-1 text-sm text-neutral-300">
          年份
          <select
            className={controlClass}
            value={year}
            onChange={(event) => {
              const nextYear = event.target.value;
              const nextActivity = eligibleActivities.find(
                (activity) =>
                  nextYear === ALL_YEARS ||
                  activity.start_date_local.startsWith(nextYear)
              );
              setYearOverride({ sourceId, year: nextYear });
              setActivityOverride(
                nextActivity ? { sourceId, id: nextActivity.run_id } : undefined
              );
            }}
          >
            <option value={ALL_YEARS}>全部年份</option>
            {selectedActivity &&
              year !== ALL_YEARS &&
              !years.includes(year) && <option value={year}>{year}</option>}
            {years.map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm text-neutral-300">
          活动（最多 50 条）
          <select
            className={controlClass + ' w-full truncate'}
            value={active?.run_id ?? ''}
            onChange={(event) => {
              setActivityOverride({ sourceId, id: Number(event.target.value) });
            }}
          >
            {!options.length && <option value="">暂无轨迹</option>}
            {options.map((activity) => (
              <option key={activity.run_id} value={activity.run_id}>
                {labelForActivity(activity)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {active && (
        <Link
          to={'/?activity=' + active.run_id}
          className="inline-block text-sm text-lime-300 hover:underline"
        >
          在地图中查看原活动
        </Link>
      )}
      {route && active && <RoutePlayer key={active.run_id} route={route} />}
      {!route && (
        <p className="rounded-lg border border-neutral-800 p-4 text-sm text-neutral-400">
          这条活动没有足够的连续 GPS 点可供回放。可以选择其他活动。
        </p>
      )}
    </section>
  );
}
