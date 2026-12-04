import type { Activity } from './utils';

const assetUrl = (name: string) =>
  `${import.meta.env.BASE_URL}playback-timing/${name}.json`;
let index: Promise<Set<number>> | undefined;

const decodeTimeDeltas = (encoded: string) => {
  const times = [0];
  let elapsed = 0;
  let delta = 0;
  let multiplier = 1;
  for (const character of atob(encoded)) {
    const byte = character.charCodeAt(0);
    delta += (byte & 127) * multiplier;
    if (byte >= 128) {
      multiplier *= 128;
      if (!Number.isSafeInteger(multiplier)) return null;
      continue;
    }
    elapsed += delta;
    if (!Number.isSafeInteger(elapsed)) return null;
    times.push(elapsed);
    delta = 0;
    multiplier = 1;
  }
  return multiplier === 1 && elapsed > 0 ? times : null;
};

export const loadPlaybackTiming = async (
  activity: Activity,
  signal: AbortSignal
): Promise<number[] | null> => {
  if (!activity.summary_polyline || !globalThis.crypto?.subtle) return null;
  try {
    index ??= fetch(assetUrl('index'))
      .then(
        async (response) =>
          new Set<number>(response.ok ? await response.json() : [])
      )
      .catch(() => new Set<number>());
    if (!(await index).has(activity.run_id) || signal.aborted) return null;

    const response = await fetch(assetUrl(String(activity.run_id)), { signal });
    if (!response.ok) return null;
    const { geometry, deltas } = await response.json();
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(activity.summary_polyline)
    );
    const checksum = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0')
    ).join('');
    return geometry === checksum && typeof deltas === 'string'
      ? decodeTimeDeltas(deltas)
      : null;
  } catch {
    return null;
  }
};
