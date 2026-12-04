import { useEffect, useId, useMemo, useRef, useState } from 'react';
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
import { pathForRun, type Activity, type Coordinate } from '@/utils/utils';
import type { CampusTrip } from '@/utils/campusCommute';
import PlaybackStreetMap from './PlaybackStreetMap';
import RouteSelectionBar from './RouteSelectionBar';

const ALL_YEARS = 'all';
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

const RoutePlayer = ({
  route,
  timeline,
  timingPending,
  references,
}: {
  route: PlaybackRoute;
  timeline: ReturnType<typeof buildPlaybackTimeline>;
  timingPending: boolean;
  references: Coordinate[][];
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
  const [startX, startY] = route.points[0];
  const [endX, endY] = route.points.at(-1)!;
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
          references={references}
          fallback={
            <svg
              viewBox={PLAYBACK_VIEW_BOX}
              className="block w-full"
              role="img"
              aria-labelledby={mapTitle}
            >
              <title id={mapTitle}>单条活动轨迹，亮线为已播放路段</title>
              <path
                d={route.line}
                fill="none"
                stroke="#52525b"
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={frame.line}
                fill="none"
                stroke="#d6e65d"
                strokeWidth={3.6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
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
          {references.length > 0 && (
            <span className="text-sky-300">● 其他已选轨迹</span>
          )}
          <span>GPS 缺点之间直线连接</span>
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
  const [year, setYear] = useState(
    selectedActivity?.start_date_local.slice(0, 4) || ALL_YEARS
  );
  const [month, setMonth] = useState('all');
  const eligibleActivities = useMemo(
    () =>
      activities
        .filter((activity) => activity.summary_polyline)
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
  const options = useMemo(
    () =>
      eligibleActivities.filter(
        (activity) =>
          (year === ALL_YEARS || activity.start_date_local.startsWith(year)) &&
          (month === 'all' || activity.start_date_local.slice(5, 7) === month)
      ),
    [eligibleActivities, year, month]
  );
  const [checked, setChecked] = useState(() => {
    const first = selectedActivity ?? eligibleActivities[0];
    return new Set<number>(first ? [first.run_id] : []);
  });
  const [focusedId, setFocusedId] = useState(selectedActivity?.run_id);
  const selected = useMemo(
    () => eligibleActivities.filter(({ run_id }) => checked.has(run_id)),
    [eligibleActivities, checked]
  );
  const active =
    selected.find(({ run_id }) => run_id === focusedId) ?? selected[0];
  const references = useMemo(
    () =>
      selected
        .filter(({ run_id }) => run_id !== active?.run_id)
        .map(pathForRun)
        .filter((points) => points.length > 1),
    [selected, active]
  );
  const selectActivity = (id: number, checkedValue: boolean) => {
    setChecked((current) => {
      const next = new Set(current);
      if (checkedValue) next.add(id);
      else next.delete(id);
      return next;
    });
  };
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
    const first = activeTrip.segmentIndexes[0][0];
    const last = activeTrip.segmentIndexes.at(-1)!.at(-1)!;
    const clip = points.slice(first, last + 1);
    const pointIndexes = clip.map((_, index) => first + index);
    return { route: buildPlaybackRoute(clip), pointIndexes };
  }, [active, activeTrip]);
  const timeline = useMemo(() => {
    if (!route || !timing?.times || timing.id !== active?.run_id) return null;
    const times = timing.times;
    const selectedTimes = pointIndexes?.map((index) => times[index]) ?? times;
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
            : active
              ? '这条轨迹没有可匹配的逐点时间，可按距离匀速回放并调节倍率。'
              : '可勾选多条轨迹叠加在地图上，再选择其中一条回放。'}
      </p>
      {activeTrip && (
        <p className="text-sm text-lime-200">
          第 {activeTrip.part} 段通勤 ·{' '}
          {activeTrip.direction === 'north' ? '玉泉 → 紫金港' : '紫金港 → 玉泉'}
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
            <option value={ALL_YEARS}>全部年份</option>
            {years.map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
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
        {active && (
          <span className="pb-2 text-sm text-lime-200">
            当前回放 · {labelForActivity(active)}
          </span>
        )}
      </div>
      <div className="overflow-hidden rounded-lg border border-slate-700">
        <RouteSelectionBar
          count={selected.length}
          onSelectAll={() =>
            setChecked(
              (previous) =>
                new Set([...previous, ...options.map(({ run_id }) => run_id)])
            )
          }
          onClear={() => setChecked(new Set())}
        />
        <div className="max-h-56 overflow-y-auto" aria-label="回放活动列表">
          {options.length === 0 && (
            <p className="p-3 text-sm text-neutral-400">当前筛选没有轨迹。</p>
          )}
          <ul className="divide-y divide-slate-800">
            {options.map((activity) => {
              const { run_id } = activity;
              return (
                <li
                  key={run_id}
                  className="flex items-center gap-3 px-3 py-1.5"
                >
                  <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-neutral-200">
                    <input
                      type="checkbox"
                      checked={checked.has(run_id)}
                      onChange={(event) =>
                        selectActivity(run_id, event.target.checked)
                      }
                    />
                    <span className="min-w-0 break-words">
                      {labelForActivity(activity)}
                    </span>
                  </label>
                  <button
                    type="button"
                    aria-pressed={active?.run_id === run_id}
                    className="shrink-0 px-2 py-1 text-sm text-sky-200 aria-pressed:text-lime-200"
                    onClick={() => {
                      selectActivity(run_id, true);
                      setFocusedId(run_id);
                    }}
                  >
                    回放此条
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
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
          references={references}
        />
      )}
      {!route && (
        <p className="rounded-lg border border-neutral-800 p-4 text-sm text-neutral-400">
          {active
            ? '这条活动没有足够的 GPS 点可供回放。'
            : '勾选要查看的活动，点击「回放此条」切换当前回放轨迹。'}
        </p>
      )}
    </section>
  );
}
