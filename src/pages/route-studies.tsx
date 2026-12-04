import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Layout from '@/components/Layout';
import CommutePanel from '@/components/RouteStudies/CommutePanel';
import OverlapPanel from '@/components/RouteStudies/OverlapPanel';
import PlaybackPanel from '@/components/RouteStudies/PlaybackPanel';
import useActivities from '@/hooks/useActivities';
import {
  CAMPUS_RADIUS_OPTIONS,
  DEFAULT_CAMPUS_RADIUS,
  findCampusTrips,
  type CampusTrip,
} from '@/utils/campusCommute';

const views = [
  { id: 'overlap', label: '重合路段' },
  { id: 'commute', label: '玉泉 ↔ 紫金港' },
  { id: 'playback', label: '轨迹回放' },
] as const;

const RouteStudies = () => {
  const { activities } = useActivities();
  const [params, setParams] = useSearchParams();
  const active =
    views.find(({ id }) => id === params.get('view'))?.id ?? 'overlap';
  const activityId = params.get('activity');
  const tripId = params.get('trip');
  const requestedRadius = Number(params.get('radius'));
  const radius = CAMPUS_RADIUS_OPTIONS.includes(requestedRadius)
    ? requestedRadius
    : DEFAULT_CAMPUS_RADIUS;
  const selectedActivity = useMemo(
    () =>
      activityId
        ? activities.find((activity) => String(activity.run_id) === activityId)
        : undefined,
    [activities, activityId]
  );
  const selectedTrip = useMemo(
    () =>
      tripId && selectedActivity
        ? findCampusTrips([selectedActivity], radius).find(
            ({ id }) => id === tripId
          )
        : undefined,
    [radius, selectedActivity, tripId]
  );

  const openPlayback = (trip: CampusTrip, tripRadius: number) => {
    setParams({
      view: 'playback',
      activity: String(trip.activity.run_id),
      trip: trip.id,
      radius: String(tripRadius),
    });
  };

  return (
    <Layout>
      <main className="mx-auto w-full max-w-6xl text-neutral-200">
        <header className="border-b border-neutral-700 pb-5">
          <Link
            to="/summary"
            className="text-sm text-neutral-400 hover:text-neutral-100"
          >
            ← 活动统计
          </Link>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-neutral-100 sm:text-4xl">
            轨迹分析
          </h1>
          <nav aria-label="轨迹分析" className="mt-5 flex flex-wrap gap-2">
            {views.map(({ id, label }) => (
              <Link
                key={id}
                to={`?view=${id}`}
                aria-current={active === id ? 'page' : undefined}
                className="rounded-full border border-neutral-700 px-4 py-2 text-sm text-neutral-300 hover:border-neutral-400 aria-[current=page]:border-[#e0ed5e] aria-[current=page]:bg-[#e0ed5e] aria-[current=page]:text-neutral-950"
              >
                {label}
              </Link>
            ))}
          </nav>
        </header>
        <div className="pt-6">
          {active === 'overlap' && <OverlapPanel activities={activities} />}
          {active === 'commute' && (
            <CommutePanel activities={activities} onPlay={openPlayback} />
          )}
          {active === 'playback' && (
            <PlaybackPanel
              key={tripId ?? activityId ?? 'default'}
              activities={activities}
              selectedActivity={selectedActivity}
              selectedTrip={selectedTrip}
            />
          )}
        </div>
      </main>
    </Layout>
  );
};

export default RouteStudies;
