import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Map, {
  Layer,
  Marker,
  NavigationControl,
  Source,
  type MapRef,
} from 'react-map-gl/maplibre';
import type {
  FeatureCollection,
  LineString,
  MultiLineString,
  Polygon,
} from 'geojson';
import streets from '@/static/campus-streets.json';
import { CAMPUSES, type CampusTrip } from '@/utils/campusCommute';
import type { Coordinate } from '@/utils/utils';
import 'maplibre-gl/dist/maplibre-gl.css';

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

const remoteStyle = 'https://tiles.openfreemap.org/styles/dark';
const localStyle = {
  version: 8 as const,
  sources: {},
  layers: [
    {
      id: 'background',
      type: 'background' as const,
      paint: { 'background-color': '#111827' },
    },
  ],
};

const fitOptions = { padding: 44, maxZoom: 14.5, duration: 0 };

const boundsFor = (traces: CommuteMapTrace[]) => {
  const southwest: Coordinate = [Infinity, Infinity];
  const northeast: Coordinate = [-Infinity, -Infinity];
  const extend = ([lon, lat]: Coordinate) => {
    southwest[0] = Math.min(southwest[0], lon);
    southwest[1] = Math.min(southwest[1], lat);
    northeast[0] = Math.max(northeast[0], lon);
    northeast[1] = Math.max(northeast[1], lat);
  };
  campuses.forEach(({ boundary }) => boundary.forEach(extend));
  traces.forEach(({ trip }) =>
    trip.segments.forEach((leg) => leg.forEach(extend))
  );
  return [southwest, northeast] satisfies [Coordinate, Coordinate];
};

const CommuteStreetMap = ({
  traces,
  fallback,
}: {
  traces: CommuteMapTrace[];
  fallback: ReactNode;
}) => {
  const map = useRef<MapRef>(null);
  const [styleStatus, setStyleStatus] = useState<
    'loading' | 'remote' | 'local' | 'unavailable'
  >('loading');
  const [mapReady, setMapReady] = useState(false);
  const bounds = useMemo(() => boundsFor(traces), [traces]);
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

  useEffect(() => {
    if (mapReady) map.current?.fitBounds(bounds, fitOptions);
  }, [bounds, mapReady]);

  if (styleStatus === 'unavailable') return fallback;

  return (
    <div
      className="relative min-w-0"
      role="region"
      aria-label="玉泉和紫金港通勤地图"
    >
      <Map
        ref={map}
        mapStyle={styleStatus === 'local' ? localStyle : remoteStyle}
        initialViewState={{ bounds, fitBoundsOptions: fitOptions }}
        style={{ width: '100%', height: 'clamp(320px, 48vh, 490px)' }}
        cooperativeGestures
        dragRotate={false}
        touchPitch={false}
        onLoad={() => {
          const baseMap = map.current?.getMap();
          if (baseMap?.getLayer('highway_name_other')) {
            baseMap.setPaintProperty(
              'highway_name_other',
              'text-color',
              '#d1d9e1'
            );
            baseMap.setPaintProperty(
              'highway_name_other',
              'text-halo-color',
              '#101519'
            );
          }
          setMapReady(true);
          setStyleStatus((status) => (status === 'local' ? status : 'remote'));
        }}
        onError={(event) => {
          if (!map.current) setStyleStatus('unavailable');
          else if (styleStatus === 'loading') setStyleStatus('local');
          else if (/webgl|context lost/i.test(event.error.message))
            setStyleStatus('unavailable');
        }}
      >
        {styleStatus === 'local' && (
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
        )}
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
        <NavigationControl position="top-right" showCompass={false} />
      </Map>
      <button
        type="button"
        onClick={() => map.current?.fitBounds(bounds, fitOptions)}
        className="absolute left-2 top-2 rounded-md border border-slate-600 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
      >
        恢复地图视野
      </button>
      {styleStatus === 'local' && (
        <span
          role="status"
          className="pointer-events-none absolute bottom-2 left-2 rounded bg-slate-950 px-2 py-1 text-xs text-slate-200"
        >
          本地街道简图
        </span>
      )}
    </div>
  );
};

export default CommuteStreetMap;
