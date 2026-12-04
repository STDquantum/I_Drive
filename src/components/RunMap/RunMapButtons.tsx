import useActivities from '@/hooks/useActivities';
import styles from './style.module.css';

const RunMapButtons = ({
  changeYear,
  thisYear,
}: {
  changeYear: (_year: string) => void;
  thisYear: string;
}) => {
  const { years } = useActivities();
  const yearsButtons = years.slice();
  yearsButtons.push('Total');

  return (
    <>
      <label className={styles.yearPicker}>
        年份
        <select
          value={thisYear}
          onChange={(event) => changeYear(event.target.value)}
        >
          {yearsButtons.map((year) => (
            <option key={year} value={year}>
              {year === 'Total' ? '全部年份' : year}
            </option>
          ))}
        </select>
      </label>
      <ul className={styles.buttons}>
        {yearsButtons.map((year) => (
          <li
            key={`${year}button`}
            className={
              styles.button + ` ${year === thisYear ? styles.selected : ''}`
            }
            onClick={() => {
              changeYear(year);
            }}
          >
            {year}
          </li>
        ))}
      </ul>
    </>
  );
};

export default RunMapButtons;
