import { useEffect, useRef, useState, type ReactNode } from 'react';
import Map, { NavigationControl, type MapRef } from 'react-map-gl/maplibre';
import type { Coordinate } from '@/utils/utils';
import 'maplibre-gl/dist/maplibre-gl.css';

export type StudyBounds = [Coordinate, Coordinate];

export const studyBounds = (points: Iterable<Coordinate>): StudyBounds => {
  const southwest: Coordinate = [Infinity, Infinity];
  const northeast: Coordinate = [-Infinity, -Infinity];
  for (const [lon, lat] of points) {
    southwest[0] = Math.min(southwest[0], lon);
    southwest[1] = Math.min(southwest[1], lat);
    northeast[0] = Math.max(northeast[0], lon);
    northeast[1] = Math.max(northeast[1], lat);
  }
  return [southwest, northeast];
};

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

const fitOptions = { padding: 44, maxZoom: 16, duration: 0 };

const zoomForFollow = (map: MapRef, bounds: StudyBounds) => {
  const fitted = map.getMap().cameraForBounds(bounds, fitOptions)?.zoom;
  return Math.min(map.getMaxZoom(), (fitted ?? 16) + Math.log2(3));
};

const RouteStudyMap = ({
  bounds,
  label,
  children,
  fallback,
  localLayers,
  follow,
}: {
  bounds: StudyBounds;
  label: string;
  children: ReactNode;
  fallback: ReactNode;
  localLayers?: ReactNode;
  follow?: Coordinate;
}) => {
  const map = useRef<MapRef>(null);
  const [status, setStatus] = useState<
    'loading' | 'remote' | 'local' | 'unavailable'
  >('loading');
  const ready = status === 'remote' || status === 'local';
  const following = follow !== undefined;
  const [followZoom, setFollowZoom] = useState<number>();

  useEffect(() => {
    const current = map.current;
    if (!ready || !current) return;
    if (following) setFollowZoom(zoomForFollow(current, bounds));
    else current.fitBounds(bounds, fitOptions);
  }, [bounds, following, ready]);

  useEffect(() => {
    const current = map.current;
    if (!ready || !following || !current) return;

    const container = current.getContainer();
    const zoomAtCenter = (event: WheelEvent) => {
      event.preventDefault();
      const { deltaMode, deltaY } = event;
      const unit =
        deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 40
          : deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? container.clientHeight
            : 1;
      setFollowZoom((previous) =>
        Math.max(
          current.getMinZoom(),
          Math.min(
            current.getMaxZoom(),
            (previous ?? current.getZoom()) - (deltaY * unit) / 400
          )
        )
      );
    };

    container.addEventListener('wheel', zoomAtCenter, { passive: false });
    return () => container.removeEventListener('wheel', zoomAtCenter);
  }, [following, ready]);

  if (status === 'unavailable' || (status === 'local' && !localLayers))
    return fallback;

  return (
    <div className="relative min-w-0" role="region" aria-label={label}>
      <Map
        ref={map}
        mapStyle={
          status === 'local'
            ? localStyle
            : 'https://tiles.openfreemap.org/styles/dark'
        }
        initialViewState={{ bounds, fitBoundsOptions: fitOptions }}
        {...(follow && followZoom !== undefined
          ? { longitude: follow[0], latitude: follow[1], zoom: followZoom }
          : {})}
        style={{ width: '100%', height: 'clamp(320px, 48vh, 490px)' }}
        dragPan={!following}
        scrollZoom={!following}
        boxZoom={!following}
        doubleClickZoom={!following}
        keyboard={!following}
        touchZoomRotate={!following}
        dragRotate={false}
        touchPitch={false}
        onResize={() => {
          if (following && map.current && ready)
            setFollowZoom(zoomForFollow(map.current, bounds));
        }}
        onLoad={({ target }) => {
          if (target.getLayer('highway_name_other')) {
            target.setPaintProperty(
              'highway_name_other',
              'text-color',
              '#d1d9e1'
            );
            target.setPaintProperty(
              'highway_name_other',
              'text-halo-color',
              '#101519'
            );
          }
          setStatus((previous) => (previous === 'local' ? previous : 'remote'));
        }}
        onError={(event) => {
          if (!map.current || /webgl|context lost/i.test(event.error.message))
            setStatus('unavailable');
          else if (status === 'loading') setStatus('local');
        }}
      >
        {status === 'local' && localLayers}
        {children}
        {!following && (
          <NavigationControl position="top-right" showCompass={false} />
        )}
      </Map>
      {!following && (
        <button
          type="button"
          onClick={() => map.current?.fitBounds(bounds, fitOptions)}
          className="absolute left-2 top-2 rounded-md border border-slate-600 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
        >
          恢复地图视野
        </button>
      )}
      {status === 'local' && (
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

export default RouteStudyMap;
