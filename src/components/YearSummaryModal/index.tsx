import { useEffect, useId, useRef } from 'react';
import { Activity, convertMovingTime2Sec } from '@/utils/utils';

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const DISTANCE_BANDS = [
  { minimum: 42000, label: '42 公里及以上' },
  { minimum: 21000, label: '21 至 42 公里' },
  { minimum: 10000, label: '10 至 21 公里' },
];

const summarizeYear = (runs: Activity[]) => {
  const distanceByDate = new Map<string, number>();
  const distanceBandCounts = DISTANCE_BANDS.map(() => 0);
  let totalDistance = 0;
  let longestDistance = 0;
  let timedDistance = 0;
  let movingSeconds = 0;

  for (const run of runs) {
    const distance = run.distance || 0;
    const date = run.start_date_local.slice(0, 10);
    distanceByDate.set(date, (distanceByDate.get(date) ?? 0) + distance);
    totalDistance += distance;
    longestDistance = Math.max(longestDistance, distance);

    const band = DISTANCE_BANDS.findIndex((entry) => distance >= entry.minimum);
    if (band >= 0) distanceBandCounts[band]++;

    const seconds = convertMovingTime2Sec(run.moving_time);
    if (Number.isFinite(seconds) && seconds > 0) {
      movingSeconds += seconds;
      timedDistance += distance;
    }
  }

  let longestStreak = 0;
  let streak = 0;
  let previousDay = -Infinity;
  for (const date of [...distanceByDate.keys()].sort()) {
    const day = Date.parse(`${date}T00:00:00Z`);
    streak = day - previousDay === DAY_IN_MS ? streak + 1 : 1;
    longestStreak = Math.max(longestStreak, streak);
    previousDay = day;
  }

  return {
    distanceByDate,
    distanceBandCounts,
    totalDistance,
    longestDistance,
    longestStreak,
    movingSeconds,
    averageSpeed: movingSeconds ? (timedDistance / movingSeconds) * 3.6 : null,
  };
};

const formatKm = (meters: number) => `${(meters / 1000).toFixed(1)} 公里`;

const YearSummaryModal = ({
  year,
  runs,
  onClose,
}: {
  year: string;
  runs: Activity[];
  onClose: () => void;
}) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const summary = summarizeYear(runs);
  const closeDialog = () => {
    dialog.current?.close();
    onClose();
  };

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
      element.close();
    };
  }, []);

  const stats = [
    { label: '活动次数', value: `${runs.length} 次` },
    { label: '总里程', value: formatKm(summary.totalDistance) },
    {
      label: '运动时间',
      value: `${(summary.movingSeconds / 3600).toFixed(1)} 小时`,
    },
    {
      label: '平均速度',
      value:
        summary.averageSpeed === null
          ? '暂无'
          : `${summary.averageSpeed.toFixed(1)} 公里/小时`,
    },
    { label: '最长单次里程', value: formatKm(summary.longestDistance) },
    { label: '最长连续活动', value: `${summary.longestStreak} 天` },
  ];

  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl rounded-xl border border-neutral-700 bg-neutral-900 p-0 text-neutral-100 backdrop:bg-black/70"
      onCancel={(event) => {
        event.preventDefault();
        closeDialog();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) closeDialog();
      }}
    >
      <div className="p-4 sm:p-6">
        <header className="mb-5 flex items-center justify-between gap-4">
          <h2 id={heading} className="text-xl font-bold">
            {year} 年度回顾
          </h2>
          <button
            type="button"
            onClick={closeDialog}
            className="rounded bg-neutral-700 px-3 py-1.5"
          >
            关闭
          </button>
        </header>
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <dl className="grid grid-cols-2 gap-3">
              {stats.map(({ label, value }) => (
                <div key={label} className="rounded bg-neutral-800 p-2">
                  <dt className="text-sm text-neutral-300">{label}</dt>
                  <dd className="font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <h3 className="mb-2 mt-4 text-sm font-semibold">单次活动里程</h3>
            <dl className="space-y-1 text-sm">
              {DISTANCE_BANDS.map(({ label }, index) => (
                <div className="flex justify-between" key={label}>
                  <dt>{label}</dt>
                  <dd>{summary.distanceBandCounts[index]} 次</dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">全年活动日历</h3>
            <div className="grid grid-cols-12 gap-1">
              {Array.from({ length: 12 }, (_, index) => {
                const month = String(index + 1).padStart(2, '0');
                const days = new Date(
                  Date.UTC(Number(year), index + 1, 0)
                ).getUTCDate();
                return (
                  <div key={month} className="flex flex-col items-center gap-1">
                    <span
                      className="text-xs tabular-nums"
                      aria-label={`${index + 1} 月`}
                    >
                      {index + 1}
                    </span>
                    {Array.from({ length: days }, (_, dayIndex) => {
                      const date = `${year}-${month}-${String(dayIndex + 1).padStart(2, '0')}`;
                      const distance = summary.distanceByDate.get(date);
                      return (
                        <span
                          key={date}
                          aria-hidden="true"
                          title={`${date} · ${distance === undefined ? '无活动' : formatKm(distance)}`}
                          className={`h-1.5 w-1.5 rounded-full ${distance === undefined ? 'bg-neutral-700' : distance >= 10000 ? 'bg-lime-300' : 'bg-lime-700'}`}
                        />
                      );
                    })}
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-neutral-300">
              {summary.distanceByDate.size} 个活动日 · 亮色表示当天累计至少 10
              公里
            </p>
          </div>
        </div>
      </div>
    </dialog>
  );
};

export default YearSummaryModal;
