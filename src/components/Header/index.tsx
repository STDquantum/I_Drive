import { Link, useLocation } from 'react-router-dom';
import useSiteMetadata from '@/hooks/useSiteMetadata';
import styles from './style.module.css';

const studyViews = [
  { id: 'commute', label: '玉泉 ↔ 紫金港' },
  { id: 'playback', label: '轨迹回放' },
];

const Header = () => {
  const { logo, navLinks, siteTitle } = useSiteMetadata();
  const { pathname, search } = useLocation();
  const pageTitle =
    pathname === '/'
      ? siteTitle
      : navLinks.find(({ url }) => url === pathname)?.name;
  const activeStudy =
    new URLSearchParams(search).get('view') === 'playback'
      ? 'playback'
      : 'commute';

  return (
    <header className={styles.header}>
      <div className={styles.identity}>
        <Link to="/" aria-label="主站首页">
          <img className={styles.logo} alt="" src={logo} />
        </Link>
        {pageTitle && <h1 className={styles.title}>{pageTitle}</h1>}
      </div>
      {pathname === '/route-studies' && (
        <nav className={styles.tabs} aria-label="轨迹分析视图">
          {studyViews.map(({ id, label }) => (
            <Link
              key={id}
              to={id === activeStudy && search ? search : `?view=${id}`}
              aria-current={activeStudy === id ? 'page' : undefined}
              className={styles.tab}
            >
              {label}
            </Link>
          ))}
        </nav>
      )}
      <nav className={styles.nav} aria-label="站内导航">
        {pathname !== '/' && (
          <Link to="/" className={styles.homeLink}>
            返回主站
          </Link>
        )}
        {navLinks
          .filter(({ url }) => url !== pathname)
          .map(({ name, url }) => (
            <Link key={url} to={url} className={styles.navLink}>
              {name}
            </Link>
          ))}
      </nav>
    </header>
  );
};

export default Header;
