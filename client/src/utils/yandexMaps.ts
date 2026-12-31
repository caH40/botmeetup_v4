let scriptPromise: Promise<void> | null = null;
let zoomControlPromise: Promise<
  typeof import('@yandex/ymaps3-default-ui-theme')['YMapZoomControl']
> | null = null;

export function loadYandexMaps(apiKey: string): Promise<void> {
  if (window.ymaps3) {
    return Promise.resolve();
  }

  if (scriptPromise) {
    return scriptPromise;
  }

  scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://api-maps.yandex.ru/v3/?apikey=${encodeURIComponent(
      apiKey
    )}&lang=ru_RU`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      script.remove();
      reject(new Error('Не удалось загрузить Яндекс Карты'));
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export function loadYandexZoomControl(): Promise<
  typeof import('@yandex/ymaps3-default-ui-theme')['YMapZoomControl']
> {
  if (!zoomControlPromise) {
    zoomControlPromise = import('@yandex/ymaps3-default-ui-theme')
      .then(({ YMapZoomControl }) => YMapZoomControl)
      .catch((error: unknown) => {
        zoomControlPromise = null;
        throw error;
      });
  }

  return zoomControlPromise;
}

export function withTimeout<T>(
  promise: Promise<T>,
  milliseconds: number,
  message: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(message)), milliseconds);

    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timer);
        reject(error);
      }
    );
  });
}
