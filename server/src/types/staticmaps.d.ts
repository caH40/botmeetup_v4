declare module 'staticmaps' {
  type StaticMapOptions = {
    width: number;
    height: number;
    paddingX?: number;
    paddingY?: number;
    tileUrl?: string | null;
    tileRequestHeader?: Record<string, string>;
    tileRequestTimeout?: number;
    tileRequestLimit?: number;
    zoomRange?: { min?: number; max?: number };
  };

  export default class StaticMaps {
    constructor(options: StaticMapOptions);
    addLine(options: {
      coords: [number, number][];
      color?: string;
      width?: number;
    }): void;
    addCircle(options: {
      coord: [number, number];
      radius: number;
      color?: string;
      fill?: string;
      width?: number;
    }): void;
    render(centerOrBounds?: number[]): Promise<void>;
    image: {
      buffer(mime?: string, options?: Record<string, unknown>): Promise<Buffer>;
    };
  }
}
