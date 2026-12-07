import grassProtectIcon from '@/assets/grass_protect.png'
import reportTemplate from '@/assets/report.png'
import {
  formatReportNumber,
  formatReportSubtitle,
  getMonthlyReportItem,
  monthlyReportImageSections,
  monthlyReportMock,
  type MonthlyReportData,
} from '@/mock/monthlyReport'

const FONT_FAMILY = '"Microsoft YaHei", "PingFang SC", sans-serif'

const REPORT_LAYOUT = {
  subtitleFontSize: 42,
  subtitleLetterSpacing: 10,
  subtitleBaseY: 0.395,
  subtitleOffsetY: 280,
  subtitleOffsetX: 210,
  sectionStartBaseY: 0.465,
  sectionOffsetY: 175,
  sectionGapRatio: 0.105,
  sectionGapReduce: 43,
  sectionBaseX: 0.37,
  sectionOffsetX: 95,
  valueFontSize: 100,
  unitFontSizeReduce: 10,
  labelFontSize: 52,
  labelColor: '#888888',
  valueDescGap: 20,
  footerFontSize: 30,
  footerLineSpacing: 60,
  footerColor: '#888888',
  footerOffsetFromBottom: 140,
  /** 拾便盒清理下方虚线，相对海报高度（模板 1550×3940 上约为 y=3360） */
  bagDividerRatio: 0.853,
  capsuleWidthRatio: 0.78,
  capsuleHeight: 118,
  capsuleGapBelowDivider: 52,
  capsuleGapAboveFooter: 48,
  capsuleBorder: '#E4C28A',
  capsuleText: '#5C3B24',
  capsuleNumber: '#CF6A0F',
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Failed to load report template image'))
    image.src = src
  })
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

