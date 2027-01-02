import { getInitData } from '../utils/telegram';

export type Coords = { lat: number; lon: number };
export type City = { name: string; lat: number; lon: number };
export type Entity = 'start' | 'weather';
export type ActivityType = 'road' | 'mtb' | 'gravel' | 'run' | 'hiking';

export type Place = {
  id?: string;
  name: string;
  description: string | null;
  text: string | null;
  coords: Coords;
};

export type CityResult = {
  name: string;
  description: string | null;
  text: string;
  coords: Coords;
  timezone: string | null;
};

export type CommunityKeys = {
  yandexMapsApiKey: boolean;
  yandexGeocoderApiKey: boolean;
  openWeatherApiKey: boolean;
};

export type RepostDestination = {
  id: string;
  provider: 'vk' | 'telegram';
  name: string;
  externalId: number;
  enabled: boolean;
  needsReconnect: boolean;
  lastError: string | null;
  chatType?: 'channel' | 'group' | 'supergroup';
};

export type RepostCommunity = {
  id: string;
  title: string;
  channelUsername: string | null;
  destinations: RepostDestination[];
  repostErrorNotifications: boolean;
  providers: {
    vk: { configured: boolean };
    telegram: { configured: boolean };
  };
};

export type CommunitySettings = {
  id: string;
  title: string;
  channelUsername: string | null;
  city: City | null;
  timezone: string | null;
  activityTypes: ActivityType[];
  keys: CommunityKeys;
  effectiveKeys: CommunityKeys;
  keysUpdatedAt: string | null;
  sharedKeysAvailable: boolean;
  sharedLimits: {
    openWeather: number;
    geocoder: number;
    maps: number;
  };
  canCreateAnnouncement: boolean;
  canUseWeather: boolean;
};

export type MapSession = {
  draftId: string;
  entity: Entity;
  community: {
    id: string;
    title: string;
    city: City;
    timezone: string;
  };
  yandexMapsApiKey: string;
  selected: Place | null;
};

export type PublicTrack = {
  track: {
    token: string;
    fileName: string;
    distanceM: number;
    elevationGainM: number;
    avgGrade: number | null;
    maxGrade: number | null;
    lowestElevM: number | null;
    highestElevM: number | null;
    points: [number, number, number?][];
    imageUrl: string;
  };
  community: {
    title: string;
  };
};

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `tma ${getInitData()}`);

  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, { ...init, headers });
  const text = await response.text();
  let data: unknown = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      typeof data === 'object' &&
      data !== null &&
      'message' in data &&
      typeof data.message === 'string'
        ? data.message
        : 'Ошибка запроса';

    throw new ApiError(response.status, message);
  }

  return data as T;
}

export async function getMapSession(
  draftId: string,
  entity: Entity
): Promise<MapSession> {
  const query = new URLSearchParams({ draftId, entity });

  return request<MapSession>(`/api/mini-app/map/session?${query.toString()}`);
}

export async function reverseGeocodePlace(
  draftId: string,
  coords: Coords
): Promise<Place> {
  const data = await request<{ place: Place }>('/api/mini-app/geocode/reverse', {
    method: 'POST',
    body: JSON.stringify({ draftId, ...coords }),
  });

  return data.place;
}

export async function saveDraftPlace(
  draftId: string,
  entity: Entity,
  coords: Coords
): Promise<Place> {
  const data = await request<{ place: Place }>('/api/mini-app/draft/place', {
    method: 'POST',
    body: JSON.stringify({ draftId, entity, ...coords }),
  });

  return data.place;
}

export async function getOwnedCommunities(): Promise<CommunitySettings[]> {
  const data = await request<{ communities: CommunitySettings[] }>(
    '/api/mini-app/settings/communities'
  );

  return data.communities;
}

export async function getCommunitySettings(
  communityId: string
): Promise<CommunitySettings> {
  const data = await request<{ community: CommunitySettings }>(
    `/api/mini-app/settings/community/${encodeURIComponent(communityId)}`
  );

  return data.community;
}

export async function getPublicTrack(token: string): Promise<PublicTrack> {
  const response = await fetch(`/api/track/${encodeURIComponent(token)}`);

  if (!response.ok) {
    throw new ApiError(response.status, 'Трек не найден');
  }

  return (await response.json()) as PublicTrack;
}

export async function updateCommunityBasic(
  communityId: string,
  payload: { city?: City; timezone?: string; activityTypes?: ActivityType[] }
): Promise<CommunitySettings> {
  const data = await request<{ community: CommunitySettings }>(
    `/api/mini-app/settings/community/${encodeURIComponent(communityId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );

  return data.community;
}

export async function updateCommunityKeys(
  communityId: string,
  payload: Partial<Record<keyof CommunityKeys, string>>
): Promise<CommunitySettings> {
  const data = await request<{ community: CommunitySettings }>(
    `/api/mini-app/settings/community/${encodeURIComponent(communityId)}/keys`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );

  return data.community;
}

export async function getVkConnectUrl(
  communityId: string,
  group: string
): Promise<string> {
  const data = await request<{ authUrl: string }>(
    `/api/mini-app/reposts/community/${encodeURIComponent(communityId)}/vk/connect`,
    {
      method: 'POST',
      body: JSON.stringify({ group }),
    }
  );

  return data.authUrl;
}

export async function getRepostCommunities(): Promise<RepostCommunity[]> {
  const data = await request<{ communities: RepostCommunity[] }>(
    '/api/mini-app/reposts/communities'
  );

  return data.communities;
}

export async function requestTelegramTargetConnect(
  communityId: string,
  kind: 'channel' | 'group'
): Promise<void> {
  await request<{ ok: boolean }>(
    `/api/mini-app/reposts/community/${encodeURIComponent(communityId)}/telegram/connect`,
    {
      method: 'POST',
      body: JSON.stringify({ kind }),
    }
  );
}

export async function setRepostErrorNotifications(
  communityId: string,
  enabled: boolean
): Promise<RepostCommunity> {
  const data = await request<{ community: RepostCommunity }>(
    `/api/mini-app/reposts/community/${encodeURIComponent(communityId)}/error-notifications`,
    {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }
  );

  return data.community;
}

export async function getRepostCommunity(
  communityId: string
): Promise<RepostCommunity> {
  const data = await request<{ community: RepostCommunity }>(
    `/api/mini-app/reposts/community/${encodeURIComponent(communityId)}`
  );

  return data.community;
}

export async function setRepostDestinationEnabled(
  communityId: string,
  targetId: string,
  enabled: boolean
): Promise<RepostCommunity> {
  const data = await request<{ community: RepostCommunity }>(
    `/api/mini-app/reposts/community/${encodeURIComponent(communityId)}/destinations/${encodeURIComponent(targetId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }
  );

  return data.community;
}

export async function disconnectRepostDestination(
  communityId: string,
  targetId: string
): Promise<RepostCommunity> {
  const data = await request<{ community: RepostCommunity }>(
    `/api/mini-app/reposts/community/${encodeURIComponent(communityId)}/destinations/${encodeURIComponent(targetId)}`,
    {
      method: 'DELETE',
    }
  );

  return data.community;
}

export async function searchCities(
  query: string,
  communityId: string
): Promise<CityResult[]> {
  const searchParams = new URLSearchParams({ q: query, communityId });
  const data = await request<{ results: CityResult[] }>(
    `/api/mini-app/cities?${searchParams.toString()}`
  );

  return data.results;
}
