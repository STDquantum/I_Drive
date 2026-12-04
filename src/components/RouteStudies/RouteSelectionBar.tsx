const RouteSelectionBar = ({
  count,
  onSelectAll,
  onClear,
}: {
  count: number;
  onSelectAll: () => void;
  onClear: () => void;
}) => (
  <div className="flex flex-wrap items-center gap-2 border-b border-slate-700 px-3 py-2 text-sm">
    <span role="status" className="mr-1 tabular-nums text-slate-200">
      已选 {count} 条
    </span>
    <button
      type="button"
      onClick={onSelectAll}
      className="rounded border border-slate-600 px-2 py-1 hover:border-slate-400"
    >
      全选当前列表
    </button>
    <button
      type="button"
      onClick={onClear}
      disabled={!count}
      className="rounded border border-slate-600 px-2 py-1 hover:border-slate-400 disabled:opacity-50"
    >
      清空选择
    </button>
  </div>
);

export default RouteSelectionBar;
