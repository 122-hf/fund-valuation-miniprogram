import React, { useEffect, useRef } from 'react';
import { View, Canvas } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { getChartPalette } from '@/utils/chartPalette';

export interface CompareSeries {
  name: string;
  color: string;
  values: number[];
}

interface CompareChartProps {
  series: CompareSeries[];
  dates: string[];
  width?: number;
  height?: number;
  dark?: boolean;
  className?: string;
}

/** 多基金收益率对比折线图（Canvas 版） */
const CompareChart: React.FC<CompareChartProps> = ({
  series,
  dates,
  width = 630,
  height = 400,
  dark = false,
  className = '',
}) => {
  const palette = getChartPalette(dark ? 'dark' : 'light');
  const canvasId = useRef('cmp_' + Math.random().toString(36).substring(2, 8));

  useEffect(() => {
    if (!series.length || !dates.length) return;
    const timer = setTimeout(() => drawChart(), 100);
    return () => clearTimeout(timer);
  }, [series, dates, dark]);

  const getRange = () => {
    const all = series.flatMap((s) => s.values);
    if (!all.length) return { min: -1, max: 1 };
    let min = Math.min(...all, 0);
    let max = Math.max(...all, 0);
    if (max - min < 0.01) {
      max += 1;
      min -= 1;
    }
    const pad = (max - min) * 0.12;
    return { min: min - pad, max: max + pad };
  };

  const drawChart = () => {
    const query = Taro.createSelectorQuery();
    query
      .select('#' + canvasId.current)
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) {
          drawLegacy();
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

  const drawLegacy = () => {
    const ctx = Taro.createCanvasContext(canvasId.current);
    const cw = width;
    const ch = height;
    const padTop = 16;
    const padBottom = 30;
    const padLeft = 46;
    const padRight = 12;
    const chartW = cw - padLeft - padRight;
    const chartH = ch - padTop - padBottom;
    const { min, max } = getRange();
    const toX = (i: number) => padLeft + (i / Math.max(dates.length - 1, 1)) * chartW;
    const toY = (v: number) => padTop + chartH - ((v - min) / (max - min)) * chartH;

    ctx.setStrokeStyle(palette.grid);
    ctx.setLineWidth(0.5);
    for (let i = 0; i <= 4; i++) {
      const y = padTop + (chartH / 4) * i;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(cw - padRight, y);
      ctx.stroke();
      const val = max - ((max - min) / 4) * i;
      ctx.setFillStyle(palette.axis);
      ctx.setFontSize(9);
      ctx.setTextAlign('left');
      ctx.fillText(`${val >= 0 ? '+' : ''}${val.toFixed(1)}%`, 0, y + 3);
    }

    const zeroY = toY(0);
    ctx.setStrokeStyle(palette.baseline);
    ctx.setLineWidth(0.8);
    ctx.setLineDash([4, 4], 0);
    ctx.beginPath();
    ctx.moveTo(padLeft, zeroY);
    ctx.lineTo(cw - padRight, zeroY);
    ctx.stroke();
    ctx.setLineDash([], 0);

    series.forEach((s) => {
      ctx.setStrokeStyle(s.color);
      ctx.setLineWidth(1.6);
      ctx.beginPath();
      s.values.forEach((v, i) => {
        const x = toX(i);
        const y = toY(v);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });

    ctx.setFillStyle(palette.timeAxis);
    ctx.setFontSize(9);
    const labelIdx = [0, Math.floor((dates.length - 1) / 2), dates.length - 1];
    ctx.setTextAlign('left');
    ctx.fillText(dates[labelIdx[0]].slice(5), padLeft, ch - 6);
    ctx.setTextAlign('center');
    ctx.fillText(dates[labelIdx[1]].slice(5), toX(labelIdx[1]), ch - 6);
    ctx.setTextAlign('right');
    ctx.fillText(dates[labelIdx[2]].slice(5), cw - padRight, ch - 6);
    ctx.draw();
  };

  const renderCanvas = (ctx: any, cw: number, ch: number) => {
    const padTop = 16;
    const padBottom = 30;
    const padLeft = 46;
    const padRight = 12;
    const chartW = cw - padLeft - padRight;
    const chartH = ch - padTop - padBottom;
    const { min, max } = getRange();
    const toX = (i: number) => padLeft + (i / Math.max(dates.length - 1, 1)) * chartW;
    const toY = (v: number) => padTop + chartH - ((v - min) / (max - min)) * chartH;

    ctx.clearRect(0, 0, cw, ch);

    // 网格 + Y 轴标签
    ctx.lineWidth = 0.5;
    ctx.font = '9px sans-serif';
    for (let i = 0; i <= 4; i++) {
      const y = padTop + (chartH / 4) * i;
      ctx.strokeStyle = palette.grid;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(cw - padRight, y);
      ctx.stroke();

      const val = max - ((max - min) / 4) * i;
      ctx.fillStyle = palette.axis;
      ctx.textAlign = 'left';
      ctx.fillText(`${val >= 0 ? '+' : ''}${val.toFixed(1)}%`, 0, y + 3);
    }

    // 零轴
    const zeroY = toY(0);
    if (zeroY > padTop && zeroY < padTop + chartH) {
      ctx.strokeStyle = palette.baseline;
      ctx.lineWidth = 0.8;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(padLeft, zeroY);
      ctx.lineTo(cw - padRight, zeroY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 收益率曲线
    series.forEach((s) => {
      if (!s.values.length) return;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 1.6;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      s.values.forEach((v, i) => {
        const x = toX(i);
        const y = toY(v);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // 末端圆点
      const lastX = toX(s.values.length - 1);
      const lastY = toY(s.values[s.values.length - 1]);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(lastX, lastY, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.labelBg;
      ctx.beginPath();
      ctx.arc(lastX, lastY, 1.4, 0, Math.PI * 2);
      ctx.fill();
    });

    // X 轴日期
    if (dates.length > 1) {
      ctx.fillStyle = palette.timeAxis;
      ctx.font = '9px sans-serif';
      const labelY = ch - 6;
      const midIdx = Math.floor((dates.length - 1) / 2);
      ctx.textAlign = 'left';
      ctx.fillText(dates[0].slice(5), padLeft, labelY);
      ctx.textAlign = 'center';
      ctx.fillText(dates[midIdx].slice(5), toX(midIdx), labelY);
      ctx.textAlign = 'right';
      ctx.fillText(dates[dates.length - 1].slice(5), cw - padRight, labelY);
    }
  };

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

export default CompareChart;
