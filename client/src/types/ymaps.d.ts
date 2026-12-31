interface YMaps3Map {
  addChild(child: unknown): void;
  removeChild(child: unknown): void;
  setLocation(location: { center?: [number, number]; zoom?: number }): void;
  destroy(): void;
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

interface YMaps3FeatureProps {
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
  style?: {
    stroke?: { width: number; color: string }[];
  };
}

interface YMaps3Api {
  ready: Promise<void>;
  YMap: new (
    element: HTMLElement,
    props: { location: { center: [number, number]; zoom: number } }
  ) => YMaps3Map;
  YMapDefaultSchemeLayer: new (props?: Record<string, unknown>) => unknown;
  YMapDefaultFeaturesLayer: new (props?: Record<string, unknown>) => unknown;
  YMapMarker: new (
    props: { coordinates: [number, number] },
    element: HTMLElement
  ) => YMaps3Marker;
  YMapListener: new (props: YMaps3ListenerProps) => unknown;
  YMapFeature: new (props: YMaps3FeatureProps) => unknown;
}

interface Window {
  ymaps3?: YMaps3Api;
}
