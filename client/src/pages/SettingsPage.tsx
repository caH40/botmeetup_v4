import { useEffect, useMemo, useState } from 'react';

import {
  disconnectVkTarget,
  getCommunitySettings,
  getOwnedCommunities,
  getVkConnectUrl,
  searchCities,
  setVkSyncEnabled,
  updateCommunityBasic,
  updateCommunityKeys,
  type City,
  type CityResult,
  type ActivityType,
  type CommunityKeys,
  type CommunitySettings,
} from '../api/client';
import { ui } from '../i18n';
import { getErrorMessage } from '../utils/errors';
import { getWebApp } from '../utils/telegram';

type KeyField = keyof CommunityKeys;

const KEY_FIELDS: KeyField[] = [
  'yandexMapsApiKey',
  'yandexGeocoderApiKey',
  'openWeatherApiKey',
];

const EMPTY_KEY_INPUTS: Record<KeyField, string> = {
  yandexMapsApiKey: '',
  yandexGeocoderApiKey: '',
  openWeatherApiKey: '',
};

const ACTIVITY_TYPE_ORDER: ActivityType[] = [
  'road',
  'mtb',
  'gravel',
  'run',
  'hiking',
];

function getTimezoneOptions(current: string): string[] {
  const intl = Intl as unknown as {
    supportedValuesOf?: (key: string) => string[];
  };
  let zones: string[];

  try {
    zones = intl.supportedValuesOf?.('timeZone') ?? [];
  } catch {
    zones = [];
  }

  if (!zones.length) {
    zones = ['Europe/Moscow', 'UTC'];
  }

  if (current && !zones.includes(current)) {
    zones = [current, ...zones];
  }

  return zones;
}

function keyStatus(community: CommunitySettings, field: KeyField): string {
  if (community.keys[field]) {
    return ui.settings.keyStatus.own;
  }

  if (community.effectiveKeys[field]) {
    return ui.settings.keyStatus.fallback;
  }

  return ui.settings.keyStatus.missing;
}

function keyStatusClass(community: CommunitySettings, field: KeyField): string {
  if (community.keys[field]) {
    return 'badge badge-ok';
  }

  if (community.effectiveKeys[field]) {
    return 'badge badge-warn';
  }

  return 'badge badge-muted';
}

