import { useEffect, useState } from 'react';

import {
  disconnectRepostDestination,
  getRepostCommunities,
  getRepostCommunity,
  getVkConnectUrl,
  setRepostDestinationEnabled,
  type RepostCommunity,
} from '../api/client';
import { ui } from '../i18n';
import { getErrorMessage } from '../utils/errors';
import { getWebApp } from '../utils/telegram';

export default function RepostsPage() {
  const initialCommunityId = new URLSearchParams(window.location.search).get(
    'community'
  );

  const [communities, setCommunities] = useState<RepostCommunity[]>([]);
  const [selected, setSelected] = useState<RepostCommunity | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [vkGroupInput, setVkGroupInput] = useState('');
  const [vkBusy, setVkBusy] = useState<string | null>(null);

  useEffect(() => {
    getWebApp()?.MainButton?.hide();
  }, []);

  const applyUpdated = (community: RepostCommunity): void => {
    setSelected(community);
    setCommunities((current) =>
      current.map((item) => (item.id === community.id ? community : item))
    );
  };

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const list = await getRepostCommunities();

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
          const community = await getRepostCommunity(targetId);

          if (!cancelled) {
            setSelected(community);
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

    try {
      const community = await getRepostCommunity(communityId);
      setSelected(community);
      setVkGroupInput('');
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
    setVkGroupInput('');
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

  const toggleDestination = async (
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
      const updated = await setRepostDestinationEnabled(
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

  const disconnectDestination = async (
    targetId: string,
    name: string
  ): Promise<void> => {
    if (!selected || vkBusy) {
      return;
    }

    if (!window.confirm(ui.settings.vkDisconnectConfirm(name))) {
      return;
    }

    setVkBusy(`disconnect:${targetId}`);
    setError(null);
    setNotice(null);

    try {
      const updated = await disconnectRepostDestination(selected.id, targetId);
      applyUpdated(updated);
      setNotice(ui.settings.saved);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setVkBusy(null);
    }
  };

  const refreshStatus = async (): Promise<void> => {
    if (!selected || vkBusy) {
      return;
    }

    setVkBusy('refresh');
    setError(null);
    setNotice(null);

    try {
      const updated = await getRepostCommunity(selected.id);
      applyUpdated(updated);
      setVkGroupInput('');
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
          <h1>{selected ? selected.title : ui.reposts.title}</h1>
        </div>
        {selected?.channelUsername && (
          <p className="page-subtitle">@{selected.channelUsername}</p>
        )}
      </header>

      {error && <p className="message message-error">{error}</p>}
      {notice && <p className="message message-success">{notice}</p>}

      {!selected && (
        <>
          <p className="hint">{ui.reposts.intro}</p>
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
                    {community.destinations.length
                      ? ui.reposts.destinationsCount(
                          community.destinations.length
                        )
                      : ui.reposts.noDestinations}
                  </span>
                </button>
              ))}
            </div>
          </section>
        </>
      )}

      {selected && (
        <section className="settings-section">
          <h2>{ui.settings.vkSection}</h2>
          <p className="hint">{ui.settings.vkHint}</p>

          {!selected.providers.vk.configured ? (
            <p className="message message-warning">
              {ui.settings.vkNotConfigured}
            </p>
          ) : (
            <>
              {selected.destinations.length === 0 ? (
                <p className="hint">{ui.settings.vkNotConnected}</p>
              ) : (
                <>
                  <span className="field-label">
                    {ui.settings.vkConnectedGroup}
                  </span>
                  {selected.destinations.map((destination) => {
                    const name = destination.name;

                    return (
                      <div className="vk-target" key={destination.id}>
                        <div className="field">
                          <span className="field-label">{name}</span>
                          <span
                            className={
                              destination.needsReconnect
                                ? 'badge badge-warn'
                                : destination.enabled
                                  ? 'badge badge-ok'
                                  : 'badge badge-muted'
                            }
                          >
                            {destination.needsReconnect
                              ? ui.settings.vkNeedsReconnect
                              : destination.enabled
                                ? ui.settings.vkEnabled
                                : ui.settings.vkDisabled}
                          </span>
                          {destination.lastError && (
                            <span className="hint">
                              {ui.settings.vkLastError(destination.lastError)}
                            </span>
                          )}
                        </div>

                        <label className="activity-type-option">
                          <input
                            type="checkbox"
                            checked={destination.enabled}
                            disabled={
                              vkBusy !== null ||
                              (destination.needsReconnect && !destination.enabled)
                            }
                            onChange={() => {
                              void toggleDestination(
                                destination.id,
                                destination.enabled
                              );
                            }}
                          />
                          <span>{ui.settings.vkEnableLabel}</span>
                        </label>

                        <button
                          type="button"
                          className="link-button link-button-danger"
                          onClick={() => {
                            void disconnectDestination(destination.id, name);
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
                  : selected.destinations.length
                    ? ui.settings.vkAddButton
                    : ui.settings.vkConnectButton}
              </button>

              <button
                type="button"
                className="link-button"
                onClick={() => {
                  void refreshStatus();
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
      )}
    </div>
  );
}
