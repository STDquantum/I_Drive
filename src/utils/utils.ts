import * as mapboxPolyline from '@mapbox/polyline';
import gcoord from 'gcoord';
import { WebMercatorViewport } from 'viewport-mercator-project';
import { chinaGeojson, RPGeometry } from '@/static/run_countries';
import worldGeoJson from '@surbowl/world-geo-json-zh/world.zh.json';
import { chinaCities } from '@/static/city';
import { MAIN_COLOR, MUNICIPALITY_CITIES_ARR, NEED_FIX_MAP, RUN_TITLES, ACTIVITY_TYPES, RICH_TITLE, CYCLING_COLOR, HIKING_COLOR, WALKING_COLOR, SWIMMING_COLOR, RUN_COLOR, RUN_TRAIL_COLOR } from './const';
import { Feature, FeatureCollection, LineString } from 'geojson';

export type Coordinate = [number, number];

export type RunIds = Array<number> | [];

export interface Activity {
  run_id: number;
  name: string;
  distance: number;
  moving_time: string;
  type: string;
  subtype: string;
  start_date: string;
  start_date_local: string;
  location_country?: string | null;
  ending_point_pos?: string | null;
  summary_polyline?: string | null;
  average_heartrate?: number | null;
  elevation_gain: number | null;
  average_speed: number;
  streak: number;
}

const titleForShow = (run: Activity): string => {
  const date = run.start_date_local.slice(0, 11);
  const distance = (run.distance / 1000.0).toFixed(2);
  let name = 'Run';
  if (run.name.slice(0, 7) === 'Running') {
    name = 'run';
  }
  if (run.name) {
    name = run.name;
  }
  return `${name} ${date} ${distance} KM ${!run.summary_polyline ? '(No map data for this run)' : ''
    }`;
};

const formatSpeed = (d: number): string => {
  if (Number.isNaN(d)) return '0';
  const speed = d * 3.6; // 把 m/s 转换成 km/h
  return `${Math.round(speed)}`; // 四舍五入到整数
};

const convertMovingTime2Sec = (moving_time: string): number => {
  if (!moving_time) {
    return 0;
  }
  // moving_time : '2 days, 12:34:56' or '12:34:56';
  const splits = moving_time.split(', ');
  const days = splits.length == 2 ? parseInt(splits[0]) : 0;
  const time = splits.splice(-1)[0];
  const [hours, minutes, seconds] = time.split(':').map(Number);
  const totalSeconds = ((days * 24 + hours) * 60 + minutes) * 60 + seconds;
  return totalSeconds;
};

const formatRunTime = (moving_time: string): string => {
  const totalSeconds = convertMovingTime2Sec(moving_time);
  const seconds = totalSeconds % 60;
  const minutes = (totalSeconds - seconds) / 60;
  if (minutes === 0) {
    return seconds + 's';
  }
  return minutes + 'min';
};

// for scroll to the map
const scrollToMap = () => {
  document.getElementById('route-map')?.scrollIntoView({ block: 'start', inline: 'nearest' });
};

const extractCities = (str: string): string[] => {
  const locations = [];
  let match;
  const pattern = /([\u4e00-\u9fa5]{2,}(市|自治州|特别行政区|盟|地区))/g;
  while ((match = pattern.exec(str)) !== null) {
    locations.push(match[0]);
  }

  return locations;
};

const extractDistricts = (str: string): string[] => {
  const locations = [];
  let match;
  const pattern = /([\u4e00-\u9fa5]{2,}(区|县))/g;
  while ((match = pattern.exec(str)) !== null) {
    locations.push(match[0]);
  }

  return locations;
}

const extractCoordinate = (str: string): [number, number] | null => {
  const pattern = /'latitude': ([-]?\d+\.\d+).*?'longitude': ([-]?\d+\.\d+)/;
  const match = str.match(pattern);

  if (match) {
    const latitude = parseFloat(match[1]);
    const longitude = parseFloat(match[2]);
    return [longitude, latitude];
  }

  return null;
};

