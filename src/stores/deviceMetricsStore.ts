import { create } from 'zustand'
import { isCommunityId } from '@/config/communities'
import { communityMocks, type CommunityMockBundle } from '@/mock/communityMocks'
import { SCREEN_REFRESH_MS } from '@/config/screenRefresh'
import {
  applyDeviceMetrics,
  fetchDeviceMetrics,
  SHOW_OPS_TASKS,
  type DeviceMetricsResponse,
} from '@/services/deviceMetricsApi'
const HUARUN_DEVICE_ID = 'STATION_006'
const URINE_PER_CHECKIN_L = 0.08

interface DeviceMetricsState {
  communityId: string | null
  mocks: CommunityMockBundle | null
  /** 当前小区的首次请求已结束（成功或失败） */
  settled: boolean
  start: (communityId: string) => void
  stop: () => void
}

let timer: number | null = null
let activeCommunityId: string | null = null
let refCount = 0

/** 华润大屏只展示 01 号 STATION_006 */
function restrictDisplayedMetrics(
  communityId: string,
  metrics: DeviceMetricsResponse,
): DeviceMetricsResponse {
  if (communityId !== 'huarun') return metrics

  const devices = metrics.devices.filter((device) => device.id === HUARUN_DEVICE_ID)
  const deviceNos = new Set(devices.map((device) => device.deviceNo))
  const totalCheckins = devices.reduce((sum, device) => sum + device.totalCheckins, 0)
  const waterSaving = devices.reduce((sum, device) => sum + (device.waterout ?? 0), 0)

  return {
    ...metrics,
    devices,
    summary: {
      total: devices.length,
      online: devices.filter((device) => device.online).length,
      offline: devices.filter((device) => !device.online).length,
    },
    totals: {
      totalCheckins,
      urineLiters: Number((totalCheckins * URINE_PER_CHECKIN_L).toFixed(2)),
      waterSavingLiters: Number(waterSaving.toFixed(2)),
    },
    alarms: metrics.alarms.filter((alarm) => deviceNos.has(alarm.deviceNo)),
  }
}

/** mock / 接口失败时也隐藏运维任务，避免短暂露出假数据 */
function withoutOpsTasks(bundle: CommunityMockBundle): CommunityMockBundle {
  if (SHOW_OPS_TASKS) return bundle
  return {
    ...bundle,
    taskReminder: { ...bundle.taskReminder, items: [] },
    bottomStats: bundle.bottomStats.map((item) =>
      item.key === 'pending-events' ? { ...item, value: '0' } : item,
    ),
  }
}

async function loadMetrics(communityId: string) {
  const baseMocks = isCommunityId(communityId) ? communityMocks[communityId] : null
  if (!baseMocks) {
    if (activeCommunityId === communityId) {
      useDeviceMetricsStore.setState({
        mocks: null,
        communityId,
        settled: true,
      })
    }
    return
  }

  try {
    const metrics = restrictDisplayedMetrics(
      communityId,
      await fetchDeviceMetrics(communityId),
    )
    if (activeCommunityId === communityId) {
      useDeviceMetricsStore.setState({
        mocks: applyDeviceMetrics(baseMocks, metrics),
        communityId,
        settled: true,
      })
    }
  } catch (error) {
    console.error('获取设备运行指标失败', error)
    if (activeCommunityId === communityId) {
      useDeviceMetricsStore.setState({
        mocks: withoutOpsTasks(baseMocks),
        communityId,
        settled: true,
      })
    }
  }
}

export const useDeviceMetricsStore = create<DeviceMetricsState>((set) => ({
  communityId: null,
  mocks: null,
  settled: false,
  start: (communityId) => {
    refCount += 1

    if (activeCommunityId === communityId && timer !== null) {
      return
    }

    activeCommunityId = communityId
    set({ communityId, mocks: null, settled: false })
    void loadMetrics(communityId)

    if (timer !== null) {
      window.clearInterval(timer)
    }
    timer = window.setInterval(() => {
      if (activeCommunityId) void loadMetrics(activeCommunityId)
    }, SCREEN_REFRESH_MS)
  },
  stop: () => {
    refCount = Math.max(0, refCount - 1)
    if (refCount > 0) return

    if (timer !== null) {
      window.clearInterval(timer)
      timer = null
    }
    activeCommunityId = null
    set({ communityId: null, mocks: null, settled: false })
  },
}))
