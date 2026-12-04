import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  buildPlaybackRoute,
  buildPlaybackTimeline,
  playbackDistanceAtTime,
  playbackFrame,
  PLAYBACK_VIEW_BOX,
  type PlaybackRoute,
} from '@/utils/routePlayback';
import { loadPlaybackTiming } from '@/utils/playbackTiming';
import { pathForRun, type Activity } from '@/utils/utils';
import type { CampusTrip } from '@/utils/campusCommute';
import PlaybackStreetMap from './PlaybackStreetMap';

const ALL_YEARS = 'all';
const DEFAULT_ACTIVITY_LIMIT = 50;
const PLAYBACK_SECONDS = 18;
const PLAYBACK_SPEEDS = [0.5, 1, 2, 4];

const formatElapsed = (milliseconds: number) => {
  const total = Math.floor(milliseconds / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const seconds = total % 60;
  return `${hours ? `${hours}:` : ''}${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};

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

const RoutePlayer = ({
  route,
  timeline,
  timingPending,
}: {
  route: PlaybackRoute;
  timeline: ReturnType<typeof buildPlaybackTimeline>;
  timingPending: boolean;
}) => {
  const [progress, setProgress] = useState(0);
  const currentProgress = useRef(0);
  const animation = useRef(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [mode, setMode] = useState('time');
  const progressLabel = useId();
  const mapTitle = useId();

  const seek = (nextProgress: number) => {
    currentProgress.current = nextProgress;
    setProgress(nextProgress);
  };

  useEffect(() => {
    if (!isPlaying) return;
    let previousTime: number | undefined;

    const tick = (time: number) => {
      const elapsed =
        previousTime === undefined ? 0 : (time - previousTime) / 1000;
      previousTime = time;
      const next = Math.min(
        1,
        currentProgress.current + (elapsed * speed) / PLAYBACK_SECONDS
      );
      seek(next);

      if (next < 1) animation.current = requestAnimationFrame(tick);
      else setIsPlaying(false);
    };

    animation.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animation.current);
  }, [isPlaying, speed]);

  const timed = mode === 'time' ? timeline : null;
  const waitingForTiming = mode === 'time' && timingPending;
  const elapsed = timed ? timed.duration * progress : 0;
  const distance =
    timed && progress < 1
      ? playbackDistanceAtTime(timed, elapsed)
      : route.length * progress;
  const frame = playbackFrame(route, distance);
  const [x, y] = frame.position;
  const [startX, startY] = route.legs[0].points[0];
  const [endX, endY] = route.legs[route.legs.length - 1].points.at(-1)!;
  const percent = Math.round(progress * 100);
  const distanceLabel =
    (distance / 1000).toFixed(2) +
    ' / ' +
    (route.length / 1000).toFixed(2) +
    ' km';
  const progressText = timed
    ? `${formatElapsed(elapsed)} / ${formatElapsed(timed.duration)} · ${distanceLabel}`
    : distanceLabel;

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950">
        <PlaybackStreetMap
          route={route}
          frame={frame}
          fallback={
            <svg
              viewBox={PLAYBACK_VIEW_BOX}
              className="block w-full"
              role="img"
              aria-labelledby={mapTitle}
            >
              <title id={mapTitle}>单条活动轨迹，亮线为已播放路段</title>
              <RouteOutline route={route} />
              {route.legs.slice(0, frame.legIndex + 1).map((leg, index) => {
                const line = index === frame.legIndex ? frame.line : leg.line;
                return (
                  line && (
                    <path
                      key={leg.offset}
                      d={line}
                      fill="none"
                      stroke="#d6e65d"
                      strokeWidth={3.6}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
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
          }
        />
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
          className={controlClass + ' disabled:opacity-50'}
          disabled={waitingForTiming}
          onClick={() => {
            if (!isPlaying && currentProgress.current >= 1) seek(0);
            setIsPlaying(!isPlaying);
          }}
        >
          {isPlaying ? '暂停' : '播放'}
        </button>
        <label className="flex items-center gap-2 text-sm text-neutral-300">
          回放方式
          <select
            className={controlClass}
            value={timed ? 'time' : 'distance'}
            onChange={(event) => {
              setMode(event.target.value);
              setIsPlaying(false);
              seek(0);
            }}
          >
            <option value="distance">按距离匀速</option>
            <option value="time" disabled={!timeline}>
              按记录时间
            </option>
          </select>
        </label>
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
            {percent}% · {progressText}
          </span>
        </div>
        <input
          id={progressLabel + '-range'}
          aria-valuetext={percent + '%，' + progressText}
          type="range"
          disabled={waitingForTiming}
          min={0}
          max={1000}
          step={1}
          value={Math.round(progress * 1000)}
          onChange={(event) => seek(Number(event.target.value) / 1000)}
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
  const [timing, setTiming] = useState<{
    id: number;
    times: number[] | null;
  }>();
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void loadPlaybackTiming(active, controller.signal).then((times) => {
      if (!controller.signal.aborted) setTiming({ id: active.run_id, times });
    });
    return () => controller.abort();
  }, [active]);
  const { route, pointIndexes } = useMemo(() => {
    if (!active) return { route: null, pointIndexes: null };
    const points = pathForRun(active);
    if (!activeTrip)
      return { route: buildPlaybackRoute(points), pointIndexes: null };

    // Use original samples between the validated clip endpoints so stops survive thinning.
    const pointIndexes: (number | null)[] = [];
    for (const indexes of activeTrip.segmentIndexes) {
      if (pointIndexes.length) pointIndexes.push(null);
      for (let i = indexes[0]; i <= indexes[indexes.length - 1]; i++)
        pointIndexes.push(i);
    }
    const clip = pointIndexes.map((index) =>
      index === null ? ([NaN, NaN] as [number, number]) : points[index]
    );
    return { route: buildPlaybackRoute(clip), pointIndexes };
  }, [active, activeTrip]);
  const timeline = useMemo(() => {
    if (!route || !timing?.times || timing.id !== active?.run_id) return null;
    const times = timing.times;
    const selectedTimes =
      pointIndexes?.map((index) => (index === null ? null : times[index])) ??
      times;
    return buildPlaybackTimeline(route, selectedTimes);
  }, [active, pointIndexes, route, timing]);
  const timingPending = !!active && timing?.id !== active.run_id;

  return (
    <section className="space-y-4 text-neutral-100" aria-label="动态路线回放">
      <p className="text-sm text-neutral-400">
        {timeline
          ? '按记录时间播放会保留 GPX 中的快慢和停留比例。1× 时全程压缩到 18 秒，可再调节倍率。'
          : timingPending
            ? '正在查找原始 GPX 的逐点时间…'
            : '这条轨迹没有可匹配的逐点时间，可按距离匀速回放并调节倍率。'}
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
      {route && active && (
        <RoutePlayer
          key={active.run_id}
          route={route}
          timeline={timeline}
          timingPending={timingPending}
        />
      )}
      {!route && (
        <p className="rounded-lg border border-neutral-800 p-4 text-sm text-neutral-400">
          这条活动没有足够的连续 GPS 点可供回放。可以选择其他活动。
        </p>
      )}
    </section>
  );
}
