import * as React from "react"
import * as echarts from "echarts/core"
import { BarChart, GaugeChart, HeatmapChart, LineChart, PieChart } from "echarts/charts"
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
  VisualMapComponent,
} from "echarts/components"
import { CanvasRenderer } from "echarts/renderers"
import type { EChartsCoreOption } from "echarts/core"

import { useTheme } from "@/components/theme-provider"
import { cn } from "@workspace/ui/lib/utils"

echarts.use([
  BarChart,
  GaugeChart,
  HeatmapChart,
  LineChart,
  PieChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  VisualMapComponent,
  CanvasRenderer,
])

export const CHART_COLORS = [
  "#3b82f6",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#ef4444",
  "#06b6d4",
  "#ec4899",
  "#84cc16",
  "#f97316",
  "#64748b",
]

export function chartTheme() {
  const dark = document.documentElement.classList.contains("dark")
  return {
    dark,
    palette: CHART_COLORS,
    text: dark ? "#a3a3a3" : "#525252",
    muted: dark ? "#737373" : "#8a8a8a",
    grid: dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.07)",
    tooltipBg: dark ? "#171717" : "#ffffff",
    tooltipBorder: dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.1)",
    tooltipText: dark ? "#f5f5f5" : "#171717",
  }
}

export function baseTooltip() {
  const theme = chartTheme()
  return {
    backgroundColor: theme.tooltipBg,
    borderColor: theme.tooltipBorder,
    borderWidth: 1,
    textStyle: { color: theme.tooltipText, fontSize: 12 },
    padding: [8, 10],
    extraCssText: "border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);",
  }
}

interface ChartProps {
  option: EChartsCoreOption
  className?: string
  height?: number | string
  onEvents?: Record<string, (params: unknown) => void>
}

export function Chart({ option, className, height = 240, onEvents }: ChartProps) {
  const containerRef = React.useRef<HTMLDivElement>(null)
  const chartRef = React.useRef<ReturnType<typeof echarts.init> | null>(null)
  const { theme } = useTheme()

  React.useEffect(() => {
    if (!containerRef.current) return
    const chart = echarts.init(containerRef.current, undefined, { renderer: "canvas" })
    chartRef.current = chart
    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(containerRef.current)
    return () => {
      observer.disconnect()
      chart.dispose()
      chartRef.current = null
    }
  }, [])

  React.useEffect(() => {
    chartRef.current?.setOption(option, true)
  }, [option, theme])

  React.useEffect(() => {
    const chart = chartRef.current
    if (!chart || !onEvents) return
    for (const [event, handler] of Object.entries(onEvents)) {
      chart.on(event, handler)
    }
    return () => {
      for (const event of Object.keys(onEvents)) chart.off(event)
    }
  }, [onEvents, theme])

  return (
    <div
      ref={containerRef}
      className={cn("w-full", className)}
      style={{ height }}
      role="img"
      aria-label="Chart"
    />
  )
}
