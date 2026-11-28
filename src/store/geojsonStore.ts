import { create } from 'zustand';
import { mergeGeojsons } from '@/utils/geojsonMerge';

export type GeoJSONFeature = {
  type: 'Feature';
  geometry: {
    type: string;
    coordinates: any;
  };
  properties: Record<string, any>;
};

export type GeoJSON = {
  type: 'FeatureCollection';
  features: GeoJSONFeature[];
};

export type GeoDataSource = {
  geojson: GeoJSON;
  rawGpxText?: string;
};

interface GeojsonState {
  mergedGeojson: GeoJSON | null;
  sources: GeoDataSource[];
  setSources: (sources: GeoDataSource[]) => void;
  isLoading: boolean;
  setIsLoading: (loading: boolean) => void;
}

export const useGeojsonStore = create<GeojsonState>((set) => ({
  mergedGeojson: null,
  sources: [],
  setSources: (sources) => set({
    sources,
    mergedGeojson: mergeGeojsons(sources.map(source => source.geojson)),
  }),
  isLoading: false,
  setIsLoading: (isLoading) => set({ isLoading }),
}));
