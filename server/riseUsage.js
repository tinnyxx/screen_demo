import { sql } from './start.js'
import { queryDevicePropertyHistory } from './onenet.js'

/** 两条升温上报间隔不超过此时长，视为同一次温度变化 */
export const RISE_MERGE_GAP_MS = 60 * 1000

const HISTORY_PAGE_SIZE = 100
const SYNC_TTL_MS = 55 * 1000

/** 升温信号在 top 板的 data 属性上。与 deviceMetrics 的双板映射保持一致。 */
const RISE_ONENET_NAME = {
  STATION_001: 'SZGXY101',
  STATION_002: 'ESP32C3A1',
  STATION_006: 'SZCR101',
}

const DISPLAY_DEVICE_IDS = {
  huarun: ['STATION_006'],
}

const syncCache = new Map()

function resolveRiseOnenetName(deviceId, fallbackName) {
  return RISE_ONENET_NAME[deviceId] || String(fallbackName ?? '').trim() || null
}

function deviceNoOf(deviceId, index) {
  if (deviceId === 'STATION_001' || deviceId === 'STATION_006') return 1
  if (deviceId === 'STATION_002') return 2
  return index + 1
}

function isRiseValue(value) {
  const text = String(value ?? '').trim().toLowerCase()
  return text === 'rise detected' || text === '升温'
}

function shanghaiParts(ms) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms))
  const get = (type) => parts.find((part) => part.type === type)?.value ?? ''
  let hour = Number(get('hour'))
  if (hour === 24) hour = 0
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    hour,
  }
}

function dayStartMs(dateText) {
  return new Date(`${dateText}T00:00:00+08:00`).getTime()
}

function emptyHourly() {
  return Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }))
}

/** 已按时间升序。间隔大于 RISE_MERGE_GAP_MS 则新开一次。 */
export function clusterRiseTimes(times, gapMs = RISE_MERGE_GAP_MS) {
  const sessions = []
  for (const time of times) {
    const last = sessions[sessions.length - 1]
    if (!last || time - last.endMs > gapMs) {
      sessions.push({ startMs: time, endMs: time })
    } else {
      last.endMs = time
    }
  }
  return sessions
}

async function getShanghaiDayTexts() {
  const [row] = await sql`
    SELECT
      (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date::text AS today,
      ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date - 1)::text AS yesterday
  `
  return row
}

async function loadDevices(communityId) {
  const rows = communityId
    ? await sql`
        SELECT d.id, d.name, d.onenet_device_name
        FROM pet_devices d
        WHERE d.community_id::text IN (
          SELECT c.id::text FROM communities c WHERE c.code = ${communityId}
        )
          AND COALESCE(d.is_active, TRUE) = TRUE
        ORDER BY d.id
      `
    : await sql`
        SELECT d.id, d.name, d.onenet_device_name
        FROM pet_devices d
        WHERE COALESCE(d.is_active, TRUE) = TRUE
        ORDER BY d.id
      `

  const allow = communityId ? DISPLAY_DEVICE_IDS[communityId] : null
  const visible = allow
    ? rows.filter((row) => allow.includes(String(row.id)))
    : rows

  return visible
    .map((row, index) => {
      const id = String(row.id)
      return {
        id,
        name: row.name || id,
        deviceNo: deviceNoOf(id, index),
        onenetName: resolveRiseOnenetName(id, row.onenet_device_name),
      }
    })
    .filter((device) => device.onenetName)
}

async function fetchRiseTimes(onenetName, startMs, endMs) {
  const times = []
  for (let offset = 0; offset < 5000; offset += HISTORY_PAGE_SIZE) {
    const page = await queryDevicePropertyHistory(onenetName, {
      identifier: 'data',
      startTime: startMs,
      endTime: endMs,
      sort: 1,
      offset,
      limit: HISTORY_PAGE_SIZE,
    })
    for (const row of page) {
      const time = Number(row?.time)
      if (!Number.isFinite(time) || !isRiseValue(row?.value)) continue
      times.push(time)
    }
    if (page.length < HISTORY_PAGE_SIZE) break
  }
  times.sort((a, b) => a - b)
  return times
}

function isMissingTable(error) {
  return error?.code === '42P01'
}

