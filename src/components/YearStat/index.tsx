import { lazy, Suspense, useState } from 'react';
import Stat from '@/components/Stat';
import YearSummaryModal from '@/components/YearSummaryModal';
import useActivities from '@/hooks/useActivities';
import { formatSpeed } from '@/utils/utils';
import useHover from '@/hooks/useHover';
import { yearStats } from '@assets/index';
import { loadSvgComponent } from '@/utils/svgUtils';
import { SHOW_ELEVATION_GAIN, SHOW_BPM } from '@/utils/const';

const YearStat = ({
  year,
  onClick,
}: {
  year: string;
  onClick: (_year: string) => void;
}) => {
  let { activities: runs, years } = useActivities();
  const [showRecap, setShowRecap] = useState(false);
  // for hover
  const [hovered, eventHandlers] = useHover();
  // lazy Component
  const YearSVG = lazy(() => loadSvgComponent(yearStats, `./year_${year}.svg`));

  if (years.includes(year)) {
    runs = runs.filter((run) => run.start_date_local.slice(0, 4) === year);
  }
  let sumDistance = 0;
  let streak = 0;
  let sumElevationGain = 0;
  let pace = 0; // eslint-disable-line no-unused-vars
  let paceNullCount = 0; // eslint-disable-line no-unused-vars
  let heartRate = 0;
  let heartRateNullCount = 0;
  let totalMetersAvail = 0;
  let totalSecondsAvail = 0;
  runs.forEach((run) => {
    sumDistance += run.distance || 0;
    sumElevationGain += run.elevation_gain || 0;
    if (run.average_speed) {
      pace += run.average_speed;
      totalMetersAvail += run.distance || 0;
      totalSecondsAvail += (run.distance || 0) / run.average_speed;
    } else {
      paceNullCount++;
    }
    if (run.average_heartrate) {
      heartRate += run.average_heartrate;
    } else {
      heartRateNullCount++;
    }
    if (run.streak) {
      streak = Math.max(streak, run.streak);
    }
  });
  sumDistance = parseFloat((sumDistance / 1000.0).toFixed(1));
  const avgSpeed = formatSpeed(totalMetersAvail / totalSecondsAvail);
  const hasHeartRate = !(heartRate === 0);
  const avgHeartRate = (heartRate / (runs.length - heartRateNullCount)).toFixed(
    0
  );
  return (
    <>
      <div
        className="cursor-pointer"
        onClick={() => onClick(year)}
        {...eventHandlers}
      >
        <section>
          <Stat value={year} description=" Journey" />
          <Stat value={runs.length} description=" Runs" />
          <Stat value={sumDistance} description=" KM" />
          {SHOW_ELEVATION_GAIN && (
            <Stat
              value={sumElevationGain.toFixed(0)}
              description=" Elevation Gain"
            />
          )}
          <Stat value={`${avgSpeed} kph`} description=" Avg Speed" />
          <Stat value={`${streak} day`} description=" Streak" />
          {SHOW_BPM && hasHeartRate && (
            <Stat value={avgHeartRate} description=" Avg Heart Rate" />
          )}
        </section>
        {years.includes(year) && (
          <button
            type="button"
            className="my-1 rounded border border-neutral-600 px-2 py-1 text-sm text-neutral-100"
            aria-label={`查看 ${year} 年度回顾`}
            onClick={(event) => {
              event.stopPropagation();
              setShowRecap(true);
            }}
          >
            年度回顾
          </button>
        )}
        {year !== 'Total' && hovered && (
          <Suspense fallback="loading...">
            <YearSVG className="my-4 h-4/6 w-4/6 border-0 p-0" />
          </Suspense>
        )}
        <hr color="red" />
      </div>
      {showRecap && (
        <YearSummaryModal
          year={year}
          runs={runs}
          onClose={() => setShowRecap(false)}
        />
      )}
    </>
  );
};

export default YearStat;
