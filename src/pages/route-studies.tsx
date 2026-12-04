import { useMemo } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import CommutePanel from '@/components/RouteStudies/CommutePanel';
import PlaybackPanel from '@/components/RouteStudies/PlaybackPanel';
import useActivities from '@/hooks/useActivities';
import {
  campusScopeFromQuery,
  findCampusTrips,
  type CampusTrip,
} from '@/utils/campusCommute';

const RouteStudies = () => {
  const { activities } = useActivities();
  const [params, setParams] = useSearchParams();
  const view = params.get('view');
  const active = view === 'playback' ? 'playback' : 'commute';
  const tripId = params.get('trip');
  const buffer = params.get('buffer');
  const oldRadius = params.get('radius');
  const selectedActivities = useMemo(() => {
    const ids = new Set(params.getAll('activity'));
    return ids.size
      ? activities.filter((activity) => ids.has(String(activity.run_id)))
      : [];
  }, [activities, params]);
  const selectedActivity =
    selectedActivities.length === 1 ? selectedActivities[0] : undefined;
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
    <main className="mx-auto w-full max-w-6xl text-neutral-200">
      {active === 'commute' && (
        <CommutePanel activities={activities} onPlay={openPlayback} />
      )}
      {active === 'playback' && (
        <PlaybackPanel
          key={tripId ?? params.getAll('activity').join(',')}
          activities={activities}
          selectedActivities={selectedActivities}
          selectedTrip={selectedTrip}
        />
      )}
    </main>
  );
};

export default RouteStudies;
