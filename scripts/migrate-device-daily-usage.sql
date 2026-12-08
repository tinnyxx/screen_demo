-- 设备按日升温使用次数。连续上报间隔不超过 60 秒计为同一次。
-- 在生产库执行一次。

CREATE TABLE IF NOT EXISTS device_daily_usage (
  id            SERIAL PRIMARY KEY,
  device_id     VARCHAR(128) NOT NULL,             -- 设备编号，如 STATION_006
  device_name   VARCHAR(128),                      -- 设备名，如 01号
  device_no     INTEGER,                           -- 设备序号，如 1
  onenet_name   VARCHAR(64) NOT NULL,              -- OneNET 编号，如 SZCR101
  usage_date    DATE NOT NULL,                     -- 上海时区日期
  usage_count   INTEGER NOT NULL DEFAULT 0,        -- 归并后的使用次数
  last_rise_at  TIMESTAMPTZ,                       -- 当日最后一条升温上报时间
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (device_id, usage_date)
);

CREATE INDEX IF NOT EXISTS idx_device_daily_usage_date
  ON device_daily_usage (usage_date);

GRANT SELECT, INSERT, UPDATE, DELETE ON device_daily_usage TO myapp;
GRANT USAGE, SELECT ON SEQUENCE device_daily_usage_id_seq TO myapp;
