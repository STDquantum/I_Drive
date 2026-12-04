import { Link } from 'react-router-dom';
import ActivityList from '@/components/ActivityList';

const HomePage = () => {
  return (
    <div>
      <div className="px-4 pt-4">
        <Link
          to="/route-studies"
          className="inline-block rounded border border-neutral-600 px-3 py-2 text-sm text-[#e0ed5e] hover:border-[#e0ed5e]"
        >
          轨迹分析
        </Link>
      </div>
      <ActivityList />
    </div>
  );
};

export default HomePage;
