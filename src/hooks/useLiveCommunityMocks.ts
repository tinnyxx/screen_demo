import { useEffect } from 'react'
import { useResolvedCommunityId } from '@/hooks/useActiveCommunity'
import type { CommunityMockBundle } from '@/mock/communityMocks'
import { useDeviceMetricsStore } from '@/stores/deviceMetricsStore'

export function useLiveCommunityMocks(): CommunityMockBundle | null {
  const communityId = useResolvedCommunityId()
  const mocks = useDeviceMetricsStore((state) => state.mocks)
  const settled = useDeviceMetricsStore((state) => state.settled)
  const start = useDeviceMetricsStore((state) => state.start)
  const stop = useDeviceMetricsStore((state) => state.stop)
  const storeCommunityId = useDeviceMetricsStore((state) => state.communityId)

  useEffect(() => {
    if (!communityId) {
      stop()
      return
    }

    start(communityId)
    return () => {
      stop()
    }
  }, [communityId, start, stop])

  if (!communityId || storeCommunityId !== communityId || !settled) return null
  return mocks
}
