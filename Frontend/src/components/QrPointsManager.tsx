// components/QrPointsManager.tsx
import React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import GoogleMapPicker, { GoogleMapPickerRef } from "@/utils/GoogleMapPicker";
import { QRCodeCanvas } from "qrcode.react";
import {
  Eye,
  Trash2,
  Download,
  Printer,
  LocateFixed,
  MapPin,
} from "lucide-react";

type Point = { _id: string; title: string; lat: number; lng: number };
type SiteLike = { id?: string; _id?: string; siteName?: string };

type Props = {
  apiKey: string;
  site: SiteLike;
  points: Point[];
  setPoints: (p: Point[]) => void;
  postalCode?: string;
};

export default function QrPointsManager({
  apiKey,
  site,
  points,
  setPoints,
  postalCode,
}: Props) {
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [geoLoading, setGeoLoading] = React.useState(false);
  const prevLen = React.useRef(0);

  // NEW: map ref to pan/zoom & geocode on demand
  const mapRef = React.useRef<GoogleMapPickerRef | null>(null);

  // Auto-select newest point
  React.useEffect(() => {
    if (points.length && points.length !== prevLen.current) {
      setSelectedId(points[points.length - 1]._id);
      prevLen.current = points.length;
    }
    if (!points.length) setSelectedId(null);
  }, [points]);

  const selected = React.useMemo(
    () => points.find((p) => p._id === selectedId) || null,
    [points, selectedId]
  );

  const updateTitle = (id: string, title: string) =>
    setPoints(points.map((p) => (p._id === id ? { ...p, title } : p)));

  const removePoint = (id: string) => {
    const next = points.filter((p) => p._id !== id);
    setPoints(next);
    if (selectedId === id) setSelectedId(next[0]?._id || null);
  };

  const payloadFor = (p: Point) => ({
    v: 1,
    type: "site_point",
    siteId: (site.id || site._id) as string,
    title: p.title,
    lat: Number(p.lat),
    lng: Number(p.lng),
  });

  const canExport = (p: Point | null) =>
    !!(p && p.title && p.title.trim().length > 0);

  const handleDownload = (p: Point) => {
    const canvas = document.getElementById(
      `qr-${p._id}`
    ) as HTMLCanvasElement | null;
    if (!canvas) return;
    const pngUrl = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = pngUrl;
    a.download = `${site.siteName || "site"}-${p.title}-qr.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handlePrint = (p: Point) => {
    const canvas = document.getElementById(
      `qr-${p._id}`
    ) as HTMLCanvasElement | null;
    if (!canvas) return;
    const imgData = canvas.toDataURL("image/png");
    const w = window.open("", "_blank");
    if (w) {
      w.document.write(
        `<!doctype html><html><head><title>Print QR</title></head><body style="text-align:center;font-family:system-ui">
         <h2>${site.siteName || "Site"} — ${p.title}</h2>
         <img src="${imgData}" style="width:320px;height:320px"/>
         <div style="font-size:12px;color:#666">${Number(p.lat).toFixed(
           6
         )}, ${Number(p.lng).toFixed(6)}</div>
         <script>window.print();window.close();</script></body></html>`
      );
      w.document.close();
    }
  };

  const genId = () =>
    (window as any)?.crypto?.randomUUID?.() ||
    Math.random().toString(36).slice(2);

  const addPointAt = (lat: number, lng: number, title = "") => {
    const next = [
      ...points,
      { _id: genId(), lat: Number(lat), lng: Number(lng), title },
    ];
    setPoints(next);
    setSelectedId(next[next.length - 1]._id);
  };

  const useLiveLocation = () => {
    if (!navigator.geolocation) return;
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoLoading(false);
        const { latitude, longitude } = pos.coords;
        addPointAt(latitude, longitude, "Live Location");
        // pan & zoom instantly
        mapRef.current?.panTo(latitude, longitude, 22);
      },
      () => setGeoLoading(false),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  return (
    <TooltipProvider>
      <div className="grid lg:grid-cols-2 gap-4">
        {/* Map + Controls */}
        <Card className="relative">
          <CardContent className="pt-4 space-y-2">
            <div className="absolute right-3 top-3 z-10 flex gap-2">
              {/* Live location icon */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="h-9 w-9"
                    onClick={useLiveLocation}
                    disabled={geoLoading}
                    aria-label="Use live location"
                    title="Use live location"
                  >
                    <LocateFixed className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Live location</TooltipContent>
              </Tooltip>

              {/* Focus selected on map */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <div>
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="h-9 w-9"
                      onClick={() => {
                        if (!selected) return;
                        mapRef.current?.panTo(selected.lat, selected.lng, 22);
                      }}
                      aria-label="Focus selected on map"
                      title="Focus selected on map"
                    >
                      <MapPin className="h-4 w-4" />
                    </Button>
                  </div>
                </TooltipTrigger>
                <TooltipContent>Focus selected</TooltipContent>
              </Tooltip>
            </div>

            <GoogleMapPicker
              ref={mapRef}
              apiKey={apiKey}
              mode="multi"
              points={points}
              onPointsChange={setPoints}
              onMarkerClick={(m: any) => setSelectedId(m._id)}
              postalCode={postalCode}
              /** NEW: show info window on selected marker */
              selectedId={selectedId}
              selectedTitle={selected?.title}
            />

            <div className="text-xs text-muted-foreground">
              Click on the map to add points. Drag markers to fine tune. Click a
              marker or a card to preview.
            </div>
          </CardContent>
        </Card>

        {/* Right Column: Horizontal scroller of QR cards + preview */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-sm font-medium">
              QR Points ({points.length})
            </div>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-2 pr-1 bl-scroll snap-x">
            {points.length === 0 && (
              <div className="text-muted-foreground text-sm">
                No QR points yet. Click on the map to add one.
              </div>
            )}

            {points.map((p) => {
              const invalid = !p.title || !p.title.trim().length;
              return (
                <Card
                  key={p._id}
                  className={`snap-start min-w-[320px] max-w-[340px] ${
                    selectedId === p._id ? "ring-2 ring-primary" : ""
                  }`}
                >
                  <CardContent className="pt-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <Input
                        value={p.title}
                        onChange={(e) => updateTitle(p._id, e.target.value)}
                        placeholder="QR Title (required)"
                        aria-label="QR title"
                        className={invalid ? "ring-1 ring-destructive" : ""}
                      />
                      {/* View icon: select + pan + zoom + show info window */}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => {
                              setSelectedId(p._id);
                              mapRef.current?.panTo(p.lat, p.lng, 22);
                            }}
                            aria-label="View QR"
                            title="View QR"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Preview & focus</TooltipContent>
                      </Tooltip>

                      {/* Delete icon */}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => removePoint(p._id)}
                            aria-label="Delete QR"
                            title="Delete QR"
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Delete</TooltipContent>
                      </Tooltip>
                    </div>

                    <div className="text-xs text-muted-foreground">
                      {Number(p.lat).toFixed(6)}, {Number(p.lng).toFixed(6)}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Selected QR large preview */}
          {selected && (
            <Card>
              <CardContent className="pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-medium">
                    Preview —{" "}
                    {selected.title || (
                      <span className="text-destructive">Title required</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div>
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            className="h-9 w-9"
                            onClick={() => handleDownload(selected)}
                            disabled={!canExport(selected)}
                            aria-label="Download"
                            title="Download"
                          >
                            <Download className="h-4 w-4" />
                          </Button>
                        </div>
                      </TooltipTrigger>
                      <TooltipContent>Download PNG</TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div>
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            className="h-9 w-9"
                            onClick={() => handlePrint(selected)}
                            disabled={!canExport(selected)}
                            aria-label="Print"
                            title="Print"
                          >
                            <Printer className="h-4 w-4" />
                          </Button>
                        </div>
                      </TooltipTrigger>
                      <TooltipContent>Print</TooltipContent>
                    </Tooltip>
                  </div>
                </div>

                <div className="flex justify-center">
                  <QRCodeCanvas
                    id={`qr-${selected._id}`}
                    value={JSON.stringify(payloadFor(selected))}
                    size={260}
                    level="M"
                    includeMargin
                  />
                </div>

                {!canExport(selected) && (
                  <div className="text-xs text-destructive text-center">
                    Enter a QR Title to enable Download/Print.
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </TooltipProvider>
  );
}
