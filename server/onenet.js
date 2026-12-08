import crypto from 'crypto'
import https from 'https'

const API_HOST = 'iot-api.heclouds.com'

const DEVICE_STATUS_MAP = {
  0: 'offline',
  1: 'online',
  2: 'inactive',
}

function getConfig() {
  return {
    productId: process.env.ONENET_PRODUCT_ID || 'gnBasS21dz',
    productAccessKey:
      process.env.ONENET_PRODUCT_ACCESS_KEY ||
      'QZVR9bdrl2HP2anzK8W/7zWbH13D84uF14ndo/eLsdM=',
  }
}

function generateAuthorization(method, res, accessKey, expireSeconds = 3600) {
  const version = '2022-05-01'
  const et = Math.ceil(Date.now() / 1000) + expireSeconds
  const base64Key = Buffer.from(accessKey, 'base64')
  const stringForSignature = `${et}\n${method}\n${res}\n${version}`
  const sign = encodeURIComponent(
    crypto.createHmac(method, base64Key).update(stringForSignature).digest('base64'),
  )

  return `version=${version}&res=${encodeURIComponent(res)}&et=${et}&method=${method}&sign=${sign}`
}

function buildAuthHeader(productId, productAccessKey) {
  return generateAuthorization('sha1', `products/${productId}`, productAccessKey)
}

function postJson(path, body, authorization) {
  const payload = JSON.stringify(body)

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: API_HOST,
        path,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          authorization,
        },
      },
      (res) => {
        let data = ''
        res.on('data', (chunk) => {
          data += chunk
        })
        res.on('end', () => {
          try {
            resolve(JSON.parse(data))
          } catch {
            reject(new Error(`OneNET 响应解析失败: ${data}`))
          }
        })
      },
    )

    req.on('error', reject)
    req.write(payload)
    req.end()
  })
}

function getJson(path, query, authorization) {
  const queryStr = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&')

  const fullPath = queryStr ? `${path}?${queryStr}` : path

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: API_HOST,
        path: fullPath,
        method: 'GET',
        headers: { authorization },
      },
      (res) => {
        let data = ''
        res.on('data', (chunk) => {
          data += chunk
        })
        res.on('end', () => {
          try {
            resolve(JSON.parse(data))
          } catch {
            reject(new Error(`OneNET 响应解析失败: ${data}`))
          }
        })
      },
    )

    req.on('error', reject)
    req.end()
  })
}

async function queryDeviceListPage({ productId, productAccessKey, offset = 0, limit = 100 }) {
  const result = await getJson(
    '/device/list',
    {
      product_id: productId,
      offset,
      limit,
    },
    buildAuthHeader(productId, productAccessKey),
  )

  if (result.code !== 0) {
    const message = result.msg || 'OneNET 设备列表查询失败'
    const error = new Error(message)
    error.code = result.code
    throw error
  }

  return result.data
}

/** 兼容 data 为数组（[{identifier, value}]）或对象（identifier→value）两种返回 */
function toPropertyMap(data) {
  if (Array.isArray(data)) {
    const map = {}
    for (const item of data) {
      if (item && item.identifier !== undefined) {
        map[item.identifier] = item.value
      }
    }
    return map
  }
  return data && typeof data === 'object' ? data : {}
}

/**
 * 查询设备物模型属性（identifier → value）。
 * 先批量查；平台批量校验失败（如某属性设备未实现）时降级为逐个查询。
 */
export async function queryDeviceProperties(deviceName, identifiers) {
  const { productId, productAccessKey } = getConfig()
  const authorization = buildAuthHeader(productId, productAccessKey)

  const batchResult = await postJson(
    '/thingmodel/query-device-property-detail',
    { product_id: productId, device_name: deviceName, params: identifiers },
    authorization,
  )

  if (batchResult.code === 0) {
    return toPropertyMap(batchResult.data)
  }

  const parsed = {}
  for (const identifier of identifiers) {
    try {
      const singleResult = await postJson(
        '/thingmodel/query-device-property-detail',
        { product_id: productId, device_name: deviceName, params: [identifier] },
        authorization,
      )
      if (singleResult.code === 0) {
        parsed[identifier] = toPropertyMap(singleResult.data)[identifier]
      }
    } catch (error) {
      console.warn(`OneNET 属性 ${identifier} 查询失败 (${deviceName}):`, error.message)
    }
  }
  return parsed
}