const cities = chinaCities.map((c) => c.name);
const locationCache = new Map<number, ReturnType<typeof locationForRun>>();
// what about oversea?
const locationForRun = (
  run: Activity
): {
  country: string;
  province: string;
  city: string;
  coordinate: [number, number] | null;
} => {
  if (locationCache.has(run.run_id)) {
    return locationCache.get(run.run_id)!;
  }
  let location = run.location_country;
  let [city, province, country] = ['', '', ''];
  let coordinate = null;
  if (location) {
    // Only for Chinese now
    // should filter 臺灣
    const cityMatch = extractCities(location);
    const provinceMatch = location.match(/[\u4e00-\u9fa5]{2,}(省|自治区)/);

    if (cityMatch) {
      city = cities.find((value) => cityMatch.includes(value)) as string;

      if (!city) {
        city = '';
      }
    }
    if (provinceMatch) {
      [province] = provinceMatch;
      // try to extract city coord from location_country info
      coordinate = extractCoordinate(location);
    }
    const l = location.split(',');
    // or to handle keep location format
    let countryMatch = l[l.length - 1].match(
      /[\u4e00-\u9fa5].*[\u4e00-\u9fa5]/
    );
    if (!countryMatch && l.length >= 3) {
      countryMatch = l[2].match(/[\u4e00-\u9fa5].*[\u4e00-\u9fa5]/);
    }
    if (countryMatch) {
      [country] = countryMatch;
    }
  }
  if (MUNICIPALITY_CITIES_ARR.includes(city)) {
    province = city;
    if (location) {
      const districtMatch = extractDistricts(location);
      if (districtMatch.length > 0) {
        city = districtMatch[districtMatch.length - 1];
      }
    }
  }

  const r = { country, province, city, coordinate };
  locationCache.set(run.run_id, r);
  return r;
};

const intComma = (x = '') => {
  if (x.toString().length <= 5) {
    return x;
  }
  return x.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};

const pathForRun = (run: Activity): Coordinate[] => {
  try {
    if (!run.summary_polyline) {
      return [];
    }
    const c = mapboxPolyline.decode(run.summary_polyline);
    // reverse lat long for mapbox
    c.forEach((arr) => {
      [arr[0], arr[1]] = !NEED_FIX_MAP
        ? [arr[1], arr[0]]
        : gcoord.transform([arr[1], arr[0]], gcoord.GCJ02, gcoord.WGS84);
    });
    // try to use location city coordinate instead , if runpath is incomplete
    if (c.length === 2 && String(c[0]) === String(c[1])) {
      const { coordinate } = locationForRun(run);
      if (coordinate?.[0] && coordinate?.[1]) {
        return [coordinate, coordinate];
      }
    }
    return c;
  } catch (err) {
    return [];
  }
};

const colorForRun = (run: Activity): string => {
  switch (run.type) {
    case 'Run': {
      if (run.subtype === 'trail') {
        return RUN_TRAIL_COLOR;
      } else if (run.subtype === 'generic') {
        return RUN_COLOR;
      }
      return RUN_COLOR;
    }
    case 'cycling':
      return CYCLING_COLOR;
    case 'hiking':
      return HIKING_COLOR;
    case 'walking':
      return WALKING_COLOR;
    case 'swimming':
      return SWIMMING_COLOR;
    default:
      return MAIN_COLOR;
  }
}

const routeFeatures = new WeakMap<Activity, Feature<LineString> | null>();

const geoJsonForRuns = (runs: Activity[]): FeatureCollection<LineString> => {
  const features: Feature<LineString>[] = [];
  for (const run of runs) {
    const cached = routeFeatures.get(run);
    if (cached !== undefined) {
      if (cached) features.push(cached);
      continue;
    }
    const points = pathForRun(run);
    if (points.length < 2) {
      routeFeatures.set(run, null);
      continue;
    }
    const feature: Feature<LineString> = {
      type: 'Feature',
      properties: { color: colorForRun(run) },
      geometry: {
        type: 'LineString',
        coordinates: points,
      },
    };
    routeFeatures.set(run, feature);
    features.push(feature);
  }
  return { type: 'FeatureCollection', features };
};

