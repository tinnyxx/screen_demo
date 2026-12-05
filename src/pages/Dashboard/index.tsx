import { DashboardLoading } from '@/components/layout/DashboardLoading/DashboardLoading'
import { MapBackground } from '@/components/layout/MapBackground/MapBackground'
import { Header } from '@/components/layout/Header/Header'
import { LeftColumn } from '@/components/layout/LeftColumn/LeftColumn'
import { RightColumn } from '@/components/layout/RightColumn/RightColumn'
import { BottomStats } from '@/components/layout/BottomStats/BottomStats'
import { MapDeviceMarkers } from '@/components/map/MapDeviceMarkers/MapDeviceMarkers'
import { useDashboardReady } from '@/hooks/useDashboardReady'
import styles from './Dashboard.module.scss'

export function Dashboard() {
  const ready = useDashboardReady()

  return (
    <div className={styles.dashboard} aria-busy={!ready}>
      <MapBackground />

      <div className={`${styles.overlay}${ready ? '' : ` ${styles.overlayPending}`}`} aria-hidden={!ready}>
        <Header />
        <LeftColumn />
        <MapDeviceMarkers />
        <RightColumn />
        <BottomStats />
      </div>

      {!ready && <DashboardLoading />}
    </div>
  )
}

export default Dashboard
