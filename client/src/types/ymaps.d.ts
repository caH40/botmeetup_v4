interface YMaps3Map {
  addChild(child: unknown): void;
  removeChild(child: unknown): void;
  setLocation(location: { center?: [number, number]; zoom?: number }): void;
  destroy(): void;
}

interface YMaps3Controls {
  addChild(child: unknown): YMaps3Controls;
}

interface YMaps3Marker {
  update(props: { coordinates: [number, number] }): void;
}

interface YMaps3ClickEvent {
  coordinates: [number, number];
}

interface YMaps3ListenerProps {
  layer?: string;
  onClick?: (object: unknown, event: YMaps3ClickEvent) => void;
}

interface YMaps3Api {
  ready: Promise<void>;
  YMap: new (
    element: HTMLElement,
    props: {
      location: { center: [number, number]; zoom: number };
      distribution?: boolean;
    }
  ) => YMaps3Map;
  YMapDefaultSchemeLayer: new (props?: Record<string, unknown>) => unknown;
  YMapDefaultFeaturesLayer: new (props?: Record<string, unknown>) => unknown;
  YMapMarker: new (
    props: { coordinates: [number, number] },
    element: HTMLElement
  ) => YMaps3Marker;
  YMapListener: new (props: YMaps3ListenerProps) => unknown;
  YMapControls: new (props?: {
    position?: string;
    orientation?: 'vertical' | 'horizontal';
  }) => YMaps3Controls;
}

interface Window {
  ymaps3?: YMaps3Api;
}
