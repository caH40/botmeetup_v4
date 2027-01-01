import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

import { ui } from '../i18n';
import {
  sampleElevationProfile,
  type ElevationProfile,
  type ElevationSample,
} from '../utils/elevation';

type Props = {
  profile: ElevationProfile;
  activePoint: ElevationSample | null;
  onActivePointChange: (point: ElevationSample) => void;
};

type Size = {
  width: number;
  height: number;
};

type ChartGeometry = {
  width: number;
  height: number;
  plotLeft: number;
  plotTop: number;
  plotWidth: number;
  plotHeight: number;
  yMin: number;
  yMax: number;
  linePath: string;
  areaPath: string;
  xTicks: { distanceM: number; x: number; label: string; anchor: 'start' | 'middle' | 'end' }[];
  yTicks: { elevationM: number; y: number; label: string }[];
};

const CHART_PADDING = {
  top: 14,
  right: 10,
  bottom: 24,
  left: 46,
};
const GRADIENT_ID = 'track-elevation-gradient';

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

function niceStep(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 1;
  }

  const exponent = Math.floor(Math.log10(value));
  const fraction = value / 10 ** exponent;
  const niceFraction =
    fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;

  return niceFraction * 10 ** exponent;
}

function formatDistance(distanceM: number): string {
  const km = Number((distanceM / 1000).toFixed(1));

  return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(km)} км`;
}

function formatAltitude(elevationM: number): string {
  return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(elevationM)} м`;
}

function formatKmTick(distanceM: number, stepM: number): string {
  const km = distanceM / 1000;
  const digits = stepM >= 1000 ? 0 : 1;

  return new Intl.NumberFormat('ru-RU', {
    maximumFractionDigits: digits,
  }).format(km);
}

