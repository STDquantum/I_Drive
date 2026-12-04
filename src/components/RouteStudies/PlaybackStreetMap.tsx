import { useMemo, type ReactNode } from 'react';
import { Layer, Source } from 'react-map-gl/maplibre';
import type { FeatureCollection, MultiLineString, Point } from 'geojson';
import { type PlaybackRoute, playbackFrame } from '@/utils/routePlayback';
import RouteStudyMap, { studyBounds } from './RouteStudyMap';

const PlaybackStreetMap = ({
  route,
  frame,
  fallback,
}: {
  route: PlaybackRoute;
  frame: ReturnType<typeof playbackFrame>;
  fallback: ReactNode;
}) => {
  const { bounds, baseline, endpoints } = useMemo(() => {
    const segments = route.legs.map(({ coordinates }) => coordinates);
    const baseline: FeatureCollection<MultiLineString> = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'MultiLineString', coordinates: segments },
        },
      ],
    };
    const endpoints: FeatureCollection<Point> = {
      type: 'FeatureCollection',
      features: [segments[0][0], segments[segments.length - 1].at(-1)!].map(
        (coordinates, index) => ({
          type: 'Feature',
          properties: { color: index === 0 ? '#a3e635' : '#fb7185' },
          geometry: { type: 'Point', coordinates },
        })
      ),
    };
    return { bounds: studyBounds(segments.flat()), baseline, endpoints };
  }, [route]);

  const visible = route.legs
    .slice(0, frame.legIndex)
    .map(({ coordinates }) => coordinates);
  const current = route.legs[frame.legIndex].coordinates;
  if (frame.completeVertices >= current.length) visible.push(current);
  else if (frame.completeVertices > 0)
    visible.push([
      ...current.slice(0, frame.completeVertices),
      frame.coordinate,
    ]);
  // Update the highlighted geometry and the marker through one source and one frame.
  const played: FeatureCollection<MultiLineString | Point> = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'MultiLineString', coordinates: visible },
      },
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
            'line-color': '#94a3b8',
            'line-width': 3.5,
            'line-opacity': 0.75,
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
