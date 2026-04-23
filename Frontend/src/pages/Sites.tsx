// pages/Sites.tsx
import React, { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Download, Printer } from "lucide-react";

import { Plus, Edit, Trash2, Search, MapPin, QrCode, Eye } from "lucide-react";

import { toast } from "@/components/ui/sonner";
import { getSites, createSite, updateSite, deleteSite } from "@/services/sites";
import { getServices as fetchServicesApi } from "@/services/services";
import { getSiteOwners } from "@/services/siteOwners";

import { GoogleMapPickerRef } from "@/utils/GoogleMapPicker";
import QrPointsManager from "@/components/QrPointsManager";
import ServiceRatesEditor from "@/components/ServiceRatesEditor";
import { QRCodeCanvas } from "qrcode.react";

// ---------- Schema & Types ----------
const siteSchema = z.object({
  siteName: z.string().min(2, "Site name must be at least 2 characters"),
  address: z.string().min(5, "Address must be at least 5 characters"),
  city: z.string().min(2, "City must be at least 2 characters"),
  postalCode: z.string().min(3, "Postal code must be at least 3 characters"),
  siteType: z
    .enum(["Commercial", "Residential", "Industrial", "Other"])
    .default("Commercial"),
  ownerId: z.string().min(1, "Please select a site owner"),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});

type SiteForm = z.infer<typeof siteSchema>;

type RateItem = {
  serviceKey: string;
  label: string;
  currency: string;
  rate: number;
};

type Site = SiteForm & {
  id: string;
  ownerName: string;
  serviceRates?: RateItem[];
  qrPoints?: Array<{
    _id?: string;
    title: string;
    latitude: number;
    longitude: number;
  }>;
};

// ---------- Helpers ----------
const slugify = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");

/** Merge existing per-site rates with the full master list */
function mergeRates(master: RateItem[], existing: RateItem[] | undefined) {
  const byKey = new Map((existing || []).map((r) => [r.serviceKey, r]));
  return master.map((m) => {
    const hit = byKey.get(m.serviceKey);
    return hit ? { ...m, rate: Number(hit.rate || 0) } : { ...m, rate: 0 };
  });
}

