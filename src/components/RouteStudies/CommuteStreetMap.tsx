import { useMemo, type ReactNode } from 'react';
import { Layer, Marker, Source } from 'react-map-gl/maplibre';
import RouteStudyMap, { studyBounds } from './RouteStudyMap';
import type {
  FeatureCollection,
  LineString,
  MultiLineString,
  Polygon,
} from 'geojson';
import streets from '@/static/campus-streets.json';
import { CAMPUSES, type CampusTrip } from '@/utils/campusCommute';

export interface CommuteMapTrace {
  trip: CampusTrip;
  color: string;
}

const campuses = Object.values(CAMPUSES);
const campusData: FeatureCollection<Polygon> = {
  type: 'FeatureCollection',
  features: campuses.map(({ boundary }) => ({
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [boundary] },
  })),
};

const localStreets: FeatureCollection<LineString> = {
  type: 'FeatureCollection',
  features: streets.map(({ points }) => ({
    type: 'Feature',
    properties: {},
    geometry: { type: 'LineString', coordinates: points },
  })),
};

const CommuteStreetMap = ({
  traces,
  fallback,
}: {
  traces: CommuteMapTrace[];
  fallback: ReactNode;
}) => {
  const bounds = useMemo(
    () =>
      studyBounds(
        campuses
          .flatMap(({ boundary }) => boundary)
          .concat(traces.flatMap(({ trip }) => trip.segments.flat()))
      ),
    [traces]
  );
  const routeData = useMemo<FeatureCollection<MultiLineString>>(
    () => ({
      type: 'FeatureCollection',
      features: traces.map(({ trip, color }) => ({
        type: 'Feature',
        properties: { color },
        geometry: { type: 'MultiLineString', coordinates: trip.segments },
      })),
    }),
    [traces]
  );

  return (
    <RouteStudyMap
      bounds={bounds}
      label="玉泉和紫金港通勤地图"
      fallback={fallback}
      localLayers={
        <Source
          id="campus-local-streets"
          type="geojson"
          data={localStreets}
          attribution='<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>'
        >
          <Layer
            id="campus-local-street-lines"
            type="line"
            paint={{ 'line-color': '#58687c', 'line-width': 1.8 }}
          />
        </Source>
      }
    >
      <Source id="campus-areas" type="geojson" data={campusData}>
        <Layer
          id="campus-area-fill"
          type="fill"
          paint={{ 'fill-color': '#67e8f9', 'fill-opacity': 0.09 }}
        />
        <Layer
          id="campus-area-border"
          type="line"
          paint={{
            'line-color': '#67e8f9',
            'line-width': 1.3,
            'line-opacity': 0.7,
          }}
        />
      </Source>
      <Source id="commute-route-traces" type="geojson" data={routeData}>
        <Layer
          id="commute-route-casing"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-color': '#111827',
            'line-width': 7,
            'line-opacity': 0.9,
          }}
        />
        <Layer
          id="commute-route-line"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': ['get', 'color'], 'line-width': 3.7 }}
        />
      </Source>
      {campuses.map(({ label, center }) => (
        <Marker
          key={label}
          longitude={center[0]}
          latitude={center[1]}
          anchor="bottom"
        >
          <span className="rounded border border-cyan-300/70 bg-slate-950 px-2 py-1 text-xs font-semibold text-white shadow">
            {label}
          </span>
        </Marker>
      ))}
    </RouteStudyMap>
  );
};

export default CommuteStreetMap;
