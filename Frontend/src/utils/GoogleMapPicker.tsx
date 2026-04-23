// utils/GoogleMapPicker.tsx
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  forwardRef,
  useImperativeHandle,
} from "react";
import {
  GoogleMap,
  Marker,
  InfoWindow,
  useLoadScript,
} from "@react-google-maps/api";

type Point = { _id?: string; lat: number; lng: number; title?: string };

type Props = {
  apiKey: string;
  mode?: "single" | "multi";
  point?: { lat: number; lng: number };
  onPointChange?: (lat: number, lng: number) => void;

  points?: Point[];
  onPointsChange?: (points: Point[]) => void;
  onMarkerClick?: (p: Point) => void;

  /** If provided, we automatically geocode on change (still supported) */
  postalCode?: string;

  zoomOnAdd?: number; // default 16
  fitToPoints?: boolean; // default false
  reverseGeocodeOnAdd?: boolean; // default false

  height?: number; // px
  defaultCenter?: { lat: number; lng: number };
  readOnly?: boolean;

  /** New: focus a specific marker and show its InfoWindow */
  selectedId?: string | null;
  selectedTitle?: string;
  selectedZoomOnFocus?: number; // default 17
};

export type GoogleMapPickerRef = {
  panTo: (lat: number, lng: number, zoom?: number) => void;
  setZoom: (zoom: number) => void;
  fitToMarkers: () => void;
  /** New: geocode a postal code, pan there, optional zoom */
  geocodePostal: (postalCode: string, zoom?: number) => void;
};

const DEFAULT_CENTER = { lat: 51.509865, lng: -0.118092 }; // London

function genId() {
  return (
    (window as any)?.crypto?.randomUUID?.() ||
    Math.random().toString(36).slice(2)
  );
}