// ---------- Component ----------
export default function Sites() {
  const [sites, setSites] = useState<Site[]>([]);
  const [loading, setLoading] = useState(false);

  const mapRef = React.useRef<GoogleMapPickerRef | null>(null);

  const [siteOwners, setSiteOwners] = useState<{ id: string; name: string }[]>(
    []
  );

  const [searchTerm, setSearchTerm] = useState("");
  const [filterType, setFilterType] = useState<string>("all");

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<Site | null>(null);

  // Dynamic master services (loaded from /services)
  const [masterServices, setMasterServices] = useState<RateItem[]>([]);
  // Editor state: per-site editable rates
  const [serviceRates, setServiceRates] = useState<RateItem[]>([]);
  // QR points in the editor
  const [qrPoints, setQrPoints] = useState<
    { _id: string; title: string; lat: number; lng: number }[]
  >([]);

  // Optional QR modal for card view
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrSite, setQrSite] = useState<Site | null>(null);

  // Replace with your key
  const GOOGLE_KEY = "AIzaSyDwC4VSePCFfYDwDXAZoE2Vvs51ex11B0k";

  const form = useForm<SiteForm>({
    resolver: zodResolver(siteSchema),
    defaultValues: {
      siteName: "",
      address: "",
      city: "",
      postalCode: "",
      siteType: "Commercial",
      ownerId: "",
      latitude: undefined,
      longitude: undefined,
    },
  });

  async function geocodePostalCode(
    code: string,
    opts?: { city?: string; country?: string }
  ): Promise<{ lat: number; lng: number } | null> {
    // Build a more specific query if city/country are available
    const q = [code, opts?.city, opts?.country].filter(Boolean).join(", ");
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
      q
    )}&key=${GOOGLE_KEY}`;

    try {
      const res = await fetch(url);
      const data = await res.json();
      if (data.status === "OK" && data.results?.length) {
        const loc = data.results[0].geometry.location;
        return { lat: Number(loc.lat), lng: Number(loc.lng) };
      }
      return null;
    } catch {
      return null;
    }
  }

  async function handleLocateByPostal() {
    const code = form.getValues("postalCode")?.trim();
    if (!code) {
      toast("Please enter a postal code first");
      return;
    }

    // Try to improve accuracy with city (and set a default country if you want)
    const city = form.getValues("city")?.trim();
    // You can set your market default (e.g., "UK" or "Pakistan")
    const country = ""; // e.g. "United Kingdom" or "Pakistan"

    // 1) Geocode
    const result = await geocodePostalCode(code, { city, country });
    if (!result) {
      toast("Could not locate that postal code");
      return;
    }

    const { lat, lng } = result;

    // 2) Put coords into the form so they’re saved with the site
    form.setValue("latitude", lat as any, { shouldDirty: true });
    form.setValue("longitude", lng as any, { shouldDirty: true });

    // 3) Add/Update a QR point for this postal code
    setQrPoints((prev) => {
      const label = `Postal: ${code}`;
      const existingIdx = prev.findIndex((p) => p.title === label);
      if (existingIdx >= 0) {
        const copy = [...prev];
        copy[existingIdx] = { ...copy[existingIdx], lat, lng };
        return copy;
      }
      return [
        ...prev,
        {
          _id: Math.random().toString(36).slice(2),
          title: label,
          lat,
          lng,
        },
      ];
    });

    // 4) If your QrPointsManager centers on last point, it will pan automatically.
    // If not, and you have a ref API, you could call mapRef.current?.panTo({lat, lng});
    toast("Location found and marker/QR added");
  }

  // ---------- Data Loaders ----------
  const loadSites = async () => {
    setLoading(true);
    try {
      const res = await getSites();
      const list = Array.isArray(res?.data)
        ? res.data
        : res?.data?.data || res?.data || [];
      const mapped: Site[] = list.map((s: any) => ({
        id: s._id,
        siteName: s.siteName,
        address: s.address,
        city: s.city,
        postalCode: s.postalCode,
        siteType: s.siteType,
        ownerId: String(s.siteOwner?._id || s.ownerId),
        ownerName: s.siteOwner?.customerName || s.ownerName || "—",
        latitude: s.latitude,
        longitude: s.longitude,
        serviceRates: s.serviceRates || [],
        qrPoints: s.qrPoints || [],
      }));
      setSites(mapped);
    } catch {
      toast("Failed to load sites");
    } finally {
      setLoading(false);
    }
  };

  const loadOwners = async () => {
    try {
      const res = await getSiteOwners();
      const list = Array.isArray(res?.data)
        ? res.data
        : res?.data?.data || res?.data || [];
      setSiteOwners(
        list.map((o: any) => ({ id: o._id, name: o.customerName }))
      );
    } catch {
      toast("Failed to load site owners");
    }
  };

  const loadServices = async () => {
    try {
      const res = await fetchServicesApi(); // axios response
      const list = Array.isArray(res?.data) ? res.data : res?.data?.data || [];
      const master = list.map((svc: any) => ({
        serviceKey: slugify(svc.serviceName),
        label: svc.serviceName,
        currency: "GBP",
        rate: 0,
      })) as RateItem[];
      setMasterServices(master);

      // If dialog is already open (e.g., after refresh), keep editor rates in sync
      setServiceRates((prev) =>
        prev.length ? mergeRates(master, prev) : master.map((m) => ({ ...m }))
      );
    } catch (err) {
      toast("Failed to load services");
    }
  };

  useEffect(() => {
    loadSites();
    loadOwners();
    loadServices();
  }, []);

  // If masterServices change while editing, keep the editor merged (idempotent)
  useEffect(() => {
    if (!masterServices.length) return;
    setServiceRates((prev) => mergeRates(masterServices, prev));
  }, [masterServices]);

  // ---------- Derived ----------
  const filteredSites = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return sites.filter((site) => {
      const matchesSearch = [site.siteName, site.ownerName, site.city]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q));
      const matchesFilter =
        filterType === "all" || site.siteType === filterType;
      return matchesSearch && matchesFilter;
    });
  }, [sites, searchTerm, filterType]);

  // ---------- Handlers ----------
  const onSubmit = async (data: SiteForm) => {
    const baseLat = data.latitude ?? qrPoints[0]?.lat ?? undefined;
    const baseLng = data.longitude ?? qrPoints[0]?.lng ?? undefined;

    const payload = {
      siteOwner: data.ownerId,
      siteName: data.siteName,
      address: data.address,
      city: data.city,
      postalCode: data.postalCode,
      siteType: data.siteType,
      latitude: baseLat,
      longitude: baseLng,
      serviceRates: serviceRates.map((s) => ({
        serviceKey: s.serviceKey,
        label: s.label,
        currency: s.currency,
        rate: Number(s.rate || 0),
      })),
      qrPoints: qrPoints.map((p) => ({
        title: p.title,
        latitude: p.lat,
        longitude: p.lng,
      })),
    };

    try {
      if (editingSite) {
        await updateSite(editingSite.id, payload);
        toast("Site updated successfully");
      } else {
        await createSite(payload);
        toast("Site added successfully");
      }
      setIsDialogOpen(false);
      setEditingSite(null);
      form.reset();
      setServiceRates(masterServices.map((m) => ({ ...m })));
      setQrPoints([]);

      await loadSites();
    } catch {
      toast("Failed to save site");
    }
  };

  const handleEdit = (site: Site) => {
    setEditingSite(site);
    form.reset({
      siteName: site.siteName,
      address: site.address,
      city: site.city,
      postalCode: site.postalCode,
      siteType: (site.siteType as any) || "Commercial",
      ownerId: site.ownerId,
      latitude: site.latitude,
      longitude: site.longitude,
    });

    // Merge site rates with the dynamic master
    setServiceRates(mergeRates(masterServices, site.serviceRates));

    setQrPoints(
      (site.qrPoints || []).map((p: any) => ({
        _id: p._id || Math.random().toString(36).slice(2),
        title: p.title,
        lat: Number(p.latitude),
        lng: Number(p.longitude),
      }))
    );
    setIsDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteSite(id);
      toast("Site deleted successfully");
      await loadSites();
    } catch {
      toast("Failed to delete site");
    }
  };

  const handleOpenQrModal = (site: Site) => {
    setQrSite(site);
    setQrModalOpen(true);
  };

  const slug = (s: string) =>
    (s || "qr")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");

  function getQRDataURL(canvasId: string) {
    const el = document.getElementById(canvasId) as HTMLCanvasElement | null;
    if (!el) throw new Error("QR canvas not found");
    return el.toDataURL("image/png");
  }

  function downloadDataURL(dataUrl: string, filename: string) {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function printImageDataURL(dataUrl: string, title?: string) {
    const w = window.open(
      "",
      "_blank",
      "noopener,noreferrer,width=800,height=600"
    );
    if (!w) return;

    // Lightweight printable HTML
    w.document.write(`
    <html>
      <head>
        <title>${title ? `Print — ${title}` : "Print QR"}</title>
        <style>
          @media print { @page { size: auto; margin: 12mm; } }
          body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; text-align:center; }
          h1 { font-size: 16px; margin: 8px 0 16px; }
          img { max-width: 90%; height: auto; }
        </style>
      </head>
      <body>
        ${title ? `<h1>${title}</h1>` : ""}
        <img id="qr-img" src="${dataUrl}" alt="QR" />
        <script>
          const img = document.getElementById('qr-img');
          img.onload = () => { setTimeout(() => { window.print(); window.close(); }, 50); };
        </script>
      </body>
    </html>
  `);
    w.document.close();
  }

  function handleDownloadQR(canvasId: string, filename: string) {
    const url = getQRDataURL(canvasId);
    downloadDataURL(url, filename);
  }

  function handlePrintQR(canvasId: string, title?: string) {
    const url = getQRDataURL(canvasId);
    printImageDataURL(url, title);
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold">Sites</h1>
          <p className="text-muted-foreground">
            Manage security sites, QR points, and service rates
          </p>
        </div>

        {/* Add/Edit Site */}
        <Dialog
          open={isDialogOpen}
          onOpenChange={(v) => {
            setIsDialogOpen(v);
          }}
        >
          <DialogTrigger asChild>
            <Button
              onClick={() => {
                setEditingSite(null);
                form.reset({
                  siteName: "",
                  address: "",
                  city: "",
                  postalCode: "",
                  siteType: "Commercial",
                  ownerId: "",
                  latitude: undefined,
                  longitude: undefined,
                });
                setServiceRates(masterServices.map((m) => ({ ...m })));
                setQrPoints([]);
              }}
            >
              <Plus className="h-4 w-4 mr-2" /> Add Site
            </Button>
          </DialogTrigger>

          {/* Wide, mobile-first responsive dialog */}
          <DialogContent className="w-screen max-w-[100svw] sm:w-[95vw] sm:max-w-5xl max-h-[90dvh] overflow-y-auto overflow-x-hidden bl-scroll p-0">
            <div className="p-4 sm:p-6">
              <DialogHeader className="pb-2">
                <DialogTitle>
                  {editingSite ? "Edit Site" : "Add New Site"}
                </DialogTitle>
              </DialogHeader>

              <Form {...form}>
                <form
                  onSubmit={form.handleSubmit(onSubmit)}
                  className="space-y-4 min-w-0 w-full overflow-x-hidden"
                >
                  {/* Owner */}
                  <FormField
                    control={form.control}
                    name="ownerId"
                    render={({ field }) => (
                      <FormItem className="min-w-0">
                        <FormLabel>Site Owner</FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          value={field.value}
                        >
                          <FormControl>
                            <SelectTrigger className="truncate w-full">
                              <SelectValue placeholder="Select site owner" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent className="max-w-[95vw]">
                            {siteOwners.map((o) => (
                              <SelectItem key={o.id} value={o.id}>
                                {o.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Basic fields (2-col) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
                    <FormField
                      control={form.control}
                      name="siteName"
                      render={({ field }) => (
                        <FormItem className="min-w-0">
                          <FormLabel>Site Name</FormLabel>
                          <FormControl>
                            <Input
                              className="w-full"
                              placeholder="Enter site name"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="siteType"
                      render={({ field }) => (
                        <FormItem className="min-w-0">
                          <FormLabel>Site Type</FormLabel>
                          <Select
                            value={field.value}
                            onValueChange={field.onChange}
                          >
                            <FormControl>
                              <SelectTrigger className="w-full">
                                <SelectValue placeholder="Select site type" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent className="max-w-[95vw]">
                              <SelectItem value="Commercial">
                                Commercial
                              </SelectItem>
                              <SelectItem value="Residential">
                                Residential
                              </SelectItem>
                              <SelectItem value="Industrial">
                                Industrial
                              </SelectItem>
                              <SelectItem value="Other">Other</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  {/* Address */}
                  <FormField
                    control={form.control}
                    name="address"
                    render={({ field }) => (
                      <FormItem className="min-w-0">
                        <FormLabel>Address</FormLabel>
                        <FormControl>
                          <Input
                            className="w-full"
                            placeholder="Enter address"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* City / Postal / Locate */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 min-w-0">
                    <FormField
                      control={form.control}
                      name="city"
                      render={({ field }) => (
                        <FormItem className="min-w-0">
                          <FormLabel>City</FormLabel>
                          <FormControl>
                            <Input
                              className="w-full"
                              placeholder="City"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="postalCode"
                      render={({ field }) => (
                        <FormItem className="min-w-0">
                          <FormLabel>Postal Code</FormLabel>
                          <FormControl>
                            <Input
                              className="w-full"
                              placeholder="e.g. SW1A 1AA"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <div className="pt-2 sm:pt-6">
                      <Button
                        type="button"
                        variant="outline"
                        title="Locate by postal code"
                        className="w-full sm:w-auto"
                        onClick={handleLocateByPostal} // <-- use the new handler
                      >
                        Locate on Map
                      </Button>
                    </div>
                  </div>

                  {/* Map + QR Manager */}
                  <div className="min-w-0 w-full overflow-x-hidden">
                    <QrPointsManager
                      apiKey={GOOGLE_KEY}
                      site={{
                        id: editingSite?.id,
                        siteName: form.getValues("siteName"),
                      }}
                      points={qrPoints}
                      setPoints={setQrPoints}
                      postalCode={form.watch("postalCode")}
                    />
                  </div>

                  {/* Service Rates */}
                  <div className="space-y-2 min-w-0 w-full overflow-x-hidden">
                    <div className="text-lg font-semibold">Service Rates</div>
                    <ServiceRatesEditor
                      serviceRates={serviceRates}
                      setServiceRates={setServiceRates}
                      master={masterServices}
                      maxHeight={260}
                    />
                  </div>

                  {/* Actions */}
                  <div className="flex gap-2 pt-2 flex-col sm:flex-row">
                    <Button type="submit" className="sm:flex-1 w-full">
                      {editingSite ? "Update" : "Add"} Site
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full sm:w-auto"
                      onClick={() => setIsDialogOpen(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              </Form>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Search & Filter */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search sites…"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="max-w-sm"
          />
        </div>
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Filter type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="Commercial">Commercial</SelectItem>
            <SelectItem value="Residential">Residential</SelectItem>
            <SelectItem value="Industrial">Industrial</SelectItem>
            <SelectItem value="Other">Other</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Sites list / Loading / Empty */}
      {loading ? (
        <div className="grid gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="animate-pulse">
              <CardHeader className="pb-3">
                <div className="h-5 w-44 bg-muted rounded" />
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="h-4 w-full bg-muted rounded" />
                <div className="h-4 w-1/2 bg-muted rounded" />
                <div className="h-6 w-28 bg-muted rounded" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filteredSites.length === 0 ? (
        <div className="text-center py-12 border rounded-lg">
          <p className="text-sm text-muted-foreground">
            No sites found. Try adjusting your search or filters.
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {filteredSites.map((site) => (
            <Card key={site.id}>
              <CardHeader className="pb-3">
                <div className="flex justify-between items-start">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 bg-primary/10 rounded-lg">
                      <MapPin className="h-5 w-5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="text-lg truncate">
                        {site.siteName}
                      </CardTitle>
                      <p className="text-sm text-muted-foreground truncate">
                        {site.ownerName}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Open QR viewer for this site (icon button) */}
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => handleOpenQrModal(site)}
                      aria-label="View site QR codes"
                      title="View site QR codes"
                    >
                      <QrCode className="h-4 w-4" />
                    </Button>

                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => handleEdit(site)}
                      aria-label="Edit site"
                      title="Edit site"
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => handleDelete(site.id)}
                      aria-label="Delete site"
                      title="Delete site"
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <CardContent>
                <div className="grid md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <p className="text-muted-foreground">Address</p>
                    <p className="font-medium">{site.address}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">City</p>
                    <p className="font-medium">{site.city}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Postal Code</p>
                    <p className="font-medium">{site.postalCode}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Type</p>
                    <span
                      className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${
                        site.siteType === "Commercial"
                          ? "bg-blue-100 text-blue-800"
                          : site.siteType === "Industrial"
                          ? "bg-orange-100 text-orange-800"
                          : site.siteType === "Residential"
                          ? "bg-green-100 text-green-800"
                          : "bg-gray-100 text-gray-800"
                      }`}
                    >
                      {site.siteType}
                    </span>
                  </div>
                </div>

                {/* Service rates chips — scrollable if 20+ */}
                <div className="flex flex-wrap gap-2 mt-3 max-h-24 overflow-y-auto pr-1 bl-scroll">
                  {(site.serviceRates || []).map((s: any) => (
                    <span
                      key={s.serviceKey}
                      className="text-xs bg-muted px-2 py-1 rounded-full"
                    >
                      {s.label}: {s.currency} {Number(s.rate || 0).toFixed(2)}
                    </span>
                  ))}
                  {(site.serviceRates || []).length === 0 && (
                    <span className="text-xs text-muted-foreground">
                      No service rates set (all default to 0)
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* QR View Modal for a Site (read-only quick preview) */}
      <Dialog open={qrModalOpen} onOpenChange={setQrModalOpen}>
        <DialogContent className="w-[95vw] max-w-5xl max-h-[90vh] overflow-y-auto bl-scroll">
          <DialogHeader>
            <DialogTitle>QR Points — {qrSite?.siteName}</DialogTitle>
          </DialogHeader>

          {qrSite && (qrSite.qrPoints?.length || 0) > 0 ? (
            <div className="grid md:grid-cols-2 gap-3">
              {(qrSite.qrPoints || []).map((p: any) => (
                <Card key={p._id || `${p.latitude}-${p.longitude}`}>
                  <CardContent className="pt-4 space-y-2">
                    <div className="text-sm font-medium">
                      {p.title || "Untitled"}
                    </div>

                    <div className="flex justify-center">
                      <QRCodeCanvas
                        id={`qr-exist-${
                          p._id || `${p.latitude}-${p.longitude}`
                        }`}
                        value={JSON.stringify({
                          v: 1,
                          type: "site_point",
                          siteId: qrSite!.id,
                          title: p.title,
                          lat: Number(p.latitude),
                          lng: Number(p.longitude),
                        })}
                        size={220}
                        level="M"
                        includeMargin
                      />
                    </div>

                    <div className="text-xs text-muted-foreground text-center">
                      {Number(p.latitude).toFixed(6)},{" "}
                      {Number(p.longitude).toFixed(6)}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center justify-center gap-2 pt-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        className="h-9 w-9"
                        onClick={() =>
                          handleDownloadQR(
                            `qr-exist-${
                              p._id || `${p.latitude}-${p.longitude}`
                            }`,
                            `${slug(qrSite!.siteName)}-${slug(
                              p.title || "qr"
                            )}.png`
                          )
                        }
                        title="Download QR"
                      >
                        <Download className="h-4 w-4" />
                      </Button>

                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        className="h-9 w-9"
                        onClick={() =>
                          handlePrintQR(
                            `qr-exist-${
                              p._id || `${p.latitude}-${p.longitude}`
                            }`,
                            `${qrSite!.siteName} — ${p.title || "QR"}`
                          )
                        }
                        title="Print QR"
                      >
                        <Printer className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <div className="text-sm text-muted-foreground py-8 text-center">
              No QR points saved for this site yet.
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
