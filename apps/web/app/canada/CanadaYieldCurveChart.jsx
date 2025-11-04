'use client';

import { useEffect, useMemo, useState } from 'react';
import SmartLineChart from '../components/charts/SmartLineChart';

function toSeries(maturities = [], curve) {
  if (!curve?.points) return [];
  const valueByKey = new Map(
    curve.points
      .map((point) => [point.key, Number(point.value)])
      .filter((entry) => Number.isFinite(entry[1]))
  );
  return maturities
    .map((node, index) => {
      const next = valueByKey.get(node.key);
      if (!Number.isFinite(next)) return null;
      return { ts: index, value: Number(next.toFixed(2)) };
    })
    .filter(Boolean);
}

function averageYield(curve) {
  if (!curve?.points?.length) return null;
  let sum = 0;
  let count = 0;
  for (const point of curve.points) {
    const value = Number(point?.value);
    if (!Number.isFinite(value)) continue;
    sum += value;
    count += 1;
  }
  return count > 0 ? sum / count : null;
}

function getValue(curve, key) {
  if (!curve?.points) return null;
  const match = curve.points.find((point) => point?.key === key);
  const value = Number(match?.value);
  return Number.isFinite(value) ? value : null;
}

function formatYield(value) {
  if (!Number.isFinite(value)) return '—';
  return `${value.toFixed(2)}%`;
}

function formatYieldDelta(value) {
  if (!Number.isFinite(value) || value === 0) return value === 0 ? '+0.00%' : '—';
  const sign = value > 0 ? '+' : '-';
  return `${sign}${Math.abs(value).toFixed(2)}%`;
}

function formatBps(value) {
  if (!Number.isFinite(value)) return '—';
  const bps = Math.round(value * 100);
  const sign = bps > 0 ? '+' : bps < 0 ? '-' : '';
  return `${sign}${Math.abs(bps)} bps`;
}

function formatBpsDelta(value) {
  if (!Number.isFinite(value) || value === 0) return value === 0 ? '+0 bps' : '—';
  const bps = Math.round(value * 100);
  const sign = bps > 0 ? '+' : '-';
  return `${sign}${Math.abs(bps)} bps`;
}

function toneClass(value) {
  if (!Number.isFinite(value) || value === 0) return 'chart-kpi__stat-delta';
  return `chart-kpi__stat-delta ${
    value > 0 ? 'chart-kpi__stat-delta--up' : 'chart-kpi__stat-delta--down'
  }`;
}

function metaTone(value) {
  if (!Number.isFinite(value) || value === 0) return 'tick-chip';
  return `tick-chip ${value > 0 ? 'delta-up' : 'delta-down'}`;
}

