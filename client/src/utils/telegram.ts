import WebApp from '@twa-dev/sdk';
import { useEffect, useRef } from 'react';

type WebAppSdkModule = Partial<TelegramWebApp> & { default?: TelegramWebApp };

const sdkModule = WebApp as unknown as WebAppSdkModule;
const telegramWebApp =
  typeof sdkModule.ready === 'function'
    ? (sdkModule as unknown as TelegramWebApp)
    : (sdkModule.default ?? null);

export function getWebApp(): TelegramWebApp | null {
  return telegramWebApp;
}

const devInitData = import.meta.env.DEV
  ? new URLSearchParams(window.location.search).get('initData')
  : null;

export function getInitData(): string {
  return devInitData ?? getWebApp()?.initData ?? '';
}

export function initTelegramWebApp(): void {
  const app = getWebApp();

  if (!app) {
    return;
  }

  app.ready();
  app.expand();
}

export function useMainButton(params: {
  text: string;
  visible: boolean;
  enabled: boolean;
  onClick: () => void;
}): void {
  const { text, visible, enabled, onClick } = params;
  const onClickRef = useRef(onClick);

  useEffect(() => {
    onClickRef.current = onClick;
  }, [onClick]);

  useEffect(() => {
    const button = getWebApp()?.MainButton;

    if (!button) {
      return;
    }

    const handler = (): void => {
      onClickRef.current();
    };

    button.setText(text);
    button.onClick(handler);

    if (visible) {
      button.show();
    } else {
      button.hide();
    }

    if (enabled) {
      button.enable();
    } else {
      button.disable();
    }

    return () => {
      button.offClick(handler);
    };
  }, [text, visible, enabled]);

  useEffect(
    () => () => {
      getWebApp()?.MainButton?.hide();
    },
    []
  );
}
