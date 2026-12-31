import { useCallback, useEffect, useRef, useState } from 'react';
import '@yandex/ymaps3-default-ui-theme/dist/esm/index.css';

import {
  getMapSession,
  reverseGeocodePlace,
  saveDraftPlace,
  type Coords,
  type Entity,
  type MapSession,
  type Place,
} from '../api/client';
import { ui } from '../i18n';
import { getErrorMessage } from '../utils/errors';
import { getWebApp, useMainButton } from '../utils/telegram';
import {
  loadYandexMaps,
  loadYandexZoomControl,
  withTimeout,
} from '../utils/yandexMaps';

const TITLE_BY_ENTITY: Record<Entity, string> = {
  start: ui.map.titleStart,
  weather: ui.map.titleWeather,
};

function parseEntity(value: string | null): Entity | null {
  return value === 'start' || value === 'weather' ? value : null;
}

function displayAddress(place: Place | null): string | null {
  if (!place) {
    return null;
  }

  if (place.text) {
    return place.text;
  }

  const parts = [place.description, place.name].filter(Boolean);

  return parts.length ? parts.join(', ') : place.name;
}

export default function MapPage() {
  const params = new URLSearchParams(window.location.search);
  const draftId = params.get('draft') ?? '';
  const entity = parseEntity(params.get('entity'));

  const [session, setSession] = useState<MapSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Coords | null>(null);
  const [address, setAddress] = useState<Place | null>(null);
  const [addressLoading, setAddressLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [mapStatus, setMapStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    'idle'
  );

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<YMaps3Map | null>(null);
  const markerRef = useRef<YMaps3Marker | null>(null);
  const clickHandlerRef = useRef<(lat: number, lon: number) => void>(() => undefined);
  const geocodeRequestId = useRef(0);

  const hasMainButton = Boolean(getWebApp()?.MainButton && getWebApp()?.initData);

  useEffect(() => {
    if (!draftId || !entity) {
      setFatalError(ui.map.invalidLink);
      setLoading(false);
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        const data = await getMapSession(draftId, entity);

        if (cancelled) {
          return;
        }

        setSession(data);
        setSelected(data.selected?.coords ?? null);
        setAddress(data.selected ?? null);
      } catch (requestError) {
        if (!cancelled) {
          setFatalError(getErrorMessage(requestError));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [draftId, entity]);

  const handleMapPick = useCallback(
    (lat: number, lon: number) => {
      setSelected({ lat, lon });
      setAddress(null);
      setError(null);
      setAddressLoading(true);

      const requestId = geocodeRequestId.current + 1;
      geocodeRequestId.current = requestId;

      void reverseGeocodePlace(draftId, { lat, lon })
        .then((place) => {
          if (requestId === geocodeRequestId.current) {
            setAddress(place);
          }
        })
        .catch((requestError: unknown) => {
          if (requestId === geocodeRequestId.current) {
            setAddress(null);
            setError(getErrorMessage(requestError));
          }
        })
        .finally(() => {
          if (requestId === geocodeRequestId.current) {
            setAddressLoading(false);
          }
        });
    },
    [draftId]
  );

  useEffect(() => {
    clickHandlerRef.current = (lat, lon) => {
      handleMapPick(lat, lon);
    };
  }, [handleMapPick]);

  useEffect(() => {
    if (!session || !entity) {
      return;
    }

    let cancelled = false;
    let map: YMaps3Map | null = null;

    setMapStatus('loading');

    (async () => {
      try {
        await loadYandexMaps(session.yandexMapsApiKey);

        if (cancelled) {
          return;
        }

        const ymaps3 = window.ymaps3;
        const container = mapContainerRef.current;

        if (!ymaps3 || !container) {
          throw new Error(ui.map.mapError);
        }

        await withTimeout(ymaps3.ready, 20_000, ui.map.mapError);

        if (cancelled) {
          return;
        }

        const initial = session.selected?.coords ?? session.community.city;

        map = new ymaps3.YMap(container, {
          location: {
            center: [initial.lon, initial.lat],
            zoom: 12,
          },
          distribution: false,
        });

        map.addChild(new ymaps3.YMapDefaultSchemeLayer());
        map.addChild(new ymaps3.YMapDefaultFeaturesLayer());
        map.addChild(
          new ymaps3.YMapListener({
            layer: 'any',
            onClick: (_object, event) => {
              if (cancelled) {
                return;
              }

              const [lon, lat] = event.coordinates;

              if (Number.isFinite(lat) && Number.isFinite(lon)) {
                clickHandlerRef.current(lat, lon);
              }
            },
          })
        );

        mapRef.current = map;

        if (!cancelled) {
          setMapStatus('ready');
        }

        try {
          const YMapZoomControl = await loadYandexZoomControl();

          if (cancelled) {
            return;
          }

          const zoomControls = new ymaps3.YMapControls({
            position: 'right',
            orientation: 'vertical',
          });

          zoomControls.addChild(new YMapZoomControl());
          map.addChild(zoomControls);
        } catch (zoomError) {
          console.error(
            'Не удалось добавить управление масштабом карты:',
            getErrorMessage(zoomError)
          );
        }
      } catch (mapError) {
        if (!cancelled) {
          setMapStatus('error');
          setError(getErrorMessage(mapError));
        }
      }
    })();

    return () => {
      cancelled = true;

      if (map) {
        map.destroy();
      }

      mapRef.current = null;
      markerRef.current = null;
    };
  }, [session, entity]);

  useEffect(() => {
    const map = mapRef.current;
    const ymaps3 = window.ymaps3;

    if (!map || !ymaps3 || mapStatus !== 'ready' || !selected) {
      return;
    }

    if (!markerRef.current) {
      const markerElement = document.createElement('div');
      markerElement.className = 'map-marker';
      markerRef.current = new ymaps3.YMapMarker(
        { coordinates: [selected.lon, selected.lat] },
        markerElement
      );
      map.addChild(markerRef.current);
    } else {
      markerRef.current.update({ coordinates: [selected.lon, selected.lat] });
    }
  }, [selected, mapStatus]);

  const handleGeolocation = useCallback(() => {
    if (!navigator.geolocation) {
      setError(ui.map.geolocationUnavailable);
      return;
    }

    setError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;

        mapRef.current?.setLocation({ center: [lon, lat], zoom: 15 });
        handleMapPick(lat, lon);
      },
      () => {
        setError(ui.map.geolocationFailed);
      },
      { enableHighAccuracy: true, timeout: 10_000 }
    );
  }, [handleMapPick]);

  const handleSubmit = useCallback(async () => {
    if (!selected || !entity || saving || saved) {
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await saveDraftPlace(draftId, entity, selected);
      setSaved(true);

      if (getWebApp()?.initData) {
        getWebApp()?.close();
      }
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }, [draftId, entity, selected, saving, saved]);

  const canSubmit = Boolean(session && selected) && !addressLoading && !saving && !saved;

  useMainButton({
    text: saving ? ui.map.saving : ui.map.submit,
    visible: Boolean(session) && !saved && !fatalError,
    enabled: canSubmit,
    onClick: () => {
      void handleSubmit();
    },
  });

  if (loading) {
    return (
      <div className="screen screen-centered">
        <p>{ui.common.loading}</p>
      </div>
    );
  }

  if (fatalError || !session || !entity) {
    return (
      <div className="screen screen-centered">
        <div className="message message-error">{fatalError ?? ui.map.invalidLink}</div>
      </div>
    );
  }

  const addressText = displayAddress(address);

  return (
    <div className="page map-page app-page">
      <header className="page-header">
        <h1>{TITLE_BY_ENTITY[entity]}</h1>
        <p className="page-subtitle">{session.community.title}</p>
      </header>

      <div className="map-wrapper">
        <div ref={mapContainerRef} className="map-container" />

        {mapStatus === 'loading' && (
          <div className="map-overlay">{ui.map.mapLoading}</div>
        )}

        {mapStatus === 'error' && (
          <div className="map-overlay map-overlay-error">{ui.map.mapError}</div>
        )}

        <button
          type="button"
          className="map-geo-button"
          onClick={handleGeolocation}
          disabled={mapStatus !== 'ready'}
        >
          {ui.map.geolocation}
        </button>
      </div>

      <section className="address-card">
        <h2>{ui.map.address}</h2>

        {addressLoading && <p className="hint">{ui.map.addressLoading}</p>}

        {!addressLoading && addressText && <p>{addressText}</p>}

        {!addressLoading && !addressText && <p className="hint">{ui.map.addressPrompt}</p>}

        {error && <p className="message message-error">{error}</p>}

        {saved && <p className="message message-success">{ui.map.saved}</p>}

        {!hasMainButton && !saved && (
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              void handleSubmit();
            }}
            disabled={!canSubmit}
          >
            {saving ? ui.map.saving : ui.map.submit}
          </button>
        )}
      </section>
    </div>
  );
}