const geoJsonForMap = (): FeatureCollection<RPGeometry> => ({
  type: 'FeatureCollection',
  features: [...(worldGeoJson as FeatureCollection<RPGeometry>).features, ...chinaGeojson.features],
});

const getActivitySport = (act: Activity): string => {
  if (act.type === 'Run') {
    if (act.subtype === 'generic') {
      const runDistance = act.distance / 1000;
      if (runDistance > 20 && runDistance < 40) {
        return RUN_TITLES.HALF_MARATHON_RUN_TITLE;
      } else if (runDistance >= 40) {
        return RUN_TITLES.FULL_MARATHON_RUN_TITLE;
      }
      return ACTIVITY_TYPES.RUN_GENERIC_TITLE;
    }
    else if (act.subtype === 'trail') return ACTIVITY_TYPES.RUN_TRAIL_TITLE;
    else if (act.subtype === 'treadmill') return ACTIVITY_TYPES.RUN_TREADMILL_TITLE;
    else return ACTIVITY_TYPES.RUN_GENERIC_TITLE;
  }
  else if (act.type === 'hiking') {
    return ACTIVITY_TYPES.HIKING_TITLE;
  }
  else if (act.type === 'cycling') {
    return ACTIVITY_TYPES.CYCLING_TITLE;
  }
  else if (act.type === 'walking') {
    return ACTIVITY_TYPES.WALKING_TITLE;
  }
  // if act.type contains 'skiing'
  else if (act.type.includes('skiing')) {
    return ACTIVITY_TYPES.SKIING_TITLE;
  }
  return "";
}

const titleForRun = (run: Activity): string => {
  if (RICH_TITLE) {
    // 1. try to use user defined name
    if (run.name != '') {
      return run.name;
    }
    // 2. try to use location+type if the location is available, eg. 'Shanghai Run'
    const { city } = locationForRun(run);
    const activity_sport = getActivitySport(run);
    if (city && city.length > 0 && activity_sport.length > 0) {
      return `${city} ${activity_sport}`;
    }
  }
  // 3. use time+length if location or type is not available
  const runDistance = run.distance / 1000;
  const runHour = +run.start_date_local.slice(11, 13);
  const start_point = run.location_country;
  const end_point = run.ending_point_pos;
  function getPrefix(pos: string | null | undefined) {
    // 判断输入是否为字符串
    if (typeof pos !== 'string') {
      return '';
    }

    const elements = pos.split(',').map((s) => s.trim());
    if (!pos.endsWith('中国')) {
      if (elements.length > 4) {
        return elements[elements.length - 1] + elements[elements.length - 4] + elements[0];
      } else {
        return elements[0];
      }
    }

    const directCities = ['北京市', '上海市', '天津市', '重庆市'];
    let anchorIndex = -1;

    if (elements[0].includes('浙江大学') && elements[0].includes('校区')) {
      return elements[0];
    }
    for (let i = elements.length - 1; i >= 0; i--) {
      const element = elements[i];
      if (directCities.includes(element)) {
        anchorIndex = i;
        break;
      } else if (element.includes('省') || element.includes('自治区')) {
        // 昆明市不会被写出来，不知道什么情况
        if (element === '云南省' && (pos.includes('五华区, 云南省') || pos.includes('官渡区, 云南省'))) {
          elements[i] = '昆明市';
          anchorIndex = i;
          break;
        } else if (element === '湖南省' && (pos.includes('天心区, 湖南省') || pos.includes('芙蓉区, 湖南省'))) {
          elements[i] = '长沙市';
          anchorIndex = i;
          break
        }
        anchorIndex = i - 1; // 找到省或自治区时设置为前一个元素
        break;
      }
    }

    if (anchorIndex >= 1) {
      // 确保锚点及其前一个元素存在
      const ret = elements[anchorIndex] + elements[anchorIndex - 1];
      if (anchorIndex - 1 !== 0) {
        // 存在区以下的细分地址
        return ret + elements[0];
      } else {
        return ret; // 只保留到区
      }
    }

    return ''; // 如果没有找到符合条件的锚点
  }
  const start_prefix = getPrefix(start_point);
  const end_prefix = getPrefix(end_point);
  let prefix = '';
  if (start_prefix && end_prefix) {
    prefix =
      start_prefix === end_prefix
        ? start_prefix
        : `${start_prefix} → ${end_prefix}`;
  } else {
    prefix = start_prefix || end_prefix || '';
  }
  if (prefix !== '') {
    prefix += ' ';
  }
  if (runDistance >= 100) {
    return prefix + '长途奔波';
  }
  if (runDistance >= 30) {
    return prefix + '中长途旅程';
  }
  if (runHour >= 0 && runHour <= 10) {
    return prefix + '清晨';
  }
  if (runHour > 10 && runHour <= 14) {
    return prefix + '中午';
  }
  if (runHour > 14 && runHour <= 18) {
    return prefix + '下午';
  }
  if (runHour > 18 && runHour <= 21) {
    return prefix + '傍晚';
  }
  return prefix + '夜间';
};

