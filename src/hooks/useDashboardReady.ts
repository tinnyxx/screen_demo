import { useResolvedCommunityId } from '@/hooks/useActiveCommunity'
import {
  useDashboardCheckinSettled,
  useDashboardCheckinStats,
} from '@/hooks/useDashboardCheckinStats'
import { useLiveCommunityMocks } from '@/hooks/useLiveCommunityMocks'
import { useDeviceMetricsStore } from '@/stores/deviceMetricsStore'

/** 设备指标和打卡统计都完成首次请求后，才展示大屏数字 */
export function useDashboardReady(): boolean {
  const communityId = useResolvedCommunityId()
  useDashboardCheckinStats()
  useLiveCommunityMocks()
  const checkinSettled = useDashboardCheckinSettled()
  const metricsSettled = useDeviceMetricsStore(
    (state) => state.settled && state.communityId === communityId,
  )

  return Boolean(communityId) && checkinSettled && metricsSettled
}