export default function SettingsPage() {
  const initialCommunityId = new URLSearchParams(window.location.search).get(
    'community'
  );

  const [communities, setCommunities] = useState<CommunitySettings[]>([]);
  const [selected, setSelected] = useState<CommunitySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<CityResult[]>([]);
  const [searchingCity, setSearchingCity] = useState(false);
  const [pickedCity, setPickedCity] = useState<City | null>(null);
  const [timezone, setTimezone] = useState('');
  const [savingBasic, setSavingBasic] = useState(false);

  const [keyInputs, setKeyInputs] = useState<Record<KeyField, string>>({
    ...EMPTY_KEY_INPUTS,
  });
  const [savingKeys, setSavingKeys] = useState(false);
  const [activityTypes, setActivityTypes] = useState<ActivityType[]>([]);
  const [savingActivityTypes, setSavingActivityTypes] = useState(false);
  const [vkGroupInput, setVkGroupInput] = useState('');
  const [vkBusy, setVkBusy] = useState<string | null>(null);

  const timezoneOptions = useMemo(() => getTimezoneOptions(timezone), [timezone]);

  useEffect(() => {
    getWebApp()?.MainButton?.hide();
  }, []);

  const fillSelected = (community: CommunitySettings): void => {
    setSelected(community);
    setPickedCity(community.city);
    setTimezone(community.timezone ?? '');
    setCityQuery('');
    setCityResults([]);
    setKeyInputs({ ...EMPTY_KEY_INPUTS });
    setActivityTypes(community.activityTypes ?? []);
    setVkGroupInput('');
  };

  const applyUpdated = (community: CommunitySettings): void => {
    setSelected(community);
    setCommunities((current) =>
      current.map((item) => (item.id === community.id ? community : item))
    );
    setPickedCity(community.city);
    setTimezone(community.timezone ?? '');
    setActivityTypes(community.activityTypes ?? []);
  };

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const list = await getOwnedCommunities();

        if (cancelled) {
          return;
        }

        setCommunities(list);

        const targetId =
          initialCommunityId && list.some((item) => item.id === initialCommunityId)
            ? initialCommunityId
            : list.length === 1
              ? list[0].id
              : null;

        if (targetId) {
          const community = await getCommunitySettings(targetId);

          if (!cancelled) {
            fillSelected(community);
          }
        }
      } catch (requestError) {
        if (!cancelled) {
          setError(getErrorMessage(requestError));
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
  }, []);

  const openCommunity = async (communityId: string): Promise<void> => {
    setLoadingDetails(true);
    setError(null);
    setNotice(null);
    setSelected(null);

    try {
      const community = await getCommunitySettings(communityId);
      fillSelected(community);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoadingDetails(false);
    }
  };

  const goBack = (): void => {
    setSelected(null);
    setError(null);
    setNotice(null);
    setCityQuery('');
    setCityResults([]);
    setPickedCity(null);
    setTimezone('');
    setKeyInputs({ ...EMPTY_KEY_INPUTS });
    setActivityTypes([]);
    setVkGroupInput('');
  };

  const handleCitySearch = async (): Promise<void> => {
    if (!selected) {
      return;
    }

    const query = cityQuery.trim();

    if (query.length < 2) {
      setError(ui.settings.cityTooShort);
      return;
    }

    setSearchingCity(true);
    setError(null);
    setNotice(null);
    setCityResults([]);

    try {
      const results = await searchCities(query, selected.id);
      setCityResults(results);

      if (!results.length) {
        setError(ui.settings.cityNotFound);
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSearchingCity(false);
    }
  };

  const selectCity = (result: CityResult): void => {
    setPickedCity({
      name: result.name,
      lat: result.coords.lat,
      lon: result.coords.lon,
    });

    if (result.timezone) {
      setTimezone(result.timezone);
    }

    setCityResults([]);
    setCityQuery('');
    setError(null);
  };

  const saveBasic = async (): Promise<void> => {
    if (!selected || savingBasic) {
      return;
    }

    if (!pickedCity && !timezone) {
      setError(ui.settings.noBasic);
      return;
    }

    setSavingBasic(true);
    setError(null);
    setNotice(null);

    try {
      const updated = await updateCommunityBasic(selected.id, {
        ...(pickedCity ? { city: pickedCity } : {}),
        ...(timezone ? { timezone } : {}),
      });

      applyUpdated(updated);
      setNotice(ui.settings.saved);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSavingBasic(false);
    }
  };

  const saveKeys = async (): Promise<void> => {
    if (!selected || savingKeys) {
      return;
    }

    const payload: Partial<Record<KeyField, string>> = {};

    for (const field of KEY_FIELDS) {
      const value = keyInputs[field].trim();

      if (value) {
        payload[field] = value;
      }
    }

    if (!Object.keys(payload).length) {
      setError(ui.settings.noKeys);
      return;
    }

    setSavingKeys(true);
    setError(null);
    setNotice(null);

    try {
      const updated = await updateCommunityKeys(selected.id, payload);
      applyUpdated(updated);
      setKeyInputs({ ...EMPTY_KEY_INPUTS });
      setNotice(ui.settings.saved);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSavingKeys(false);
    }
  };

  const toggleActivityType = (type: ActivityType): void => {
    setActivityTypes((current) =>
      current.includes(type)
        ? current.filter((item) => item !== type)
        : [...current, type]
    );
  };

  const saveActivityTypes = async (): Promise<void> => {
    if (!selected || savingActivityTypes) {
      return;
    }

    if (!activityTypes.length) {
      setError(ui.settings.activityTypesNeedOne);
      return;
    }

    setSavingActivityTypes(true);
    setError(null);
    setNotice(null);

    try {
      const updated = await updateCommunityBasic(selected.id, { activityTypes });
      applyUpdated(updated);
      setNotice(ui.settings.saved);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSavingActivityTypes(false);
    }
  };

  const startVkConnect = async (): Promise<void> => {
    if (!selected || vkBusy) {
      return;
    }

    const group = vkGroupInput.trim();

    if (!group) {
      setError(ui.settings.vkGroupRequired);
      return;
    }

    setVkBusy('connect');
    setError(null);
    setNotice(null);

    try {
      const url = await getVkConnectUrl(selected.id, group);
      const webApp = getWebApp();

      if (webApp) {
        webApp.openLink(url);
      } else {
        window.location.assign(url);
      }

      setNotice(ui.settings.vkOpenHint);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setVkBusy(null);
    }
  };

  const toggleVk = async (
    targetId: string,
    currentlyEnabled: boolean
  ): Promise<void> => {
    if (!selected || vkBusy) {
      return;
    }

    setVkBusy(`toggle:${targetId}`);
    setError(null);
    setNotice(null);

    try {
      const updated = await setVkSyncEnabled(
        selected.id,
        targetId,
        !currentlyEnabled
      );
      applyUpdated(updated);
      setNotice(ui.settings.saved);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setVkBusy(null);
    }
  };

  const disconnectVk = async (
    targetId: string,
    groupName: string
  ): Promise<void> => {
    if (!selected || vkBusy) {
      return;
    }

    if (!window.confirm(ui.settings.vkDisconnectConfirm(groupName))) {
      return;
    }

    setVkBusy(`disconnect:${targetId}`);
    setError(null);
    setNotice(null);

    try {
      const updated = await disconnectVkTarget(selected.id, targetId);
      applyUpdated(updated);
      setNotice(ui.settings.saved);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setVkBusy(null);
    }
  };

  const refreshVkStatus = async (): Promise<void> => {
    if (!selected || vkBusy) {
      return;
    }

    setVkBusy('refresh');
    setError(null);
    setNotice(null);

    try {
      const updated = await getCommunitySettings(selected.id);
      applyUpdated(updated);

      if (updated.vk.targets.length) {
        setVkGroupInput('');
      }

      setNotice(ui.settings.saved);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setVkBusy(null);
    }
  };

  if (loading || loadingDetails) {
    return (
      <div className="screen screen-centered">
        <p>{ui.common.loading}</p>
      </div>
    );
  }

  return (
    <div className="page settings-page app-page">
      <header className="page-header">
        <div className="header-row">
          {selected && (
            <button type="button" className="link-button" onClick={goBack}>
              {ui.common.back}
            </button>
          )}
          <h1>{selected ? selected.title : ui.settings.title}</h1>
        </div>
        {selected?.channelUsername && (
          <p className="page-subtitle">@{selected.channelUsername}</p>
        )}
      </header>

      {error && <p className="message message-error">{error}</p>}
      {notice && <p className="message message-success">{notice}</p>}

      {!selected && (
        <section className="settings-section">
          <h2>{ui.settings.communitiesTitle}</h2>

          {communities.length === 0 && (
            <p className="hint">{ui.settings.noCommunities}</p>
          )}

          <div className="community-list">
            {communities.map((community) => (
              <button
                key={community.id}
                type="button"
                className="community-card"
                onClick={() => {
                  void openCommunity(community.id);
                }}
              >
                <span className="community-title">{community.title}</span>
                <span className="hint">
                  {community.city?.name ?? ui.settings.cityNotSet}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {selected && (
        <>
          <p className="hint">
            {selected.sharedKeysAvailable
              ? ui.settings.sharedQuotaHint(
                  selected.sharedLimits.openWeather,
                  selected.sharedLimits.geocoder,
                  selected.sharedLimits.maps
                )
              : ui.settings.sharedKeysUnavailable}
          </p>

          <section className="settings-section">
            <h2>{ui.settings.basicSection}</h2>

            <div className="field">
              <span className="field-label">{ui.settings.currentCity}</span>
              <span>{selected.city?.name ?? ui.settings.cityNotSet}</span>
              {pickedCity && <span className="hint">{ui.settings.selectedCity(pickedCity.name)}</span>}
            </div>

            <form
              className="city-search"
              onSubmit={(event) => {
                event.preventDefault();
                void handleCitySearch();
              }}
            >
              <label className="field-label" htmlFor="city-search-input">
                {ui.settings.city}
              </label>
              <div className="city-search-row">
                <input
                  id="city-search-input"
                  className="text-input"
                  type="text"
                  value={cityQuery}
                  onChange={(event) => setCityQuery(event.target.value)}
                  placeholder={ui.settings.cityPlaceholder}
                  autoComplete="off"
                />
                <button
                  type="submit"
                  className="secondary-button"
                  disabled={searchingCity}
                >
                  {searchingCity ? ui.settings.searching : ui.settings.find}
                </button>
              </div>
            </form>

            {cityResults.length > 0 && (
              <div className="city-results">
                {cityResults.map((result, index) => (
                  <button
                    key={`${result.coords.lat}-${result.coords.lon}-${index}`}
                    type="button"
                    className="city-result"
                    onClick={() => selectCity(result)}
                  >
                    <span>{result.text}</span>
                    {result.timezone && <span className="hint">{result.timezone}</span>}
                  </button>
                ))}
              </div>
            )}

            <div className="field">
              <label className="field-label" htmlFor="timezone-select">
                {ui.settings.timezone}
              </label>
              <select
                id="timezone-select"
                className="text-input"
                value={timezone}
                onChange={(event) => setTimezone(event.target.value)}
              >
                {timezone === '' && (
                  <option value="">{ui.settings.timezoneNotSelected}</option>
                )}
                {timezoneOptions.map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="primary-button"
              onClick={() => {
                void saveBasic();
              }}
              disabled={savingBasic || (!pickedCity && !timezone)}
            >
              {savingBasic ? ui.common.saving : ui.settings.saveBasic}
            </button>
          </section>

          <section className="settings-section">
            <h2>{ui.settings.keysSection}</h2>
            <p className="hint">{ui.settings.keysHint}</p>

            {KEY_FIELDS.map((field) => (
              <div className="field" key={field}>
                <div className="field-header">
                  <label className="field-label" htmlFor={`key-${field}`}>
                    {ui.settings.keyLabels[field]}
                  </label>
                  <span className={keyStatusClass(selected, field)}>
                    {keyStatus(selected, field)}
                  </span>
                </div>
                <input
                  id={`key-${field}`}
                  className="text-input"
                  type="password"
                  value={keyInputs[field]}
                  onChange={(event) =>
                    setKeyInputs((current) => ({
                      ...current,
                      [field]: event.target.value,
                    }))
                  }
                  placeholder={ui.settings.keyPlaceholder}
                  autoComplete="off"
                />
                <span className="hint">{ui.settings.keyHints[field]}</span>
              </div>
            ))}

            <button
              type="button"
              className="primary-button"
              onClick={() => {
                void saveKeys();
              }}
              disabled={
                savingKeys ||
                KEY_FIELDS.every((field) => keyInputs[field].trim().length === 0)
              }
            >
              {savingKeys ? ui.common.saving : ui.settings.saveKeys}
            </button>
          </section>

          <section className="settings-section">
            <h2>{ui.settings.activityTypesSection}</h2>
            <p className="hint">{ui.settings.activityTypesHint}</p>

            <div className="activity-type-list">
              {ACTIVITY_TYPE_ORDER.map((type) => (
                <label className="activity-type-option" key={type}>
                  <input
                    type="checkbox"
                    checked={activityTypes.includes(type)}
                    onChange={() => toggleActivityType(type)}
                  />
                  <span>{ui.settings.activityTypes[type]}</span>
                </label>
              ))}
            </div>

            <button
              type="button"
              className="primary-button"
              onClick={() => {
                void saveActivityTypes();
              }}
              disabled={savingActivityTypes || activityTypes.length === 0}
            >
              {savingActivityTypes ? ui.common.saving : ui.settings.saveActivityTypes}
            </button>
          </section>

          <section className="settings-section">
            <h2>{ui.settings.vkSection}</h2>
            <p className="hint">{ui.settings.vkHint}</p>

            {!selected.vk.configured ? (
              <p className="message message-warning">{ui.settings.vkNotConfigured}</p>
            ) : (
              <>
                {selected.vk.targets.length === 0 ? (
                  <p className="hint">{ui.settings.vkNotConnected}</p>
                ) : (
                  <>
                    <span className="field-label">
                      {ui.settings.vkConnectedGroup}
                    </span>
                    {selected.vk.targets.map((target) => {
                      const groupName =
                        target.group.name ?? `ID ${target.group.id}`;

                      return (
                        <div className="vk-target" key={target.id}>
                          <div className="field">
                            <span className="field-label">{groupName}</span>
                            <span
                              className={
                                target.needsReconnect
                                  ? 'badge badge-warn'
                                  : target.enabled
                                    ? 'badge badge-ok'
                                    : 'badge badge-muted'
                              }
                            >
                              {target.needsReconnect
                                ? ui.settings.vkNeedsReconnect
                                : target.enabled
                                  ? ui.settings.vkEnabled
                                  : ui.settings.vkDisabled}
                            </span>
                            {target.lastError && (
                              <span className="hint">
                                {ui.settings.vkLastError(target.lastError)}
                              </span>
                            )}
                          </div>

                          <label className="activity-type-option">
                            <input
                              type="checkbox"
                              checked={target.enabled}
                              disabled={
                                vkBusy !== null ||
                                (target.needsReconnect && !target.enabled)
                              }
                              onChange={() => {
                                void toggleVk(target.id, target.enabled);
                              }}
                            />
                            <span>{ui.settings.vkEnableLabel}</span>
                          </label>

                          <button
                            type="button"
                            className="link-button link-button-danger"
                            onClick={() => {
                              void disconnectVk(target.id, groupName);
                            }}
                            disabled={vkBusy !== null}
                          >
                            {ui.settings.vkDisconnectButton}
                          </button>
                        </div>
                      );
                    })}
                  </>
                )}

                <div className="field">
                  <label className="field-label" htmlFor="vk-group-input">
                    {ui.settings.vkGroupLabel}
                  </label>
                  <input
                    id="vk-group-input"
                    className="text-input"
                    type="text"
                    value={vkGroupInput}
                    onChange={(event) => setVkGroupInput(event.target.value)}
                    placeholder={ui.settings.vkGroupPlaceholder}
                    autoComplete="off"
                  />
                  <span className="hint">{ui.settings.vkGroupHint}</span>
                </div>

                <button
                  type="button"
                  className="primary-button"
                  onClick={() => {
                    void startVkConnect();
                  }}
                  disabled={vkBusy !== null || !vkGroupInput.trim()}
                >
                  {vkBusy === 'connect'
                    ? ui.settings.vkOpening
                    : selected.vk.targets.length
                      ? ui.settings.vkAddButton
                      : ui.settings.vkConnectButton}
                </button>

                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    void refreshVkStatus();
                  }}
                  disabled={vkBusy !== null}
                >
                  {vkBusy === 'refresh'
                    ? ui.common.loading
                    : ui.settings.vkCheckStatus}
                </button>
              </>
            )}
          </section>

          <section className="settings-section">
            <p className={selected.canCreateAnnouncement ? 'hint' : 'message message-warning'}>
              {selected.canCreateAnnouncement
                ? ui.settings.canCreate
                : ui.settings.cannotCreate}
            </p>
            <p className="hint">
              {selected.canUseWeather
                ? ui.settings.weatherAvailable
                : ui.settings.weatherUnavailable}
            </p>
          </section>
        </>
      )}
    </div>
  );
}