function parseReportedPropertyValue(raw) {
  if (typeof raw !== 'string') return raw
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

/**
 * 平台上最近一次上报的属性，不向设备下发读取命令。
 * query-device-property-detail 在设备未订阅时会失败（dev not subscribed），
 * 土壤湿度、超声距离仍以这里的上报值为准。
 */
export async function queryLatestDeviceProperties(deviceName, identifiers) {
  const { productId, productAccessKey } = getConfig()
  const result = await getJson(
    '/thingmodel/query-device-property',
    { product_id: productId, device_name: deviceName },
    buildAuthHeader(productId, productAccessKey),
  )

  if (result.code !== 0) {
    const error = new Error(result.msg || 'OneNET 最新属性查询失败')
    error.code = result.code
    throw error
  }

  const list = Array.isArray(result.data) ? result.data : result.data?.list ?? []
  const wanted = new Set(identifiers)
  const parsed = {}

  for (const item of list) {
    if (!item?.identifier || !wanted.has(item.identifier)) continue
    if (item.value === undefined || item.value === null || item.value === '') continue
    parsed[item.identifier] = parseReportedPropertyValue(item.value)
  }

  return parsed
}

/** 设备属性历史上报。identifier=data 时 value 为 rise detected 即一次升温上报。 */
export async function queryDevicePropertyHistory(
  deviceName,
  { identifier, startTime, endTime, sort = 1, offset = 0, limit = 100 } = {},
) {
  const { productId, productAccessKey } = getConfig()
  const result = await getJson(
    '/thingmodel/query-device-property-history',
    {
      product_id: productId,
      device_name: deviceName,
      identifier,
      start_time: startTime,
      end_time: endTime,
      sort,
      offset,
      limit,
    },
    buildAuthHeader(productId, productAccessKey),
  )

  if (result.code !== 0) {
    const error = new Error(result.msg || 'OneNET 属性历史查询失败')
    error.code = result.code
    throw error
  }

  if (Array.isArray(result.data?.list)) return result.data.list
  if (Array.isArray(result.data)) return result.data
  return []
}

/**
 * 查询设备事件记录。warn 事件由业务层持久化，避免 OneNET 查询窗口外丢失。
 */
export async function queryDeviceEventLogs(
  deviceName,
  { identifier = 'warn', startTime, endTime = Date.now(), offset = 0, limit = 100 } = {},
) {
  const { productId, productAccessKey } = getConfig()
  const result = await getJson(
    '/device/event-log',
    {
      product_id: productId,
      device_name: deviceName,
      start_time: startTime,
      end_time: endTime,
      identifier,
      offset,
      limit,
    },
    buildAuthHeader(productId, productAccessKey),
  )

  if (result.code !== 0) {
    const error = new Error(result.msg || 'OneNET 设备事件查询失败')
    error.code = result.code
    throw error
  }

  return Array.isArray(result.data?.list) ? result.data.list : []
}

/** OneNET 事件：总范围 ≤30 天，单次窗口 ≤7 天；分段 + 翻页拉取全部 warn */
const EVENT_MAX_LOOKBACK_MS = 30 * 24 * 60 * 60 * 1000
const EVENT_MAX_WINDOW_MS = 7 * 24 * 60 * 60 * 1000
const EVENT_TIME_SAFETY_MS = 60 * 1000

function getEventQueryStartTime(endTime = Date.now()) {
  return endTime - EVENT_MAX_LOOKBACK_MS + EVENT_TIME_SAFETY_MS
}

export async function queryAllDeviceEventLogs(
  deviceName,
  { identifier = 'warn', pageSize = 100, endTime = Date.now() } = {},
) {
  const earliestTime = getEventQueryStartTime(endTime)
  const windowMs = EVENT_MAX_WINDOW_MS - EVENT_TIME_SAFETY_MS
  const allEvents = []
  let windowStart = earliestTime

  while (windowStart < endTime) {
    const windowEnd = Math.min(windowStart + windowMs, endTime)
    let offset = 0

    while (true) {
      const page = await queryDeviceEventLogs(deviceName, {
        identifier,
        startTime: windowStart,
        endTime: windowEnd,
        offset,
        limit: pageSize,
      })

      if (page.length === 0) break

      allEvents.push(...page)
      if (page.length < pageSize) break
      offset += pageSize
    }

    windowStart = windowEnd + 1
  }

  allEvents.sort((a, b) => Number(b.time ?? 0) - Number(a.time ?? 0))
  return allEvents
}

export async function getAllDeviceStatuses() {
  const { productId, productAccessKey } = getConfig()
  const allDevices = []
  let offset = 0
  const pageSize = 100

  while (true) {
    const page = await queryDeviceListPage({
      productId,
      productAccessKey,
      offset,
      limit: pageSize,
    })

    if (!page || !Array.isArray(page.list)) break

    allDevices.push(...page.list)
    if (page.list.length < pageSize) break
    offset += pageSize
  }

  const devices = allDevices.map((device) => {
    const status = Number(device.status)
    return {
      did: device.did,
      name: device.name,
      status,
      statusKey: DEVICE_STATUS_MAP[status] ?? 'unknown',
      lastTime: device.last_time || device.last_connect_time || null,
    }
  })

  const summary = {
    total: devices.length,
    online: devices.filter((device) => device.status === 1).length,
    offline: devices.filter((device) => device.status === 0).length,
    inactive: devices.filter((device) => device.status === 2).length,
  }

  return { productId, devices, summary }
}
