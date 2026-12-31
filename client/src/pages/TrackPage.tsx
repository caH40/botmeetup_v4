import { useEffect, useRef, useState } from 'react';

import { getPublicTrack, type PublicTrack } from '../api/client';
import { ui } from '../i18n';
import { getErrorMessage } from '../utils/errors';
import { loadYandexMaps, withTimeout } from '../utils/yandexMaps';

function getToken(): string | null {
  const match = window.location.pathname.match(/^\/track\/([^/]+)\/?$/);

  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

function formatDistance(distanceM: number): string {
  const km = Number((distanceM / 1000).toFixed(1));

  return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(km)} км`;
}

function getMapView(points: [number, number][]): {
  center: [number, number];
  zoom: number;
} {
  const lons = points.map(([lon]) => lon);
  const lats = points.map(([, lat]) => lat);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const span = Math.max(maxLon - minLon, maxLat - minLat, 0.002);
  const zoom = Math.min(16, Math.max(4, Math.floor(Math.log2(360 / span / 2.5))));

  return {
    center: [(minLon + maxLon) / 2, (minLat + maxLat) / 2],
    zoom,
  };
}

export default function TrackPage() {
  const token = getToken();
  const [data, setData] = useState<PublicTrack | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mapStatus, setMapStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    'idle'
  );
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
    if (!data || !data.map.yandexMapsApiKey || !mapContainerRef.current) {
      return;
    }

    let cancelled = false;
    let map: YMaps3Map | null = null;
    setMapStatus('loading');

    (async () => {
      try {
        const apiKey = data.map.yandexMapsApiKey;

        if (!apiKey) {
          return;
        }

        await loadYandexMaps(apiKey);

        if (cancelled) {
          return;
        }

        const ymaps3 = window.ymaps3;
        const container = mapContainerRef.current;

        if (!ymaps3 || !container) {
          throw new Error(ui.track.mapError);
        }

        await withTimeout(ymaps3.ready, 20_000, ui.track.mapError);

        if (cancelled) {
          return;
        }

        const view = getMapView(data.track.points);
        map = new ymaps3.YMap(container, {
          location: { center: view.center, zoom: view.zoom },
        });
        map.addChild(new ymaps3.YMapDefaultSchemeLayer());
        map.addChild(new ymaps3.YMapDefaultFeaturesLayer());
        map.addChild(
          new ymaps3.YMapFeature({
            geometry: { type: 'LineString', coordinates: data.track.points },
            style: { stroke: [{ width: 5, color: '#e53935' }] },
          })
        );

        const points = data.track.points;
        const edgePoints = [points[0], points[points.length - 1]];

        if (points.length >= 2) {
          edgePoints.forEach((point, index) => {
            const markerElement = document.createElement('div');
            markerElement.className = `track-point ${index === 0 ? 'track-point-start' : 'track-point-finish'}`;
            markerElement.textContent = index === 0 ? 'С' : 'Ф';
            map?.addChild(
              new ymaps3.YMapMarker(
                { coordinates: point as [number, number] },
                markerElement
              )
            );
          });
        }

        if (!cancelled) {
          setMapStatus('ready');
        }
      } catch {
        if (!cancelled) {
          setMapStatus('error');
        }
      }
    })();

    return () => {
      cancelled = true;
      map?.destroy();
      map = null;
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

  const canShowMap = Boolean(data.map.yandexMapsApiKey) && mapStatus !== 'error';
  const downloadUrl = `/api/track/${encodeURIComponent(token)}/gpx`;

  return (
    <div className="page track-page app-page">
      <header className="page-header">
        <h1>{ui.track.title}</h1>
        <p className="page-subtitle">{data.community.title}</p>
      </header>

      {canShowMap ? (
        <div className="map-wrapper track-map-wrapper">
          <div ref={mapContainerRef} className="map-container" />
          {mapStatus === 'loading' && (
            <div className="map-overlay">{ui.track.loading}</div>
          )}
        </div>
      ) : (
        <img
          className="track-image"
          src={data.track.imageUrl}
          alt={ui.track.title}
        />
      )}

      <section className="settings-section">
        <div className="track-stats">
          <div>
            <div className="field-label">{ui.track.distance}</div>
            <strong>{formatDistance(data.track.distanceM)}</strong>
          </div>
          {data.track.elevationGainM > 0 && (
            <div>
              <div className="field-label">{ui.track.elevation}</div>
              <strong>+{Math.round(data.track.elevationGainM)} м</strong>
            </div>
          )}
        </div>

        <a className="primary-button track-download" href={downloadUrl} download>
          {ui.track.download}
        </a>

        {!canShowMap && (
          <p className="hint">
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer"
            >
              {ui.track.attribution}
            </a>
          </p>
        )}
      </section>
    </div>
  );
}
