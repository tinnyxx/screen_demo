import { useEffect, useState } from 'react'
import headTabImg from '@/assets/head-tab.png'
import locationIcon from '@/assets/location.png'
import { useActiveCommunity } from '@/hooks/useActiveCommunity'
import { HeaderRightBar } from './HeaderRightBar'
import styles from './Header.module.scss'

function formatDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatTime(date: Date) {
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')
  return `${hours} : ${minutes} : ${seconds}`
}

export function Header() {
  const community = useActiveCommunity()
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date())
    }, 1000)

    return () => window.clearInterval(timer)
  }, [])

  return (
    <header
      className={styles.header}
      style={{ backgroundImage: `url(${headTabImg})` }}
    >
      <div className={styles.projectInfo}>
        <img
          className={styles.projectIcon}
          src={locationIcon}
          alt=""
          aria-hidden="true"
        />
        <span className={styles.projectName}>
          项目名称: {community?.projectName ?? '—'}
        </span>
      </div>

      <div className={styles.titleClock}>
        <time className={styles.dateText} dateTime={formatDate(now)}>
          {formatDate(now)}
        </time>
        <time className={styles.timeText} dateTime={now.toISOString()}>
          {formatTime(now)}
        </time>
      </div>

      <div className={styles.titleBlock}>
        <h1 className={styles.titleMain}>瓴界·数据监测平台</h1>
        <p className={styles.titleSub}>FURRYZONE DATA MONITORING PLATFORM</p>
      </div>

      <HeaderRightBar />
    </header>
  )
}
