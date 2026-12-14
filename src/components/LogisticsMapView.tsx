import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Navigation, MapPin, AlertTriangle } from 'lucide-react';
import type { Branch, LogisticsTask } from '../shared/types.ts';

interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
}

interface ResolvedPoint {
  lat: number;
  lng: number;
  formattedAddress?: string;
}

interface MapPolylineInstance {
  setOptions: (opts: { strokeColor: string; strokeWeight: number }) => void;
  setMap: (map: unknown) => void;
}

interface ComputedRoute {
  createPolylines: () => MapPolylineInstance[];
  viewport?: unknown;
  distanceMeters?: number;
  durationMillis?: number;
}

interface RoutesLibraryLike {
  Route: {
    computeRoutes: (req: {
      origin: string | { lat: number; lng: number };
      destination: string | { lat: number; lng: number };
      travelMode: string;
      fields: string[];
    }) => Promise<{ routes?: ComputedRoute[] }>;
  };
}

interface PlaceSearchResult {
  location?: {
    lat: number | (() => number);
    lng: number | (() => number);
  };
  formattedAddress?: string;
}

interface PlacesLibraryLike {
  Place: {
    searchByText: (req: {
      textQuery: string;
      fields: string[];
      maxResultCount: number;
    }) => Promise<{ places?: PlaceSearchResult[] }>;
  };
}

function serializeLocation(loc: string | { lat: number; lng: number }): string {
  if (typeof loc === 'string') return loc.trim();
  return `${loc.lat},${loc.lng}`;
}

