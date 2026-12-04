import { useMemo } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import Layout from '@/components/Layout';
import CommutePanel from '@/components/RouteStudies/CommutePanel';
import PlaybackPanel from '@/components/RouteStudies/PlaybackPanel';
import useActivities from '@/hooks/useActivities';
import {
  campusScopeFromQuery,
  findCampusTrips,
  type CampusTrip,
} from '@/utils/campusCommute';

const views = [
  { id: 'commute', label: '玉泉 ↔ 紫金港' },
  { id: 'playback', label: '轨迹回放' },
] as const;

const RouteStudies = () => {
  const { activities } = useActivities();
  const [params, setParams] = useSearchParams();
  const view = params.get('view');
  const active = view === 'playback' ? 'playback' : 'commute';
  const activityId = params.get('activity');
  const tripId = params.get('trip');
  const buffer = params.get('buffer');
  const oldRadius = params.get('radius');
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
        ? findCampusTrips(
            [selectedActivity],
            campusScopeFromQuery(buffer, oldRadius)
          ).find(({ id }) => id === tripId)
        : undefined,
    [buffer, oldRadius, selectedActivity, tripId]
  );

  const openPlayback = (trip: CampusTrip, tripBuffer: number) => {
    setParams({
      view: 'playback',
      activity: String(trip.activity.run_id),
      trip: trip.id,
      buffer: String(tripBuffer),
    });
  };

  if (view === 'overlap') return <Navigate to="?view=commute" replace />;

  return (
    <Layout>
      <main className="mx-auto w-full max-w-6xl text-neutral-200">
        <header className="border-b border-neutral-700 pb-5">
          <nav aria-label="站内导航" className="flex flex-wrap gap-4 text-sm">
            <Link to="/" className="text-[#e0ed5e] hover:underline">
              ← 返回主站
            </Link>
            <Link
              to="/summary"
              className="text-neutral-400 hover:text-neutral-100"
            >
              活动统计
            </Link>
          </nav>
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