export interface IViewState {
  longitude?: number;
  latitude?: number;
  zoom?: number;
}

const getBoundsForGeoData = (
  geoData: FeatureCollection<LineString>,
  { width, height }: { width: number; height: number }
): IViewState => {
  const { features } = geoData;
  let points: Coordinate[] = [];
  // find first have data
  for (const f of features) {
    if (f.geometry.coordinates.length) {
      points = f.geometry.coordinates as Coordinate[];
      break;
    }
  }
  if (points.length === 0) {
    return { longitude: 20, latitude: 20, zoom: 3 };
  }
  if (points.length === 2 && String(points[0]) === String(points[1])) {
    return { longitude: points[0][0], latitude: points[0][1], zoom: 9 };
  }
  // Calculate corner values of bounds
  const pointsLong = points.map((point) => point[0]) as number[];
  const pointsLat = points.map((point) => point[1]) as number[];
  const cornersLongLat: [Coordinate, Coordinate] = [
    [Math.min(...pointsLong), Math.min(...pointsLat)],
    [Math.max(...pointsLong), Math.max(...pointsLat)],
  ];
  const { longitude, latitude, zoom } = new WebMercatorViewport({
    width,
    height,
  }).fitBounds(cornersLongLat, { padding: Math.min(width, height) * 0.18 });
  return { longitude, latitude, zoom };
};

const filterYearRuns = (run: Activity, year: string) => {
  if (run && run.start_date_local) {
    return run.start_date_local.slice(0, 4) === year;
  }
  return false;
};

const filterMonthRuns = (run: Activity, month: string) => {
  if (run && run.start_date_local) {
    return run.start_date_local.slice(5, 7) === month;
  }
  return false;
};

const filterCityRuns = (run: Activity, city: string) => {
  if (run && run.location_country) {
    return run.location_country.includes(city);
  }
  return false;
};
const filterTitleRuns = (run: Activity, title: string) =>
  titleForRun(run) === title;

const filterAndSortRuns = (
  activities: Activity[],
  item: string,
  filterFunc: (_run: Activity, _bvalue: string) => boolean,
  sortFunc: (_a: Activity, _b: Activity) => number
) => {
  const s =
    item === 'Total'
      ? activities.slice()
      : activities.filter((run) => filterFunc(run, item));
  return s.sort(sortFunc);
};

const sortDateFunc = (a: Activity, b: Activity) => {
  return (
    new Date(b.start_date_local.replace(' ', 'T')).getTime() -
    new Date(a.start_date_local.replace(' ', 'T')).getTime()
  );
};
const sortDateFuncReverse = (a: Activity, b: Activity) => sortDateFunc(b, a);

export {
  titleForShow,
  formatSpeed,
  scrollToMap,
  locationForRun,
  intComma,
  pathForRun,
  geoJsonForRuns,
  geoJsonForMap,
  titleForRun,
  filterYearRuns,
  filterMonthRuns,
  filterCityRuns,
  filterTitleRuns,
  filterAndSortRuns,
  sortDateFunc,
  sortDateFuncReverse,
  getBoundsForGeoData,
  formatRunTime,
  convertMovingTime2Sec,
};
