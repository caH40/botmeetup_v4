import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import { getPublicTrack, type PublicTrack } from '../api/client';
import ElevationChart from '../components/ElevationChart';
import { ui } from '../i18n';
import {
  buildElevationProfile,
  type ElevationSample,
} from '../utils/elevation';
import { getErrorMessage } from '../utils/errors';

const LEAFLET_ATTRIBUTION =
  '<a href="https://leafletjs.com" title="A JavaScript library for interactive maps">Leaflet</a>';

function getToken(): string | null {
  const match = window.location.pathname.match(/^\/track\/([^/]+)\/?$/);

  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

function formatDistance(distanceM: number): string {
  const km = Number((distanceM / 1000).toFixed(1));

  return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(km)} км`;
}

function formatNumber(value: number, maximumFractionDigits: number): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits }).format(value);
}

function formatElevationGain(value: number): string {
  const rounded = Math.round(value);

  return `${rounded > 0 ? '+' : ''}${formatNumber(rounded, 0)} м`;
}

function createPointMarker(start: boolean): L.DivIcon {
  return L.divIcon({
    className: 'track-leaflet-marker',
    html: `<span class="track-point ${start ? 'track-point-start' : 'track-point-finish'}">${start ? 'С' : 'Ф'}</span>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

function createPositionMarker(): L.DivIcon {
  return L.divIcon({
    className: 'track-position-marker',
    html: '<span class="track-position-marker-pulse"></span><span class="track-position-marker-dot"></span>',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

export default function TrackPage() {
  const token = getToken();
  const [data, setData] = useState<PublicTrack | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activePoint, setActivePoint] = useState<ElevationSample | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const positionMarkerRef = useRef<L.Marker | null>(null);
  const elevationProfile = useMemo(
    () => buildElevationProfile(data?.track.points ?? []),
    [data]
  );
  const initialPoint = useMemo<ElevationSample | null>(() => {
    const firstPoint = elevationProfile.points[0];

    return firstPoint ? { ...firstPoint, gradientPercent: null } : null;
  }, [elevationProfile]);
  const selectedPoint = activePoint ?? initialPoint;

  useEffect(() => {
    if (!token) {
      setError(ui.track.notFound);
      setLoading(false);
      return;
    }

    let cancelled = false;

    getPublicTrack(token)
      .then((trackData) => {
        if (!cancelled) {
          setData(trackData);
        }
      })
      .catch((requestError: unknown) => {
        if (!cancelled) {
          setError(getErrorMessage(requestError));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    const container = mapContainerRef.current;

    if (!data || !container) {
      return;
    }

    const map = L.map(container, {
      zoomControl: false,
      attributionControl: true,
    });
    map.attributionControl.setPrefix(LEAFLET_ATTRIBUTION);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);

    const latLngs = data.track.points.map(
      ([lon, lat]) => [lat, lon] as [number, number]
    );

    if (latLngs.length) {
      const route = L.polyline(latLngs, {
        color: '#e53935',
        weight: 5,
      }).addTo(map);

      map.fitBounds(route.getBounds(), { padding: [24, 24] });

      if (latLngs.length >= 2) {
        const start = latLngs[0];
        const finish = latLngs[latLngs.length - 1];

        L.marker(start, { icon: createPointMarker(true) }).addTo(map);
        L.marker(finish, { icon: createPointMarker(false) }).addTo(map);
      }

      const firstPoint = elevationProfile.points[0];

      if (firstPoint) {
        positionMarkerRef.current = L.marker([firstPoint.lat, firstPoint.lon], {
          icon: createPositionMarker(),
          interactive: false,
          zIndexOffset: 1000,
        }).addTo(map);
      }
    }

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      positionMarkerRef.current = null;
      map.remove();
    };
  }, [data, elevationProfile]);

  useEffect(() => {
    if (positionMarkerRef.current && selectedPoint) {
      positionMarkerRef.current.setLatLng([
        selectedPoint.lat,
        selectedPoint.lon,
      ]);
    }
  }, [selectedPoint]);

  if (loading) {
    return (
      <div className="screen screen-centered">
        <p>{ui.track.loading}</p>
      </div>
    );
  }

  if (error || !data || !token) {
    return (
      <div className="screen screen-centered">
        <p className="message message-error">{error ?? ui.track.notFound}</p>
      </div>
    );
  }

  const downloadUrl = `/api/track/${encodeURIComponent(token)}/gpx`;
  const track = data.track;
  const hasElevationProfile = elevationProfile.points.length >= 2;
  const hasElevationGain =
    track.elevationGainM > 0 ||
    track.lowestElevM != null ||
    track.highestElevM != null;
  const stats: { label: string; value: string }[] = [
    { label: ui.track.distance, value: formatDistance(track.distanceM) },
    ...(hasElevationGain
      ? [
          {
            label: ui.track.elevation,
            value: formatElevationGain(track.elevationGainM),
          },
        ]
      : []),
    ...(track.avgGrade != null
      ? [
          {
            label: ui.track.avgGrade,
            value: `${formatNumber(track.avgGrade, 2)} %`,
          },
        ]
      : []),
    ...(track.maxGrade != null
      ? [
          {
            label: ui.track.maxGrade,
            value: `${formatNumber(track.maxGrade, 1)} %`,
          },
        ]
      : []),
    ...(track.lowestElevM != null
      ? [
          {
            label: ui.track.lowestElevation,
            value: `${formatNumber(track.lowestElevM, 0)} м`,
          },
        ]
      : []),
    ...(track.highestElevM != null
      ? [
          {
            label: ui.track.highestElevation,
            value: `${formatNumber(track.highestElevM, 0)} м`,
          },
        ]
      : []),
  ];

  return (
    <div className="track-page app-page">
      <header className="page-header track-header">
        <div>
          <h1>{ui.track.title}</h1>
          <p className="page-subtitle">{data.community.title}</p>
        </div>
        <span className="track-header-chip">
          {formatDistance(track.distanceM)}
        </span>
      </header>

      <div className="track-layout">
        <section className="track-map-card" aria-label={ui.track.mapLabel}>
          <div ref={mapContainerRef} className="map-container" />
        </section>

        <aside className="track-sidebar">
          {hasElevationProfile ? (
            <ElevationChart
              profile={elevationProfile}
              activePoint={selectedPoint}
              onActivePointChange={setActivePoint}
            />
          ) : (
            <section className="track-card track-chart-card track-chart-empty">
              <h2>{ui.track.elevationProfile}</h2>
              <p className="hint">{ui.track.noElevationData}</p>
            </section>
          )}

          <section className="track-card track-data-card">
            <div className="track-data-head">
              <h2>{ui.track.statsTitle}</h2>
              <span className="track-file-name" title={track.fileName}>
                {track.fileName}
              </span>
            </div>
            <div className="track-stats">
              {stats.map((stat) => (
                <div className="track-stat" key={stat.label}>
                  <span className="track-stat-label">{stat.label}</span>
                  <strong className="track-stat-value">{stat.value}</strong>
                </div>
              ))}
            </div>
            <a
              className="primary-button track-download"
              href={downloadUrl}
              download
            >
              {ui.track.download}
            </a>
          </section>
        </aside>
      </div>
    </div>
  );
}