async function upsertDailyUsage(device, dateText, sessions) {
  const lastRiseAt = sessions.length
    ? new Date(sessions[sessions.length - 1].endMs)
    : null
  await sql`
    INSERT INTO device_daily_usage (
      device_id, device_name, device_no, onenet_name,
      usage_date, usage_count, last_rise_at, updated_at
    ) VALUES (
      ${device.id},
      ${device.name},
      ${device.deviceNo},
      ${device.onenetName},
      ${dateText}::date,
      ${sessions.length},
      ${lastRiseAt},
      CURRENT_TIMESTAMP
    )
    ON CONFLICT (device_id, usage_date) DO UPDATE SET
      device_name = EXCLUDED.device_name,
      device_no = EXCLUDED.device_no,
      onenet_name = EXCLUDED.onenet_name,
      usage_count = EXCLUDED.usage_count,
      last_rise_at = EXCLUDED.last_rise_at,
      updated_at = CURRENT_TIMESTAMP
  `
}

function addSessionsToHourly(hourly, sessions, dateText) {
  for (const session of sessions) {
    const parts = shanghaiParts(session.startMs)
    if (parts.date !== dateText) continue
    hourly[parts.hour].count += 1
  }
}

async function readStoredUsage(deviceIds, today, yesterday) {
  if (deviceIds.length === 0) {
    return {
      ok: true,
      todayTotal: 0,
      yesterdayTotal: 0,
      todayHourly: emptyHourly(),
      yesterdayHourly: emptyHourly(),
      byDevice: new Map(),
    }
  }

  const rows = await sql`
    SELECT device_id, usage_date::text AS usage_date, usage_count
    FROM device_daily_usage
    WHERE device_id IN ${sql(deviceIds)}
      AND usage_date IN (${today}::date, ${yesterday}::date)
  `

  const byDevice = new Map()
  let todayTotal = 0
  let yesterdayTotal = 0
  for (const row of rows) {
    const count = Number(row.usage_count) || 0
    if (row.usage_date === today) {
      todayTotal += count
      byDevice.set(String(row.device_id), count)
    } else if (row.usage_date === yesterday) {
      yesterdayTotal += count
    }
  }

  return { todayTotal, yesterdayTotal, byDevice }
}

async function doSync(communityId) {
  const dates = await getShanghaiDayTexts()
  const devices = await loadDevices(communityId)
  const startMs = dayStartMs(dates.yesterday)
  const endMs = Date.now()
  const todayHourly = emptyHourly()
  const yesterdayHourly = emptyHourly()
  let updated = 0

  for (const device of devices) {
    let times
    try {
      times = await fetchRiseTimes(device.onenetName, startMs, endMs)
    } catch (error) {
      console.warn(`升温历史上报查询失败 (${device.onenetName}):`, error.message)
      continue
    }

    const todaySessions = clusterRiseTimes(
      times.filter((time) => shanghaiParts(time).date === dates.today),
    )
    const yesterdaySessions = clusterRiseTimes(
      times.filter((time) => shanghaiParts(time).date === dates.yesterday),
    )

    try {
      await upsertDailyUsage(device, dates.today, todaySessions)
      await upsertDailyUsage(device, dates.yesterday, yesterdaySessions)
    } catch (error) {
      if (isMissingTable(error)) {
        console.warn('device_daily_usage 未建表，今日使用次数仍按打卡记录')
        return { ok: false }
      }
      throw error
    }

    addSessionsToHourly(todayHourly, todaySessions, dates.today)
    addSessionsToHourly(yesterdayHourly, yesterdaySessions, dates.yesterday)
    updated += 1
  }

  if (devices.length > 0 && updated === 0) {
    return { ok: false }
  }

  const stored = await readStoredUsage(
    devices.map((device) => device.id),
    dates.today,
    dates.yesterday,
  )

  return {
    ok: true,
    todayTotal: stored.todayTotal,
    yesterdayTotal: stored.yesterdayTotal,
    todayHourly,
    yesterdayHourly,
    byDevice: stored.byDevice,
  }
}

/** 拉取升温上报、按 60 秒归并，并写入 device_daily_usage。55 秒内重复调用复用同一次结果。 */
export function syncCommunityRiseUsage(communityId = null) {
  const key = communityId ?? '__all__'
  const cached = syncCache.get(key)
  if (cached && Date.now() - cached.at < SYNC_TTL_MS) {
    return cached.promise
  }

  const promise = doSync(communityId)
    .then((result) => {
      if (!result?.ok) syncCache.delete(key)
      return result
    })
    .catch((error) => {
      syncCache.delete(key)
      throw error
    })
  syncCache.set(key, { at: Date.now(), promise })
  return promise
}
