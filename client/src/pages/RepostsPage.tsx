import { useEffect, useState } from 'react';

import {
  disconnectRepostDestination,
  getRepostCommunities,
  getRepostCommunity,
  getVkConnectUrl,
  requestTelegramTargetConnect,
  setRepostDestinationEnabled,
  setRepostErrorNotifications,
  type RepostCommunity,
  type RepostDestination,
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
  const [busy, setBusy] = useState<string | null>(null);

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
    if (!selected || busy) {
      return;
    }

    const group = vkGroupInput.trim();

    if (!group) {
      setError(ui.settings.vkGroupRequired);
      return;
    }

    setBusy('connect');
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
      setBusy(null);
    }
  };

  const startTelegramConnect = async (
    kind: 'channel' | 'group'
  ): Promise<void> => {
    if (!selected || busy) {
      return;
    }

    setBusy(`telegram-connect:${kind}`);
    setError(null);
    setNotice(null);

    try {
      await requestTelegramTargetConnect(selected.id, kind);
      setNotice(ui.settings.telegramRequestSent);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(null);
    }
  };

  const reconnectVk = async (
    destination: RepostDestination
  ): Promise<void> => {
    if (!selected || busy || destination.provider !== 'vk') {
      return;
    }

    setBusy(`vk-reconnect:${destination.id}`);
    setError(null);
    setNotice(null);

    try {
      const url = await getVkConnectUrl(
        selected.id,
        String(destination.externalId)
      );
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
      setBusy(null);
    }
  };

  const toggleDestination = async (
    targetId: string,
    currentlyEnabled: boolean
  ): Promise<void> => {
    if (!selected || busy) {
      return;
    }

    setBusy(`toggle:${targetId}`);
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
      setBusy(null);
    }
  };

  const disconnectDestination = async (
    targetId: string,
    name: string,
    provider: RepostDestination['provider']
  ): Promise<void> => {
    if (!selected || busy) {
      return;
    }

    const confirmMessage =
      provider === 'telegram'
        ? ui.settings.telegramDisconnectConfirm(name)
        : ui.settings.vkDisconnectConfirm(name);

    if (!window.confirm(confirmMessage)) {
      return;
    }

    setBusy(`disconnect:${targetId}`);
    setError(null);
    setNotice(null);

    try {
      const updated = await disconnectRepostDestination(selected.id, targetId);
      applyUpdated(updated);
      setNotice(ui.settings.saved);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(null);
    }
  };

  const refreshStatus = async (): Promise<void> => {
    if (!selected || busy) {
      return;
    }

    setBusy('refresh');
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
      setBusy(null);
    }
  };

  const toggleErrorNotifications = async (
    currentlyEnabled: boolean
  ): Promise<void> => {
    if (!selected || busy) {
      return;
    }

    setBusy('repost-notifications');
    setError(null);
    setNotice(null);

    try {
      const updated = await setRepostErrorNotifications(
        selected.id,
        !currentlyEnabled
      );
      applyUpdated(updated);
      setNotice(ui.settings.saved);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(null);
    }
  };

  if (loading || loadingDetails) {
    return (
      <div className="screen screen-centered">
        <p>{ui.common.loading}</p>
      </div>
    );
  }

  const vkDestinations =
    selected?.destinations.filter((destination) => destination.provider === 'vk') ?? [];
  const telegramDestinations =
    selected?.destinations.filter((destination) => destination.provider === 'telegram') ?? [];

  const renderDestination = (destination: RepostDestination) => {
    const isTelegram = destination.provider === 'telegram';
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
          {isTelegram && destination.chatType && (
            <span className="hint">
              {destination.chatType === 'channel'
                ? ui.settings.telegramChannel
                : ui.settings.telegramGroup}
            </span>
          )}
          {destination.lastError && (
            <span className="hint">
              {isTelegram
                ? ui.settings.telegramLastError(destination.lastError)
                : ui.settings.vkLastError(destination.lastError)}
            </span>
          )}
        </div>

        <label className="activity-type-option">
          <input
            type="checkbox"
            checked={destination.enabled}
            disabled={
              busy !== null ||
              (destination.needsReconnect && !destination.enabled)
            }
            onChange={() => {
              void toggleDestination(destination.id, destination.enabled);
            }}
          />
          <span>
            {isTelegram
              ? ui.settings.telegramEnableLabel
              : ui.settings.vkEnableLabel}
          </span>
        </label>

        <div className="repost-destination-actions">
          {destination.provider === 'vk' && destination.needsReconnect && (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                void reconnectVk(destination);
              }}
              disabled={busy !== null}
            >
              {busy === `vk-reconnect:${destination.id}`
                ? ui.settings.vkOpening
                : ui.settings.vkReconnectButton}
            </button>
          )}

          <button
            type="button"
            className="link-button link-button-danger"
            onClick={() => {
              void disconnectDestination(
                destination.id,
                name,
                destination.provider
              );
            }}
            disabled={busy !== null}
          >
            {ui.settings.vkDisconnectButton}
          </button>
        </div>
      </div>
    );
  };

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
        <>
          <div className="repost-refresh-row">
            <button
              type="button"
              className="link-button"
              onClick={() => {
                void refreshStatus();
              }}
              disabled={busy !== null}
            >
              {busy === 'refresh'
                ? ui.common.loading
                : ui.settings.vkCheckStatus}
            </button>
          </div>

          <section className="settings-section">
            <h2>{ui.settings.repostErrorNotificationsSection}</h2>
            <label className="activity-type-option">
              <input
                type="checkbox"
                checked={selected.repostErrorNotifications}
                disabled={busy !== null}
                onChange={() => {
                  void toggleErrorNotifications(
                    selected.repostErrorNotifications
                  );
                }}
              />
              <span>{ui.settings.repostErrorNotificationsLabel}</span>
            </label>
            <p className="hint">
              {ui.settings.repostErrorNotificationsHint}
            </p>
          </section>

          <section className="settings-section">
            <h2>{ui.settings.telegramSection}</h2>
            <p className="hint">{ui.settings.telegramHint}</p>

            {!selected.providers.telegram.configured ? (
              <p className="message message-warning">
                {ui.settings.telegramNotConfigured}
              </p>
            ) : (
              <>
                {telegramDestinations.length === 0 ? (
                  <p className="hint">{ui.settings.telegramNotConnected}</p>
                ) : (
                  <>
                    <span className="field-label">
                      {ui.settings.telegramConnected}
                    </span>
                    {telegramDestinations.map(renderDestination)}
                  </>
                )}

                <div className="repost-add-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      void startTelegramConnect('channel');
                    }}
                    disabled={busy !== null}
                  >
                    {busy === 'telegram-connect:channel'
                      ? ui.settings.telegramRequestSending
                      : ui.settings.telegramAddChannelButton}
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      void startTelegramConnect('group');
                    }}
                    disabled={busy !== null}
                  >
                    {busy === 'telegram-connect:group'
                      ? ui.settings.telegramRequestSending
                      : ui.settings.telegramAddGroupButton}
                  </button>
                </div>
              </>
            )}
          </section>

          <section className="settings-section">
            <h2>{ui.settings.vkSection}</h2>
            <p className="hint">{ui.settings.vkHint}</p>

            {!selected.providers.vk.configured ? (
              <p className="message message-warning">
                {ui.settings.vkNotConfigured}
              </p>
            ) : (
              <>
                {vkDestinations.length === 0 ? (
                  <p className="hint">{ui.settings.vkNotConnected}</p>
                ) : (
                  <>
                    <span className="field-label">
                      {ui.settings.vkConnectedGroup}
                    </span>
                    {vkDestinations.map(renderDestination)}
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
                  disabled={busy !== null || !vkGroupInput.trim()}
                >
                  {busy === 'connect'
                    ? ui.settings.vkOpening
                    : vkDestinations.length
                      ? ui.settings.vkAddButton
                      : ui.settings.vkConnectButton}
                </button>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
