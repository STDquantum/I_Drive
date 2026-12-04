import { useMemo, type ReactNode } from 'react';
import { Layer, Source } from 'react-map-gl/maplibre';
import type { FeatureCollection, LineString, Point } from 'geojson';
import { type PlaybackRoute, playbackFrame } from '@/utils/routePlayback';
import type { Coordinate } from '@/utils/utils';
import RouteStudyMap, { studyBounds } from './RouteStudyMap';

const PlaybackStreetMap = ({
  route,
  frame,
  references,
  fallback,
}: {
  route: PlaybackRoute;
  frame: ReturnType<typeof playbackFrame>;
  references: Coordinate[][];
  fallback: ReactNode;
}) => {
  const { bounds, baseline, endpoints } = useMemo(() => {
    const baseline: FeatureCollection<LineString> = {
      type: 'FeatureCollection',
      features: [
        ...references.map((coordinates) => ({
          type: 'Feature' as const,
          properties: { reference: true },
          geometry: { type: 'LineString' as const, coordinates },
        })),
        {
          type: 'Feature',
          properties: { reference: false },
          geometry: { type: 'LineString', coordinates: route.coordinates },
        },
      ],
    };
    const endpoints: FeatureCollection<Point> = {
      type: 'FeatureCollection',
      features: [route.coordinates[0], route.coordinates.at(-1)!].map(
        (coordinates, index) => ({
          type: 'Feature',
          properties: { color: index === 0 ? '#a3e635' : '#fb7185' },
          geometry: { type: 'Point', coordinates },
        })
      ),
    };
    return {
      bounds: studyBounds([...route.coordinates, ...references.flat()]),
      baseline,
      endpoints,
    };
  }, [references, route]);

  const visible =
    frame.completeVertices >= route.coordinates.length
      ? route.coordinates
      : [
          ...route.coordinates.slice(0, frame.completeVertices),
          frame.coordinate,
        ];
  // Update the highlighted geometry and the marker through one source and one frame.
  const played: FeatureCollection<LineString | Point> = {
    type: 'FeatureCollection',
    features: [
      ...(visible.length > 1
        ? [
            {
              type: 'Feature' as const,
              properties: {},
              geometry: { type: 'LineString' as const, coordinates: visible },
            },
          ]
        : []),
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: frame.coordinate },
      },
    ],
  };

  return (
    <RouteStudyMap bounds={bounds} label="轨迹回放地图" fallback={fallback}>
      <Source id="playback-outline" type="geojson" data={baseline}>
        <Layer
          id="playback-outline-line"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-color': ['case', ['get', 'reference'], '#7dd3fc', '#a8bacc'],
            'line-width': ['case', ['get', 'reference'], 2.5, 3.5],
            'line-opacity': ['case', ['get', 'reference'], 0.65, 0.85],
          }}
        />
      </Source>
      <Source id="playback-endpoints" type="geojson" data={endpoints}>
        <Layer
          id="playback-endpoint-dots"
          type="circle"
          paint={{
            'circle-color': ['get', 'color'],
            'circle-radius': 5,
            'circle-stroke-color': '#0f172a',
            'circle-stroke-width': 1.5,
          }}
        />
      </Source>
      <Source id="playback-progress" type="geojson" data={played}>
        <Layer
          id="playback-progress-line"
          type="line"
          filter={['==', '$type', 'LineString']}
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': '#d6e65d', 'line-width': 4 }}
        />
        <Layer
          id="playback-progress-dot"
          type="circle"
          filter={['==', '$type', 'Point']}
          paint={{
            'circle-radius': 6,
            'circle-color': '#fafafa',
            'circle-stroke-color': '#0f172a',
            'circle-stroke-width': 2,
          }}
        />
      </Source>
    </RouteStudyMap>
  );
};

export default PlaybackStreetMap;
