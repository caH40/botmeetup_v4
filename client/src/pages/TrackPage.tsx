import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import { getPublicTrack, type PublicTrack } from '../api/client';
import { ui } from '../i18n';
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

export default function TrackPage() {
  const token = getToken();
  const [data, setData] = useState<PublicTrack | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);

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
      zoomControl: true,
      attributionControl: true,
    });
    map.attributionControl.setPrefix(LEAFLET_ATTRIBUTION);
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
    }

    return () => {
      map.remove();
    };
  }, [data]);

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
    <div className="page track-page app-page">
      <header className="page-header">
        <h1>{ui.track.title}</h1>
        <p className="page-subtitle">{data.community.title}</p>
      </header>

      <div className="map-wrapper track-map-wrapper">
        <div ref={mapContainerRef} className="map-container" />
      </div>

      <section className="settings-section">
        <div className="track-stats">
          {stats.map((stat) => (
            <div key={stat.label}>
              <div className="field-label">{stat.label}</div>
              <strong>{stat.value}</strong>
            </div>
          ))}
        </div>

        <a className="primary-button track-download" href={downloadUrl} download>
          {ui.track.download}
        </a>
      </section>
    </div>
  );
}
