import styles from './DashboardLoading.module.scss'

export function DashboardLoading() {
  return (
    <div className={styles.loading} role="status" aria-live="polite" aria-label="数据加载中">
      <span className={styles.ring} aria-hidden="true" />
      <p className={styles.label}>数据加载中</p>
    </div>
  )
}