export default function ElevationChart({
  profile,
  activePoint,
  onActivePointChange,
}: Props) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const initialPoint = useMemo<ElevationSample | null>(() => {
    const firstPoint = profile.points[0];

    return firstPoint ? { ...firstPoint, gradientPercent: null } : null;
  }, [profile.points]);
  const active = activePoint ?? initialPoint;

  useEffect(() => {
    const element = areaRef.current;

    if (!element) {
      return;
    }

    const measure = (): void => {
      setSize({ width: element.clientWidth, height: element.clientHeight });
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, []);

  const geometry = useMemo<ChartGeometry | null>(() => {
    if (size.width < 120 || size.height < 80 || profile.points.length < 2) {
      return null;
    }

    const plotLeft = CHART_PADDING.left;
    const plotTop = CHART_PADDING.top;
    const plotWidth = Math.max(1, size.width - CHART_PADDING.left - CHART_PADDING.right);
    const plotHeight = Math.max(1, size.height - CHART_PADDING.top - CHART_PADDING.bottom);
    const elevationRange = profile.maxElevationM - profile.minElevationM;
    const yStep = niceStep(Math.max(1, elevationRange) / 6);
    const yMin = Math.floor(profile.minElevationM / yStep) * yStep;
    const yMax = Math.ceil(profile.maxElevationM / yStep) * yStep;
    const ySpan = yMax - yMin || 1;
    const totalDistanceM = Math.max(profile.totalDistanceM, 1);
    const xStep = niceStep(totalDistanceM / 1000 / 6);
    const yTicks: ChartGeometry['yTicks'] = [];
    const xTicks: ChartGeometry['xTicks'] = [];

    for (
      let value = yMin;
      value <= yMax + yStep * 0.001;
      value += yStep
    ) {
      yTicks.push({
        elevationM: value,
        y: plotTop + ((yMax - value) / ySpan) * plotHeight,
        label: new Intl.NumberFormat('ru-RU', {
          maximumFractionDigits: 0,
        }).format(value),
      });
    }

    const totalKm = totalDistanceM / 1000;
    const tickCount = Math.floor(totalKm / xStep + 1e-6);

    for (let index = 0; index <= tickCount; index += 1) {
      const km = index * xStep;
      const distanceM = km * 1000;
      xTicks.push({
        distanceM,
        x: plotLeft + (distanceM / totalDistanceM) * plotWidth,
        label: formatKmTick(distanceM, xStep * 1000),
        anchor: index === 0 ? 'start' : 'middle',
      });
    }

    const pathCommands = profile.points.map((point, index) => {
      const x = plotLeft + (point.distanceM / totalDistanceM) * plotWidth;
      const y = plotTop + ((yMax - point.elevationM) / ySpan) * plotHeight;

      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const linePath = pathCommands.join(' ');
    const firstX = plotLeft;
    const lastX = plotLeft + plotWidth;
    const baseline = plotTop + plotHeight;
    const areaPath = `${linePath} L${lastX.toFixed(1)},${baseline} L${firstX.toFixed(1)},${baseline} Z`;

    return {
      width: size.width,
      height: size.height,
      plotLeft,
      plotTop,
      plotWidth,
      plotHeight,
      yMin,
      yMax,
      linePath,
      areaPath,
      xTicks,
      yTicks,
    };
  }, [profile, size.height, size.width]);

  const activePosition = useMemo(() => {
    if (!geometry || !active) {
      return null;
    }

    return {
      x:
        geometry.plotLeft +
        (active.distanceM / Math.max(profile.totalDistanceM, 1)) *
          geometry.plotWidth,
      y:
        geometry.plotTop +
        ((geometry.yMax - active.elevationM) / (geometry.yMax - geometry.yMin || 1)) *
          geometry.plotHeight,
    };
  }, [active, geometry, profile.totalDistanceM]);

  const updateFromClientX = (clientX: number, element: HTMLDivElement): void => {
    if (!geometry) {
      return;
    }

    const rect = element.getBoundingClientRect();
    const ratio = clamp(
      (clientX - rect.left - geometry.plotLeft) / geometry.plotWidth,
      0,
      1
    );
    const sample = sampleElevationProfile(
      profile,
      ratio * profile.totalDistanceM
    );

    if (sample) {
      onActivePointChange(sample);
    }
  };

  const handlePointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    updateFromClientX(event.clientX, event.currentTarget);
  };

  const handlePointerDown = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromClientX(event.clientX, event.currentTarget);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (!active) {
      return;
    }

    const step = Math.max(profile.totalDistanceM / 100, 1);
    let nextDistance: number;

    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        nextDistance = active.distanceM + step;
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        nextDistance = active.distanceM - step;
        break;
      case 'Home':
        nextDistance = 0;
        break;
      case 'End':
        nextDistance = profile.totalDistanceM;
        break;
      default:
        return;
    }

    event.preventDefault();
    const sample = sampleElevationProfile(profile, nextDistance);

    if (sample) {
      onActivePointChange(sample);
    }
  };

  return (
    <section className="track-card track-chart-card">
      <div className="track-chart-head">
        <h2>{ui.track.elevationProfile}</h2>
        {active && (
          <div className="track-chart-readout">
            <span>
              <strong>{formatDistance(active.distanceM)}</strong>
              <small>{ui.track.distance}</small>
            </span>
            <span>
              <strong>{formatAltitude(active.elevationM)}</strong>
              <small>{ui.track.altitude}</small>
            </span>
          </div>
        )}
      </div>

      <div
        ref={areaRef}
        className="track-elevation-chart"
        role="slider"
        tabIndex={0}
        aria-label={ui.track.elevationProfileAria}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={Math.round(profile.totalDistanceM / 1000)}
        aria-valuenow={active ? Math.round(active.distanceM / 1000) : 0}
        aria-valuetext={
          active
            ? `${formatDistance(active.distanceM)}, ${ui.track.altitude} ${formatAltitude(active.elevationM)}`
            : undefined
        }
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onKeyDown={handleKeyDown}
      >
        {geometry && (
          <svg
            width={geometry.width}
            height={geometry.height}
            viewBox={`0 0 ${geometry.width} ${geometry.height}`}
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--button)" stopOpacity="0.34" />
                <stop offset="100%" stopColor="var(--button)" stopOpacity="0.03" />
              </linearGradient>
            </defs>

            {geometry.yTicks.map((tick) => (
              <g key={`y-${tick.elevationM}`}>
                <line
                  x1={geometry.plotLeft}
                  x2={geometry.width - CHART_PADDING.right}
                  y1={tick.y}
                  y2={tick.y}
                  className="track-chart-grid"
                />
                <text
                  x={geometry.plotLeft - 8}
                  y={tick.y + 4}
                  textAnchor="end"
                  className="track-chart-axis-label"
                >
                  {tick.label}
                </text>
              </g>
            ))}

            {geometry.xTicks.map((tick) => (
              <g key={`x-${tick.distanceM}`}>
                <line
                  x1={tick.x}
                  x2={tick.x}
                  y1={geometry.plotTop}
                  y2={geometry.plotTop + geometry.plotHeight}
                  className="track-chart-grid track-chart-grid-x"
                />
                <text
                  x={tick.x}
                  y={geometry.height - 5}
                  textAnchor={tick.anchor}
                  className="track-chart-axis-label"
                >
                  {tick.label}
                </text>
              </g>
            ))}

            <path d={geometry.areaPath} fill={`url(#${GRADIENT_ID})`} />
            <path
              d={geometry.linePath}
              fill="none"
              stroke="var(--button)"
              strokeWidth="2.25"
              strokeLinejoin="round"
              strokeLinecap="round"
            />

            {activePosition && (
              <>
                <line
                  x1={activePosition.x}
                  x2={activePosition.x}
                  y1={geometry.plotTop}
                  y2={geometry.plotTop + geometry.plotHeight}
                  className="track-chart-cursor"
                />
                <circle
                  cx={activePosition.x}
                  cy={activePosition.y}
                  r="5.5"
                  fill="var(--section-bg)"
                  stroke="var(--button)"
                  strokeWidth="2.5"
                />
              </>
            )}
          </svg>
        )}
      </div>

      <p className="track-chart-hint">{ui.track.elevationHint}</p>
    </section>
  );
}