const GoogleMapPicker = forwardRef<GoogleMapPickerRef, Props>(
  function GoogleMapPicker(
    {
      apiKey,
      mode = "single",
      point,
      points = [],
      onPointChange,
      onPointsChange,
      onMarkerClick,
      postalCode,
      zoomOnAdd = 16,
      fitToPoints = false,
      reverseGeocodeOnAdd = false,
      height = 360,
      defaultCenter = DEFAULT_CENTER,
      readOnly = false,
      selectedId = null,
      selectedTitle,
      selectedZoomOnFocus = 17,
    },
    ref
  ) {
    const { isLoaded } = useLoadScript({
      googleMapsApiKey: apiKey,
      libraries: ["places"],
      id: "google-maps-script",
    });

    const mapRef = useRef<google.maps.Map | null>(null);

    const mapOptions = useMemo<google.maps.MapOptions>(
      () => ({
        disableDefaultUI: false,
        zoomControl: true,
        fullscreenControl: true,
        mapTypeControl: false,
        streetViewControl: false,
        clickableIcons: false,
        gestureHandling: readOnly ? "none" : "greedy",
      }),
      [readOnly]
    );

    // --- Imperative API (including geocodePostal) ---
    useImperativeHandle(
      ref,
      () => ({
        panTo: (lat: number, lng: number, zoom?: number) => {
          if (!mapRef.current) return;
          mapRef.current.panTo({ lat, lng });
          if (typeof zoom === "number") mapRef.current.setZoom(zoom);
        },
        setZoom: (zoom: number) => {
          mapRef.current?.setZoom(zoom);
        },
        fitToMarkers: () => {
          if (!mapRef.current) return;
          const pts = mode === "single" ? (point ? [point] : []) : points;
          if (!pts?.length) return;
          const bounds = new google.maps.LatLngBounds();
          pts.forEach((m: any) =>
            bounds.extend({ lat: Number(m.lat), lng: Number(m.lng) })
          );
          mapRef.current.fitBounds(bounds, 60);
        },
        geocodePostal: (code: string, zoom?: number) => {
          if (!mapRef.current || !code) return;
          const geocoder = new (window as any).google.maps.Geocoder();
          geocoder.geocode(
            { address: code },
            (results: any, status: string) => {
              if (status === "OK" && results?.[0]?.geometry?.location) {
                const loc = results[0].geometry.location;
                mapRef.current!.panTo(loc);
                if (typeof zoom === "number") mapRef.current!.setZoom(zoom);
              }
            }
          );
        },
      }),
      [mode, point, points]
    );

    // Keep old auto-geocode behavior if postalCode prop changes
    useEffect(() => {
      if (!isLoaded || !postalCode || !mapRef.current) return;
      const geocoder = new (window as any).google.maps.Geocoder();
      geocoder.geocode(
        { address: postalCode },
        (results: any, status: string) => {
          if (status === "OK" && results?.[0]?.geometry?.location) {
            const loc = results[0].geometry.location;
            if (mode === "single") {
              mapRef.current!.setZoom(12);
              mapRef.current!.panTo(loc);
            } else {
              mapRef.current!.panTo(loc);
              mapRef.current!.setZoom(12);
            }
          }
        }
      );
    }, [isLoaded, postalCode, mode]);

    const reverseGeocode = useCallback((lat: number, lng: number) => {
      const geocoder = new (window as any).google.maps.Geocoder();
      return new Promise<string>((resolve) => {
        geocoder.geocode(
          { location: { lat, lng } },
          (results: any, status: string) => {
            resolve(
              status === "OK" ? results?.[0]?.formatted_address ?? "" : ""
            );
          }
        );
      });
    }, []);

    const handleClick = useCallback(
      async (e: google.maps.MapMouseEvent) => {
        if (readOnly) return;
        const lat = e.latLng!.lat();
        const lng = e.latLng!.lng();

        if (mode === "single") {
          onPointChange?.(lat, lng);
          mapRef.current?.panTo({ lat, lng });
          if (zoomOnAdd) mapRef.current?.setZoom(zoomOnAdd);
        } else {
          let title = `Point ${(points || []).length + 1}`;
          if (reverseGeocodeOnAdd) {
            const addr = await reverseGeocode(lat, lng);
            title = addr || title;
          }
          const next = [...(points || []), { _id: genId(), title, lat, lng }];
          onPointsChange?.(next);
          mapRef.current?.panTo({ lat, lng });
          if (zoomOnAdd) mapRef.current?.setZoom(zoomOnAdd);
          onMarkerClick?.(next[next.length - 1]);
        }
      },
      [
        mode,
        onPointChange,
        onPointsChange,
        onMarkerClick,
        points,
        readOnly,
        reverseGeocodeOnAdd,
        reverseGeocode,
        zoomOnAdd,
      ]
    );

    useEffect(() => {
      if (!isLoaded || !mapRef.current || !fitToPoints || mode !== "multi")
        return;
      if (!points?.length) return;
      const bounds = new google.maps.LatLngBounds();
      points.forEach((p) =>
        bounds.extend({ lat: Number(p.lat), lng: Number(p.lng) })
      );
      mapRef.current.fitBounds(bounds, 60);
    }, [isLoaded, fitToPoints, mode, points]);

    const markers = useMemo<Point[]>(
      () =>
        mode === "single"
          ? point?.lat && point?.lng
            ? [{ lat: point.lat, lng: point.lng }]
            : []
          : points || [],
      [mode, point, points]
    );

    const handleDragEnd = useCallback(
      (m: any) => (e: google.maps.MapMouseEvent) => {
        const lat = e.latLng!.lat();
        const lng = e.latLng!.lng();
        if (mode === "single") {
          onPointChange?.(lat, lng);
        } else {
          const next = (points || []).map((p) =>
            p._id === m._id ? { ...p, lat, lng } : p
          );
          onPointsChange?.(next);
        }
      },
      [mode, onPointChange, onPointsChange, points]
    );

    const initialCenter = useMemo(() => {
      if (mode === "single") {
        return point?.lat
          ? { lat: Number(point.lat), lng: Number(point.lng) }
          : defaultCenter;
      }
      if (points?.length) {
        const last = points[points.length - 1];
        return { lat: Number(last.lat), lng: Number(last.lng) };
      }
      return defaultCenter;
    }, [mode, point, points, defaultCenter]);

    const initialZoom = useMemo(() => {
      if (mode === "single") return point?.lat ? 13 : 6;
      return 6;
    }, [mode, point]);

    // ---- Focus & InfoWindow for selected marker ----
    const selectedPoint = useMemo(
      () =>
        selectedId
          ? (points || []).find((p) => p._id === selectedId) || null
          : null,
      [points, selectedId]
    );

    useEffect(() => {
      if (!mapRef.current || !selectedPoint) return;
      mapRef.current.panTo({
        lat: Number(selectedPoint.lat),
        lng: Number(selectedPoint.lng),
      });
      if (selectedZoomOnFocus) mapRef.current.setZoom(selectedZoomOnFocus);
    }, [selectedPoint, selectedZoomOnFocus]);

    if (!isLoaded) {
      return (
        <div
          className="w-full flex items-center justify-center text-muted-foreground bg-muted/30 rounded-md"
          style={{ height }}
        >
          Loading map…
        </div>
      );
    }

    return (
      <GoogleMap
        mapContainerStyle={{ width: "100%", height }}
        center={initialCenter}
        zoom={initialZoom}
        options={mapOptions}
        onClick={handleClick}
        onLoad={(m) => {
          mapRef.current = m;
        }}
        onUnmount={() => {
          mapRef.current = null;
        }}
      >
        {markers.map((m: any) => (
          <Marker
            key={m._id || `${m.lat}-${m.lng}`}
            position={{ lat: Number(m.lat), lng: Number(m.lng) }}
            draggable={!readOnly}
            options={{ optimized: true }}
            onClick={() => onMarkerClick?.(m)}
            onDragEnd={handleDragEnd(m)}
          />
        ))}

        {selectedPoint && (
          <InfoWindow
            position={{
              lat: Number(selectedPoint.lat),
              lng: Number(selectedPoint.lng),
            }}
          >
            <div className="text-sm">
              <div className="font-medium">
                {selectedTitle || selectedPoint.title || "Point"}
              </div>
              <div className="text-xs text-muted-foreground">
                {Number(selectedPoint.lat).toFixed(6)},{" "}
                {Number(selectedPoint.lng).toFixed(6)}
              </div>
            </div>
          </InfoWindow>
        )}
      </GoogleMap>
    );
  }
);

export default GoogleMapPicker;