const RouteCalculatorLayer: React.FC<{
  origin: string | { lat: number; lng: number };
  destination: string | { lat: number; lng: number };
  onRouteSummary: (summary: RouteSummary | null) => void;
  onRouteError: (msg: string | null) => void;
}> = ({ origin, destination, onRouteSummary, onRouteError }) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes') as unknown as RoutesLibraryLike | null;
  const polylinesRef = useRef<MapPolylineInstance[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const onRouteSummaryRef = useRef(onRouteSummary);
  const onRouteErrorRef = useRef(onRouteError);

  useEffect(() => {
    onRouteSummaryRef.current = onRouteSummary;
    onRouteErrorRef.current = onRouteError;
  });

  const originKey = serializeLocation(origin);
  const destinationKey = serializeLocation(destination);

  useEffect(() => {
    if (!originKey || !destinationKey || !routesLib || !map) return;
    const requestKey = `${originKey}->${destinationKey}:DRIVING`;
    if (lastFetchedKeyRef.current === requestKey) return;
    lastFetchedKeyRef.current = requestKey;

    let cancelled = false;
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    const request = {
      origin,
      destination,
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
    };

    routesLib.Route.computeRoutes(request)
      .then(({ routes }) => {
        if (cancelled) return;
        if (!routes || routes.length === 0) {
          onRouteSummaryRef.current(null);
          onRouteErrorRef.current('No driving route returned for this address.');
          return;
        }
        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline) => {
          polyline.setOptions({ strokeColor: '#0d9488', strokeWeight: 5 });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;
        if (primaryRoute.viewport && 'fitBounds' in map && typeof map.fitBounds === 'function') {
          (map as { fitBounds: (bounds: unknown) => void }).fitBounds(primaryRoute.viewport);
        }
        onRouteErrorRef.current(null);
        onRouteSummaryRef.current({
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Unable to compute route.';
        if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED') || message.includes('OVER_QUERY_LIMIT')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onRouteSummaryRef.current(null);
        onRouteErrorRef.current('Route calculation unavailable right now. Please check address details or API quota.');
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destinationKey, origin, destination]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
};

const BranchGeoPin: React.FC<{
  branch: Branch;
  onResolved: (point: ResolvedPoint) => void;
}> = ({ branch, onResolved }) => {
  const placesLib = useMapsLibrary('places') as unknown as PlacesLibraryLike | null;
  const [point, setPoint] = useState<ResolvedPoint | null>(
    branch.lat && branch.lng ? { lat: branch.lat, lng: branch.lng, formattedAddress: branch.address } : null
  );
  const [infoOpen, setInfoOpen] = useState(false);
  const [markerRef, setMarkerRef] = useState<unknown>(null);
  const resolvedRef = useRef<string>('');
  const onResolvedRef = useRef(onResolved);
  onResolvedRef.current = onResolved;

  useEffect(() => {
    if (!placesLib || resolvedRef.current === branch.address) return;
    resolvedRef.current = branch.address;

    let cancelled = false;
    placesLib.Place.searchByText({
      textQuery: branch.address,
      fields: ['location', 'formattedAddress'],
      maxResultCount: 1,
    })
      .then(({ places }) => {
        if (cancelled || !places || places.length === 0) return;
        const loc = places[0].location;
        if (loc) {
          const coords = {
            lat: typeof loc.lat === 'function' ? loc.lat() : loc.lat,
            lng: typeof loc.lng === 'function' ? loc.lng() : loc.lng,
            formattedAddress: places[0].formattedAddress || branch.address,
          };
          setPoint(coords);
          onResolvedRef.current(coords);
        }
      })
      .catch(() => {
        // Keep stored coordinates if Places search hits quota or fails
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, branch.address]);

  if (!point) return null;

  return (
    <>
      <AdvancedMarker
        ref={setMarkerRef}
        position={{ lat: point.lat, lng: point.lng }}
        onClick={() => setInfoOpen(true)}
        title={branch.name}
      >
        <Pin background="#0f172a" borderColor="#14b8a6" glyphColor="#ffffff" />
      </AdvancedMarker>
      {infoOpen && markerRef && (
        <InfoWindow anchor={markerRef} onCloseClick={() => setInfoOpen(false)}>
          <div className="text-slate-900 max-w-xs space-y-1 p-1">
            <p className="font-semibold text-sm">{branch.name}</p>
            <p className="text-xs text-slate-600">{branch.address}</p>
            <p className="text-xs text-slate-700 font-mono">{branch.phone} · {branch.hours}</p>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

export const LogisticsMapView: React.FC<{
  branches: Branch[];
  selectedTask: LogisticsTask | null;
}> = ({ branches, selectedTask }) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const primaryBranch = branches.find((b) => b.code === 'BLR-DDG-01') || branches[0];
  const [hubPoint, setHubPoint] = useState<ResolvedPoint>({
    lat: primaryBranch?.lat || 12.8489,
    lng: primaryBranch?.lng || 77.6584,
    formattedAddress: primaryBranch?.address,
  });
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);

  const handleHubResolved = useCallback((pt: ResolvedPoint) => {
    setHubPoint(pt);
  }, []);

  if (!apiKey) {
    return (
      <div className="bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Google Maps API Key Not Loaded</p>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Configure <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> in Secrets to activate interactive branch pinning and live Routes API dispatch optimization.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-teal-600 dark:text-teal-400" />
          <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {primaryBranch ? primaryBranch.name : 'Store Dispatch Map'}
          </span>
          {selectedTask && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              · Active Route: {selectedTask.orderNumber} ({selectedTask.taskType})
            </span>
          )}
        </div>
        {routeSummary && (
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
            <span className="inline-flex items-center gap-1">
              <Navigation className="w-3.5 h-3.5 text-teal-600" />
              {(routeSummary.distanceMeters / 1000).toFixed(2)} km
            </span>
            <span>ETA {Math.max(1, Math.round(routeSummary.durationMillis / 60000))} mins</span>
          </div>
        )}
      </div>

      {routeError && (
        <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200">
          {routeError}
        </div>
      )}

      <div className="w-full h-[360px]">
        <APIProvider apiKey={apiKey} language="en" region="IN">
          <GoogleMap
            defaultCenter={{ lat: hubPoint.lat, lng: hubPoint.lng }}
            defaultZoom={14}
            mapId="DEMO_MAP_ID"
            gestureHandling="greedy"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
          >
            {branches.map((branch) => (
              <BranchGeoPin key={branch.id} branch={branch} onResolved={handleHubResolved} />
            ))}
            {selectedTask && primaryBranch && (
              <RouteCalculatorLayer
                origin={{ lat: hubPoint.lat, lng: hubPoint.lng }}
                destination={selectedTask.address}
                onRouteSummary={setRouteSummary}
                onRouteError={setRouteError}
              />
            )}
          </GoogleMap>
        </APIProvider>
      </div>
    </div>
  );
};
