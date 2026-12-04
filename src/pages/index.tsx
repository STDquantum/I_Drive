import { useEffect, useMemo, useState } from 'react';
import React, { useReducer } from 'react';
import { Link, useHref, useSearchParams } from 'react-router-dom';
import { Analytics } from '@vercel/analytics/react';
import Layout from '@/components/Layout';
import LocationStat from '@/components/LocationStat';
import RunMap from '@/components/RunMap';
import RunTable from '@/components/RunTable';
import SVGStat from '@/components/SVGStat';
import YearsStat from '@/components/YearsStat';
import useActivities from '@/hooks/useActivities';
import { playbackHref } from '@/utils/routePlayback';
import {
  Activity,
  IViewState,
  filterAndSortRuns,
  filterCityRuns,
  filterMonthRuns,
  filterTitleRuns,
  filterYearRuns,
  geoJsonForRuns,
  getBoundsForGeoData,
  scrollToMap,
  sortDateFunc,
  titleForShow,
  RunIds,
} from '@/utils/utils';

const SHOW_LOCATION_STAT = 'SHOW_LOCATION_STAT';
const SHOW_YEARS_STAT = 'SHOW_YEARS_STAT';
const ALL_MONTHS = 'all';

const ActivityActions = ({ run }: { run: Activity }) => {
  const href = useHref(`/?activity=${run.run_id}`);
  const url = new URL(href, window.location.href).href;
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'manual'>(
    'idle'
  );

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('manual');
    }
  };

  return (
    <div className="my-2 flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="rounded bg-neutral-700 px-3 py-1 text-white"
        onClick={copyLink}
      >
        复制路线链接
      </button>
      {run.summary_polyline && (
        <Link
          to={playbackHref([run.run_id])}
          className="rounded bg-neutral-700 px-3 py-1 text-[#e0ed5e]"
        >
          回放这条轨迹
        </Link>
      )}
      {copyStatus === 'copied' && <span role="status">已复制</span>}
      {copyStatus === 'manual' && (
        <input
          aria-label="手动复制路线链接"
          className="min-w-0 flex-1 text-black"
          readOnly
          value={url}
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </div>
  );
};

const reducer = (state: any, action: { type: any }) => {
  switch (action.type) {
    case SHOW_LOCATION_STAT:
      return { showLocationStat: true };
    case SHOW_YEARS_STAT:
      return { showLocationStat: false };
    default:
      return state;
  }
};
const Index = () => {
  const { activities, thisYear } = useActivities();
  const [searchParams] = useSearchParams();
  const sharedRunId = searchParams.get('activity');
  const sharedRun = useMemo(
    () =>
      sharedRunId === null
        ? undefined
        : activities.find((run) => String(run.run_id) === sharedRunId),
    [activities, sharedRunId]
  );
  const [year, setYear] = useState(thisYear);
  const [month, setMonth] = useState(ALL_MONTHS);
  const [runIndex, setRunIndex] = useState(-1);
  const defaultRuns = useMemo(
    () => filterAndSortRuns(activities, thisYear, filterYearRuns, sortDateFunc),
    [activities, thisYear]
  );
  const [baseRuns, setBaseRuns] = useState(defaultRuns);
  const [runs, setActivity] = useState(baseRuns);
  const [selectedRunIds, setSelectedRunIds] = useState<RunIds>([]);
  const [focusedRuns, setFocusedRuns] = useState<Activity[]>([]);
  const [filterTitle, setFilterTitle] = useState('');
  const [showAllAfterFocus, setShowAllAfterFocus] = useState(false);
  const fullGeoData = useMemo(() => {
    if (focusedRuns.length) return geoJsonForRuns(focusedRuns);
    if (!selectedRunIds.length || showAllAfterFocus)
      return geoJsonForRuns(runs);
    const ids = new Set(selectedRunIds);
    return geoJsonForRuns(runs.filter((run) => ids.has(run.run_id)));
  }, [runs, selectedRunIds, focusedRuns, showAllAfterFocus]);
  const [visibleCount, setVisibleCount] = useState(Infinity);
  const geoData = useMemo(() => {
    if (
      focusedRuns.length ||
      showAllAfterFocus ||
      visibleCount >= fullGeoData.features.length
    ) {
      return fullGeoData;
    }
    return {
      ...fullGeoData,
      features: fullGeoData.features.slice(0, visibleCount),
    };
  }, [focusedRuns, fullGeoData, showAllAfterFocus, visibleCount]);
  const [mapSize, setMapSize] = useState({ width: 800, height: 600 });
  const bounds = useMemo(
    () => getBoundsForGeoData(fullGeoData, mapSize),
    [fullGeoData, mapSize]
  );
  const updateMapSize = (width: number, height: number) => {
    if (width <= 0 || height <= 0) return;
    setMapSize((current) =>
      current.width === width && current.height === height
        ? current
        : { width, height }
    );
  };
  const [viewState, setViewState] = useState<IViewState>(bounds);
  const title = focusedRuns.length ? titleForShow(focusedRuns[0]) : filterTitle;
  const shareableRun = focusedRuns.length === 1 ? focusedRuns[0] : undefined;

  useEffect(() => {
    const sharedYear = sharedRun?.start_date_local.slice(0, 4) ?? thisYear;
    const yearRuns =
      sharedYear === thisYear
        ? defaultRuns
        : filterAndSortRuns(
            activities,
            sharedYear,
            filterYearRuns,
            sortDateFunc
          );
    setYear(sharedYear);
    setMonth(ALL_MONTHS);
    setBaseRuns(yearRuns);
    setActivity(yearRuns);
    setSelectedRunIds([]);
    setShowAllAfterFocus(false);
    setFocusedRuns(sharedRun ? [sharedRun] : []);
    setRunIndex(sharedRun ? yearRuns.indexOf(sharedRun) : -1);
    setFilterTitle(sharedRun ? `${sharedYear} Year Running Heatmap` : '');
    if (sharedRun) scrollToMap();
  }, [activities, defaultRuns, sharedRun, sharedRunId, thisYear]);

  const changeByItem = (
    item: string,
    name: string,
    func: (_run: Activity, _value: string) => boolean
  ) => {
    if (name != 'Year') {
      setYear(thisYear);
    }
    setMonth(ALL_MONTHS);
    setSelectedRunIds([]);
    setShowAllAfterFocus(false);
    setFocusedRuns([]);
    const filteredRuns = filterAndSortRuns(
      activities,
      item,
      func,
      sortDateFunc
    );
    setBaseRuns(filteredRuns);
    setActivity(filteredRuns);
    setRunIndex(-1);
    setFilterTitle(`${item} ${name} Running Heatmap`);
  };

  const changeYear = (y: string) => {
    setYear(y);
    changeByItem(y, 'Year', filterYearRuns);
  };

  const changeMonth = (selectedMonth: string) => {
    if (year === 'Total') {
      return;
    }

    setMonth(selectedMonth);
    setSelectedRunIds([]);
    setShowAllAfterFocus(false);
    setFocusedRuns([]);
    const selectedRuns =
      selectedMonth === ALL_MONTHS
        ? baseRuns
        : baseRuns.filter((run) => filterMonthRuns(run, selectedMonth));
    setActivity(selectedRuns.slice().sort(sortDateFunc));
    setRunIndex(-1);
    setFilterTitle(
      selectedMonth === ALL_MONTHS
        ? `${year} Running Heatmap`
        : `${year}-${selectedMonth} Running Heatmap`
    );
  };

  const changeCity = (city: string) => {
    changeByItem(city, 'City', filterCityRuns);
  };

  const changeTitle = (title: string) => {
    changeByItem(title, 'Title', filterTitleRuns);
  };

  const changeSelectedRuns = (runIds: RunIds) => {
    setSelectedRunIds(runIds);
    setShowAllAfterFocus(false);
    setRunIndex(-1);
    setFocusedRuns([]);
    setFilterTitle(runIds.length ? `Selected ${runIds.length} Routes` : '');
  };

  const locateActivity = (runIds: RunIds) => {
    if (!runIds.length) {
      setFocusedRuns([]);
      setShowAllAfterFocus(true);
      const latest = runs.slice().sort(sortDateFunc)[0];
      if (latest) setFilterTitle(titleForShow(latest));
      return;
    }
    const ids = new Set(runIds);
    const matches = runs
      .filter((run) => ids.has(run.run_id))
      .sort(sortDateFunc);
    if (!matches.length) return;
    setFocusedRuns(matches);
    setFilterTitle(titleForShow(matches[0]));
  };

  useEffect(() => {
    setViewState(bounds);
  }, [bounds]);

  useEffect(() => {
    const total = fullGeoData.features.length;
    if (focusedRuns.length || showAllAfterFocus || total <= 1) {
      setVisibleCount(Infinity);
      return;
    }

    const started = performance.now();
    const duration = Math.min(total, 20) * 100;
    setVisibleCount(0);
    const timer = window.setInterval(() => {
      const count = Math.floor(
        ((performance.now() - started) / duration) * total
      );
      if (count >= total) window.clearInterval(timer);
      setVisibleCount(count >= total ? Infinity : count);
    }, 100);
    return () => window.clearInterval(timer);
  }, [focusedRuns, fullGeoData, showAllAfterFocus]);

  const handleSvgClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.tagName.toLowerCase() === 'path') {
      // Use querySelector to get the <desc> element and the <title> element.
      const descEl = target.querySelector('desc');
      if (descEl) {
        // If the runId exists in the <desc> element, it means that a running route has been clicked.
        const runId = Number(descEl.innerHTML);
        if (!runId) {
          return;
        }
        locateActivity([runId]);
        return;
      }

      const titleEl = target.querySelector('title');
      if (titleEl) {
        // If the runDate exists in the <title> element, it means that a date square has been clicked.
        const [runDate] = titleEl.innerHTML.match(/\d{4}-\d{1,2}-\d{1,2}/) || [
          `${+thisYear + 1}`,
        ];
        const runIDsOnDate = runs
          .filter((r) => r.start_date_local.slice(0, 10) === runDate)
          .map((r) => r.run_id);
        if (!runIDsOnDate.length) {
          return;
        }
        locateActivity(runIDsOnDate);
      }
    }
  };

  // 初始化 state 和 dispatch 函数
  const [state, dispatch] = useReducer(reducer, { showLocationStat: false });
  // 切换显示组件的函数
  const handleToggle = () => {
    if (state.showLocationStat) {
      dispatch({ type: SHOW_YEARS_STAT });
    } else {
      dispatch({ type: SHOW_LOCATION_STAT });
    }
  };
  const buttonStyle = {
    backgroundColor: '#595959', // 背景色
    color: 'rgb(224 237 94)', // 文字颜色
    border: 'none', // 去除边框
    borderRadius: '4px', // 圆角
    padding: '10px 20px', // 内边距
    fontSize: '16px', // 字体大小
    cursor: 'pointer', // 鼠标指针样式
    marginBottom: '20px', // 底部外边距
  };

  return (
    <Layout>
      <div className="w-full min-w-0 lg:w-1/3">
        <button onClick={handleToggle} style={buttonStyle}>
          {state.showLocationStat ? '切换至年份统计' : '切换至地点统计'}
        </button>
        {state.showLocationStat ? (
          <LocationStat
            changeYear={changeYear}
            changeCity={changeCity}
            changeTitle={changeTitle}
          />
        ) : (
          <YearsStat year={year} onClick={changeYear} />
        )}
      </div>
      <div
        id="route-map"
        className="mt-6 w-full min-w-0 scroll-mt-20 lg:mt-0 lg:w-2/3"
      >
        <RunMap
          title={title}
          viewState={viewState}
          geoData={geoData}
          setViewState={setViewState}
          onViewportResize={updateMapSize}
          changeYear={changeYear}
          thisYear={year}
          isYearlyView={!focusedRuns.length}
        />
        {sharedRunId !== null && !sharedRun && (
          <p role="status">找不到分享的路线。</p>
        )}
        {shareableRun && (
          <ActivityActions key={shareableRun.run_id} run={shareableRun} />
        )}
        {year === 'Total' ? (
          <div onClick={handleSvgClick}>
            <SVGStat />
          </div>
        ) : (
          <RunTable
            runs={runs}
            locateActivity={locateActivity}
            setActivity={(sortedRuns) => {
              setActivity(sortedRuns);
              setFocusedRuns([]);
              setShowAllAfterFocus(false);
            }}
            month={month}
            onMonthChange={changeMonth}
            selectedRunIds={selectedRunIds}
            onSelectionChange={changeSelectedRuns}
            runIndex={runIndex}
            setRunIndex={setRunIndex}
          />
        )}
      </div>
      {/* Enable Audiences in Vercel Analytics: https://vercel.com/docs/concepts/analytics/audiences/quickstart */}
      {import.meta.env.VERCEL && <Analytics />}
    </Layout>
  );
};

export default Index;
