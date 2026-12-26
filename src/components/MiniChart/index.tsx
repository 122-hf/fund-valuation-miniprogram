import React, { useEffect, useRef } from 'react';
import { View, Canvas } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { getChartPalette } from '@/utils/chartPalette';

interface MiniLineChartProps {
  data: number[];
  width?: number;
  height?: number;
  color?: string;
  fill?: boolean;
  baseline?: number;
  baselineColor?: string;
  timeLabels?: string[];
  showYAxis?: boolean;
  showVolume?: boolean;
  volumes?: number[];
  avgPrices?: number[];
  className?: string;
  dark?: boolean;
}

/**
 * 专业分时走势图（Canvas 版）
 * 绘制平滑折线 + 面积填充 + 成交量柱 + Y轴标签
 */
const MiniLineChart: React.FC<MiniLineChartProps> = ({
  data,
  width = 680,
  height = 360,
  color,
  fill = true,
  baseline,
  baselineColor,
  timeLabels = ['9:30', '11:30', '15:00'],
  showYAxis = true,
  showVolume = false,
  volumes,
  avgPrices,
  className = '',
  dark = false,
}) => {
  const palette = getChartPalette(dark ? 'dark' : 'light');
  const baseColor = baselineColor || palette.baseline;
  const canvasId = useRef('mc_' + Math.random().toString(36).substring(2, 8));

  useEffect(() => {
    if (!data || data.length < 2) return;

    // 延迟一帧确保 Canvas 已渲染
    const timer = setTimeout(() => {
      drawChart();
    }, 100);

    return () => clearTimeout(timer);
  }, [data, volumes, avgPrices, baseline, dark]);

  const drawChart = () => {
    const query = Taro.createSelectorQuery();
    query
      .select('#' + canvasId.current)
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) {
          // 降级：用旧版 Canvas API
          drawWithLegacyApi();
          return;
        }
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');
        const dpr = Taro.getWindowInfo().pixelRatio || 2;
        const cw = res[0].width;
        const ch = res[0].height;
        canvas.width = cw * dpr;
        canvas.height = ch * dpr;
        ctx.scale(dpr, dpr);
        renderCanvas(ctx, cw, ch);
      });
  };

  /** 旧版 Canvas API 降级 */
  const drawWithLegacyApi = () => {
    const ctx = Taro.createCanvasContext(canvasId.current);
    const cw = width;
    const ch = height;
    renderLegacyCanvas(ctx, cw, ch);
    ctx.draw();
  };

  /** 用新版 Canvas 2D 绘制 */
  const renderCanvas = (ctx: any, cw: number, ch: number) => {
    const padTop = 8;
    const padBottom = showVolume ? 72 : 28;
    const padLeft = showYAxis ? 8 : 4;
    const padRight = showYAxis ? 8 : 4;
    const chartW = cw - padLeft - padRight;
    const chartH = ch - padTop - padBottom;

    // 范围
    const minVal = Math.min(...data);
    const maxVal = Math.max(...data);
    let rangeMin = minVal;
    let rangeMax = maxVal;
    if (baseline !== undefined) {
      rangeMin = Math.min(minVal, baseline);
      rangeMax = Math.max(maxVal, baseline);
    }
    const range = rangeMax - rangeMin || 0.01;
    const margin = range * 0.12;
    rangeMin -= margin;
    rangeMax += margin;
    const totalRange = rangeMax - rangeMin;

    // 颜色
    const lastVal = data[data.length - 1];
    const firstVal = data[0];
    const isUp = baseline !== undefined ? lastVal >= baseline : lastVal >= firstVal;
    const lineColor = color || (isUp ? palette.rise : palette.fall);

    // 坐标转换
    const toX = (i: number) => padLeft + (i / (data.length - 1)) * chartW;
    const toY = (val: number) => padTop + chartH - ((val - rangeMin) / totalRange) * chartH;

    // 清除画布
    ctx.clearRect(0, 0, cw, ch);

    // 绘制网格线
    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = padTop + (chartH / 4) * i;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(cw - padRight, y);
      ctx.stroke();
    }

    // 绘制基准线（虚线）
    if (baseline !== undefined) {
      const baseY = toY(baseline);
      if (baseY > padTop && baseY < padTop + chartH) {
        ctx.strokeStyle = baseColor;
        ctx.lineWidth = 0.8;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(padLeft, baseY);
        ctx.lineTo(cw - padRight, baseY);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 绘制均价线（细橙线）
    if (avgPrices && avgPrices.length > 1) {
      ctx.strokeStyle = palette.avg;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < avgPrices.length; i++) {
        if (avgPrices[i] === 0) continue;
        const x = toX(i);
        const y = toY(avgPrices[i]);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }

    // 绘制面积填充
    if (fill) {
      const baseY = baseline !== undefined ? toY(baseline) : padTop + chartH;
      const gradient = ctx.createLinearGradient(0, padTop, 0, padTop + chartH);
      gradient.addColorStop(0, isUp ? palette.rise25 : palette.fall25);
      gradient.addColorStop(1, isUp ? palette.rise02 : palette.fall02);
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(toX(0), baseY);
      for (let i = 0; i < data.length; i++) {
        ctx.lineTo(toX(i), toY(data[i]));
      }
      ctx.lineTo(toX(data.length - 1), baseY);
      ctx.closePath();
      ctx.fill();
    }

    // 绘制价格折线
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(toX(0), toY(data[0]));
    for (let i = 1; i < data.length; i++) {
      ctx.lineTo(toX(i), toY(data[i]));
    }
    ctx.stroke();

    // 最新值标注点
    const lastX = toX(data.length - 1);
    const lastY = toY(lastVal);
    ctx.fillStyle = lineColor;
    ctx.beginPath();
    ctx.arc(lastX, lastY, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.labelBg;
    ctx.beginPath();
    ctx.arc(lastX, lastY, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // 成交量柱
    if (showVolume && volumes && volumes.length > 0) {
      const maxVol = Math.max(...volumes, 1);
      const volTop = padTop + chartH + 8;
      const volH = padBottom - 16;
      const barW = Math.max(chartW / volumes.length * 0.6, 1);

      for (let i = 0; i < volumes.length; i++) {
        const x = toX(i) - barW / 2;
        const h = (volumes[i] / maxVol) * volH;
        const price = data[i] || (baseline || 0);
        ctx.fillStyle = price >= (baseline || 0) ? palette.rise40 : palette.fall40;
        ctx.fillRect(x, volTop + volH - h, barW, h);
      }
    }

    // Y轴标签 - 左侧（价格）
    if (showYAxis) {
      ctx.fillStyle = palette.axis;
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(rangeMax.toFixed(2), 0, padTop + 10);
      ctx.fillText(((rangeMax + rangeMin) / 2).toFixed(2), 0, padTop + chartH / 2 + 4);
      ctx.fillText(rangeMin.toFixed(2), 0, padTop + chartH + 10);
    }

    // Y轴标签 - 右侧（涨跌幅）
    if (showYAxis && baseline !== undefined) {
      ctx.textAlign = 'right';
      const topPct = ((rangeMax - baseline) / baseline * 100);
      const botPct = ((rangeMin - baseline) / baseline * 100);
      ctx.fillStyle = palette.rise;
      ctx.fillText((topPct >= 0 ? '+' : '') + topPct.toFixed(2) + '%', cw, padTop + 10);
      ctx.fillStyle = palette.axis;
      ctx.fillText('0.00%', cw, toY(baseline) + 4);
      ctx.fillStyle = palette.fall;
      ctx.fillText((botPct >= 0 ? '+' : '') + botPct.toFixed(2) + '%', cw, padTop + chartH + 10);
    }

    // X轴时间标签
    ctx.fillStyle = palette.timeAxis;
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    const labelY = ch - 4;
    timeLabels.forEach((label, i) => {
      const x = padLeft + (i / (timeLabels.length - 1)) * chartW;
      ctx.fillText(label, x, labelY);
    });
  };

  /** 用旧版 Canvas API 绘制（降级方案） */
  const renderLegacyCanvas = (ctx: any, cw: number, ch: number) => {
    const padTop = 8;
    const padBottom = showVolume ? 72 : 28;
    const padLeft = showYAxis ? 8 : 4;
    const padRight = showYAxis ? 8 : 4;
    const chartW = cw - padLeft - padRight;
    const chartH = ch - padTop - padBottom;

    const minVal = Math.min(...data);
    const maxVal = Math.max(...data);
    let rangeMin = minVal;
    let rangeMax = maxVal;
    if (baseline !== undefined) {
      rangeMin = Math.min(minVal, baseline);
      rangeMax = Math.max(maxVal, baseline);
    }
    const range = rangeMax - rangeMin || 0.01;
    const margin = range * 0.12;
    rangeMin -= margin;
    rangeMax += margin;
    const totalRange = rangeMax - rangeMin;

    const lastVal = data[data.length - 1];
    const firstVal = data[0];
    const isUp = baseline !== undefined ? lastVal >= baseline : lastVal >= firstVal;
    const lineColor = color || (isUp ? palette.rise : palette.fall);

    const toX = (i: number) => padLeft + (i / (data.length - 1)) * chartW;
    const toY = (val: number) => padTop + chartH - ((val - rangeMin) / totalRange) * chartH;

    // 网格线
    ctx.setStrokeStyle(palette.grid);
    ctx.setLineWidth(0.5);
    for (let i = 0; i <= 4; i++) {
      const y = padTop + (chartH / 4) * i;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(cw - padRight, y);
      ctx.stroke();
    }

    // 基准线（虚线）
    if (baseline !== undefined) {
      const baseY = toY(baseline);
      if (baseY > padTop && baseY < padTop + chartH) {
        ctx.setStrokeStyle(baseColor);
        ctx.setLineWidth(0.8);
        ctx.setLineDash([4, 4], 0);
        ctx.beginPath();
        ctx.moveTo(padLeft, baseY);
        ctx.lineTo(cw - padRight, baseY);
        ctx.stroke();
        ctx.setLineDash([], 0);
      }
    }

    // 均价线
    if (avgPrices && avgPrices.length > 1) {
      ctx.setStrokeStyle(palette.avg);
      ctx.setLineWidth(0.8);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < avgPrices.length; i++) {
        if (avgPrices[i] === 0) continue;
        const x = toX(i);
        const y = toY(avgPrices[i]);
        if (!started) { ctx.moveTo(x, y); started = true; } else { ctx.lineTo(x, y); }
      }
      ctx.stroke();
    }

    // 面积填充
    if (fill) {
      const baseY = baseline !== undefined ? toY(baseline) : padTop + chartH;
      ctx.setFillStyle(isUp ? palette.rise18 : palette.fall18);
      ctx.beginPath();
      ctx.moveTo(toX(0), baseY);
      for (let i = 0; i < data.length; i++) {
        ctx.lineTo(toX(i), toY(data[i]));
      }
      ctx.lineTo(toX(data.length - 1), baseY);
      ctx.closePath();
      ctx.fill();
    }

    // 价格折线
    ctx.setStrokeStyle(lineColor);
    ctx.setLineWidth(1.5);
    ctx.setLineJoin('round');
    ctx.setLineCap('round');
    ctx.beginPath();
    ctx.moveTo(toX(0), toY(data[0]));
    for (let i = 1; i < data.length; i++) {
      ctx.lineTo(toX(i), toY(data[i]));
    }
    ctx.stroke();

    // 最新值标注
    const lastX = toX(data.length - 1);
    const lastY = toY(lastVal);
    ctx.setFillStyle(lineColor);
    ctx.beginPath();
    ctx.arc(lastX, lastY, 3, 0, Math.PI * 2);
    ctx.fill();

    // 成交量柱
    if (showVolume && volumes && volumes.length > 0) {
      const maxVol = Math.max(...volumes, 1);
      const volTop = padTop + chartH + 8;
      const volH = padBottom - 16;
      const barW = Math.max(chartW / volumes.length * 0.6, 1);
      for (let i = 0; i < volumes.length; i++) {
        const x = toX(i) - barW / 2;
        const h = (volumes[i] / maxVol) * volH;
        const price = data[i] || (baseline || 0);
        ctx.setFillStyle(price >= (baseline || 0) ? palette.rise40 : palette.fall40);
        ctx.fillRect(x, volTop + volH - h, barW, h);
      }
    }

    // Y轴标签
    if (showYAxis) {
      ctx.setFillStyle(palette.axis);
      ctx.setFontSize(10);
      ctx.setTextAlign('left');
      ctx.fillText(rangeMax.toFixed(2), 0, padTop + 10);
      ctx.fillText(((rangeMax + rangeMin) / 2).toFixed(2), 0, padTop + chartH / 2 + 4);
      ctx.fillText(rangeMin.toFixed(2), 0, padTop + chartH + 10);
    }

    if (showYAxis && baseline !== undefined) {
      ctx.setTextAlign('right');
      const topPct = ((rangeMax - baseline) / baseline * 100);
      const botPct = ((rangeMin - baseline) / baseline * 100);
      ctx.setFillStyle(palette.rise);
      ctx.fillText((topPct >= 0 ? '+' : '') + topPct.toFixed(2) + '%', cw, padTop + 10);
      ctx.setFillStyle(palette.axis);
      ctx.fillText('0.00%', cw, toY(baseline) + 4);
      ctx.setFillStyle(palette.fall);
      ctx.fillText((botPct >= 0 ? '+' : '') + botPct.toFixed(2) + '%', cw, padTop + chartH + 10);
    }

    // X轴
    ctx.setFillStyle(palette.timeAxis);
    ctx.setFontSize(10);
    ctx.setTextAlign('center');
    const labelY = ch - 4;
    timeLabels.forEach((label, i) => {
      const x = padLeft + (i / (timeLabels.length - 1)) * chartW;
      ctx.fillText(label, x, labelY);
    });
  };

  if (!data || data.length < 2) return null;

  return (
    <View className={className} style={`position:relative;width:${width}rpx;height:${height}rpx;`}>
      <Canvas
        type="2d"
        id={canvasId.current}
        canvasId={canvasId.current}
        style={`width:${width}rpx;height:${height}rpx;`}
      />
    </View>
  );
};

export default MiniLineChart;
