import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  buildPlaybackTimeline,
  distanceAtPlaybackElapsed,
  playbackFrame,
  type PlaybackRoute,
} from '@/utils/routePlayback';
import {
  convertMovingTime2Sec,
  type Activity,
  type Coordinate,
} from '@/utils/utils';
import PlaybackStreetMap from './PlaybackStreetMap';

const DEFAULT_SECONDS = 18;
const EXTRA_SECONDS_PER_TRACK = 4;
const MAX_PROPORTIONAL_SECONDS = 60;
const SPEEDS = [0.5, 1, 2, 4, 10, 30, 60];

export const controlClass =
  'rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 hover:border-neutral-500 disabled:opacity-50';

export type PlaybackTrack = {
  activity: Activity;
  title: string;
  color: string;
  coordinates: Coordinate[];
  clip?: { first: number; last: number; fraction: number };
};

export type ActivePlaybackFrame = {
  track: PlaybackTrack;
  route: PlaybackRoute;
  frame: ReturnType<typeof playbackFrame>;
  current: boolean;
};

const formatElapsed = (milliseconds: number) => {
  const total = Math.floor(milliseconds / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const seconds = total % 60;
  return (
    (hours ? hours + ':' : '') +
    String(minutes).padStart(2, '0') +
    ':' +
    String(seconds).padStart(2, '0')
  );
};

const RoutePlayer = ({
  shown,
  playing,
  selection,
  profiles,
}: {
  shown: PlaybackTrack[];
  playing: { track: PlaybackTrack; route: PlaybackRoute }[];
  selection: ReadonlySet<number>;
  profiles: ReadonlyMap<number, number[] | null>;
}) => {
  const [elapsed, setElapsed] = useState(0);
  const currentElapsed = useRef(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [mode, setMode] = useState('proportional');
  const [fixedSeconds, setFixedSeconds] = useState(String(DEFAULT_SECONDS));
  const [view, setView] = useState('all');
  const [focusId, setFocusId] = useState<number>();
  const progressId = useId();
  const fixedDuration =
    Math.max(1, Number(fixedSeconds) || DEFAULT_SECONDS) * 1000;
  const timedTracks = useMemo(
    () =>
      playing
        .map(({ track, route }) => {
          const rawTimes = profiles.get(track.activity.run_id);
          const times = track.clip
            ? rawTimes?.slice(track.clip.first, track.clip.last + 1)
            : rawTimes;
          const timeline = times ? buildPlaybackTimeline(route, times) : null;
          const movingSeconds =
            convertMovingTime2Sec(track.activity.moving_time) *
            (track.clip?.fraction ?? 1);
          const estimatedDuration =
            Number.isFinite(movingSeconds) && movingSeconds > 0
              ? Math.max(1000, movingSeconds * 1000)
              : DEFAULT_SECONDS * 1000;
          return {
            track,
            route,
            timeline,
            originalDuration: timeline?.duration ?? estimatedDuration,
          };
        })
        .sort(({ track: { activity: a } }, { track: { activity: b } }) =>
          (a.start_date || a.start_date_local).localeCompare(
            b.start_date || b.start_date_local
          )
        ),
    [playing, profiles]
  );
  const { tracks, duration } = useMemo(() => {
    if (!timedTracks.length) return { tracks: [], duration: 0 };

    const originalTotal = timedTracks.reduce(
      (total, { originalDuration }) => total + originalDuration,
      0
    );
    const proportionalDuration =
      Math.min(
        MAX_PROPORTIONAL_SECONDS,
        DEFAULT_SECONDS + (timedTracks.length - 1) * EXTRA_SECONDS_PER_TRACK
      ) * 1000;
    const duration =
      mode === 'fixed'
        ? fixedDuration * timedTracks.length
        : proportionalDuration;
    let originalEnd = 0;
    let start = 0;
    return {
      duration,
      tracks: timedTracks.map((entry, index) => {
        originalEnd += entry.originalDuration;
        const end =
          mode === 'fixed'
            ? fixedDuration * (index + 1)
            : (originalEnd / originalTotal) * duration;
        const scheduled = { ...entry, start, end, duration: end - start };
        start = end;
        return scheduled;
      }),
    };
  }, [fixedDuration, mode, timedTracks]);
  const estimatedPlaybackSeconds = (duration / speed / 1000).toLocaleString(
    'zh-CN',
    { maximumFractionDigits: 1 }
  );
  const waiting = playing.some(
    ({ track }) => !profiles.has(track.activity.run_id)
  );

  const seek = (time: number) => {
    currentElapsed.current = time;
    setElapsed(time);
  };

  const reset = () => {
    setIsPlaying(false);
    seek(0);
  };

  useEffect(() => {
    reset();
  }, [selection]);

  useEffect(() => {
    if (!isPlaying || waiting || !duration) return;
    let previousTime: number | undefined;
    let animation: number;
    const tick = (time: number) => {
      const delta = previousTime === undefined ? 0 : time - previousTime;
      previousTime = time;
      const next = Math.min(duration, currentElapsed.current + delta * speed);
      seek(next);
      if (next < duration) animation = requestAnimationFrame(tick);
      else setIsPlaying(false);
    };
    animation = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animation);
  }, [duration, isPlaying, speed, waiting]);

  if (!shown.length)
    return (
      <p className="rounded-lg border border-neutral-800 p-4 text-sm text-neutral-400">
        勾选「显示」或「播放」来查看轨迹。
      </p>
    );

  const activeTrack = tracks.find(({ end }) => elapsed < end) ?? tracks.at(-1);
  const viewMode = view === 'follow' && !activeTrack ? 'single' : view;
  const focus =
    (viewMode === 'single'
      ? shown.find(({ activity }) => activity.run_id === focusId)
      : undefined) ??
    activeTrack?.track ??
    shown[0];
  const frames = tracks
    .filter(({ start }) => start <= elapsed)
    .map(({ track, route, timeline, start, duration: trackDuration }) => ({
      track,
      route,
      current: track === activeTrack?.track,
      frame: playbackFrame(
        route,
        distanceAtPlaybackElapsed(
          route,
          timeline,
          elapsed - start,
          trackDuration
        )
      ),
    }));
  const percent = duration
    ? Math.min(100, Math.floor((elapsed / duration) * 100))
    : 0;
  const progressText =
    formatElapsed(Math.min(elapsed, duration)) +
    ' / ' +
    formatElapsed(duration);
  const disabled = waiting || !tracks.length;
  const activeLink = focus.activity.run_id;

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm text-neutral-300">
          地图视角
          <select
            className={controlClass}
            value={viewMode}
            onChange={(event) => setView(event.target.value)}
          >
            <option value="all">所有显示轨迹</option>
            <option value="single">单条轨迹全览</option>
            <option value="follow" disabled={!activeTrack}>
              跟随当前位置
            </option>
          </select>
        </label>
        {viewMode === 'single' && shown.length > 1 && (
          <label className="flex min-w-0 flex-col gap-1 text-sm text-neutral-300">
            视角轨迹
            <select
              className={controlClass + ' max-w-full'}
              value={activeLink}
              onChange={(event) => setFocusId(Number(event.target.value))}
            >
              {shown.map(({ activity, title }) => (
                <option key={activity.run_id} value={activity.run_id}>
                  {title} ·{' '}
                  {activity.start_date_local.slice(0, 16).replace('T', ' ')}
                </option>
              ))}
            </select>
          </label>
        )}
        <Link
          to={'/?activity=' + activeLink}
          className="pb-2 text-sm text-lime-300 hover:underline"
        >
          在地图中查看原活动
        </Link>
      </div>
      <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950">
        <PlaybackStreetMap
          shown={shown}
          focus={focus}
          frames={frames}
          view={viewMode}
        />
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-neutral-800 px-3 py-2 text-xs text-neutral-400">
          <span>
            <span aria-hidden="true" className="mr-1 text-lime-400">
              ●
            </span>
            视角轨迹起点
          </span>
          <span>
            <span aria-hidden="true" className="mr-1 text-rose-400">
              ●
            </span>
            视角轨迹终点
          </span>
          {!!playing.length && <span>圆点为当前轨迹的位置</span>}
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <button
          type="button"
          className={controlClass}
          disabled={disabled}
          onClick={() => {
            if (!isPlaying && currentElapsed.current >= duration) seek(0);
            setIsPlaying(!isPlaying);
          }}
        >
          {isPlaying ? '暂停' : '播放'}
        </button>
        <button
          type="button"
          className={controlClass}
          onClick={reset}
          disabled={disabled}
        >
          回到起点
        </button>
        <label className="flex flex-col gap-1 text-sm text-neutral-300">
          回放方式
          <select
            className={controlClass}
            value={mode}
            onChange={(event) => {
              setMode(event.target.value);
              reset();
            }}
          >
            <option value="proportional">按记录时长比例</option>
            <option value="fixed">固定每条播放时长</option>
          </select>
        </label>
        {mode === 'fixed' && (
          <label className="flex flex-col gap-1 text-sm text-neutral-300">
            每条时长（秒，1×）
            <input
              className={controlClass + ' w-28'}
              type="number"
              min={1}
              step="any"
              value={fixedSeconds}
              onChange={(event) => {
                setFixedSeconds(event.target.value);
                reset();
              }}
              onBlur={() =>
                setFixedSeconds(
                  String(Math.max(1, Number(fixedSeconds) || DEFAULT_SECONDS))
                )
              }
            />
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm text-neutral-300">
          播放倍率
          <select
            className={controlClass}
            value={speed}
            onChange={(event) => setSpeed(Number(event.target.value))}
          >
            {SPEEDS.map((entry) => (
              <option key={entry} value={entry}>
                {entry}×
              </option>
            ))}
          </select>
        </label>
      </div>
      {!!duration && (
        <p className="text-sm text-neutral-400">
          {tracks.length} 条轨迹按记录时间依次播放 · 当前倍率预计用时{' '}
          <span className="tabular-nums text-neutral-200">
            {estimatedPlaybackSeconds} 秒
          </span>
        </p>
      )}
      {waiting && (
        <p role="status" className="text-sm text-neutral-400">
          正在查找逐点时间…
        </p>
      )}
      {!selection.size && (
        <p className="text-sm text-neutral-400">
          在「播放」列勾选要按顺序回放的轨迹。
        </p>
      )}
      {selection.size > tracks.length && (
        <p className="text-sm text-neutral-400">
          有 {selection.size - tracks.length}{' '}
          条已选轨迹没有足够的轨迹点可供回放。
        </p>
      )}
      <div>
        <div className="flex flex-wrap justify-between gap-2 text-sm text-neutral-300">
          <label htmlFor={progressId}>回放进度</label>
          <span className="tabular-nums">
            {percent}% · {progressText}
          </span>
        </div>
        <input
          id={progressId}
          type="range"
          aria-valuetext={percent + '%，' + progressText}
          min={0}
          max={10000}
          disabled={disabled}
          value={
            duration
              ? Math.min(10000, Math.round((elapsed / duration) * 10000))
              : 0
          }
          onChange={(event) =>
            seek((Number(event.target.value) / 10000) * duration)
          }
          className="mt-2 w-full accent-lime-300"
        />
      </div>
      {!!tracks.length && !waiting && (
        <ul
          className="max-h-36 divide-y divide-neutral-800 overflow-y-auto text-sm text-neutral-300"
          aria-label="逐条回放进度"
        >
          {tracks.map(({ track, timeline, start, duration: trackDuration }) => (
            <li
              key={track.activity.run_id}
              aria-current={track === activeTrack?.track ? 'step' : undefined}
              className="flex flex-wrap items-center justify-between gap-x-3 py-1.5"
            >
              <span>
                <span aria-hidden="true" style={{ color: track.color }}>
                  ●{' '}
                </span>
                {track.title}{' '}
                <span className="text-xs text-neutral-400">
                  {track.activity.start_date_local
                    .slice(0, 16)
                    .replace('T', ' ')}
                </span>
                {track === activeTrack?.track && (
                  <span className="ml-2 text-xs text-lime-200">当前</span>
                )}
              </span>
              <span className="tabular-nums">
                {formatElapsed(
                  Math.max(0, Math.min(elapsed - start, trackDuration))
                )}{' '}
                / {formatElapsed(trackDuration)}
                {!timeline && (
                  <span className="ml-2 text-xs text-neutral-400">
                    {mode === 'proportional' ? '原始时长为估算' : '按距离匀速'}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
};

export default RoutePlayer;