function drawSectionValue(
  ctx: CanvasRenderingContext2D,
  textX: number,
  sectionY: number,
  value: number,
  unit: string,
  decimals: number,
) {
  const numberText = formatReportNumber(value, decimals)
  const unitFontSize = REPORT_LAYOUT.valueFontSize - REPORT_LAYOUT.unitFontSizeReduce

  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#b46100'

  ctx.font = `bold ${REPORT_LAYOUT.valueFontSize}px ${FONT_FAMILY}`
  ctx.fillText(numberText, textX, sectionY)

  const numberWidth = ctx.measureText(numberText).width
  ctx.font = `bold ${unitFontSize}px ${FONT_FAMILY}`
  ctx.fillText(unit, textX + numberWidth, sectionY)
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function drawGrassCapsule(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  footerLines: string[],
  protectedSpots: number,
  icon: HTMLImageElement,
) {
  const lineStep = REPORT_LAYOUT.footerFontSize + REPORT_LAYOUT.footerLineSpacing
  const footerBlockHeight =
    REPORT_LAYOUT.footerFontSize + Math.max(0, footerLines.length - 1) * lineStep
  const footerTop = height - REPORT_LAYOUT.footerOffsetFromBottom - footerBlockHeight
  const dividerY = height * REPORT_LAYOUT.bagDividerRatio
  const areaTop = dividerY + REPORT_LAYOUT.capsuleGapBelowDivider
  const areaBottom = footerTop - REPORT_LAYOUT.capsuleGapAboveFooter
  const capsuleH = Math.min(REPORT_LAYOUT.capsuleHeight, Math.max(72, areaBottom - areaTop))
  const capsuleW = width * REPORT_LAYOUT.capsuleWidthRatio
  const capsuleX = (width - capsuleW) / 2
  const capsuleY = areaTop + (areaBottom - areaTop - capsuleH) / 2

  ctx.save()
  ctx.shadowColor = 'rgba(176, 132, 74, 0.22)'
  ctx.shadowBlur = 18
  ctx.shadowOffsetY = 8
  roundRect(ctx, capsuleX, capsuleY, capsuleW, capsuleH, capsuleH / 2)
  const fill = ctx.createLinearGradient(capsuleX, capsuleY, capsuleX + capsuleW, capsuleY)
  fill.addColorStop(0, '#FFFDF8')
  fill.addColorStop(1, '#F8E6CC')
  ctx.fillStyle = fill
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.lineWidth = 5
  ctx.strokeStyle = REPORT_LAYOUT.capsuleBorder
  ctx.stroke()
  ctx.restore()

  const prefix = '本月已累计避免社区草坪潜在黄化风险 '
  const numberText = String(Math.round(protectedSpots))
  const suffix = ' 处'
  const textSize = Math.round(capsuleH * 0.34)
  const numberSize = Math.round(capsuleH * 0.4)

  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.font = `${textSize}px ${FONT_FAMILY}`
  const prefixWidth = ctx.measureText(prefix).width
  ctx.font = `bold ${numberSize}px ${FONT_FAMILY}`
  const numberWidth = ctx.measureText(numberText).width
  ctx.font = `${textSize}px ${FONT_FAMILY}`
  const suffixWidth = ctx.measureText(suffix).width

  const iconSize = capsuleH * 0.56
  const iconGap = 18
  const contentWidth = iconSize + iconGap + prefixWidth + numberWidth + suffixWidth
  let cursorX = capsuleX + (capsuleW - contentWidth) / 2
  const centerY = capsuleY + capsuleH / 2

  ctx.drawImage(icon, cursorX, centerY - iconSize / 2, iconSize, iconSize)
  cursorX += iconSize + iconGap

  ctx.fillStyle = REPORT_LAYOUT.capsuleText
  ctx.font = `${textSize}px ${FONT_FAMILY}`
  ctx.fillText(prefix, cursorX, centerY)
  cursorX += prefixWidth

  ctx.fillStyle = REPORT_LAYOUT.capsuleNumber
  ctx.font = `bold ${numberSize}px ${FONT_FAMILY}`
  ctx.fillText(numberText, cursorX, centerY + 1)
  cursorX += numberWidth

  ctx.fillStyle = REPORT_LAYOUT.capsuleText
  ctx.font = `${textSize}px ${FONT_FAMILY}`
  ctx.fillText(suffix, cursorX, centerY)
}

function drawFooterLines(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  lines: string[],
) {
  const lineStep = REPORT_LAYOUT.footerFontSize + REPORT_LAYOUT.footerLineSpacing
  const blockHeight = REPORT_LAYOUT.footerFontSize + (lines.length - 1) * lineStep
  const startY = height - REPORT_LAYOUT.footerOffsetFromBottom - blockHeight

  ctx.font = `${REPORT_LAYOUT.footerFontSize}px ${FONT_FAMILY}`
  ctx.fillStyle = REPORT_LAYOUT.footerColor
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'

  lines.forEach((line, index) => {
    ctx.fillText(line, width / 2, startY + index * lineStep)
  })
}

function drawReportContent(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  data: MonthlyReportData,
  grassIcon: HTMLImageElement,
) {
  ctx.font = `${REPORT_LAYOUT.subtitleFontSize}px ${FONT_FAMILY}`
  ctx.fillStyle = '#888888'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.letterSpacing = `${REPORT_LAYOUT.subtitleLetterSpacing}px`
  ctx.fillText(
    formatReportSubtitle(data.meta),
    width / 2 - REPORT_LAYOUT.subtitleOffsetX,
    height * REPORT_LAYOUT.subtitleBaseY + REPORT_LAYOUT.subtitleOffsetY,
  )
  ctx.letterSpacing = '0px'

  const textX = width * REPORT_LAYOUT.sectionBaseX - REPORT_LAYOUT.sectionOffsetX
  const sectionGap = height * REPORT_LAYOUT.sectionGapRatio - REPORT_LAYOUT.sectionGapReduce

  monthlyReportImageSections.forEach((section, index) => {
    const item = getMonthlyReportItem(data, section.itemKey)
    if (!item) return

    const sectionY =
      height * REPORT_LAYOUT.sectionStartBaseY + index * sectionGap + REPORT_LAYOUT.sectionOffsetY

    drawSectionValue(ctx, textX, sectionY, item.current, item.unit, item.decimals)

    const labelY = sectionY + REPORT_LAYOUT.valueFontSize + REPORT_LAYOUT.valueDescGap

    ctx.font = `${REPORT_LAYOUT.labelFontSize}px ${FONT_FAMILY}`
    ctx.fillStyle = REPORT_LAYOUT.labelColor
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(section.label, textX, labelY)
  })

  const checkin = getMonthlyReportItem(data, 'checkin')
  drawGrassCapsule(
    ctx,
    width,
    height,
    data.footerLines,
    checkin?.current ?? 0,
    grassIcon,
  )
  drawFooterLines(ctx, width, height, data.footerLines)
}

export async function createMonthlyReportCanvas(
  data: MonthlyReportData = monthlyReportMock,
) {
  const [template, grassIcon] = await Promise.all([
    loadImage(reportTemplate),
    loadImage(grassProtectIcon),
  ])
  const canvas = document.createElement('canvas')
  canvas.width = template.naturalWidth
  canvas.height = template.naturalHeight

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Canvas is not supported in this browser')
  }

  ctx.drawImage(template, 0, 0, canvas.width, canvas.height)
  drawReportContent(ctx, canvas.width, canvas.height, data, grassIcon)
  return canvas
}

export async function generateAndDownloadReportImage(
  data: MonthlyReportData = monthlyReportMock,
  filename = `${data.meta.communityName}-monthly-report.png`,
) {
  const canvas = await createMonthlyReportCanvas(data)

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png')
  })

  if (!blob) {
    throw new Error('Failed to export report image')
  }

  downloadBlob(blob, filename)
}