export default function CanadaYieldCurveChart({
  title,
  subtitle,
  maturities = [],
  curves = [],
  defaultCurve,
  statusLabel,
  statusTone = 'mock',
  footer,
}) {
  const hasCurves = Array.isArray(curves) && curves.length > 0;
  const initialKey = hasCurves ? defaultCurve ?? curves[0]?.key ?? null : null;
  const [activeKey, setActiveKey] = useState(initialKey);

  useEffect(() => {
    if (!hasCurves) return;
    if (activeKey && curves.some((curve) => curve.key === activeKey)) return;
    const fallback = defaultCurve ?? curves[0]?.key ?? null;
    if (fallback && fallback !== activeKey) setActiveKey(fallback);
  }, [activeKey, curves, defaultCurve, hasCurves]);

  const curveMap = useMemo(() => {
    const map = {};
    curves?.forEach((curve) => {
      if (curve?.key) map[curve.key] = curve;
    });
    return map;
  }, [curves]);

  const orderedMaturities = useMemo(() => {
    if (maturities?.length) return maturities;
    const first = curves[0]?.points ?? [];
    return first.map((point, index) => ({
      key: point?.key ?? `node-${index}`,
      label: point?.label ?? String(point?.key ?? index + 1),
    }));
  }, [maturities, curves]);

  const activeCurve = curveMap[activeKey] ?? curves[0] ?? null;

  const compareKey =
    activeCurve?.compareTo && curveMap[activeCurve.compareTo]
      ? activeCurve.compareTo
      : activeKey && activeKey !== 'spot' && curveMap.spot
      ? 'spot'
      : null;
  const compareCurve = compareKey ? curveMap[compareKey] : null;

  const rangeOptions = useMemo(
    () =>
      curves.map((curve) => ({
        k: curve.key,
        label: curve.label,
        ms: 'ALL',
      })),
    [curves]
  );

  const handleRangeChange = (nextKey) => {
    if (!nextKey || nextKey === activeKey) return;
    if (!curveMap[nextKey]) return;
    setActiveKey(nextKey);
  };

  const series = useMemo(
    () => toSeries(orderedMaturities, activeCurve),
    [orderedMaturities, activeCurve]
  );
  const secondarySeries = useMemo(
    () => toSeries(orderedMaturities, compareCurve),
    [orderedMaturities, compareCurve]
  );

  const labelByIndex = useMemo(
    () =>
      orderedMaturities.map((node) => node.label ?? node.key?.toUpperCase?.() ?? node.key),
    [orderedMaturities]
  );

  const timeFormatter = (value) =>
    labelByIndex[value] ?? labelByIndex[labelByIndex.length - 1] ?? String(value);

  const valueFormatter = (value) =>
    Number.isFinite(value) ? `${Number(value).toFixed(2)}%` : '—';

  const shortEnd = getValue(activeCurve, '3m');
  const oneYear = getValue(activeCurve, '1y');
  const twoYear = getValue(activeCurve, '2y');
  const fiveYear = getValue(activeCurve, '5y');
  const tenYear = getValue(activeCurve, '10y');
  const longEnd = getValue(activeCurve, '30y');

  const compareShort = getValue(compareCurve, '3m');
  const compareOne = getValue(compareCurve, '1y');
  const compareTwo = getValue(compareCurve, '2y');
  const compareFive = getValue(compareCurve, '5y');
  const compareTen = getValue(compareCurve, '10y');
  const compareLong = getValue(compareCurve, '30y');

  const twoTen =
    Number.isFinite(tenYear) && Number.isFinite(twoYear) ? tenYear - twoYear : null;
  const twoTenCompare =
    Number.isFinite(compareTen) && Number.isFinite(compareTwo)
      ? compareTen - compareTwo
      : null;
  const averageActive = averageYield(activeCurve);
  const averageCompare = averageYield(compareCurve);
  const levelDelta =
    Number.isFinite(averageActive) && Number.isFinite(averageCompare)
      ? averageActive - averageCompare
      : null;

  const annotations = useMemo(() => {
    const keys = ['3m', '1y', '2y', '10y', '30y'];
    const items = [];
    keys.forEach((key) => {
      const index = orderedMaturities.findIndex((node) => node.key === key);
      if (index < 0) return;
      const value = getValue(activeCurve, key);
      if (!Number.isFinite(value)) return;
      items.push({
        ts: index,
        value,
        label: orderedMaturities[index]?.label ?? key.toUpperCase(),
        color: '#a5b4fc',
      });
    });
    return items;
  }, [orderedMaturities, activeCurve]);

  const statItems = useMemo(() => {
    const items = [
      {
        key: 'short',
        label: '3M',
        value: shortEnd,
        compare: compareShort,
        kind: 'yield',
      },
      {
        key: 'oneYear',
        label: '1Y',
        value: oneYear,
        compare: compareOne,
        kind: 'yield',
      },
      {
        key: 'belly',
        label: '5Y',
        value: fiveYear,
        compare: compareFive,
        kind: 'yield',
      },
      {
        key: 'tenYear',
        label: '10Y',
        value: tenYear,
        compare: compareTen,
        kind: 'yield',
      },
      {
        key: 'long',
        label: '30Y',
        value: longEnd,
        compare: compareLong,
        kind: 'yield',
      },
      {
        key: 'slope',
        label: '2s10s',
        value: twoTen,
        compare: twoTenCompare,
        kind: 'spread',
      },
    ];
    return items;
  }, [
    shortEnd,
    oneYear,
    fiveYear,
    tenYear,
    longEnd,
    twoTen,
    compareShort,
    compareOne,
    compareFive,
    compareTen,
    compareLong,
    twoTenCompare,
  ]);

  const rangeLabel = activeCurve?.description ?? 'Selected curve';
  const twoTenTone = Number.isFinite(twoTen)
    ? twoTen >= 0
      ? 'delta-up'
      : 'delta-down'
    : 'delta-flat';

  if (!hasCurves || !activeCurve) {
    return (
      <div className="kpi-shell chart-kpi lift">
        <header className="chart-kpi__header">
          <div className="chart-kpi__title">
            <span className="live-dot chart-kpi__dot" aria-hidden="true" />
            <div className="chart-kpi__title-copy">
              <h3 className="chart-kpi__title-main">{title}</h3>
              {subtitle && <p className="chart-kpi__subtitle">{subtitle}</p>}
            </div>
          </div>
        </header>
        <div className="chart-kpi__body">
          <div className="chart-kpi__stats">
            <span className="chart-kpi__stat-label">No curve data available.</span>
          </div>
          <div className="chart-kpi__footer">{footer && <span>{footer}</span>}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="kpi-shell chart-kpi lift">
      <header className="chart-kpi__header">
        <div className="chart-kpi__title">
          <span className="live-dot chart-kpi__dot" aria-hidden="true" />
          <div className="chart-kpi__title-copy">
            <h3 className="chart-kpi__title-main">{title}</h3>
            {subtitle && <p className="chart-kpi__subtitle">{subtitle}</p>}
          </div>
        </div>
        <div className="chart-kpi__meta chart-kpi__meta--inline">
          <div className="chart-kpi__meta-block">
            <span className="chart-kpi__meta-label">
              {compareCurve ? `Δ vs ${compareCurve.label}` : 'Curve level'}
            </span>
            <span className={metaTone(levelDelta)}>
              {compareCurve
                ? formatBpsDelta(levelDelta)
                : formatYield(averageActive)}
            </span>
          </div>
          <div className="chart-kpi__meta-block">
            <span className="chart-kpi__meta-label">2s10s</span>
            <span className={`delta-pill ${twoTenTone}`}>{formatBps(twoTen)}</span>
          </div>
          <div className="chart-kpi__meta-block chart-kpi__meta-block--description">
            <span className="chart-kpi__meta-label">Frame</span>
            <span className="chart-kpi__meta-value">{rangeLabel}</span>
          </div>
        </div>
      </header>

      <div className="chart-kpi__body">
        <SmartLineChart
          data={series}
          height={320}
          showArea={false}
          showGrid
          enableRanges
          ranges={rangeOptions}
          activeRange={activeKey}
          onRangeChange={handleRangeChange}
          rangeLabel="Curve"
          timeFormatter={timeFormatter}
          valueFormatter={valueFormatter}
          status={statusLabel}
          statusTone={statusTone}
          annotations={annotations}
          anchorLabel="Front anchor"
          showAnchorLine={false}
          anchorValue={null}
          showTooltipDelta={false}
          secondarySeries={secondarySeries}
          tooltipAccent="#a5b4fc"
        />

        {statItems.length > 0 && (
          <div className="chart-kpi__stats">
            {statItems.map((item) => {
              const delta =
                Number.isFinite(item.value) && Number.isFinite(item.compare)
                  ? item.value - item.compare
                  : null;
              const formattedValue =
                item.kind === "spread"
                  ? formatBps(item.value)
                  : formatYield(item.value);
              const formattedDelta =
                delta == null
                  ? null
                  : item.kind === "spread"
                  ? formatBpsDelta(delta)
                  : formatYieldDelta(delta);
              return (
                <div key={item.key} className="chart-kpi__stat">
                  <span className="chart-kpi__stat-label">{item.label}</span>
                  <span className="chart-kpi__stat-value">{formattedValue}</span>
                  {formattedDelta && (
                    <span className={toneClass(delta)}>{formattedDelta}</span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="chart-kpi__footer">{footer && <span>{footer}</span>}</div>
      </div>
    </div>
  );
}
