"""Build elapsed-time profiles only for GPX paths that match published geometry."""

from base64 import b64encode
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
from xml.etree import ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "playback-timing"


def timestamp(value):
    date = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    if date.tzinfo is None:
        date = date.replace(tzinfo=timezone.utc)
    return round(date.timestamp() * 1000)


def gpx_samples(path):
    samples = []
    for _, point in ET.iterparse(path, events=("end",)):
        if point.tag.rsplit("}", 1)[-1] != "trkpt":
            continue
        time = point.find("{*}time")
        if time is None or not time.text:
            return []
        samples.append((float(point.attrib["lat"]), float(point.attrib["lon"]), timestamp(time.text)))
        point.clear()
    return samples


def decode_polyline(encoded):
    previous = [0, 0]
    index = 0
    while index < len(encoded):
        for axis in range(2):
            number, shift = 0, 0
            while True:
                digit = ord(encoded[index]) - 63
                index += 1
                number |= (digit & 31) << shift
                if digit < 32:
                    break
                shift += 5
            previous[axis] += ~(number >> 1) if number & 1 else number >> 1
        yield previous[0] / 1e5, previous[1] / 1e5


def matches(encoded, samples):
    points = list(decode_polyline(encoded))
    return len(points) == len(samples) and all(
        abs(lat - source_lat) <= 0.0000051 and abs(lon - source_lon) <= 0.0000051
        for (lat, lon), (source_lat, source_lon, _) in zip(points, samples)
    )


def encode_time_deltas(times):
    data = bytearray()
    for before, after in zip(times, times[1:]):
        delta = after - before
        while delta >= 128:
            data.append((delta & 127) | 128)
            delta >>= 7
        data.append(delta)
    return b64encode(data).decode("ascii")


def main():
    entries = json.loads((ROOT / "src/static/activities.json").read_text(encoding="utf-8"))
    by_start = {}
    for activity in entries:
        if activity.get("summary_polyline"):
            by_start.setdefault(timestamp(activity["start_date"]) // 1000, []).append(activity)

    OUTPUT.mkdir(parents=True, exist_ok=True)
    written = set()
    for path in sorted((ROOT / "GPX_OUT").glob("*.gpx")):
        try:
            samples = gpx_samples(path)
            if len(samples) < 2:
                continue
            times = [time for _, _, time in samples]
            if times[-1] <= times[0] or any(b < a for a, b in zip(times, times[1:])):
                continue

            for activity in by_start.get(times[0] // 1000, []):
                encoded = activity["summary_polyline"]
                run_id = activity["run_id"]
                if run_id in written or not matches(encoded, samples):
                    continue
                profile = {
                    "geometry": sha256(encoded.encode()).hexdigest(),
                    "deltas": encode_time_deltas(times),
                }
                (OUTPUT / f"{run_id}.json").write_text(
                    json.dumps(profile, separators=(",", ":")), encoding="utf-8"
                )
                written.add(run_id)
        except (ET.ParseError, IndexError, KeyError, OSError, ValueError) as error:
            print(f"Skipping {path.name}: {error}")

    (OUTPUT / "index.json").write_text(json.dumps(sorted(written)), encoding="utf-8")
    for path in OUTPUT.glob("*.json"):
        if path.stem.isascii() and path.stem.isdigit() and int(path.stem) not in written:
            path.unlink()
    print(f"Generated timing for {len(written)} activities.")


if __name__ == "__main__":
    main()
